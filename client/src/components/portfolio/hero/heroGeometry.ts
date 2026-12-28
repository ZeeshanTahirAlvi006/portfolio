import * as THREE from 'three';
import { WOOD_ATLAS_STRIPS } from './heroTextures';

export const SLAT_WIDTH = 0.53;
export const SLAT_HEIGHT = 17;
export const SLAT_DEPTH = 0.24;

export function createBaseSlatGeometry(): THREE.ExtrudeGeometry {
  const bevel = 0.011;
  const hw = SLAT_WIDTH / 2 - bevel;
  const hh = SLAT_HEIGHT / 2 - bevel;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: SLAT_DEPTH - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
    curveSegments: 1,
  });
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

function hashSlat(index: number, salt: number): number {
  const n = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function createBeveledSlatGeometry(
  slatIndex: number,
  baseGeometry?: THREE.ExtrudeGeometry
): THREE.ExtrudeGeometry {
  const ownsBase = !baseGeometry;
  const base = baseGeometry ?? createBaseSlatGeometry();
  const geo = base.clone();
  if (ownsBase) base.dispose();

  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;

  // Deterministic strip choice that avoids matching the immediately preceding slat
  let strip = Math.floor(hashSlat(slatIndex, 1.13) * WOOD_ATLAS_STRIPS);
  if (slatIndex > 0) {
    const prevStrip = Math.floor(hashSlat(slatIndex - 1, 1.13) * WOOD_ATLAS_STRIPS);
    if (strip === prevStrip) {
      strip = (strip + 1 + Math.floor(hashSlat(slatIndex, 2.71) * (WOOD_ATLAS_STRIPS - 2))) % WOOD_ATLAS_STRIPS;
    }
  }

  const flipU = hashSlat(slatIndex, 3.17) > 0.5;
  const flipV = hashSlat(slatIndex, 5.23) > 0.5;
  const vScale = 0.9 + hashSlat(slatIndex, 7.41) * 0.65;
  const vOff = hashSlat(slatIndex, 11.89);
  const margin = 0.045 + hashSlat(slatIndex, 13.37) * 0.045;
  const span = 1 - margin * 2;

  // Per-slat organic tonal variation (warm walnut vs smoky charcoal-umber)
  const baseLight = 0.74 + hashSlat(slatIndex, 17.53) * 0.42;
  const warmth = (hashSlat(slatIndex, 19.91) - 0.5) * 0.14;
  const slatR = THREE.MathUtils.clamp(baseLight * (1 + warmth), 0.62, 1.24);
  const slatG = THREE.MathUtils.clamp(baseLight * (1 + warmth * 0.35), 0.62, 1.2);
  const slatB = THREE.MathUtils.clamp(baseLight * (1 - warmth * 0.8), 0.58, 1.18);

  const colors = new Float32Array(pos.count * 3);

  for (let j = 0; j < pos.count; j++) {
    const px = pos.getX(j);
    const py = pos.getY(j);
    const pz = pos.getZ(j);
    const nz = norm.getZ(j);

    let u =
      Math.abs(nz) > 0.5
        ? THREE.MathUtils.clamp(px / SLAT_WIDTH + 0.5, 0, 1)
        : THREE.MathUtils.clamp(pz / SLAT_DEPTH + 0.5, 0, 1);
    let v = THREE.MathUtils.clamp(py / SLAT_HEIGHT + 0.5, 0, 1);

    if (flipU) u = 1 - u;
    if (flipV) v = 1 - v;
    uv.setXY(j, (strip + margin + u * span) / WOOD_ATLAS_STRIPS, v * vScale + vOff);

    const yNorm = THREE.MathUtils.clamp((py / SLAT_HEIGHT) * 2, -1, 1);
    const endDark = 1 - 0.14 * yNorm * yNorm;
    const bevelBoost = Math.abs(nz) < 0.85 ? 1.06 : 1.0;
    const mult = endDark * bevelBoost;
    const o = j * 3;
    colors[o] = slatR * mult;
    colors[o + 1] = slatG * mult;
    colors[o + 2] = slatB * mult;
  }
  uv.needsUpdate = true;
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  return geo;
}

export function createGlassSlatGeometry(): THREE.ExtrudeGeometry {
  // Precision-chamfered smoked optical glass slat matching the wall rhythm, slightly proud in depth
  const bevel = 0.018;
  const depth = 0.28;
  const hw = SLAT_WIDTH / 2 - bevel;
  const hh = SLAT_HEIGHT / 2 - bevel;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: depth - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 1,
  });
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

