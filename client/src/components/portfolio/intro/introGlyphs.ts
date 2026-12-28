import * as THREE from 'three';

const EXTRUDE_OPTIONS: THREE.ExtrudeGeometryOptions = {
  depth: 0.22,
  bevelEnabled: true,
  bevelThickness: 0.028,
  bevelSize: 0.016,
  bevelSegments: 2,
  curveSegments: 10,
};

function ensureCCWShape(points: THREE.Vector2[], holes?: THREE.Path[]): THREE.Shape {
  const ordered = THREE.ShapeUtils.isClockWise(points) ? [...points].reverse() : points;
  const shape = new THREE.Shape(ordered);
  if (holes && holes.length > 0) {
    for (const hole of holes) {
      const holePts = hole.getPoints();
      const cwHole = THREE.ShapeUtils.isClockWise(holePts)
        ? hole
        : new THREE.Path([...holePts].reverse());
      shape.holes.push(cwHole);
    }
  }
  return shape;
}

function makeShapeI(): THREE.Shape {
  const pts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.22, 0),
    new THREE.Vector2(0.22, 1.0),
    new THREE.Vector2(0, 1.0),
  ];
  return ensureCCWShape(pts);
}

function makeShapeT(): THREE.Shape {
  const pts = [
    new THREE.Vector2(0.265, 0),
    new THREE.Vector2(0.475, 0),
    new THREE.Vector2(0.475, 0.805),
    new THREE.Vector2(0.74, 0.805),
    new THREE.Vector2(0.74, 1.0),
    new THREE.Vector2(0, 1.0),
    new THREE.Vector2(0, 0.805),
    new THREE.Vector2(0.265, 0.805),
  ];
  return ensureCCWShape(pts);
}

function makeShapeE(): THREE.Shape {
  const pts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.68, 0),
    new THREE.Vector2(0.68, 0.195),
    new THREE.Vector2(0.205, 0.195),
    new THREE.Vector2(0.205, 0.415),
    new THREE.Vector2(0.61, 0.415),
    new THREE.Vector2(0.61, 0.60),
    new THREE.Vector2(0.205, 0.60),
    new THREE.Vector2(0.205, 0.805),
    new THREE.Vector2(0.68, 0.805),
    new THREE.Vector2(0.68, 1.0),
    new THREE.Vector2(0, 1.0),
  ];
  return ensureCCWShape(pts);
}

function makeShapeM(): THREE.Shape {
  const pts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.195, 0),
    new THREE.Vector2(0.195, 0.61),
    new THREE.Vector2(0.415, 0.15),
    new THREE.Vector2(0.525, 0.15),
    new THREE.Vector2(0.745, 0.61),
    new THREE.Vector2(0.745, 0),
    new THREE.Vector2(0.94, 0),
    new THREE.Vector2(0.94, 1.0),
    new THREE.Vector2(0.70, 1.0),
    new THREE.Vector2(0.47, 0.50),
    new THREE.Vector2(0.24, 1.0),
    new THREE.Vector2(0, 1.0),
  ];
  return ensureCCWShape(pts);
}

function makeShapeK(): THREE.Shape {
  const pts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.21, 0),
    new THREE.Vector2(0.21, 0.36),
    new THREE.Vector2(0.325, 0.48),
    new THREE.Vector2(0.555, 0),
    new THREE.Vector2(0.78, 0),
    new THREE.Vector2(0.455, 0.60),
    new THREE.Vector2(0.76, 1.0),
    new THREE.Vector2(0.52, 1.0),
    new THREE.Vector2(0.21, 0.575),
    new THREE.Vector2(0.21, 1.0),
    new THREE.Vector2(0, 1.0),
  ];
  return ensureCCWShape(pts);
}

function makeShapeA(): THREE.Shape {
  const outer = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.215, 0),
    new THREE.Vector2(0.27, 0.21),
    new THREE.Vector2(0.55, 0.21),
    new THREE.Vector2(0.605, 0),
    new THREE.Vector2(0.82, 0),
    new THREE.Vector2(0.52, 1.0),
    new THREE.Vector2(0.30, 1.0),
  ];

  // CW inner counter triangle safely clear of outer edges for beveling
  const hole = new THREE.Path();
  hole.moveTo(0.41, 0.74);
  hole.lineTo(0.505, 0.385);
  hole.lineTo(0.315, 0.385);
  hole.closePath();

  return ensureCCWShape(outer, [hole]);
}

