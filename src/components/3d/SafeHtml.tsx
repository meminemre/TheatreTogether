import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as ReactDOM from 'react-dom/client';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();

function defaultCalculatePosition(
  el: THREE.Object3D,
  camera: THREE.Camera,
  size: { width: number; height: number }
): [number, number] {
  const objectPos = v1.setFromMatrixPosition(el.matrixWorld);
  objectPos.project(camera);
  const widthHalf = size.width / 2;
  const heightHalf = size.height / 2;
  return [objectPos.x * widthHalf + widthHalf, -(objectPos.y * heightHalf) + heightHalf];
}

function isObjectBehindCamera(el: THREE.Object3D, camera: THREE.Camera): boolean {
  const objectPos = v1.setFromMatrixPosition(el.matrixWorld);
  const cameraPos = v2.setFromMatrixPosition(camera.matrixWorld);
  const deltaCamObj = objectPos.sub(cameraPos);
  const camDir = camera.getWorldDirection(v3);
  return deltaCamObj.angleTo(camDir) > Math.PI / 2;
}

function objectScale(el: THREE.Object3D, camera: THREE.Camera): number {
  if (camera instanceof THREE.OrthographicCamera) {
    return camera.zoom;
  }
  if (camera instanceof THREE.PerspectiveCamera) {
    const objectPos = v1.setFromMatrixPosition(el.matrixWorld);
    const cameraPos = v2.setFromMatrixPosition(camera.matrixWorld);
    const vFOV = (camera.fov * Math.PI) / 180;
    const dist = objectPos.distanceTo(cameraPos);
    const scaleFOV = 2 * Math.tan(vFOV / 2) * dist;
    return scaleFOV > 0.0001 ? 1 / scaleFOV : 1;
  }
  return 1;
}

function objectZIndex(
  el: THREE.Object3D,
  camera: THREE.Camera,
  zIndexRange: [number, number]
): number | undefined {
  if (
    camera instanceof THREE.PerspectiveCamera ||
    camera instanceof THREE.OrthographicCamera
  ) {
    const objectPos = v1.setFromMatrixPosition(el.matrixWorld);
    const cameraPos = v2.setFromMatrixPosition(camera.matrixWorld);
    const dist = objectPos.distanceTo(cameraPos);
    const A = (zIndexRange[1] - zIndexRange[0]) / (camera.far - camera.near);
    const B = zIndexRange[1] - A * camera.far;
    return Math.round(A * dist + B);
  }
  return undefined;
}

const epsilon = (value: number) => (Math.abs(value) < 1e-10 ? 0 : value);

function getCSSMatrix(
  matrix: THREE.Matrix4,
  multipliers: number[],
  prepend = ''
): string {
  let matrix3d = 'matrix3d(';
  for (let i = 0; i !== 16; i++) {
    matrix3d += epsilon(multipliers[i] * matrix.elements[i]) + (i !== 15 ? ',' : ')');
  }
  return prepend + matrix3d;
}

const CAMERA_MULTIPLIERS = [1, -1, 1, 1, 1, -1, 1, 1, 1, -1, 1, 1, 1, -1, 1, 1];
function getCameraCSSMatrix(matrix: THREE.Matrix4): string {
  return getCSSMatrix(matrix, CAMERA_MULTIPLIERS);
}

function getObjectCSSMatrix(matrix: THREE.Matrix4, factor: number): string {
  const f = factor;
  const multipliers = [
    1 / f,
    1 / f,
    1 / f,
    1,
    -1 / f,
    -1 / f,
    -1 / f,
    -1,
    1 / f,
    1 / f,
    1 / f,
    1,
    1,
    1,
    1,
    1
  ];
  return getCSSMatrix(matrix, multipliers, 'translate(-50%,-50%)');
}

export interface SafeHtmlProps {
  children?: React.ReactNode;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number] | number;
  center?: boolean;
  transform?: boolean;
  fullScreenMode?: boolean;
  hidden?: boolean;
  portal?: React.MutableRefObject<HTMLElement | null>;
  distanceFactor?: number;
  zIndexRange?: [number, number];
  style?: React.CSSProperties;
  className?: string;
  pointerEvents?: 'auto' | 'none';
}

