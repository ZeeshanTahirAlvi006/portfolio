import * as THREE from 'three';
import { getQualityProfile } from '@/utils/gpuTier';
import {
  buildHopTimeline,
  computeColumnLayout,
  HOP_BALL_RADIUS,
  INTRO_ROWS,
  INTRO_TIMING,
  INTRO_WORD,
  PERIOD_BALL_SCALE,
} from './introData';
import { createIntroGlyphGeometries } from './introGlyphs';

export interface IntroSceneOptions {
  reducedMotion: boolean;
  canExitRef?: { current: boolean };
  onQuoteFinished?: () => void;
  onContextLost?: () => void;
  onRevealStart: () => void;
  onComplete: () => void;
}

export interface IntroSceneHandle {
  skip: () => void;
  notifyReady: () => void;
  pauseForFallback: () => void;
  dispose: () => void;
}

type GlyphPhase = 'hidden' | 'assembling' | 'waiting' | 'transitioning' | 'settled';

interface GlyphInstance {
  mesh: THREE.Mesh<THREE.ExtrudeGeometry, THREE.MeshPhongMaterial>;
  material: THREE.MeshPhongMaterial;
  row: number;
  col: number;
  baseX: number;
  baseY: number;
  isHighlight: boolean;
  isPunctuation: boolean;
  isAccent: boolean;
  assembleStart: number;
  rowHighlightStart: number;
  highlightStart: number;
  phase: GlyphPhase;
}

interface BallPose {
  visible: boolean;
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  settled: boolean;
}

const BG_HEX = 0x080606;
const COLOR_MATRIX = new THREE.Color('#473f3c');
const COLOR_DIM = new THREE.Color('#1d1716');
const COLOR_HIGHLIGHT = new THREE.Color('#f2542d');
const COLOR_HIGHLIGHT_EMISSIVE = new THREE.Color('#e63b1c');
const COLOR_FLASH = new THREE.Color('#ff6b35');
const COLOR_BALL_CORE = new THREE.Color('#fff3e0');
const COLOR_ACCENT_COMMA = new THREE.Color('#e0211b');
const COLOR_EMISSIVE_IDLE = new THREE.Color('#140f0e');

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

function easeOutQuart(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 4);
}

function easeInOutCubic(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function createRadialGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, 'rgba(255, 240, 215, 1)');
    grad.addColorStop(0.28, 'rgba(255, 107, 53, 0.55)');
    grad.addColorStop(0.65, 'rgba(224, 33, 27, 0.16)');
    grad.addColorStop(1.0, 'rgba(224, 33, 27, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function applySquashStretchInto(u: number, scaleMul: number, out: BallPose): void {
  let sxz = 1;
  let sy = 1;
  if (u < 0.1) {
    const p = easeOutCubic(u / 0.1);
    sy = THREE.MathUtils.lerp(0.78, 1.0, p);
    sxz = THREE.MathUtils.lerp(1.13, 1.0, p);
  } else if (u < 0.32) {
    const p = Math.sin(((u - 0.1) / 0.22) * Math.PI);
    sxz = THREE.MathUtils.lerp(1.0, 0.92, p);
    sy = THREE.MathUtils.lerp(1.0, 1.18, p);
  } else if (u > 0.9) {
    const p = easeOutCubic((u - 0.9) / 0.1);
    sy = THREE.MathUtils.lerp(1.0, 0.78, p);
    sxz = THREE.MathUtils.lerp(1.0, 1.13, p);
  } else if (u > 0.68) {
    const p = Math.sin(((u - 0.68) / 0.22) * Math.PI);
    sxz = THREE.MathUtils.lerp(1.0, 0.92, p);
    sy = THREE.MathUtils.lerp(1.0, 1.18, p);
  }
  out.scaleX = sxz * scaleMul;
  out.scaleY = sy * scaleMul;
  out.scaleZ = sxz * scaleMul;
}

