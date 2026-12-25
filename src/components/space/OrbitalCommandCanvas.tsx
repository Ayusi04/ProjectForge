import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Project } from '../../types';
import {
  createGasGiantTextures,
  createRingTexture,
  createStarSpriteTexture,
  remapRingGeometryUVs,
} from './spaceTextures';
import { createAtmosphereMaterial, createStarfieldMaterial } from './spaceShaders';
import {
  buildOrbitalStation,
  createFrameScheduler,
  detectSoftwareGl,
  prefersReducedMotion,
} from './spaceRuntime';

export type CameraPreset = 'overview' | 'horizon' | 'close';

export interface OrbitalCommandCanvasProps {
  projects: Project[];
  selectedProjectId: string | null;
  cameraPreset: CameraPreset;
  resetSignal: number;
  paused: boolean;
  onSelectProject: (projectId: string) => void;
}

interface NodeRecord {
  projectId: string;
  orbitGroup: THREE.Group;
  hitMesh: THREE.Mesh;
  coreMesh: THREE.Mesh;
  haloMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  orbitRadius: number;
  angle: number;
  speed: number;
  verticalAmp: number;
  phase: number;
  baseColor: THREE.Color;
}

const _sunDir = new THREE.Vector3(0.7, 0.55, 0.6).normalize();
const _pointerNdc = new THREE.Vector2();
const _camTarget = new THREE.Vector3(0, 0, 0);

function getStatusColorHex(status: Project['status']): string {
  if (status === 'Deployed' || status === 'Ready') return '#42B9FF';
  if (status === 'Building') return '#8257FF';
  return '#C4B5FD';
}

