/**
 * Open-Source CC0 Physical-Modeling Acoustic Sound Effects Engine (Pure Data / SuperCollider / Csound algorithms).
 * Soft, gentle acoustic PCM models with comfortable volume levels:
 * - Video Play: Ultra-soft, warm acoustic rising tone (lowpass filtered, non-intrusive)
 * - Video Pause: Gentle, mellow acoustic descending tone (subtle tape-soft cue)
 * - Popcorn Kernel Pop: Muffled warm acoustic steam-rupture impulse
 * - Popcorn Multi-Crunch: Soft 4-grain starch micro-fracture foley
 * - Applause / Handclaps: Soft studio multi-person palm-cavity resonance
 * - Celebration Swell: Warm gentle acoustic brass/string harmonic ensemble
 * - Cinema Intermission Marimba Chime: Soft mellow rosewood bar strike with tube resonator
 * - Velvet Seat Foley: Soft upholstered fabric friction + damped cushion compression
 */

let audioCtx: AudioContext | null = null;
let masterOutputGainNode: GainNode | null = null;
let masterVolumeLevel = 0.85;
let soundEffectsMuted = false;

// Sound effects master attenuation factor so effects are gentle, non-jarring, and comfortable
const SFX_GLOBAL_ATTENUATION = 0.35;

export const setSoundEffectsMuted = (muted: boolean) => {
  soundEffectsMuted = muted;
};

export const setMasterAudioVolume = (volume: number) => {
  masterVolumeLevel = Math.max(0, Math.min(1.0, volume));
  if (masterOutputGainNode && audioCtx) {
    try {
      const targetGain = masterVolumeLevel * SFX_GLOBAL_ATTENUATION;
      masterOutputGainNode.gain.setTargetAtTime(
        targetGain,
        audioCtx.currentTime,
        0.025
      );
      masterOutputGainNode.gain.value = targetGain;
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
    masterOutputGainNode.gain.setValueAtTime(masterVolumeLevel * SFX_GLOBAL_ATTENUATION, ctx.currentTime);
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
      channelData[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.8) * 0.22;
    }
  }
  cachedRoomImpulse = impulse;
  return impulse;
}

/**
 * 1. Ultra-Soft, Gentle Video Play Cue (Warm Acoustic Rising Interval: C4 -> E4)
 * Soothing, subtle, and lowpass-filtered so video starts feel calm and natural.
 */
export const playVideoPlaySound = () => {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  const notes = [
    { freq: 261.63, offset: 0, dur: 0.28 },
    { freq: 329.63, offset: 0.08, dur: 0.35 }
  ];

  notes.forEach(({ freq, offset, dur }) => {
    const t0 = now + offset;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);

    for (let i = 0; i < len; i++) {
      const sec = i / ctx.sampleRate;
      const attack = Math.min(1, sec / 0.035);
      const decay = Math.exp(-sec * 8.5);
      // Pure sine fundamental with soft warm second harmonic
      const sample = Math.sin(2 * Math.PI * freq * sec) * 0.85 + Math.sin(2 * Math.PI * freq * 2 * sec) * 0.15;
      data[i] = sample * attack * decay * 0.18;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(650, t0);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.75, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(getMasterGainNode(ctx));
    src.start(t0);
  });
};

/**
 * 2. Ultra-Soft, Gentle Video Pause Cue (Warm Mellow Descending Interval: E4 -> C4)
 * Lowpass-filtered at 520Hz with soft rounded envelope.
 */
export const playVideoPauseSound = () => {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  const notes = [
    { freq: 329.63, offset: 0, dur: 0.25 },
    { freq: 261.63, offset: 0.07, dur: 0.32 }
  ];

  notes.forEach(({ freq, offset, dur }) => {
    const t0 = now + offset;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);

    for (let i = 0; i < len; i++) {
      const sec = i / ctx.sampleRate;
      const attack = Math.min(1, sec / 0.035);
      const decay = Math.exp(-sec * 9.2);
      const sample = Math.sin(2 * Math.PI * freq * sec) * 0.90 + Math.sin(2 * Math.PI * freq * 2 * sec) * 0.10;
      data[i] = sample * attack * decay * 0.15;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, t0);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.70, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(getMasterGainNode(ctx));
    src.start(t0);
  });
};

/**
 * 3. Soft Acoustic Popcorn Kernel Pop Model
 * Muffled dual-pop with warm paper bucket cavity resonance.
 */