export function startIntroScene(
  canvas: HTMLCanvasElement,
  options: IntroSceneOptions
): IntroSceneHandle {
  const {
    reducedMotion,
    canExitRef,
    onQuoteFinished,
    onContextLost: onContextLostCb,
    onRevealStart,
    onComplete,
  } = options;

  const initialProfile = getQualityProfile();
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: initialProfile.tier !== 'low',
      powerPreference: 'default',
    });
  } catch (err) {
    throw new Error(
      err instanceof Error ? err.message : 'WebGL context could not be initialized'
    );
  }

  const gl = renderer.getContext();
  if (!gl) {
    renderer.dispose();
    throw new Error('WebGL context unavailable');
  }

  const profile = getQualityProfile(gl);
  const minFrameInterval = 1000 / profile.targetFps;
  let lastRenderMs = 0;

  renderer.setClearColor(BG_HEX, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG_HEX);
  scene.fog = new THREE.FogExp2(BG_HEX, 0.025);

  const FOV_DEG = 34;
  const camera = new THREE.PerspectiveCamera(FOV_DEG, 1, 0.5, 80);

  /* ── Lightweight Balanced Lighting (replaces heavy PMREM cube pass) ── */
  const hemi = new THREE.HemisphereLight(0xfff1e8, 0x1c0d0c, 0.85);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff6ee, 2.5);
  keyLight.position.set(6.5, 7.5, 11);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x7c9ad4, 0.55);
  rimLight.position.set(-8, 4, -5);
  scene.add(rimLight);

  const underFill = new THREE.DirectionalLight(0xffb599, 0.35);
  underFill.position.set(0, -6, 6);
  scene.add(underFill);

  const sweepLight = new THREE.PointLight(0xff4b1f, 0, 14, 1.5);
  sweepLight.position.set(0, 3.5, 2.4);
  scene.add(sweepLight);

  /* ── Typography 3D Matrix (Opaque for Early-Z Culling) ── */
  const layout = computeColumnLayout();
  const timeline = buildHopTimeline(layout);
  const finalStop = timeline.stops[timeline.stops.length - 1];
  const glyphRegistry = createIntroGlyphGeometries();
  const rootGroup = new THREE.Group();
  scene.add(rootGroup);

  const instances: GlyphInstance[] = [];
  const letters = INTRO_WORD.split('');

  for (const rowSpec of INTRO_ROWS) {
    const r = rowSpec.index;
    const baseY = layout.rowY[r];
    const rowHighlightStart = timeline.rowStartTimes[r];
    const assembleRowStart = INTRO_TIMING.assembleRowStarts[r];
    const highlightSet = new Set(rowSpec.highlights);

    for (let c = 0; c < letters.length; c++) {
      const ch = letters[c];
      const geo = glyphRegistry.geometries.get(ch);
      if (!geo) continue;

      const isHighlight = highlightSet.has(c);
      const material = new THREE.MeshPhongMaterial({
        color: COLOR_MATRIX.clone(),
        emissive: COLOR_EMISSIVE_IDLE.clone(),
        emissiveIntensity: 0.04,
        specular: 0x554842,
        shininess: 18,
      });

      const mesh = new THREE.Mesh(geo, material);
      mesh.position.set(layout.colX[c], baseY, -1.35);
      mesh.rotation.y = -0.95;
      mesh.scale.setScalar(0.08);
      mesh.visible = false;
      rootGroup.add(mesh);

      const hlStart = isHighlight
        ? (timeline.letterLandTimes.get(`${r}:${c}`) ?? rowHighlightStart)
        : rowHighlightStart;

      instances.push({
        mesh,
        material,
        row: r,
        col: c,
        baseX: layout.colX[c],
        baseY,
        isHighlight,
        isPunctuation: false,
        isAccent: false,
        assembleStart: assembleRowStart + c * INTRO_TIMING.assembleLetterStagger,
        rowHighlightStart,
        highlightStart: hlStart,
        phase: 'hidden',
      });
    }

    // Only build extruded comma; the hopping 3D ball itself becomes the final full stop '.'
    if (rowSpec.punctuation === ',') {
      const pGeo = glyphRegistry.geometries.get(',');
      if (pGeo) {
        const isAccent = Boolean(rowSpec.punctuationAccent);
        const material = new THREE.MeshPhongMaterial({
          color: isAccent ? COLOR_ACCENT_COMMA.clone() : COLOR_HIGHLIGHT.clone(),
          emissive: isAccent ? COLOR_ACCENT_COMMA.clone() : COLOR_HIGHLIGHT_EMISSIVE.clone(),
          emissiveIntensity: isAccent ? 1.25 : 0.72,
          specular: 0xffd0c0,
          shininess: 48,
        });

        const mesh = new THREE.Mesh(pGeo, material);
        mesh.position.set(layout.punctX, baseY, -0.4);
        mesh.scale.setScalar(0.3);
        mesh.visible = false;
        rootGroup.add(mesh);

        instances.push({
          mesh,
          material,
          row: r,
          col: letters.length,
          baseX: layout.punctX,
          baseY,
          isHighlight: true,
          isPunctuation: true,
          isAccent,
          assembleStart: Infinity,
          rowHighlightStart,
          highlightStart: timeline.commaLandTime,
          phase: 'hidden',
        });
      }
    }
  }

  /* ── Hopping 3D Orange Ball, Procedural Sprite Halos, Impact Ring & Ember Trail ── */
  const glowTexture = createRadialGlowTexture();

  const ballGeo = new THREE.SphereGeometry(HOP_BALL_RADIUS, 20, 14);
  const ballMat = new THREE.MeshPhongMaterial({
    color: COLOR_BALL_CORE.clone(),
    emissive: COLOR_FLASH.clone(),
    emissiveIntensity: 1.85,
    specular: 0xfff3e0,
    shininess: 72,
  });
  const ballMesh = new THREE.Mesh(ballGeo, ballMat);
  ballMesh.visible = false;
  ballMesh.renderOrder = 10;
  rootGroup.add(ballMesh);

  const haloMat = new THREE.SpriteMaterial({
    map: glowTexture,
    color: 0xff7038,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const haloSprite = new THREE.Sprite(haloMat);
  haloSprite.visible = false;
  haloSprite.renderOrder = 9;
  rootGroup.add(haloSprite);

  const commaGlowMat = new THREE.SpriteMaterial({
    map: glowTexture,
    color: 0xe0211b,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const commaGlowSprite = new THREE.Sprite(commaGlowMat);
  commaGlowSprite.position.set(layout.punctX, layout.rowY[2] - 0.36, 0.25);
  commaGlowSprite.scale.setScalar(1.05);
  commaGlowSprite.visible = false;
  commaGlowSprite.renderOrder = 2;
  rootGroup.add(commaGlowSprite);

  const impactGeo = new THREE.RingGeometry(0.14, 0.23, 20);
  const impactMat = new THREE.MeshBasicMaterial({
    color: COLOR_FLASH.clone(),
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const impactMesh = new THREE.Mesh(impactGeo, impactMat);
  impactMesh.visible = false;
  impactMesh.renderOrder = 9;
  rootGroup.add(impactMesh);

  const trailScales = [0.84, 0.66, 0.5, 0.36, 0.22];
  const trailBaseOpacities = [0.55, 0.4, 0.28, 0.18, 0.1];
  const trailGeo = new THREE.SphereGeometry(HOP_BALL_RADIUS, 10, 8);
  const trailMeshes: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>[] = [];
  for (let i = 0; i < trailScales.length; i++) {
    const tMat = new THREE.MeshBasicMaterial({
      color: COLOR_FLASH.clone(),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const tMesh = new THREE.Mesh(trailGeo, tMat);
    tMesh.visible = false;
    tMesh.renderOrder = 8;
    rootGroup.add(tMesh);
    trailMeshes.push(tMesh);
  }

  /* ── Responsive Camera Framing (Memoized Resize + Smart DPR Cap) ── */
  let baseCamZ = 18;
  let lastW = 0;
  let lastH = 0;
  let lastDpr = 0;

  function size() {
    const w = Math.max(1, canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, canvas.clientHeight || window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, profile.introMaxDpr);
    if (w === lastW && h === lastH && dpr === lastDpr) return;

    lastW = w;
    lastH = h;
    lastDpr = dpr;

    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);

    const aspect = w / h;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();

    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(FOV_DEG) * 0.5);
    const fillX = w < 640 ? 0.86 : 0.72;
    const fillY = w < 640 ? 0.68 : 0.66;

    const distH = (layout.totalHeight * 0.5) / tanHalfFov / fillY;
    const distW = (layout.totalWidth * 0.5) / (tanHalfFov * aspect) / fillX;
    baseCamZ = Math.max(distH, distW);
  }
  size();

  /* ── Pointer Parallax ── */
  let targetPx = 0;
  let targetPy = 0;
  let px = 0;
  let py = 0;

  const onPointerMove = (e: PointerEvent) => {
    const b = canvas.getBoundingClientRect();
    if (b.width <= 0 || b.height <= 0) return;
    targetPx = ((e.clientX - b.left) / b.width) * 2 - 1;
    targetPy = 1 - ((e.clientY - b.top) / b.height) * 2;
  };
  if (!reducedMotion) {
    window.addEventListener('pointermove', onPointerMove, { passive: true });
  }

  /* ── Lifecycle State ── */
  let disposed = false;
  let completed = false;
  let revealStarted = false;
  let quoteFinished = false;
  let pausedForFallback = false;
  let exiting = false;
  let contextLost = false;
  let reducedTimer: number | null = null;

  const scratchColor = new THREE.Color();
  const ballPoseScratch: BallPose = {
    visible: false,
    x: 0,
    y: 0,
    z: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    settled: false,
  };
  const trailPoseScratch: BallPose = {
    visible: false,
    x: 0,
    y: 0,
    z: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    settled: false,
  };

  const triggerRevealStart = () => {
    if (revealStarted || disposed) return;
    revealStarted = true;
    onRevealStart();
  };

  const triggerComplete = () => {
    if (completed || disposed) return;
    completed = true;
    onComplete();
  };

  function sampleBallPoseInto(t: number, out: BallPose): void {
    if (t < timeline.entryStart) {
      out.visible = false;
      out.x = timeline.entryOrigin[0];
      out.y = timeline.entryOrigin[1];
      out.z = timeline.entryOrigin[2];
      out.scaleX = 1;
      out.scaleY = 1;
      out.scaleZ = 1;
      out.settled = false;
      return;
    }

    const first = timeline.stops[0];
    if (t < first.landTime) {
      const u = clamp01(
        (t - timeline.entryStart) / Math.max(0.001, first.landTime - timeline.entryStart)
      );
      const entryScale = u < 0.12 ? THREE.MathUtils.lerp(0.2, 1.0, easeOutCubic(u / 0.12)) : 1.0;
      out.visible = true;
      out.x = THREE.MathUtils.lerp(timeline.entryOrigin[0], first.x, easeOutCubic(u));
      out.y = THREE.MathUtils.lerp(timeline.entryOrigin[1], first.y, u) + 4 * first.arcHeight * u * (1 - u);
      out.z = THREE.MathUtils.lerp(timeline.entryOrigin[2], first.z, u) + Math.sin(u * Math.PI) * first.zLift;
      applySquashStretchInto(u, entryScale, out);
      out.settled = false;
      return;
    }

    for (let i = 1; i < timeline.stops.length; i++) {
      const a = timeline.stops[i - 1];
      const b = timeline.stops[i];
      if (t <= b.landTime) {
        const u = clamp01((t - a.landTime) / Math.max(0.001, b.prevHopDuration));
        const dropBoost = Math.max(0, a.y - b.y) * 0.35;
        const sizeScale =
          b.kind === 'period' ? THREE.MathUtils.lerp(1.0, PERIOD_BALL_SCALE, easeInOutCubic(u)) : 1.0;
        out.visible = true;
        out.x = THREE.MathUtils.lerp(a.x, b.x, u);
        out.y = THREE.MathUtils.lerp(a.y, b.y, u) + 4 * (b.arcHeight + dropBoost) * u * (1 - u);
        out.z = THREE.MathUtils.lerp(a.z, b.z, u) + Math.sin(u * Math.PI) * b.zLift;
        applySquashStretchInto(u, sizeScale, out);
        out.settled = false;
        return;
      }
    }

    const sinceFinal = t - timeline.periodLandTime;
    if (sinceFinal < timeline.bounceDuration) {
      const bU = clamp01(sinceFinal / timeline.bounceDuration);
      const lift =
        bU < 0.62
          ? Math.sin((bU / 0.62) * Math.PI) * 0.2
          : Math.sin(((bU - 0.62) / 0.38) * Math.PI) * 0.07;
      let sy = 1;
      let sxz = 1;
      if (bU < 0.14) {
        const k = 1 - bU / 0.14;
        sy = THREE.MathUtils.lerp(1.0, 0.78, k);
        sxz = THREE.MathUtils.lerp(1.0, 1.14, k);
      } else if (bU > 0.56 && bU < 0.7) {
        const k = Math.sin(((bU - 0.56) / 0.14) * Math.PI);
        sy = THREE.MathUtils.lerp(1.0, 0.86, k);
        sxz = THREE.MathUtils.lerp(1.0, 1.08, k);
      } else if (bU > 0.88) {
        const k = Math.sin(((bU - 0.88) / 0.12) * Math.PI);
        sy = THREE.MathUtils.lerp(1.0, 0.92, k);
        sxz = THREE.MathUtils.lerp(1.0, 1.04, k);
      }
      out.visible = true;
      out.x = finalStop.x;
      out.y = finalStop.y + lift;
      out.z = finalStop.z;
      out.scaleX = sxz * PERIOD_BALL_SCALE;
      out.scaleY = sy * PERIOD_BALL_SCALE;
      out.scaleZ = sxz * PERIOD_BALL_SCALE;
      out.settled = false;
      return;
    }

    out.visible = true;
    out.x = finalStop.x;
    out.y = finalStop.y;
    out.z = finalStop.z;
    out.scaleX = PERIOD_BALL_SCALE;
    out.scaleY = PERIOD_BALL_SCALE;
    out.scaleZ = PERIOD_BALL_SCALE;
    out.settled = true;
  }

  function applyFinalStaticPose() {
    for (const item of instances) {
      item.phase = 'settled';
      item.mesh.visible = true;
      if (item.isPunctuation) {
        item.mesh.position.set(item.baseX, item.baseY, 0.38);
        item.mesh.rotation.y = 0;
        item.mesh.scale.setScalar(1.0);
        item.material.color.copy(item.isAccent ? COLOR_ACCENT_COMMA : COLOR_HIGHLIGHT);
        item.material.emissive.copy(item.isAccent ? COLOR_ACCENT_COMMA : COLOR_HIGHLIGHT_EMISSIVE);
        item.material.emissiveIntensity = item.isAccent ? 1.25 : 0.72;
        item.material.shininess = 48;
      } else if (item.isHighlight) {
        item.mesh.position.set(item.baseX, item.baseY, 0.38);
        item.mesh.rotation.y = 0;
        item.mesh.scale.setScalar(1.02);
        item.material.color.copy(COLOR_HIGHLIGHT);
        item.material.emissive.copy(COLOR_HIGHLIGHT_EMISSIVE);
        item.material.emissiveIntensity = 0.72;
        item.material.shininess = 48;
      } else {
        item.mesh.position.set(item.baseX, item.baseY, -0.22);
        item.mesh.rotation.y = 0;
        item.mesh.scale.setScalar(1.0);
        item.material.color.copy(COLOR_DIM);
        item.material.emissive.copy(COLOR_EMISSIVE_IDLE);
        item.material.emissiveIntensity = 0.02;
        item.material.shininess = 12;
      }
    }

    commaGlowSprite.visible = true;
    commaGlowMat.opacity = 0.45;

    ballMesh.visible = true;
    ballMesh.position.set(finalStop.x, finalStop.y, finalStop.z);
    ballMesh.scale.setScalar(PERIOD_BALL_SCALE);
    ballMat.color.copy(COLOR_HIGHLIGHT);
    ballMat.emissive.copy(COLOR_HIGHLIGHT_EMISSIVE);
    ballMat.emissiveIntensity = 0.82;
    haloSprite.visible = false;
    impactMesh.visible = false;
    for (const tMesh of trailMeshes) {
      tMesh.visible = false;
    }

    sweepLight.position.set(finalStop.x, finalStop.y, finalStop.z + 0.55);
    sweepLight.intensity = 6;

    rootGroup.position.set(0, 0, 0);
    rootGroup.rotation.set(0, 0, 0);
    camera.position.set(0, 0, baseCamZ);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
  }

  function renderFrame(elapsed: number, dt: number) {
    const trailDoneAt = timeline.periodLandTime + timeline.bounceDuration;
    if (elapsed >= timeline.holdUntil) {
      if (!quoteFinished) {
        quoteFinished = true;
        onQuoteFinished?.();
      }
      if (!exiting && !pausedForFallback && (canExitRef ? canExitRef.current : true)) {
        exiting = true;
      }
    }

    // Damped pointer parallax
    const damp = 1 - Math.exp(-dt * 4.0);
    px += (targetPx - px) * damp;
    py += (targetPy - py) * damp;

    // Update hopping 3D orange ball, procedural halo sprite, impact ring & comet trail
    sampleBallPoseInto(elapsed, ballPoseScratch);
    if (ballPoseScratch.visible) {
      ballMesh.visible = true;
      ballMesh.position.set(ballPoseScratch.x, ballPoseScratch.y, ballPoseScratch.z);
      ballMesh.scale.set(ballPoseScratch.scaleX, ballPoseScratch.scaleY, ballPoseScratch.scaleZ);

      if (elapsed >= timeline.periodLandTime) {
        const settleT = easeOutCubic(clamp01((elapsed - timeline.periodLandTime) / 0.38));
        scratchColor.copy(COLOR_BALL_CORE).lerp(COLOR_HIGHLIGHT, settleT);
        ballMat.color.copy(scratchColor);
        scratchColor.copy(COLOR_FLASH).lerp(COLOR_HIGHLIGHT_EMISSIVE, settleT);
        ballMat.emissive.copy(scratchColor);
        ballMat.emissiveIntensity = THREE.MathUtils.lerp(1.85, 0.82, settleT);

        const haloFade = 1 - settleT;
        if (haloFade > 0.01) {
          haloSprite.visible = true;
          haloSprite.position.set(ballPoseScratch.x, ballPoseScratch.y, ballPoseScratch.z - 0.02);
          haloSprite.scale.setScalar(
            HOP_BALL_RADIUS * 5.2 * THREE.MathUtils.lerp(1.0, PERIOD_BALL_SCALE, settleT)
          );
          haloMat.opacity = 0.72 * haloFade;
        } else {
          haloSprite.visible = false;
        }
      } else {
        ballMat.color.copy(COLOR_BALL_CORE);
        ballMat.emissive.copy(COLOR_FLASH);
        ballMat.emissiveIntensity = 1.85;

        haloSprite.visible = true;
        haloSprite.position.set(ballPoseScratch.x, ballPoseScratch.y, ballPoseScratch.z - 0.02);
        haloSprite.scale.setScalar(HOP_BALL_RADIUS * 5.2);
        haloMat.opacity = 0.72;
      }
    } else {
      ballMesh.visible = false;
      haloSprite.visible = false;
    }

    // Impact touch-ring sparking on each letter landing
    let activeImpactStop = null;
    for (let i = timeline.stops.length - 1; i >= 0; i--) {
      const s = timeline.stops[i];
      if (elapsed >= s.landTime) {
        if (elapsed - s.landTime < 0.24) {
          activeImpactStop = s;
        }
        break;
      }
    }
    if (activeImpactStop) {
      const ie = easeOutCubic(clamp01((elapsed - activeImpactStop.landTime) / 0.24));
      impactMesh.visible = true;
      impactMesh.position.set(activeImpactStop.x, activeImpactStop.y, activeImpactStop.z - 0.08);
      impactMesh.scale.setScalar(THREE.MathUtils.lerp(0.6, 2.4, ie));
      impactMat.opacity = (1 - ie) * 0.85;
    } else {
      impactMesh.visible = false;
    }

    const trailFade = elapsed >= trailDoneAt ? 0 : clamp01((trailDoneAt - elapsed) / 0.16);
    for (let i = 0; i < trailMeshes.length; i++) {
      const tMesh = trailMeshes[i];
      if (!ballPoseScratch.visible || trailFade <= 0) {
        tMesh.visible = false;
        continue;
      }
      sampleBallPoseInto(elapsed - (i + 1) * 0.028, trailPoseScratch);
      if (!trailPoseScratch.visible) {
        tMesh.visible = false;
        continue;
      }
      tMesh.visible = true;
      tMesh.position.set(trailPoseScratch.x, trailPoseScratch.y, trailPoseScratch.z);
      tMesh.scale.setScalar(trailScales[i]);
      tMesh.material.opacity = trailBaseOpacities[i] * trailFade;
    }

    // Track sweep light directly to the hopping ball
    const isHopping = elapsed >= timeline.entryStart && elapsed <= trailDoneAt;
    if (isHopping && ballPoseScratch.visible) {
      sweepLight.position.set(ballPoseScratch.x, ballPoseScratch.y, ballPoseScratch.z + 0.55);
      sweepLight.intensity = 20;
    } else if (elapsed > trailDoneAt) {
      sweepLight.position.set(finalStop.x, finalStop.y, finalStop.z + 0.55);
      sweepLight.intensity = 6;
    } else {
      sweepLight.intensity = 0;
    }

    // Companion glow behind Row 2 crimson comma
    if (elapsed >= timeline.commaLandTime) {
      const cp = clamp01((elapsed - timeline.commaLandTime) / 0.34);
      const ce = easeOutQuart(cp);
      commaGlowSprite.visible = true;
      commaGlowSprite.position.set(layout.punctX, layout.rowY[2] - 0.36, 0.25);
      commaGlowMat.opacity = THREE.MathUtils.lerp(0.85, 0.45, ce);
    }

    // Update glyph meshes with dirty-phase skipping
    for (const item of instances) {
      if (item.isPunctuation) {
        if (elapsed < item.highlightStart) continue;
        if (item.phase === 'settled') continue;

        const p = clamp01((elapsed - item.highlightStart) / 0.34);
        const e = easeOutQuart(p);
        const overshoot = p < 0.72 ? e * 1.06 : THREE.MathUtils.lerp(1.06, 1.0, (p - 0.72) / 0.28);
        item.mesh.visible = true;
        item.mesh.position.set(item.baseX, item.baseY, THREE.MathUtils.lerp(-0.4, 0.38, e));
        item.mesh.scale.setScalar(THREE.MathUtils.lerp(0.3, 1.0, overshoot));
        item.material.emissiveIntensity = item.isAccent
          ? THREE.MathUtils.lerp(2.0, 1.25, e)
          : THREE.MathUtils.lerp(1.4, 0.72, e);
        item.phase = p >= 1 ? 'settled' : 'transitioning';
        continue;
      }

      if (elapsed < item.assembleStart) continue;

      if (item.phase === 'waiting' && elapsed < item.rowHighlightStart) {
        continue;
      }

      if (item.phase === 'settled') {
        continue;
      }

      // Phase 1: Assembly (opaque scale/rotate/Z arrival)
      if (elapsed < item.rowHighlightStart) {
        const aRaw = clamp01((elapsed - item.assembleStart) / INTRO_TIMING.assembleDuration);
        const aEase = easeOutCubic(aRaw);
        item.mesh.visible = true;
        item.mesh.position.set(item.baseX, item.baseY, THREE.MathUtils.lerp(-1.35, 0, aEase));
        item.mesh.rotation.y = THREE.MathUtils.lerp(-0.95, 0, aEase);
        item.mesh.scale.setScalar(THREE.MathUtils.lerp(0.08, 1.0, easeOutQuart(aRaw)));
        item.phase = aRaw >= 1 ? 'waiting' : 'assembling';
        continue;
      }

      // Phase 2: Highlight / Dim transition
      item.mesh.visible = true;
      item.mesh.rotation.y = 0;

      if (item.isHighlight) {
        const sinceHit = elapsed - item.highlightStart;
        if (sinceHit < 0) {
          // Ensure assembled resting state before the ball lands
          if (item.phase !== 'waiting') {
            item.mesh.position.set(item.baseX, item.baseY, 0);
            item.mesh.scale.setScalar(1.0);
            item.phase = 'waiting';
          }
          continue;
        }

        const hRaw = sinceHit / INTRO_TIMING.highlightRampDuration;
        const hEase = easeOutQuart(hRaw);
        const tapDip =
          sinceHit < 0.28
            ? -Math.sin((sinceHit / 0.28) * Math.PI) * 0.075 * Math.exp(-sinceHit * 5)
            : 0;
        const posZ = THREE.MathUtils.lerp(0, 0.38, hEase);
        const bump =
          hRaw < 0.55
            ? THREE.MathUtils.lerp(1.0, 1.045, easeOutCubic(hRaw / 0.55))
            : THREE.MathUtils.lerp(1.045, 1.02, easeOutCubic(clamp01((hRaw - 0.55) / 0.45)));

        item.mesh.position.set(item.baseX, item.baseY + tapDip, posZ);
        item.mesh.scale.setScalar(bump);

        scratchColor.copy(COLOR_MATRIX).lerp(COLOR_HIGHLIGHT, hEase);
        item.material.color.copy(scratchColor);
        item.material.shininess = THREE.MathUtils.lerp(18, 48, hEase);

        if (hRaw < 0.5) {
          const flashT = hRaw / 0.5;
          scratchColor.copy(COLOR_EMISSIVE_IDLE).lerp(COLOR_FLASH, easeOutCubic(flashT));
          item.material.emissive.copy(scratchColor);
          item.material.emissiveIntensity = THREE.MathUtils.lerp(
            0.04,
            1.45,
            Math.sin(flashT * Math.PI * 0.5)
          );
        } else {
          const settleT = clamp01((hRaw - 0.5) / 0.5);
          scratchColor.copy(COLOR_FLASH).lerp(COLOR_HIGHLIGHT_EMISSIVE, easeInOutCubic(settleT));
          item.material.emissive.copy(scratchColor);
          item.material.emissiveIntensity = THREE.MathUtils.lerp(1.45, 0.72, easeOutCubic(settleT));
        }

        item.phase = hRaw >= 1 ? 'settled' : 'transitioning';
      } else {
        const dRaw = clamp01((elapsed - item.rowHighlightStart) / 0.38);
        const dEase = easeOutCubic(dRaw);
        item.mesh.position.set(item.baseX, item.baseY, THREE.MathUtils.lerp(0, -0.22, dEase));
        item.mesh.scale.setScalar(1.0);
        scratchColor.copy(COLOR_MATRIX).lerp(COLOR_DIM, dEase);
        item.material.color.copy(scratchColor);
        item.material.shininess = THREE.MathUtils.lerp(18, 12, dEase);
        item.material.emissive.copy(COLOR_EMISSIVE_IDLE);
        item.material.emissiveIntensity = THREE.MathUtils.lerp(0.04, 0.02, dEase);
        item.phase = dRaw >= 1 ? 'settled' : 'transitioning';
      }
    }

    // Sculptural 3/4 entrance camera arc settling dead-center for quote readability
    const camMoveP = easeOutQuart(clamp01(elapsed / 3.4));
    const camAngleY = THREE.MathUtils.lerp(-0.2, 0, camMoveP);
    const camAngleX = THREE.MathUtils.lerp(0.07, 0, camMoveP);
    const radius = Math.max(4.5, baseCamZ * THREE.MathUtils.lerp(1.12, 1.0, camMoveP));

    camera.position.set(
      Math.sin(camAngleY) * radius,
      Math.sin(camAngleX) * radius,
      Math.cos(camAngleY) * Math.cos(camAngleX) * radius
    );
    camera.lookAt(0, 0, 0);

    rootGroup.position.set(0, 0, 0);
    rootGroup.rotation.set(-py * 0.035, px * 0.06, 0);

    renderer.render(scene, camera);

    // Stop intro WebGL loop immediately when reveal begins so CSS dissolve runs with 0% GPU contention
    if (exiting) {
      renderer.setAnimationLoop(null);
      triggerRevealStart();
    }
  }

  /* ── Resize Observer ── */
  const ro = new ResizeObserver(() => {
    if (disposed || contextLost) return;
    size();
    if (reducedMotion) {
      applyFinalStaticPose();
    }
  });
  ro.observe(canvas);

  /* ── Context Loss / Restore ── */
  const onContextLost = (e: Event) => {
    e.preventDefault();
    contextLost = true;
    renderer.setAnimationLoop(null);
    onContextLostCb?.();
  };
  const onContextRestored = () => {
    contextLost = false;
    if (reducedMotion) {
      applyFinalStaticPose();
    }
  };
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);

  const timer = new THREE.Timer();
  timer.connect(document);

  let latestElapsed = 0.016;

  if (reducedMotion) {
    applyFinalStaticPose();
    reducedTimer = window.setTimeout(() => {
      reducedTimer = null;
      if (disposed || completed) return;
      if (!quoteFinished) {
        quoteFinished = true;
        onQuoteFinished?.();
      }
      if (!exiting && !pausedForFallback && (canExitRef ? canExitRef.current : true)) {
        exiting = true;
        triggerRevealStart();
        triggerComplete();
      }
    }, INTRO_TIMING.reducedMotionHold * 1000);
  } else {
    renderFrame(latestElapsed, 0.016);
    renderer.setAnimationLoop((timeMs) => {
      if (disposed || contextLost || completed || pausedForFallback || document.hidden) return;
      timer.update();
      if (minFrameInterval > 17 && timeMs - lastRenderMs < minFrameInterval * 0.9) return;
      lastRenderMs = timeMs;
      const dt = Math.min(0.08, Math.max(0.001, timer.getDelta()));
      latestElapsed += dt;
      renderFrame(latestElapsed, dt);
    });
  }

  const notifyReady = () => {
    if (disposed || completed || exiting || !quoteFinished) return;
    if (canExitRef && !canExitRef.current) return;
    exiting = true;
    renderer.setAnimationLoop(null);
    triggerRevealStart();
    if (reducedMotion) {
      triggerComplete();
    }
  };

  const pauseForFallback = () => {
    if (disposed || completed) return;
    pausedForFallback = true;
    renderer.setAnimationLoop(null);
  };

  const skip = () => {
    if (disposed || completed) return;
    if (reducedMotion) {
      if (reducedTimer !== null) {
        window.clearTimeout(reducedTimer);
        reducedTimer = null;
      }
      triggerRevealStart();
      triggerComplete();
      return;
    }
    if (!exiting) {
      exiting = true;
      renderer.setAnimationLoop(null);
      triggerRevealStart();
    }
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    if (reducedTimer !== null) {
      window.clearTimeout(reducedTimer);
      reducedTimer = null;
    }
    renderer.setAnimationLoop(null);
    timer.dispose();
    ro.disconnect();
    window.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    canvas.removeEventListener('webglcontextrestored', onContextRestored);

    for (const item of instances) {
      item.material.dispose();
    }
    ballGeo.dispose();
    ballMat.dispose();
    haloMat.dispose();
    commaGlowMat.dispose();
    glowTexture.dispose();
    impactGeo.dispose();
    impactMat.dispose();
    trailGeo.dispose();
    for (const tMesh of trailMeshes) {
      tMesh.material.dispose();
    }
    glyphRegistry.dispose();
    renderer.dispose();
  };

  return { skip, notifyReady, pauseForFallback, dispose };
}
