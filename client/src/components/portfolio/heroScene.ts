import * as THREE from 'three';
import woodUrl from '@/assets/hero/wood.jpg';
import { createFpsWatchdog, getQualityProfile, yieldToMain } from '@/utils/gpuTier';
import {
  loadPortraitAndDepth,
  loadWoodTexture,
  optimizeCloudinaryPortraitUrl,
  prefetchImage,
} from './hero/heroTextures';
import {
  createDisplacedPortraitGeometry,
  createWoodSlatGeometry,
} from './hero/heroGeometry';
import { createGlowMaterial, createPortraitMaterial } from './hero/heroShaders';

export interface StartHeroOptions {
  pausedRef?: { current: boolean };
  initialElapsed?: number;
  strictPortrait?: boolean;
  onReady?: () => void;
}

interface SlatRecord {
  x: number;
  jitter: number;
  mesh: THREE.InstancedMesh;
  slotIndex: number;
}

/** Warms wood + optimized portrait images in browser cache without creating a WebGL context. */
export function prefetchHeroAssets(avatarUrl?: string | null): void {
  const profile = getQualityProfile();
  void prefetchImage(woodUrl);
  const trimmed = avatarUrl?.trim();
  if (trimmed) {
    void prefetchImage(optimizeCloudinaryPortraitUrl(trimmed, profile.portraitMaxDim));
  }
}

