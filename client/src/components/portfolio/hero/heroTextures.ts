import * as THREE from 'three';
import { yieldToMain } from '@/utils/gpuTier';

export interface PortraitAssets {
  man: THREE.CanvasTexture;
  depth: THREE.CanvasTexture;
  depthData: Float32Array;
  depthWidth: number;
  depthHeight: number;
  aspect: number;
}

export interface WoodPBRTextures {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
  dispose: () => void;
}

export interface StudioEnvironment {
  envMap: THREE.Texture;
  dispose: () => void;
}

export function optimizeCloudinaryPortraitUrl(url: string, maxDim = 1440): string {
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== 'res.cloudinary.com') return url;
    if (/\/image\/upload\/[^/]+\/v\d+\//.test(parsed.pathname)) return url;
    if (!/\/image\/upload\/v\d+\//.test(parsed.pathname)) return url;
    return url.replace(
      '/image/upload/',
      `/image/upload/f_webp,q_auto:good,w_${Math.max(480, Math.round(maxDim))}/`
    );
  } catch {
    return url;
  }
}

export function prefetchImage(src: string): Promise<void> {
  return loadCrossOriginImage(src)
    .then((img) => {
      if (typeof img.decode === 'function') {
        return img.decode().catch(() => undefined);
      }
      return undefined;
    })
    .catch(() => undefined);
}

export function loadCrossOriginImage(
  src: string,
  timeoutMs = 15000
): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    let settled = false;

    const cleanup = () => {
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
        timeoutId = null;
      }
      img.onload = null;
      img.onerror = null;
    };

    let timeoutId: number | null =
      timeoutMs > 0
        ? window.setTimeout(() => {
            if (settled) return;
            settled = true;
            cleanup();
            reject(new Error(`Timed out loading image: ${src}`));
          }, timeoutMs)
        : null;

    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(img);
    };
    img.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(`Failed to load image: ${src}`));
    };
    img.src = src;
  });
}

