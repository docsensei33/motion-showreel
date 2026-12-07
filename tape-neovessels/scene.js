import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import {
  TUBE_VS, TUBE_FS, RBC_VS, RBC_FS, BAKE_FS, BG_VS, BG_FS,
  MOTE_VS, MOTE_FS, QUAD_VS, DOF_FS, COMP_FS, FINAL_FS,
} from './shaders.js';

// ------------------------------------------------------------------ setup
const params = new URLSearchParams(location.search);
const SCALE = parseFloat(params.get('scale') || '1');
const W = Math.round(1080 * SCALE);
const H = Math.round(1920 * SCALE);
export const FPS = 30;
export const DURATION = 9.0;

const TL = {
  inflStart: 0.4, inflEnd: 2.4,
  sproutStart: 1.3, sproutSpread: 1.9,
  nerveStart: 3.3, nerveSpread: 1.4,
  fireStart: 5.8,
  bursts: [6.0, 6.5, 6.9, 7.25, 7.55, 7.85, 8.15, 8.45],
};

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261207);
const rand = (a = 0, b = 1) => a + (b - a) * rng();
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const randUnit = () => {
  const u = rand(-1, 1), th = rand(0, Math.PI * 2), s = Math.sqrt(1 - u * u);
  return V3(s * Math.cos(th), s * Math.sin(th), u);
};
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const noise1 = (x) => 0.5 * Math.sin(x) + 0.3 * Math.sin(1.73 * x + 1.3) + 0.2 * Math.sin(3.11 * x + 2.1);

const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, alpha: false });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.autoClear = false;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, W / H, 0.05, 60);

// ------------------------------------------------------------------ shared uniforms
const U = {
  uTime: { value: 0 },
  uInfl: { value: 0 },
  uFire: { value: 0 },
  uBursts: { value: TL.bursts.slice() },
  uRimCol: { value: new THREE.Color() },
  uHaze: { value: new THREE.Color() },
  uAmb: { value: new THREE.Color() },
  uHazeDen: { value: 0.09 },
  uFlowPos: { value: 0 },
  uTrunkC: { value: 0 },
};

function tubeMaterial(define, extra = {}) {
  const m = new THREE.ShaderMaterial({
    vertexShader: TUBE_VS,
    fragmentShader: TUBE_FS,
    defines: { [define]: '' },
    uniforms: {
      ...U,
      uTipLen: { value: extra.tipLen ?? 0.09 },
      uRadiusScale: { value: 1 },
    },
    side: extra.side ?? THREE.FrontSide,
  });
  if (extra.transparent) {
    m.transparent = true;
    m.depthWrite = false;
    m.blending = THREE.CustomBlending;
    m.blendEquation = THREE.AddEquation;
    m.blendSrc = THREE.OneFactor;
    m.blendDst = THREE.OneMinusSrcAlphaFactor;
    m.blendEquationAlpha = THREE.AddEquation;
    m.blendSrcAlpha = THREE.ZeroFactor;
    m.blendDstAlpha = THREE.OneFactor;
  }
  return m;
}

// ------------------------------------------------------------------ curve helpers
function makeCurve(points) {
  const c = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  c.arcLengthDivisions = Math.max(300, points.length * 24);
  return c;
}
function sampleCurve(curve, step) {
  const L = curve.getLength();
  const segs = Math.max(4, Math.ceil(L / step));
  const pts = curve.getSpacedPoints(segs);
  const fr = curve.computeFrenetFrames(segs, false);
  return { L, segs, pts, T: fr.tangents, N: fr.normals, B: fr.binormals };
}

class TubeBuilder {
  constructor(radial) {
    this.radial = radial;
    this.pos = []; this.dir = []; this.tan = []; this.uv = []; this.rad = []; this.time = []; this.idx = [];
    this.vcount = 0;
  }
  add(smp, radiusFn, start, dur, seed) {
    const { L, segs, pts, T, N, B } = smp;
    const R = this.radial, base = this.vcount;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs, s = u * L, r = radiusFn(s, u);
      for (let j = 0; j <= R; j++) {
        const th = (j / R) * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th);
        this.pos.push(pts[i].x, pts[i].y, pts[i].z);
        this.dir.push(N[i].x * c + B[i].x * sn, N[i].y * c + B[i].y * sn, N[i].z * c + B[i].z * sn);
        this.tan.push(T[i].x, T[i].y, T[i].z);
        this.uv.push(u, j / R);
        this.rad.push(r);
        this.time.push(start, dur, seed, L);
      }
    }
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < R; j++) {
        const a = base + i * (R + 1) + j, b = base + (i + 1) * (R + 1) + j, c = b + 1, d = a + 1;
        this.idx.push(a, d, b, b, d, c);
      }
    }
    this.vcount += (segs + 1) * (R + 1);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('aDir', new THREE.Float32BufferAttribute(this.dir, 3));
    g.setAttribute('aTan', new THREE.Float32BufferAttribute(this.tan, 3));
    g.setAttribute('aUv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aRadius', new THREE.Float32BufferAttribute(this.rad, 1));
    g.setAttribute('aTime', new THREE.Float32BufferAttribute(this.time, 4));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.idx), 1));
    return g;
  }
}
function addMesh(geo, mat, order = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  m.renderOrder = order;
  scene.add(m);
  return m;
}

