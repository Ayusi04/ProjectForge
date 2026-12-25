import * as THREE from 'three';

/**
 * Deep-space animated nebula dome shader in midnight navy, royal violet,
 * electric blue, and subtle cyan wisps (avoiding red-heavy neon).
 */
export function createNebulaSkyMaterial(intensity = 1.0): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: intensity },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      varying vec3 vWorldDir;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(
            mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
            mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x),
            f.y
          ),
          mix(
            mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
            mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x),
            f.y
          ),
          f.z
        );
      }

      float fbm(vec3 p) {
        float value = 0.0;
        float amp = 0.52;
        for (int i = 0; i < 4; i++) {
          value += amp * noise(p);
          p = p * 2.04 + vec3(1.3, -0.7, 0.9);
          amp *= 0.5;
        }
        return value;
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float t = uTime * 0.018;

        vec3 baseVoid = vec3(0.014, 0.022, 0.068);
        vec3 deepNavy = vec3(0.036, 0.052, 0.145);
        vec3 electricBlue = vec3(0.16, 0.48, 0.88);
        vec3 cosmicViolet = vec3(0.36, 0.21, 0.78);
        vec3 softLavender = vec3(0.58, 0.52, 0.90);

        float gradY = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = mix(baseVoid, deepNavy, smoothstep(0.15, 0.85, gradY) * 0.68);

        // Sweeping galactic band tilted across the dome
        float bandCoord = dot(d, normalize(vec3(0.28, 0.82, -0.45)));
        float bandMask = exp(-bandCoord * bandCoord * 7.5);

        float n1 = fbm(d * 2.6 + vec3(t, -t * 0.6, t * 0.35));
        float n2 = fbm(d * 4.4 + vec3(-t * 0.5, t * 0.4, -t * 0.25) + n1 * 0.8);

        float violetCloud = smoothstep(0.36, 0.84, n1) * (0.45 + 0.55 * bandMask);
        float blueCloud = smoothstep(0.42, 0.88, n2) * (0.35 + 0.65 * bandMask);
        float filament = pow(clamp(n1 * n2 * 2.1, 0.0, 1.0), 2.3) * bandMask;

        col += cosmicViolet * violetCloud * 0.22 * uIntensity;
        col += electricBlue * blueCloud * 0.18 * uIntensity;
        col += softLavender * filament * 0.24 * uIntensity;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Distant tilted spiral galaxy shader rendered on an additive plane.
 */
export function createGalaxyDiskMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.72 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        vec2 centered = (vUv - 0.5) * 2.0;
        float r = length(centered);
        if (r > 1.0) discard;

        float angle = atan(centered.y, centered.x);
        float spin = angle + r * 5.2 - uTime * 0.06;
        float arms = sin(spin * 2.0) * 0.5 + 0.5;
        float dust = noise2(centered * 7.5 + vec2(uTime * 0.02, -uTime * 0.015));
        float spiral = pow(arms, 2.2) * (0.65 + 0.35 * dust);

        float radialFade = exp(-r * 3.1) * (1.0 - smoothstep(0.75, 1.0, r));
        float core = exp(-r * 9.5);

        vec3 outerColor = vec3(0.45, 0.32, 0.92);
        vec3 armColor = vec3(0.28, 0.72, 1.0);
        vec3 coreColor = vec3(0.86, 0.90, 1.0);

        vec3 col = mix(outerColor, armColor, spiral) * radialFade * (0.6 + 0.9 * spiral);
        col += coreColor * core * 0.85;

        float alpha = clamp((radialFade * 0.85 + core) * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Fresnel atmospheric rim scattering shell responding to directional sun light.
 */
export function createAtmosphereMaterial(
  colorHex: string,
  sunDir: THREE.Vector3,
  intensity = 0.92,
  power = 3.2
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uSunDir: { value: sunDir.clone().normalize() },
      uIntensity: { value: intensity },
      uPower: { value: power },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalWorld;
      varying vec3 vViewDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uSunDir;
      uniform float uIntensity;
      uniform float uPower;
      varying vec3 vNormalWorld;
      varying vec3 vViewDir;
      void main() {
        // BackSide normal faces outward from viewer, so negate view alignment
        float rim = pow(clamp(0.72 - dot(-vNormalWorld, vViewDir), 0.0, 1.0), uPower);
        float sunWrap = smoothstep(-0.45, 0.85, dot(vNormalWorld, normalize(uSunDir)));
        float alpha = rim * (0.28 + 0.72 * sunWrap) * uIntensity;
        gl_FragColor = vec4(uColor * alpha * 1.15, alpha);
      }
    `,
  });
}

/**
 * Twinkling starfield & cosmic dust points shader with spectral color variation.
 */
export function createStarfieldMaterial(
  spriteTexture: THREE.Texture,
  pixelRatio: number
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uTexture: { value: spriteTexture },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aPhase;
      attribute vec3 aColor;
      uniform float uTime;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        vColor = aColor;
        vTwinkle = 0.68 + 0.32 * sin(uTime * (0.9 + fract(aPhase) * 1.1) + aPhase * 6.28318);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * uPixelRatio * (180.0 / max(10.0, -mvPosition.z)), 1.0, 26.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uTexture;
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        vec4 tex = texture2D(uTexture, gl_PointCoord);
        if (tex.a < 0.02) discard;
        gl_FragColor = vec4(vColor * vTwinkle, tex.a * vTwinkle);
      }
    `,
  });
}