export const playPopcornSound = () => {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  const popOffsets = [0, 0.085];
  popOffsets.forEach((offset, idx) => {
    const t0 = now + offset;
    const dur = 0.10;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);

    for (let i = 0; i < len; i++) {
      const sec = i / ctx.sampleRate;
      const pitchEnv = 70 + 200 * Math.exp(-sec * 70);
      const bodyWave = Math.sin(2 * Math.PI * pitchEnv * sec) * Math.exp(-sec * 40);
      const crispSnap = (Math.random() * 2 - 1) * Math.exp(-sec * 110) * 0.35;
      data[i] = (bodyWave * 0.70 + crispSnap) * (idx === 0 ? 0.75 : 0.55);
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(idx === 0 ? 580 : 680, t0);
    filter.Q.setValueAtTime(1.2, t0);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.18, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(getMasterGainNode(ctx));
    src.start(t0);
  });
};

/**
 * 4. Gentle Studio Applause / Handclap Acoustic Model
 */
export const playClapSound = () => {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  const convolver = ctx.createConvolver();
  convolver.buffer = getCinemaRoomImpulse(ctx);
  const wetGain = ctx.createGain();
  wetGain.gain.setValueAtTime(0.15, now);
  convolver.connect(wetGain);
  wetGain.connect(getMasterGainNode(ctx));

  const clapStrikes = [0, 0.012, 0.026, 0.098, 0.198];
  clapStrikes.forEach((delay, idx) => {
    const startTime = now + delay;
    const dur = 0.090;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);

    for (let i = 0; i < len; i++) {
      const sec = i / ctx.sampleRate;
      const white = Math.random() * 2 - 1;
      const env = Math.exp(-sec * (idx < 3 ? 55 : 42));
      data[i] = white * env * 0.6;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const palmFilter = ctx.createBiquadFilter();
    palmFilter.type = 'bandpass';
    palmFilter.frequency.setValueAtTime(950 + (idx % 3) * 120, startTime);
    palmFilter.Q.setValueAtTime(2.2, startTime);

    const strikeGain = ctx.createGain();
    const amp = idx < 3 ? 0.12 : 0.09;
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
 * 5. Warm, Gentle Celebration Swell
 */
export const playCheerSound = () => {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  const masterFilter = ctx.createBiquadFilter();
  masterFilter.type = 'lowpass';
  masterFilter.frequency.setValueAtTime(800, now);
  masterFilter.frequency.exponentialRampToValueAtTime(1800, now + 0.18);
  masterFilter.frequency.exponentialRampToValueAtTime(950, now + 0.65);

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.001, now);
  masterGain.gain.linearRampToValueAtTime(0.12, now + 0.06);
  masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);

  masterFilter.connect(masterGain);
  masterGain.connect(getMasterGainNode(ctx));

  const notes = [349.23, 440.0, 523.25, 659.25];
  notes.forEach((freq, idx) => {
    const startTime = now + idx * 0.028;
    const dur = 0.50;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);

    for (let i = 0; i < len; i++) {
      const sec = i / ctx.sampleRate;
      const attack = Math.min(1, sec / 0.04);
      const decay = Math.exp(-sec * 5.2);
      const vib = Math.sin(2 * Math.PI * 4.8 * sec) * 0.002;
      const w = 2 * Math.PI * freq * (1 + vib) * sec;
      const sample = Math.sin(w) * 0.65 + Math.sin(w * 2) * 0.20;
      data[i] = sample * attack * decay * 0.22;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(masterFilter);
    src.start(startTime);
  });
};

/**
 * 6. Soft Mellow Marimba Chime (Resync / Notice)
 * Mellow wooden tone with soft yarn mallet and lowpass warm filter.
 */
export const playChimeSound = () => {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  const bars = [
    { freq: 440.0, offset: 0, dur: 0.42 },
    { freq: 554.37, offset: 0.09, dur: 0.55 }
  ];

  bars.forEach(({ freq, offset, dur }) => {
    const t0 = now + offset;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);

    for (let i = 0; i < len; i++) {
      const sec = i / ctx.sampleRate;
      const attack = Math.min(1, sec / 0.02);
      const mode1 = Math.sin(2 * Math.PI * freq * sec) * Math.exp(-sec * 7.5);
      const mode2 = Math.sin(2 * Math.PI * (freq * 2.0) * sec) * Math.exp(-sec * 22) * 0.12;
      data[i] = (mode1 + mode2) * attack * 0.16;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(750, t0);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.65, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(getMasterGainNode(ctx));
    src.start(t0);
  });
};

/**
 * 7. Soft Upholstered Theater Seat Cushion Foley Model
 */
export const playSitSound = () => {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const dur = 0.20;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);

  for (let i = 0; i < len; i++) {
    const sec = i / ctx.sampleRate;
    const f = 40 + 45 * Math.exp(-sec * 26);
    const cushionThud = Math.sin(2 * Math.PI * f * sec) * Math.exp(-sec * 22) * 0.35;
    const clothEnv = Math.sin((Math.min(sec, 0.14) / 0.14) * Math.PI) * Math.exp(-sec * 15);
    const clothNoise = (Math.random() * 2 - 1) * clothEnv * 0.08;
    data[i] = cushionThud + clothNoise;
  }

  const src = ctx.createBufferSource();
  src.buffer = buf;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(450, now);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.16, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(getMasterGainNode(ctx));
  src.start(now);
};