// ------------------------------------------------------------------ main vessel (arteriole)
const VR = 0.24;
const vesselCurve = makeCurve([
  V3(-1.55, -3.4, -0.7), V3(-0.95, -1.8, -0.18), V3(-0.3, -0.5, 0.05),
  V3(0.22, 0.6, 0.0), V3(0.72, 1.8, -0.25), V3(1.4, 3.4, -0.75),
]);
const vSamp = sampleCurve(vesselCurve, 0.01);
{
  const outer = new TubeBuilder(40);
  outer.add(vSamp, () => VR, -100, 1, 0.1);
  const inner = new TubeBuilder(40);
  inner.add(vSamp, () => VR * 0.94, -100, 1, 0.2);
  const wallMat = tubeMaterial('WALL', { transparent: true, tipLen: 0.001 });
  const innerMat = tubeMaterial('INNER', { side: THREE.BackSide, tipLen: 0.001 });
  var wallMesh = addMesh(outer.build(), wallMat, 10);
  var innerMesh = addMesh(inner.build(), innerMat, 0);
}
function nearestOnVessel(p) {
  let best = 1e9, bi = 0;
  for (let i = 0; i < vSamp.pts.length; i += 3) {
    const d = p.distanceToSquared(vSamp.pts[i]);
    if (d < best) { best = d; bi = i; }
  }
  return { i: bi, d: Math.sqrt(best), p: vSamp.pts[bi] };
}

// ------------------------------------------------------------------ nerve trunk (behind, crossing)
const TR = 0.085;
const trunkCurve = makeCurve([
  V3(2.3, -3.1, -1.45), V3(1.35, -1.6, -1.0), V3(0.75, -0.75, -0.85), V3(0.1, -0.1, -0.95),
  V3(-0.35, 0.65, -0.82), V3(-0.95, 1.4, -1.0), V3(-1.9, 3.1, -1.4),
]);
const tSamp = sampleCurve(trunkCurve, 0.01);
{
  const tb = new TubeBuilder(24);
  tb.add(tSamp, (s) => TR * (1 + 0.06 * noise1(s * 3.0)), -100, 1, 0.3);
  addMesh(tb.build(), tubeMaterial('TRUNK', { tipLen: 0.001 }));
}
function nearestOnTrunk(p) {
  let best = 1e9, bi = 0;
  for (let i = 0; i < tSamp.pts.length; i++) {
    const d = p.distanceToSquared(tSamp.pts[i]);
    if (d < best) { best = d; bi = i; }
  }
  return { i: bi, d: Math.sqrt(best), p: tSamp.pts[bi], s: (bi / tSamp.segs) * tSamp.L };
}
U.uTrunkC.value = nearestOnTrunk(V3(0.0, 0.1, 0.2)).s;

// ------------------------------------------------------------------ neovessels (angiogenesis)
const NEO_SPEED = 0.8;
const NEO_TIP = 0.09;
const neo = [];

