import * as THREE from 'three';

/**
 * Deterministic PRNG (Mulberry32) so procedural planet maps stay crisp and
 * consistent across reloads without fetching external image assets.
 */
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function valueNoise2D(x: number, y: number, periodX: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;

  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const x0 = ((xi % periodX) + periodX) % periodX;
  const x1 = (x0 + 1) % periodX;

  const n00 = hash2D(x0, yi, seed);
  const n10 = hash2D(x1, yi, seed);
  const n01 = hash2D(x0, yi + 1, seed);
  const n11 = hash2D(x1, yi + 1, seed);

  const nx0 = n00 + (n10 - n00) * u;
  const nx1 = n01 + (n11 - n01) * u;
  return nx0 + (nx1 - nx0) * v;
}

function fbmSeamlessX(u: number, v: number, freqX: number, freqY: number, seed: number): number {
  let value = 0;
  let amp = 0.5;
  let fx = freqX;
  let fy = freqY;
  for (let i = 0; i < 4; i++) {
    value += amp * valueNoise2D(u * fx, v * fy, fx, seed + i * 31);
    fx *= 2;
    fy *= 2;
    amp *= 0.5;
  }
  return value;
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  texture.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export interface PlanetTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates a banded deep-indigo / electric-blue / lavender gas giant map
 * with zonal cloud streams and subtle atmospheric storms.
 */
export function createGasGiantTextures(maxAnisotropy = 4): PlanetTextureSet {
  const width = 512;
  const height = 256;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = width;
  colorCanvas.height = height;
  const cCtx = colorCanvas.getContext('2d')!;
  const cImg = cCtx.createImageData(width, height);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bCtx = bumpCanvas.getContext('2d')!;
  const bImg = bCtx.createImageData(width, height);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(width, height);

  const palette: [number, number, number][] = [
    [10, 16, 42],    // deep midnight navy
    [22, 34, 84],    // royal abyssal blue
    [48, 54, 136],   // cobalt indigo
    [98, 72, 188],   // cosmic violet
    [56, 146, 224],  // electric cyan-blue
    [156, 146, 232], // pale lavender band
  ];

  for (let y = 0; y < height; y++) {
    const v = y / height;
    const poleFactor = Math.abs(v - 0.5) * 2;
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const warp = fbmSeamlessX(u, v, 6, 4, 101) * 0.14;
      const fine = fbmSeamlessX(u + warp * 0.4, v + warp * 0.25, 16, 10, 211);
      const bandCoord = (v + warp * 0.55) * 9.0;
      const bandWave = Math.sin(bandCoord * Math.PI) * 0.5 + 0.5;
      const stormDx = Math.min(Math.abs(u - 0.36), 1 - Math.abs(u - 0.36)) * 2.2;
      const stormDy = (v - 0.6) * 5.2;
      const stormDist = Math.sqrt(stormDx * stormDx + stormDy * stormDy);
      const storm = Math.max(0, 1 - stormDist / 0.34);
      const stormSwirl = storm * (0.55 + 0.45 * Math.sin(stormDist * 28 - fine * 4));

      const mixT = Math.min(
        1,
        Math.max(0, bandWave * 0.58 + fine * 0.34 + stormSwirl * 0.38 - poleFactor * 0.25)
      );

      const scaled = mixT * (palette.length - 1);
      const i0 = Math.floor(scaled);
      const i1 = Math.min(palette.length - 1, i0 + 1);
      const frac = scaled - i0;

      const r = palette[i0][0] + (palette[i1][0] - palette[i0][0]) * frac;
      const g = palette[i0][1] + (palette[i1][1] - palette[i0][1]) * frac;
      const b = palette[i0][2] + (palette[i1][2] - palette[i0][2]) * frac;

      // Subtle cyan-white crest inside the storm eye
      const highlight = stormSwirl * 0.35;
      const idx = (y * width + x) * 4;
      cImg.data[idx] = Math.min(255, Math.round(r + highlight * 130));
      cImg.data[idx + 1] = Math.min(255, Math.round(g + highlight * 175));
      cImg.data[idx + 2] = Math.min(255, Math.round(b + highlight * 220));
      cImg.data[idx + 3] = 255;

      const bumpVal = Math.min(255, Math.max(0, Math.round((bandWave * 0.4 + fine * 0.6) * 255)));
      bImg.data[idx] = bumpVal;
      bImg.data[idx + 1] = bumpVal;
      bImg.data[idx + 2] = bumpVal;
      bImg.data[idx + 3] = 255;

      const roughVal = Math.min(255, Math.max(120, Math.round(170 + fine * 75 - storm * 35)));
      rImg.data[idx] = roughVal;
      rImg.data[idx + 1] = roughVal;
      rImg.data[idx + 2] = roughVal;
      rImg.data[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const map = configureTexture(colorCanvas, true, maxAnisotropy);
  const bumpMap = configureTexture(bumpCanvas, false, maxAnisotropy);
  const roughnessMap = configureTexture(roughCanvas, false, maxAnisotropy);

  return {
    map,
    bumpMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Generates an ice-cyan / deep-ocean exoplanet with tectonic ridges and
 * polar frost caps for secondary planetary depth.
 */
export function createIceWorldTextures(maxAnisotropy = 4): PlanetTextureSet {
  const width = 512;
  const height = 256;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = width;
  colorCanvas.height = height;
  const cCtx = colorCanvas.getContext('2d')!;
  const cImg = cCtx.createImageData(width, height);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bCtx = bumpCanvas.getContext('2d')!;
  const bImg = bCtx.createImageData(width, height);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(width, height);

  for (let y = 0; y < height; y++) {
    const v = y / height;
    const pole = Math.pow(Math.abs(v - 0.5) * 2, 3.2);
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const n = fbmSeamlessX(u, v, 8, 5, 409);
      const ridge = 1 - Math.abs(fbmSeamlessX(u, v, 14, 9, 557) * 2 - 1);
      const elevation = Math.min(1, n * 0.65 + ridge * 0.25 + pole * 0.65);

      let r = 8;
      let g = 24;
      let b = 62;
      let rough = 90;

      if (elevation > 0.72) {
        // Frosted cyan polar & mountain caps
        const t = (elevation - 0.72) / 0.28;
        r = 128 + t * 92;
        g = 196 + t * 48;
        b = 242 + t * 13;
        rough = 155;
      } else if (elevation > 0.5) {
        // Midnight slate continents with violet mineral glint
        const t = (elevation - 0.5) / 0.22;
        r = 28 + t * 62;
        g = 62 + t * 84;
        b = 126 + t * 86;
        rough = 195;
      } else {
        // Deep sapphire ocean
        const t = elevation / 0.5;
        r = 6 + t * 20;
        g = 18 + t * 46;
        b = 52 + t * 76;
        rough = 72;
      }

      const idx = (y * width + x) * 4;
      cImg.data[idx] = Math.round(r);
      cImg.data[idx + 1] = Math.round(g);
      cImg.data[idx + 2] = Math.round(b);
      cImg.data[idx + 3] = 255;

      const bump = Math.min(255, Math.max(0, Math.round(elevation * 255)));
      bImg.data[idx] = bump;
      bImg.data[idx + 1] = bump;
      bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;

      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const map = configureTexture(colorCanvas, true, maxAnisotropy);
  const bumpMap = configureTexture(bumpCanvas, false, maxAnisotropy);
  const roughnessMap = configureTexture(roughCanvas, false, maxAnisotropy);

  return {
    map,
    bumpMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Generates a cratered lavender-slate lunar moon texture set.
 */
export function createMoonTextures(maxAnisotropy = 4): PlanetTextureSet {
  const width = 256;
  const height = 128;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = width;
  colorCanvas.height = height;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const rCtx = roughCanvas.getContext('2d')!;

  cCtx.fillStyle = '#4E4A78';
  cCtx.fillRect(0, 0, width, height);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, width, height);
  rCtx.fillStyle = '#DCDCDC';
  rCtx.fillRect(0, 0, width, height);

  const rng = createRng(9091);

  // Subtle mare basins
  for (let i = 0; i < 24; i++) {
    const cx = rng() * width;
    const cy = rng() * height;
    const rad = 10 + rng() * 26;
    const g = cCtx.createRadialGradient(cx, cy, rad * 0.1, cx, cy, rad);
    g.addColorStop(0, 'rgba(30, 32, 68, 0.55)');
    g.addColorStop(1, 'rgba(30, 32, 68, 0)');
    cCtx.fillStyle = g;
    cCtx.beginPath();
    cCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    cCtx.fill();
  }

  // Impact craters
  for (let i = 0; i < 42; i++) {
    const cx = rng() * width;
    const cy = 8 + rng() * (height - 16);
    const rad = 2 + rng() * 7;

    const cg = cCtx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    cg.addColorStop(0, 'rgba(32, 34, 62, 0.65)');
    cg.addColorStop(0.75, 'rgba(130, 128, 178, 0.35)');
    cg.addColorStop(0.9, 'rgba(196, 188, 238, 0.45)');
    cg.addColorStop(1, 'rgba(196, 188, 238, 0)');
    cCtx.fillStyle = cg;
    cCtx.beginPath();
    cCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    cCtx.fill();

    const bg = bCtx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    bg.addColorStop(0, 'rgba(40, 40, 40, 0.85)');
    bg.addColorStop(0.78, 'rgba(210, 210, 210, 0.65)');
    bg.addColorStop(1, 'rgba(128, 128, 128, 0)');
    bCtx.fillStyle = bg;
    bCtx.beginPath();
    bCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    bCtx.fill();
  }

  const map = configureTexture(colorCanvas, true, maxAnisotropy);
  const bumpMap = configureTexture(bumpCanvas, false, maxAnisotropy);
  const roughnessMap = configureTexture(roughCanvas, false, maxAnisotropy);

  return {
    map,
    bumpMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Generates a radial multi-band translucent planetary ring texture with
 * fine icy ringlets and Cassini-style divisions.
 */
export function createRingTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 16;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(width, height);

  for (let x = 0; x < width; x++) {
    const t = x / (width - 1);
    const edgeFade = Math.sin(t * Math.PI);
    const ringlets =
      0.5 +
      0.24 * Math.sin(t * 78) +
      0.16 * Math.sin(t * 172 + 1.2) +
      0.1 * Math.cos(t * 310);

    // Clear Cassini division gaps
    const gap1 = Math.exp(-Math.pow((t - 0.44) / 0.032, 2));
    const gap2 = Math.exp(-Math.pow((t - 0.72) / 0.018, 2));
    const alpha = Math.max(
      0,
      Math.min(1, edgeFade * ringlets * (1 - gap1 * 0.88) * (1 - gap2 * 0.72) * 0.92)
    );

    const r = Math.round(115 + 75 * (1 - t) + 28 * ringlets);
    const g = Math.round(150 + 68 * t + 18 * ringlets);
    const b = Math.round(235 + 20 * ringlets);

    for (let y = 0; y < height; y++) {
      const idx = (y * width + x) * 4;
      img.data[idx] = Math.min(255, r);
      img.data[idx + 1] = Math.min(255, g);
      img.data[idx + 2] = Math.min(255, b);
      img.data[idx + 3] = Math.round(alpha * 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a soft radial star/dust sprite texture for GPU particles.
 */
export function createStarSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;

  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.2, 'rgba(215, 232, 255, 0.85)');
  grad.addColorStop(0.48, 'rgba(130, 148, 255, 0.24)');
  grad.addColorStop(1, 'rgba(66, 120, 255, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Remaps RingGeometry planar UVs so U spans radially from innerRadius to outerRadius.
 */
export function remapRingGeometryUVs(
  geometry: THREE.RingGeometry,
  innerRadius: number,
  outerRadius: number
): void {
  const pos = geometry.attributes.position as THREE.BufferAttribute;
  const uv = geometry.attributes.uv as THREE.BufferAttribute;
  const span = Math.max(0.0001, outerRadius - innerRadius);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const radius = Math.sqrt(x * x + y * y);
    const u = Math.min(1, Math.max(0, (radius - innerRadius) / span));
    const v = (Math.atan2(y, x) + Math.PI) / (Math.PI * 2);
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
}
