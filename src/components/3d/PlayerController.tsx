import React, { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  checkPlayerCollision,
  getFloorHeight,
  SEATS_CONFIG,
  POPCORN_BUCKET_WORLD_POS,
  BOOTH_CONSOLE_WORLD_POS,
  BOOTH_ACCESS_LOWER_POS,
  BOOTH_ACCESS_TIER6_POS,
  BOOTH_ACCESS_UPPER_POS,
  boothConsoleAimController
} from './CinemaMap';
import { SeatInfo, MutablePlayerTarget } from '../../types/cinema';
import { playSitSound, playChimeSound } from '../../audio/soundEffects';

export type BoothProximityHint = 'console' | 'enter_booth' | 'exit_booth' | string | null;

interface PlayerControllerProps {
  selfId: string;
  initialPosition: [number, number, number];
  playersRef: React.MutableRefObject<Record<string, MutablePlayerTarget>>;
  cameraMode: 'first' | 'third';
  onCameraModeChange: (mode: 'first' | 'third') => void;
  onMoveEmit: (data: {
    position: [number, number, number];
    rotation: number;
    isWalking: boolean;
    isSitting: boolean;
    isBed?: boolean;
    seatId?: string;
  }) => void;
  isSeated: boolean;
  currentSeat: SeatInfo | null;
  isWatchOnlyMode?: boolean;
  onSitToggle: (seat?: SeatInfo | null) => void;
  onPopcornInteract?: () => void;
  onBoothConsoleInteract?: () => void;
  onOpenEmojiRadial?: (open: boolean) => void;
  isEmojiRadialOpen?: boolean;
  onCancelEmote?: () => void;
  hasActiveEmote?: boolean;
  isChatFocused: boolean;
  isModalOpen?: boolean;
  touchMoveVector?: { x: number; z: number };
  touchLookDelta?: { dx: number; dy: number };
  onPointerLockChangeState?: (isLocked: boolean) => void;
  onToggleFullscreen?: () => void;
  onNearSeatHint?: (nearSeat: SeatInfo | null) => void;
  onNearPopcornHint?: (isNear: boolean) => void;
  onNearBoothHint?: (hint: BoothProximityHint) => void;
}

const SEATED_MAX_YAW = THREE.MathUtils.degToRad(85);
const SEATED_MAX_PITCH = THREE.MathUtils.degToRad(52);