function walk(start, dir0, length, curl, jitter) {
  const pts = [start.clone()];
  let p = start.clone();
  const d = dir0.clone().normalize();
  const axis = randUnit();
  const step = 0.03;
  const n = Math.ceil(length / step);
  for (let i = 1; i <= n; i++) {
    axis.add(randUnit().multiplyScalar(0.3)).normalize();
    d.add(new THREE.Vector3().crossVectors(axis, d).multiplyScalar(curl));
    d.add(randUnit().multiplyScalar(jitter));
    const nv = nearestOnVessel(p);
    if (nv.d < VR + 0.13 && i > 1) d.add(p.clone().sub(nv.p).normalize().multiplyScalar(0.7));
    if (nv.d > 0.95) d.add(nv.p.clone().sub(p).normalize().multiplyScalar(0.35));
    if (p.z > 0.5) d.z -= 0.35;
    if (p.z < -0.75) d.z += 0.3;
    if (p.y > 1.1) d.y -= 0.3;
    if (p.y < -1.0) d.y += 0.3;
    d.normalize();
    p = p.clone().add(d.clone().multiplyScalar(step));
    pts.push(p);
  }
  return pts;
}
function subsample(pts, k) {
  const out = [];
  for (let i = 0; i < pts.length; i += k) out.push(pts[i]);
  if (out[out.length - 1] !== pts[pts.length - 1]) out.push(pts[pts.length - 1]);
  return out;
}
const neoBuilder = new TubeBuilder(10);

function makeNeo(startP, dir, length, r0, r1, start, depth, parent) {
  const raw = walk(startP, dir, length, rand(0.06, 0.13), rand(0.1, 0.17));
  const curve = makeCurve(subsample(raw, 3));
  const smp = sampleCurve(curve, 0.012);
  const seed = rand(0, 1);
  // rounded, closed start of the tube (it begins inside the parent vessel)
  const cap = (s) => { const x = Math.min(1, s / (r0 * 1.2)); return Math.sqrt(Math.max(0, 1 - (1 - x) * (1 - x))); };
  const radiusFn = (s, u) => lerp(r0, r1, Math.pow(u, 0.7)) * (1 + 0.3 * noise1(s * 9.0 + seed * 40.0)) * cap(s);
  const dur = (smp.L / NEO_SPEED) * rand(0.85, 1.15);
  const rec = { smp, radiusFn, start, dur, seed, depth, L: smp.L, kids: [], parent };
  neo.push(rec);
  neoBuilder.add(smp, radiusFn, start, dur, seed);
  const nKids = depth === 0 ? randInt(2, 4) : depth === 1 ? randInt(1, 2) : depth === 2 ? randInt(0, 1) : 0;
  for (let k = 0; k < nKids; k++) {
    const uB = rand(0.22, 0.75);
    const idx = Math.round(uB * smp.segs);
    const P = smp.pts[idx], T = smp.T[idx];
    let kd = T.clone().add(randUnit().multiplyScalar(1.3)).normalize();
    if (kd.dot(T) > 0.8) kd = kd.add(randUnit()).normalize();
    const tipU = NEO_TIP / smp.L;
    const kidStart = start + dur * (1 - Math.sqrt(Math.max(0, 1 - uB / (1 + tipU))));
    const kid = makeNeo(P.clone(), kd, length * rand(0.35, 0.6), radiusFn(uB * smp.L, uB) * 0.78, r1 * 0.85,
      kidStart, depth + 1, rec);
    kid.branchU = uB;
    rec.kids.push(kid);
  }
  return rec;
}

const primaries = [];
{
  const nP = 12;
  const order = [...Array(nP).keys()].sort(() => rng() - 0.5);
  for (let i = 0; i < nP; i++) {
    const u = lerp(0.39, 0.63, (i + rand(0.1, 0.9)) / nP);
    const idx = Math.round(u * vSamp.segs);
    const P = vSamp.pts[idx], N = vSamp.N[idx], B = vSamp.B[idx], T = vSamp.T[idx];
    let dir;
    for (let tries = 0; tries < 40; tries++) {
      const th = rand(0, Math.PI * 2);
      dir = N.clone().multiplyScalar(Math.cos(th)).add(B.clone().multiplyScalar(Math.sin(th)));
      if (dir.z > -0.45 && dir.z < 0.6) break;
    }
    const sp = P.clone().add(dir.clone().multiplyScalar(VR * 0.85));
    const d0 = dir.clone().add(T.clone().multiplyScalar(rand(-0.25, 0.25))).normalize();
    const start = TL.sproutStart + (order[i] / (nP - 1)) * TL.sproutSpread + rand(-0.08, 0.08);
    primaries.push(makeNeo(sp, d0, rand(1.1, 1.8), rand(0.038, 0.046), 0.02, start, 0, null));
  }
}
addMesh(neoBuilder.build(), tubeMaterial('NEO', { tipLen: NEO_TIP }));

// ------------------------------------------------------------------ nerve fibres following the neovessels
const NERVE_SPEED = 1.05;
const NERVE_TIP = 0.05;
const NR = 0.0092;
const nerveBuilder = new TubeBuilder(8);
const nerves = [];

