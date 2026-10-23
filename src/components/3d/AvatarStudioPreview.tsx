import React, { useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { PlayerAvatar } from './PlayerAvatar';
import { AvatarConfig, PlayerState } from '../../types/cinema';

interface AvatarStudioPreviewProps {
  avatarConfig: AvatarConfig;
  speakingLevel?: number;
  isSpeaking?: boolean;
}

function StudioScene({
  avatarConfig,
  speakingLevel = 0,
  isSpeaking = false,
  rotationY
}: {
  avatarConfig: AvatarConfig;
  speakingLevel?: number;
  isSpeaking?: boolean;
  rotationY: number;
}) {
  const rootGroup = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (rootGroup.current) {
      rootGroup.current.rotation.y = THREE.MathUtils.damp(
        rootGroup.current.rotation.y,
        rotationY,
        14,
        delta
      );
    }
  });

  const dummyPlayer: PlayerState = {
    id: 'preview-player',
    username: 'Preview',
    color: avatarConfig.outfitColor,
    avatarConfig,
    position: [0, 0, 0],
    rotation: 0,
    isSitting: false
  };

  return (
    <>
      <ambientLight intensity={0.95} color="#ffffff" />
      <directionalLight position={[3, 4, 3]} intensity={1.7} color="#fff7ed" />
      <directionalLight position={[-3, 2, 2]} intensity={0.85} color="#e2e8f0" />
      <directionalLight position={[0, 4, -4]} intensity={1.9} color="#ffffff" />

      <group ref={rootGroup} position={[0, -0.88, 0]}>
        {/* Neutral Matte Dark Studio Floor Disc */}
        <mesh position={[0, -0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[1.15, 48]} />
          <meshStandardMaterial color="#141417" roughness={0.85} metalness={0.05} />
        </mesh>
        <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.13, 1.15, 48]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.08} />
        </mesh>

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

export const AvatarStudioPreview: React.FC<AvatarStudioPreviewProps> = ({
  avatarConfig,
  speakingLevel = 0,
  isSpeaking = false
}) => {
  const [rotationY, setRotationY] = useState(0);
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
    setRotationY((prev) => prev + deltaX * 0.015);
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
        camera={{ position: [0, 0.8, 2.75], fov: 40 }}
        className="w-full h-full"
      >
        <StudioScene
          avatarConfig={avatarConfig}
          speakingLevel={speakingLevel}
          isSpeaking={isSpeaking}
          rotationY={rotationY}
        />
      </Canvas>
    </div>
  );
};