export function buildCroppedPortraitAndDepth(
  img: HTMLImageElement,
  maxAnisotropy = 4,
  maxDim = 1024
): PortraitAssets {
  const srcW = Math.max(1, img.naturalWidth || img.width);
  const srcH = Math.max(1, img.naturalHeight || img.height);
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const workW = Math.max(1, Math.round(srcW * scale));
  const workH = Math.max(1, Math.round(srcH * scale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = workW;
  workCanvas.height = workH;
  const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });

  let minX = 0;
  let minY = 0;
  let maxX = workW - 1;
  let maxY = workH - 1;

  if (workCtx) {
    workCtx.imageSmoothingEnabled = true;
    workCtx.imageSmoothingQuality = 'high';
    workCtx.drawImage(img, 0, 0, workW, workH);
    try {
      const { data } = workCtx.getImageData(0, 0, workW, workH);
      let foundMinX = workW;
      let foundMinY = workH;
      let foundMaxX = -1;
      let foundMaxY = -1;

      for (let y = 0; y < workH; y++) {
        const rowOffset = y * workW * 4;
        for (let x = 0; x < workW; x++) {
          const alpha = data[rowOffset + x * 4 + 3];
          if (alpha > 16) {
            if (x < foundMinX) foundMinX = x;
            if (x > foundMaxX) foundMaxX = x;
            if (y < foundMinY) foundMinY = y;
            if (y > foundMaxY) foundMaxY = y;
          }
        }
      }

      if (foundMaxX > foundMinX && foundMaxY > foundMinY) {
        const subjectW = foundMaxX - foundMinX + 1;
        const subjectH = foundMaxY - foundMinY + 1;
        const padX = Math.round(subjectW * 0.02);
        const padTop = Math.round(subjectH * 0.02);
        minX = Math.max(0, foundMinX - padX);
        maxX = Math.min(workW - 1, foundMaxX + padX);
        minY = Math.max(0, foundMinY - padTop);
        // Keep bottom flush so torso anchors cleanly to the obsidian floor
        maxY = foundMaxY;
      }
    } catch {
      // Fallback to full image bounds if pixel scan fails
    }
  }

  const cropW = Math.max(1, maxX - minX + 1);
  const cropH = Math.max(1, maxY - minY + 1);

  const manCanvas = document.createElement('canvas');
  manCanvas.width = cropW;
  manCanvas.height = cropH;
  const manCtx = manCanvas.getContext('2d');
  if (manCtx) {
    manCtx.imageSmoothingEnabled = true;
    manCtx.imageSmoothingQuality = 'high';
    manCtx.drawImage(workCanvas, minX, minY, cropW, cropH, 0, 0, cropW, cropH);
  }

  const man = new THREE.CanvasTexture(manCanvas);
  man.colorSpace = THREE.SRGBColorSpace;
  man.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  man.generateMipmaps = false;
  man.minFilter = THREE.LinearFilter;
  man.magFilter = THREE.LinearFilter;
  man.needsUpdate = true;

  // Build enhanced sculptural relief depth map (75% silhouette SDF + 25% luminance contour)
  const dw = maxDim <= 768 ? 128 : 192;
  const dh = Math.max(64, Math.round(dw * (cropH / cropW)));

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = dw;
  maskCanvas.height = dh;
  const maskCtx = maskCanvas.getContext('2d');
  if (maskCtx) {
    maskCtx.drawImage(manCanvas, 0, 0, dw, dh);
    maskCtx.globalCompositeOperation = 'source-in';
    maskCtx.fillStyle = '#ffffff';
    maskCtx.fillRect(0, 0, dw, dh);
    maskCtx.globalCompositeOperation = 'source-over';
  }

  const silCanvas = document.createElement('canvas');
  silCanvas.width = dw;
  silCanvas.height = dh;
  const silCtx = silCanvas.getContext('2d', { willReadFrequently: true });
  if (silCtx) {
    silCtx.fillStyle = '#000000';
    silCtx.fillRect(0, 0, dw, dh);
    const blurPasses: Array<{ blur: string; alpha: number }> = [
      { blur: 'blur(20px)', alpha: 0.45 },
      { blur: 'blur(10px)', alpha: 0.35 },
      { blur: 'blur(4px)', alpha: 0.25 },
    ];
    for (const pass of blurPasses) {
      silCtx.save();
      silCtx.filter = pass.blur;
      silCtx.globalAlpha = pass.alpha;
      silCtx.drawImage(maskCanvas, 0, 0);
      silCtx.restore();
    }
    silCtx.globalCompositeOperation = 'destination-in';
    silCtx.drawImage(maskCanvas, 0, 0);
    silCtx.globalCompositeOperation = 'destination-over';
    silCtx.fillStyle = '#000000';
    silCtx.fillRect(0, 0, dw, dh);
    silCtx.globalCompositeOperation = 'source-over';
  }

  // Softly blurred luminance map for facial brow/nose/cheek/glasses relief
  const lumCanvas = document.createElement('canvas');
  lumCanvas.width = dw;
  lumCanvas.height = dh;
  const lumCtx = lumCanvas.getContext('2d', { willReadFrequently: true });
  if (lumCtx) {
    lumCtx.fillStyle = '#000000';
    lumCtx.fillRect(0, 0, dw, dh);
    lumCtx.save();
    lumCtx.filter = 'blur(5px)';
    lumCtx.drawImage(manCanvas, 0, 0, dw, dh);
    lumCtx.restore();
    lumCtx.globalCompositeOperation = 'destination-in';
    lumCtx.drawImage(maskCanvas, 0, 0);
    lumCtx.globalCompositeOperation = 'source-over';
  }

  const depthCanvas = document.createElement('canvas');
  depthCanvas.width = dw;
  depthCanvas.height = dh;
  const depthCtx = depthCanvas.getContext('2d', { willReadFrequently: true });
  const depthData = new Float32Array(dw * dh);

  if (depthCtx && silCtx && lumCtx) {
    const silPixels = silCtx.getImageData(0, 0, dw, dh).data;
    const lumPixels = lumCtx.getImageData(0, 0, dw, dh).data;
    const out = depthCtx.createImageData(dw, dh);
    const outData = out.data;

    for (let i = 0; i < dw * dh; i++) {
      const o = i * 4;
      const sil = silPixels[o] / 255;
      const a = lumPixels[o + 3] / 255;
      const lum =
        (0.299 * lumPixels[o] +
          0.587 * lumPixels[o + 1] +
          0.114 * lumPixels[o + 2]) /
        255;
      // Emphasize sculptural facial planes while keeping dark hair inside silhouette raised
      const contour = Math.pow(Math.max(0, lum), 0.85) * a;
      const combined = Math.min(1, Math.max(0, (sil * 0.75 + contour * 0.25) * (sil > 0.01 ? 1 : 0)));
      depthData[i] = combined;
      const byte = Math.round(combined * 255);
      outData[o] = byte;
      outData[o + 1] = byte;
      outData[o + 2] = byte;
      outData[o + 3] = 255;
    }

    depthCtx.putImageData(out, 0, 0);
  }

  const depth = new THREE.CanvasTexture(depthCanvas);
  depth.needsUpdate = true;

  return {
    man,
    depth,
    depthData,
    depthWidth: dw,
    depthHeight: dh,
    aspect: cropW / cropH,
  };
}