function smoothPts(pts, iters, keepEnds = true) {
  let p = pts.map((v) => v.clone());
  for (let k = 0; k < iters; k++) {
    const q = p.map((v) => v.clone());
    for (let i = 1; i < p.length - 1; i++) q[i] = p[i - 1].clone().add(p[i + 1]).multiplyScalar(0.25).add(p[i].clone().multiplyScalar(0.5));
    if (!keepEnds) { q[0] = p[0]; q[p.length - 1] = p[p.length - 1]; }
    p = q;
  }
  return p;
}
function pushOutOfVessel(pts, margin) {
  for (const p of pts) {
    let best = 1e9, bi = 0;
    for (let i = 0; i < vSamp.pts.length; i += 2) {
      const d = p.distanceToSquared(vSamp.pts[i]);
      if (d < best) { best = d; bi = i; }
    }
    const c = vSamp.pts[bi], d = Math.sqrt(best);
    if (d < VR + margin) p.copy(c.clone().add(p.clone().sub(c).normalize().multiplyScalar(VR + margin)));
  }
}
function helixAlong(rec, s0, s1, phi0, twist, gap) {
  const out = [];
  const { smp } = rec;
  const n = Math.max(3, Math.ceil((s1 - s0) / 0.025));
  for (let i = 0; i <= n; i++) {
    const s = lerp(s0, s1, i / n);
    const idx = Math.min(smp.segs, Math.round((s / smp.L) * smp.segs));
    const r = rec.radiusFn(s, s / smp.L) + NR + gap;
    const ph = phi0 + s * twist;
    out.push(smp.pts[idx].clone()
      .add(smp.N[idx].clone().multiplyScalar(Math.cos(ph) * r))
      .add(smp.B[idx].clone().multiplyScalar(Math.sin(ph) * r)));
  }
  return out;
}
function growthX(uFront, L, tip) {
  // time fraction at which the growth front reaches arc fraction uFront (easeOutQuad growth)
  const g = clamp01(uFront / (1 + tip / L));
  return 1 - Math.sqrt(1 - g);
}

function addNerve(pts, start, dur, beadFrom, radiusBase = NR, ending = true) {
  const curve = makeCurve(pts);
  const smp = sampleCurve(curve, 0.008);
  const seed = rand(0, 1);
  const L = smp.L;
  const radiusFn = (s, u) => {
    let r = radiusBase * (1 + 0.12 * noise1(s * 20 + seed * 30));
    if (s > beadFrom) r *= 1 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(s * 68 + seed * 20), 10) * smooth(beadFrom, beadFrom + 0.1, s);
    r *= lerp(1, 0.55, smooth(0.8, 1.0, u));
    if (!ending) r *= lerp(0.55, 1, smooth(0, 0.03, s));
    return r;
  };
  nerveBuilder.add(smp, radiusFn, start, dur, seed);
  const rec = { smp, start, dur, L, seed };
  nerves.push(rec);
  if (ending) {
    // free nerve endings: a few short, thin twigs fanning out near the end
    const nE = randInt(2, 3);
    for (let e = 0; e < nE; e++) {
      const uB = rand(0.86, 0.99);
      const idx = Math.round(uB * smp.segs);
      const P = smp.pts[idx], T = smp.T[idx];
      const d = T.clone().add(randUnit().multiplyScalar(1.4)).normalize();
      const raw = [P.clone()];
      let p = P.clone();
      const len = rand(0.07, 0.17);
      for (let k = 0; k < Math.ceil(len / 0.015); k++) {
        d.add(randUnit().multiplyScalar(0.45)).normalize();
        p = p.clone().add(d.clone().multiplyScalar(0.015));
        raw.push(p);
      }
      const ts = start + dur * growthX(uB, L, NERVE_TIP);
      addNerve(raw, ts, Math.max(0.35, len / NERVE_SPEED * 2.2), 0.0, radiusBase * 0.62, false);
    }
  }
  return rec;
}

