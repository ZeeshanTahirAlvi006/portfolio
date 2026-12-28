import * as THREE from 'three';

/* All custom shaders omit tone-mapping/colorspace chunks when running inside
   EffectComposer + OutputPass (directOutput = false). When directOutput = true
   (low/medium single-pass rendering), they append those chunks inline. */

function outputChunks(directOutput: boolean): string {
  return directOutput
    ? '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n'
    : '';
}

export function createGlowMaterial(directOutput = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      x: { value: 0 },
      p: { value: 1 },
      uColumnX: { value: 0 },
      uViewWidth: { value: 18 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float x;
      uniform float p;
      uniform float uColumnX;
      uniform float uViewWidth;
      varying vec3 vWorldPos;

      void main() {
        float d = vWorldPos.x - x - vWorldPos.y * 0.1;
        // Pure C-infinity multi-octave Gaussian roll-off vertically and horizontally
        float v = exp(-vWorldPos.y * vWorldPos.y * 0.024);
        vec3 velvet = vec3(0.92, 0.04, 0.018) * exp(-d * d * 0.14) * 0.56;
        vec3 mid = vec3(1.0, 0.085, 0.036) * exp(-d * d * 0.95) * 0.62;
        vec3 core = vec3(1.25, 0.24, 0.11) * exp(-d * d * 8.5);

        float dCol = vWorldPos.x - uColumnX - vWorldPos.y * 0.06;
        float vCol = exp(-vWorldPos.y * vWorldPos.y * 0.028);
        float colQuiet = 1.0 - 0.55 * smoothstep(uViewWidth * 0.04, uViewWidth * 0.28, vWorldPos.x);
        vec3 amberWide = vec3(0.96, 0.19, 0.045) * exp(-dCol * dCol * 0.16) * 0.14;
        vec3 amberCore = vec3(1.10, 0.38, 0.10) * exp(-dCol * dCol * 0.85) * 0.14;
        vec3 amberCol = (amberWide + amberCore) * vCol * colQuiet;

        vec3 col = ((velvet + mid + core) * v + amberCol) * p + vec3(0.0024, 0.0012, 0.0012);
        gl_FragColor = vec4(col, 1.0);
        ${outputChunks(directOutput)}
      }
    `,
  });
}

export function createVolumetricRaysMaterial(
  wallZ: number,
  pitch: number,
  slatWidth: number,
  portraitMap: THREE.Texture,
  steps = 12,
  directOutput = false
): THREE.ShaderMaterial {
  const uniforms = {
    uLightX: { value: 0 },
    uColumnX: { value: 0 },
    uPower: { value: 1 },
    uTime: { value: 0 },
    uWallZ: { value: wallZ },
    uPitch: { value: pitch },
    uSlatWidth: { value: slatWidth },
    uPortraitMap: { value: portraitMap },
    uPortraitBounds: { value: new THREE.Vector4(-5, -4, 6, 8) },
    uPortraitZ: { value: 0 },
    uCamPos: { value: new THREE.Vector3(0, 0, 20) },
    uReveal: { value: 1 },
    uViewWidth: { value: 18 },
    uStill: { value: 0 },
  };

  if (steps <= 0) {
    // Zero-raymarch analytical beam for low-tier GPUs
    return new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uLightX;
        uniform float uColumnX;
        uniform float uPower;
        uniform float uViewWidth;
        varying vec3 vWorldPos;

        void main() {
          if (uPower <= 0.001) discard;
          float slX = uLightX + vWorldPos.y * 0.1;
          float dx = vWorldPos.x - slX;
          float lateral = exp(-dx * dx * 0.34);
          float vertical = exp(-vWorldPos.y * vWorldPos.y * 0.036);
          float copyQuiet = 1.0 - 0.65 * smoothstep(uViewWidth * 0.01, uViewWidth * 0.26, vWorldPos.x)
            * (1.0 - smoothstep(1.2, 4.4, abs(vWorldPos.y - 0.4)));
          float glow = lateral * vertical * copyQuiet * uPower;
          float dxCol = vWorldPos.x - (uColumnX + vWorldPos.y * 0.06);
          float colBeam = exp(-dxCol * dxCol * 0.42) * vertical * copyQuiet * uPower;
          vec3 col = vec3(1.0, 0.12, 0.05) * glow * 0.22 + vec3(1.0, 0.40, 0.13) * colBeam * 0.11;
          gl_FragColor = vec4(col, clamp(glow * 0.38 + colBeam * 0.26, 0.0, 1.0));
          ${outputChunks(directOutput)}
        }
      `,
    });
  }

  const stepCount = Math.max(4, Math.round(steps));

  return new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uLightX;
      uniform float uColumnX;
      uniform float uPower;
      uniform float uTime;
      uniform float uWallZ;
      uniform float uPitch;
      uniform float uSlatWidth;
      uniform sampler2D uPortraitMap;
      uniform vec4 uPortraitBounds;
      uniform float uPortraitZ;
      uniform vec3 uCamPos;
      uniform float uReveal;
      uniform float uViewWidth;
      uniform float uStill;
      varying vec3 vWorldPos;

      float ign(vec2 p) {
        return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
      }

      float easeOut4(float v) {
        v = clamp(v, 0.0, 1.0);
        float inv = 1.0 - v;
        return 1.0 - inv * inv * inv * inv;
      }

      void main() {
        if (uPower <= 0.001) discard;

        vec3 rd = normalize(vWorldPos - uCamPos);
        if (abs(rd.z) < 0.0001) discard;

        float zNear = uWallZ + 2.25;
        float zFar = uWallZ + 0.14;
        float tNear = (zNear - uCamPos.z) / rd.z;
        float tFar = (zFar - uCamPos.z) / rd.z;

        const int STEPS = ${stepCount};
        float jitter = (ign(gl_FragCoord.xy) - 0.5) * 0.55;
        float dt = (tFar - tNear) / float(STEPS);
        float lightZ = uWallZ - 1.5;

        float accum = 0.0;
        float hazeTint = 0.0;
        float cosTheta = dot(rd, vec3(0.0, 0.0, -1.0));
        float g = 0.52;
        float phase = (1.0 - g * g) / (4.0 * 3.14159265 * pow(max(0.15, 1.0 + g * g - 2.0 * g * cosTheta), 1.5));
        float phaseScale = clamp(phase * 1.15, 0.4, 1.5);

        for (int i = 0; i < STEPS; i++) {
          float u = (float(i) + 0.5) / float(STEPS);
          float zEnv = smoothstep(0.0, 0.22, u) * (1.0 - smoothstep(0.55, 1.0, u));
          float t = tNear + (float(i) + 0.5 + jitter) * dt;
          vec3 P = uCamPos + rd * t;

          float slX = uLightX + P.y * 0.1;
          float dzTotal = P.z - lightZ;
          float dzWall = uWallZ - lightZ;
          float fracWall = dzWall / max(0.01, dzTotal);
          float hitX = mix(slX, P.x, fracWall);

          // Nearest slat analytical occlusion matching JS wake rotation
          float idx = floor(hitX / uPitch);
          float sx = (idx + 0.5) * uPitch;
          float dLight = sx - uLightX;
          float wake = exp(-dLight * dLight * 0.16);
          float a = easeOut4((uReveal - 0.15 - abs(sx + uViewWidth * 0.5) * 0.055) / 1.5);
          float idleSway = (1.0 - uStill) * sin(uTime * 0.7 + sx * 0.42) * 0.05;
          float rot = (1.0 - a) * 1.45 + a * (
            0.1 +
            wake * 0.62 * (dLight >= 0.0 ? 1.0 : -1.0) * min(1.0, abs(dLight) * 1.6) +
            idleSway
          );

          float projHalfWidth = 0.5 * (uSlatWidth * abs(cos(rot)) + 0.24 * abs(sin(rot)));
          float edgeDist = abs(hitX - sx);
          // Silky analytical penumbra merged with soft ambient scatter between open slats
          float gapTransmittance = smoothstep(projHalfWidth - 0.10, projHalfWidth + 0.16, edgeDist);
          float scatter = mix(0.26 * wake, 1.0, gapTransmittance);

          // Portrait silhouette occlusion against volumetric beam
          float portOcc = 1.0;
          if (P.z > uPortraitZ && uPortraitBounds.z > 0.1) {
            float fp = (uPortraitZ - lightZ) / max(0.01, dzTotal);
            vec2 ph = vec2(mix(slX, P.x, fp), P.y);
            vec2 puv = (ph - uPortraitBounds.xy) / uPortraitBounds.zw;
            if (puv.x > 0.0 && puv.x < 1.0 && puv.y > 0.0 && puv.y < 1.0) {
              float pa = texture2D(uPortraitMap, puv).a;
              portOcc = 1.0 - smoothstep(0.18, 0.72, pa) * 0.94;
            }
          }

          float dxBeam = P.x - slX;
          float lateral = exp(-dxBeam * dxBeam * 0.42);
          float vertical = exp(-P.y * P.y * 0.034);
          float zFalloff = exp(-max(0.0, P.z - uWallZ) * 0.62) * zEnv;

          // Quiet strongly behind right-side typography so copy stays razor-legible
          float copyQuiet = 1.0 - 0.65 * smoothstep(uViewWidth * 0.01, uViewWidth * 0.26, P.x)
            * (1.0 - smoothstep(1.2, 4.4, abs(P.y - 0.4)));

          float contrib = scatter * portOcc * lateral * vertical * zFalloff * copyQuiet;
          accum += contrib;
          hazeTint += exp(-dxBeam * dxBeam * 0.95) * contrib;
        }

        float norm = accum / float(STEPS);
        float core = hazeTint / float(STEPS);
        vec3 col = vec3(1.0, 0.085, 0.038) * norm * 0.30 + vec3(1.0, 0.34, 0.17) * core * 0.14;
        col *= phaseScale * uPower;
        float dxCol = vWorldPos.x - (uColumnX + vWorldPos.y * 0.06);
        float colBeam = exp(-dxCol * dxCol * 0.42) * exp(-vWorldPos.y * vWorldPos.y * 0.034);
        float colCopyQuiet = 1.0 - 0.65 * smoothstep(uViewWidth * 0.01, uViewWidth * 0.26, vWorldPos.x)
          * (1.0 - smoothstep(1.2, 4.4, abs(vWorldPos.y - 0.4)));
        col += vec3(1.0, 0.40, 0.13) * colBeam * colCopyQuiet * uPower * 0.11;
        gl_FragColor = vec4(col, clamp((norm * 0.48 + colBeam * colCopyQuiet * 0.24) * uPower, 0.0, 1.0));
        ${outputChunks(directOutput)}
      }
    `,
  });
}

export function createAnalyticalFloorMaterial(
  wallZ: number,
  directOutput = true
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uLightX: { value: 0 },
      uPower: { value: 1 },
      uWallZ: { value: wallZ },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uLightX;
      uniform float uPower;
      uniform float uWallZ;
      varying vec3 vWorldPos;

      void main() {
        float distFromWall = max(0.0, vWorldPos.z - uWallZ);
        float beamX = abs(vWorldPos.x - uLightX);
        // Subtle procedural micro-slate sheen & soft vertical crimson slit reflection (zero extra pass)
        float grain = sin(vWorldPos.x * 3.1 + vWorldPos.z * 2.4) * 0.5 + 0.5;
        float slitCore = exp(-beamX * beamX * 1.45) * exp(-distFromWall * 0.28) * uPower;
        float broadSheen = exp(-beamX * beamX * 0.16) * exp(-distFromWall * 0.42) * uPower;
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fresnel = 0.08 + 0.72 * pow(1.0 - max(dot(vec3(0.0, 1.0, 0.0), V), 0.0), 3.2);

        vec3 base = vec3(0.005, 0.0032, 0.0032) * (0.9 + grain * 0.18);
        vec3 bounce =
          vec3(0.115, 0.017, 0.010) * broadSheen * (0.75 + fresnel * 0.6) +
          vec3(0.22, 0.042, 0.022) * slitCore * fresnel;
        vec3 col = base + bounce;

        float zFade = smoothstep(0.0, 0.65, distFromWall) * (1.0 - smoothstep(4.2, 10.6, distFromWall));
        float xFade = 1.0 - smoothstep(10.0, 22.0, abs(vWorldPos.x));
        vec3 bgCol = vec3(0.0024, 0.0017, 0.0017);
        gl_FragColor = vec4(mix(bgCol, col, zFade * xFade), 1.0);
        ${outputChunks(directOutput)}
      }
    `,
  });
}