function makeShapeS(): THREE.Shape {
  const path = new THREE.CurvePath<THREE.Vector2>();
  path.add(
    new THREE.CubicBezierCurve(
      new THREE.Vector2(0.60, 0.80),
      new THREE.Vector2(0.54, 0.92),
      new THREE.Vector2(0.15, 0.92),
      new THREE.Vector2(0.15, 0.72)
    )
  );
  path.add(
    new THREE.CubicBezierCurve(
      new THREE.Vector2(0.15, 0.72),
      new THREE.Vector2(0.15, 0.55),
      new THREE.Vector2(0.60, 0.50),
      new THREE.Vector2(0.60, 0.28)
    )
  );
  path.add(
    new THREE.CubicBezierCurve(
      new THREE.Vector2(0.60, 0.28),
      new THREE.Vector2(0.60, 0.08),
      new THREE.Vector2(0.16, 0.08),
      new THREE.Vector2(0.10, 0.22)
    )
  );

  const samples = 26;
  const spine = path.getSpacedPoints(samples);
  const halfWidth = 0.098;

  const left: THREE.Vector2[] = [];
  const right: THREE.Vector2[] = [];

  for (let i = 0; i < spine.length; i++) {
    const prev = spine[Math.max(0, i - 1)];
    const next = spine[Math.min(spine.length - 1, i + 1)];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    // Left normal rotated +90 deg from tangent
    const nx = -ty / len;
    const ny = tx / len;

    left.push(new THREE.Vector2(spine[i].x + nx * halfWidth, spine[i].y + ny * halfWidth));
    right.push(new THREE.Vector2(spine[i].x - nx * halfWidth, spine[i].y - ny * halfWidth));
  }

  const polygon: THREE.Vector2[] = [...left, ...right.reverse()];
  return ensureCCWShape(polygon);
}

function makeShapeComma(): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(0.02, 0.21);
  shape.lineTo(0.215, 0.21);
  shape.lineTo(0.215, 0.045);
  shape.quadraticCurveTo(0.20, -0.075, 0.055, -0.14);
  shape.lineTo(0.005, -0.075);
  shape.quadraticCurveTo(0.085, -0.03, 0.095, 0.03);
  shape.lineTo(0.02, 0.03);
  shape.closePath();

  const pts = shape.getPoints(10);
  return ensureCCWShape(pts);
}

function buildExtrudedGlyph(shape: THREE.Shape): THREE.ExtrudeGeometry {
  const geo = new THREE.ExtrudeGeometry(shape, EXTRUDE_OPTIONS);
  geo.computeBoundingBox();
  const box = geo.boundingBox;

  if (box) {
    const centerX = -(box.min.x + box.max.x) * 0.5;
    // Preserve shared baseline at y = -0.5 and cap height at y = +0.5 for every glyph including '.' and ','
    const shiftY = -0.5;
    const centerZ = -(EXTRUDE_OPTIONS.depth ?? 0.22) * 0.5;
    geo.translate(centerX, shiftY, centerZ);
  }

  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export interface IntroGlyphRegistry {
  geometries: Map<string, THREE.ExtrudeGeometry>;
  dispose: () => void;
}

export function createIntroGlyphGeometries(): IntroGlyphRegistry {
  const geometries = new Map<string, THREE.ExtrudeGeometry>();

  geometries.set('M', buildExtrudedGlyph(makeShapeM()));
  geometries.set('I', buildExtrudedGlyph(makeShapeI()));
  geometries.set('S', buildExtrudedGlyph(makeShapeS()));
  geometries.set('T', buildExtrudedGlyph(makeShapeT()));
  geometries.set('A', buildExtrudedGlyph(makeShapeA()));
  geometries.set('K', buildExtrudedGlyph(makeShapeK()));
  geometries.set('E', buildExtrudedGlyph(makeShapeE()));
  geometries.set(',', buildExtrudedGlyph(makeShapeComma()));

  return {
    geometries,
    dispose: () => {
      for (const geo of geometries.values()) {
        geo.dispose();
      }
      geometries.clear();
    },
  };
}
