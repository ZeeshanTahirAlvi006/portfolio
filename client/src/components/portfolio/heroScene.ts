import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import woodUrl from '@/assets/hero/wood.jpg';
import { createFpsWatchdog, getQualityProfile, yieldToMain } from '@/utils/gpuTier';
import {
  createStudioEnvironment,
  loadPortraitAndDepth,
  loadWoodPBRTextures,
  optimizeCloudinaryPortraitUrl,
  prefetchImage,
  StudioEnvironment,
} from './hero/heroTextures';
import {
  createBaseSlatGeometry,
  createBeveledSlatGeometry,
  createDisplacedPortraitGeometry,
  createDustMotes,
  SLAT_WIDTH,
} from './hero/heroGeometry';
import {
  createAnalyticalFloorMaterial,
  createCausticsMaterial,
  createGlowMaterial,
  createObsidianReflectorShader,
  createPortraitMaterial,
  createVolumetricRaysMaterial,
  OpticalFinishShader,
} from './hero/heroShaders';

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

/* Starts the adaptive hero 3D scene on a <canvas>. Abort the signal to stop it and free the GPU. */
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
  const directOutput = !profile.useComposer;
  const useShadows = profile.shadowMapSize > 0;

  R.setClearColor(0x080606, 1);
  R.shadowMap.enabled = useShadows;
  R.shadowMap.autoUpdate = false;
  R.shadowMap.type = THREE.PCFShadowMap;
  R.toneMapping = THREE.ACESFilmicToneMapping;
  R.toneMappingExposure = 1.0;

  const maxAnisotropy = Math.min(4, R.capabilities.getMaxAnisotropy());

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x080606);
  scene.fog = new THREE.FogExp2(0x080606, 0.028);

  // At z = 0 the camera sees exactly 10 units of vertical height
  const cam = new THREE.PerspectiveCamera(
    (2 * Math.atan(5 / 20) * 180) / Math.PI,
    1,
    0.1,
    65
  );

  const [portrait, woodPBR] = await Promise.all([
    loadPortraitAndDepth(
      avatarUrl,
      maxAnisotropy,
      profile.portraitMaxDim,
      options?.strictPortrait ?? true
    ),
    loadWoodPBRTextures(woodUrl, maxAnisotropy, profile.woodTexSize),
  ]);

  if (signal?.aborted) {
    portrait?.man.dispose();
    portrait?.depth.dispose();
    woodPBR.dispose();
    R.dispose();
    return;
  }

  await yieldToMain();
  if (signal?.aborted) {
    portrait?.man.dispose();
    portrait?.depth.dispose();
    woodPBR.dispose();
    R.dispose();
    return;
  }

  let studioEnv: StudioEnvironment | null = null;
  if (profile.useStudioEnv) {
    studioEnv = createStudioEnvironment(R);
    scene.environment = studioEnv.envMap;
    scene.environmentIntensity = 0.22;
  }

  /* ── Lightweight Lighting Rig (zero RectAreaLight / LTC overhead) ── */
  const hemi = new THREE.HemisphereLight(
    0xffe8dc,
    0x100707,
    profile.useStudioEnv ? 0.16 : 0.28
  );
  scene.add(hemi);

  const key = new THREE.SpotLight(0xfff6ee, 225, 38, 0.36, 0.65, 1.75);
  key.castShadow = useShadows;
  if (useShadows) {
    key.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
    key.shadow.radius = 2.0;
    key.shadow.bias = -0.0003;
    key.shadow.normalBias = 0.02;
    key.shadow.camera.near = 2.5;
    key.shadow.camera.far = 26;
  }
  scene.add(key, key.target);

  const coolRim = new THREE.DirectionalLight(0x7c9ad4, 0.1);
  coolRim.position.set(-12, 6.5, 9);
  scene.add(coolRim);

  // Lightweight PointLights replacing both RectAreaLights (eliminates LTC 2D texture lookups per pixel)
  const redBackLight = new THREE.PointLight(0xff2412, 14, 18, 1.35);
  redBackLight.position.set(0, 0.2, -3.3);
  scene.add(redBackLight);

  const redBounce = new THREE.PointLight(0xff1e10, 5.2, 16, 1.3);
  redBounce.position.set(0, -2.6, -0.6);
  scene.add(redBounce);

  const centralAmberLight = new THREE.PointLight(0xff6424, 6.8, 11.5, 1.65);
  centralAmberLight.position.set(0, 0.55, -0.45);
  scene.add(centralAmberLight);

  /* ── Architectural Slatted Wall (6 Uniform Wood InstancedMesh Batches) ── */
  const N = profile.slatCount;
  const PITCH = 0.59;
  const WALL = -2.1;
  const WALL_DEPTH_SCALE = (20 - WALL) / (20 - 0.4);
  const FLOOR_Y = -4.45;

  const slatMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xc8bfba),
    map: woodPBR.map,
    normalMap: woodPBR.normalMap,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughness: 1.0,
    roughnessMap: woodPBR.roughnessMap,
    aoMap: woodPBR.aoMap,
    aoMapIntensity: 0.45,
    metalness: 0.0,
  });

  const computePortraitLayout = (
    w: number,
    h: number,
    vwVal: number,
    meshW: number,
    meshH: number
  ) => {
    const isStacked = w <= 1024 || w <= h;
    if (w <= 640) {
      const manS = Math.min(0.92, (vwVal * 0.94) / meshW, 6.2 / meshH);
      return { isStacked, manS, manX: 0, manY: 1.25, home: 0 };
    }
    if (isStacked) {
      const manS = Math.min(1.02, (vwVal * 0.72) / meshW, 6.8 / meshH);
      return { isStacked, manS, manX: 0, manY: 1.05, home: 0 };
    }
    const manS = Math.min(0.96, (vwVal * 0.45) / meshW);
    const manX = -vwVal * 0.5 + meshW * manS * 0.5 + vwVal * 0.035;
    const manY = -5 + (meshH * manS) / 2 - 0.1;
    const home = manX * WALL_DEPTH_SCALE;
    return { isStacked, manS, manX, manY, home };
  };

  const initW = Math.max(1, canvas.clientWidth || window.innerWidth);
  const initH = Math.max(1, canvas.clientHeight || window.innerHeight);
  const initVw = (10 * initW) / initH;
  const aspect = portrait?.aspect ?? 0.78;
  const MH = 8.4;
  const MW = MH * aspect;
  const initLayout = computePortraitLayout(initW, initH, initVw, MW, MH);
  const initManS = initLayout.manS;
  const initManX = initLayout.manX;
  const initHome = initLayout.home;

  // Bucket all wood slats into the 6 atlas strips (6 opaque draw calls total)
  const stripBuckets: number[][] = [[], [], [], [], [], []];

  for (let i = 0; i < N; i++) {
    const strip = (i * 5 + (i >> 2)) % 6;
    stripBuckets[strip].push(i);
  }

  const baseSlatGeo = createBaseSlatGeometry();
  const instancedSlats: THREE.InstancedMesh[] = [];
  const slatRecords: SlatRecord[] = [];

  for (let strip = 0; strip < 6; strip++) {
    const indices = stripBuckets[strip];
    if (indices.length === 0) continue;
    const geo = createBeveledSlatGeometry(strip, baseSlatGeo);
    const mesh = new THREE.InstancedMesh(geo, slatMat, indices.length);
    mesh.castShadow = useShadows;
    mesh.receiveShadow = useShadows;
    // Required because instances span x ∈ [-24, +24] far outside the origin geometry bounding sphere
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
  baseSlatGeo.dispose();

  /* ── HDR Crimson Slit Backdrop Glow ── */
  const glowMaterial = createGlowMaterial(directOutput);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(60, 22), glowMaterial);
  glow.position.z = WALL - 1.5;
  scene.add(glow);

  /* ── Portrait Relief Mesh (+ Shadow Twin only when shadows enabled) ── */
  let pm: THREE.ShaderMaterial | null = null;
  let him: THREE.Mesh | null = null;
  let emptyPortraitTex: THREE.DataTexture | null = null;

  if (portrait) {
    const pg = createDisplacedPortraitGeometry(
      MW,
      MH,
      portrait.depthData,
      portrait.depthWidth,
      portrait.depthHeight,
      0.92,
      profile.portraitSegs[0],
      profile.portraitSegs[1]
    );
    pm = createPortraitMaterial(portrait.man, portrait.depth, directOutput);
    him = new THREE.Mesh(pg, pm);
    him.renderOrder = 3;

    if (useShadows) {
      const cut = new THREE.Mesh(
        pg,
        new THREE.MeshBasicMaterial({
          map: portrait.man,
          alphaTest: 0.4,
          side: THREE.DoubleSide,
          colorWrite: false,
          depthWrite: false,
        })
      );
      cut.castShadow = true;
      him.add(cut);
    }
    scene.add(him);
  } else {
    emptyPortraitTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
    emptyPortraitTex.needsUpdate = true;
  }

  /* ── Adaptive Volumetric Rays (Analytical on Low/Med, 10 Steps on High) ── */
  const godRaysMat = createVolumetricRaysMaterial(
    WALL,
    PITCH,
    SLAT_WIDTH,
    portrait ? portrait.man : emptyPortraitTex!,
    profile.volumetricSteps,
    directOutput
  );
  const godRaysMesh = new THREE.Mesh(new THREE.PlaneGeometry(46, 16), godRaysMat);
  godRaysMesh.position.z = WALL + 1.55;
  godRaysMesh.renderOrder = 1;
  scene.add(godRaysMesh);

  /* ── Adaptive Obsidian Floor (Analytical on Low/Med, Low-Res Reflector on High) ── */
  let floorReflector: Reflector | null = null;
  let floorReflMat: THREE.ShaderMaterial | null = null;
  let analyticalFloor: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> | null = null;
  let floorShadow: THREE.Mesh | null = null;
  let causticsMesh: THREE.Mesh | null = null;
  let causticsMat: THREE.ShaderMaterial | null = null;

  if (profile.usePlanarReflector) {
    floorReflector = new Reflector(new THREE.PlaneGeometry(56, 14), {
      clipBias: 0.003,
      textureWidth: profile.reflectorSize,
      textureHeight: profile.reflectorSize,
      color: 0x160e0e,
      multisample: 0,
      shader: createObsidianReflectorShader(WALL, directOutput),
    });
    floorReflector.rotation.x = -Math.PI / 2;
    floorReflector.position.set(0, FLOOR_Y, WALL + 3.2);
    scene.add(floorReflector);
    floorReflMat = floorReflector.material as THREE.ShaderMaterial;
  } else {
    analyticalFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(56, 14),
      createAnalyticalFloorMaterial(WALL, true)
    );
    analyticalFloor.rotation.x = -Math.PI / 2;
    analyticalFloor.position.set(0, FLOOR_Y, WALL + 3.2);
    scene.add(analyticalFloor);
  }

  if (useShadows) {
    floorShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(56, 14),
      new THREE.ShadowMaterial({ opacity: 0.65, color: 0x040202 })
    );
    floorShadow.rotation.x = -Math.PI / 2;
    floorShadow.position.set(0, FLOOR_Y + 0.015, WALL + 3.2);
    floorShadow.receiveShadow = true;
    scene.add(floorShadow);
  }

  if (profile.useCaustics) {
    causticsMat = createCausticsMaterial(WALL, directOutput);
    causticsMat.uniforms.uGlassX.value = initHome;
    causticsMesh = new THREE.Mesh(new THREE.PlaneGeometry(24, 10), causticsMat);
    causticsMesh.rotation.x = -Math.PI / 2;
    causticsMesh.position.set(0, FLOOR_Y + 0.028, WALL + 2.8);
    causticsMesh.renderOrder = 1;
    scene.add(causticsMesh);
  }

  /* ── Subtle Illuminated Atmospheric Dust Motes ── */
  const dustMotes = createDustMotes(profile.dustCount, WALL, directOutput);
  scene.add(dustMotes.points);

  if (floorReflector) {
    const originalFloorBeforeRender = floorReflector.onBeforeRender;
    floorReflector.onBeforeRender = function (
      renderer,
      scn,
      camera,
      geometry,
      material,
      group
    ) {
      const prevShadowVis = floorShadow?.visible ?? false;
      const prevCausticsVis = causticsMesh?.visible ?? false;
      const prevRaysVis = godRaysMesh.visible;
      const prevDustVis = dustMotes.points.visible;

      if (floorShadow) floorShadow.visible = false;
      if (causticsMesh) causticsMesh.visible = false;
      godRaysMesh.visible = false;
      dustMotes.points.visible = false;

      originalFloorBeforeRender.call(
        this,
        renderer,
        scn,
        camera,
        geometry,
        material,
        group
      );

      if (floorShadow) floorShadow.visible = prevShadowVis;
      if (causticsMesh) causticsMesh.visible = prevCausticsVis;
      godRaysMesh.visible = prevRaysVis;
      dustMotes.points.visible = prevDustVis;
    };
  }

  /* ── Adaptive Post-Processing Pipeline (High Tier Only) ── */
  let composerTarget: THREE.WebGLRenderTarget | null = null;
  let composer: EffectComposer | null = null;
  let bloomPass: UnrealBloomPass | null = null;
  let opticalFinishPass: ShaderPass | null = null;

  if (profile.useComposer) {
    composerTarget = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: profile.composerSamples,
    });
    composer = new EffectComposer(R, composerTarget);
    composer.addPass(new RenderPass(scene, cam));
    bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.09, 0.28, 1.8);
    composer.addPass(bloomPass);
    opticalFinishPass = new ShaderPass(OpticalFinishShader);
    composer.addPass(opticalFinishPass);
    composer.addPass(new OutputPass());
  }

  // Yield before first shader compile + render slice so setup stays buttery
  await yieldToMain();
  if (signal?.aborted) {
    floorReflector?.dispose();
    composer?.dispose();
    composerTarget?.dispose();
    studioEnv?.dispose();
    woodPBR.dispose();
    portrait?.man.dispose();
    portrait?.depth.dispose();
    emptyPortraitTex?.dispose();
    R.dispose();
    return;
  }

  let currentMaxDpr = profile.heroMaxDpr;
  let activeFrameInterval = 1000 / profile.targetFps;
  const idleFrameInterval = 1000 / profile.idleFps;
  let lastRenderMs = 0;

  let vw = 10;
  let home = initHome;
  let manX = initManX;
  let manS = initManS;
  let baseKeyY = 3.2;
  let spotTargetY = 0.2;
  let columnX = 0;

  function size() {
    const w = Math.max(1, canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, canvas.clientHeight || window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, currentMaxDpr);

    R.setPixelRatio(dpr);
    R.setSize(w, h, false);
    if (composer) {
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);
    }

    if (floorReflMat?.uniforms.uResolution) {
      floorReflMat.uniforms.uResolution.value.set(w * dpr, h * dpr);
    }
    dustMotes.material.uniforms.uPixelRatio.value = dpr;

    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    vw = (10 * w) / h;

    const layout = computePortraitLayout(w, h, vw, MW, MH);
    manS = layout.manS;
    manX = layout.manX;
    const manY = layout.manY;
    home = layout.home;

    if (him) {
      him.position.y = manY;
      him.scale.setScalar(manS);
      him.position.x = manX;
    }

    const portW = MW * manS;
    const portH = MH * manS;

    const wallBehindX = manX * WALL_DEPTH_SCALE;
    spotTargetY = manY + portH * (layout.isStacked ? 0.08 : 0.14);
    const wallBehindY = spotTargetY * WALL_DEPTH_SCALE;

    baseKeyY = spotTargetY + portH * 0.16;
    key.position.set(manX, baseKeyY, 7.5);
    key.target.position.set(wallBehindX, wallBehindY, WALL);
    key.target.updateMatrixWorld();
    if (useShadows) {
      key.shadow.camera.updateProjectionMatrix();
    }

    redBackLight.position.y = spotTargetY;
    columnX = layout.isStacked
      ? 0
      : Math.max(-1.2, Math.min(-0.2, (manX + portW * 0.5) * 0.45));
    centralAmberLight.position.set(
      columnX,
      layout.isStacked ? spotTargetY + 0.4 : 0.55,
      -0.45
    );
    glowMaterial.uniforms.uViewWidth.value = vw;
    glowMaterial.uniforms.uColumnX.value = columnX;
    godRaysMat.uniforms.uColumnX.value = columnX;
    if (causticsMat) {
      causticsMat.uniforms.uGlassX.value = home;
    }

    if (pm) {
      pm.uniforms.uKeyPos.value.copy(key.position);
    }
    dustMotes.material.uniforms.uKeyPos.value.copy(key.position);

    const boundsX = manX - portW * 0.5;
    const boundsY = manY - portH * 0.5;

    if (him) {
      godRaysMat.uniforms.uPortraitBounds.value.set(boundsX, boundsY, portW, portH);
      godRaysMat.uniforms.uPortraitZ.value = him.position.z + 0.25;
    } else {
      godRaysMat.uniforms.uPortraitBounds.value.set(0, 0, 0, 0);
      godRaysMat.uniforms.uPortraitZ.value = 0;
    }
    godRaysMat.uniforms.uViewWidth.value = vw;
    godRaysMat.uniforms.uStill.value = still ? 1 : 0;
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
    tx = ((e.clientX - b.left) / b.width) * 2 - 1;
    ty = 1 - ((e.clientY - b.top) / b.height) * 2;
    const maxOffset = Math.min(MW * manS * 0.16, vw * 0.065);
    aim = home + tx * maxOffset;
    lastPointer = performance.now();
  };
  window.addEventListener('pointermove', move, { passive: true });

  const ease = (v: number) => {
    v = Math.min(1, Math.max(0, v));
    return 1 - Math.pow(1 - v, 4);
  };

  let lx = initialElapsed > 0 ? home : -vw * 0.6;
  let frameCount = 0;
  let isInView = true;
  let contextLost = false;
  let shadowActive = useShadows;
  const dummy = new THREE.Object3D();

  const watchdog = createFpsWatchdog(() => {
    currentMaxDpr = Math.max(0.85, currentMaxDpr - 0.25);
    activeFrameInterval = 1000 / 30;
    if (shadowActive) {
      shadowActive = false;
      R.shadowMap.enabled = false;
      key.castShadow = false;
    }
    if (causticsMesh) causticsMesh.visible = false;
    if (bloomPass) bloomPass.enabled = false;
    if (opticalFinishPass) opticalFinishPass.enabled = false;
    size();
  });

  const timer = new THREE.Timer();
  timer.connect(document);

  function renderStep(T: number, dt: number, nowMs: number) {
    if (aim !== null && nowMs - lastPointer > 3500) {
      aim = null;
      tx = 0;
      ty = 0;
    }

    const swayAmp = Math.min(MW * manS * 0.09, vw * 0.035);
    const goal =
      aim ??
      home +
        (still
          ? 0
          : swayAmp * Math.sin((T - 2) * 0.42) * (T > 2 ? 1 : 0));

    const k = 1 - Math.exp(-dt * (T < 2.4 ? 1.9 : 2.8));
    lx = still ? goal : lx + (goal - lx) * k;
    const q = 1 - Math.exp(-dt * 2.4);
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
    const colX = columnX + (lx - home) * 0.22;
    glowMaterial.uniforms.uColumnX.value = colX;
    godRaysMat.uniforms.uColumnX.value = colX;
    centralAmberLight.position.x = colX;
    centralAmberLight.intensity = 6.8 * on;
    redBackLight.position.x = lx;
    redBackLight.intensity = 14 * on;
    redBounce.position.x = lx;
    redBounce.intensity = 5.2 * on;

    if (pm) {
      pm.uniforms.lp.value.set(lx, spotTargetY, WALL);
      pm.uniforms.p.value = on;
      pm.uniforms.show.value = ease((T - 0.5) / 1.8);
      pm.uniforms.t.value = T % 7;
    }

    const keyOn = ease((T - 0.35) / 1.8);
    key.intensity = 225 * keyOn;
    if (!still) {
      key.position.y = baseKeyY + py * 0.35;
      if (pm) {
        pm.uniforms.uKeyPos.value.copy(key.position);
      }
      dustMotes.material.uniforms.uKeyPos.value.copy(key.position);
    }

    if (him) {
      him.rotation.y = px * 0.075;
      him.rotation.x = -py * 0.03;
    }

    cam.position.set(px * 1.15, py * 0.45, 20);
    cam.lookAt(0, 0, -0.6);
    cam.updateMatrixWorld();

    godRaysMat.uniforms.uLightX.value = lx;
    godRaysMat.uniforms.uPower.value = on;
    godRaysMat.uniforms.uTime.value = T;
    godRaysMat.uniforms.uReveal.value = T;
    godRaysMat.uniforms.uCamPos.value.copy(cam.position);

    if (floorReflMat?.uniforms.uLightX) {
      floorReflMat.uniforms.uLightX.value = lx;
      floorReflMat.uniforms.uPower.value = on;
      floorReflMat.uniforms.uTime.value = T;
    }
    if (analyticalFloor) {
      analyticalFloor.material.uniforms.uLightX.value = lx;
      analyticalFloor.material.uniforms.uPower.value = on;
    }
    if (causticsMat) {
      causticsMat.uniforms.uTime.value = T;
      causticsMat.uniforms.uLightX.value = lx;
      causticsMat.uniforms.uPower.value = on;
    }

    dustMotes.material.uniforms.uTime.value = T;
    dustMotes.material.uniforms.uLightX.value = lx;
    dustMotes.material.uniforms.uPower.value = on;

    if (opticalFinishPass) {
      opticalFinishPass.uniforms.uTime.value = T;
      opticalFinishPass.uniforms.uPower.value = on;
    }

    if (
      shadowActive &&
      (frameCount === 0 || frameCount % Math.max(1, profile.shadowUpdateInterval) === 0)
    ) {
      R.shadowMap.needsUpdate = true;
    }
    frameCount++;

    if (composer) {
      composer.render();
    } else {
      R.render(scene, cam);
    }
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
    R.setAnimationLoop((timeMs) => {
      timer.update();
      if (contextLost || !isInView || pausedRef?.current || document.hidden) return;
      // Idle throttling cuts continuous GPU power ~75-80% while pointer is stationary
      const isActive = timeMs - lastPointer < 3000 || simElapsed < 4.0;
      const targetInterval = isActive ? activeFrameInterval : idleFrameInterval;
      if (targetInterval > 17 && timeMs - lastRenderMs < targetInterval * 0.9) return;
      const frameDeltaMs = lastRenderMs > 0 ? timeMs - lastRenderMs : 16.6;
      lastRenderMs = timeMs;
      const dt = Math.min(0.05, Math.max(0.001, timer.getDelta()));
      simElapsed += dt;
      renderStep(simElapsed, dt, timeMs);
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
    timer.dispose();
    ro.disconnect();
    io.disconnect();
    window.removeEventListener('pointermove', move);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    canvas.removeEventListener('webglcontextrestored', onContextRestored);
    canvas.classList.remove('on');

    const disposed = new Set<THREE.BufferGeometry | THREE.Material>();
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Points) {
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
    floorReflector?.dispose();
    composer?.dispose();
    composerTarget?.dispose();
    studioEnv?.dispose();
    woodPBR.dispose();
    portrait?.man.dispose();
    portrait?.depth.dispose();
    emptyPortraitTex?.dispose();
    R.dispose();
  });
}