export async function loadPortraitAndDepth(
  avatarUrl?: string | null,
  maxAnisotropy = 4,
  maxDim = 1024,
  strict = true
): Promise<PortraitAssets | null> {
  const trimmed = avatarUrl?.trim();
  if (!trimmed) return null;
  try {
    const optimized = optimizeCloudinaryPortraitUrl(trimmed, maxDim);
    const img = await loadCrossOriginImage(optimized);
    await yieldToMain();
    return buildCroppedPortraitAndDepth(img, maxAnisotropy, maxDim);
  } catch (err) {
    if (strict) {
      throw err instanceof Error ? err : new Error('Portrait image failed to load');
    }
    return null;
  }
}

export const WOOD_ATLAS_STRIPS = 8;

interface PlankProfile {
  ringFreq: number;
  ringPhase: number;
  warpAmp: number;
  poreThreshold: number;
  knotU: number;
  knotV: number;
  knotR: number;
  tone: number;
  warmth: number;
  roughBias: number;
  seed: number;
}

const PLANK_PROFILES: readonly PlankProfile[] = [
  { ringFreq: 3.1, ringPhase: 0.12, warpAmp: 0.68, poreThreshold: 0.56, knotU: 0.36, knotV: 0.28, knotR: 0.11, tone: 0.94, warmth: 0.04, roughBias: 0.02, seed: 11.3 },
  { ringFreq: 4.6, ringPhase: 0.45, warpAmp: 0.42, poreThreshold: 0.6, knotU: 0.5, knotV: 0.5, knotR: 0.0, tone: 1.09, warmth: 0.06, roughBias: -0.05, seed: 23.7 },
  { ringFreq: 2.8, ringPhase: 0.78, warpAmp: 0.82, poreThreshold: 0.53, knotU: 0.68, knotV: 0.66, knotR: 0.13, tone: 0.83, warmth: -0.05, roughBias: 0.06, seed: 37.1 },
  { ringFreq: 5.1, ringPhase: 0.31, warpAmp: 0.37, poreThreshold: 0.58, knotU: 0.5, knotV: 0.5, knotR: 0.0, tone: 1.02, warmth: 0.01, roughBias: -0.02, seed: 53.9 },
  { ringFreq: 3.6, ringPhase: 0.63, warpAmp: 0.74, poreThreshold: 0.54, knotU: 0.29, knotV: 0.74, knotR: 0.09, tone: 0.89, warmth: -0.03, roughBias: 0.05, seed: 67.3 },
  { ringFreq: 4.2, ringPhase: 0.05, warpAmp: 0.51, poreThreshold: 0.61, knotU: 0.5, knotV: 0.5, knotR: 0.0, tone: 1.14, warmth: 0.07, roughBias: -0.06, seed: 83.5 },
  { ringFreq: 2.6, ringPhase: 0.52, warpAmp: 0.85, poreThreshold: 0.55, knotU: 0.62, knotV: 0.19, knotR: 0.1, tone: 0.8, warmth: -0.06, roughBias: 0.07, seed: 97.7 },
  { ringFreq: 4.8, ringPhase: 0.89, warpAmp: 0.46, poreThreshold: 0.57, knotU: 0.5, knotV: 0.5, knotR: 0.0, tone: 1.05, warmth: 0.03, roughBias: -0.01, seed: 113.1 },
];