/**
 * 8. Soft Granular Popcorn Crunch Foley Model
 */
export const playPopcornCrunchSound = () => {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  const biteTimes = [0, 0.085, 0.18, 0.26];
  biteTimes.forEach((offset, idx) => {
    const t0 = now + offset;
    const dur = 0.070;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);

    for (let i = 0; i < len; i++) {
      const sec = i / ctx.sampleRate;
      const impulse = Math.random() < 0.20 ? (Math.random() * 2 - 1) * 0.8 : (Math.random() * 2 - 1) * 0.20;
      const jawResonance = Math.sin(2 * Math.PI * (260 - idx * 20) * sec) * Math.exp(-sec * 45) * 0.22;
      const env = Math.sin((sec / dur) * Math.PI) * Math.exp(-sec * 24);
      data[i] = (impulse + jawResonance) * env;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(1050 + ((idx * 160) % 380), t0);
    formant.Q.setValueAtTime(1.8, t0);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14 - idx * 0.02, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

    src.connect(formant);
    formant.connect(gain);
    gain.connect(getMasterGainNode(ctx));
    src.start(t0);
  });
};

/**
 * 9. Procedural Melamine & Wood Audio Synthesizer for Turkish Okey 101 Table
 * Zero external audio files, zero server overhead, with 3D Lobby Spatial Proximity Attenuation.
 */
export const OKEY_TABLE_SOUND_WORLD_POS: [number, number, number] = [10.4, 0, 13.5];

let currentListenerPos: [number, number, number] = [0, 0, 19.5];

export const setSoundListenerPosition = (pos: [number, number, number]) => {
  currentListenerPos = [pos[0], pos[1], pos[2]];
};

function getOkeySpatialAttenuation(overridePos?: [number, number, number]): number {
  const pos = overridePos || currentListenerPos;
  // Players inside the Cinema Auditorium (Z < 0) hear 0% of the Okey table sounds so movie audio is never disturbed
  if (pos[2] < 0) {
    return 0;
  }
  const dist = Math.hypot(
    pos[0] - OKEY_TABLE_SOUND_WORLD_POS[0],
    pos[2] - OKEY_TABLE_SOUND_WORLD_POS[2]
  );
  // Seated players and spectators within 6m hear crisp melamine tile clacks clearly
  if (dist <= 6.0) {
    return 1.0 - (dist / 6.0) * 0.22;
  }
  // Smooth lobby attenuation beyond 6m up to 22m
  if (dist >= 22.0) {
    return 0;
  }
  const t = (dist - 6.0) / 16.0;
  return 0.78 * Math.pow(1 - t, 1.85);
}

function triggerSingleMelamineClack(
  ctx: AudioContext,
  startTime: number,
  spatialGain: number,
  pitchScale = 1.0,
  volumeScale = 1.0
) {
  const noiseDur = 0.025;
  const noiseLen = Math.max(1, Math.floor(ctx.sampleRate * noiseDur));
  const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
  const data = noiseBuf.getChannelData(0);
  for (let i = 0; i < noiseLen; i++) {
    const sec = i / ctx.sampleRate;
    data[i] = (Math.random() * 2 - 1) * Math.exp(-sec * 135);
  }

  const noiseSrc = ctx.createBufferSource();
  noiseSrc.buffer = noiseBuf;

  const bandpass = ctx.createBiquadFilter();
  bandpass.type = 'bandpass';
  bandpass.frequency.setValueAtTime(2900 * pitchScale, startTime);
  bandpass.Q.setValueAtTime(3.8, startTime);

  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.32 * spatialGain * volumeScale, startTime);
  noiseGain.gain.exponentialRampToValueAtTime(0.0008, startTime + noiseDur);

  noiseSrc.connect(bandpass);
  bandpass.connect(noiseGain);
  noiseGain.connect(getMasterGainNode(ctx));
  noiseSrc.start(startTime);

  // High-density melamine sine ping (1200Hz -> 400Hz over 0.02s)
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(1200 * pitchScale, startTime);
  osc.frequency.exponentialRampToValueAtTime(400 * pitchScale, startTime + 0.02);

  const oscGain = ctx.createGain();
  oscGain.gain.setValueAtTime(0.24 * spatialGain * volumeScale, startTime);
  oscGain.gain.exponentialRampToValueAtTime(0.0008, startTime + 0.022);

  osc.connect(oscGain);
  oscGain.connect(getMasterGainNode(ctx));
  osc.start(startTime);
  osc.stop(startTime + 0.024);
}