export const SafeHtml: React.FC<SafeHtmlProps> = ({
  children,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  center = false,
  transform = false,
  fullScreenMode = false,
  hidden = false,
  portal,
  distanceFactor,
  zIndexRange = [16777271, 0],
  style,
  className,
  pointerEvents = 'none'
}) => {
  const { gl, camera, scene, size, events } = useThree();
  const [el] = useState(() => document.createElement('div'));
  const rootRef = useRef<ReactDOM.Root | null>(null);
  const groupRef = useRef<THREE.Group>(null);
  const transformOuterRef = useRef<HTMLDivElement>(null);
  const transformInnerRef = useRef<HTMLDivElement>(null);
  const fullScreenModeRef = useRef(fullScreenMode);
  fullScreenModeRef.current = fullScreenMode;
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;

  const target =
    portal?.current ||
    (events.connected as HTMLElement | undefined) ||
    (gl.domElement.parentNode as HTMLElement | null);

  // Create React root once in passive useEffect and defer unmount to macrotask
  // so ReactDOMRoot.unmount() is NEVER called synchronously while React is rendering!
  useEffect(() => {
    const currentRoot = ReactDOM.createRoot(el);
    rootRef.current = currentRoot;

    return () => {
      rootRef.current = null;
      if (el.parentNode) {
        el.parentNode.removeChild(el);
      }
      setTimeout(() => {
        try {
          currentRoot.unmount();
        } catch {}
      }, 0);
    };
  }, [el]);

  // Attach container element to target DOM parent
  useEffect(() => {
    if (!target) return;
    scene.updateMatrixWorld();
    if (transform) {
      el.style.cssText =
        'position:absolute;top:0;left:0;pointer-events:none;overflow:hidden;';
    } else {
      const vec = groupRef.current
        ? defaultCalculatePosition(groupRef.current, camera, size)
        : [0, 0];
      el.style.cssText = `position:absolute;top:0;left:0;transform:translate3d(${vec[0]}px,${vec[1]}px,0);transform-origin:0 0;pointer-events:none;`;
    }
    target.appendChild(el);

    return () => {
      if (el.parentNode === target) {
        target.removeChild(el);
      }
    };
  }, [target, transform, el]);

  const outerStyles = useMemo<React.CSSProperties>(() => {
    if (transform) {
      if (fullScreenMode) {
        return {
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100vw',
          height: '100vh',
          transformStyle: 'flat',
          transform: 'none',
          pointerEvents: 'none'
        };
      }
      return {
        position: 'absolute',
        top: 0,
        left: 0,
        width: size.width,
        height: size.height,
        transformStyle: 'preserve-3d',
        pointerEvents: 'none'
      };
    }
    return {
      position: 'absolute',
      transform: center ? 'translate3d(-50%,-50%,0)' : 'none',
      ...style
    };
  }, [style, center, size.width, size.height, transform, fullScreenMode]);

  const innerStyles = useMemo<React.CSSProperties>(() => {
    if (fullScreenMode) {
      return {
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        transform: 'none',
        pointerEvents
      };
    }
    return {
      position: 'absolute',
      pointerEvents
    };
  }, [pointerEvents, fullScreenMode]);

  // Render content into the managed root inside passive useEffect
  useEffect(() => {
    const r = rootRef.current;
    if (!r) return;

    if (transform) {
      r.render(
        <div ref={transformOuterRef} style={outerStyles}>
          <div ref={transformInnerRef} style={innerStyles}>
            <div
              className={className}
              style={
                fullScreenMode
                  ? {
                      ...style,
                      width: '100vw',
                      height: '100vh'
                    }
                  : style
              }
            >
              {children}
            </div>
          </div>
        </div>
      );
    } else {
      r.render(
        <div style={outerStyles} className={className}>
          {children}
        </div>
      );
    }
  });

  useFrame(() => {
    const grp = groupRef.current;
    if (!grp) return;

    if (hiddenRef.current) {
      if (el.style.display !== 'none') {
        el.style.display = 'none';
      }
      return;
    }

    // In Full-Screen Watch-Only Focus Mode, bypass 3D CSS matrix projection completely
    if (transform && fullScreenModeRef.current) {
      el.style.display = 'block';
      el.style.position = 'fixed';
      el.style.top = '0px';
      el.style.left = '0px';
      el.style.width = '100vw';
      el.style.height = '100vh';
      el.style.perspective = 'none';
      el.style.zIndex = '20';
      if (transformOuterRef.current && transformInnerRef.current) {
        transformOuterRef.current.style.transform = 'none';
        transformOuterRef.current.style.width = '100vw';
        transformOuterRef.current.style.height = '100vh';
        transformInnerRef.current.style.transform = 'none';
        transformInnerRef.current.style.width = '100vw';
        transformInnerRef.current.style.height = '100vh';
      }
      return;
    }

    camera.updateMatrixWorld();
    grp.updateWorldMatrix(true, false);

    const isBehindCamera = isObjectBehindCamera(grp, camera);
    const shouldBeVisible = !isBehindCamera && !hiddenRef.current;
    const nextDisplay = shouldBeVisible ? 'block' : 'none';
    if (el.style.display !== nextDisplay) {
      el.style.display = nextDisplay;
    }
    if (!shouldBeVisible) return;

    const zIdx = objectZIndex(grp, camera, zIndexRange);
    if (zIdx !== undefined) {
      el.style.zIndex = `${zIdx}`;
    }

    if (transform) {
      const widthHalf = size.width / 2;
      const heightHalf = size.height / 2;
      const fov = camera.projectionMatrix.elements[5] * heightHalf;
      const isOrtho = (camera as THREE.OrthographicCamera).isOrthographicCamera;

      const cameraMatrix = getCameraCSSMatrix(camera.matrixWorldInverse);
      const cameraTransform = isOrtho
        ? `scale(${fov})`
        : `translateZ(${fov}px)`;

      el.style.position = 'absolute';
      el.style.width = `${size.width}px`;
      el.style.height = `${size.height}px`;
      el.style.perspective = isOrtho ? '' : `${fov}px`;

      if (transformOuterRef.current && transformInnerRef.current) {
        transformOuterRef.current.style.width = `${size.width}px`;
        transformOuterRef.current.style.height = `${size.height}px`;
        transformOuterRef.current.style.transform = `${cameraTransform}${cameraMatrix}translate(${widthHalf}px,${heightHalf}px)`;
        transformInnerRef.current.style.width = '';
        transformInnerRef.current.style.height = '';
        transformInnerRef.current.style.transform = getObjectCSSMatrix(
          grp.matrixWorld,
          1 / ((distanceFactor || 10) / 400)
        );
      }
    } else {
      const vec = defaultCalculatePosition(grp, camera, size);
      const s =
        distanceFactor === undefined
          ? 1
          : objectScale(grp, camera) * distanceFactor;
      el.style.transform = `translate3d(${vec[0]}px,${vec[1]}px,0) scale(${s})`;
    }
  });

  return <group ref={groupRef} position={position} rotation={rotation} scale={scale} />;
};