export function createDisplacedPortraitGeometry(
  width: number,
  height: number,
  depthData: Float32Array,
  dw: number,
  dh: number,
  displacementScale = 0.92,
  segsX = 72,
  segsY = 54
): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(width, height, segsX, segsY);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  const sampleBilinear = (uCoord: number, vCoord: number): number => {
    const x = THREE.MathUtils.clamp(uCoord, 0, 1) * (dw - 1);
    // uv.y = 1 corresponds to row 0 (top of image)
    const y = THREE.MathUtils.clamp(1 - vCoord, 0, 1) * (dh - 1);

    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = Math.min(dw - 1, x0 + 1);
    const y1 = Math.min(dh - 1, y0 + 1);
    const fx = x - x0;
    const fy = y - y0;

    const d00 = depthData[y0 * dw + x0];
    const d10 = depthData[y0 * dw + x1];
    const d01 = depthData[y1 * dw + x0];
    const d11 = depthData[y1 * dw + x1];

    const top = d00 + (d10 - d00) * fx;
    const bottom = d01 + (d11 - d01) * fx;
    return top + (bottom - top) * fy;
  };

  for (let i = 0; i < pos.count; i++) {
    const d = sampleBilinear(uv.getX(i), uv.getY(i));
    pos.setZ(i, pos.getZ(i) + d * displacementScale);
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export interface DustMotesSystem {
  points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  material: THREE.ShaderMaterial;
}

export function createDustMotes(
  count: number,
  wallZ: number,
  directOutput = false
): DustMotesSystem {
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const sizes = new Float32Array(count);

  // Deterministic pseudo-random distribution for consistent framing across reloads
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (rand() * 2 - 1) * 11;
    positions[i * 3 + 1] = -4.0 + rand() * 8.4;
    positions[i * 3 + 2] = wallZ + 0.35 + rand() * (4.2 - (wallZ + 0.35));
    phases[i] = rand() * Math.PI * 2;
    sizes[i] = 18 + rand() * 34;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uLightX: { value: 0 },
      uKeyPos: { value: new THREE.Vector3(12, 4.6, 13.5) },
      uWallZ: { value: wallZ },
      uPower: { value: 1 },
      uPixelRatio: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aPhase;
      attribute float aSize;
      uniform float uTime;
      uniform float uLightX;
      uniform vec3 uKeyPos;
      uniform float uWallZ;
      uniform float uPixelRatio;
      varying float vRed;
      varying float vWarm;
      varying float vAlpha;

      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.24 + aPhase) * 0.28;
        p.y += cos(uTime * 0.19 + aPhase * 1.3) * 0.22;
        p.z += sin(uTime * 0.15 + aPhase * 0.7) * 0.18;

        vec4 worldPos = modelMatrix * vec4(p, 1.0);
        vec4 mvPosition = viewMatrix * worldPos;
        gl_Position = projectionMatrix * mvPosition;

        float distCam = max(1.0, -mvPosition.z);
        gl_PointSize = clamp(aSize * uPixelRatio / distCam, 1.0, 14.0);

        float beamDist = abs(worldPos.x - (uLightX + worldPos.y * 0.1));
        float zNearWall = smoothstep(4.6, uWallZ + 0.3, worldPos.z);
        vRed = exp(-beamDist * beamDist * 0.38) * (0.35 + zNearWall * 0.9);

        float keyDist = length(worldPos.xy - uKeyPos.xy * 0.18);
        vWarm = exp(-keyDist * keyDist * 0.045) * 0.24;

        float twinkle = 0.65 + 0.35 * sin(uTime * 1.15 + aPhase * 3.1);
        vAlpha = twinkle * (vRed + vWarm);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uPower;
      varying float vRed;
      varying float vWarm;
      varying float vAlpha;

      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r2 = dot(c, c);
        if (r2 > 0.25) discard;
        float bokeh = pow(max(0.0, 1.0 - r2 * 4.0), 2.2);
        vec3 col = vec3(1.0, 0.16, 0.08) * vRed * 1.5 + vec3(1.0, 0.92, 0.85) * vWarm;
        gl_FragColor = vec4(col * bokeh * uPower * (0.45 + vAlpha * 0.55), bokeh * vAlpha * uPower);
        ${directOutput ? '#include <tonemapping_fragment>\n#include <colorspace_fragment>' : ''}
      }
    `,
  });

  const points = new THREE.Points(geometry, material);
  points.renderOrder = 4;
  return { points, material };
}