export const playOkeySound = (
  type: 'discard_slap' | 'draw_clack' | 'meld_open' | 'shuffle_rattle',
  listenerPos?: [number, number, number]
) => {
  const spatialGain = getOkeySpatialAttenuation(listenerPos);
  if (spatialGain <= 0.005) return;

  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  if (type === 'discard_slap') {
    // 1. Classic Loud "Şak!" Tile Discard onto Table Corner:
    // Crisp short white-noise burst (duration: 0.045s, BiquadFilterNode bandpass at 1800Hz, Q: 3.5)
    const noiseDur = 0.045;
    const noiseLen = Math.max(1, Math.floor(ctx.sampleRate * noiseDur));
    const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) {
      const sec = i / ctx.sampleRate;
      data[i] = (Math.random() * 2 - 1) * Math.exp(-sec * 85);
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.setValueAtTime(1800, now);
    bandpass.Q.setValueAtTime(3.5, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.55 * spatialGain, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + noiseDur);

    noiseSrc.connect(bandpass);
    bandpass.connect(noiseGain);
    noiseGain.connect(getMasterGainNode(ctx));
    noiseSrc.start(now);

    // Punchy wooden-table resonant thud (OscillatorNode triangle wave dropping rapidly from 260Hz to 65Hz over 0.06s)
    const thudOsc = ctx.createOscillator();
    thudOsc.type = 'triangle';
    thudOsc.frequency.setValueAtTime(260, now);
    thudOsc.frequency.exponentialRampToValueAtTime(65, now + 0.06);

    const thudGain = ctx.createGain();
    thudGain.gain.setValueAtTime(0.48 * spatialGain, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    thudOsc.connect(thudGain);
    thudGain.connect(getMasterGainNode(ctx));
    thudOsc.start(now);
    thudOsc.stop(now + 0.068);
    return;
  }

  if (type === 'draw_clack') {
    // 2. Crisp Melamine Tile Draw / Rack Click
    triggerSingleMelamineClack(ctx, now, spatialGain, 1.0, 1.0);
    return;
  }

  if (type === 'meld_open') {
    // 3. Rapid Cascade Clack When Opening 101 / Pairs onto Felt (5 clacks 35ms apart with ±8% pitch variation)
    for (let i = 0; i < 5; i++) {
      const offset = i * 0.035;
      const pitchVar = 0.92 + Math.random() * 0.16;
      triggerSingleMelamineClack(ctx, now + offset, spatialGain, pitchVar, 0.95);
    }
    return;
  }

  if (type === 'shuffle_rattle') {
    // 4. Tile Mixing at Round Start (0.6-second rhythmic cluster of randomized low-volume melamine clicks)
    const clickCount = 14;
    for (let i = 0; i < clickCount; i++) {
      const offset = (i / clickCount) * 0.56 + Math.random() * 0.025;
      const pitchVar = 0.86 + Math.random() * 0.28;
      const env = Math.sin(((i + 0.5) / clickCount) * Math.PI);
      triggerSingleMelamineClack(ctx, now + offset, spatialGain, pitchVar, 0.55 * env);
    }
  }
};

/**
 * 10. Theater Area Ambience Manager (Background noise disabled for clean cinema audio)
 */
class TheaterAmbienceManager {
  public start() {
    // Intentionally silent — no background static or projector hum noise
  }

  public updateProximity(
    playerPos: [number, number, number],
    _isWatchOnlyMode = false
  ) {
    setSoundListenerPosition(playerPos);
  }

  public stop() {
    // Intentionally silent
  }
}

export const theaterAmbience = new TheaterAmbienceManager();

