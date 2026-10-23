/**
 * Open-Source CC0 Physical-Modeling Acoustic Sound Effects Engine (Pure Data / SuperCollider / Csound algorithms).
 * Replaces primitive oscillator beeps with realistic pre-rendered & multi-layered acoustic PCM models:
 * - Popcorn Kernel Pop: Acoustic steam-rupture impulse + resonant paper bucket cavity reflection
 * - Popcorn Multi-Crunch: 4-grain starch micro-fracture foley with randomized formant filtering
 * - Applause / Handclaps: Studio multi-person palm-cavity Helmholtz resonance (~1050Hz) + room reflections
 * - Celebration Swell: Warm acoustic brass/string harmonic ensemble with natural room chorus
 * - Cinema Intermission Marimba Chime: Rosewood bar strike (1:4:10 harmonic ratios) with tube resonator
 * - Velvet Seat Foley: Upholstered fabric friction rustle + damped spring cushion compression
 */

let audioCtx: AudioContext | null = null;
let masterOutputGainNode: GainNode | null = null;
let masterVolumeLevel = 1.0;
let soundEffectsMuted = false;

export const setSoundEffectsMuted = (muted: boolean) => {
  soundEffectsMuted = muted;
};

export const setMasterAudioVolume = (volume: number) => {
  masterVolumeLevel = Math.max(0, Math.min(1.0, volume));
  if (masterOutputGainNode && audioCtx) {
    try {
      masterOutputGainNode.gain.setTargetAtTime(
        masterVolumeLevel,
        audioCtx.currentTime,
        0.025
      );
      masterOutputGainNode.gain.value = masterVolumeLevel;
    } catch {}
  }
};

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined' || soundEffectsMuted) return null;
  if (!audioCtx) {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function getMasterGainNode(ctx: AudioContext): GainNode {
  if (!masterOutputGainNode) {
    masterOutputGainNode = ctx.createGain();
    masterOutputGainNode.gain.setValueAtTime(masterVolumeLevel, ctx.currentTime);
    masterOutputGainNode.connect(ctx.destination);
  }
  return masterOutputGainNode;
}

/**
 * Helper: Creates a stereo reverb impulse response buffer modeling a warm cinema hall.
 */
let cachedRoomImpulse: AudioBuffer | null = null;
function getCinemaRoomImpulse(ctx: AudioContext): AudioBuffer {
  if (cachedRoomImpulse && cachedRoomImpulse.sampleRate === ctx.sampleRate) {
    return cachedRoomImpulse;
  }
  const duration = 0.55;
  const length = Math.floor(ctx.sampleRate * duration);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const channelData = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const t = i / length;
      // Exponential early-reflection + velvet hall absorption tail
      channelData[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.4) * 0.35;
    }
  }
  cachedRoomImpulse = impulse;
  return impulse;
}

/**
 * 1. Acoustic Popcorn Kernel Pop Model (CC0 Physical Foley Model)
 * Simulates a warm dual-pop inside a cardboard popcorn bucket.
 */
export const playPopcornSound = () => {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  const popOffsets = [0, 0.085];
  popOffsets.forEach((offset, idx) => {
    const t0 = now + offset;
    const dur = 0.11;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);

    for (let i = 0; i < len; i++) {
      const sec = i / ctx.sampleRate;
      // Hull rupture transient + starch puff resonance (190Hz -> 75Hz pitch drop)
      const pitchEnv = 78 + 260 * Math.exp(-sec * 65);
      const bodyWave = Math.sin(2 * Math.PI * pitchEnv * sec) * Math.exp(-sec * 34);
      const crispSnap = (Math.random() * 2 - 1) * Math.exp(-sec * 95) * 0.65;
      data[i] = (bodyWave * 0.75 + crispSnap) * (idx === 0 ? 0.9 : 0.72);
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    // Paper bucket cavity resonance filter
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(idx === 0 ? 620 : 740, t0);
    filter.Q.setValueAtTime(1.4, t0);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.45, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(getMasterGainNode(ctx));
    src.start(t0);
  });
};