export default function OrbitalCommandCanvas({
  projects,
  selectedProjectId,
  cameraPreset,
  resetSignal,
  paused,
  onSelectProject,
}: OrbitalCommandCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const selectedIdRef = useRef<string | null>(selectedProjectId);
  const presetRef = useRef<CameraPreset>(cameraPreset);
  const pausedRef = useRef(paused);
  const onSelectRef = useRef(onSelectProject);
  const resumeTriggerRef = useRef<(() => void) | null>(null);
  const resetYawRef = useRef<(() => void) | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    selectedIdRef.current = selectedProjectId;
  }, [selectedProjectId]);

  useEffect(() => {
    presetRef.current = cameraPreset;
  }, [cameraPreset]);

  useEffect(() => {
    onSelectRef.current = onSelectProject;
  }, [onSelectProject]);

  useEffect(() => {
    pausedRef.current = paused;
    resumeTriggerRef.current?.();
  }, [paused]);

  useEffect(() => {
    resetYawRef.current?.();
  }, [resetSignal]);

  // Serialize project identity/status signature so geometry rebuilds only when real projects change
  const projectsKey = projects.map((p) => `${p.id}:${p.status}`).join('|');

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const reduceMotion = prefersReducedMotion();

    let renderer: THREE.WebGLRenderer;
    try {
      const probe = document.createElement('canvas');
      const probeGl = probe.getContext('webgl2') || probe.getContext('webgl');
      if (!probeGl) {
        setWebglFailed(true);
        return;
      }
      const sw = detectSoftwareGl(probeGl);
      renderer = new THREE.WebGLRenderer({
        antialias: !sw,
        alpha: true,
        powerPreference: 'high-performance',
        stencil: false,
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const gl = renderer.getContext();
    const isSoftwareGl = detectSoftwareGl(gl);
    const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 320;
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);

    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.cursor = 'grab';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, width / Math.max(1, height), 0.1, 100);
    camera.position.set(0, 3.8, 9.8);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.72;

    const sunLight = new THREE.DirectionalLight(0xe0f2ff, 2.9);
    sunLight.position.copy(_sunDir).multiplyScalar(18);
    scene.add(sunLight);

    const hemi = new THREE.HemisphereLight(0x60a5fa, 0x0b0f26, 0.55);
    scene.add(hemi);

    const rim = new THREE.DirectionalLight(0x8257ff, 1.45);
    rim.position.set(-14, -4, -12);
    scene.add(rim);

    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    // Subtle local star cluster for depth inside the command viewport
    const starSprite = createStarSpriteTexture();
    textures.push(starSprite);
    const starCount = isSoftwareGl ? 140 : 280;
    const starPos = new Float32Array(starCount * 3);
    const starSize = new Float32Array(starCount);
    const starPhase = new Float32Array(starCount);
    const starCol = new Float32Array(starCount * 3);
    const palette = [
      new THREE.Color(0xffffff),
      new THREE.Color(0x9bd7ff),
      new THREE.Color(0xc4b5fd),
    ];
    let seed = 4219;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < starCount; i++) {
      const r = 14 + rand() * 22;
      const th = rand() * Math.PI * 2;
      const ph = Math.acos(rand() * 2 - 1);
      starPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      starPos[i * 3 + 1] = r * Math.cos(ph) * 0.65;
      starPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
      starSize[i] = 0.8 + rand() * 1.9;
      starPhase[i] = rand();
      const c = palette[Math.floor(rand() * palette.length)];
      starCol[i * 3] = c.r;
      starCol[i * 3 + 1] = c.g;
      starCol[i * 3 + 2] = c.b;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSize, 1));
    starGeo.setAttribute('aPhase', new THREE.BufferAttribute(starPhase, 1));
    starGeo.setAttribute('aColor', new THREE.BufferAttribute(starCol, 3));
    const starMat = createStarfieldMaterial(starSprite, dpr);
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);
    geometries.push(starGeo);
    materials.push(starMat);

    // Master orbital system group (rotated gently by user drag)
    const systemGroup = new THREE.Group();
    scene.add(systemGroup);

    // Central Forge Planet
    const gasTextures = createGasGiantTextures(maxAnisotropy);
    const ringTex = createRingTexture();
    textures.push(ringTex);

    const coreGeo = new THREE.SphereGeometry(1.48, isSoftwareGl ? 30 : 44, isSoftwareGl ? 22 : 34);
    const coreMat = new THREE.MeshStandardMaterial({
      map: gasTextures.map,
      bumpMap: gasTextures.bumpMap,
      bumpScale: 0.032,
      roughnessMap: gasTextures.roughnessMap,
      roughness: 0.8,
      metalness: 0.08,
    });
    const corePlanet = new THREE.Mesh(coreGeo, coreMat);
    corePlanet.rotation.z = 0.2;
    systemGroup.add(corePlanet);
    geometries.push(coreGeo);
    materials.push(coreMat);

    const atmoGeo = new THREE.SphereGeometry(1.7, 28, 22);
    const atmoMat = createAtmosphereMaterial('#42B9FF', _sunDir, 1.0, 2.9);
    const atmoMesh = new THREE.Mesh(atmoGeo, atmoMat);
    systemGroup.add(atmoMesh);
    geometries.push(atmoGeo);
    materials.push(atmoMat);

    // Translucent planetary ring
    const pRingInner = 2.02;
    const pRingOuter = 2.95;
    const pRingGeo = new THREE.RingGeometry(pRingInner, pRingOuter, 64, 1);
    remapRingGeometryUVs(pRingGeo, pRingInner, pRingOuter);
    const pRingMat = new THREE.MeshStandardMaterial({
      map: ringTex,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      roughness: 0.55,
      depthWrite: false,
    });
    const pRing = new THREE.Mesh(pRingGeo, pRingMat);
    pRing.rotation.x = Math.PI / 2 - 0.16;
    systemGroup.add(pRing);
    geometries.push(pRingGeo);
    materials.push(pRingMat);

    // Orbiting command station satellite
    const station = buildOrbitalStation(0.46);
    const stationPivot = new THREE.Group();
    station.group.position.set(2.55, 0.9, 0.5);
    station.group.rotation.set(0.2, 0.3, -0.18);
    stationPivot.add(station.group);
    systemGroup.add(stationPivot);

    // Real user projects mapped onto clean orbital lanes
    const displayProjects = projects.slice(0, 10);
    const nodes: NodeRecord[] = [];
    const hitTargets: THREE.Mesh[] = [];

    const laneCount = Math.min(3, Math.max(1, Math.ceil(displayProjects.length / 3)));
    const laneRadii = [3.15, 4.05, 4.95];

    // Faint orbital track rings
    for (let l = 0; l < laneCount; l++) {
      const r = laneRadii[l];
      const trackGeo = new THREE.TorusGeometry(r, 0.012, 8, 84);
      const trackMat = new THREE.MeshBasicMaterial({
        color: l === 0 ? 0x42b9ff : 0x8257ff,
        transparent: true,
        opacity: 0.24 - l * 0.04,
      });
      const track = new THREE.Mesh(trackGeo, trackMat);
      track.rotation.x = Math.PI / 2 + (l - 1) * 0.08;
      systemGroup.add(track);
      geometries.push(trackGeo);
      materials.push(trackMat);
    }

    const nodeCoreGeo = new THREE.OctahedronGeometry(0.18, 1);
    const nodeHaloGeo = new THREE.SphereGeometry(0.32, 14, 12);
    const nodeRingGeo = new THREE.TorusGeometry(0.34, 0.016, 8, 28);
    const hitGeo = new THREE.SphereGeometry(0.55, 10, 8);
    geometries.push(nodeCoreGeo, nodeHaloGeo, nodeRingGeo, hitGeo);

    displayProjects.forEach((proj, idx) => {
      const laneIdx = idx % laneCount;
      const orbitRadius = laneRadii[laneIdx];
      const angle = (idx / Math.max(1, displayProjects.length)) * Math.PI * 2 + laneIdx * 0.55;
      const colorHex = getStatusColorHex(proj.status);
      const baseColor = new THREE.Color(colorHex);

      const orbitGroup = new THREE.Group();
      const coreNodeMat = new THREE.MeshStandardMaterial({
        color: baseColor,
        emissive: baseColor,
        emissiveIntensity: 0.85,
        metalness: 0.5,
        roughness: 0.22,
      });
      const haloMat = new THREE.MeshBasicMaterial({
        color: baseColor,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      });
      const ringNodeMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.52,
      });
      const hitMat = new THREE.MeshBasicMaterial({
        visible: false,
      });

      const coreMesh = new THREE.Mesh(nodeCoreGeo, coreNodeMat);
      const haloMesh = new THREE.Mesh(nodeHaloGeo, haloMat);
      const nodeRing = new THREE.Mesh(nodeRingGeo, ringNodeMat);
      nodeRing.rotation.x = Math.PI / 2;
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.userData.projectId = proj.id;

      orbitGroup.add(coreMesh, haloMesh, nodeRing, hitMesh);
      systemGroup.add(orbitGroup);

      materials.push(coreNodeMat, haloMat, ringNodeMat, hitMat);
      hitTargets.push(hitMesh);

      nodes.push({
        projectId: proj.id,
        orbitGroup,
        hitMesh,
        coreMesh,
        haloMesh,
        ringMesh: nodeRing,
        orbitRadius,
        angle,
        speed: 0.12 - laneIdx * 0.025,
        verticalAmp: 0.14 + laneIdx * 0.06,
        phase: idx * 1.37,
        baseColor,
      });
    });

    // Interaction: drag to orbit + click to select project node
    const raycaster = new THREE.Raycaster();
    let isDragging = false;
    let dragMoved = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let targetYaw = 0;
    let currentYaw = 0;
    let targetPitch = 0.05;
    let currentPitch = 0.05;
    let hoveredProjectId: string | null = null;

    resetYawRef.current = () => {
      targetYaw = 0;
      targetPitch = 0.05;
    };

    const getPointerCoords = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointerNdc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      _pointerNdc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    };

    const handlePointerDown = (e: PointerEvent) => {
      isDragging = true;
      dragMoved = false;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      renderer.domElement.style.cursor = 'grabbing';
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (isDragging) {
        const dx = e.clientX - dragStartX;
        const dy = e.clientY - dragStartY;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
          dragMoved = true;
        }
        targetYaw += dx * 0.0055;
        targetPitch = Math.max(-0.42, Math.min(0.42, targetPitch + dy * 0.0035));
        dragStartX = e.clientX;
        dragStartY = e.clientY;
        return;
      }

      getPointerCoords(e);
      raycaster.setFromCamera(_pointerNdc, camera);
      const hits = raycaster.intersectObjects(hitTargets, false);
      const nextHover = hits.length > 0 ? (hits[0].object.userData.projectId as string) : null;
      hoveredProjectId = nextHover;
      renderer.domElement.style.cursor = nextHover ? 'pointer' : 'grab';
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (isDragging && !dragMoved) {
        getPointerCoords(e);
        raycaster.setFromCamera(_pointerNdc, camera);
        const hits = raycaster.intersectObjects(hitTargets, false);
        if (hits.length > 0) {
          const id = hits[0].object.userData.projectId as string;
          onSelectRef.current(id);
        }
      }
      isDragging = false;
      renderer.domElement.style.cursor = hoveredProjectId ? 'pointer' : 'grab';
    };

    const handlePointerLeave = () => {
      isDragging = false;
      hoveredProjectId = null;
      renderer.domElement.style.cursor = 'grab';
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('pointerleave', handlePointerLeave);

    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 320;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    const scheduler = createFrameScheduler(gl, isSoftwareGl);
    let disposed = false;
    let elapsed = 0;
    let lastTime = performance.now();

    const applyPresetCamera = (dt: number) => {
      const p = presetRef.current;
      let tx = 0;
      let ty = 3.6;
      let tz = 9.8;
      if (p === 'horizon') {
        ty = 1.05;
        tz = 9.1;
      } else if (p === 'close') {
        ty = 2.1;
        tz = 6.7;
      }
      const step = Math.max(0.016, dt);
      camera.position.x = THREE.MathUtils.damp(camera.position.x, tx, 4.0, step);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, ty, 4.0, step);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, tz, 4.0, step);
      camera.lookAt(_camTarget);
    };

    const renderFrame = (dt: number, animateOrbits: boolean) => {
      if (animateOrbits) {
        elapsed += dt;
        starMat.uniforms.uTime.value = elapsed;
        corePlanet.rotation.y += dt * 0.14;
        pRing.rotation.z += dt * 0.03;
        stationPivot.rotation.y -= dt * 0.18;
        station.group.rotation.y += dt * 0.4;
      }

      currentYaw = THREE.MathUtils.damp(currentYaw, targetYaw, 5.0, Math.max(0.016, dt));
      currentPitch = THREE.MathUtils.damp(currentPitch, targetPitch, 5.0, Math.max(0.016, dt));
      systemGroup.rotation.y = currentYaw;
      systemGroup.rotation.x = currentPitch;

      const selectedId = selectedIdRef.current;
      for (const n of nodes) {
        const isSelected = n.projectId === selectedId;
        const isHovered = n.projectId === hoveredProjectId;
        if (animateOrbits && !isHovered) {
          n.angle += dt * n.speed;
        }
        const x = Math.cos(n.angle) * n.orbitRadius;
        const z = Math.sin(n.angle) * n.orbitRadius;
        const y = Math.sin(elapsed * 0.8 + n.phase) * n.verticalAmp;
        n.orbitGroup.position.set(x, y, z);
        n.coreMesh.rotation.y += dt * (isSelected ? 1.8 : 0.7);
        n.ringMesh.rotation.z -= dt * 0.9;

        const targetScale = isSelected ? 1.48 : isHovered ? 1.28 : 1.0;
        const nextScale = THREE.MathUtils.damp(n.orbitGroup.scale.x, targetScale, 8, Math.max(0.016, dt));
        n.orbitGroup.scale.setScalar(nextScale);

        const haloMat = n.haloMesh.material as THREE.MeshBasicMaterial;
        haloMat.opacity = isSelected ? 0.34 : isHovered ? 0.26 : 0.14;

        const ringMat = n.ringMesh.material as THREE.MeshBasicMaterial;
        ringMat.opacity = isSelected ? 0.92 : isHovered ? 0.72 : 0.4;
      }

      applyPresetCamera(dt);
      renderer.render(scene, camera);
    };

    // Initial crisp frame immediately
    renderFrame(0.016, true);

    const tick = () => {
      if (disposed || document.hidden || pausedRef.current || reduceMotion) {
        return;
      }
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      renderFrame(dt, true);
      scheduler.schedule(tick);
    };

    const startOrStop = () => {
      if (disposed) return;
      if (document.hidden || pausedRef.current || reduceMotion) {
        scheduler.stop();
        // Still repaint once when preset/selection/drag changes while paused
        renderFrame(0.016, false);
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
      resetYawRef.current = null;
      scheduler.cancel();
      document.removeEventListener('visibilitychange', handleVisibility);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('pointerleave', handlePointerLeave);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      resizeObserver.disconnect();

      gasTextures.dispose();
      station.dispose();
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
  }, [projectsKey]);

  if (webglFailed) {
    return (
      <div
        aria-hidden="true"
        className="w-full h-full flex items-center justify-center bg-[radial-gradient(ellipse_at_center,rgba(66,185,255,0.14)_0%,rgba(10,14,34,0.6)_65%,transparent_100%)]"
      >
        <div className="w-36 h-36 rounded-full bg-[radial-gradient(circle_at_30%_28%,rgba(125,211,252,0.45),rgba(130,87,255,0.32)_45%,rgba(8,12,30,0.95)_78%)] border border-[#42B9FF]/30 shadow-[0_0_60px_rgba(66,185,255,0.22)]" />
      </div>
    );
  }

  return <div ref={containerRef} className="w-full h-full select-none touch-none" />;
}