export async function loadWoodPBRTextures(
  woodUrl: string,
  maxAnisotropy = 8,
  targetSize = 1024
): Promise<WoodPBRTextures> {
  const img = await loadCrossOriginImage(woodUrl);
  const w = targetSize;
  const h = targetSize;
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));

  // Extract photo luminance as a subtle (~22%) organic analog blend using mirrored Y
  const photoCanvas = document.createElement('canvas');
  photoCanvas.width = w;
  photoCanvas.height = h;
  const photoCtx = photoCanvas.getContext('2d', { willReadFrequently: true });
  if (!photoCtx) {
    throw new Error('Could not acquire 2D canvas context for wood PBR generation');
  }
  photoCtx.drawImage(img, 0, 0, w, h);
  const photoData = photoCtx.getImageData(0, 0, w, h).data;
  const photoLum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    photoLum[i] =
      (0.299 * photoData[o] + 0.587 * photoData[o + 1] + 0.114 * photoData[o + 2]) /
      255;
  }

  // Vertically seamless 2D value noise (integer Y wraps modulo periodY)
  const hash2D = (ix: number, iy: number, seed: number): number => {
    const n = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453123;
    return n - Math.floor(n);
  };
  const tileNoise2D = (x: number, y: number, periodY: number, seed: number): number => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const iy0 = ((iy % periodY) + periodY) % periodY;
    const iy1 = ((iy + 1) % periodY + periodY) % periodY;
    const a = hash2D(ix, iy0, seed);
    const b = hash2D(ix + 1, iy0, seed);
    const c = hash2D(ix, iy1, seed);
    const d = hash2D(ix + 1, iy1, seed);
    const v = a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
    return v * 2 - 1;
  };

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const colorCtx = colorCanvas.getContext('2d')!;
  const colorImg = colorCtx.createImageData(w, h);
  const cData = colorImg.data;

  const totalPx = w * h;
  const heightField = new Float32Array(totalPx);
  const poreField = new Float32Array(totalPx);
  const knotField = new Float32Array(totalPx);
  const ridgeField = new Float32Array(totalPx);
  const stripIndexField = new Uint8Array(totalPx);

  const stripW = w / WOOD_ATLAS_STRIPS;

  for (let y = 0; y < h; y++) {
    const vLocal = y / h;
    // Mirrored vertical lookup into wood.jpg removes any top/bottom tile seam
    const mirroredY = Math.min(h - 1, Math.round((1 - Math.abs(vLocal * 2 - 1)) * (h - 1)));
    const photoRowOffset = mirroredY * w;

    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const o = idx * 4;
      const s = Math.min(WOOD_ATLAS_STRIPS - 1, Math.floor(x / stripW));
      const p = PLANK_PROFILES[s];
      stripIndexField[idx] = s;

      const uLocal = THREE.MathUtils.clamp((x - s * stripW) / stripW, 0, 1);

      // Knot coordinate deflection (toroidal Y delta so knots wrap seamlessly)
      let knotDeflect = 0;
      let knotCore = 0;
      if (p.knotR > 0) {
        let dy = vLocal - p.knotV;
        if (dy > 0.5) dy -= 1;
        if (dy < -0.5) dy += 1;
        const dx = uLocal - p.knotU;
        const scaledDy = dy * 2.15;
        const dist = Math.sqrt(dx * dx + scaledDy * scaledDy);
        const reach = p.knotR * 3.1;
        if (dist < reach) {
          const influence = 1 - THREE.MathUtils.smoothstep(dist, 0, reach);
          knotDeflect = Math.sign(dx || 1) * influence * influence * 0.42;
          knotCore = 1 - THREE.MathUtils.smoothstep(dist, p.knotR * 0.22, p.knotR * 0.96);
        }
      }

      // 2-octave seamless fBM warp driving cathedral growth rings
      const warp =
        (tileNoise2D(uLocal * 2.8, vLocal * 2.0, 2, p.seed) * 0.65 +
          tileNoise2D(uLocal * 6.0, vLocal * 4.0, 4, p.seed + 7.9) * 0.35) *
        p.warpAmp;
      const ringCoord = (uLocal - 0.5) * 1.15 + knotDeflect;
      const ringWave = Math.sin((ringCoord * p.ringFreq + warp + p.ringPhase) * Math.PI * 2);
      // 1.0 on raised dense latewood ridges, 0.0 in softer earlywood bands
      const latewood = 1 - Math.pow(0.5 + 0.5 * ringWave, 0.68);
      const rings = latewood * 2 - 1;

      // 2-octave fine vertically stretched wood fibers
      const fibers =
        tileNoise2D(uLocal * 44.0, vLocal * 12.0, 12, p.seed + 19.3) * 0.62 +
        tileNoise2D(uLocal * 98.0, vLocal * 24.0, 24, p.seed + 31.7) * 0.38;

      // Open-grain wood pores / vessels thresholded into sharp recessed micro-grooves
      const poreRaw =
        (tileNoise2D(uLocal * 66.0, vLocal * 36.0, 36, p.seed + 43.1) * 0.5 + 0.5) * 0.65 +
        (tileNoise2D(uLocal * 116.0, vLocal * 64.0, 64, p.seed + 59.3) * 0.5 + 0.5) * 0.35;
      const pores = THREE.MathUtils.smoothstep(
        poreRaw,
        p.poreThreshold,
        p.poreThreshold + 0.22
      );

      // Cross-grain medullary rays / rough-sawn planer chatter
      const chatter = tileNoise2D(uLocal * 3.8, vLocal * 96.0, 96, p.seed + 71.9);

      // ~22% organic photo macro variation without JPEG sharpness issues
      const photoL = photoLum[photoRowOffset + x];
      const photoDelta = photoL - 0.5;

      const hRaw =
        rings * 0.42 +
        fibers * 0.26 -
        pores * 0.48 +
        chatter * 0.12 -
        knotCore * 0.36 +
        photoDelta * 0.16;

      heightField[idx] = hRaw;
      poreField[idx] = pores;
      knotField[idx] = knotCore;
      ridgeField[idx] = latewood;

      // Rich dark architectural walnut / smoked-oak albedo
      const edgeDist = Math.min(uLocal, 1 - uLocal);
      const bevelWear = 1 + (1 - THREE.MathUtils.smoothstep(edgeDist, 0.0, 0.055)) * 0.09;
      const shade = THREE.MathUtils.clamp(
        p.tone *
          bevelWear *
          (0.86 + latewood * 0.26 + fibers * 0.11 + chatter * 0.04 + photoDelta * 0.22) *
          (1 - pores * 0.52) *
          (1 - knotCore * 0.56),
        0.18,
        1.32
      );

      // Warm walnut base with per-strip warmth drift
      const baseR = 136 * (1 + p.warmth);
      const baseG = 109 * (1 + p.warmth * 0.35);
      const baseB = 91 * (1 - p.warmth * 0.7);
      cData[o] = THREE.MathUtils.clamp(Math.round(baseR * shade), 0, 255);
      cData[o + 1] = THREE.MathUtils.clamp(Math.round(baseG * shade), 0, 255);
      cData[o + 2] = THREE.MathUtils.clamp(Math.round(baseB * shade), 0, 255);
      cData[o + 3] = 255;
    }
  }

  // Yield to the main thread before Sobel/roughness/AO pass so low-tier devices never stutter
  await yieldToMain();

  // Sobel height-to-normal map (tangent space, wrapped Y & strip-clamped X)
  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = w;
  normalCanvas.height = h;
  const normalCtx = normalCanvas.getContext('2d')!;
  const normalImg = normalCtx.createImageData(w, h);
  const nData = normalImg.data;
  const normalStrength = 3.2;

  // Roughness map: tactile raw-timber range (0.46 satin ridges to 0.98 matte pores/knots)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(w, h);
  const rData = roughImg.data;

  // AO map: deep crevice occlusion from pores, knots, grain grooves, and 8-strip bevel edges
  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = w;
  aoCanvas.height = h;
  const aoCtx = aoCanvas.getContext('2d')!;
  const aoImg = aoCtx.createImageData(w, h);
  const aData = aoImg.data;

  const sampleHeight = (x: number, y: number, minX: number, maxX: number): number => {
    const cx = x < minX ? minX : x > maxX ? maxX : x;
    const cy = ((y % h) + h) % h;
    return heightField[cy * w + cx];
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const o = idx * 4;
      const s = stripIndexField[idx];
      const p = PLANK_PROFILES[s];
      const minX = Math.floor(s * stripW);
      const maxX = Math.min(w - 1, Math.floor((s + 1) * stripW) - 1);

      const tl = sampleHeight(x - 1, y - 1, minX, maxX);
      const t = sampleHeight(x, y - 1, minX, maxX);
      const tr = sampleHeight(x + 1, y - 1, minX, maxX);
      const ml = sampleHeight(x - 1, y, minX, maxX);
      const mr = sampleHeight(x + 1, y, minX, maxX);
      const bl = sampleHeight(x - 1, y + 1, minX, maxX);
      const b = sampleHeight(x, y + 1, minX, maxX);
      const br = sampleHeight(x + 1, y + 1, minX, maxX);

      const dX = THREE.MathUtils.clamp((tr + 2 * mr + br) - (tl + 2 * ml + bl), -1.6, 1.6);
      const dY = THREE.MathUtils.clamp((bl + 2 * b + br) - (tl + 2 * t + tr), -1.6, 1.6);

      let nx = -dX * normalStrength;
      let ny = dY * normalStrength;
      let nz = 1.0;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      nData[o] = Math.round((nx * 0.5 + 0.5) * 255);
      nData[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nData[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nData[o + 3] = 255;

      const pores = poreField[idx];
      const knotCore = knotField[idx];
      const latewood = ridgeField[idx];
      const hNorm = THREE.MathUtils.clamp(heightField[idx] * 0.55 + 0.5, 0, 1);

      // Matte pores/knots/earlywood grooves (0.86–0.98) vs dry satin latewood ridges (0.46–0.64)
      const rVal = THREE.MathUtils.clamp(
        0.88 - latewood * 0.34 - hNorm * 0.08 + pores * 0.24 + knotCore * 0.16 + p.roughBias,
        0.46,
        0.98
      );
      const rByte = Math.round(rVal * 255);
      rData[o] = rByte;
      rData[o + 1] = rByte;
      rData[o + 2] = rByte;
      rData[o + 3] = 255;

      // Deep crevice & 8-strip bevel border AO (0.28..1.0)
      const uLocal = THREE.MathUtils.clamp((x - s * stripW) / stripW, 0, 1);
      const edgeDist = Math.min(uLocal, 1 - uLocal);
      const borderAO = THREE.MathUtils.smoothstep(edgeDist, 0.0, 0.14);
      const grainAO = 0.56 + hNorm * 0.44;
      const aoVal = THREE.MathUtils.clamp(
        grainAO * (1 - pores * 0.42) * (1 - knotCore * 0.35) * (0.58 + borderAO * 0.42),
        0.28,
        1.0
      );
      const aByte = Math.round(aoVal * 255);
      aData[o] = aByte;
      aData[o + 1] = aByte;
      aData[o + 2] = aByte;
      aData[o + 3] = 255;
    }
  }

  colorCtx.putImageData(colorImg, 0, 0);
  normalCtx.putImageData(normalImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  aoCtx.putImageData(aoImg, 0, 0);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = aniso;
  map.needsUpdate = true;

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.wrapS = THREE.ClampToEdgeWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.anisotropy = aniso;
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = aniso;
  roughnessMap.needsUpdate = true;

  const aoMap = new THREE.CanvasTexture(aoCanvas);
  aoMap.wrapS = THREE.ClampToEdgeWrapping;
  aoMap.wrapT = THREE.RepeatWrapping;
  aoMap.anisotropy = aniso;
  aoMap.needsUpdate = true;

  return {
    map,
    normalMap,
    roughnessMap,
    aoMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
      aoMap.dispose();
    },
  };
}

