import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  createGasGiantTextures,
  createIceWorldTextures,
  createMoonTextures,
  createRingTexture,
  createStarSpriteTexture,
  remapRingGeometryUVs,
} from './spaceTextures';
import {
  createAtmosphereMaterial,
  createGalaxyDiskMaterial,
  createNebulaSkyMaterial,
  createStarfieldMaterial,
} from './spaceShaders';
import {
  buildOrbitalStation,
  createFrameScheduler,
  detectSoftwareGl,
  prefersReducedMotion,
} from './spaceRuntime';
import { SpaceFallbackBackdrop } from './SpaceFallbackBackdrop';

export interface SpaceSceneCanvasProps {
  variant?: 'ambient' | 'hero';
  paused?: boolean;
}

// Module-scope scratch math to avoid GC allocations per frame
const _sunDir = new THREE.Vector3(0.75, 0.42, 0.55).normalize();

export default function SpaceSceneCanvas({
  variant = 'ambient',
  paused = false,
}: SpaceSceneCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pausedRef = useRef(paused);
  const resumeTriggerRef = useRef<(() => void) | null>(null);
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    pausedRef.current = paused;
    resumeTriggerRef.current?.();
  }, [paused]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const isHero = variant === 'hero';
    const reduceMotion = prefersReducedMotion();

    // Detect context creation issues cleanly
    let renderer: THREE.WebGLRenderer;
    try {
      const testCanvas = document.createElement('canvas');
      const testGl =
        testCanvas.getContext('webgl2', { antialias: true, alpha: false }) ||
        testCanvas.getContext('webgl', { antialias: true, alpha: false });
      if (!testGl) {
        setContextLost(true);
        return;
      }
      const software = detectSoftwareGl(testGl);
      renderer = new THREE.WebGLRenderer({
        antialias: !software,
        alpha: false,
        powerPreference: 'high-performance',
        stencil: false,
      });
    } catch {
      setContextLost(true);
      return;
    }

    const gl = renderer.getContext();
    const isSoftwareGl = detectSoftwareGl(gl);
    const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    renderer.setPixelRatio(dpr);
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = isHero ? 1.12 : 0.96;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = false; // Space backdrop uses analytical Fresnel/lighting for ultra-fast cost

    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored, false);

    // Scene & Camera
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x040714);
    scene.fog = new THREE.FogExp2(0x040714, isHero ? 0.008 : 0.011);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const camera = new THREE.PerspectiveCamera(42, width / Math.max(1, height), 0.1, 240);
    const baseCamZ = isHero ? 15.5 : 17.5;
    camera.position.set(0, 0.3, baseCamZ);

    // Environment map for metallic space station & planetary specular clarity
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.55;

    // Lighting rig: Cool solar key, subtle indigo hemisphere fill, violet back rim
    const sunLight = new THREE.DirectionalLight(0xdbeeff, isHero ? 2.8 : 2.1);
    sunLight.position.copy(_sunDir).multiplyScalar(32);
    scene.add(sunLight);

    const hemiLight = new THREE.HemisphereLight(0x5282ff, 0x0c0e28, 0.42);
    scene.add(hemiLight);

    const rimLight = new THREE.DirectionalLight(0x8257ff, isHero ? 1.25 : 0.9);
    rimLight.position.set(-22, -8, -18);
    scene.add(rimLight);

    // Track disposable resources
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    // 1. Deep-space nebula sky dome
    const skyGeo = new THREE.SphereGeometry(120, 32, 24);
    const skyMat = createNebulaSkyMaterial(isHero ? 1.1 : 0.72);
    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    scene.add(skyMesh);
    geometries.push(skyGeo);
    materials.push(skyMat);

    // 2. Distant tilted spiral galaxy disk
    const galaxyGeo = new THREE.PlaneGeometry(34, 34);
    const galaxyMat = createGalaxyDiskMaterial();
    galaxyMat.uniforms.uOpacity.value = isHero ? 0.68 : 0.4;
    const galaxyMesh = new THREE.Mesh(galaxyGeo, galaxyMat);
    galaxyMesh.position.set(isHero ? -16 : -18, isHero ? 9.5 : 8.5, -52);
    galaxyMesh.rotation.set(1.12, 0.25, -0.42);
    scene.add(galaxyMesh);
    geometries.push(galaxyGeo);
    materials.push(galaxyMat);

    // 3. Multi-layered twinkling starfield + drifting cosmic dust
    const starSprite = createStarSpriteTexture();
    textures.push(starSprite);

    const createStarLayer = (
      count: number,
      radiusMin: number,
      radiusMax: number,
      sizeMin: number,
      sizeMax: number
    ) => {
      const positions = new Float32Array(count * 3);
      const sizes = new Float32Array(count);
      const phases = new Float32Array(count);
      const colors = new Float32Array(count * 3);

      const palette = [
        new THREE.Color(0xf4f8ff), // crisp starlight white
        new THREE.Color(0x9bd7ff), // pale cyan
        new THREE.Color(0xc4b5fd), // soft lavender
        new THREE.Color(0x7c9cff), // electric blue-violet
      ];

      let seed = Math.round(radiusMin * 131 + count * 17);
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };

      for (let i = 0; i < count; i++) {
        const theta = rand() * Math.PI * 2;
        const u = rand() * 2 - 1;
        const phi = Math.acos(u);
        const r = radiusMin + rand() * (radiusMax - radiusMin);

        positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        positions[i * 3 + 1] = r * Math.cos(phi) * 0.72;
        positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta) - 10;

        sizes[i] = sizeMin + rand() * (sizeMax - sizeMin);
        phases[i] = rand();

        const c = palette[Math.floor(rand() * palette.length)];
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
      geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

      const mat = createStarfieldMaterial(starSprite, dpr);
      const points = new THREE.Points(geo, mat);
      geometries.push(geo);
      materials.push(mat);
      return { points, mat };
    };

    const farStars = createStarLayer(isSoftwareGl ? 650 : 1250, 32, 86, 0.9, 2.6);
    scene.add(farStars.points);

    const dustLayer = createStarLayer(isSoftwareGl ? 160 : 320, 12, 34, 1.4, 3.8);
    scene.add(dustLayer.points);

    // 4. Primary ringed gas giant (right framing so left copy remains crisp)
    const gasTextures = createGasGiantTextures(maxAnisotropy);
    const ringTex = createRingTexture();
    textures.push(ringTex);

    const primaryGroup = new THREE.Group();
    const primaryScale = isHero ? 3.55 : 2.95;
    primaryGroup.position.set(isHero ? 7.4 : 10.6, isHero ? 1.0 : 2.6, isHero ? -5.8 : -11.5);
    primaryGroup.rotation.z = 0.24;
    primaryGroup.rotation.x = 0.14;

    const primaryGeo = new THREE.SphereGeometry(primaryScale, isSoftwareGl ? 32 : 48, isSoftwareGl ? 24 : 36);
    const primaryMat = new THREE.MeshStandardMaterial({
      map: gasTextures.map,
      bumpMap: gasTextures.bumpMap,
      bumpScale: 0.04,
      roughnessMap: gasTextures.roughnessMap,
      roughness: 0.85,
      metalness: 0.06,
    });
    const primaryMesh = new THREE.Mesh(primaryGeo, primaryMat);
    primaryGroup.add(primaryMesh);
    geometries.push(primaryGeo);
    materials.push(primaryMat);

    // Atmospheric Fresnel glow shell
    const primaryAtmoGeo = new THREE.SphereGeometry(primaryScale * 1.13, 32, 24);
    const primaryAtmoMat = createAtmosphereMaterial('#42B9FF', _sunDir, isHero ? 0.98 : 0.72, 3.1);
    const primaryAtmo = new THREE.Mesh(primaryAtmoGeo, primaryAtmoMat);
    primaryGroup.add(primaryAtmo);
    geometries.push(primaryAtmoGeo);
    materials.push(primaryAtmoMat);

    // Inclined planetary ring system with radial Cassini divisions
    const ringInner = primaryScale * 1.38;
    const ringOuter = primaryScale * 2.42;
    const ringGeo = new THREE.RingGeometry(ringInner, ringOuter, isSoftwareGl ? 48 : 84, 1);
    remapRingGeometryUVs(ringGeo, ringInner, ringOuter);
    const ringMat = new THREE.MeshStandardMaterial({
      map: ringTex,
      transparent: true,
      opacity: isHero ? 0.78 : 0.56,
      side: THREE.DoubleSide,
      roughness: 0.65,
      metalness: 0.1,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = Math.PI / 2 - 0.18;
    primaryGroup.add(ringMesh);
    geometries.push(ringGeo);
    materials.push(ringMat);

    scene.add(primaryGroup);

    // 5. Secondary distant ice-cyan exoplanet on opposite parallax plane
    const iceTextures = createIceWorldTextures(maxAnisotropy);
    const iceRadius = isHero ? 1.55 : 1.3;
    const iceGeo = new THREE.SphereGeometry(iceRadius, isSoftwareGl ? 24 : 36, isSoftwareGl ? 20 : 28);
    const iceMat = new THREE.MeshStandardMaterial({
      map: iceTextures.map,
      bumpMap: iceTextures.bumpMap,
      bumpScale: 0.035,
      roughnessMap: iceTextures.roughnessMap,
      roughness: 0.68,
      metalness: 0.12,
    });
    const icePlanet = new THREE.Mesh(iceGeo, iceMat);
    icePlanet.position.set(isHero ? -9.8 : -12.4, isHero ? -3.6 : -4.4, isHero ? -10.5 : -16.0);
    scene.add(icePlanet);
    geometries.push(iceGeo);
    materials.push(iceMat);

    const iceAtmoGeo = new THREE.SphereGeometry(iceRadius * 1.15, 24, 18);
    const iceAtmoMat = createAtmosphereMaterial('#8257FF', _sunDir, isHero ? 0.85 : 0.58, 3.0);
    const iceAtmo = new THREE.Mesh(iceAtmoGeo, iceAtmoMat);
    iceAtmo.position.copy(icePlanet.position);
    scene.add(iceAtmo);
    geometries.push(iceAtmoGeo);
    materials.push(iceAtmoMat);

    // 6. Cratered lavender moon orbiting the primary planet
    const moonTextures = createMoonTextures(maxAnisotropy);
    const moonPivot = new THREE.Group();
    moonPivot.position.copy(primaryGroup.position);
    const moonGeo = new THREE.SphereGeometry(isHero ? 0.52 : 0.44, 20, 16);
    const moonMat = new THREE.MeshStandardMaterial({
      map: moonTextures.map,
      bumpMap: moonTextures.bumpMap,
      bumpScale: 0.025,
      roughnessMap: moonTextures.roughnessMap,
      roughness: 0.92,
      metalness: 0.05,
    });
    const moonMesh = new THREE.Mesh(moonGeo, moonMat);
    const moonOrbitR = primaryScale * 2.05;
    moonMesh.position.set(-moonOrbitR, 0.72, 1.4);
    moonPivot.add(moonMesh);
    scene.add(moonPivot);
    geometries.push(moonGeo);
    materials.push(moonMat);

    // 7. Composite orbital space station silhouette (prominent in hero, subtle distant in ambient studio)
    const station = buildOrbitalStation(isHero ? 0.95 : 0.72);
    if (station) {
      if (isHero) {
        station.group.position.set(2.35, -2.15, 2.2);
        station.group.rotation.set(0.28, -0.5, 0.16);
      } else {
        station.group.position.set(-10.8, 5.2, -16.5);
        station.group.rotation.set(0.32, 0.48, -0.14);
      }
      scene.add(station.group);
    }

    // Subtle pointer parallax targets
    const pointer = { targetX: 0, targetY: 0, x: 0, y: 0 };
    const handlePointerMove = (e: PointerEvent) => {
      if (reduceMotion) return;
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      pointer.targetX = nx;
      pointer.targetY = ny;
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    const handleResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    // Animation loop with visibility pausing & reduced-motion support
    const scheduler = createFrameScheduler(gl, isSoftwareGl);
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;

    const renderFrame = (dt: number) => {
      elapsed += dt;

      skyMat.uniforms.uTime.value = elapsed;
      galaxyMat.uniforms.uTime.value = elapsed;
      farStars.mat.uniforms.uTime.value = elapsed;
      dustLayer.mat.uniforms.uTime.value = elapsed;

      primaryMesh.rotation.y += dt * 0.045;
      ringMesh.rotation.z += dt * 0.012;
      icePlanet.rotation.y -= dt * 0.055;
      moonPivot.rotation.y += dt * 0.085;
      moonMesh.rotation.y += dt * 0.12;
      farStars.points.rotation.y += dt * 0.0045;
      dustLayer.points.rotation.y -= dt * 0.009;
      dustLayer.points.rotation.x = Math.sin(elapsed * 0.08) * 0.03;

      if (station) {
        station.group.rotation.y += dt * 0.12;
        station.group.position.y = -2.15 + Math.sin(elapsed * 0.45) * 0.14;
      }

      pointer.x = THREE.MathUtils.damp(pointer.x, pointer.targetX, 2.2, Math.max(0.016, dt));
      pointer.y = THREE.MathUtils.damp(pointer.y, pointer.targetY, 2.2, Math.max(0.016, dt));

      const parallaxAmp = isHero ? 1.15 : 0.72;
      camera.position.x = pointer.x * parallaxAmp + Math.sin(elapsed * 0.11) * 0.25;
      camera.position.y = -pointer.y * parallaxAmp * 0.55 + 0.3 + Math.cos(elapsed * 0.09) * 0.15;
      camera.position.z = baseCamZ + Math.sin(elapsed * 0.07) * 0.3;
      camera.lookAt(isHero ? 1.1 : 0.6, 0, -4);

      renderer.render(scene, camera);
    };

    // Always render one crisp initial frame immediately
    renderFrame(0.016);

    const tick = () => {
      if (disposed || document.hidden || pausedRef.current || reduceMotion) {
        return;
      }
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      renderFrame(dt);
      scheduler.schedule(tick);
    };

    const startOrStop = () => {
      if (disposed) return;
      if (document.hidden || reduceMotion || pausedRef.current) {
        scheduler.stop();
      } else {
        lastTime = performance.now();
        scheduler.schedule(tick);
      }
    };
    resumeTriggerRef.current = startOrStop;

    const handleVisibility = () => startOrStop();
    document.addEventListener('visibilitychange', handleVisibility);

    if (!reduceMotion && !pausedRef.current && !document.hidden) {
      scheduler.schedule(tick);
    }

    return () => {
      disposed = true;
      resumeTriggerRef.current = null;
      scheduler.cancel();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      gasTextures.dispose();
      iceTextures.dispose();
      moonTextures.dispose();
      station?.dispose();
      envTarget.dispose();
      pmrem.dispose();

      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();

      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [variant]);

  if (contextLost) {
    return <SpaceFallbackBackdrop variant={variant} />;
  }

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden bg-[#040714]"
    />
  );
}
