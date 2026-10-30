import React, { useRef, useMemo } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { PlayerAvatar } from './PlayerAvatar';
import { AvatarConfig, PlayerState } from '../../types/cinema';

const STUDIO_FLOOR_GEO = new THREE.CircleGeometry(1.15, 32);
const STUDIO_FLOOR_MAT = new THREE.MeshLambertMaterial({ color: '#141417' });
const STUDIO_RING_GEO = new THREE.RingGeometry(1.13, 1.15, 32);
const STUDIO_RING_MAT = new THREE.MeshBasicMaterial({
  color: '#ffffff',
  transparent: true,
  opacity: 0.08
});

interface AvatarStudioPreviewProps {
  avatarConfig: AvatarConfig;
  speakingLevel?: number;
  isSpeaking?: boolean;
}

function StudioScene({
  avatarConfig,
  speakingLevel = 0,
  isSpeaking = false,
  rotationYRef
}: {
  avatarConfig: AvatarConfig;
  speakingLevel?: number;
  isSpeaking?: boolean;
  rotationYRef: React.MutableRefObject<number>;
}) {
  const rootGroup = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (rootGroup.current) {
      rootGroup.current.rotation.y = THREE.MathUtils.damp(
        rootGroup.current.rotation.y,
        rotationYRef.current,
        14,
        Math.min(delta, 0.05)
      );
    }
  });

  const dummyPlayer: PlayerState = useMemo(
    () => ({
      id: 'preview-player',
      username: 'Preview',
      color: avatarConfig.outfitColor,
      avatarConfig,
      position: [0, 0, 0],
      rotation: 0,
      isSitting: false
    }),
    [avatarConfig]
  );

  return (
    <>
      <ambientLight intensity={1.05} color="#ffffff" />
      <directionalLight position={[3, 4, 3]} intensity={1.65} color="#fff7ed" />
      <directionalLight position={[-3, 2, 2]} intensity={0.8} color="#e2e8f0" />

      <group ref={rootGroup} position={[0, -0.88, 0]}>
        {/* Neutral Matte Dark Studio Floor Disc */}
        <mesh
          position={[0, -0.01, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          geometry={STUDIO_FLOOR_GEO}
          material={STUDIO_FLOOR_MAT}
        />
        <mesh
          position={[0, 0.002, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          geometry={STUDIO_RING_GEO}
          material={STUDIO_RING_MAT}
        />

        <PlayerAvatar
          player={dummyPlayer}
          isSelf={true}
          showSelfAvatar={true}
          isSpeaking={isSpeaking}
          speakingLevel={speakingLevel}
          previewMode={true}
        />
      </group>
    </>
  );
}

export const AvatarStudioPreview: React.FC<AvatarStudioPreviewProps> = React.memo(
  ({ avatarConfig, speakingLevel = 0, isSpeaking = false }) => {
    const rotationYRef = useRef(0);
    const isDragging = useRef(false);
    const prevMouseX = useRef(0);

    const handlePointerDown = (e: React.PointerEvent) => {
      isDragging.current = true;
      prevMouseX.current = e.clientX;
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    };

    const handlePointerMove = (e: React.PointerEvent) => {
      if (!isDragging.current) return;
      const deltaX = e.clientX - prevMouseX.current;
      prevMouseX.current = e.clientX;
      rotationYRef.current += deltaX * 0.015;
    };

    const handlePointerUp = (e: React.PointerEvent) => {
      isDragging.current = false;
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
    };

    return (
      <div
        className="relative w-full h-full min-h-[280px] bg-[#0c0c0e] overflow-hidden cursor-grab active:cursor-grabbing select-none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <Canvas
          dpr={[1, 1.15]}
          shadows={false}
          gl={{
            antialias: false,
            powerPreference: 'high-performance',
            stencil: false,
            depth: true
          }}
          camera={{ position: [0, 0.8, 2.75], fov: 40 }}
          className="w-full h-full"
        >
          <StudioScene
            avatarConfig={avatarConfig}
            speakingLevel={speakingLevel}
            isSpeaking={isSpeaking}
            rotationYRef={rotationYRef}
          />
        </Canvas>
      </div>
    );
  }
);