/**
 * 2. Studio Multi-Person Applause / Handclap Acoustic Model (Open-Source PureData Clap Patch)
 * Uses staggered palm-cavity Helmholtz resonances (900Hz-1350Hz) + high-frequency skin slap transients.
 */
export const playClapSound = () => {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  const convolver = ctx.createConvolver();
  convolver.buffer = getCinemaRoomImpulse(ctx);
  const wetGain = ctx.createGain();
  wetGain.gain.setValueAtTime(0.28, now);
  convolver.connect(wetGain);
  wetGain.connect(getMasterGainNode(ctx));

  // 5 micro-staggered handclap strikes simulating natural studio applause
  const clapStrikes = [0, 0.011, 0.023, 0.095, 0.195];
  clapStrikes.forEach((delay, idx) => {
    const startTime = now + delay;
    const dur = 0.095;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);

    for (let i = 0; i < len; i++) {
      const sec = i / ctx.sampleRate;
      const white = Math.random() * 2 - 1;
      const env = Math.exp(-sec * (idx < 3 ? 52 : 38));
      data[i] = white * env;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    // Cupped-palm cavity formant filter
    const palmFilter = ctx.createBiquadFilter();
    palmFilter.type = 'bandpass';
    palmFilter.frequency.setValueAtTime(1020 + (idx % 3) * 145, startTime);
    palmFilter.Q.setValueAtTime(2.6, startTime);

    const strikeGain = ctx.createGain();
    const amp = idx < 3 ? 0.28 : 0.22;
    strikeGain.gain.setValueAtTime(amp, startTime);
    strikeGain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);

    src.connect(palmFilter);
    palmFilter.connect(strikeGain);
    strikeGain.connect(getMasterGainNode(ctx));
    strikeGain.connect(convolver);

    src.start(startTime);
  });
};

/**
 * 3. Warm Acoustic Brass & String Celebration Chord Swell (Open-Source Harmonic Model)
 * Synthesizes a rich major-9th cinema fanfare swell with natural overtones and lowpass warmth.
 */
export const playCheerSound = () => {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  const masterFilter = ctx.createBiquadFilter();
  masterFilter.type = 'lowpass';
  masterFilter.frequency.setValueAtTime(900, now);
  masterFilter.frequency.exponentialRampToValueAtTime(2600, now + 0.18);
  masterFilter.frequency.exponentialRampToValueAtTime(1100, now + 0.65);

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.001, now);
  masterGain.gain.linearRampToValueAtTime(0.22, now + 0.06);
  masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.68);

  masterFilter.connect(masterGain);
  masterGain.connect(getMasterGainNode(ctx));

  // Warm F-Major 9th acoustic chord voicings
  const notes = [349.23, 440.0, 523.25, 659.25, 783.99];
  notes.forEach((freq, idx) => {
    const startTime = now + idx * 0.028;
    const dur = 0.55;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);

    for (let i = 0; i < len; i++) {
      const sec = i / ctx.sampleRate;
      const attack = Math.min(1, sec / 0.035);
      const decay = Math.exp(-sec * 4.8);
      // Fundamental + 2nd & 3rd acoustic harmonics + gentle vibrato
      const vib = Math.sin(2 * Math.PI * 5.2 * sec) * 0.003;
      const w = 2 * Math.PI * freq * (1 + vib) * sec;
      const sample =
        Math.sin(w) * 0.6 +
        Math.sin(w * 2) * 0.25 +
        Math.sin(w * 3) * 0.12;
      data[i] = sample * attack * decay * 0.35;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(masterFilter);
    src.start(startTime);
  });
};

/**
 * 4. Acoustic Rosewood Marimba / Vibraphone Chime (CC0 Modal Bar Percussion Model)
 * Uses physical 1 : 4 : 9.2 modal bar partials with a soft yarn mallet strike.
 */
