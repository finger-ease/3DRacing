import * as THREE from "three";

export const ROAD_WIDTH = 14;
export const TRACK_SAMPLES = 400;

const _up = new THREE.Vector3(0, 1, 0);

/* ------------------------------------------------------------------ */
/*  Circuit definition – hand-placed control points                   */
/* ------------------------------------------------------------------ */

export function createTrackCurve() {
  const coords = [
    [100, 52],  [60, 52],   [20, 54],
    [-18, 64],  [-44, 82],
    [-62, 94],  [-82, 88],
    [-100, 68], [-110, 42], [-106, 14],
    [-96, -10], [-82, -30], [-92, -48],
    [-76, -62], [-48, -70],
    [-10, -72], [28, -66],  [58, -54],
    [80, -38],  [94, -14],  [98, 14],
    [96, 38],
  ];
  const points = coords.map(([x, z]) => new THREE.Vector3(x, 0, z));
  return new THREE.CatmullRomCurve3(points, true, "catmullrom", 0.32);
}

/**
 * ミニマップ用：中心線ポリラインと境界（ワールド XZ）
 */
export function getMinimapPolylineData(curve, segments = 360) {
  const points = [];
  for (let i = 0; i <= segments; i++) {
    const p = curve.getPointAt(i / segments);
    points.push({ x: p.x, z: p.z });
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const q of points) {
    minX = Math.min(minX, q.x);
    maxX = Math.max(maxX, q.x);
    minZ = Math.min(minZ, q.z);
    maxZ = Math.max(maxZ, q.z);
  }
  const pad = ROAD_WIDTH * 0.85;
  minX -= pad;
  maxX += pad;
  minZ -= pad;
  maxZ += pad;
  const s0 = curve.getPointAt(0);
  const tan0 = curve.getTangentAt(0);
  const len = Math.hypot(tan0.x, tan0.z) || 1;
  const ux = tan0.x / len;
  const uz = tan0.z / len;
  const px = -uz;
  const pz = ux;
  const hw = ROAD_WIDTH * 0.48;
  return {
    points,
    minX,
    maxX,
    minZ,
    maxZ,
    startX: s0.x,
    startZ: s0.z,
    startLineX1: s0.x + px * hw,
    startLineZ1: s0.z + pz * hw,
    startLineX2: s0.x - px * hw,
    startLineZ2: s0.z - pz * hw,
  };
}

/* ------------------------------------------------------------------ */
/*  Projection – find nearest point on centre-line                    */
/* ------------------------------------------------------------------ */

export function getTrackProjection(curve, pos, samples = TRACK_SAMPLES) {
  let bestT = 0;
  let bestDist = Infinity;
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const p = curve.getPointAt(t);
    const d = p.distanceToSquared(pos);
    if (d < bestDist) {
      bestDist = d;
      bestT = t;
    }
  }
  const p = curve.getPointAt(bestT);
  const tan = curve.getTangentAt(bestT).normalize();
  const side = new THREE.Vector3().crossVectors(tan, _up).normalize();
  const delta = new THREE.Vector3().subVectors(pos, p);
  const lateral = delta.dot(side);
  return { t: bestT, lateral, point: p, tangent: tan, side };
}

/* ------------------------------------------------------------------ */
/*  Build all visible track geometry                                  */
/* ------------------------------------------------------------------ */

export function buildTrackMesh(curve) {
  const group = new THREE.Group();
  const segs = 480;
  const half = ROAD_WIDTH / 2;

  const leftEdge = [];
  const rightEdge = [];
  const roadPos = [];
  const roadUv = [];
  const roadIdx = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t).normalize();
    const side = new THREE.Vector3().crossVectors(tan, _up).normalize();
    const off = side.clone().multiplyScalar(half);

    const pL = p.clone().sub(off);
    const pR = p.clone().add(off);
    leftEdge.push(pL.clone());
    rightEdge.push(pR.clone());

    roadPos.push(pL.x, 0.02, pL.z, pR.x, 0.02, pR.z);
    roadUv.push(t * 12, 0, t * 12, 1);
  }

  for (let i = 0; i < segs; i++) {
    const b = i * 2;
    roadIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(roadPos, 3)
  );
  roadGeo.setAttribute("uv", new THREE.Float32BufferAttribute(roadUv, 2));
  roadGeo.setIndex(roadIdx);
  roadGeo.computeVertexNormals();

  const road = new THREE.Mesh(
    roadGeo,
    new THREE.MeshStandardMaterial({
      color: 0x3c4049,
      roughness: 0.92,
      metalness: 0.05,
    })
  );
  road.receiveShadow = true;
  group.add(road);

  addEdgeLine(group, leftEdge, 1);
  addEdgeLine(group, rightEdge, -1);

  addCurbRibbon(group, leftEdge, 0.22, 0.38, -1);
  addCurbRibbon(group, rightEdge, 0.22, 0.38, 1);

  buildStartLine(group, curve);

  return { group, innerEdge: leftEdge, outerEdge: rightEdge };
}