export const PlayerController: React.FC<PlayerControllerProps> = ({
  selfId,
  initialPosition,
  playersRef,
  cameraMode,
  onCameraModeChange,
  onMoveEmit,
  isSeated,
  currentSeat,
  isWatchOnlyMode = false,
  onSitToggle,
  onPopcornInteract,
  onBoothConsoleInteract,
  onOpenEmojiRadial,
  isEmojiRadialOpen = false,
  onCancelEmote,
  hasActiveEmote = false,
  isChatFocused,
  isModalOpen = false,
  touchMoveVector,
  touchLookDelta,
  onPointerLockChangeState,
  onToggleFullscreen,
  onNearSeatHint,
  onNearPopcornHint,
  onNearBoothHint
}) => {
  const { camera, gl } = useThree();

  const pos = useRef(new THREE.Vector3(...initialPosition));
  const vel = useRef(new THREE.Vector3(0, 0, 0));
  const yaw = useRef(0);
  const bodyYaw = useRef(0);
  const pitch = useRef(0);
  const isGrounded = useRef(true);
  const verticalVel = useRef(0);

  const desiredCamPos = useRef(new THREE.Vector3());
  const orbitLookTarget = useRef(new THREE.Vector3());
  const orbitLookMatrix = useRef(new THREE.Matrix4());
  const camQuat = useRef(new THREE.Quaternion());
  const camEuler = useRef(new THREE.Euler(0, 0, 0, 'YXZ'));

  const keys = useRef<{ [key: string]: boolean }>({});
  const lastEmitTime = useRef(0);
  const lastEmittedPos = useRef(new THREE.Vector3(...initialPosition));
  const lastEmittedRot = useRef(0);
  const lastEmittedSitting = useRef(false);
  const lastEmittedWalking = useRef(false);
  const isPointerLocked = useRef(false);
  const isMouseDown = useRef(false);
  const prevMouse = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const lastNearSeatId = useRef<string | null>(null);
  const lastNearPopcorn = useRef<boolean>(false);
  const lastNearBoothHint = useRef<BoothProximityHint>(null);

  const wasSeated = useRef(false);
  const lastSeatedId = useRef<string | null>(null);
  const seatEntryLerpTimer = useRef<number>(0);

  const isSeatedRef = useRef(isSeated);
  const currentSeatRef = useRef<SeatInfo | null>(currentSeat);
  const cameraModeRef = useRef(cameraMode);
  const isModalOpenRef = useRef(isModalOpen || isEmojiRadialOpen);
  const isWatchOnlyModeRef = useRef(isWatchOnlyMode);
  const hasActiveEmoteRef = useRef(hasActiveEmote);
  isSeatedRef.current = isSeated;
  currentSeatRef.current = currentSeat;
  cameraModeRef.current = cameraMode;
  isModalOpenRef.current = isModalOpen || isEmojiRadialOpen;
  isWatchOnlyModeRef.current = isWatchOnlyMode;
  hasActiveEmoteRef.current = hasActiveEmote;

  const clearAllMovementKeys = () => {
    keys.current = {};
    isMouseDown.current = false;
    vel.current.set(0, 0, 0);
  };

  useEffect(() => {
    if (isChatFocused || isModalOpen || isEmojiRadialOpen) {
      clearAllMovementKeys();
    }
  }, [isChatFocused, isModalOpen, isEmojiRadialOpen]);

  // Clean up stale selfId keys in playersRef upon reconnect, while keeping '__local__' alive
  const prevSelfIdRef = useRef<string>(selfId);
  useEffect(() => {
    if (prevSelfIdRef.current && prevSelfIdRef.current !== selfId) {
      delete playersRef.current[prevSelfIdRef.current];
    }
    prevSelfIdRef.current = selfId;
  }, [selfId, playersRef]);

  // Keyboard navigation & interaction ([B] for Emote Wheel, [E] for Sit / Bed / Booth Console / Popcorn, [Space] to stand)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        clearAllMovementKeys();
        return;
      }

      const activeTag = document.activeElement?.tagName;
      const isInputActive =
        activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';
      if (isInputActive || isModalOpen) return;

      if (e.code === 'Space' && !e.repeat && isSeatedRef.current && !isWatchOnlyModeRef.current) {
        e.preventDefault();
        clearAllMovementKeys();
        onSitToggle(null);
        return;
      }

      if (e.code === 'KeyB' && !e.repeat) {
        e.preventDefault();
        clearAllMovementKeys();
        document.exitPointerLock?.();
        onOpenEmojiRadial?.(!isEmojiRadialOpen);
        return;
      }

      // Single press [E]:
      // 1. Master Projection Balcony Console (releases pointer lock to click 3D switches/screen directly in-world)
      // 2. Quick-Teleport Balcony Access Door (Side Concourse <-> Open-Front Control Balcony Y = 7.8)
      // 3. Concession Popcorn Bucket
      // 4. Nearest VIP Cinema Bed or Stadium Recliner
      if (e.code === 'KeyE' && !e.repeat) {
        if (isSeatedRef.current) {
          return;
        }

        // Check Master Control Desk & Quick-Exit on Open-Front Balcony (Y = 7.8)
        if (pos.current.y >= 6.4) {
          const distToConsole = Math.hypot(
            pos.current.x - BOOTH_CONSOLE_WORLD_POS[0],
            pos.current.z - BOOTH_CONSOLE_WORLD_POS[2]
          );
          if (distToConsole < 2.6) {
            e.preventDefault();
            clearAllMovementKeys();
            if (!boothConsoleAimController.triggerAimedButton()) {
              document.exitPointerLock?.();
              onBoothConsoleInteract?.();
            }
            return;
          }

          // Check Balcony Quick-Exit Panel (returns player cleanly to Ground-Floor Kiosk in Auditorium)
          const distToUpperExit = Math.hypot(
            pos.current.x - BOOTH_ACCESS_UPPER_POS[0],
            pos.current.z - BOOTH_ACCESS_UPPER_POS[2]
          );
          if (distToUpperExit < 2.2) {
            e.preventDefault();
            clearAllMovementKeys();
            pos.current.set(-12.6, 0.0, -1.85);
            verticalVel.current = 0;
            isGrounded.current = true;
            yaw.current = 0;
            bodyYaw.current = 0;
            onMoveEmit({
              position: [pos.current.x, pos.current.y, pos.current.z],
              rotation: 0,
              isWalking: false,
              isSitting: false
            });
            playChimeSound();
            return;
          }
        } else {
          // Check Quick-Access Portals (Ground-Floor Wall Kiosk OR Tier 6 Mezzanine Stair Landing)
          const distToGroundKiosk = Math.hypot(
            pos.current.x - BOOTH_ACCESS_LOWER_POS[0],
            pos.current.z - BOOTH_ACCESS_LOWER_POS[2]
          );
          const distToTier6Landing = Math.hypot(
            pos.current.x - BOOTH_ACCESS_TIER6_POS[0],
            pos.current.z - BOOTH_ACCESS_TIER6_POS[2]
          );
          const canEnterFromGround = pos.current.y < 1.6 && distToGroundKiosk < 2.3;
          const canEnterFromTier6 = pos.current.y >= 4.2 && distToTier6Landing < 2.1;

          if (canEnterFromGround || canEnterFromTier6) {
            e.preventDefault();
            clearAllMovementKeys();
            pos.current.set(0.0, 7.8, -1.35);
            verticalVel.current = 0;
            isGrounded.current = true;
            yaw.current = 0;
            bodyYaw.current = 0;
            pitch.current = -0.05;
            onMoveEmit({
              position: [pos.current.x, pos.current.y, pos.current.z],
              rotation: 0,
              isWalking: false,
              isSitting: false
            });
            playChimeSound();
            return;
          }
        }

        const distToPopcorn = Math.hypot(
          pos.current.x - POPCORN_BUCKET_WORLD_POS[0],
          pos.current.z - POPCORN_BUCKET_WORLD_POS[2]
        );
        if (distToPopcorn < 2.2) {
          onPopcornInteract?.();
          return;
        }

        let closestSeat: SeatInfo | null = null;
        let minDist = 1.95;
        for (const s of SEATS_CONFIG) {
          const dy = Math.abs(pos.current.y - s.position[1]);
          if (dy > 1.35) continue;
          const dist = Math.hypot(pos.current.x - s.position[0], pos.current.z - s.position[2]);
          if (dist < minDist) {
            minDist = dist;
            closestSeat = s;
          }
        }
        if (closestSeat) {
          e.preventDefault();
          clearAllMovementKeys();
          onSitToggle(closestSeat);
          playSitSound();
        }
        return;
      }

      keys.current[e.code] = true;

      if (e.code === 'KeyF' && !e.repeat) {
        e.preventDefault();
        onToggleFullscreen?.();
      }

      if (e.code === 'KeyC' && !e.repeat) {
        e.preventDefault();
        onCameraModeChange(cameraModeRef.current === 'first' ? 'third' : 'first');
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        clearAllMovementKeys();
        return;
      }

      keys.current[e.code] = false;
    };

    const handleWindowBlur = () => {
      clearAllMovementKeys();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') {
        clearAllMovementKeys();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [
    isModalOpen,
    isEmojiRadialOpen,
    onCameraModeChange,
    onSitToggle,
    onPopcornInteract,
    onBoothConsoleInteract,
    onMoveEmit,
    onOpenEmojiRadial,
    onToggleFullscreen
  ]);

  useEffect(() => {
    const canvas = gl.domElement;

    const onPointerLockChange = () => {
      const locked = !!document.pointerLockElement;
      isPointerLocked.current = locked;
      // Exiting pointer lock (e.g. pressing ESC) swallows keyup in browsers; clear only when unlocking
      if (!locked) {
        clearAllMovementKeys();
      }
      onPointerLockChangeState?.(locked);
    };

    const onFullscreenChange = () => {
      if (!document.fullscreenElement) {
        clearAllMovementKeys();
      }
    };

    const safeRequestPointerLock = (el: HTMLElement | null | undefined) => {
      if (!el || typeof el.requestPointerLock !== 'function') return;
      if (document.pointerLockElement === el) return;
      if (
        typeof navigator !== 'undefined' &&
        'userActivation' in navigator &&
        !(navigator as any).userActivation?.isActive
      ) {
        return;
      }
      try {
        const res = el.requestPointerLock() as unknown;
        if (res && typeof (res as Promise<void>).catch === 'function') {
          (res as Promise<void>).catch(() => {});
        }
      } catch {}
    };

    // Prevent browser right-click context menu from stealing focus and swallowing WASD keyup events while walking
    const onContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      e.preventDefault();
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 0 || e.button === 2) {
        // Clicking the 3D canvas blurs any active chat input so WASD works immediately
        const activeEl = document.activeElement as HTMLElement | null;
        if (
          activeEl &&
          (activeEl.tagName === 'INPUT' ||
            activeEl.tagName === 'TEXTAREA' ||
            activeEl.tagName === 'SELECT')
        ) {
          activeEl.blur();
        }
        isMouseDown.current = true;
        prevMouse.current = { x: e.clientX, y: e.clientY };
      }
    };

    const onCanvasClick = () => {
      if (
        !isModalOpenRef.current &&
        !isWatchOnlyModeRef.current &&
        document.fullscreenElement &&
        !document.pointerLockElement
      ) {
        safeRequestPointerLock(canvas);
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if ((e.buttons & 1) === 0 && (e.buttons & 2) === 0) {
        isMouseDown.current = false;
      }
    };

    const applyLookDelta = (dx: number, dy: number, sens: number) => {
      seatEntryLerpTimer.current = 0;
      yaw.current -= dx * sens;
      pitch.current -= dy * sens;

      const baseSeatYaw = currentSeatRef.current?.rotation || 0;
      if (isSeatedRef.current && cameraModeRef.current === 'first') {
        let relYaw = yaw.current - baseSeatYaw;
        while (relYaw > Math.PI) relYaw -= Math.PI * 2;
        while (relYaw < -Math.PI) relYaw += Math.PI * 2;
        relYaw = THREE.MathUtils.clamp(relYaw, -SEATED_MAX_YAW, SEATED_MAX_YAW);
        yaw.current = baseSeatYaw + relYaw;
        pitch.current = THREE.MathUtils.clamp(pitch.current, -SEATED_MAX_PITCH, SEATED_MAX_PITCH);
      } else if (isSeatedRef.current && cameraModeRef.current === 'third') {
        pitch.current = THREE.MathUtils.clamp(
          pitch.current,
          -THREE.MathUtils.degToRad(35),
          THREE.MathUtils.degToRad(55)
        );
      } else {
        pitch.current = Math.max(-Math.PI / 2.3, Math.min(Math.PI / 2.3, pitch.current));
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      if (isModalOpenRef.current) {
        return;
      }

      if (document.pointerLockElement) {
        applyLookDelta(e.movementX || 0, e.movementY || 0, 0.0022);
      } else if (isMouseDown.current) {
        // Ensure mouse button is actually still held down so look state never gets stuck
        if (typeof e.buttons === 'number' && (e.buttons & 1) === 0 && (e.buttons & 2) === 0) {
          isMouseDown.current = false;
          return;
        }
        const deltaX = e.clientX - prevMouse.current.x;
        const deltaY = e.clientY - prevMouse.current.y;
        prevMouse.current = { x: e.clientX, y: e.clientY };
        applyLookDelta(deltaX, deltaY, 0.003);
      }
    };

    document.addEventListener('pointerlockchange', onPointerLockChange);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    window.addEventListener('contextmenu', onContextMenu);
    canvas.addEventListener('mousedown', onMouseDown);
    canvas.addEventListener('click', onCanvasClick);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);

    return () => {
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      window.removeEventListener('contextmenu', onContextMenu);
      canvas.removeEventListener('mousedown', onMouseDown);
      canvas.removeEventListener('click', onCanvasClick);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
    };
  }, [gl.domElement, onPointerLockChangeState]);

  useEffect(() => {
    if (!touchLookDelta || isModalOpen || isEmojiRadialOpen) return;
    if (touchLookDelta.dx === 0 && touchLookDelta.dy === 0) return;

    seatEntryLerpTimer.current = 0;
    const sens = 0.004;
    yaw.current -= touchLookDelta.dx * sens;
    pitch.current -= touchLookDelta.dy * sens;

    if (isSeated && cameraMode === 'first') {
      yaw.current = THREE.MathUtils.clamp(yaw.current, -SEATED_MAX_YAW, SEATED_MAX_YAW);
      pitch.current = THREE.MathUtils.clamp(pitch.current, -SEATED_MAX_PITCH, SEATED_MAX_PITCH);
    } else {
      pitch.current = Math.max(-Math.PI / 2.3, Math.min(Math.PI / 2.3, pitch.current));
    }
  }, [touchLookDelta, isSeated, cameraMode, isModalOpen, isEmojiRadialOpen]);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const activeTag = document.activeElement?.tagName;
    const isDomInputFocused =
      activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';

    if (isSeated && currentSeat) {
      const seatPos = currentSeat.position;
      const isBed = !!currentSeat.isBed;
      const isOkeySeat = !!currentSeat.isOkeySeat;
      const seatYaw = currentSeat.rotation || 0;

      if (lastNearSeatId.current !== null) {
        lastNearSeatId.current = null;
        onNearSeatHint?.(null);
      }
      if (lastNearBoothHint.current !== null) {
        lastNearBoothHint.current = null;
        onNearBoothHint?.(null);
      }

      if (!wasSeated.current || lastSeatedId.current !== currentSeat.id) {
        wasSeated.current = true;
        lastSeatedId.current = currentSeat.id;
        seatEntryLerpTimer.current = 0.45;
        if (isOkeySeat && document.pointerLockElement) {
          try {
            document.exitPointerLock?.();
          } catch {}
        }
      }

      pos.current.set(seatPos[0], seatPos[1] + (isBed ? 0.28 : 0.42), seatPos[2]);
      bodyYaw.current = seatYaw;

      if (!isWatchOnlyMode) {
        const hasTouchInput =
          touchMoveVector &&
          (Math.abs(touchMoveVector.x) > 0.3 || Math.abs(touchMoveVector.z) > 0.3);
        if (
          (!isDomInputFocused &&
            !isModalOpen &&
            !isEmojiRadialOpen &&
            (keys.current.KeyW ||
              keys.current.KeyS ||
              keys.current.KeyA ||
              keys.current.KeyD ||
              keys.current.Space)) ||
          hasTouchInput
        ) {
          clearAllMovementKeys();
          onSitToggle(null);
          return;
        }
      }

      // Angle default seated camera pitch:
      // - For Okey 101 Table chairs: comfortable -22° downward tabletop angle viewing the 3D tiles, wooden rack, and 3 seated opponents
      // - For Auditorium seats: +6° upward toward the center of the giant IMAX screen (Y = 7.5)
      const defaultSeatedPitch = isOkeySeat
        ? THREE.MathUtils.degToRad(-22)
        : isBed
        ? 0.26
        : THREE.MathUtils.degToRad(6);

      if (seatEntryLerpTimer.current > 0) {
        seatEntryLerpTimer.current = Math.max(0, seatEntryLerpTimer.current - delta);
        let diffYaw = seatYaw - yaw.current;
        while (diffYaw > Math.PI) diffYaw -= Math.PI * 2;
        while (diffYaw < -Math.PI) diffYaw += Math.PI * 2;
        yaw.current = THREE.MathUtils.damp(yaw.current, yaw.current + diffYaw, 14, delta);
        pitch.current = THREE.MathUtils.damp(pitch.current, defaultSeatedPitch, 14, delta);
      }

      if (isWatchOnlyMode) {
        const perspCam = camera as THREE.PerspectiveCamera;
        const vFovRad = THREE.MathUtils.degToRad(perspCam.fov || 72);
        const tanHalfFov = Math.tan(vFovRad / 2);
        const aspect =
          perspCam.aspect || window.innerWidth / Math.max(1, window.innerHeight);
        // Frame the 20.8m x 11.7m screen at (0, 7.5, -25.72) full-bleed across the viewport
        const distH = (11.7 / 2) / tanHalfFov;
        const distW = (20.8 / 2) / (tanHalfFov * aspect);
        const focusDist = Math.max(distH, distW);
        camera.position.set(0, 7.5, -25.72 + focusDist);
        camEuler.current.set(0, 0, 0, 'YXZ');
        camQuat.current.setFromEuler(camEuler.current);
        camera.quaternion.copy(camQuat.current);
      } else if (cameraMode === 'first') {
        let relYaw = yaw.current - seatYaw;
        while (relYaw > Math.PI) relYaw -= Math.PI * 2;
        while (relYaw < -Math.PI) relYaw += Math.PI * 2;
        relYaw = THREE.MathUtils.clamp(relYaw, -SEATED_MAX_YAW, SEATED_MAX_YAW);
        yaw.current = seatYaw + relYaw;
        pitch.current = THREE.MathUtils.clamp(
          pitch.current,
          -SEATED_MAX_PITCH,
          isBed ? THREE.MathUtils.degToRad(65) : SEATED_MAX_PITCH
        );

        const forwardOffsetX = -Math.sin(seatYaw) * (isOkeySeat ? 0.08 : 0.12);
        const forwardOffsetZ = -Math.cos(seatYaw) * (isOkeySeat ? 0.08 : 0.12);

        if (isBed) {
          desiredCamPos.current.set(seatPos[0], seatPos[1] + 0.94, seatPos[2] + 0.16);
        } else if (isOkeySeat) {
          desiredCamPos.current.set(
            seatPos[0] + forwardOffsetX,
            seatPos[1] + 1.24,
            seatPos[2] + forwardOffsetZ
          );
        } else {
          desiredCamPos.current.set(seatPos[0], seatPos[1] + 1.17, seatPos[2] - 0.12);
        }
        if (seatEntryLerpTimer.current > 0) {
          camera.position.lerp(desiredCamPos.current, 1 - Math.exp(-20 * delta));
        } else {
          camera.position.copy(desiredCamPos.current);
        }

        camEuler.current.set(pitch.current, yaw.current, 0, 'YXZ');
        camQuat.current.setFromEuler(camEuler.current);
        camera.quaternion.copy(camQuat.current);
      } else {
        const orbitDist = isBed ? 2.65 : 2.4;
        const cosPitch = Math.cos(pitch.current);
        desiredCamPos.current.set(
          seatPos[0] + Math.sin(yaw.current) * cosPitch * orbitDist,
          seatPos[1] + (isBed ? 1.18 : 1.38) - Math.sin(pitch.current) * 1.1,
          seatPos[2] + Math.cos(yaw.current) * cosPitch * orbitDist
        );
        camera.position.lerp(desiredCamPos.current, 1 - Math.exp(-16 * delta));

        orbitLookTarget.current.set(
          seatPos[0] - Math.sin(seatYaw) * 0.35,
          seatPos[1] + (isBed ? 0.68 : 0.95),
          seatPos[2] - Math.cos(seatYaw) * 0.35
        );
        orbitLookMatrix.current.lookAt(
          camera.position,
          orbitLookTarget.current,
          camera.up
        );
        camQuat.current.setFromRotationMatrix(orbitLookMatrix.current);
        camera.quaternion.slerp(camQuat.current, 1 - Math.exp(-20 * delta));
      }
      camera.updateMatrixWorld(true);

      const syncTarget = (key: string) => {
        if (!playersRef.current[key]) {
          playersRef.current[key] = {
            targetPos: pos.current.clone(),
            targetRot: seatYaw,
            isWalking: false,
            isSitting: true,
            isBed,
            seatId: currentSeat.id
          };
        } else {
          playersRef.current[key].targetPos.copy(pos.current);
          playersRef.current[key].targetRot = seatYaw;
          playersRef.current[key].isWalking = false;
          playersRef.current[key].isSitting = true;
          playersRef.current[key].isBed = isBed;
          playersRef.current[key].seatId = currentSeat.id;
        }
      };

      syncTarget('__local__');
      if (selfId) {
        syncTarget(selfId);
      }

      const now = performance.now();
      if (now - lastEmitTime.current >= 66) {
        const posDelta = pos.current.distanceTo(lastEmittedPos.current);
        const rotDelta = Math.abs(seatYaw - lastEmittedRot.current);
        if (posDelta > 0.01 || rotDelta > 0.01 || !lastEmittedSitting.current) {
          lastEmitTime.current = now;
          lastEmittedPos.current.copy(pos.current);
          lastEmittedRot.current = seatYaw;
          lastEmittedSitting.current = true;
          lastEmittedWalking.current = false;
          onMoveEmit({
            position: [pos.current.x, pos.current.y, pos.current.z],
            rotation: seatYaw,
            isWalking: false,
            isSitting: true,
            isBed,
            seatId: currentSeat.id
          });
        }
      }
      return;
    }

    if (wasSeated.current) {
      wasSeated.current = false;
      const prevId = lastSeatedId.current;
      lastSeatedId.current = null;
      if (prevId && prevId.startsWith('okey-seat-')) {
        // Step slightly outward away from the Okey table when standing up
        pos.current.x += Math.sin(bodyYaw.current) * 0.48;
        pos.current.z += Math.cos(bodyYaw.current) * 0.48;
      } else {
        pos.current.z -= 0.55;
      }
      onMoveEmit({
        position: [pos.current.x, pos.current.y, pos.current.z],
        rotation: bodyYaw.current,
        isWalking: false,
        isSitting: false
      });
    }

    let moveZ = 0;
    let moveX = 0;

    if (!isDomInputFocused && !isModalOpen && !isEmojiRadialOpen) {
      moveZ = (keys.current.KeyS ? 1 : 0) - (keys.current.KeyW ? 1 : 0);
      moveX = (keys.current.KeyD ? 1 : 0) - (keys.current.KeyA ? 1 : 0);
    }

    if (touchMoveVector) {
      moveX += touchMoveVector.x;
      moveZ += touchMoveVector.z;
    }

    const isSprinting =
      !isModalOpen && !isEmojiRadialOpen && (!!keys.current.ShiftLeft || !!keys.current.ShiftRight);
    const speed = isSprinting ? 6.5 : 4.2;

    const hasMovementInput = moveX * moveX + moveZ * moveZ > 0.01;
    if (hasMovementInput) {
      if (hasActiveEmoteRef.current) {
        onCancelEmote?.();
      }

      const len = Math.hypot(moveX, moveZ);
      const normX = len > 1.0 ? moveX / len : moveX;
      const normZ = len > 1.0 ? moveZ / len : moveZ;

      const sinY = Math.sin(yaw.current);
      const cosY = Math.cos(yaw.current);

      const worldDirX = normX * cosY + normZ * sinY;
      const worldDirZ = -normX * sinY + normZ * cosY;

      vel.current.x = THREE.MathUtils.lerp(vel.current.x, worldDirX * speed, 1 - Math.exp(-18 * delta));
      vel.current.z = THREE.MathUtils.lerp(vel.current.z, worldDirZ * speed, 1 - Math.exp(-18 * delta));

      if (cameraMode === 'third') {
        bodyYaw.current = Math.atan2(-worldDirX, -worldDirZ);
      } else {
        bodyYaw.current = yaw.current;
      }
    } else {
      vel.current.x = THREE.MathUtils.lerp(vel.current.x, 0, 1 - Math.exp(-15 * delta));
      vel.current.z = THREE.MathUtils.lerp(vel.current.z, 0, 1 - Math.exp(-15 * delta));
      if (cameraMode === 'first') {
        bodyYaw.current = yaw.current;
      }
    }

    const nextX = pos.current.x + vel.current.x * delta;
    const nextZ = pos.current.z + vel.current.z * delta;
    const curY = pos.current.y;

    if (checkPlayerCollision(nextX, nextZ, curY)) {
      pos.current.x = nextX;
      pos.current.z = nextZ;
    } else {
      if (checkPlayerCollision(nextX, pos.current.z, curY)) {
        pos.current.x = nextX;
      }
      if (checkPlayerCollision(pos.current.x, nextZ, curY)) {
        pos.current.z = nextZ;
      }
    }

    const targetFloorY = getFloorHeight(pos.current.x, pos.current.z, pos.current.y);
    if (keys.current.Space && isGrounded.current && !isChatFocused && !isModalOpen && !isEmojiRadialOpen) {
      verticalVel.current = 5.4;
      isGrounded.current = false;
      if (hasActiveEmoteRef.current) {
        onCancelEmote?.();
      }
    }

    if (!isGrounded.current) {
      verticalVel.current -= 18 * delta;
      pos.current.y += verticalVel.current * delta;
      if (pos.current.y <= targetFloorY) {
        pos.current.y = targetFloorY;
        verticalVel.current = 0;
        isGrounded.current = true;
      }
    } else {
      pos.current.y = THREE.MathUtils.lerp(pos.current.y, targetFloorY, 1 - Math.exp(-16 * delta));
    }

    // Check Open-Front Balcony Control Desk & Quick-Access proximity hints
    let nextBoothHint: BoothProximityHint = null;
    if (pos.current.y >= 6.4) {
      const distConsole = Math.hypot(
        pos.current.x - BOOTH_CONSOLE_WORLD_POS[0],
        pos.current.z - BOOTH_CONSOLE_WORLD_POS[2]
      );
      const distUpperExit = Math.hypot(
        pos.current.x - BOOTH_ACCESS_UPPER_POS[0],
        pos.current.z - BOOTH_ACCESS_UPPER_POS[2]
      );
      if (distConsole < 2.6) {
        const aimed = boothConsoleAimController.getAimedButton();
        nextBoothHint = aimed ? aimed.label : 'console';
      } else if (distUpperExit < 2.2) {
        nextBoothHint = 'exit_booth';
      }
    } else {
      const distGroundKiosk = Math.hypot(
        pos.current.x - BOOTH_ACCESS_LOWER_POS[0],
        pos.current.z - BOOTH_ACCESS_LOWER_POS[2]
      );
      const distTier6Landing = Math.hypot(
        pos.current.x - BOOTH_ACCESS_TIER6_POS[0],
        pos.current.z - BOOTH_ACCESS_TIER6_POS[2]
      );
      if (
        (pos.current.y < 1.6 && distGroundKiosk < 2.3) ||
        (pos.current.y >= 4.2 && distTier6Landing < 2.1)
      ) {
        nextBoothHint = 'enter_booth';
      }
    }

    if (nextBoothHint !== lastNearBoothHint.current) {
      lastNearBoothHint.current = nextBoothHint;
      onNearBoothHint?.(nextBoothHint);
    }

    let nearestSeat: SeatInfo | null = null;
    let minSeatDist = 1.95;
    if (!nextBoothHint) {
      for (const s of SEATS_CONFIG) {
        if (Math.abs(pos.current.y - s.position[1]) > 1.35) continue;
        const dist = Math.hypot(pos.current.x - s.position[0], pos.current.z - s.position[2]);
        if (dist < minSeatDist) {
          minSeatDist = dist;
          nearestSeat = s;
        }
      }
    }
    const nextSeatId = nearestSeat ? nearestSeat.id : null;
    if (nextSeatId !== lastNearSeatId.current) {
      lastNearSeatId.current = nextSeatId;
      onNearSeatHint?.(nearestSeat);
    }

    const distToPopcorn = Math.hypot(
      pos.current.x - POPCORN_BUCKET_WORLD_POS[0],
      pos.current.z - POPCORN_BUCKET_WORLD_POS[2]
    );
    const isNearPop = distToPopcorn < 2.2;
    if (isNearPop !== lastNearPopcorn.current) {
      lastNearPopcorn.current = isNearPop;
      onNearPopcornHint?.(isNearPop);
    }

    const eyeHeight = pos.current.y + 1.6;
    if (cameraMode === 'first') {
      camera.position.set(pos.current.x, eyeHeight, pos.current.z);
      camEuler.current.set(pitch.current, yaw.current, 0, 'YXZ');
      camQuat.current.setFromEuler(camEuler.current);
      camera.quaternion.copy(camQuat.current);
    } else {
      const camDist = 2.9;
      desiredCamPos.current.set(
        pos.current.x + Math.sin(yaw.current) * camDist,
        eyeHeight + 0.55,
        pos.current.z + Math.cos(yaw.current) * camDist
      );
      camera.position.lerp(desiredCamPos.current, 1 - Math.exp(-15 * delta));
      camEuler.current.set(pitch.current, yaw.current, 0, 'YXZ');
      camQuat.current.setFromEuler(camEuler.current);
      camera.quaternion.slerp(camQuat.current, 1 - Math.exp(-28 * delta));
    }
    camera.updateMatrixWorld(true);

    const speedMag = Math.hypot(vel.current.x, vel.current.z);
    const isWalking = speedMag > 0.05;

    const syncStandingTarget = (key: string) => {
      if (!playersRef.current[key]) {
        playersRef.current[key] = {
          targetPos: pos.current.clone(),
          targetRot: bodyYaw.current,
          isWalking,
          isSitting: isSeated,
          isBed: currentSeat?.isBed,
          seatId: currentSeat?.id
        };
      } else {
        playersRef.current[key].targetPos.copy(pos.current);
        playersRef.current[key].targetRot = bodyYaw.current;
        playersRef.current[key].isWalking = isWalking;
        playersRef.current[key].isSitting = isSeated;
        playersRef.current[key].isBed = currentSeat?.isBed;
        playersRef.current[key].seatId = currentSeat?.id;
      }
    };

    syncStandingTarget('__local__');
    if (selfId) {
      syncStandingTarget(selfId);
    }

    const now = performance.now();
    if (now - lastEmitTime.current >= 66) {
      const posDelta = pos.current.distanceTo(lastEmittedPos.current);
      const rotDelta = Math.abs(bodyYaw.current - lastEmittedRot.current);
      const stateChanged =
        isWalking !== lastEmittedWalking.current || isSeated !== lastEmittedSitting.current;

      if (posDelta > 0.01 || rotDelta > 0.01 || stateChanged) {
        lastEmitTime.current = now;
        lastEmittedPos.current.copy(pos.current);
        lastEmittedRot.current = bodyYaw.current;
        lastEmittedWalking.current = isWalking;
        lastEmittedSitting.current = isSeated;

        onMoveEmit({
          position: [pos.current.x, pos.current.y, pos.current.z],
          rotation: bodyYaw.current,
          isWalking,
          isSitting: isSeated,
          isBed: currentSeat?.isBed,
          seatId: currentSeat?.id
        });
      }
    }
  });

  return null;
};