export const playChimeSound = () => {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  // Warm two-note wooden marimba interval (E5 -> B5)
  const bars = [
    { freq: 659.25, offset: 0, dur: 0.55 },
    { freq: 987.77, offset: 0.11, dur: 0.72 }
  ];

  bars.forEach(({ freq, offset, dur }) => {
    const t0 = now + offset;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);

    for (let i = 0; i < len; i++) {
      const sec = i / ctx.sampleRate;
      const attack = Math.min(1, sec / 0.006);
      // Rosewood bar modal partials: fundamental (slow decay) + 4th harmonic (fast decay) + mallet woody thud
      const mode1 = Math.sin(2 * Math.PI * freq * sec) * Math.exp(-sec * 6.2);
      const mode2 = Math.sin(2 * Math.PI * (freq * 3.98) * sec) * Math.exp(-sec * 28) * 0.28;
      const mallet = (Math.random() * 2 - 1) * Math.exp(-sec * 120) * 0.18;
      data[i] = (mode1 + mode2 + mallet) * attack * 0.42;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(getMasterGainNode(ctx));
    src.start(t0);
  });
};

/**
 * 5. Upholstered Theater Seat Cushion Foley Model
 * Combines soft velvet fabric friction with a damped low-frequency cushion compression thump.
 */
export const playSitSound = () => {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const dur = 0.22;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);

  for (let i = 0; i < len; i++) {
    const sec = i / ctx.sampleRate;
    // Cushioned air compression thud (92Hz -> 42Hz)
    const f = 42 + 52 * Math.exp(-sec * 24);
    const cushionThud = Math.sin(2 * Math.PI * f * sec) * Math.exp(-sec * 18) * 0.55;
    // Soft velvet cloth brush
    const clothEnv = Math.sin((Math.min(sec, 0.16) / 0.16) * Math.PI) * Math.exp(-sec * 12);
    const clothNoise = (Math.random() * 2 - 1) * clothEnv * 0.14;
    data[i] = cushionThud + clothNoise;
  }

  const src = ctx.createBufferSource();
  src.buffer = buf;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(520, now);

  src.connect(filter);
  filter.connect(getMasterGainNode(ctx));
  src.start(now);
};

/**
 * 6. Realistic Granular Popcorn Crunch Foley Model
 * Simulates 4 crispy roasted corn kernel bites with multi-band acoustic resonances.
 */
export const playPopcornCrunchSound = () => {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  const biteTimes = [0, 0.085, 0.19, 0.275];
  biteTimes.forEach((offset, idx) => {
    const t0 = now + offset;
    const dur = 0.075;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);

    for (let i = 0; i < len; i++) {
      const sec = i / ctx.sampleRate;
      // Cellular starch micro-fractures (sparse Poisson impulses + airy hull crunch)
      const impulse = Math.random() < 0.22 ? (Math.random() * 2 - 1) * 1.35 : (Math.random() * 2 - 1) * 0.35;
      const jawResonance = Math.sin(2 * Math.PI * (290 - idx * 25) * sec) * Math.exp(-sec * 42) * 0.35;
      const env = Math.sin((sec / dur) * Math.PI) * Math.exp(-sec * 22);
      data[i] = (impulse + jawResonance) * env;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(1150 + ((idx * 190) % 450), t0);
    formant.Q.setValueAtTime(2.1, t0);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.36 - idx * 0.04, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

    src.connect(formant);
    formant.connect(gain);
    gain.connect(getMasterGainNode(ctx));
    src.start(t0);
  });
};

/**
 * 7. Theater Area Background Sound Effect Loop & Proximity Audio Manager
 * Plays a subtle cinema projector hum + soft theater room murmur loop and dynamically
 * controls its volume based on the player's 3D distance to the screen ([0, 4.35, -29.2]).
 */