export function createObsidianReflectorShader(
  wallZ: number,
  directOutput = false
): {
  name: string;
  uniforms: Record<string, { value: unknown }>;
  vertexShader: string;
  fragmentShader: string;
} {
  return {
    name: 'ObsidianReflectorShader',
    uniforms: {
      color: { value: null },
      tDiffuse: { value: null },
      textureMatrix: { value: null },
      uTime: { value: 0 },
      uLightX: { value: 0 },
      uPower: { value: 1 },
      uWallZ: { value: wallZ },
      uResolution: { value: new THREE.Vector2(1024, 1024) },
    },
    vertexShader: /* glsl */ `
      uniform mat4 textureMatrix;
      varying vec4 vUv;
      varying vec3 vWorldPos;

      void main() {
        vUv = textureMatrix * vec4(position, 1.0);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      uniform sampler2D tDiffuse;
      uniform float uTime;
      uniform float uLightX;
      uniform float uPower;
      uniform float uWallZ;
      uniform vec2 uResolution;
      varying vec4 vUv;
      varying vec3 vWorldPos;

      float hash2(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x),
          mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec2 projUv = vUv.xy / max(0.0001, vUv.w);
        float distFromWall = max(0.0, vWorldPos.z - uWallZ);

        // Micro-slate procedural roughness variation
        float slate = noise2(vWorldPos.xz * 2.2) * 0.6 + noise2(vWorldPos.xz * 6.5) * 0.4;
        float distBlur = mix(0.0012, 0.0115, smoothstep(0.3, 6.2, distFromWall));
        float spread = distBlur * (0.75 + slate * 0.65);

        vec2 jitter = vec2((slate - 0.5) * 0.0024, (slate - 0.5) * 0.0016) * smoothstep(0.0, 2.0, distFromWall);

        // 5-tap roughness-blur reflection kernel
        vec3 refl = texture2D(tDiffuse, clamp(projUv + jitter, 0.002, 0.998)).rgb * 0.36;
        refl += texture2D(tDiffuse, clamp(projUv + jitter + vec2(spread, 0.0), 0.002, 0.998)).rgb * 0.16;
        refl += texture2D(tDiffuse, clamp(projUv + jitter - vec2(spread, 0.0), 0.002, 0.998)).rgb * 0.16;
        refl += texture2D(tDiffuse, clamp(projUv + jitter + vec2(0.0, spread * 1.15), 0.002, 0.998)).rgb * 0.16;
        refl += texture2D(tDiffuse, clamp(projUv + jitter - vec2(0.0, spread * 1.15), 0.002, 0.998)).rgb * 0.16;

        // Schlick Fresnel on dark obsidian floor plane
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fresnel = 0.05 + 0.85 * pow(1.0 - max(dot(vec3(0.0, 1.0, 0.0), V), 0.0), 3.6);

        // Subtle crimson bounce sheen along floor below lit slit
        float beamX = abs(vWorldPos.x - uLightX);
        float sheen = exp(-beamX * beamX * 0.22) * exp(-distFromWall * 0.48) * uPower;
        vec3 obsidianBase = color * 0.14 + vec3(0.06, 0.009, 0.006) * sheen;

        vec3 col = obsidianBase + refl * fresnel * (0.46 + sheen * 0.28) * (0.85 + slate * 0.22);

        // Smooth edge melt into #080606 so floor borders are completely invisible
        float zFade = smoothstep(0.0, 0.65, distFromWall) * (1.0 - smoothstep(4.2, 10.6, distFromWall));
        float xFade = 1.0 - smoothstep(10.0, 22.0, abs(vWorldPos.x));
        float mask = zFade * xFade;

        vec3 bgCol = vec3(0.0024, 0.0017, 0.0017);
        gl_FragColor = vec4(mix(bgCol, col, mask), 1.0);
        ${outputChunks(directOutput)}
      }
    `,
  };
}