for (const rec of primaries) {
  if (rng() > 0.86) continue;
  const count = rng() < 0.4 ? 2 : 1;
  for (let c = 0; c < count; c++) {
    const L = rec.L;
    const sA = L * 0.06;
    const sB = L * rand(0.78, 1.0);
    const phi0 = rand(0, Math.PI * 2) + c * Math.PI;
    const twist = (rng() < 0.5 ? -1 : 1) * rand(9, 16);
    const hel = helixAlong(rec, sA, sB, phi0, twist, 0.004);
    // approach path from the nerve trunk to the base of the sprout
    const base = hel[0];
    const tn = nearestOnTrunk(base);
    const A = tn.p.clone().add(base.clone().sub(tn.p).normalize().multiplyScalar(TR * 0.7));
    const ctrl1 = A.clone().add(base.clone().sub(tn.p).normalize().multiplyScalar(0.35)).add(randUnit().multiplyScalar(0.12));
    const ctrl2 = base.clone().sub(rec.smp.T[0].clone().multiplyScalar(0.25));
    const app = [];
    const nA = 26;
    for (let i = 0; i < nA; i++) {
      const t = i / nA, it = 1 - t;
      app.push(A.clone().multiplyScalar(it * it * it)
        .add(ctrl1.clone().multiplyScalar(3 * it * it * t))
        .add(ctrl2.clone().multiplyScalar(3 * it * t * t))
        .add(base.clone().multiplyScalar(t * t * t)));
    }
    for (let k = 0; k < 4; k++) { pushOutOfVessel(app, 0.04 + NR); }
    let path = smoothPts(app.concat(hel.slice(1)), 2);
    pushOutOfVessel(path.slice(0, nA), 0.03 + NR);
    // let the fibre wander a bit beyond the vessel tip
    const last = path[path.length - 1], prev = path[path.length - 3];
    const d = last.clone().sub(prev).normalize();
    let p = last.clone();
    const extra = rand(0.08, 0.22);
    for (let k = 0; k < Math.ceil(extra / 0.02); k++) {
      d.add(randUnit().multiplyScalar(0.3)).normalize();
      p = p.clone().add(d.clone().multiplyScalar(0.02));
      path.push(p);
    }
    const approachLen = app.reduce((acc, v, i) => (i ? acc + v.distanceTo(app[i - 1]) : 0), 0);
    const totalLen = approachLen + (sB - sA) * 1.4 + extra;
    const start = Math.max(rec.start + rec.dur * 0.55, TL.nerveStart + rand(0, TL.nerveSpread));
    const dur = Math.min(2.3, Math.max(1.1, totalLen / NERVE_SPEED));
    const nrec = addNerve(path, start, dur, approachLen + 0.05);
    // fibres also follow some of the side branches
    for (const kid of rec.kids) {
      if (rng() > 0.6) continue;
      const hk = helixAlong(kid, 0, kid.L * rand(0.7, 1.0), rand(0, 6.28), (rng() < 0.5 ? -1 : 1) * rand(9, 16), 0.004);
      const junction = approachLen + kid.branchU * (sB - sA) * 1.4;
      const ks = Math.max(start + dur * growthX(junction / nrec.L, nrec.L, NERVE_TIP), kid.start + kid.dur * 0.5);
      const kdur = Math.min(1.8, Math.max(0.8, kid.L * 1.4 / NERVE_SPEED));
      addNerve(hk, ks, kdur, 0.03);
    }
  }
}
addMesh(nerveBuilder.build(), tubeMaterial('NERVE', { tipLen: NERVE_TIP }));

// ------------------------------------------------------------------ context: collagen bundles, deep venule
{


  const vb = new TubeBuilder(20);
  const ven = makeCurve([V3(2.4, -2.0, -1.4), V3(0.9, -0.9, -1.35), V3(-0.4, 0.4, -1.55), V3(-2.4, 1.1, -1.7)]);
  vb.add(sampleCurve(ven, 0.02), (s) => 0.16 * (1 + 0.1 * noise1(s * 3)), -100, 1, 0.7);
  addMesh(vb.build(), tubeMaterial('VENULE', { tipLen: 0.001 }));
}

