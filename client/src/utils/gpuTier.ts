export type QualityTier = 'low' | 'medium' | 'high';

export interface QualityProfile {
  tier: QualityTier;
  introMaxDpr: number;
  heroMaxDpr: number;
  targetFps: number;
  idleFps: number;
  shadowMapSize: number;
  shadowUpdateInterval: number;
  usePlanarReflector: boolean;
  reflectorSize: number;
  volumetricSteps: number;
  useComposer: boolean;
  composerSamples: number;
  useCaustics: boolean;
  useStudioEnv: boolean;
  portraitMaxDim: number;
  portraitSegs: readonly [number, number];
  woodTexSize: number;
  slatCount: number;
  dustCount: number;
  singleWebglContext: boolean;
}

const PROFILES: Readonly<Record<QualityTier, QualityProfile>> = {
  low: {
    tier: 'low',
    introMaxDpr: 1.0,
    heroMaxDpr: 1.0,
    targetFps: 45,
    idleFps: 20,
    shadowMapSize: 512,
    shadowUpdateInterval: 3,
    usePlanarReflector: false,
    reflectorSize: 0,
    volumetricSteps: 0,
    useComposer: false,
    composerSamples: 0,
    useCaustics: false,
    useStudioEnv: false,
    portraitMaxDim: 768,
    portraitSegs: [48, 36],
    woodTexSize: 256,
    slatCount: 80,
    dustCount: 16,
    singleWebglContext: true,
  },
  medium: {
    tier: 'medium',
    introMaxDpr: 1.2,
    heroMaxDpr: 1.35,
    targetFps: 60,
    idleFps: 24,
    shadowMapSize: 1024,
    shadowUpdateInterval: 2,
    usePlanarReflector: false,
    reflectorSize: 0,
    volumetricSteps: 0,
    useComposer: false,
    composerSamples: 0,
    useCaustics: false,
    useStudioEnv: true,
    portraitMaxDim: 1024,
    portraitSegs: [72, 54],
    woodTexSize: 384,
    slatCount: 80,
    dustCount: 28,
    singleWebglContext: false,
  },
  high: {
    tier: 'high',
    introMaxDpr: 1.4,
    heroMaxDpr: 1.6,
    targetFps: 60,
    idleFps: 30,
    shadowMapSize: 1536,
    shadowUpdateInterval: 1,
    usePlanarReflector: true,
    reflectorSize: 320,
    volumetricSteps: 10,
    useComposer: true,
    composerSamples: 2,
    useCaustics: true,
    useStudioEnv: true,
    portraitMaxDim: 1440,
    portraitSegs: [104, 78],
    woodTexSize: 512,
    slatCount: 80,
    dustCount: 42,
    singleWebglContext: false,
  },
};

interface NavigatorHints extends Navigator {
  deviceMemory?: number;
  connection?: {
    saveData?: boolean;
    effectiveType?: string;
  };
}

let cachedTier: QualityTier | null = null;
let cachedFromGl = false;

export function detectQualityTier(
  gl?: WebGLRenderingContext | WebGL2RenderingContext | null
): QualityTier {
  if (cachedTier && (cachedFromGl || !gl)) {
    return cachedTier;
  }

  // Conservative default: integrated/unknown GPUs start at 'medium' unless discrete hardware is confirmed
  let tier: QualityTier = 'medium';
  const nav = (typeof navigator !== 'undefined' ? navigator : undefined) as
    | NavigatorHints
    | undefined;

  const mem = nav?.deviceMemory;
  const cores = nav?.hardwareConcurrency;
  const isSmallTouch =
    typeof window !== 'undefined' &&
    window.innerWidth < 768 &&
    window.matchMedia?.('(pointer: coarse)').matches;

  if (
    nav?.connection?.saveData ||
    (typeof mem === 'number' && mem <= 4) ||
    (typeof cores === 'number' && cores <= 4) ||
    isSmallTouch
  ) {
    tier = 'low';
  }

  if (gl) {
    try {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) {
        const rendererStr = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
        if (/SwiftShader|llvmpipe|Microsoft Basic|Software|Mesa OffScreen/i.test(rendererStr)) {
          tier = 'low';
        } else if (
          /Intel.*(HD|UHD)|Radeon\(TM\)\s*Graphics|Vega|PowerVR|Adreno|Mali/i.test(rendererStr)
        ) {
          tier = /Intel.*Iris/i.test(rendererStr) ? 'medium' : 'low';
        } else if (/Apple M[1-9]\b(?!.*(Pro|Max|Ultra))/i.test(rendererStr)) {
          tier = 'medium';
        } else if (
          /(RTX|GTX|Radeon RX|Quadro|Apple M[1-9]\s*(Pro|Max|Ultra))/i.test(rendererStr) &&
          !nav?.connection?.saveData &&
          !isSmallTouch &&
          (typeof cores !== 'number' || cores >= 8) &&
          (typeof mem !== 'number' || mem >= 8)
        ) {
          tier = 'high';
        }
      }
    } catch {
      // Ignore blocked debug renderer extensions
    }
    cachedTier = tier;
    cachedFromGl = true;
  } else if (!cachedTier) {
    cachedTier = tier;
  }

  return tier;
}

export function getQualityProfile(
  gl?: WebGLRenderingContext | WebGL2RenderingContext | null
): QualityProfile {
  return PROFILES[detectQualityTier(gl)];
}

export function yieldToMain(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}

export interface FpsWatchdog {
  sample: (frameMs: number) => void;
  reset: () => void;
}

export function createFpsWatchdog(
  onDowngrade: () => void,
  thresholdMs = 30,
  sampleCount = 30
): FpsWatchdog {
  let totalMs = 0;
  let count = 0;
  let fired = false;

  return {
    sample(frameMs: number) {
      if (fired || frameMs <= 0 || frameMs > 250) return;
      totalMs += frameMs;
      count++;
      if (count >= sampleCount) {
        const avg = totalMs / count;
        totalMs = 0;
        count = 0;
        if (avg > thresholdMs) {
          fired = true;
          onDowngrade();
        }
      }
    },
    reset() {
      totalMs = 0;
      count = 0;
      fired = false;
    },
  };
}