export function createStudioEnvironment(
  renderer: THREE.WebGLRenderer
): StudioEnvironment {
  const envScene = new THREE.Scene();
  const tempGeos: THREE.BufferGeometry[] = [];
  const tempMats: THREE.Material[] = [];

  const track = <G extends THREE.BufferGeometry, M extends THREE.Material>(
    geo: G,
    mat: M
  ) => {
    tempGeos.push(geo);
    tempMats.push(mat);
    return new THREE.Mesh(geo, mat);
  };

  // Dark architectural studio enclosure
  const room = track(
    new THREE.BoxGeometry(36, 24, 30),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x0b0707),
      side: THREE.BackSide,
    })
  );
  envScene.add(room);

  // Subtle dark slate floor bounce
  const floorBounce = track(
    new THREE.PlaneGeometry(36, 30),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x160b0b),
    })
  );
  floorBounce.rotation.x = -Math.PI / 2;
  floorBounce.position.y = -11.8;
  envScene.add(floorBounce);

  const addPanel = (
    w: number,
    h: number,
    hex: number,
    intensity: number,
    pos: [number, number, number],
    lookAt: [number, number, number] = [0, 0, 0]
  ) => {
    const col = new THREE.Color(hex).multiplyScalar(intensity);
    const panel = track(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide })
    );
    panel.position.set(pos[0], pos[1], pos[2]);
    panel.lookAt(lookAt[0], lookAt[1], lookAt[2]);
    envScene.add(panel);
  };

  // Soft dark-luxury HDR panels so rotating glass slats never flash white
  addPanel(14, 7, 0xfff2e6, 0.7, [2, 9, 4]);
  // Warm-white primary key light strip
  addPanel(5, 14, 0xfff4ec, 0.9, [11, 4, 9]);
  // Secondary soft fill reflector card
  addPanel(6, 10, 0xf7dcd0, 0.2, [9, -2, 12]);
  // Cool steel-indigo rim strip
  addPanel(4, 14, 0x7ea4e8, 0.45, [-12, 5, 6]);
  // Deep crimson vertical light bar directly behind subject
  addPanel(2.6, 18, 0xff2210, 1.1, [0, 0, -10]);
  // Subtle wide crimson wall glow halo
  addPanel(8, 16, 0x991208, 0.35, [0, 0, -10.5]);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(envScene, 0.04);

  for (const geo of tempGeos) geo.dispose();
  for (const mat of tempMats) mat.dispose();
  pmrem.dispose();

  return {
    envMap: rt.texture,
    dispose: () => rt.dispose(),
  };
}