// ------------------------------------------------------------------ background tissue
const bakeRT = new THREE.WebGLRenderTarget(2048, 2048, { type: THREE.UnsignedByteType });
{
  const q = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: QUAD_VS, fragmentShader: BAKE_FS }));
  renderer.setRenderTarget(bakeRT);
  q.render(renderer);
  renderer.setRenderTarget(null);
}
{
  const g = new THREE.PlaneGeometry(16, 26, 90, 140);
  const m = new THREE.ShaderMaterial({
    vertexShader: BG_VS, fragmentShader: BG_FS,
    uniforms: { ...U, tBake: { value: bakeRT.texture } },
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(0, 0, -3.3);
  mesh.frustumCulled = false;
  scene.add(mesh);
}

// ------------------------------------------------------------------ red blood cells inside the arteriole
const RBC_R = 0.052;
const NRBC = 340;
let rbcMesh;
const rbcState = [];
{
  const prof = [];
  const n = 18;
  const hFn = (x) => RBC_R * Math.sqrt(Math.max(0, 1 - x * x)) * (0.12 + 0.9 * x * x - 0.75 * x ** 4);
  for (let i = 0; i <= n; i++) { const x = i / n; prof.push(new THREE.Vector2(x * RBC_R, hFn(x))); }
  for (let i = n - 1; i >= 0; i--) { const x = i / n; prof.push(new THREE.Vector2(x * RBC_R, -hFn(x))); }
  const g = new THREE.LatheGeometry(prof, 26);
  g.computeVertexNormals();
  const m = new THREE.ShaderMaterial({ vertexShader: RBC_VS, fragmentShader: RBC_FS, uniforms: { ...U }, side: THREE.DoubleSide });
  rbcMesh = new THREE.InstancedMesh(g, m, NRBC);
  rbcMesh.frustumCulled = false;
  rbcMesh.renderOrder = 1;
  scene.add(rbcMesh);
  for (let i = 0; i < NRBC; i++) {
    rbcState.push({
      u0: rand(0, 1), k: rand(0.82, 1.12), rho: Math.sqrt(rand(0, 1)) * (VR * 0.94 - RBC_R * 1.25), phi: rand(0, Math.PI * 2),
      axis: randUnit(), w: rand(-2.5, 2.5), a0: rand(0, 6.28), axis2: randUnit(),
    });
  }
}
const flowSpeed = (t) => 0.42 * (1 + 0.9 * smooth(TL.inflStart, TL.inflEnd, t)) * (1 + 0.55 * Math.pow(Math.max(0, Math.sin(2 * Math.PI * 1.15 * t)), 2));
function flowPos(t) {
  let acc = 0;
  const dt = 1 / 600;
  for (let x = 0; x < t; x += dt) acc += flowSpeed(x) * Math.min(dt, t - x);
  return acc;
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _s = V3(1, 1, 1), _p = V3(0, 0, 0);
function updateRBC(t, dil) {
  const fp = flowPos(t);
  U.uFlowPos.value = fp;
  for (let i = 0; i < NRBC; i++) {
    const st = rbcState[i];
    const u = ((st.u0 + (fp * st.k) / vSamp.L) % 1 + 1) % 1;
    const idx = Math.min(vSamp.segs, Math.round(u * vSamp.segs));
    const phi = st.phi + 0.3 * Math.sin(t * 0.8 + i);
    _p.copy(vSamp.pts[idx])
      .addScaledVector(vSamp.N[idx], Math.cos(phi) * st.rho * dil)
      .addScaledVector(vSamp.B[idx], Math.sin(phi) * st.rho * dil);
    _q.setFromAxisAngle(st.axis, st.a0 + st.w * t);
    _q2.setFromAxisAngle(st.axis2, 0.6 * Math.sin(t * 1.3 + i));
    _q.multiply(_q2);
    _m.compose(_p, _q, _s);
    rbcMesh.setMatrixAt(i, _m);
  }
  rbcMesh.instanceMatrix.needsUpdate = true;
}

// ------------------------------------------------------------------ floating motes (cells / exudate)
const moteScene = new THREE.Scene();
const moteMat = new THREE.ShaderMaterial({
  vertexShader: MOTE_VS, fragmentShader: MOTE_FS,
  uniforms: {
    uTime: U.uTime, uInfl: U.uInfl,
    uFocus: { value: 5 }, uAperture: { value: 40 }, uPxPerUnit: { value: H / (2 * Math.tan(THREE.MathUtils.degToRad(15))) },
    tDepth: { value: null }, uRes: { value: new THREE.Vector2(W, H) },
  },
  transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
});
{
  const pos = [], data = [], col = [], vel = [];
  // ambient particles throughout the volume, many close to the lens
  for (let i = 0; i < 300; i++) {
    const near = i < 70;
    const z = near ? rand(1.2, 5.2) : rand(-2.4, 1.2);
    const spread = near ? 0.55 + (z - 1.2) * 0.12 : 1.0;
    pos.push(rand(-1.6, 1.6) * spread, rand(-2.8, 2.8) * spread, z);
    data.push(rand(0, 1), rand(-1, 2.5), rand(0.008, 0.028), 0);
    const warm = rand(0, 1);
    col.push(...[1.0, lerp(0.55, 0.85, warm), lerp(0.5, 0.75, warm)].map((v) => v * rand(0.25, 0.55)));
    vel.push(rand(-0.02, 0.02), rand(0.005, 0.03), rand(-0.02, 0.02));
  }
  // leaking plasma / blood droplets around the fresh neovessels
  for (let i = 0; i < 320; i++) {
    const rec = neo[Math.floor(rand(0, neo.length))];
    const u = rand(0.1, 1.0);
    const idx = Math.round(u * rec.smp.segs);
    const P = rec.smp.pts[idx].clone().add(randUnit().multiplyScalar(rand(0.03, 0.12)));
    pos.push(P.x, P.y, P.z);
    const appear = rec.start + rec.dur * growthX(u, rec.L, NEO_TIP) + rand(0.1, 0.6);
    data.push(rand(0, 1), appear, rand(0.006, 0.016), 1);
    col.push(...[1.0, rand(0.12, 0.3), rand(0.05, 0.12)].map((v) => v * rand(0.4, 0.9)));
    const out = randUnit().multiplyScalar(rand(0.02, 0.07));
    vel.push(out.x, out.y, out.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aData', new THREE.Float32BufferAttribute(data, 4));
  g.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aVel', new THREE.Float32BufferAttribute(vel, 3));
  const pts = new THREE.Points(g, moteMat);
  pts.frustumCulled = false;
  moteScene.add(pts);
}

// ------------------------------------------------------------------ post-processing chain
const rtScene = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
const rtHalf = new THREE.WebGLRenderTarget(Math.round(W / 2), Math.round(H / 2), { type: THREE.HalfFloatType });
const rtComp = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType });
moteMat.uniforms.tDepth.value = rtScene.texture;

const MAXCOC = 26 * SCALE;
const dofQuad = new FullScreenQuad(new THREE.ShaderMaterial({
  vertexShader: QUAD_VS, fragmentShader: DOF_FS,
  uniforms: {
    tColor: { value: rtScene.texture }, uTexel: { value: new THREE.Vector2(1 / W, 1 / H) },
    uFocus: { value: 5 }, uAperture: { value: 40 }, uMaxCoc: { value: MAXCOC },
  },
}));
const compQuad = new FullScreenQuad(new THREE.ShaderMaterial({
  vertexShader: QUAD_VS, fragmentShader: COMP_FS,
  uniforms: {
    tSharp: { value: rtScene.texture }, tBlur: { value: rtHalf.texture },
    uFocus: { value: 5 }, uAperture: { value: 40 }, uMaxCoc: { value: MAXCOC },
  },
}));
const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.35, 0.45, 1.25);
const finalQuad = new FullScreenQuad(new THREE.ShaderMaterial({
  vertexShader: QUAD_VS, fragmentShader: FINAL_FS,
  uniforms: {
    tColor: { value: rtComp.texture }, uTime: U.uTime, uFlash: { value: 0 }, uExposure: { value: 1 },
    uRes: { value: new THREE.Vector2(W, H) },
  },
}));

// ------------------------------------------------------------------ animation
const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
function keyed(keys, t) {
  // smooth piecewise interpolation between [time, value] keys
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, v0] = keys[i], [t1, v1] = keys[i + 1];
    if (t <= t1) {
      const x = (t - t0) / (t1 - t0);
      const e = x * x * (3 - 2 * x);
      return v0 + (v1 - v0) * e;
    }
  }
  return keys[keys.length - 1][1];
}
const burstRand = TL.bursts.map(() => randUnit());
const colHealthyRim = new THREE.Color(1.0, 0.42, 0.36), colInflRim = new THREE.Color(1.0, 0.16, 0.09);
const colHealthyHaze = new THREE.Color(0.075, 0.02, 0.02), colInflHaze = new THREE.Color(0.085, 0.008, 0.006);
const colHealthyAmb = new THREE.Color(0.045, 0.018, 0.018), colInflAmb = new THREE.Color(0.05, 0.01, 0.008);

