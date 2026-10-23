import * as THREE from 'three';
import { MicPermissionState } from '../types/cinema';

export interface VoicePeer {
  peerId: string;
  connection: RTCPeerConnection;
  stream?: MediaStream;
  audioElement?: HTMLAudioElement;
  sourceNode?: MediaStreamAudioSourceNode;
  filterNode?: BiquadFilterNode;
  pannerNode?: PannerNode;
  gainNode?: GainNode;
  analyserNode?: AnalyserNode;
  dataArray?: Uint8Array;
  lastSpeakingState?: boolean;
  makingOffer?: boolean;
  ignoreOffer?: boolean;
  pendingCandidates: RTCIceCandidateInit[];
  retryCount?: number;
  retryTimer?: ReturnType<typeof setTimeout>;
}

export interface VoiceState {
  isMuted: boolean;
  isPushToTalk: boolean;
  isPushToTalkPressed: boolean;
  selectedDeviceId: string;
  isTransmitting: boolean;
  localSpeakingLevel: number;
}

// Google Free Public STUN Infrastructure
const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' }
  ],
  iceCandidatePoolSize: 4
};

export class SpatialVoiceEngine {
  private audioCtx: AudioContext | null = null;
  private localStream: MediaStream | null = null;
  private meterStream: MediaStream | null = null;
  private localSourceNode: MediaStreamAudioSourceNode | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private localFloatArray: Float32Array | null = null;
  private micGainNode: GainNode | null = null;
  private loopbackGainNode: GainNode | null = null;
  private peers = new Map<string, VoicePeer>();
  private socketEmit: ((event: string, data: any) => void) | null = null;
  private selfId: string = '';
  private gateHoldUntil: number = 0;
  private unlockListenersBound = false;

  // Reusable Vector3 to avoid per-frame allocations
  private tempForward = new THREE.Vector3();

  // Voice & Gate Configuration
  public isMuted = false;
  public isWatchOnlyMode = false;
  public inputMode: 'voice_activity' | 'push_to_talk' = 'voice_activity';
  public isPushToTalkPressed = false;
  public pttKey = 'KeyV';
  public thresholdDb = -62; // -100 to 0 dB (sensitive default so normal voices always pass)
  public inputGain = 1.0; // 0.0 to 2.0 (0% to 200%)
  public echoCancellation = true;
  public noiseSuppression = true;
  public autoGainControl = true;
  public selectedDeviceId = '';

  // Real-time status & explicit permission tracking
  public permissionState: MicPermissionState = 'prompt';
  public currentLocalDb = -100;
  public isGateOpen = false;
  public isLoopbackTesting = false;

  public onSpeakingChange?: (speakingMap: Record<string, { isSpeaking: boolean; level: number }>) => void;
  public onLocalMeterUpdate?: (meter: { db: number; isGateOpen: boolean; isSpeaking: boolean; level: number }) => void;
  public onPermissionChange?: (state: MicPermissionState) => void;

  constructor() {
    this.bindUserGestureUnlock();
  }

  private bindUserGestureUnlock() {
    if (this.unlockListenersBound || typeof window === 'undefined') return;
    this.unlockListenersBound = true;

    const resumeAudio = () => {
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
      this.peers.forEach((peer) => {
        if (peer.audioElement && peer.audioElement.paused) {
          peer.audioElement.play().catch(() => {});
        }
      });
    };

    window.addEventListener('pointerdown', resumeAudio, { passive: true });
    window.addEventListener('keydown', resumeAudio, { passive: true });
    window.addEventListener('click', resumeAudio, { passive: true });
  }

  public getAudioContext(): AudioContext {
    if (!this.audioCtx) {
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      this.audioCtx = new AudioCtxClass();
    }
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  public initialize(selfId: string, socketEmit: (event: string, data: any) => void) {
    this.selfId = selfId;
    this.socketEmit = socketEmit;
    this.bindUserGestureUnlock();
  }

  private setPermissionState(state: MicPermissionState) {
    this.permissionState = state;
    this.onPermissionChange?.(state);
  }

  // ============================================================================
  // 1. Guaranteed Microphone Permission Prompt & Live Streaming Initialization
  // ============================================================================
  public async requestMicrophonePermission(
    deviceId?: string,
    options?: {
      echoCancellation?: boolean;
      noiseSuppression?: boolean;
      autoGainControl?: boolean;
      inputGain?: number;
      thresholdDb?: number;
      inputMode?: 'voice_activity' | 'push_to_talk';
    }
  ): Promise<MicPermissionState> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.setPermissionState('no_device');
      return 'no_device';
    }

