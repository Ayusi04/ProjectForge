import * as THREE from 'three';

/**
 * Detects software WebGL renderers (SwiftShader, llvmpipe, softpipe, etc.)
 * strictly to adjust rendering cost (DPR, AA, shadows, loop pacing) while
 * keeping the same visual scene geometry and lighting.
 */
export function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const rendererStr = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return false;
  }
}

/**
 * Schedules the next frame after the current GPU draw completes on software GL
 * so headless/SwiftShader browsers stay responsive while GPU browsers get rAF.
 */
export function createFrameScheduler(
  gl: WebGLRenderingContext | WebGL2RenderingContext,
  isSoftwareGl: boolean
): {
  schedule: (cb: () => void) => void;
  stop: () => void;
  cancel: () => void;
} {
  let rafId: number | null = null;
  let timerId: number | null = null;
  let cancelled = false;

  const isWebGL2 =
    typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;

  const clearHandles = () => {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
  };

  const schedule = (cb: () => void) => {
    if (cancelled) return;
    clearHandles();

    if (!isSoftwareGl) {
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        if (!cancelled) cb();
      });
      return;
    }

    if (isWebGL2 && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const pollFence = () => {
        if (cancelled) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync
          ? gl.clientWaitSync(sync, 0, 0)
          : gl.ALREADY_SIGNALED;
        if (status === gl.TIMEOUT_EXPIRED) {
          timerId = window.setTimeout(pollFence, 16);
        } else {
          if (sync) gl.deleteSync(sync);
          timerId = window.setTimeout(() => {
            timerId = null;
            if (!cancelled) cb();
          }, 80);
        }
      };
      timerId = window.setTimeout(pollFence, 16);
      return;
    }

    timerId = window.setTimeout(() => {
      timerId = null;
      if (!cancelled) cb();
    }, 80);
  };

  return {
    schedule,
    stop: clearHandles,
    cancel: () => {
      cancelled = true;
      clearHandles();
    },
  };
}

/**
 * Checks whether the user prefers reduced motion.
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Builds a composite orbital space station (torus habitat ring, docking hub,
 * 4 radial truss spokes, solar wing arrays, and cyan beacon lights) using PBR
 * materials that catch the scene's RoomEnvironment reflections.
 */
export function buildOrbitalStation(scale = 1): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0xc2cde6,
    metalness: 0.78,
    roughness: 0.28,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x3b486b,
    metalness: 0.85,
    roughness: 0.34,
  });
  const solarMat = new THREE.MeshStandardMaterial({
    color: 0x163268,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.28,
    metalness: 0.65,
    roughness: 0.2,
  });
  const beaconMat = new THREE.MeshBasicMaterial({
    color: 0x42b9ff,
  });
  const coreGlowMat = new THREE.MeshBasicMaterial({
    color: 0x8257ff,
  });

  materials.push(hullMat, trimMat, solarMat, beaconMat, coreGlowMat);

  // Outer rotating habitat torus
  const torusGeo = new THREE.TorusGeometry(0.95, 0.085, 14, 48);
  const torus = new THREE.Mesh(torusGeo, hullMat);
  torus.rotation.x = Math.PI / 2;
  group.add(torus);
  geometries.push(torusGeo);

  // Secondary inner accent collar
  const innerCollarGeo = new THREE.TorusGeometry(0.56, 0.03, 10, 36);
  const innerCollar = new THREE.Mesh(innerCollarGeo, trimMat);
  innerCollar.rotation.x = Math.PI / 2;
  group.add(innerCollar);
  geometries.push(innerCollarGeo);

  // Central vertical docking spire & core
  const hubGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.78, 16);
  const hub = new THREE.Mesh(hubGeo, hullMat);
  group.add(hub);
  geometries.push(hubGeo);

  const spireGeo = new THREE.CylinderGeometry(0.035, 0.08, 0.72, 10);
  const topSpire = new THREE.Mesh(spireGeo, trimMat);
  topSpire.position.y = 0.66;
  group.add(topSpire);
  const bottomSpire = new THREE.Mesh(spireGeo, trimMat);
  bottomSpire.position.y = -0.58;
  bottomSpire.rotation.x = Math.PI;
  group.add(bottomSpire);
  geometries.push(spireGeo);

  // Subtle violet power ring around core
  const coreRingGeo = new THREE.TorusGeometry(0.22, 0.018, 8, 24);
  const coreRing = new THREE.Mesh(coreRingGeo, coreGlowMat);
  coreRing.rotation.x = Math.PI / 2;
  group.add(coreRing);
  geometries.push(coreRingGeo);

  // Four radial spokes connecting core to habitat ring + beacons
  const spokeGeo = new THREE.BoxGeometry(1.88, 0.045, 0.055);
  const spokeA = new THREE.Mesh(spokeGeo, trimMat);
  group.add(spokeA);
  const spokeB = new THREE.Mesh(spokeGeo, trimMat);
  spokeB.rotation.y = Math.PI / 2;
  group.add(spokeB);
  geometries.push(spokeGeo);

  const beaconGeo = new THREE.SphereGeometry(0.032, 8, 8);
  geometries.push(beaconGeo);
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.position.set(Math.cos(angle) * 0.95, 0.095, Math.sin(angle) * 0.95);
    group.add(beacon);
  }

  // Twin solar wing arrays on top docking booms
  const wingGeo = new THREE.BoxGeometry(0.95, 0.016, 0.24);
  const wingBoomGeo = new THREE.BoxGeometry(2.3, 0.025, 0.025);
  const wingBoom = new THREE.Mesh(wingBoomGeo, trimMat);
  wingBoom.position.y = 0.24;
  group.add(wingBoom);
  const leftWing = new THREE.Mesh(wingGeo, solarMat);
  leftWing.position.set(-0.88, 0.24, 0);
  leftWing.rotation.x = 0.22;
  group.add(leftWing);
  const rightWing = new THREE.Mesh(wingGeo, solarMat);
  rightWing.position.set(0.88, 0.24, 0);
  rightWing.rotation.x = 0.22;
  group.add(rightWing);
  geometries.push(wingGeo, wingBoomGeo);

  group.scale.setScalar(scale);

  return {
    group,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
