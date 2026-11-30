import React, { useRef, useMemo, useState, useEffect } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { PlayerAvatar } from './PlayerAvatar';
import { AvatarConfig, PlayerState } from '../../types/cinema';

type StudioCameraView = 'full' | 'face';

const STUDIO_FLOOR_GEO = new THREE.CircleGeometry(1.18, 40);
const STUDIO_FLOOR_MAT = new THREE.MeshStandardMaterial({
  color: '#14151b',
  roughness: 0.72,
  metalness: 0.15
});
const STUDIO_RING_GEO = new THREE.RingGeometry(1.14, 1.17, 40);
const STUDIO_RING_MAT = new THREE.MeshBasicMaterial({
  color: '#ffffff',
  transparent: true,
  opacity: 0.12
});

function detectSoftwareWebGL(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return false;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (!dbg) return false;
    const renderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
    return /SwiftShader|llvmpipe|Software|Basic Render/i.test(renderer);
  } catch {
    return false;
  }
}

function StudioEnvironment() {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmremGenerator = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    const prevEnv = scene.environment;
    scene.environment = envRT.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    return () => {
      scene.environment = prevEnv;
      envRT.dispose();
    };
  }, [gl, scene]);

  return null;
}

interface AvatarStudioPreviewProps {
  avatarConfig: AvatarConfig;
  speakingLevel?: number;
  isSpeaking?: boolean;
}

function StudioScene({
  avatarConfig,
  speakingLevel = 0,
  isSpeaking = false,
  rotationYRef,
  cameraView
}: {
  avatarConfig: AvatarConfig;
  speakingLevel?: number;
  isSpeaking?: boolean;
  rotationYRef: React.MutableRefObject<number>;
  cameraView: StudioCameraView;
}) {
  const rootGroup = useRef<THREE.Group>(null);
  const { camera } = useThree();
  const lookTargetRef = useRef(new THREE.Vector3(0, 0.02, 0));

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (rootGroup.current) {
      rootGroup.current.rotation.y = THREE.MathUtils.damp(
        rootGroup.current.rotation.y,
        rotationYRef.current,
        14,
        dt
      );
    }

    const isFace = cameraView === 'face';
    const targetCamX = 0;
    const targetCamY = isFace ? 0.74 : 0.14;
    const targetCamZ = isFace ? 0.88 : 2.85;
    const targetLookY = isFace ? 0.73 : 0.02;

    camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamX, 8, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamY, 8, dt);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamZ, 8, dt);

    lookTargetRef.current.y = THREE.MathUtils.damp(
      lookTargetRef.current.y,
      targetLookY,
      8,
      dt
    );
    camera.lookAt(lookTargetRef.current);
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
      <StudioEnvironment />
      {/* 3-Point Studio Lighting Rig: Warm Key + Cool Hemisphere Fill + Crisp Rim Backlight */}
      <hemisphereLight args={['#dbeafe', '#1e1b24', 0.85]} />
      <directionalLight position={[2.8, 4.2, 3.4]} intensity={1.75} color="#fff5e6" />
      <directionalLight position={[-3.2, 2.4, 2.0]} intensity={0.75} color="#cbd5e1" />
      <directionalLight position={[0.2, 3.0, -3.2]} intensity={1.15} color="#93c5fd" />

      <group ref={rootGroup} position={[0, -0.92, 0]}>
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
    const [cameraView, setCameraView] = useState<StudioCameraView>('full');
    const isSoftwareGl = useMemo(() => detectSoftwareWebGL(), []);

    const handlePointerDown = (e: React.PointerEvent) => {
      if ((e.target as HTMLElement).closest('button')) return;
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
        className="relative w-full h-full min-h-[280px] bg-[#0c0c10] overflow-hidden cursor-grab active:cursor-grabbing select-none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <Canvas
          dpr={isSoftwareGl ? 1 : [1, 2]}
          shadows={false}
          gl={{
            antialias: !isSoftwareGl,
            powerPreference: 'high-performance',
            stencil: false,
            depth: true,
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.05
          }}
          camera={{ position: [0, 0.14, 2.85], fov: 38 }}
          className="w-full h-full"
        >
          <StudioScene
            avatarConfig={avatarConfig}
            speakingLevel={speakingLevel}
            isSpeaking={isSpeaking}
            rotationYRef={rotationYRef}
            cameraView={cameraView}
          />
        </Canvas>

        {/* Camera View Switcher (Full Body vs Face Close-Up) */}
        <div
          className="absolute bottom-2.5 right-2.5 z-10 flex items-center gap-1 p-0.5 rounded-[7px] bg-[#141417]/95 border border-white/[0.10]"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => setCameraView('full')}
            className={`h-[24px] px-2.5 rounded-[5px] text-[11px] font-medium transition cursor-pointer ${
              cameraView === 'full'
                ? 'bg-[#f4f4f6] text-[#0c0c0e]'
                : 'text-[#8e8e93] hover:text-[#f4f4f6]'
            }`}
          >
            Tam Boy
          </button>
          <button
            type="button"
            onClick={() => setCameraView('face')}
            className={`h-[24px] px-2.5 rounded-[5px] text-[11px] font-medium transition cursor-pointer ${
              cameraView === 'face'
                ? 'bg-[#f4f4f6] text-[#0c0c0e]'
                : 'text-[#8e8e93] hover:text-[#f4f4f6]'
            }`}
          >
            Yüz Yakın
          </button>
        </div>
      </div>
    );
  }
);