function setTime(t) {
  U.uTime.value = t;
  const infl = smooth(TL.inflStart, TL.inflEnd, t);
  U.uInfl.value = infl;
  U.uFire.value = smooth(TL.fireStart, TL.fireStart + 0.25, t);
  U.uRimCol.value.copy(colHealthyRim).lerp(colInflRim, infl);
  U.uHaze.value.copy(colHealthyHaze).lerp(colInflHaze, infl);
  U.uAmb.value.copy(colHealthyAmb).lerp(colInflAmb, infl);

  // vessel dilation + heartbeat
  const beat = Math.pow(Math.max(0, Math.sin(2 * Math.PI * 1.15 * t)), 3);
  const dil = 1 + 0.035 * infl + 0.01 * beat * (1 + infl);
  wallMesh.material.uniforms.uRadiusScale.value = dil;
  innerMesh.material.uniforms.uRadiusScale.value = dil;
  updateRBC(t, dil);

  // bursts of pain signals
  let flash = 0, shake = V3(0, 0, 0);
  TL.bursts.forEach((tb, i) => {
    const dt = t - tb;
    if (dt >= 0) {
      const e = Math.exp(-dt * 8.0);
      flash += e * lerp(0.2, 0.45, i / (TL.bursts.length - 1));
      shake.addScaledVector(burstRand[i], Math.exp(-dt * 11) * Math.sin(dt * 60) * 0.012);
    }
  });

  // camera: push in through the tissue with a slow orbit and a hand-held drift
  const dist = keyed([[0, 8.3], [2.2, 6.7], [4.6, 5.5], [6.4, 4.9], [9.0, 4.15]], t);
  const az = keyed([[0, 0.42], [4.0, 0.1], [9.0, -0.2]], t);
  const el = keyed([[0, -0.16], [5.0, 0.0], [9.0, 0.1]], t);
  const tgt = V3(keyed([[0, -0.1], [9, 0.02]], t), keyed([[0, -0.35], [4.5, 0.0], [9, 0.12]], t), keyed([[0, 0.0], [9, 0.12]], t));
  const hand = V3(
    0.6 * Math.sin(t * 0.9 + 1.0) + 0.4 * Math.sin(t * 2.3 + 0.3),
    0.6 * Math.sin(t * 0.7 + 2.0) + 0.4 * Math.sin(t * 1.9 + 1.4),
    0.5 * Math.sin(t * 0.6 + 0.5),
  ).multiplyScalar(0.012 * dist / 4);
  camera.position.set(
    tgt.x + dist * Math.sin(az) * Math.cos(el),
    tgt.y + dist * Math.sin(el),
    tgt.z + dist * Math.cos(az) * Math.cos(el),
  ).add(hand).add(shake);
  camera.up.set(Math.sin(0.05 * Math.sin(t * 0.5) - 0.06), 1, 0).normalize();
  camera.lookAt(tgt.clone().add(shake.clone().multiplyScalar(0.5)));
  camera.updateMatrixWorld();

  // focus: rack focus in at the start, then hold on the sprouting cluster
  const subj = camera.position.distanceTo(V3(0.0, 0.05, 0.15));
  const focus = lerp(subj * 0.45, subj, smooth(0.0, 0.9, t));
  const aperture = 44 * SCALE;
  for (const q of [dofQuad, compQuad]) {
    q.material.uniforms.uFocus.value = focus;
    q.material.uniforms.uAperture.value = aperture;
  }
  moteMat.uniforms.uFocus.value = focus;
  moteMat.uniforms.uAperture.value = aperture;

  bloom.strength = 0.35 + 0.1 * U.uFire.value + flash * 0.1;
  finalQuad.material.uniforms.uFlash.value = flash;
  finalQuad.material.uniforms.uExposure.value = 1.0 + flash * 0.06;
}