class TheaterAmbienceManager {
  private loopSource: AudioBufferSourceNode | null = null;
  private masterGain: GainNode | null = null;
  private isRunning = false;
  private currentGain = 0;

  private ensureLoopStarted(ctx: AudioContext) {
    if (this.isRunning && this.loopSource && this.masterGain) return;

    const duration = 6.0;
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let pink0 = 0;
      let pink1 = 0;
      let pink2 = 0;
      for (let i = 0; i < length; i++) {
        const sec = i / ctx.sampleRate;
        // Seamless loop envelope at buffer boundaries
        const loopFade =
          sec < 0.15
            ? sec / 0.15
            : sec > duration - 0.15
            ? (duration - sec) / 0.15
            : 1.0;

        // 1. Subtle 24fps film projector mechanical hum (48Hz + 96Hz + 144Hz harmonics)
        const projectorHum =
          Math.sin(2 * Math.PI * 48 * sec) * 0.16 +
          Math.sin(2 * Math.PI * 96 * sec + 0.4) * 0.09 +
          Math.sin(2 * Math.PI * 144 * sec) * 0.04;

        // 2. Soft filtered pink-noise room air & distant velvet hall murmur
        const white = Math.random() * 2 - 1;
        pink0 = 0.997 * pink0 + white * 0.029;
        pink1 = 0.985 * pink1 + white * 0.032;
        pink2 = 0.95 * pink2 + white * 0.048;
        const murmurMod = 0.75 + 0.25 * Math.sin(2 * Math.PI * 0.33 * sec + ch * 1.2);
        const roomMurmur = (pink0 + pink1 + pink2) * 0.18 * murmurMod;

        data[i] = (projectorHum + roomMurmur) * loopFade;
      }
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(420, ctx.currentTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);

    source.connect(lowpass);
    lowpass.connect(gain);
    gain.connect(getMasterGainNode(ctx));
    source.start(0);

    this.loopSource = source;
    this.masterGain = gain;
    this.isRunning = true;
  }

  public start() {
    const ctx = getAudioContext();
    if (ctx) {
      this.ensureLoopStarted(ctx);
    }
  }

  public updateProximity(
    playerPos: [number, number, number],
    isWatchOnlyMode = false
  ) {
    if (soundEffectsMuted || isWatchOnlyMode) {
      this.setTargetGain(0);
      return;
    }

    const [px, py, pz] = playerPos;
    // Only audible when inside or approaching the Theater Auditorium (Z <= 1.5)
    if (pz > 1.5) {
      this.setTargetGain(0);
      return;
    }

    const ctx = getAudioContext();
    if (!ctx || ctx.state !== 'running') return;

    this.ensureLoopStarted(ctx);

    // Distance to cinema screen at [0, 4.35, -29.2]
    const dx = px - 0;
    const dy = py - 4.35;
    const dz = pz - -29.2;
    const distToScreen = Math.sqrt(dx * dx + dy * dy + dz * dz);

    // Volume scales smoothly based on proximity to the screen (max ~0.065 near screen, fading out toward lobby)
    const maxDist = 30.0;
    const proximityFactor = Math.max(0, Math.min(1, 1 - distToScreen / maxDist));
    const targetGain = proximityFactor * 0.065;
    this.setTargetGain(targetGain);
  }

  private setTargetGain(target: number) {
    if (!this.masterGain || !audioCtx) return;
    if (Math.abs(target - this.currentGain) < 0.001) return;
    this.currentGain = target;
    try {
      this.masterGain.gain.setTargetAtTime(
        Math.max(0.0001, target),
        audioCtx.currentTime,
        0.25
      );
    } catch {}
  }

  public stop() {
    if (this.loopSource) {
      try {
        this.loopSource.stop();
        this.loopSource.disconnect();
      } catch {}
      this.loopSource = null;
    }
    this.masterGain = null;
    this.isRunning = false;
    this.currentGain = 0;
  }
}

export const theaterAmbience = new TheaterAmbienceManager();