    try {
      const ok = await this.startMicrophone(deviceId, options);
      return ok ? 'granted' : this.permissionState;
    } catch {
      return this.permissionState;
    }
  }

  public async startMicrophone(
    deviceId?: string,
    options?: {
      echoCancellation?: boolean;
      noiseSuppression?: boolean;
      autoGainControl?: boolean;
      inputGain?: number;
      thresholdDb?: number;
      inputMode?: 'voice_activity' | 'push_to_talk';
    }
  ): Promise<boolean> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.setPermissionState('no_device');
      return false;
    }

    try {
      if (options) {
        if (options.echoCancellation !== undefined) this.echoCancellation = options.echoCancellation;
        if (options.noiseSuppression !== undefined) this.noiseSuppression = options.noiseSuppression;
        if (options.autoGainControl !== undefined) this.autoGainControl = options.autoGainControl;
        if (options.inputGain !== undefined) this.inputGain = options.inputGain;
        if (options.thresholdDb !== undefined) this.thresholdDb = options.thresholdDb;
        if (options.inputMode !== undefined) this.inputMode = options.inputMode;
      }

      // Stop previous tracks only after we are ready to acquire a fresh stream
      if (this.localStream) {
        this.localStream.getTracks().forEach((t) => t.stop());
        this.localStream = null;
      }
      if (this.meterStream) {
        this.meterStream.getTracks().forEach((t) => t.stop());
        this.meterStream = null;
      }

      // Primary constraint with echoCancellation & noiseSuppression
      const primaryAudioConstraints: MediaTrackConstraints = {
        echoCancellation: this.echoCancellation,
        noiseSuppression: this.noiseSuppression,
        autoGainControl: this.autoGainControl,
        ...(deviceId ? { deviceId: { ideal: deviceId } } : {})
      };

      try {
        this.localStream = await navigator.mediaDevices.getUserMedia({
          audio: primaryAudioConstraints,
          video: false
        });
      } catch (firstErr: any) {
        const errName = firstErr?.name || '';
        if (
          errName === 'NotAllowedError' ||
          errName === 'PermissionDeniedError' ||
          errName === 'SecurityError'
        ) {
          throw firstErr;
        }
        this.localStream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
          video: false
        });
      }

      // Clone a dedicated stream for the local Web Audio API meter & loopback test
      // so the raw WebRTC hardware track can be sent directly to peers without
      // ever being blocked by a suspended AudioContext!
      this.meterStream = this.localStream.clone();
      this.meterStream.getAudioTracks().forEach((track) => {
        track.enabled = true;
      });

      this.localStream.getAudioTracks().forEach((track) => {
        track.enabled = !this.isMuted && !this.isWatchOnlyMode;
      });

      // Immediately resume AudioContext right after permission is granted
      const ctx = this.getAudioContext();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      this.setPermissionState('granted');

      if (deviceId) {
        this.selectedDeviceId = deviceId;
      } else {
        const track = this.localStream.getAudioTracks()[0];
        const trackDeviceId = track?.getSettings?.()?.deviceId;
        if (trackDeviceId) {
          this.selectedDeviceId = trackDeviceId;
        }
      }

      // Disconnect previous audio graph nodes cleanly
      try {
        this.localSourceNode?.disconnect();
      } catch {}
      try {
        this.micGainNode?.disconnect();
      } catch {}

      // Local Meter & Loopback Chain:
      // meterStream -> localSourceNode -> micGainNode -> localAnalyser
      this.localSourceNode = ctx.createMediaStreamSource(this.meterStream);

      this.micGainNode = ctx.createGain();
      this.micGainNode.gain.setValueAtTime(this.inputGain, ctx.currentTime);

      this.localAnalyser = ctx.createAnalyser();
      this.localAnalyser.fftSize = 512;
      this.localAnalyser.smoothingTimeConstant = 0.5;
      this.localFloatArray = new Float32Array(this.localAnalyser.fftSize);

      this.localSourceNode.connect(this.micGainNode);
      this.micGainNode.connect(this.localAnalyser);

      // Re-link loopback test if currently active
      if (this.isLoopbackTesting) {
        this.setupLoopbackNodes();
      }

      // Open gate briefly on start so initial speech transmits immediately
      this.isGateOpen = true;
      this.gateHoldUntil = performance.now() + 1000;
      this.updateLocalTrackEnabled();

      // Attach or replace the hardware outbound audio track on all existing peer connections
      const outboundTrack = this.localStream.getAudioTracks()[0];
      if (outboundTrack) {
        this.peers.forEach((peer) => {
          this.attachTrackToPeer(peer, outboundTrack, this.localStream!);
        });
      }

      return true;
    } catch (err: any) {
      const errName = err?.name || '';
      if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        this.setPermissionState('no_device');
      } else {
        this.setPermissionState('denied');
      }
      return false;
    }
  }

  private async attachTrackToPeer(peer: VoicePeer, track: MediaStreamTrack, stream: MediaStream) {
    try {
      const pc = peer.connection;
      if (pc.signalingState === 'closed') return;

      const transceivers = pc.getTransceivers ? pc.getTransceivers() : [];
      const audioTransceiver = transceivers.find(
        (t) =>
          t.sender?.track?.kind === 'audio' ||
          t.receiver?.track?.kind === 'audio' ||
          (!t.sender?.track && t.mid !== null)
      );

      if (audioTransceiver && audioTransceiver.sender) {
        await audioTransceiver.sender.replaceTrack(track);
        if (audioTransceiver.direction === 'recvonly' || audioTransceiver.direction === 'inactive') {
          audioTransceiver.direction = 'sendrecv';
          await this.renegotiatePeer(peer.peerId);
        }
        return;
      }

      const senders = pc.getSenders();
      const audioSender = senders.find((s) => !s.track || s.track.kind === 'audio');
      if (audioSender) {
        await audioSender.replaceTrack(track);
      } else {
        pc.addTrack(track, stream);
        await this.renegotiatePeer(peer.peerId);
      }
    } catch {
      try {
        peer.connection.addTrack(track, stream);
        await this.renegotiatePeer(peer.peerId);
      } catch {}
    }
  }

  private async renegotiatePeer(targetPeerId: string) {
    const peer = this.peers.get(targetPeerId);
    if (!peer) return;
    const pc = peer.connection;
    if (pc.signalingState !== 'stable' || peer.makingOffer) return;

    try {
      peer.makingOffer = true;
      const offer = await pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: false
      });
      if (pc.signalingState !== 'stable') return;
      await pc.setLocalDescription(offer);
      this.socketEmit?.('webrtc:offer', {
        to: targetPeerId,
        offer: pc.localDescription
      });
    } catch {
    } finally {
      peer.makingOffer = false;
    }
  }

  public hasActiveMicrophone(): boolean {
    return !!this.localStream && this.permissionState === 'granted';
  }

  public async getAvailableAudioDevices(): Promise<MediaDeviceInfo[]> {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices.filter((d) => d.kind === 'audioinput');
    } catch {
      return [];
    }
  }

  public setMute(muted: boolean) {
    this.isMuted = muted;
    this.updateLocalTrackEnabled();
  }

  /**
   * Watch-Only / Cinema Focus Mode:
   * Immediately mutes all incoming WebRTC peer voice streams (remoteGain.gain.value = 0)
   * and disables local microphone transmission until Watch-Only Mode is exited.
   */
  public setWatchOnlyMode(enabled: boolean) {
    this.isWatchOnlyMode = enabled;
    if (enabled && this.isLoopbackTesting) {
      this.setLoopbackTest(false);
    }
    this.updateLocalTrackEnabled();

    if (this.audioCtx) {
      const now = this.audioCtx.currentTime;
      this.peers.forEach((peer) => {
        if (peer.gainNode) {
          peer.gainNode.gain.setValueAtTime(enabled ? 0 : 1.0, now);
          peer.gainNode.gain.value = enabled ? 0 : 1.0;
        }
        if (peer.audioElement) {
          peer.audioElement.muted = enabled || this.audioCtx?.state === 'running';
        }
      });
    }
  }

  public setInputMode(mode: 'voice_activity' | 'push_to_talk') {
    this.inputMode = mode;
    this.updateLocalTrackEnabled();
  }

  public setPushToTalkPressed(pressed: boolean) {
    this.isPushToTalkPressed = pressed;
    this.updateLocalTrackEnabled();
  }

  public setThresholdDb(db: number) {
    this.thresholdDb = Math.max(-100, Math.min(0, db));
  }

  public setInputGain(gain: number) {
    this.inputGain = Math.max(0, Math.min(2.0, gain));
    if (this.micGainNode && this.audioCtx) {
      this.micGainNode.gain.setValueAtTime(this.inputGain, this.audioCtx.currentTime);
    }
  }

  public setHardwareProcessing(options: {
    echoCancellation?: boolean;
    noiseSuppression?: boolean;
    autoGainControl?: boolean;
  }) {
    let changed = false;
    if (options.echoCancellation !== undefined && options.echoCancellation !== this.echoCancellation) {
      this.echoCancellation = options.echoCancellation;
      changed = true;
    }
    if (options.noiseSuppression !== undefined && options.noiseSuppression !== this.noiseSuppression) {
      this.noiseSuppression = options.noiseSuppression;
      changed = true;
    }
    if (options.autoGainControl !== undefined && options.autoGainControl !== this.autoGainControl) {
      this.autoGainControl = options.autoGainControl;
      changed = true;
    }

    if (changed && this.localStream) {
      this.startMicrophone(this.selectedDeviceId);
    }
  }

  // ==========================================
  // Loopback Mic Test ("Listen to Myself")
  // ==========================================
  public setLoopbackTest(enabled: boolean) {
    this.isLoopbackTesting = enabled;
    const ctx = this.getAudioContext();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    if (!enabled) {
      if (this.loopbackGainNode) {
        try {
          this.loopbackGainNode.disconnect();
        } catch {}
        this.loopbackGainNode = null;
      }
      return;
    }

    this.setupLoopbackNodes();
  }

  private setupLoopbackNodes() {
    if (!this.localSourceNode || !this.audioCtx) return;
    const ctx = this.audioCtx;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    if (this.loopbackGainNode) {
      try {
        this.loopbackGainNode.disconnect();
      } catch {}
      this.loopbackGainNode = null;
    }

    this.loopbackGainNode = ctx.createGain();
    this.loopbackGainNode.gain.setValueAtTime(1.0, ctx.currentTime);

    const sourceToRoute = this.micGainNode || this.localSourceNode;
    sourceToRoute.connect(this.loopbackGainNode);
    this.loopbackGainNode.connect(ctx.destination);
  }

  public updateLocalTrackEnabled() {
    // Keep meterStream track ALWAYS enabled so AnalyserNode and Loopback Test work continuously
    if (this.meterStream) {
      const meterTrack = this.meterStream.getAudioTracks()[0];
      if (meterTrack && !meterTrack.enabled) {
        meterTrack.enabled = true;
      }
    }

    let shouldTransmit = false;
    if (this.isMuted || this.isWatchOnlyMode) {
      shouldTransmit = false;
    } else if (this.inputMode === 'push_to_talk') {
      shouldTransmit = this.isPushToTalkPressed;
    } else {
      // Voice Activity mode: if AudioContext is suspended (cannot sample dB yet), allow transmit
      // so the user's microphone works immediately; otherwise use the voice gate + 450ms hold window
      const ctxSuspended = !this.audioCtx || this.audioCtx.state !== 'running';
      shouldTransmit = ctxSuspended || this.isGateOpen || performance.now() < this.gateHoldUntil;
    }

    if (this.localStream) {
      this.localStream.getAudioTracks().forEach((track) => {
        if (track.enabled !== shouldTransmit) {
          track.enabled = shouldTransmit;
        }
      });
    }
  }

  public isLocalTransmitting(): boolean {
    if (!this.localStream || this.isMuted || this.isWatchOnlyMode) return false;
    if (this.inputMode === 'push_to_talk') {
      return this.isPushToTalkPressed;
    }
    return this.isGateOpen || performance.now() < this.gateHoldUntil;
  }

  // ==========================================
  // Real-time dB calculation (-100 dB to 0 dB)
  // ==========================================
  public sampleLocalDecibels(): { db: number; isGateOpen: boolean; level: number } {
    if (!this.localAnalyser || !this.localFloatArray) {
      return { db: -100, isGateOpen: false, level: 0 };
    }

    this.localAnalyser.getFloatTimeDomainData(this.localFloatArray as any);
    let sum = 0;
    for (let i = 0; i < this.localFloatArray.length; i++) {
      const val = this.localFloatArray[i];
      sum += val * val;
    }
    const rms = Math.sqrt(sum / this.localFloatArray.length);

    // Convert RMS to dB: 20 * log10(max(1e-5, rms))
    const rawDb = rms > 1e-5 ? 20 * Math.log10(rms) : -100;
    const clampedDb = Math.max(-100, Math.min(0, Math.round(rawDb * 10) / 10));
    this.currentLocalDb = clampedDb;

    const now = performance.now();
    const aboveThreshold = clampedDb >= this.thresholdDb;
    if (aboveThreshold) {
      this.gateHoldUntil = now + 450; // 450ms hold so syllables and words never cut out
    }
    const gateOpen = aboveThreshold || now < this.gateHoldUntil;
    this.isGateOpen = gateOpen;
    this.updateLocalTrackEnabled();

    const normalizedLevel = Math.max(0, Math.min(1, (clampedDb + 100) / 100));

    return {
      db: clampedDb,
      isGateOpen: gateOpen,
      level: normalizedLevel
    };
  }

  // ==========================================
  // 2. WebRTC Peer-to-Peer Mesh Connections & Perfect Negotiation
  // ==========================================
  public initiateConnection(targetPeerId: string, isRetry = false) {
    if (!targetPeerId || targetPeerId === this.selfId) return;

    const existing = this.peers.get(targetPeerId);
    if (existing && !isRetry) {
      const state = existing.connection.connectionState;
      const sigState = existing.connection.signalingState;
      if (
        state === 'connected' ||
        state === 'connecting' ||
        sigState === 'have-local-offer' ||
        sigState === 'have-remote-offer'
      ) {
        return;
      }
      this.cleanupPeerNodes(existing);
    }

    const prevRetries = existing?.retryCount || 0;
    const connection = this.createPeerConnection(targetPeerId);
    const peer: VoicePeer = {
      peerId: targetPeerId,
      connection,
      makingOffer: true,
      pendingCandidates: existing?.pendingCandidates || [],
      retryCount: isRetry ? prevRetries : 0
    };
    this.peers.set(targetPeerId, peer);

    connection
      .createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: false,
        iceRestart: isRetry
      })
      .then((offer) => connection.setLocalDescription(offer))
      .then(() => {
        peer.makingOffer = false;
        this.socketEmit?.('webrtc:offer', {
          to: targetPeerId,
          offer: connection.localDescription
        });
      })
      .catch(() => {
        peer.makingOffer = false;
        this.schedulePeerRetry(targetPeerId);
      });
  }

  private schedulePeerRetry(targetPeerId: string) {
    const peer = this.peers.get(targetPeerId);
    if (!peer) return;

    const retries = peer.retryCount || 0;
    if (retries >= 5) {
      this.removePeer(targetPeerId);
      return;
    }

    if (peer.retryTimer) {
      clearTimeout(peer.retryTimer);
    }

    const delayMs = Math.min(8000, 1200 * Math.pow(1.7, retries));
    peer.retryCount = retries + 1;
    peer.retryTimer = setTimeout(() => {
      if (this.peers.has(targetPeerId)) {
        this.initiateConnection(targetPeerId, true);
      }
    }, delayMs);
  }

  private cleanupPeerNodes(peer: VoicePeer) {
    if (peer.retryTimer) {
      clearTimeout(peer.retryTimer);
      peer.retryTimer = undefined;
    }
    if (peer.audioElement) {
      try {
        peer.audioElement.pause();
        peer.audioElement.srcObject = null;
      } catch {}
      peer.audioElement = undefined;
    }
    try {
      peer.connection.onconnectionstatechange = null;
      peer.connection.oniceconnectionstatechange = null;
      peer.connection.ontrack = null;
      peer.connection.onicecandidate = null;
      peer.connection.close();
    } catch {}
    try {
      peer.gainNode?.disconnect();
      peer.pannerNode?.disconnect();
      peer.filterNode?.disconnect();
      peer.sourceNode?.disconnect();
    } catch {}
  }

  private async flushPendingCandidates(peer: VoicePeer) {
    if (!peer.connection.remoteDescription || peer.pendingCandidates.length === 0) return;
    const candidates = peer.pendingCandidates.splice(0, peer.pendingCandidates.length);
    for (const candidate of candidates) {
      try {
        await peer.connection.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {}
    }
  }

  public async handleOffer(fromPeerId: string, offer: RTCSessionDescriptionInit) {
    if (!fromPeerId || fromPeerId === this.selfId) return;

    let peer = this.peers.get(fromPeerId);
    if (peer && peer.connection.signalingState === 'closed') {
      this.cleanupPeerNodes(peer);
      peer = undefined;
    }
    if (!peer) {
      const connection = this.createPeerConnection(fromPeerId);
      peer = {
        peerId: fromPeerId,
        connection,
        makingOffer: false,
        pendingCandidates: [],
        retryCount: 0
      };
      this.peers.set(fromPeerId, peer);
    }

    const pc = peer.connection;
    const isPolite = !this.selfId || this.selfId < fromPeerId;
    const offerCollision = peer.makingOffer || pc.signalingState !== 'stable';

    peer.ignoreOffer = !isPolite && offerCollision;
    if (peer.ignoreOffer) {
      return;
    }

    try {
      if (offerCollision) {
        await Promise.all([
          pc.setLocalDescription({ type: 'rollback' } as RTCSessionDescriptionInit),
          pc.setRemoteDescription(new RTCSessionDescription(offer))
        ]);
      } else {
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
      }

      // Ensure local microphone track is attached before creating the answer
      if (this.localStream) {
        const track = this.localStream.getAudioTracks()[0];
        if (track) {
          const senders = pc.getSenders();
          const audioSender = senders.find((s) => !s.track || s.track.kind === 'audio');
          if (audioSender) {
            await audioSender.replaceTrack(track).catch(() => {});
          } else {
            pc.addTrack(track, this.localStream);
          }
        }
      }

      await this.flushPendingCandidates(peer);

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      this.socketEmit?.('webrtc:answer', {
        to: fromPeerId,
        answer: pc.localDescription
      });
    } catch {}
  }

  public async handleAnswer(fromPeerId: string, answer: RTCSessionDescriptionInit) {
    const peer = this.peers.get(fromPeerId);
    if (!peer) return;

    try {
      if (peer.connection.signalingState === 'have-local-offer') {
        await peer.connection.setRemoteDescription(new RTCSessionDescription(answer));
        await this.flushPendingCandidates(peer);
      }
    } catch {}
  }

  public async handleIceCandidate(fromPeerId: string, candidate: RTCIceCandidateInit) {
    if (!fromPeerId || !candidate) return;

    let peer = this.peers.get(fromPeerId);
    if (!peer) {
      const connection = this.createPeerConnection(fromPeerId);
      peer = {
        peerId: fromPeerId,
        connection,
        makingOffer: false,
        pendingCandidates: [candidate],
        retryCount: 0
      };
      this.peers.set(fromPeerId, peer);
      return;
    }

    if (peer.ignoreOffer) return;

    if (!peer.connection.remoteDescription || !peer.connection.remoteDescription.type) {
      peer.pendingCandidates.push(candidate);
      return;
    }

    try {
      await peer.connection.addIceCandidate(new RTCIceCandidate(candidate));
    } catch {}
  }

  public removePeer(peerId: string) {
    const peer = this.peers.get(peerId);
    if (peer) {
      this.cleanupPeerNodes(peer);
      this.peers.delete(peerId);
    }
  }

  private createPeerConnection(targetPeerId: string): RTCPeerConnection {
    const pc = new RTCPeerConnection(ICE_SERVERS);

    if (this.localStream && this.localStream.getAudioTracks().length > 0) {
      this.localStream.getAudioTracks().forEach((track) => {
        pc.addTrack(track, this.localStream!);
      });
    } else {
      // Reserve bidirectional audio transceiver even if mic permission is still pending
      try {
        pc.addTransceiver('audio', { direction: 'sendrecv' });
      } catch {}
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.socketEmit?.('webrtc:ice-candidate', {
          to: targetPeerId,
          candidate: event.candidate
        });
      }
    };

    // Route remote audio stream into Web Audio API 3D HRTF Spatial Graph
    pc.ontrack = (event) => {
      const stream =
        event.streams && event.streams[0]
          ? event.streams[0]
          : new MediaStream([event.track]);

      const peer = this.peers.get(targetPeerId);
      if (peer) {
        peer.retryCount = 0;
        if (peer.retryTimer) {
          clearTimeout(peer.retryTimer);
          peer.retryTimer = undefined;
        }
      }
      this.setupRemoteAudioGraph(targetPeerId, stream);
    };

    const handleStateCheck = () => {
      const state = pc.connectionState;
      const iceState = pc.iceConnectionState;

      if (state === 'connected' || iceState === 'connected' || iceState === 'completed') {
        const peer = this.peers.get(targetPeerId);
        if (peer) {
          peer.retryCount = 0;
          if (peer.retryTimer) {
            clearTimeout(peer.retryTimer);
            peer.retryTimer = undefined;
          }
        }
      } else if (state === 'failed' || iceState === 'failed') {
        try {
          pc.restartIce?.();
        } catch {}
        this.schedulePeerRetry(targetPeerId);
      } else if (state === 'disconnected' || iceState === 'disconnected') {
        this.schedulePeerRetry(targetPeerId);
      }
    };

    pc.onconnectionstatechange = handleStateCheck;
    pc.oniceconnectionstatechange = handleStateCheck;

    return pc;
  }

  // =========================================================================
  // 3. 3D Spatial Audio Graph (Source -> LowPass -> HRTF Panner -> Gain -> Dest)
  // =========================================================================
  private setupRemoteAudioGraph(peerId: string, stream: MediaStream) {
    const peer = this.peers.get(peerId);
    if (!peer) return;

    // Clean up any previous audio nodes on this peer before re-attaching
    if (peer.audioElement) {
      try {
        peer.audioElement.pause();
        peer.audioElement.srcObject = null;
      } catch {}
    }
    try {
      peer.gainNode?.disconnect();
      peer.pannerNode?.disconnect();
      peer.filterNode?.disconnect();
      peer.sourceNode?.disconnect();
    } catch {}

    const ctx = this.getAudioContext();

    // CRITICAL CHROMIUM WEBRTC FIX:
    // Chrome/Edge require a hidden HTMLAudioElement with srcObject = stream to actively pull
    // decoded audio frames from a WebRTC remote MediaStream into AudioContext.createMediaStreamSource!
    const audioEl = new Audio();
    audioEl.srcObject = stream;
    audioEl.autoplay = true;
    (audioEl as any).playsInline = true;
    // Mute the raw HTMLAudioElement when AudioContext is running so only the 3D spatial WebAudio graph outputs sound;
    // if AudioContext is still suspended, let HTMLAudioElement play directly as fallback so voice is never silent!
    audioEl.muted = this.isWatchOnlyMode || ctx.state === 'running';
    audioEl.volume = 1.0;
    audioEl.play().catch(() => {});

    const sourceNode = ctx.createMediaStreamSource(stream);

    const filterNode = ctx.createBiquadFilter();
    filterNode.type = 'lowpass';
    filterNode.frequency.setValueAtTime(20000, ctx.currentTime);
    filterNode.Q.setValueAtTime(0.7, ctx.currentTime);

    const pannerNode = ctx.createPanner();
    pannerNode.panningModel = 'HRTF';
    pannerNode.distanceModel = 'inverse';
    pannerNode.refDistance = 3.5;
    pannerNode.maxDistance = 65.0;
    pannerNode.rolloffFactor = 0.85;
    pannerNode.coneInnerAngle = 360;

    const gainNode = ctx.createGain();
    gainNode.gain.setValueAtTime(this.isWatchOnlyMode ? 0 : 1.0, ctx.currentTime);

    const analyserNode = ctx.createAnalyser();
    analyserNode.fftSize = 256;
    const dataArray = new Uint8Array(analyserNode.frequencyBinCount);

    sourceNode.connect(filterNode);
    filterNode.connect(pannerNode);
    pannerNode.connect(gainNode);
    gainNode.connect(ctx.destination);
    sourceNode.connect(analyserNode);

    peer.stream = stream;
    peer.audioElement = audioEl;
    peer.sourceNode = sourceNode;
    peer.filterNode = filterNode;
    peer.pannerNode = pannerNode;
    peer.gainNode = gainNode;
    peer.analyserNode = analyserNode;
    peer.dataArray = dataArray;
  }

  // =========================================================================
  // 4. Frame Loop: Update 3D Camera Listener & Peer Positions/Acoustics
  // =========================================================================
  public updateSpatialAudioFrame(
    camera: THREE.Camera,
    localPos: [number, number, number],
    playerPositions: Record<string, [number, number, number]>,
    isTheaterVideoPlaying: boolean,
    isLocalSitting: boolean,
    sittingMap: Record<string, boolean>
  ) {
    if (!this.audioCtx) return;
    const ctx = this.audioCtx;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const listener = ctx.listener;

    // 1. Update AudioListener position to match local 3D camera
    const camPos = camera.position;
    if (listener.positionX) {
      listener.positionX.setValueAtTime(camPos.x, ctx.currentTime);
      listener.positionY.setValueAtTime(camPos.y, ctx.currentTime);
      listener.positionZ.setValueAtTime(camPos.z, ctx.currentTime);
    } else {
      (listener as any).setPosition(camPos.x, camPos.y, camPos.z);
    }

    // Update orientation to match camera forward and up vectors
    camera.getWorldDirection(this.tempForward);
    const up = camera.up;

    if (listener.forwardX) {
      listener.forwardX.setValueAtTime(this.tempForward.x, ctx.currentTime);
      listener.forwardY.setValueAtTime(this.tempForward.y, ctx.currentTime);
      listener.forwardZ.setValueAtTime(this.tempForward.z, ctx.currentTime);
      listener.upX.setValueAtTime(up.x, ctx.currentTime);
      listener.upY.setValueAtTime(up.y, ctx.currentTime);
      listener.upZ.setValueAtTime(up.z, ctx.currentTime);
    } else {
      (listener as any).setOrientation(
        this.tempForward.x,
        this.tempForward.y,
        this.tempForward.z,
        up.x,
        up.y,
        up.z
      );
    }

    const speakingStatus: Record<string, { isSpeaking: boolean; level: number }> = {};

    // Local player speaking check & dB gate evaluation
    if (this.localAnalyser) {
      const { db, isGateOpen } = this.sampleLocalDecibels();
      const isTransmitting = this.isLocalTransmitting();
      const isActivelySpeaking = isTransmitting && db >= this.thresholdDb;
      const level = isActivelySpeaking ? Math.min(1, Math.max(0.08, (db + 75) / 55)) : 0;
      speakingStatus[this.selfId] = {
        isSpeaking: isActivelySpeaking,
        level
      };
      this.onLocalMeterUpdate?.({
        db,
        isGateOpen,
        isSpeaking: isActivelySpeaking,
        level
      });
    } else {
      this.updateLocalTrackEnabled();
    }

    // 2. Update each remote peer's PannerNode, BiquadFilter, and GainNode
    this.peers.forEach((peer, peerId) => {
      if (!peer.pannerNode || !peer.filterNode || !peer.gainNode) {
        return;
      }

      // If Watch-Only / Focus Mode is active, mute all incoming voice streams
      if (this.isWatchOnlyMode) {
        peer.gainNode.gain.setValueAtTime(0, ctx.currentTime);
        peer.gainNode.gain.value = 0;
        if (peer.audioElement) {
          peer.audioElement.muted = true;
        }
        speakingStatus[peerId] = { isSpeaking: false, level: 0 };
        return;
      }

      const peerPos = playerPositions[peerId] || localPos;

      const panner = peer.pannerNode;
      if (panner.positionX) {
        panner.positionX.setValueAtTime(peerPos[0], ctx.currentTime);
        panner.positionY.setValueAtTime(peerPos[1] + 1.5, ctx.currentTime);
        panner.positionZ.setValueAtTime(peerPos[2], ctx.currentTime);
      } else {
        (panner as any).setPosition(peerPos[0], peerPos[1] + 1.5, peerPos[2]);
      }

      const dist = Math.hypot(
        localPos[0] - peerPos[0],
        localPos[1] - peerPos[1],
        localPos[2] - peerPos[2]
      );

      const isLocalInTheater = localPos[2] < -2.0;
      const isPeerInTheater = peerPos[2] < -2.0;
      const isLocalSeated = isLocalSitting;
      const isPeerSeated = !!sittingMap[peerId];

      const isWhisperMode =
        isLocalInTheater && isPeerInTheater && isTheaterVideoPlaying && (isLocalSeated || isPeerSeated);
      const refDist = isWhisperMode ? 3.0 : 4.5;
      const maxDist = 65.0;

      panner.refDistance = refDist;
      panner.maxDistance = maxDist;
      panner.rolloffFactor = 0.75;

      let distGain = refDist / (refDist + 0.65 * Math.max(0, dist - refDist));
      distGain = Math.max(0.22, Math.min(1.25, distGain));

      const isSeparatedByDividingWall =
        (localPos[2] > 0.5 && peerPos[2] < -0.5) || (localPos[2] < -0.5 && peerPos[2] > 0.5);

      let targetFreq = 20000;
      if (isSeparatedByDividingWall) {
        distGain *= 0.45;
        targetFreq = 1800;
      } else {
        const t = Math.max(0, Math.min(1, (dist - refDist) / (maxDist - refDist)));
        targetFreq = Math.round(20000 * Math.pow(3500 / 20000, t));
      }

      peer.gainNode.gain.setValueAtTime(distGain, ctx.currentTime);
      peer.filterNode.frequency.setValueAtTime(targetFreq, ctx.currentTime);

      // Ensure HTMLAudioElement bridge stays playing for Chromium WebRTC decoding,
      // and acts as an audible fallback if AudioContext hasn't transitioned to 'running' yet
      if (peer.audioElement) {
        if (peer.audioElement.paused) {
          peer.audioElement.play().catch(() => {});
        }
        const ctxRunning = ctx.state === 'running';
        peer.audioElement.muted = ctxRunning;
        if (!ctxRunning) {
          peer.audioElement.volume = Math.max(0, Math.min(1, distGain));
        }
      }

      if (peer.analyserNode && peer.dataArray) {
        peer.analyserNode.getByteTimeDomainData(peer.dataArray as any);
        const rms = this.calculateRMS(peer.dataArray);
        speakingStatus[peerId] = {
          isSpeaking: rms > 0.02,
          level: Math.min(1, rms * 5)
        };
      }
    });

    this.onSpeakingChange?.(speakingStatus);
  }

  private calculateRMS(dataArray: Uint8Array): number {
    let sum = 0;
    for (let i = 0; i < dataArray.length; i++) {
      const normalized = (dataArray[i] - 128) / 128;
      sum += normalized * normalized;
    }
    return Math.sqrt(sum / dataArray.length);
  }

  public getConnectedPeerCount(): number {
    return this.peers.size;
  }
}

export const spatialVoice = new SpatialVoiceEngine();