function render() {
  const dbg = window.DBG || {};
  wallMesh.visible = !dbg.noWall;
  innerMesh.visible = !dbg.noInner;
  renderer.setRenderTarget(rtScene);
  renderer.setClearColor(0x000000, 40.0);
  renderer.clear();
  renderer.render(scene, camera);

  renderer.setRenderTarget(rtHalf);
  dofQuad.render(renderer);
  renderer.setRenderTarget(rtComp);
  compQuad.material.uniforms.uMaxCoc.value = dbg.noDof ? 0.0 : MAXCOC;
  compQuad.render(renderer);

  renderer.setRenderTarget(rtComp);
  if (!dbg.noMotes) renderer.render(moteScene, camera);

  if (!dbg.noBloom) bloom.render(renderer, null, rtComp, 0, false);

  renderer.setRenderTarget(null);
  finalQuad.render(renderer);
}

window.TOTAL_FRAMES = Math.round(DURATION * FPS);
window.renderFrame = (f) => {
  setTime(f / FPS);
  render();
  return renderer.domElement.toDataURL('image/png');
};
window.renderTime = (t) => {
  setTime(t);
  render();
  return renderer.domElement.toDataURL('image/png');
};
window.stats = { neo: neo.length, nerves: nerves.length };
window.ready = true;
