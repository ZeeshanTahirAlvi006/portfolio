import * as THREE from 'three';

export const SLAT_WIDTH = 0.53;
export const SLAT_HEIGHT = 17;
export const SLAT_DEPTH = 0.24;

export function createWoodSlatGeometry(
  stripIndex: number,
  flipped: boolean,
  vOffset: number
): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(SLAT_WIDTH, SLAT_HEIGHT, SLAT_DEPTH);
  const uv = geo.attributes.uv;

  for (let j = 0; j < uv.count; j++) {
    let u = uv.getX(j);
    const v = uv.getY(j) * 0.7 + vOffset;
    if (flipped) u = 1 - u;
    uv.setXY(j, (stripIndex + 0.06 + u * 0.88) / 6, v);
  }
  uv.needsUpdate = true;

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
