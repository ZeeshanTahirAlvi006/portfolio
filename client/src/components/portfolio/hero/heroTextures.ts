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
        // Keep bottom flush so torso anchors cleanly to the dark floor fade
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
      const contour = Math.pow(Math.max(0, lum), 0.85) * a;
      const combined = Math.min(
        1,
        Math.max(0, (sil * 0.75 + contour * 0.25) * (sil > 0.01 ? 1 : 0))
      );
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

export async function loadWoodTexture(
  woodUrl: string,
  maxAnisotropy = 8
): Promise<THREE.Texture> {
  const tex = await new THREE.TextureLoader().loadAsync(woodUrl);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  return tex;
}
