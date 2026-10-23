import React, { useRef, useEffect, useCallback } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { SafeHtml as Html } from './SafeHtml';
import { CinemaState, MutablePlayerTarget } from '../../types/cinema';

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<any> | null = null;

function loadYouTubeIframeAPI(): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject();
  if (window.YT && window.YT.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const existingScript = document.querySelector(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (prevCallback) prevCallback();
      resolve(window.YT);
    };

    if (!existingScript) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      document.head.appendChild(tag);
    } else if (window.YT && window.YT.Player) {
      resolve(window.YT);
    }
  });

  return ytApiPromise;
}

// Exact 16:9 Cinema Screen dimensions inside the stage proscenium arch:
// Width = 11.2m (X: -5.6 to +5.6, inside speakers at X = ±9.5)
// Height = 6.3m (Y: 1.20 to 7.50, above stage at Y = 1.03 and below valance at Y = 7.60)
// Position = [0, 4.35, -29.2] (flush against auditorium front wall at Z = -29.8)
const SCREEN_WIDTH = 11.2;
const SCREEN_HEIGHT = 6.3;
const SCREEN_POS: [number, number, number] = [0, 4.35, -29.2];

const SCREEN_CUTOUT_GEO = new THREE.PlaneGeometry(SCREEN_WIDTH, SCREEN_HEIGHT);
// Hardware WebGL Depth-Buffer Punch-Through Material:
// Renders in the transparent pass (after opaque walls/stage/seats/avatars) with depthTest: true.
// Wherever no closer 3D prop (Z > -29.2) occludes the screen, ZeroFactor CustomBlending writes
// RGBA = (0, 0, 0, 0) directly into the WebGL framebuffer, punching a crystal-clear window
// to the underlay YouTube portal while preserving 100% 3D prop occlusion!
const SCREEN_CUTOUT_MAT = new THREE.MeshBasicMaterial({
  color: '#000000',
  opacity: 0,
  transparent: true,
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendSrc: THREE.ZeroFactor,
  blendDst: THREE.ZeroFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.ZeroFactor,
  depthWrite: true,
  depthTest: true,
  fog: false
});

const SCREEN_BACKING_GEO = new THREE.BoxGeometry(SCREEN_WIDTH + 0.35, SCREEN_HEIGHT + 0.35, 0.16);
const SCREEN_BEZEL_GEO = new THREE.BoxGeometry(SCREEN_WIDTH + 0.75, SCREEN_HEIGHT + 0.75, 0.12);
const SCREEN_BACKING_MAT = new THREE.MeshLambertMaterial({ color: '#050507' });
const SCREEN_BEZEL_MAT = new THREE.MeshLambertMaterial({ color: '#18181b' });

interface CinemaScreenProps {
  cinemaState: CinemaState;
  selfId?: string;
  playersRef?: React.MutableRefObject<Record<string, MutablePlayerTarget>>;
  screenPortalRef?: React.RefObject<HTMLDivElement | null>;
  isWatchOnlyMode?: boolean;
  masterVolume?: number;
  videoVolume?: number;
  antiTrollProtection?: boolean;
  isServerSynced?: boolean;
  resyncTrigger?: number;
  onVideoDuration?: (videoId: string, duration: number) => void;
  onVideoEnded?: (videoId: string) => void;
}