/* ------------------------------------------------------------------ */
/*  White edge lines (thin ribbon sitting on the road surface)        */
/* ------------------------------------------------------------------ */

function addEdgeLine(group, edge, dir) {
  const n = edge.length;
  const w = 0.22;
  const positions = [];
  const indices = [];

  for (let i = 0; i < n; i++) {
    const iPrev = i === 0 ? n - 2 : i - 1;
    const iNext = i === n - 1 ? 1 : i + 1;
    const tan = new THREE.Vector3()
      .subVectors(edge[iNext], edge[iPrev])
      .normalize();
    const side = new THREE.Vector3().crossVectors(tan, _up).normalize();

    const p = edge[i];
    positions.push(
      p.x,
      0.035,
      p.z,
      p.x + side.x * dir * w,
      0.035,
      p.z + side.z * dir * w
    );
  }

  for (let i = 0; i < n - 1; i++) {
    const b = i * 2;
    indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3)
  );
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  group.add(mesh);
}

/* ------------------------------------------------------------------ */
/*  Curb strips – ribbon mesh with red/white alternating stripes      */
/* ------------------------------------------------------------------ */

function addCurbRibbon(group, edge, h, w, dir) {
  const n = edge.length;
  const positions = [];
  const colors = [];
  const indices = [];

  let cumDist = 0;
  const dists = [0];
  for (let i = 1; i < n; i++) {
    cumDist += edge[i].distanceTo(edge[i - 1]);
    dists.push(cumDist);
  }
  const stripeLen = 2.8;

  for (let i = 0; i < n; i++) {
    const iPrev = i === 0 ? n - 2 : i - 1;
    const iNext = i === n - 1 ? 1 : i + 1;
    const tan = new THREE.Vector3()
      .subVectors(edge[iNext], edge[iPrev])
      .normalize();
    const side = new THREE.Vector3().crossVectors(tan, _up).normalize();

    const p = edge[i];
    const ox = p.x + side.x * dir * w;
    const oz = p.z + side.z * dir * w;

    positions.push(p.x, 0, p.z, p.x, h, p.z, ox, h, oz, ox, 0, oz);

    const isRed = Math.floor(dists[i] / stripeLen) % 2 === 0;
    const r = isRed ? 0.82 : 0.96;
    const g = isRed ? 0.18 : 0.96;
    const b = isRed ? 0.12 : 0.96;
    for (let v = 0; v < 4; v++) colors.push(r, g, b);
  }

  for (let i = 0; i < n - 1; i++) {
    const c = i * 4;
    const nc = (i + 1) * 4;
    indices.push(c + 1, nc + 1, c + 2, c + 2, nc + 1, nc + 2);
    indices.push(c, c + 1, nc, nc, c + 1, nc + 1);
    indices.push(c + 2, nc + 2, c + 3, c + 3, nc + 2, nc + 3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3)
  );
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.6,
      metalness: 0.08,
      side: THREE.DoubleSide,
    })
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
}

/* ------------------------------------------------------------------ */
/*  Start / finish line                                               */
/* ------------------------------------------------------------------ */

function buildStartLine(group, curve) {
  const p0 = curve.getPointAt(0);
  const tan0 = curve.getTangentAt(0).normalize();
  const side0 = new THREE.Vector3().crossVectors(tan0, _up).normalize();

  const stripeW = ROAD_WIDTH * 0.92;
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.04, stripeW),
    new THREE.MeshStandardMaterial({
      color: 0xf0f0f0,
      roughness: 0.4,
      emissive: 0x1a1a1a,
    })
  );
  stripe.position.copy(p0);
  stripe.position.y = 0.05;
  const basis = new THREE.Matrix4().makeBasis(tan0, _up, side0);
  stripe.quaternion.setFromRotationMatrix(basis);
  stripe.receiveShadow = true;
  group.add(stripe);

  const checkMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, stripeW),
    new THREE.MeshBasicMaterial({
      color: 0x00ff88,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
  );
  checkMesh.position.copy(p0);
  checkMesh.position.y = 0.06;
  checkMesh.quaternion.copy(stripe.quaternion);
  checkMesh.name = "startLine";
  group.add(checkMesh);
}

/* ------------------------------------------------------------------ */
/*  Collision – push car back inside road boundaries                  */
/* ------------------------------------------------------------------ */

export function constrainToTrack(curve, pos, carRadius = 1.1) {
  const proj = getTrackProjection(curve, pos);
  const maxLat = ROAD_WIDTH / 2 - carRadius - 0.15;
  if (Math.abs(proj.lateral) <= maxLat) return false;
  const push =
    -Math.sign(proj.lateral) * (Math.abs(proj.lateral) - maxLat);
  pos.addScaledVector(proj.side, push);
  return true;
}
