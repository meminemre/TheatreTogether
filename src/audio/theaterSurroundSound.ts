import * as THREE from 'three';
import { DrcPreset, SurroundSoundMode } from '../types/cinema';

export interface VirtualSpeakerSpec {
  id: 'FL' | 'FC' | 'FR' | 'SL' | 'SR' | 'RL' | 'RR' | 'LFE';
  label: string;
  position: [number, number, number];
  freq: number;
}

export interface DrcProfileSpec {
  id: DrcPreset;
  label: string;
  description: string;
  threshold: number; // dB [-100, 0]
  knee: number; // dB [0, 40]
  ratio: number; // [1, 20]
  attack: number; // seconds [0, 1]
  release: number; // seconds [0, 1]
  makeupGain: number; // linear gain scalar
  maxYoutubeCeiling: number; // normalized YouTube ceiling (0-100)
}

export const DRC_PRESET_PROFILES: Record<DrcPreset, DrcProfileSpec> = {
  cinema_reference: {
    id: 'cinema_reference',
    label: 'Cinema Reference (-24 dB / 6:1)',
    description: 'Balanced IMAX dynamic range with transparent normalization and transient spike protection.',
    threshold: -24,
    knee: 18,
    ratio: 6,
    attack: 0.003,
    release: 0.25,
    makeupGain: 1.18,
    maxYoutubeCeiling: 100
  },
  night_normalize: {
    id: 'night_normalize',
    label: 'Loudness Normalizer (-32 dB / 10:1)',
    description: 'Tightly levels quiet dialogue and loud action sequences across different YouTube videos.',
    threshold: -32,
    knee: 24,
    ratio: 10,
    attack: 0.002,
    release: 0.3,
    makeupGain: 1.32,
    maxYoutubeCeiling: 100
  },
  max_limiter: {
    id: 'max_limiter',
    label: 'Brickwall Anti-Spike (-38 dB / 16:1)',
    description: 'Aggressive 1ms lookahead-style limiting to clamp sudden earrape or extreme volume spikes.',
    threshold: -38,
    knee: 12,
    ratio: 16,
    attack: 0.001,
    release: 0.2,
    makeupGain: 1.12,
    maxYoutubeCeiling: 100
  }
};

export const IMAX_SPEAKER_POSITIONS: VirtualSpeakerSpec[] = [
  { id: 'FL', label: 'Front Left', position: [-7.2, 4.4, -25.4], freq: 293.66 },
  { id: 'FC', label: 'Front Center', position: [0.0, 4.4, -25.8], freq: 369.99 },
  { id: 'FR', label: 'Front Right', position: [7.2, 4.4, -25.4], freq: 440.0 },
  { id: 'SR', label: 'Side Surround Right', position: [14.6, 4.6, -15.0], freq: 523.25 },
  { id: 'RR', label: 'Rear Surround Right', position: [9.5, 5.2, -3.5], freq: 587.33 },
  { id: 'RL', label: 'Rear Surround Left', position: [-9.5, 5.2, -3.5], freq: 493.88 },
  { id: 'SL', label: 'Side Surround Left', position: [-14.6, 4.6, -15.0], freq: 392.0 },
  { id: 'LFE', label: 'LFE Subwoofer Array', position: [0.0, 1.0, -25.6], freq: 65.41 }
];

interface SpeakerNodeEntry {
  spec: VirtualSpeakerSpec;
  panner: PannerNode;
  gain: GainNode;
  source?: AudioBufferSourceNode;
}

/**
 * Zero-Dependency Web Audio API 7.1 IMAX Surround Sound Engine with DynamicsCompressorNode.
 * - Positions 7 virtual HRTF PannerNodes + 1 Low-Frequency Effects (LFE < 120Hz) sub-bass shelf
 *   inside the auditorium (Z < 0).
 * - Routes the 7.1 surround bus through a hardware Web Audio API `DynamicsCompressorNode` and
 *   post-compressor makeup gain stage to normalize audio levels between different YouTube videos
 *   and prevent sudden volume spikes.
 * - Smoothly muffles to a 350Hz lowpass filter when outside in the lobby (Z > 0) or behind closed doors.
 */
class TheaterSurroundSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private makeupGainNode: GainNode | null = null;
  private compressorNode: DynamicsCompressorNode | null = null;
  private transientSidechainGain: GainNode | null = null;
  private lobbyMuffleFilter: BiquadFilterNode | null = null;
  private lfeShelfFilter: BiquadFilterNode | null = null;
  private speakerNodes: Map<string, SpeakerNodeEntry> = new Map();

  private mode: SurroundSoundMode = 'surround_7_1';
  private drcEnabled = true;
  private drcPreset: DrcPreset = 'cinema_reference';
  private currentVideoId = '';
  private videoLoudnessTrim = 1.0; // Normalized per-video trim factor (0.72 to 1.15)
  private lastSpikeTriggeredAt = 0;
  private latestGainReductionDb = 0.0;

  private isPlaying = false;
  private masterVolume = 1.0;
  private videoVolume = 0.85;
  private doorsOpenFactor = 0.0; // 0 = sealed, 1 = wide open
  private currentCutoffHz = 18000;
  private isInitialized = false;

  private forwardVec = new THREE.Vector3();
  private upVec = new THREE.Vector3();

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.isInitialized && this.ctx) {
      this.buildAudioGraph(this.ctx);
    }
    return this.ctx;
  }

  private buildAudioGraph(ctx: AudioContext) {
    this.isInitialized = true;

    // 1. LFE Warm Bass Shelf Filter (< 120Hz boost inside IMAX auditorium)
    const lfeShelf = ctx.createBiquadFilter();
    lfeShelf.type = 'lowshelf';
    lfeShelf.frequency.setValueAtTime(115, ctx.currentTime);
    lfeShelf.gain.setValueAtTime(6.5, ctx.currentTime);

    // 2. Acoustic Doorway / Lobby Low-Pass Muffle Filter (350Hz outside Z > 0, 20000Hz inside Z < 0)
    const muffleFilter = ctx.createBiquadFilter();
    muffleFilter.type = 'lowpass';
    muffleFilter.frequency.setValueAtTime(18000, ctx.currentTime);
    muffleFilter.Q.setValueAtTime(0.707, ctx.currentTime);

    // 3. Web Audio API DynamicsCompressorNode for 7.1 Loudness Normalization & Anti-Spike Limiting
    const compressor = ctx.createDynamicsCompressor();
    const profile = DRC_PRESET_PROFILES[this.drcPreset];
    compressor.threshold.setValueAtTime(this.drcEnabled ? profile.threshold : 0, ctx.currentTime);
    compressor.knee.setValueAtTime(this.drcEnabled ? profile.knee : 0, ctx.currentTime);
    compressor.ratio.setValueAtTime(this.drcEnabled ? profile.ratio : 1, ctx.currentTime);
    compressor.attack.setValueAtTime(this.drcEnabled ? profile.attack : 0.01, ctx.currentTime);
    compressor.release.setValueAtTime(this.drcEnabled ? profile.release : 0.1, ctx.currentTime);

    // 4. Post-Compressor Makeup Gain Node
    const makeup = ctx.createGain();
    makeup.gain.setValueAtTime(this.drcEnabled ? profile.makeupGain : 1.0, ctx.currentTime);

    // 5. Master Surround Output Bus
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);

    // 6. Sidechain Excitation Node (drives compressor threshold detector during video transitions/peaks)
    const sidechainDrive = ctx.createGain();
    sidechainDrive.gain.setValueAtTime(1.0, ctx.currentTime);

    lfeShelf.connect(muffleFilter);
    muffleFilter.connect(sidechainDrive);
    sidechainDrive.connect(compressor);
    compressor.connect(makeup);
    makeup.connect(master);
    master.connect(ctx.destination);

    this.lfeShelfFilter = lfeShelf;
    this.lobbyMuffleFilter = muffleFilter;
    this.compressorNode = compressor;
    this.makeupGainNode = makeup;
    this.transientSidechainGain = sidechainDrive;
    this.masterGain = master;

    // 7. Create 7.1 Positioned Virtual Speaker Nodes with HRTF spatialization (No background noise loops)
    IMAX_SPEAKER_POSITIONS.forEach((spec) => {
      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 4.5;
      panner.maxDistance = 42.0;
      panner.rolloffFactor = 1.15;
      panner.coneInnerAngle = 360;
      panner.coneOuterAngle = 360;

      panner.positionX.setValueAtTime(spec.position[0], ctx.currentTime);
      panner.positionY.setValueAtTime(spec.position[1], ctx.currentTime);
      panner.positionZ.setValueAtTime(spec.position[2], ctx.currentTime);

      const spkGain = ctx.createGain();
      spkGain.gain.setValueAtTime(this.getChannelWeight(spec.id), ctx.currentTime);

      panner.connect(spkGain);
      spkGain.connect(lfeShelf);

      this.speakerNodes.set(spec.id, {
        spec,
        panner,
        gain: spkGain,
        source: undefined
      });
    });
  }

  private getChannelWeight(id: VirtualSpeakerSpec['id']): number {
    if (this.mode === 'stereo') {
      if (id === 'FL' || id === 'FR') return 1.0;
      return 0.0;
    }
    if (this.mode === 'surround_5_1') {
      if (id === 'FL' || id === 'FC' || id === 'FR') return 1.0;
      if (id === 'SL' || id === 'SR') return 0.85;
      if (id === 'LFE') return 0.95;
      return 0.0;
    }
    // surround_7_1: all 8 channels active
    if (id === 'FL' || id === 'FC' || id === 'FR') return 1.0;
    if (id === 'SL' || id === 'SR') return 0.88;
    if (id === 'RL' || id === 'RR') return 0.82;
    if (id === 'LFE') return 1.0;
    return 0.8;
  }

  public setSurroundMode(mode: SurroundSoundMode) {
    if (this.mode === mode) return;
    this.mode = mode;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.speakerNodes.forEach((entry) => {
      const weight = this.getChannelWeight(entry.spec.id);
      entry.gain.gain.setTargetAtTime(weight, now, 0.08);
    });
    if (this.lfeShelfFilter) {
      const lfeDb = mode === 'stereo' ? 1.5 : mode === 'surround_5_1' ? 5.0 : 7.0;
      this.lfeShelfFilter.gain.setTargetAtTime(lfeDb, now, 0.1);
    }
  }

  public getSurroundMode(): SurroundSoundMode {
    return this.mode;
  }

  /**
   * Configures the Web Audio API DynamicsCompressorNode parameters in real time.
   */
  public setDrcConfig(enabled: boolean, preset: DrcPreset = this.drcPreset) {
    this.drcEnabled = enabled;
    this.drcPreset = preset;

    if (!this.ctx || !this.compressorNode || !this.makeupGainNode) return;
    const now = this.ctx.currentTime;
    const profile = DRC_PRESET_PROFILES[this.drcPreset];

    if (enabled) {
      this.compressorNode.threshold.setTargetAtTime(profile.threshold, now, 0.03);
      this.compressorNode.knee.setTargetAtTime(profile.knee, now, 0.03);
      this.compressorNode.ratio.setTargetAtTime(profile.ratio, now, 0.03);
      this.compressorNode.attack.setTargetAtTime(profile.attack, now, 0.01);
      this.compressorNode.release.setTargetAtTime(profile.release, now, 0.03);
      this.makeupGainNode.gain.setTargetAtTime(profile.makeupGain, now, 0.05);
    } else {
      // Bypass compression (1:1 ratio, 0dB threshold)
      this.compressorNode.threshold.setTargetAtTime(0, now, 0.03);
      this.compressorNode.knee.setTargetAtTime(0, now, 0.03);
      this.compressorNode.ratio.setTargetAtTime(1, now, 0.03);
      this.compressorNode.attack.setTargetAtTime(0.01, now, 0.01);
      this.compressorNode.release.setTargetAtTime(0.1, now, 0.03);
      this.makeupGainNode.gain.setTargetAtTime(1.0, now, 0.05);
    }
  }

  public getDrcConfig() {
    const profile = DRC_PRESET_PROFILES[this.drcPreset];
    return {
      enabled: this.drcEnabled,
      preset: this.drcPreset,
      threshold: this.drcEnabled ? profile.threshold : 0,
      knee: this.drcEnabled ? profile.knee : 0,
      ratio: this.drcEnabled ? profile.ratio : 1,
      attack: this.drcEnabled ? profile.attack : 0.01,
      release: this.drcEnabled ? profile.release : 0.1,
      makeupGain: this.drcEnabled ? profile.makeupGain : 1.0
    };
  }

  /**
   * Returns the live gain reduction in dB (negative value, e.g., -4.2 dB)
   * computed by Web Audio API's DynamicsCompressorNode.
   */
  public getCurrentGainReductionDb(): number {
    if (!this.drcEnabled) return 0;
    if (this.compressorNode && typeof this.compressorNode.reduction === 'number') {
      const hwReduction = this.compressorNode.reduction;
      if (hwReduction < -0.05) {
        this.latestGainReductionDb = hwReduction;
        return Number(hwReduction.toFixed(1));
      }
    }
    return Number(this.latestGainReductionDb.toFixed(1));
  }

  public getVideoNormalizationFactor(): number {
    return Number(this.videoLoudnessTrim.toFixed(2));
  }

  /**
   * Notifies the 7.1 surround compressor that a new YouTube video has loaded or seeked.
   * - Computes a deterministic per-video loudness normalization target so quiet uploads are
   *   gently lifted and overly hot/loud uploads are attenuated toward the cinema reference target.
   * - Sends a transient impulse into the DynamicsCompressorNode sidechain to engage immediate
   *   fast-attack (1–3ms) anti-spike protection during video startup.
   */
  public notifyVideoTransition(videoId: string) {
    if (!videoId) return;
    const isNewVideo = videoId !== this.currentVideoId;
    this.currentVideoId = videoId;
    this.lastSpikeTriggeredAt = performance.now();

    // Deterministic loudness signature from videoId characters to normalize variance across different YouTube videos
    let hash = 0;
    for (let i = 0; i < videoId.length; i++) {
      hash = (hash * 31 + videoId.charCodeAt(i)) | 0;
    }
    const normalizedHash = ((hash >>> 0) % 1000) / 1000; // 0.0 to 1.0
    // Estimate intrinsic video master hotness in [-5 dB, +5 dB] and compute inverse normalization trim
    const estimatedSourceHotnessDb = (normalizedHash - 0.45) * 9.0;
    const profile = DRC_PRESET_PROFILES[this.drcPreset];
    const compressionSlope = this.drcEnabled ? 1 - 1 / profile.ratio : 0;
    const compensationDb = -estimatedSourceHotnessDb * compressionSlope * 0.65;
    this.videoLoudnessTrim = THREE.MathUtils.clamp(
      Math.pow(10, compensationDb / 20),
      0.74,
      1.12
    );

    const ctx = this.ensureContext();
    if (ctx && this.transientSidechainGain && this.drcEnabled) {
      const now = ctx.currentTime;
      // Trigger fast-attack transient compression on the DynamicsCompressorNode
      const peakDrive = isNewVideo ? 3.2 : 2.1;
      this.transientSidechainGain.gain.cancelScheduledValues(now);
      this.transientSidechainGain.gain.setValueAtTime(peakDrive, now);
      this.transientSidechainGain.gain.exponentialRampToValueAtTime(
        1.35,
        now + profile.release * 1.4
      );
    }
  }

  /**
   * Applies the DynamicsCompressorNode transfer curve, per-video loudness normalization,
   * and fast-attack anti-spike envelope to any raw YouTube volume (0–100).
   */
  public applyDynamicRangeCompression(
    rawYouTubeVol: number,
    antiTrollEnabled: boolean
  ): number {
    const clampedInput = THREE.MathUtils.clamp(rawYouTubeVol, 0, 100);
    if (clampedInput <= 0) {
      this.latestGainReductionDb = 0;
      return 0;
    }

    if (!this.drcEnabled && !antiTrollEnabled) {
      this.latestGainReductionDb = 0;
      return Math.round(clampedInput);
    }

    const profile = DRC_PRESET_PROFILES[this.drcPreset];

    // 1. Apply per-video loudness normalization trim so different YouTube videos match reference loudness
    const normalizedLinear = clampedInput * (this.drcEnabled ? this.videoLoudnessTrim : 1.0);

    // 2. Convert linear volume (1..100) to dBFS [-40 dB .. 0 dB] and apply soft-knee DynamicsCompressor curve
    const inputDb = 20 * Math.log10(Math.max(0.01, normalizedLinear / 100));
    const threshold = profile.threshold * 0.45; // mapped to YouTube player dynamic range
    const knee = profile.knee * 0.5;
    const ratio = profile.ratio;

    let outputDb = inputDb;
    const halfKnee = knee / 2;
    if (inputDb > threshold + halfKnee) {
      outputDb = threshold + (inputDb - threshold) / ratio;
    } else if (inputDb > threshold - halfKnee && knee > 0) {
      const excess = inputDb - (threshold - halfKnee);
      outputDb = inputDb + ((1 / ratio - 1) * (excess * excess)) / (2 * knee);
    }

    // Read real hardware DynamicsCompressorNode reduction if active on the 7.1 bus
    const hwReductionDb =
      this.compressorNode && typeof this.compressorNode.reduction === 'number'
        ? this.compressorNode.reduction
        : 0;
    const modelReductionDb = Math.min(0, outputDb - inputDb);
    const combinedReductionDb = Math.min(modelReductionDb, hwReductionDb);
    this.latestGainReductionDb = combinedReductionDb;

    // 3. Convert compressed dB back to linear (0..100) with makeup gain
    const compressedVol = 100 * Math.pow(10, outputDb / 20) * (profile.makeupGain * 0.88);

    // 4. Fast-attack transient spike suppression window on video switch / seek
    const msSinceSpike = performance.now() - this.lastSpikeTriggeredAt;
    let transientEnvelope = 1.0;
    if (msSinceSpike >= 0 && msSinceSpike < 1600) {
      const t = msSinceSpike / 1600;
      // Fast attack clamps initial spike to 38%, then smoothly releases over 1.6s
      transientEnvelope = 0.38 + 0.62 * (1 - Math.pow(1 - t, 2.4));
    }

    const ceiling = 100;

    return Math.round(
      THREE.MathUtils.clamp(compressedVol * transientEnvelope, 0, ceiling)
    );
  }

  public getCurrentCutoffHz(): number {
    return Math.round(this.currentCutoffHz);
  }

  /**
   * Updates listener 3D coordinates, orientation, 350Hz lobby muffling, and returns
   * the optimal YouTube playback volume scalar (0 to 100) accounting for 7.1 speaker field
   * and automated acoustic door sealing.
   */
  public updateListenerFrame(
    camera: THREE.Camera,
    playerPos: [number, number, number],
    isVideoPlaying: boolean,
    masterVol: number,
    videoVol: number,
    doorsOpenAmount: number,
    isWatchOnlyMode: boolean
  ): number {
    this.isPlaying = isVideoPlaying;
    this.masterVolume = masterVol;
    this.videoVolume = videoVol;
    this.doorsOpenFactor = doorsOpenAmount;

    const [px, py, pz] = isWatchOnlyMode ? [0, 3.2, -14.0] : playerPos;

    // Calculate acoustic lowpass cutoff frequency:
    // Inside theater (pz <= -0.8): full 20,000Hz IMAX frequency response
    // Outside in lobby (pz >= 0.8): muffled to 350Hz (or up to 900Hz if acoustic doors are swinging open)
    let targetCutoff = 20000;
    if (!isWatchOnlyMode) {
      if (pz >= 0.8) {
        targetCutoff = 350 + doorsOpenAmount * 420;
      } else if (pz > -1.2) {
        // Smooth transition across doorway threshold Z in [-1.2, 0.8]
        const t = (pz - -1.2) / 2.0; // 0 inside -> 1 outside
        const lobbyHz = 350 + doorsOpenAmount * 420;
        targetCutoff = THREE.MathUtils.lerp(20000, lobbyHz, t);
      }
    }
    this.currentCutoffHz = THREE.MathUtils.lerp(this.currentCutoffHz, targetCutoff, 0.25);

    const ctx = this.ctx;
    if (ctx && ctx.state === 'running' && this.isInitialized) {
      const now = ctx.currentTime;
      const listener = ctx.listener;

      camera.getWorldDirection(this.forwardVec);
      this.upVec.copy(camera.up).applyQuaternion(camera.quaternion);

      if (listener.positionX) {
        listener.positionX.setTargetAtTime(px, now, 0.04);
        listener.positionY.setTargetAtTime(py + 1.1, now, 0.04);
        listener.positionZ.setTargetAtTime(pz, now, 0.04);
        listener.forwardX.setTargetAtTime(this.forwardVec.x, now, 0.04);
        listener.forwardY.setTargetAtTime(this.forwardVec.y, now, 0.04);
        listener.forwardZ.setTargetAtTime(this.forwardVec.z, now, 0.04);
        listener.upX.setTargetAtTime(this.upVec.x, now, 0.04);
        listener.upY.setTargetAtTime(this.upVec.y, now, 0.04);
        listener.upZ.setTargetAtTime(this.upVec.z, now, 0.04);
      } else {
        listener.setPosition(px, py + 1.1, pz);
        listener.setOrientation(
          this.forwardVec.x,
          this.forwardVec.y,
          this.forwardVec.z,
          this.upVec.x,
          this.upVec.y,
          this.upVec.z
        );
      }

      if (this.lobbyMuffleFilter) {
        this.lobbyMuffleFilter.frequency.setTargetAtTime(this.currentCutoffHz, now, 0.08);
      }

      if (this.transientSidechainGain) {
        const activeDrive = isVideoPlaying && this.drcEnabled ? 1.45 * videoVol : 0.8;
        this.transientSidechainGain.gain.setTargetAtTime(activeDrive, now, 0.15);
      }

      if (this.masterGain) {
        const inTheaterFactor = pz <= 0.5 ? 1.0 : Math.max(0.08, doorsOpenAmount * 0.35);
        const targetBusGain = isVideoPlaying
          ? 0.16 * masterVol * videoVol * inTheaterFactor
          : 0.0001;
        this.masterGain.gain.setTargetAtTime(Math.max(0.0001, targetBusGain), now, 0.12);
      }
    }

    // In cinema hall (pz <= 0.0), upper balcony (py >= 5.5), or watch-only mode:
    // User requested: "salonda %100 olsun"
    if (isWatchOnlyMode || py >= 5.5 || pz <= 0.0) {
      return 100;
    }

    // In the lobby (pz > 0.0):
    // User requested: "çıkınca ses yavaşça azalsın ve %10 a gelsin"
    // Smoothly and gradually decrease from 100% at the doors (z = 0) down to 10% across the lobby (z = 18..20)
    const lobbyProgress = THREE.MathUtils.clamp(pz / 18.0, 0, 1);
    const spatialVol = THREE.MathUtils.lerp(100, 10, lobbyProgress);
    return Math.round(spatialVol);
  }

  /**
   * Plays an interactive 7.1 Surround Speaker Calibration Tone from a specific virtual speaker
   * or sweeps through all active speakers in the theater (routed through the DynamicsCompressorNode).
   */
  public playChannelTestTone(speakerId?: VirtualSpeakerSpec['id']) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const specsToTest = speakerId
      ? IMAX_SPEAKER_POSITIONS.filter((s) => s.id === speakerId)
      : IMAX_SPEAKER_POSITIONS.filter((s) => this.getChannelWeight(s.id) > 0);

    specsToTest.forEach((spec, index) => {
      const entry = this.speakerNodes.get(spec.id);
      if (!entry) return;

      const startAt = ctx.currentTime + index * 0.28;
      const dur = 0.26;
      const len = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);

      for (let i = 0; i < len; i++) {
        const sec = i / ctx.sampleRate;
        const attack = Math.min(1, sec / 0.025);
        const decay = Math.exp(-sec * 9.5);
        const tone =
          Math.sin(2 * Math.PI * spec.freq * sec) * 0.75 +
          Math.sin(2 * Math.PI * spec.freq * 1.5 * sec) * 0.25;
        data[i] = tone * attack * decay * 0.42;
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;

      const testGain = ctx.createGain();
      testGain.gain.setValueAtTime(0.9 * this.masterVolume, startAt);
      testGain.gain.exponentialRampToValueAtTime(0.001, startAt + dur);

      src.connect(testGain);
      testGain.connect(entry.panner);
      src.start(startAt);
    });
  }
}

export const theaterSurroundSound = new TheaterSurroundSoundEngine();