export const CinemaScreen: React.FC<CinemaScreenProps> = ({
  cinemaState,
  selfId = '',
  playersRef,
  screenPortalRef,
  isWatchOnlyMode = false,
  masterVolume = 1.0,
  videoVolume = 0.85,
  antiTrollProtection = true,
  isServerSynced = true,
  resyncTrigger = 0,
  onVideoDuration,
  onVideoEnded
}) => {
  const { camera } = useThree();
  const screenOuterWrapperRef = useRef<HTMLDivElement>(null);
  const playerContainerRef = useRef<HTMLDivElement>(null);
  const ytPlayerRef = useRef<any>(null);
  const isPlayerReadyRef = useRef<boolean>(false);
  const loadedVideoIdRef = useRef<string>('');
  const lastLoadOrSeekAtRef = useRef<number>(0);
  const cinemaStateRef = useRef<CinemaState>(cinemaState);
  const volumeRef = useRef<number>(25);
  const masterVolumeRef = useRef<number>(masterVolume);
  const videoVolumeRef = useRef<number>(videoVolume);
  const antiTrollRef = useRef<boolean>(antiTrollProtection);
  const softRampStartAtRef = useRef<number>(0);
  const lastVisibleStateRef = useRef<boolean>(true);
  const lastZoneCheckTimeRef = useRef<number>(0);
  const needsUserGestureUnmuteRef = useRef<boolean>(false);
  const camDirRef = useRef<THREE.Vector3>(new THREE.Vector3());

  cinemaStateRef.current = cinemaState;
  masterVolumeRef.current = Math.max(0, Math.min(1, masterVolume));
  videoVolumeRef.current = Math.max(0, Math.min(1, videoVolume));
  antiTrollRef.current = antiTrollProtection;

  const getEffectiveYouTubeVolume = useCallback(() => {
    const rawVol = Math.round(
      volumeRef.current * videoVolumeRef.current * masterVolumeRef.current
    );
    const maxSafeCeiling = antiTrollRef.current ? 75 : 100;
    const cappedVol = Math.max(0, Math.min(maxSafeCeiling, rawVol));

    // If Anti-Troll Protection is active and a new video just loaded, ramp volume smoothly over 1.8s
    if (antiTrollRef.current && softRampStartAtRef.current > 0) {
      const elapsedRamp = (Date.now() - softRampStartAtRef.current) / 1800;
      if (elapsedRamp < 1.0) {
        const rampFactor = 0.3 + 0.7 * Math.max(0, elapsedRamp);
        return Math.round(cappedVol * rampFactor);
      }
    }
    return cappedVol;
  }, []);

  const computeTargetSeconds = useCallback((state: CinemaState): number => {
    if (state.isPaused || !state.playing) {
      return Math.max(0, state.pausedAtElapsed || state.currentTime || 0);
    }
    if (state.clientReceivedAt) {
      const localDeltaSec = Math.max(0, (Date.now() - state.clientReceivedAt) / 1000);
      const baseElapsed =
        typeof state.currentTime === 'number' && state.currentTime >= 0
          ? state.currentTime
          : state.serverTime
          ? Math.max(0, (state.serverTime - state.startedAt) / 1000)
          : 0;
      return Math.max(0, baseElapsed + localDeltaSec);
    }
    if (state.serverTime) {
      return Math.max(0, (state.serverTime - state.startedAt) / 1000);
    }
    return Math.max(0, (Date.now() - state.startedAt) / 1000);
  }, []);

  const syncPlayerWithServer = useCallback(
    (forceManualResync: boolean = false) => {
      const player = ytPlayerRef.current;
      if (!player || !isPlayerReadyRef.current) return;

      const state = cinemaStateRef.current;
      const targetSeconds = computeTargetSeconds(state);
      const now = Date.now();
      const timeSinceLastLoadOrSeek = now - lastLoadOrSeekAtRef.current;

      try {
        const targetVol = getEffectiveYouTubeVolume();
        if (typeof player.setVolume === 'function') {
          player.setVolume(targetVol);
        }

        if (forceManualResync && typeof player.unMute === 'function' && targetVol > 0) {
          player.unMute();
          needsUserGestureUnmuteRef.current = false;
        }

        // Guarantee identical videoId across all connected clients
        if (state.videoId && state.videoId !== loadedVideoIdRef.current) {
          loadedVideoIdRef.current = state.videoId;
          lastLoadOrSeekAtRef.current = now;
          softRampStartAtRef.current = now;
          player.loadVideoById({
            videoId: state.videoId,
            startSeconds: Math.max(0, Math.floor(targetSeconds))
          });
          if (state.isPaused || !state.playing) {
            setTimeout(() => {
              try {
                player.pauseVideo?.();
              } catch {}
            }, 400);
          }
          return;
        }

        const playerState =
          typeof player.getPlayerState === 'function' ? player.getPlayerState() : -1;

        // Only seek when the user explicitly clicks the Resync [R] button (forceManualResync === true)
        // so normal playback is NEVER interrupted by automatic seekTo buffering loops!
        if (forceManualResync && typeof player.getCurrentTime === 'function') {
          const dur = Number(player.getDuration?.()) || state.duration || 0;
          const clampedTarget =
            dur > 5 ? Math.min(targetSeconds, Math.max(0, dur - 1)) : targetSeconds;
          lastLoadOrSeekAtRef.current = now;
          player.seekTo(clampedTarget, true);
        }

        if (state.isPaused || !state.playing) {
          if (playerState === 1 && typeof player.pauseVideo === 'function') {
            player.pauseVideo();
          }
        } else {
          if (
            (playerState === 2 || playerState === 5 || (forceManualResync && playerState !== 1)) &&
            (forceManualResync || timeSinceLastLoadOrSeek > 2000)
          ) {
            if (typeof player.playVideo === 'function') {
              player.playVideo();
            }
          }
        }
      } catch {}
    },
    [computeTargetSeconds, getEffectiveYouTubeVolume]
  );

  /**
   * ZERO-LAG ZONE TRANSITION & FRUSTUM VISIBILITY (useFrame):
   * Directly reads local player Z position & camera forward direction without ANY React re-renders.
   */
  useFrame(() => {
    const now = performance.now();
    if (now - lastZoneCheckTimeRef.current < 75) return;
    lastZoneCheckTimeRef.current = now;

    const selfTarget = selfId && playersRef?.current ? playersRef.current[selfId] : undefined;
    const pZ = isWatchOnlyMode
      ? -15
      : selfTarget
      ? selfTarget.targetPos.z
      : camera.position.z;

    camera.getWorldDirection(camDirRef.current);
    const isLookingTowardScreen = camDirRef.current.z < 0.65;
    const shouldShowScreen = isWatchOnlyMode || isLookingTowardScreen;

    if (shouldShowScreen !== lastVisibleStateRef.current) {
      lastVisibleStateRef.current = shouldShowScreen;
      if (screenOuterWrapperRef.current) {
        screenOuterWrapperRef.current.style.opacity = shouldShowScreen ? '1' : '0';
        screenOuterWrapperRef.current.style.visibility = shouldShowScreen ? 'visible' : 'hidden';
      }
    }

    let targetVol = 100;
    if (isWatchOnlyMode) {
      targetVol = 100;
    } else if (pZ >= 0.2) {
      targetVol = 15;
    } else if (pZ <= -4.0) {
      targetVol = 100;
    } else {
      const progress = (0.2 - pZ) / (0.2 - -4.0);
      targetVol = Math.round(15 + progress * 85);
    }

    const rampActive =
      antiTrollRef.current &&
      softRampStartAtRef.current > 0 &&
      Date.now() - softRampStartAtRef.current < 2000;

    if (Math.abs(targetVol - volumeRef.current) >= 2 || rampActive) {
      volumeRef.current = targetVol;
      const player = ytPlayerRef.current;
      if (player && isPlayerReadyRef.current) {
        try {
          player.setVolume(getEffectiveYouTubeVolume());
        } catch {}
      }
    }
  });

  // Immediately update YouTube player volume when Master Volume, Video Volume, or Anti-Troll setting changes
  useEffect(() => {
    const player = ytPlayerRef.current;
    if (!player || !isPlayerReadyRef.current) return;
    try {
      const effectiveVol = getEffectiveYouTubeVolume();
      player.setVolume?.(effectiveVol);
      if (effectiveVol === 0) {
        player.mute?.();
      } else if (!needsUserGestureUnmuteRef.current) {
        player.unMute?.();
      }
    } catch {}
  }, [masterVolume, videoVolume, antiTrollProtection, getEffectiveYouTubeVolume]);

  // Unlock unmuted playback on the user's first mouse click or WASD / key press
  useEffect(() => {
    const unlockYouTubeAudio = () => {
      const player = ytPlayerRef.current;
      if (!player || !isPlayerReadyRef.current) return;

      try {
        const targetVol = getEffectiveYouTubeVolume();
        if (targetVol > 0 && typeof player.unMute === 'function') {
          player.unMute();
        }
        if (typeof player.setVolume === 'function') {
          player.setVolume(targetVol);
        }

        if (needsUserGestureUnmuteRef.current) {
          needsUserGestureUnmuteRef.current = false;
          const state = cinemaStateRef.current;
          if (!state.isPaused && state.playing) {
            const pState =
              typeof player.getPlayerState === 'function' ? player.getPlayerState() : -1;
            if ((pState === 2 || pState === 5 || pState === -1) && typeof player.playVideo === 'function') {
              player.playVideo();
            }
          }
        }
      } catch {}
    };

    window.addEventListener('pointerdown', unlockYouTubeAudio, { passive: true });
    window.addEventListener('keydown', unlockYouTubeAudio, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockYouTubeAudio);
      window.removeEventListener('keydown', unlockYouTubeAudio);
    };
  }, [getEffectiveYouTubeVolume]);

  // Load YouTube IFrame API once and instantiate persistent window.YT.Player after server init arrives
  useEffect(() => {
    if (!isServerSynced) return;
    let isCancelled = false;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;

    const initPlayerWhenContainerReady = (YT: any) => {
      if (isCancelled || ytPlayerRef.current) return;
      const container = playerContainerRef.current;
      if (!container) {
        pollTimer = setTimeout(() => initPlayerWhenContainerReady(YT), 50);
        return;
      }

      // Create an imperative mount element inside container so React reconciliation never touches the YT iframe
      container.innerHTML = '';
      const mountEl = document.createElement('div');
      mountEl.style.width = '100%';
      mountEl.style.height = '100%';
      container.appendChild(mountEl);

      const initialState = cinemaStateRef.current;
      const initialStart = Math.max(0, Math.floor(computeTargetSeconds(initialState)));
      loadedVideoIdRef.current = initialState.videoId;
      lastLoadOrSeekAtRef.current = Date.now();
      softRampStartAtRef.current = Date.now();

      ytPlayerRef.current = new YT.Player(mountEl, {
        width: '100%',
        height: '100%',
        videoId: initialState.videoId,
        playerVars: {
          autoplay: 1,
          controls: 0,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          enablejsapi: 1,
          start: initialStart,
          origin: window.location.origin
        },
        events: {
          onReady: (event: any) => {
            if (isCancelled) return;
            isPlayerReadyRef.current = true;
            lastLoadOrSeekAtRef.current = Date.now();
            const p = event.target;
            try {
              const iframeEl = p.getIframe?.();
              if (iframeEl) {
                iframeEl.style.width = '100%';
                iframeEl.style.height = '100%';
                iframeEl.style.border = '0';
                iframeEl.setAttribute(
                  'allow',
                  'microphone; camera; autoplay; encrypted-media; picture-in-picture'
                );
              }
            } catch {}

            const state = cinemaStateRef.current;
            const targetVol = getEffectiveYouTubeVolume();
            const targetSec = Math.max(0, Math.floor(computeTargetSeconds(state)));

            try {
              // If videoId changed while the iframe was booting, load the authoritative videoId
              if (state.videoId && state.videoId !== loadedVideoIdRef.current) {
                loadedVideoIdRef.current = state.videoId;
                lastLoadOrSeekAtRef.current = Date.now();
                softRampStartAtRef.current = Date.now();
                p.loadVideoById({
                  videoId: state.videoId,
                  startSeconds: targetSec
                });
              }

              p.setVolume(targetVol);
              if (targetVol > 0) {
                p.unMute();
              } else {
                p.mute?.();
              }

              if (state.isPaused || !state.playing) {
                p.pauseVideo?.();
              }

              // Only fall back to muted play if browser blocked unmuted autoplay (player still in -1 or 5)
              setTimeout(() => {
                if (isCancelled || !isPlayerReadyRef.current) return;
                try {
                  const currentPState = p.getPlayerState?.();
                  if (
                    !cinemaStateRef.current.isPaused &&
                    cinemaStateRef.current.playing &&
                    (currentPState === -1 || currentPState === 5)
                  ) {
                    needsUserGestureUnmuteRef.current = true;
                    p.mute?.();
                    p.playVideo?.();
                  }
                } catch {}
              }, 1500);
            } catch {}
          },
          onStateChange: (event: any) => {
            if (isCancelled) return;
            const p = event.target;
            const YTState = window.YT?.PlayerState;

            if (event.data === (YTState ? YTState.PLAYING : 1)) {
              try {
                const targetVol = getEffectiveYouTubeVolume();
                p.setVolume?.(targetVol);
                if (!needsUserGestureUnmuteRef.current && targetVol > 0) {
                  p.unMute?.();
                }

                const videoData = p.getVideoData?.();
                const currentPlayingId = videoData?.video_id || loadedVideoIdRef.current;
                const dur = Number(p.getDuration?.()) || 0;
                if (
                  dur > 5 &&
                  onVideoDuration &&
                  currentPlayingId === cinemaStateRef.current.videoId
                ) {
                  onVideoDuration(cinemaStateRef.current.videoId, dur);
                }
              } catch {}
            }

            if (event.data === (YTState ? YTState.ENDED : 0)) {
              const timeSinceLoad = Date.now() - lastLoadOrSeekAtRef.current;
              const videoData = p.getVideoData?.();
              const endedVideoId = videoData?.video_id || loadedVideoIdRef.current;
              if (
                timeSinceLoad > 4000 &&
                onVideoEnded &&
                endedVideoId === cinemaStateRef.current.videoId
              ) {
                onVideoEnded(cinemaStateRef.current.videoId);
              }
            }
          }
        }
      });
    };

    loadYouTubeIframeAPI().then((YT) => {
      initPlayerWhenContainerReady(YT);
    });

    return () => {
      isCancelled = true;
      if (pollTimer) clearTimeout(pollTimer);
    };
  }, [isServerSynced, computeTargetSeconds, getEffectiveYouTubeVolume, onVideoDuration, onVideoEnded]);

  // Handle videoId changes or play/pause updates without destroying the YT.Player instance
  useEffect(() => {
    const player = ytPlayerRef.current;
    if (!player || !isPlayerReadyRef.current) return;

    const targetSec = Math.max(0, Math.floor(computeTargetSeconds(cinemaState)));

    if (cinemaState.videoId && cinemaState.videoId !== loadedVideoIdRef.current) {
      loadedVideoIdRef.current = cinemaState.videoId;
      lastLoadOrSeekAtRef.current = Date.now();
      softRampStartAtRef.current = Date.now();
      try {
        player.loadVideoById({
          videoId: cinemaState.videoId,
          startSeconds: targetSec
        });
        const targetVol = getEffectiveYouTubeVolume();
        player.setVolume?.(targetVol);
        if (!needsUserGestureUnmuteRef.current && targetVol > 0) {
          player.unMute?.();
        }
        if (cinemaState.isPaused || !cinemaState.playing) {
          setTimeout(() => {
            try {
              player.pauseVideo?.();
            } catch {}
          }, 400);
        } else {
          setTimeout(() => {
            if (!isPlayerReadyRef.current || loadedVideoIdRef.current !== cinemaState.videoId) {
              return;
            }
            try {
              const pState = player.getPlayerState?.();
              if (
                !cinemaStateRef.current.isPaused &&
                cinemaStateRef.current.playing &&
                (pState === -1 || pState === 5)
              ) {
                needsUserGestureUnmuteRef.current = true;
                player.mute?.();
                player.playVideo?.();
              }
            } catch {}
          }, 1600);
        }
      } catch {}
    } else {
      syncPlayerWithServer(false);
    }
  }, [
    cinemaState.videoId,
    cinemaState.playing,
    cinemaState.isPaused,
    computeTargetSeconds,
    getEffectiveYouTubeVolume,
    syncPlayerWithServer
  ]);

  useEffect(() => {
    if (resyncTrigger > 0) {
      syncPlayerWithServer(true);
    }
  }, [resyncTrigger, syncPlayerWithServer]);

  return (
    <group>
      {/* 1. Hardware WebGL Depth-Buffer Cutout Plane at [0, 4.35, -29.2] */}
      {/* Punches alpha = 0.0 into the WebGL canvas ONLY where the screen is unobstructed by 3D props! */}
      <mesh
        position={SCREEN_POS}
        geometry={SCREEN_CUTOUT_GEO}
        material={SCREEN_CUTOUT_MAT}
        renderOrder={-1000}
      />

      {/* 2. Solid Black 3D Mesh Screen Frame Right Behind the Screen at [0, 4.35, -29.32] */}
      <mesh
        position={[0, 4.35, -29.32]}
        geometry={SCREEN_BACKING_GEO}
        material={SCREEN_BACKING_MAT}
      />

      {/* Outer Metallic Cinema Bezel Frame at [0, 4.35, -29.40] */}
      <mesh
        position={[0, 4.35, -29.4]}
        geometry={SCREEN_BEZEL_GEO}
        material={SCREEN_BEZEL_MAT}
      />

      {/* 3. Static 3D Plane YouTube Screen Locked at [0, 4.35, -29.2] in Underlay Portal Behind Canvas */}
      <Html
        transform
        fullScreenMode={isWatchOnlyMode}
        portal={screenPortalRef as React.MutableRefObject<HTMLElement | null>}
        position={SCREEN_POS}
        rotation={[0, 0, 0]}
        distanceFactor={7.0}
        style={{
          width: isWatchOnlyMode ? '100vw' : '640px',
          height: isWatchOnlyMode ? '100vh' : '360px',
          backgroundColor: '#000000',
          overflow: 'hidden',
          userSelect: 'none',
          pointerEvents: 'none'
        }}
      >
        <div
          ref={screenOuterWrapperRef}
          className="relative w-full h-full bg-black flex flex-col items-center justify-center select-none"
          style={{
            opacity: 1,
            visibility: 'visible',
            pointerEvents: 'none',
            transition: 'opacity 120ms ease-out'
          }}
        >
          <div ref={playerContainerRef} className="w-full h-full border-0 pointer-events-none" />
        </div>
      </Html>

      {/* 4. Lightweight Screen Bounce Glow on Stage Floor */}
      <pointLight
        position={[0, 3.2, -26.8]}
        intensity={cinemaState.playing ? 20 : 6}
        distance={18}
        color="#93c5fd"
      />
    </group>
  );
};
