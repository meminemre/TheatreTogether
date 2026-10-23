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
  const cinemaStateRef = useRef<CinemaState>(cinemaState);
  const volumeRef = useRef<number>(25);
  const lastVisibleStateRef = useRef<boolean>(true);
  const lastZoneCheckTimeRef = useRef<number>(0);
  const needsUserGestureUnmuteRef = useRef<boolean>(false);
  const camDirRef = useRef<THREE.Vector3>(new THREE.Vector3());

  cinemaStateRef.current = cinemaState;

  const computeTargetSeconds = useCallback((state: CinemaState): number => {
    if (state.isPaused || !state.playing) {
      return Math.max(0, state.pausedAtElapsed || state.currentTime || 0);
    }
    return Math.max(0, (Date.now() - state.startedAt) / 1000);
  }, []);

  const syncPlayerWithServer = useCallback(
    (forceUnmuteAndPlay: boolean = false) => {
      const player = ytPlayerRef.current;
      if (!player || !isPlayerReadyRef.current) return;

      const state = cinemaStateRef.current;
      const targetSeconds = computeTargetSeconds(state);

      try {
        const targetVol = Math.max(0, Math.min(100, Math.round(volumeRef.current)));
        if (typeof player.setVolume === 'function') {
          player.setVolume(targetVol);
        }

        if (forceUnmuteAndPlay && typeof player.unMute === 'function') {
          player.unMute();
          needsUserGestureUnmuteRef.current = false;
        }

        if (typeof player.getCurrentTime === 'function') {
          const currentSec = Number(player.getCurrentTime()) || 0;
          if (Math.abs(currentSec - targetSeconds) > 2.0) {
            player.seekTo(targetSeconds, true);
          }
        }

        const playerState =
          typeof player.getPlayerState === 'function' ? player.getPlayerState() : -1;

        if (state.isPaused || !state.playing) {
          if (playerState === 1 && typeof player.pauseVideo === 'function') {
            player.pauseVideo();
          }
        } else {
          if (playerState !== 1 && playerState !== 3) {
            if (typeof player.playVideo === 'function') {
              player.playVideo();
            }
          }
        }
      } catch {}
    },
    [computeTargetSeconds]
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
    // Screen is at Z = -29.2 facing +Z. Hardware depth cutout handles all wall/seat/avatar occlusion,
    // so we keep the screen visible whenever the camera isn't facing completely backward.
    const isLookingTowardScreen = camDirRef.current.z < 0.65;
    const shouldShowScreen = isWatchOnlyMode || isLookingTowardScreen;

    if (shouldShowScreen !== lastVisibleStateRef.current) {
      lastVisibleStateRef.current = shouldShowScreen;
      if (screenOuterWrapperRef.current) {
        screenOuterWrapperRef.current.style.opacity = shouldShowScreen ? '1' : '0';
        screenOuterWrapperRef.current.style.visibility = shouldShowScreen ? 'visible' : 'hidden';
      }
      if (shouldShowScreen) {
        syncPlayerWithServer(false);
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

    if (Math.abs(targetVol - volumeRef.current) >= 2) {
      volumeRef.current = targetVol;
      const player = ytPlayerRef.current;
      if (player && isPlayerReadyRef.current) {
        try {
          player.setVolume(targetVol);
        } catch {}
      }
    }
  });

  // Unlock unmuted playback on the user's first mouse click or WASD / key press
  useEffect(() => {
    const unlockYouTubeAudio = () => {
      const player = ytPlayerRef.current;
      if (!player || !isPlayerReadyRef.current) return;

      try {
        const targetVol = Math.max(0, Math.min(100, Math.round(volumeRef.current)));
        if (typeof player.unMute === 'function') {
          player.unMute();
        }
        if (typeof player.setVolume === 'function') {
          player.setVolume(targetVol);
        }

        const state = cinemaStateRef.current;
        if (!state.isPaused && state.playing) {
          const pState =
            typeof player.getPlayerState === 'function' ? player.getPlayerState() : -1;
          if (pState !== 1 && pState !== 3 && typeof player.playVideo === 'function') {
            player.playVideo();
          }
        }
        needsUserGestureUnmuteRef.current = false;
      } catch {}
    };

    window.addEventListener('pointerdown', unlockYouTubeAudio, { passive: true });
    window.addEventListener('keydown', unlockYouTubeAudio, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockYouTubeAudio);
      window.removeEventListener('keydown', unlockYouTubeAudio);
    };
  }, []);

  // Load YouTube IFrame API once and instantiate persistent window.YT.Player
  useEffect(() => {
    let isCancelled = false;

    loadYouTubeIframeAPI().then((YT) => {
      if (isCancelled || !playerContainerRef.current || ytPlayerRef.current) return;

      const initialState = cinemaStateRef.current;
      const initialStart = Math.floor(computeTargetSeconds(initialState));
      loadedVideoIdRef.current = initialState.videoId;

      ytPlayerRef.current = new YT.Player(playerContainerRef.current, {
        width: '640',
        height: '360',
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
            const p = event.target;
            try {
              const iframeEl = p.getIframe?.();
              if (iframeEl) {
                iframeEl.setAttribute(
                  'allow',
                  'microphone; camera; autoplay; encrypted-media; picture-in-picture'
                );
              }
            } catch {}

            const state = cinemaStateRef.current;
            const targetSec = computeTargetSeconds(state);
            const targetVol = Math.max(0, Math.min(100, Math.round(volumeRef.current)));

            try {
              p.setVolume(targetVol);
              p.unMute();
              if (targetSec > 1) {
                p.seekTo(targetSec, true);
              }
              if (!state.isPaused && state.playing) {
                p.playVideo();
              }

              setTimeout(() => {
                if (!isPlayerReadyRef.current) return;
                try {
                  const currentPState = p.getPlayerState?.();
                  if (
                    !cinemaStateRef.current.isPaused &&
                    cinemaStateRef.current.playing &&
                    currentPState !== 1 &&
                    currentPState !== 3
                  ) {
                    needsUserGestureUnmuteRef.current = true;
                    p.mute();
                    p.playVideo();
                  }
                } catch {}
              }, 600);
            } catch {}
          },
          onStateChange: (event: any) => {
            if (isCancelled) return;
            const p = event.target;
            const YTState = window.YT?.PlayerState;

            if (event.data === (YTState ? YTState.PLAYING : 1)) {
              try {
                const dur = Number(p.getDuration?.()) || 0;
                if (dur > 0 && onVideoDuration) {
                  onVideoDuration(cinemaStateRef.current.videoId, dur);
                }
                const targetSec = computeTargetSeconds(cinemaStateRef.current);
                const curSec = Number(p.getCurrentTime?.()) || 0;
                if (Math.abs(curSec - targetSec) > 2.0) {
                  p.seekTo(targetSec, true);
                }
              } catch {}
            }

            if (event.data === (YTState ? YTState.ENDED : 0)) {
              if (onVideoEnded) {
                onVideoEnded(cinemaStateRef.current.videoId);
              }
            }
          }
        }
      });
    });

    return () => {
      isCancelled = true;
    };
  }, [computeTargetSeconds, onVideoDuration, onVideoEnded]);

  // Handle videoId changes or server state updates without destroying the YT.Player instance
  useEffect(() => {
    const player = ytPlayerRef.current;
    if (!player || !isPlayerReadyRef.current) return;

    const targetSec = computeTargetSeconds(cinemaState);

    if (cinemaState.videoId && cinemaState.videoId !== loadedVideoIdRef.current) {
      loadedVideoIdRef.current = cinemaState.videoId;
      try {
        player.loadVideoById({
          videoId: cinemaState.videoId,
          startSeconds: targetSec
        });
        const targetVol = Math.max(0, Math.min(100, Math.round(volumeRef.current)));
        player.setVolume(targetVol);
        if (!needsUserGestureUnmuteRef.current) {
          player.unMute();
        }
        if (!cinemaState.isPaused && cinemaState.playing && typeof player.playVideo === 'function') {
          player.playVideo();
        }
        setTimeout(() => {
          if (!isPlayerReadyRef.current) return;
          try {
            const pState = player.getPlayerState?.();
            if (
              !cinemaStateRef.current.isPaused &&
              cinemaStateRef.current.playing &&
              pState !== 1 &&
              pState !== 3
            ) {
              needsUserGestureUnmuteRef.current = true;
              player.mute?.();
              player.playVideo?.();
            }
          } catch {}
        }, 450);
      } catch {}
    } else {
      syncPlayerWithServer(false);
    }
  }, [
    cinemaState.videoId,
    cinemaState.startedAt,
    cinemaState.playing,
    cinemaState.isPaused,
    cinemaState.pausedAtElapsed,
    computeTargetSeconds,
    syncPlayerWithServer
  ]);

  useEffect(() => {
    if (resyncTrigger > 0) {
      syncPlayerWithServer(true);
    }
  }, [resyncTrigger, syncPlayerWithServer]);

  useEffect(() => {
    const interval = setInterval(() => {
      syncPlayerWithServer(false);
    }, 5000);
    return () => clearInterval(interval);
  }, [syncPlayerWithServer]);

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