/* Starts the lightweight interactive hero 3D scene on a <canvas>. Abort the signal to stop it and free the GPU. */
export async function startHero(
  canvas: HTMLCanvasElement,
  avatarUrl?: string | null,
  signal?: AbortSignal,
  options?: StartHeroOptions
): Promise<void> {
  const still = window.matchMedia('(prefers-reduced-motion:reduce)').matches;
  const pausedRef = options?.pausedRef;
  const initialElapsed = options?.initialElapsed ?? 0;

  let R: THREE.WebGLRenderer;
  try {
    R = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'default',
    });
  } catch (err) {
    throw new Error(
      err instanceof Error ? err.message : 'WebGL context could not be initialized'
    );
  }

  const gl = R.getContext();
  if (!gl) {
    R.dispose();
    throw new Error('WebGL context unavailable');
  }

  const profile = getQualityProfile(gl);
  const useShadows = profile.shadowMapSize > 0;

  R.setClearColor(0x080606, 1);
  R.shadowMap.enabled = useShadows;
  R.shadowMap.autoUpdate = false;
  R.shadowMap.type = THREE.PCFShadowMap;
  R.toneMapping = THREE.ACESFilmicToneMapping;
  R.toneMappingExposure = 1.0;

  const maxAnisotropy = Math.min(8, R.capabilities.getMaxAnisotropy());

  const scene = new THREE.Scene();
  // At z = 0 the camera sees exactly 10 units of vertical height
  const cam = new THREE.PerspectiveCamera(
    (2 * Math.atan(5 / 20) * 180) / Math.PI,
    1,
    0.1,
    60
  );

  const [portrait, wood] = await Promise.all([
    loadPortraitAndDepth(
      avatarUrl,
      maxAnisotropy,
      profile.portraitMaxDim,
      options?.strictPortrait ?? true
    ),
    loadWoodTexture(woodUrl, maxAnisotropy),
  ]);

  if (signal?.aborted) {
    portrait?.man.dispose();
    portrait?.depth.dispose();
    wood.dispose();
    R.dispose();
    return;
  }

  await yieldToMain();
  if (signal?.aborted) {
    portrait?.man.dispose();
    portrait?.depth.dispose();
    wood.dispose();
    R.dispose();
    return;
  }

  /* ── Slatted Wood Wall (80 uniform wood slats batched into 12 InstancedMeshes) ── */
  const PITCH = 0.62;
  const N = profile.slatCount;
  const WALL = -2.1;

  const slatMat = new THREE.MeshStandardMaterial({
    map: wood,
    bumpMap: wood,
    bumpScale: 0.8,
    roughness: 0.62,
    metalness: 0,
  });

  const buckets: number[][] = Array.from({ length: 12 }, () => []);
  for (let i = 0; i < N; i++) {
    const strip = (i * 5 + (i >> 2)) % 6;
    const flip = i % 2;
    buckets[strip * 2 + flip].push(i);
  }

  const instancedSlats: THREE.InstancedMesh[] = [];
  const slatRecords: SlatRecord[] = [];

  for (let bucket = 0; bucket < 12; bucket++) {
    const indices = buckets[bucket];
    if (indices.length === 0) continue;

    const strip = Math.floor(bucket / 2);
    const flipped = bucket % 2 === 1;
    const vOffset = (bucket * 0.37) % 0.3;
    const geo = createWoodSlatGeometry(strip, flipped, vOffset);
    const mesh = new THREE.InstancedMesh(geo, slatMat, indices.length);
    mesh.castShadow = useShadows;
    mesh.receiveShadow = useShadows;
    // Instances span far outside the origin geometry bounding sphere
    mesh.frustumCulled = false;
    scene.add(mesh);
    instancedSlats.push(mesh);

    for (let slot = 0; slot < indices.length; slot++) {
      const i = indices[slot];
      slatRecords.push({
        x: (i - N / 2 + 0.5) * PITCH,
        jitter: Math.sin(i * 12.9898) * 0.5,
        mesh,
        slotIndex: slot,
      });
    }
  }

  /* ── Interactive Crimson Glow Seen Through the Gaps ── */
  const glowMaterial = createGlowMaterial();
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(60, 22), glowMaterial);
  glow.position.z = WALL - 1.5;
  scene.add(glow);

  const reds = [-3.6, 0, 3.6].map((y) => {
    const l = new THREE.PointLight(0xff2412, 60, 9, 1.6);
    l.position.set(0, y, WALL - 0.95);
    scene.add(l);
    return l;
  });

  /* ── Key Light: casts his silhouette shadow to the left ── */
  const key = new THREE.SpotLight(0xfff4ec, 820, 60, 0.34, 1, 1.75);
  key.castShadow = useShadows;
  if (useShadows) {
    key.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
    key.shadow.radius = 4;
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.03;
    key.shadow.camera.near = 6;
    key.shadow.camera.far = 40;
  }
  scene.add(key, key.target, new THREE.AmbientLight(0xffeee6, 0.16));

  /* ── Portrait Relief Mesh (+ invisible shadow twin) ── */
  const MH = 7.4;
  const MW = MH * (portrait?.aspect ?? 1440 / 1090);
  let pm: THREE.ShaderMaterial | null = null;
  let him: THREE.Mesh | null = null;

  if (portrait) {
    const pg = createDisplacedPortraitGeometry(
      MW,
      MH,
      portrait.depthData,
      portrait.depthWidth,
      portrait.depthHeight,
      0.95,
      profile.portraitSegs[0],
      profile.portraitSegs[1]
    );
    pm = createPortraitMaterial(portrait.man, portrait.depth);
    him = new THREE.Mesh(pg, pm);
    him.renderOrder = 2;

    if (useShadows) {
      const cut = new THREE.Mesh(
        pg,
        new THREE.MeshBasicMaterial({
          map: portrait.man,
          alphaTest: 0.5,
          side: THREE.DoubleSide,
          colorWrite: false,
          depthWrite: false,
        })
      );
      cut.castShadow = true;
      him.add(cut);
    }
    scene.add(him);
  }

  let currentMaxDpr = profile.heroMaxDpr;
  let activeFrameInterval = 1000 / profile.targetFps;
  const idleFrameInterval = 1000 / profile.idleFps;
  let lastRenderMs = 0;

  let vw = 10;
  let tall = false;
  let home = 0;
  let manX = 0;
  let manS = 1;

  function size() {
    const w = Math.max(1, canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, canvas.clientHeight || window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, currentMaxDpr);
    R.setPixelRatio(dpr);
    R.setSize(w, h, false);

    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    vw = (10 * w) / h;
    tall = w <= 820 || w <= h;

    let manY: number;
    if (tall) {
      manS = Math.min(0.86, (vw * 1.15) / MW, 6.4 / MH);
      manX = -vw * 0.02;
      manY = 1.05;
      home = manX + vw * 0.24;
    } else {
      manS = Math.min(1.06, (vw * 0.62) / MW);
      manX = -vw * 0.5 + Math.max(vw * 0.25, MW * manS * 0.44);
      manY = -5 + (MH * manS) / 2 - 0.15;
      home = vw * 0.045;
    }

    if (him) {
      him.scale.setScalar(manS);
      him.position.set(manX, manY, 0);
    }

    key.position.set(manX + 15, 4.6, 13.5);
    key.target.position.set(manX - 1.6, manY + 0.9, WALL);
    key.target.updateMatrixWorld();
    if (useShadows) {
      key.shadow.camera.updateProjectionMatrix();
    }
  }
  size();

  let aim: number | null = null;
  let lastPointer = 0;
  let px = 0;
  let py = 0;
  let tx = 0;
  let ty = 0;

  const move = (e: PointerEvent) => {
    const b = canvas.getBoundingClientRect();
    if (b.width <= 0 || b.height <= 0) return;
    tx = ((e.clientX - b.left) / b.width) * 2 - 1;
    ty = 1 - ((e.clientY - b.top) / b.height) * 2;
    aim = tx * (vw / 2) * 1.1;
    lastPointer = performance.now();
  };
  window.addEventListener('pointermove', move, { passive: true });
  window.addEventListener('pointerdown', move, { passive: true });

  const ease = (v: number) => {
    v = Math.min(1, Math.max(0, v));
    return 1 - Math.pow(1 - v, 4);
  };

  let lx = initialElapsed > 0 ? home : -vw * 0.6;
  let frameCount = 0;
  let isInView = true;
  let contextLost = false;
  let shadowActive = useShadows;
  let wasPaused = false;
  const dummy = new THREE.Object3D();

  const watchdog = createFpsWatchdog(() => {
    currentMaxDpr = Math.max(0.85, currentMaxDpr - 0.25);
    activeFrameInterval = 1000 / 30;
    if (shadowActive) {
      shadowActive = false;
      R.shadowMap.enabled = false;
      key.castShadow = false;
    }
    size();
  });

  function renderStep(T: number, dt: number, nowMs: number) {
    if (aim !== null && nowMs - lastPointer > 3500) {
      aim = null;
      tx = 0;
      ty = 0;
    }

    // Idle: light drifts from his profile to behind the name and back
    const goal =
      aim ??
      home +
        (still
          ? 0
          : (tall ? vw * 0.1 : vw * 0.13) *
            (1 - Math.cos((T - 2) * 0.42)) *
            (T > 2 ? 1 : 0));

    const k = 1 - Math.exp(-dt * (T < 2.4 ? 1.9 : 3.2));
    lx = still ? goal : lx + (goal - lx) * k;
    const q = 1 - Math.exp(-dt * 2.8);
    px += (tx - px) * q;
    py += (ty - py) * q;

    const on = ease(T / 1.6);

    for (const s of slatRecords) {
      const d = s.x - lx;
      const wake = Math.exp(-d * d * 0.16);
      const a = ease((T - 0.15 - Math.abs(s.x + vw * 0.5) * 0.055) / 1.5);
      dummy.position.set(s.x, 0, WALL + wake * 0.32 + s.jitter * 0.1);
      dummy.rotation.set(
        0,
        (1 - a) * 1.45 +
          a *
            (0.1 +
              wake * 0.62 * Math.sign(d || 1) * Math.min(1, Math.abs(d) * 1.6) +
              (still ? 0 : Math.sin(T * 0.7 + s.x * 0.42) * 0.05) +
              s.jitter * 0.05),
        0
      );
      dummy.updateMatrix();
      s.mesh.setMatrixAt(s.slotIndex, dummy.matrix);
    }
    for (const mesh of instancedSlats) {
      mesh.instanceMatrix.needsUpdate = true;
    }

    glowMaterial.uniforms.x.value = lx;
    glowMaterial.uniforms.p.value = on;
    for (const l of reds) {
      l.position.x = lx + l.position.y * 0.1;
      l.intensity = 60 * on;
    }

    if (pm) {
      pm.uniforms.lp.value.set(lx, 0.6, WALL);
      pm.uniforms.p.value = on;
      pm.uniforms.show.value = ease((T - 0.5) / 1.8);
      pm.uniforms.t.value = T % 7;
    }

    key.intensity = 820 * ease((T - 0.4) / 2);

    if (him) {
      him.rotation.y = px * 0.075;
      him.rotation.x = -py * 0.03;
    }

    cam.position.set(px * 1.15, py * 0.45, 20);
    cam.lookAt(0, 0, -0.6);

    if (
      shadowActive &&
      (frameCount === 0 || frameCount % Math.max(1, profile.shadowUpdateInterval) === 0)
    ) {
      R.shadowMap.needsUpdate = true;
    }
    frameCount++;

    R.render(scene, cam);
    canvas.classList.add('on');
  }

  const firstT = still ? 20 : Math.max(0.016, initialElapsed);
  let simElapsed = firstT;
  renderStep(firstT, 0.016, performance.now());
  let readyRafId: number | null = window.requestAnimationFrame(() => {
    readyRafId = null;
    if (!signal?.aborted) {
      options?.onReady?.();
    }
  });

  const runLoop = () => {
    if (still) return;
    R.setAnimationLoop(() => {
      if (contextLost || !isInView || pausedRef?.current || document.hidden) {
        wasPaused = true;
        return;
      }

      const now = performance.now();
      const isActive = now - lastPointer < 4000 || simElapsed < 4.0;
      const targetInterval = isActive ? activeFrameInterval : idleFrameInterval;

      if (!wasPaused && targetInterval > 17 && now - lastRenderMs < targetInterval * 0.9) {
        return;
      }

      const frameDeltaMs =
        wasPaused || lastRenderMs === 0 ? 16.6 : now - lastRenderMs;
      wasPaused = false;
      lastRenderMs = now;

      const dt = Math.min(0.05, Math.max(0.001, frameDeltaMs / 1000));
      simElapsed += dt;
      renderStep(simElapsed, dt, now);

      if (isActive) {
        watchdog.sample(frameDeltaMs);
      }
    });
  };
  runLoop();

  const ro = new ResizeObserver(() => {
    size();
    if (still && !contextLost) {
      renderStep(20, 0.016, performance.now());
    }
  });
  ro.observe(canvas);

  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.target === canvas) {
          isInView = entry.isIntersecting;
        }
      }
    },
    { threshold: 0 }
  );
  io.observe(canvas);

  const onContextLost = (e: Event) => {
    e.preventDefault();
    contextLost = true;
    R.setAnimationLoop(null);
  };
  const onContextRestored = () => {
    contextLost = false;
    frameCount = 0;
    lastRenderMs = 0;
    wasPaused = true;
    if (still) {
      renderStep(20, 0.016, performance.now());
    } else {
      runLoop();
    }
  };
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);

  signal?.addEventListener('abort', () => {
    if (readyRafId !== null) {
      window.cancelAnimationFrame(readyRafId);
      readyRafId = null;
    }
    R.setAnimationLoop(null);
    ro.disconnect();
    io.disconnect();
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerdown', move);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    canvas.removeEventListener('webglcontextrestored', onContextRestored);
    canvas.classList.remove('on');

    const disposed = new Set<THREE.BufferGeometry | THREE.Material>();
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        if (o.geometry && !disposed.has(o.geometry)) {
          disposed.add(o.geometry);
          o.geometry.dispose();
        }
        const materials = Array.isArray(o.material) ? o.material : [o.material];
        for (const material of materials) {
          if (material && !disposed.has(material)) {
            disposed.add(material);
            material.dispose();
          }
        }
      }
    });

    for (const mesh of instancedSlats) {
      mesh.dispose();
    }
    wood.dispose();
    portrait?.man.dispose();
    portrait?.depth.dispose();
    R.dispose();
  });
}