export function createCausticsMaterial(
  wallZ: number,
  directOutput = false
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uLightX: { value: 0 },
      uPower: { value: 1 },
      uGlassX: { value: 0 },
      uWallZ: { value: wallZ },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uLightX;
      uniform float uPower;
      uniform float uGlassX;
      uniform float uWallZ;
      varying vec3 vWorldPos;

      float wavePattern(vec2 p, float t) {
        float w1 = sin(p.x * 3.4 + sin(p.y * 2.1 - t * 0.65) * 1.3);
        float w2 = cos(p.y * 4.2 - cos(p.x * 2.7 + t * 0.5) * 1.2);
        float w3 = sin((p.x + p.y) * 2.5 + t * 0.42);
        float ridge = 1.0 - abs(w1 * 0.45 + w2 * 0.4 + w3 * 0.35);
        return pow(max(0.0, ridge), 4.8);
      }

      void main() {
        if (uPower <= 0.001) discard;

        vec2 p = vWorldPos.xz;
        vec2 lightSrc = vec2(uLightX, uWallZ - 1.4);
        vec2 glassCenter = vec2(uGlassX, uWallZ);
        vec2 dir = normalize(glassCenter - lightSrc + vec2(0.0, 0.001));
        vec2 focal = glassCenter + vec2(dir.x * 1.15, max(1.15, dir.y * 1.65));

        vec2 d = (p - focal) * vec2(0.75, 1.15);
        float lightNear = exp(-pow(uLightX - uGlassX, 2.0) * 0.14);
        float mask = exp(-dot(d, d) * 0.28) * (0.28 + lightNear * 0.72);
        if (mask < 0.005) discard;

        // Chromatic RGB phase offset along refraction ray
        vec2 shift = dir * 0.12;
        float cR = wavePattern(p + shift, uTime);
        float cG = wavePattern(p, uTime + 0.07);
        float cB = wavePattern(p - shift * 1.1, uTime + 0.14);

        vec3 tint = vec3(1.0, 0.30, 0.18) * cR + vec3(0.45, 0.16, 0.14) * cG + vec3(0.28, 0.32, 0.58) * cB;
        vec3 col = tint * mask * uPower * 0.38;

        gl_FragColor = vec4(col, clamp(mask * uPower * 0.65, 0.0, 1.0));
        ${outputChunks(directOutput)}
      }
    `,
  });
}

export function createPortraitMaterial(
  man: THREE.Texture,
  depth: THREE.Texture,
  directOutput = false
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      map: { value: man },
      dep: { value: depth },
      lp: { value: new THREE.Vector3() },
      uKeyPos: { value: new THREE.Vector3(12, 4.6, 13.5) },
      uFogColor: { value: new THREE.Color(0x080606) },
      uFogDensity: { value: 0.028 },
      p: { value: 1 },
      show: { value: 1 },
      t: { value: 0 },
    },
    transparent: true,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      uniform sampler2D dep;
      uniform vec3 lp;
      uniform vec3 uKeyPos;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float p;
      uniform float show;
      uniform float t;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      float hash(vec2 q) {
        return fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453);
      }

      void main() {
        vec4 c = texture2D(map, vUv);
        if (c.a < 0.02) discard;

        // c.rgb is already hardware-decoded linear because map.colorSpace = SRGBColorSpace
        float e = 0.011;
        float d = texture2D(dep, vUv).r;
        float dR = texture2D(dep, vUv + vec2(e, 0.0)).r;
        float dL = texture2D(dep, vUv - vec2(e, 0.0)).r;
        float dU = texture2D(dep, vUv + vec2(0.0, e)).r;
        float dD = texture2D(dep, vUv - vec2(0.0, e)).r;
        vec2 g = vec2(dR - dL, dU - dD);

        vec3 baseN = normalize(vWorldNormal);
        vec3 N = normalize(baseN + vec3(-g.x * 1.9, -g.y * 1.9, 0.0));
        vec3 V = normalize(cameraPosition - vWorldPos);

        // Moody contrast(1.15) + brightness(0.88) grade matched to dark ribbed wall
        float lum = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
        vec3 graded = mix(c.rgb, vec3(lum), 0.12);
        vec3 albedo = max(vec3(0.0), (graded - 0.18) * 1.15 + 0.18) * 0.88;

        // Evenly balanced studio key light (no harsh split-shadow darkening)
        vec3 Lk = normalize(uKeyPos - vWorldPos);
        float keyWrap = smoothstep(-0.55, 1.0, dot(N, Lk));
        vec3 Hk = normalize(Lk + V);
        float specMask = smoothstep(0.08, 0.55, lum);
        float keySpec = pow(max(0.0, dot(N, Hk)), 54.0) * (0.025 + specMask * 0.085);

        // Subtle cool slate-blue rim on shadow side (left) for crisp depth separation
        vec3 Lcool = normalize(vec3(-10.0, 4.0, 6.0) - vWorldPos);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);
        float coolRim = fresnel * smoothstep(0.0, 0.85, dot(N, Lcool)) * pow(1.0 - d, 1.3) * 0.14;
        // Grazing warm rim along right-facing glasses, cheek, and jacket silhouette
        float rightKeyRim = fresnel * max(0.0, dot(N, Lk)) * 0.16;

        // Centered crimson backlight rim + subtle directional bias as light sways
        vec2 L2 = lp.xy - vWorldPos.xy;
        L2.y *= 0.25;
        float far = length(L2);
        vec2 L2Dir = L2 / (far + 0.001);
        vec2 n2 = -g / (length(g) + 0.03);
        float edgeSilhouette = pow(1.0 - d, 1.75);
        float dirBias = 0.55 + 0.45 * max(dot(n2, L2Dir), 0.0);
        float dirRim = edgeSilhouette * dirBias * (0.45 + 0.55 * fresnel);
        float fresnelRed = fresnel * (0.35 + 0.65 * max(0.0, dot(N.xy, L2Dir))) * 0.35;
        float redFalloff = exp(-far * 0.22) * p;
        float rim = (dirRim + fresnelRed * (1.0 - d * 0.65)) * redFalloff;

        vec3 lit = albedo * (0.76 + keyWrap * 0.34);
        lit += vec3(1.0, 0.94, 0.88) * (keySpec + rightKeyRim);
        lit += vec3(0.45, 0.58, 0.82) * coolRim;
        lit += vec3(1.05, 0.12, 0.06) * rim * (0.42 + lum * 1.15);

        // Balanced symmetric crimson edge wrap around both shoulders & head silhouette
        float sideMask = smoothstep(0.18, 0.5, abs(vUv.x - 0.5));
        float haloWrap = sideMask * pow(1.0 - d, 1.35) * (0.45 + 0.55 * fresnel);
        lit += vec3(0.86, 0.15, 0.15) * haloWrap * 0.16 * p;

        // Bottom 35% fade mask so the lower jacket melts cleanly into the dark floor
        float bottomFade = smoothstep(0.0, 0.35, vUv.y);
        lit *= show * mix(0.35, 1.0, bottomFade);

        // Keep foreground portrait crisp against dark room fog
        float camDist = length(vWorldPos - cameraPosition);
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * camDist * camDist);
        lit = mix(lit, uFogColor, clamp(fogFactor * 0.18, 0.0, 1.0));

        gl_FragColor = vec4(lit, c.a * show * bottomFade);
        ${outputChunks(directOutput)}
      }
    `,
  });
}

export const OpticalFinishShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uPower: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uPower;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float r2 = dot(centered, centered);
      // Corner-only optical chromatic micro-shift (zero at center so portrait & type stay razor-sharp)
      float shift = min(0.0012, r2 * 0.0022) * uPower;
      vec2 dir = centered * shift;

      float cR = texture2D(tDiffuse, vUv + dir).r;
      float cG = texture2D(tDiffuse, vUv).g;
      float cB = texture2D(tDiffuse, vUv - dir).b;
      vec3 col = vec3(cR, cG, cB);

      // Gentle cinematic depth vignette
      float vig = 1.0 - smoothstep(0.26, 0.9, r2 * 1.5) * 0.28;
      col *= vig;

      // Subtle dither to eliminate 8-bit dark gradient banding
      col += (hash(gl_FragCoord.xy + fract(uTime) * 13.7) - 0.5) * 0.004;

      gl_FragColor = vec4(max(vec3(0.0), col), 1.0);
    }
  `,
};
