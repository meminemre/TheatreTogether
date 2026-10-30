import React, { useEffect, useRef, useState } from 'react';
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
  maxDistance?: number;
  portal?: React.RefObject<HTMLElement | null>;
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
  maxDistance,
  portal,
  distanceFactor,
  zIndexRange = [1, 0],
  style,
  className,
  pointerEvents = 'none'
}) => {
  const { gl, camera, scene, size } = useThree();

  // Create imperative wrapper nodes once so React reconciliation NEVER resets CSS3D matrix transforms
  const [domNodes] = useState(() => {
    const el = document.createElement('div');
    const outer = document.createElement('div');
    const inner = document.createElement('div');
    const content = document.createElement('div');

    el.style.cssText =
      'position:absolute;top:0;left:0;z-index:1;overflow:hidden;pointer-events:none;will-change:transform,perspective;backface-visibility:hidden;';
    outer.style.cssText =
      'position:absolute;top:0;left:0;transform-style:preserve-3d;pointer-events:none;will-change:transform;backface-visibility:hidden;';
    inner.style.cssText =
      'position:absolute;top:0;left:0;transform-style:preserve-3d;pointer-events:none;will-change:transform;backface-visibility:hidden;';
    content.style.cssText =
      'width:100%;height:100%;margin:0;padding:0;position:relative;';

    outer.appendChild(inner);
    inner.appendChild(content);
    el.appendChild(outer);

    return { el, outer, inner, content };
  });

  const rootRef = useRef<ReactDOM.Root | null>(null);
  const groupRef = useRef<THREE.Group>(null);
  const fullScreenModeRef = useRef(fullScreenMode);
  fullScreenModeRef.current = fullScreenMode;
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;

  // Cached DOM style refs to avoid mutating 3D iframe styles at 60 FPS when camera is stationary
  const lastOuterTransformRef = useRef<string>('');
  const lastInnerTransformRef = useRef<string>('');
  const lastElTransformRef = useRef<string>('');
  const lastPerspectiveRef = useRef<string>('');
  const lastZIndexRef = useRef<string>('');
  const lastWidthRef = useRef<string>('');
  const lastHeightRef = useRef<string>('');
  const lastFullScreenAppliedRef = useRef<boolean>(false);

  // Create React root once in passive useEffect and defer unmount to macrotask
  useEffect(() => {
    const currentRoot = ReactDOM.createRoot(domNodes.content);
    rootRef.current = currentRoot;

    return () => {
      rootRef.current = null;
      if (domNodes.el.parentNode) {
        domNodes.el.parentNode.removeChild(domNodes.el);
      }
      setTimeout(() => {
        try {
          currentRoot.unmount();
        } catch {}
      }, 0);
    };
  }, [domNodes]);

  // Attach container element to target DOM parent (NEVER inside <canvas>, which hides children in HTML5)
  useEffect(() => {
    const target =
      portal?.current ||
      document.getElementById('cinema-css3d-portal') ||
      (gl.domElement.parentElement as HTMLElement | null);

    if (!target) return;
    scene.updateMatrixWorld();
    target.appendChild(domNodes.el);

    return () => {
      if (domNodes.el.parentNode === target) {
        target.removeChild(domNodes.el);
      }
    };
  }, [portal, gl.domElement, scene, domNodes.el]);

  // Force immediate bounds & projection matrix recalculation on Fullscreen toggle or window resize
  useEffect(() => {
    const recalculateViewportBounds = () => {
      lastWidthRef.current = '';
      lastHeightRef.current = '';
      lastPerspectiveRef.current = '';
      lastOuterTransformRef.current = '';
      lastInnerTransformRef.current = '';

      const container =
        portal?.current ||
        (gl.domElement.parentElement as HTMLElement | null);
      const w = container?.clientWidth || window.innerWidth;
      const h = container?.clientHeight || window.innerHeight;

      if (w > 0 && h > 0) {
        gl.setSize(w, h, false);
        if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
          const perspCam = camera as THREE.PerspectiveCamera;
          perspCam.aspect = w / h;
          perspCam.updateProjectionMatrix();
        }
        camera.updateMatrixWorld(true);
      }
    };

    const handleFsOrResize = () => {
      recalculateViewportBounds();
      requestAnimationFrame(recalculateViewportBounds);
      setTimeout(recalculateViewportBounds, 60);
      setTimeout(recalculateViewportBounds, 180);
    };

    window.addEventListener('resize', handleFsOrResize);
    document.addEventListener('fullscreenchange', handleFsOrResize);
    document.addEventListener('webkitfullscreenchange', handleFsOrResize);
    return () => {
      window.removeEventListener('resize', handleFsOrResize);
      document.removeEventListener('fullscreenchange', handleFsOrResize);
      document.removeEventListener('webkitfullscreenchange', handleFsOrResize);
    };
  }, [gl, camera, portal]);

  // Update pointerEvents on inner wrapper when prop changes
  useEffect(() => {
    domNodes.inner.style.pointerEvents = pointerEvents;
  }, [domNodes.inner, pointerEvents]);

  // Render React children into content node without touching outer/inner transform wrappers
  useEffect(() => {
    const r = rootRef.current;
    if (!r) return;

    const mergedStyle: React.CSSProperties = fullScreenMode
      ? {
          ...style,
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100vw',
          height: '100vh',
          margin: 0,
          padding: 0
        }
      : {
          ...style,
          transform: !transform && center ? 'translate3d(-50%,-50%,0)' : style?.transform
        };

    r.render(
      <div className={className} style={mergedStyle}>
        {children}
      </div>
    );
  }, [children, className, style, fullScreenMode, transform, center]);

  useFrame(() => {
    const grp = groupRef.current;
    if (!grp) return;

    const { el, outer, inner, content } = domNodes;

    if (hiddenRef.current) {
      if (el.style.visibility !== 'hidden') {
        el.style.visibility = 'hidden';
        el.style.opacity = '0';
      }
      return;
    }

    // In Full-Screen Watch-Only Focus Mode, bypass 3D CSS matrix projection completely
    if (transform && fullScreenModeRef.current) {
      if (!lastFullScreenAppliedRef.current) {
        lastFullScreenAppliedRef.current = true;
        lastOuterTransformRef.current = '';
        lastInnerTransformRef.current = '';
        el.style.display = 'block';
        el.style.visibility = 'visible';
        el.style.opacity = '1';
        el.style.position = 'fixed';
        el.style.top = '0px';
        el.style.left = '0px';
        el.style.width = '100vw';
        el.style.height = '100vh';
        el.style.perspective = 'none';
        el.style.zIndex = '1';
        outer.style.position = 'fixed';
        outer.style.top = '0px';
        outer.style.left = '0px';
        outer.style.transformStyle = 'flat';
        outer.style.transform = 'none';
        outer.style.width = '100vw';
        outer.style.height = '100vh';
        inner.style.position = 'fixed';
        inner.style.top = '0px';
        inner.style.left = '0px';
        inner.style.transform = 'none';
        inner.style.width = '100vw';
        inner.style.height = '100vh';
        content.style.width = '100vw';
        content.style.height = '100vh';
      }
      return;
    }

    if (lastFullScreenAppliedRef.current) {
      lastFullScreenAppliedRef.current = false;
      el.style.position = 'absolute';
      outer.style.position = 'absolute';
      outer.style.transformStyle = 'preserve-3d';
      inner.style.position = 'absolute';
      inner.style.width = '';
      inner.style.height = '';
      content.style.width = '100%';
      content.style.height = '100%';
      lastWidthRef.current = '';
      lastHeightRef.current = '';
      lastPerspectiveRef.current = '';
      lastOuterTransformRef.current = '';
      lastInnerTransformRef.current = '';
    }

    camera.updateMatrixWorld();
    grp.updateWorldMatrix(true, false);

    // Optional distance culling for secondary 3D UI panels (e.g. Projection Booth Console)
    if (maxDistance !== undefined) {
      const objPos = v1.setFromMatrixPosition(grp.matrixWorld);
      const camPos = v2.setFromMatrixPosition(camera.matrixWorld);
      if (objPos.distanceTo(camPos) > maxDistance) {
        if (el.style.display !== 'none') {
          el.style.display = 'none';
        }
        return;
      }
    }

    const isBehindCamera = isObjectBehindCamera(grp, camera);
    const shouldBeVisible = !isBehindCamera && !hiddenRef.current;
    if (el.style.display !== 'block') {
      el.style.display = 'block';
    }
    const nextVisibility = shouldBeVisible ? 'visible' : 'hidden';
    if (el.style.visibility !== nextVisibility) {
      el.style.visibility = nextVisibility;
      el.style.opacity = shouldBeVisible ? '1' : '0';
    }
    if (!shouldBeVisible) return;

    const zIdx = objectZIndex(grp, camera, zIndexRange);
    if (zIdx !== undefined) {
      const clampedZ = Math.max(0, Math.min(1, zIdx));
      const nextZ = `${clampedZ}`;
      if (lastZIndexRef.current !== nextZ) {
        lastZIndexRef.current = nextZ;
        el.style.zIndex = nextZ;
      }
    }

    const containerEl =
      portal?.current ||
      (gl.domElement.parentElement as HTMLElement | null);
    const liveWidth = containerEl?.clientWidth || size.width || window.innerWidth;
    const liveHeight = containerEl?.clientHeight || size.height || window.innerHeight;

    if (transform) {
      const widthHalf = liveWidth / 2;
      const heightHalf = liveHeight / 2;
      const fov = camera.projectionMatrix.elements[5] * heightHalf;
      const isOrtho = (camera as THREE.OrthographicCamera).isOrthographicCamera;

      const cameraMatrix = getCameraCSSMatrix(camera.matrixWorldInverse);
      const cameraTransform = isOrtho ? `scale(${fov})` : `translateZ(${fov}px)`;

      const nextWidth = `${liveWidth}px`;
      const nextHeight = `${liveHeight}px`;
      const nextPerspective = isOrtho ? '' : `${fov}px`;

      if (lastWidthRef.current !== nextWidth || lastHeightRef.current !== nextHeight) {
        lastWidthRef.current = nextWidth;
        lastHeightRef.current = nextHeight;
        el.style.position = 'absolute';
        el.style.width = nextWidth;
        el.style.height = nextHeight;
        outer.style.width = nextWidth;
        outer.style.height = nextHeight;
      }

      if (lastPerspectiveRef.current !== nextPerspective) {
        lastPerspectiveRef.current = nextPerspective;
        el.style.perspective = nextPerspective;
      }

      const nextOuterTransform = `${cameraTransform}${cameraMatrix}translate(${widthHalf}px,${heightHalf}px)`;
      if (lastOuterTransformRef.current !== nextOuterTransform) {
        lastOuterTransformRef.current = nextOuterTransform;
        outer.style.transform = nextOuterTransform;
      }

      const nextInnerTransform = getObjectCSSMatrix(
        grp.matrixWorld,
        1 / ((distanceFactor || 10) / 400)
      );
      if (lastInnerTransformRef.current !== nextInnerTransform) {
        lastInnerTransformRef.current = nextInnerTransform;
        inner.style.transform = nextInnerTransform;
      }
    } else {
      const vec = defaultCalculatePosition(grp, camera, { width: liveWidth, height: liveHeight });
      const s =
        distanceFactor === undefined ? 1 : objectScale(grp, camera) * distanceFactor;
      const nextElTransform = `translate3d(${Math.round(vec[0] * 10) / 10}px,${Math.round(vec[1] * 10) / 10}px,0) scale(${Math.round(s * 1000) / 1000})`;
      if (lastElTransformRef.current !== nextElTransform) {
        lastElTransformRef.current = nextElTransform;
        el.style.transform = nextElTransform;
      }
    }
  });

  return <group ref={groupRef} position={position} rotation={rotation} scale={scale} />;
};
