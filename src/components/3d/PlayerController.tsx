import React, { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { checkPlayerCollision, getFloorHeight, SEATS_CONFIG, POPCORN_BUCKET_WORLD_POS } from './CinemaMap';
import { SeatInfo, MutablePlayerTarget } from '../../types/cinema';
import { playSitSound } from '../../audio/soundEffects';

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
    seatId?: string;
  }) => void;
  isSeated: boolean;
  currentSeat: SeatInfo | null;
  isWatchOnlyMode?: boolean;
  onSitToggle: (seat?: SeatInfo | null) => void;
  onPopcornInteract?: () => void;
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
}

const SEATED_MAX_YAW = THREE.MathUtils.degToRad(85);
const SEATED_MAX_PITCH = THREE.MathUtils.degToRad(45);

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
  onNearPopcornHint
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

  const wasSeated = useRef(false);
  const lastSeatedId = useRef<string | null>(null);
  const seatEntryLerpTimer = useRef<number>(0);

  const isSeatedRef = useRef(isSeated);
  const cameraModeRef = useRef(cameraMode);
  const isModalOpenRef = useRef(isModalOpen || isEmojiRadialOpen);
  const isWatchOnlyModeRef = useRef(isWatchOnlyMode);
  const hasActiveEmoteRef = useRef(hasActiveEmote);
  isSeatedRef.current = isSeated;
  cameraModeRef.current = cameraMode;
  isModalOpenRef.current = isModalOpen || isEmojiRadialOpen;
  isWatchOnlyModeRef.current = isWatchOnlyMode;
  hasActiveEmoteRef.current = hasActiveEmote;

  // Helper to immediately clear all held movement keys & velocity so player never gets stuck moving
  const clearAllMovementKeys = () => {
    keys.current = {};
    isMouseDown.current = false;
    vel.current.set(0, 0, 0);
  };

  // Clear held keys whenever chat, modal, or emote wheel opens
  useEffect(() => {
    if (isChatFocused || isModalOpen || isEmojiRadialOpen) {
      clearAllMovementKeys();
    }
  }, [isChatFocused, isModalOpen, isEmojiRadialOpen]);

  // Keyboard navigation & interaction ([B] for Emote Wheel, [E] single press for Sit / Popcorn, [Space] to stand)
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

      // Pressing Space while seated stands up immediately
      if (e.code === 'Space' && !e.repeat && isSeatedRef.current && !isWatchOnlyModeRef.current) {
        e.preventDefault();
        clearAllMovementKeys();
        onSitToggle(null);
        return;
      }

      // [B] opens / toggles the Radial Emote & Dance Wheel
      if (e.code === 'KeyB' && !e.repeat) {
        e.preventDefault();
        clearAllMovementKeys();
        document.exitPointerLock?.();
        onOpenEmojiRadial?.(!isEmojiRadialOpen);
        return;
      }

      // Single press [E] to sit on nearest chair or grab popcorn
      if (e.code === 'KeyE' && !e.repeat) {
        if (isSeatedRef.current) {
          return;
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
        let minDist = 1.8;
        for (const s of SEATS_CONFIG) {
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
    onOpenEmojiRadial,
    onToggleFullscreen
  ]);

  useEffect(() => {
    const canvas = gl.domElement;

    const onPointerLockChange = () => {
      const locked = !!document.pointerLockElement;
      isPointerLocked.current = locked;
      // Exiting pointer lock (e.g. pressing ESC while holding WASD) often swallows keyup in browsers.
      // Always clear movement keys & velocity on pointer lock state change so player never gets stuck!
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

    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 0) {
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

    const onMouseUp = () => {
      isMouseDown.current = false;
    };

    const applyLookDelta = (dx: number, dy: number, sens: number) => {
      seatEntryLerpTimer.current = 0;
      yaw.current -= dx * sens;
      pitch.current -= dy * sens;

      if (isSeatedRef.current && cameraModeRef.current === 'first') {
        yaw.current = THREE.MathUtils.clamp(yaw.current, -SEATED_MAX_YAW, SEATED_MAX_YAW);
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
        const deltaX = e.clientX - prevMouse.current.x;
        const deltaY = e.clientY - prevMouse.current.y;
        prevMouse.current = { x: e.clientX, y: e.clientY };
        applyLookDelta(deltaX, deltaY, 0.003);
      }
    };

    document.addEventListener('pointerlockchange', onPointerLockChange);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    canvas.addEventListener('mousedown', onMouseDown);
    canvas.addEventListener('click', onCanvasClick);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);

    return () => {
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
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

      // Immediately clear nearSeat hint while seated
      if (lastNearSeatId.current !== null) {
        lastNearSeatId.current = null;
        onNearSeatHint?.(null);
      }

      if (!wasSeated.current || lastSeatedId.current !== currentSeat.id) {
        wasSeated.current = true;
        lastSeatedId.current = currentSeat.id;
        seatEntryLerpTimer.current = 0.45;
      }

      pos.current.set(seatPos[0], seatPos[1] + 0.45, seatPos[2]);
      bodyYaw.current = 0;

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

      if (seatEntryLerpTimer.current > 0) {
        seatEntryLerpTimer.current = Math.max(0, seatEntryLerpTimer.current - delta);
        while (yaw.current > Math.PI) yaw.current -= Math.PI * 2;
        while (yaw.current < -Math.PI) yaw.current += Math.PI * 2;
        yaw.current = THREE.MathUtils.damp(yaw.current, 0, 14, delta);
        pitch.current = THREE.MathUtils.damp(pitch.current, 0, 14, delta);
      }

      if (cameraMode === 'first') {
        yaw.current = THREE.MathUtils.clamp(yaw.current, -SEATED_MAX_YAW, SEATED_MAX_YAW);
        pitch.current = THREE.MathUtils.clamp(pitch.current, -SEATED_MAX_PITCH, SEATED_MAX_PITCH);

        desiredCamPos.current.set(seatPos[0], seatPos[1] + 1.15, seatPos[2] - 0.15);
        camera.position.lerp(desiredCamPos.current, 1 - Math.exp(-20 * delta));

        camEuler.current.set(pitch.current, yaw.current, 0, 'YXZ');
        camQuat.current.setFromEuler(camEuler.current);
        camera.quaternion.slerp(camQuat.current, 1 - Math.exp(-22 * delta));
      } else {
        const orbitDist = 2.4;
        const cosPitch = Math.cos(pitch.current);
        desiredCamPos.current.set(
          seatPos[0] + Math.sin(yaw.current) * cosPitch * orbitDist,
          seatPos[1] + 1.45 - Math.sin(pitch.current) * 1.1,
          seatPos[2] + Math.cos(yaw.current) * cosPitch * orbitDist
        );
        camera.position.lerp(desiredCamPos.current, 1 - Math.exp(-16 * delta));

        orbitLookTarget.current.set(seatPos[0], seatPos[1] + 1.1, seatPos[2] - 0.1);
        orbitLookMatrix.current.lookAt(
          camera.position,
          orbitLookTarget.current,
          camera.up
        );
        camQuat.current.setFromRotationMatrix(orbitLookMatrix.current);
        camera.quaternion.slerp(camQuat.current, 1 - Math.exp(-20 * delta));
      }

      if (selfId) {
        if (!playersRef.current[selfId]) {
          playersRef.current[selfId] = {
            targetPos: pos.current.clone(),
            targetRot: 0,
            isWalking: false,
            isSitting: true,
            seatId: currentSeat.id
          };
        } else {
          playersRef.current[selfId].targetPos.copy(pos.current);
          playersRef.current[selfId].targetRot = 0;
          playersRef.current[selfId].isWalking = false;
          playersRef.current[selfId].isSitting = true;
          playersRef.current[selfId].seatId = currentSeat.id;
        }
      }

      const now = performance.now();
      if (now - lastEmitTime.current >= 66) {
        const posDelta = pos.current.distanceTo(lastEmittedPos.current);
        const rotDelta = Math.abs(0 - lastEmittedRot.current);
        if (posDelta > 0.01 || rotDelta > 0.01 || !lastEmittedSitting.current) {
          lastEmitTime.current = now;
          lastEmittedPos.current.copy(pos.current);
          lastEmittedRot.current = 0;
          lastEmittedSitting.current = true;
          lastEmittedWalking.current = false;
          onMoveEmit({
            position: [pos.current.x, pos.current.y, pos.current.z],
            rotation: 0,
            isWalking: false,
            isSitting: true,
            seatId: currentSeat.id
          });
        }
      }
      return;
    }

    if (wasSeated.current) {
      wasSeated.current = false;
      lastSeatedId.current = null;
      pos.current.z -= 0.55;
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
      // Moving with WASD or joystick immediately cancels active dance emote and restores camera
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

    if (checkPlayerCollision(nextX, nextZ)) {
      pos.current.x = nextX;
      pos.current.z = nextZ;
    } else {
      if (checkPlayerCollision(nextX, pos.current.z)) {
        pos.current.x = nextX;
      }
      if (checkPlayerCollision(pos.current.x, nextZ)) {
        pos.current.z = nextZ;
      }
    }

    const targetFloorY = getFloorHeight(pos.current.x, pos.current.z);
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

    let nearestSeat: SeatInfo | null = null;
    let minSeatDist = 1.8;
    for (const s of SEATS_CONFIG) {
      const dist = Math.hypot(pos.current.x - s.position[0], pos.current.z - s.position[2]);
      if (dist < minSeatDist) {
        minSeatDist = dist;
        nearestSeat = s;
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
      desiredCamPos.current.set(pos.current.x, eyeHeight, pos.current.z);
      camera.position.lerp(desiredCamPos.current, 1 - Math.exp(-32 * delta));
    } else {
      const camDist = 2.9;
      desiredCamPos.current.set(
        pos.current.x + Math.sin(yaw.current) * camDist,
        eyeHeight + 0.55,
        pos.current.z + Math.cos(yaw.current) * camDist
      );
      camera.position.lerp(desiredCamPos.current, 1 - Math.exp(-15 * delta));
    }

    camEuler.current.set(pitch.current, yaw.current, 0, 'YXZ');
    camQuat.current.setFromEuler(camEuler.current);
    camera.quaternion.slerp(camQuat.current, 1 - Math.exp(-28 * delta));

    const speedMag = Math.hypot(vel.current.x, vel.current.z);
    const isWalking = speedMag > 0.05;

    if (selfId) {
      if (!playersRef.current[selfId]) {
        playersRef.current[selfId] = {
          targetPos: pos.current.clone(),
          targetRot: bodyYaw.current,
          isWalking,
          isSitting: false
        };
      } else {
        playersRef.current[selfId].targetPos.copy(pos.current);
        playersRef.current[selfId].targetRot = bodyYaw.current;
        playersRef.current[selfId].isWalking = isWalking;
        playersRef.current[selfId].isSitting = false;
        playersRef.current[selfId].seatId = undefined;
      }
    }

    const now = performance.now();
    if (now - lastEmitTime.current >= 66) {
      const posDelta = pos.current.distanceTo(lastEmittedPos.current);
      const rotDelta = Math.abs(bodyYaw.current - lastEmittedRot.current);
      const stateChanged =
        isWalking !== lastEmittedWalking.current || lastEmittedSitting.current !== false;

      if (posDelta > 0.01 || rotDelta > 0.01 || stateChanged) {
        lastEmitTime.current = now;
        lastEmittedPos.current.copy(pos.current);
        lastEmittedRot.current = bodyYaw.current;
        lastEmittedWalking.current = isWalking;
        lastEmittedSitting.current = false;

        onMoveEmit({
          position: [pos.current.x, pos.current.y, pos.current.z],
          rotation: bodyYaw.current,
          isWalking,
          isSitting: false
        });
      }
    }
  });

  return null;
};
