// Superviviente procedural: malla "skinned" con anatomía (músculo, ropa con volumen, cara, manos), 18 huesos,
// piernas con IK y ciclo de marcha sin deslizamiento, brazos con IK hacia el arma, resortes secundarios (mochila, cabeza).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildWeapon, WEAPONS } from './weapons.js';
import CLIPS from './clips.json';

// nombre, padre, x, y, z (local). Cuerpo mirando a +Z; su izquierda es +X.
const DEF = [
  ['hips', -1, 0, 0.93, 0], ['spine', 0, 0, 0.08, 0], ['chest', 1, 0, 0.2, 0], ['neck', 2, 0, 0.27, 0], ['head', 3, 0, 0.1, 0],
  ['uarmL', 2, 0.265, 0.21, 0], ['farmL', 5, 0, -0.28, 0], ['handL', 6, 0, -0.27, 0],
  ['uarmR', 2, -0.265, 0.21, 0], ['farmR', 8, 0, -0.28, 0], ['handR', 9, 0, -0.27, 0],
  ['thighL', 0, 0.09, -0.04, 0], ['shinL', 11, 0, -0.42, 0], ['footL', 12, 0, -0.39, 0],
  ['thighR', 0, -0.09, -0.04, 0], ['shinR', 14, 0, -0.42, 0], ['footR', 15, 0, -0.39, 0],
  ['pack', 2, 0, 0.12, -0.19]
];
const NAMES = DEF.map((d) => d[0]);
const I = {}; NAMES.forEach((n, i) => (I[n] = i));

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sm = (t) => t * t * (3 - 2 * t);

// ---------- Animaciones de captura de movimiento (CMU Mocap, retargeteadas a este esqueleto) ----------
// walk: caminata relajada | run: carrera encorvada | sneak: caminar agachado. Ciclos que empiezan con la pierna izquierda adelante.
const CL = {};
for (const key of ['walk', 'run', 'sneak']) {
  const c = CLIPS[key], q = {};
  for (const n in c.q) { const a = c.q[n], o = []; for (let i = 0; i < c.n; i++) o.push(new THREE.Quaternion(a[i * 4], a[i * 4 + 1], a[i * 4 + 2], a[i * 4 + 3])); q[n] = o; }
  CL[key] = { n: c.n, T: c.T, L: c.speed * c.T, hy: c.hy, hx: c.hx, hz: c.hz, q };
}
const MB = Object.keys(CLIPS.walk.q);
const mkPose = () => { const p = { hy: 0, hx: 0, hz: 0, q: {} }; for (const n of MB) p.q[n] = new THREE.Quaternion(); return p; };
function samplePose(c, u, p) {
  const x = (u - Math.floor(u)) * c.n, i0 = Math.floor(x) % c.n, i1 = (i0 + 1) % c.n, f = x - Math.floor(x);
  for (const n of MB) p.q[n].copy(c.q[n][i0]).slerp(c.q[n][i1], f);
  p.hy = lerp(c.hy[i0], c.hy[i1], f); p.hx = lerp(c.hx[i0], c.hx[i1], f); p.hz = lerp(c.hz[i0], c.hz[i1], f);
}
function blendPose(a, b, t, d) { for (const n of MB) d.q[n].copy(a.q[n]).slerp(b.q[n], t); d.hy = lerp(a.hy, b.hy, t); d.hx = lerp(a.hx, b.hx, t); d.hz = lerp(a.hz, b.hz, t); }
const PA = mkPose(), PB = mkPose(), QI = new THREE.Quaternion(), QY = new THREE.Quaternion(), YAX = new THREE.Vector3(0, 1, 0);

// ---------- Colores (lineales) ----------
const JACKET = [0.15, 0.17, 0.1], JACKET2 = [0.2, 0.22, 0.13], JEANS = [0.07, 0.085, 0.125], JEANS_D = [0.05, 0.06, 0.09], BOOT = [0.12, 0.07, 0.04], BOOT2 = [0.16, 0.095, 0.055],
  SKIN = [0.62, 0.42, 0.32], SKIN2 = [0.5, 0.35, 0.27], HAIR = [0.1, 0.07, 0.05], GREY = [0.3, 0.27, 0.25], GLOVE = [0.58, 0.39, 0.3], PACK = [0.2, 0.2, 0.12],
  ROLL = [0.3, 0.24, 0.15], LEATHER = [0.17, 0.1, 0.06], SOLE = [0.03, 0.03, 0.03], RUBBER = [0.22, 0.2, 0.18],
  SHIRTP = [0.11, 0.15, 0.22], SHIRTP2 = [0.13, 0.17, 0.25], TEE = [0.42, 0.4, 0.36], STUB = [0.3, 0.2, 0.15], STUB2 = [0.2, 0.13, 0.1], BROW = [0.08, 0.055, 0.04], EYEW = [0.8, 0.78, 0.74], IRIS = [0.12, 0.2, 0.28];

// ---------- Geometría con pesos de piel ----------
function skinY(y, joints) {
  for (const j of joints) {
    if (Math.abs(y - j.y) < j.bw) { const t = sm((j.y + j.bw - y) / (2 * j.bw)); return [j.up, j.low, 1 - t, t]; }
  }
  let b = joints[0].up;
  for (const j of joints) if (y < j.y) b = j.low;
  return [b, b, 1, 0];
}
const rigid = (b) => () => [b, b, 1, 0];
const R = (y, rx, rz, col, cx = 0, cz = 0, sq = 2) => ({ y, rx, rz, col, cx, cz, sq });

function finish(pos, col, si, sw, idx, pl = 0) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setAttribute('plaid', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3).fill(pl), 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const crom = (a, b, c, d, t) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
// Subdivisión suave (Catmull-Rom) de los anillos: siluetas orgánicas en vez de tubos rectos
function spline(rings, k) {
  const out = [], n = rings.length, F = ['y', 'rx', 'rz', 'cx', 'cz', 'sq'];
  for (let i = 0; i < n - 1; i++) {
    const p0 = rings[Math.max(i - 1, 0)], p1 = rings[i], p2 = rings[i + 1], p3 = rings[Math.min(i + 2, n - 1)];
    for (let j = 0; j < k; j++) {
      const t = j / k, o = {};
      for (const f of F) o[f] = f === 'y' ? lerp(p1.y, p2.y, t) : crom(p0[f], p1[f], p2[f], p3[f], t);
      o.col = [0, 1, 2].map((q) => lerp(p1.col[q], p2.col[q], t)); out.push(o);
    }
  }
  out.push(rings[n - 1]); return out;
}
function lathe(rings, n, skin, o = {}) {
  if (rings[0].y > rings[rings.length - 1].y) rings = rings.slice().reverse(); // anillos siempre de abajo hacia arriba (caras hacia afuera)
  if (o.k) rings = spline(rings, o.k);
  const wr = o.wr || 0, pos = [], col = [], si = [], sw = [], idx = [];
  const closed = !o.arc, segs = closed ? n : n + 1;
  const a0 = o.arc ? o.arc[0] : 0, a1 = o.arc ? o.arc[1] : Math.PI * 2;
  for (const r of rings) {
    const e = 2 / (r.sq || 2);
    for (let j = 0; j < segs; j++) {
      const a = a0 + ((a1 - a0) * j) / n, sa = Math.sin(a), ca = Math.cos(a);
      const w = wr ? 1 + wr * (Math.sin(a * 3 + r.y * 47) + 0.6 * Math.sin(a * 5 - r.y * 83 + 1.3) + 0.5 * Math.sin(r.y * 120 + a)) : 1;
      const f = o.f ? o.f(r.y, a) : 1;
      pos.push(r.cx + r.rx * w * f * Math.sign(sa) * Math.pow(Math.abs(sa), e), r.y, r.cz + r.rz * w * f * Math.sign(ca) * Math.pow(Math.abs(ca), e));
      col.push(r.col[0], r.col[1], r.col[2]);
      const s = skin(r.y); si.push(s[0], s[1], 0, 0); sw.push(s[2], s[3], 0, 0);
    }
  }
  const RN = rings.length;
  for (let i = 0; i < RN - 1; i++) {
    for (let j = 0; j < n; j++) {
      const j2 = closed ? (j + 1) % n : j + 1;
      const a = i * segs + j, b = i * segs + j2, c = (i + 1) * segs + j, d = (i + 1) * segs + j2;
      idx.push(a, b, c, b, d, c);
    }
  }
  const cap = (ring, ri, top) => {
    const ci = pos.length / 3;
    pos.push(ring.cx, ring.y, ring.cz); col.push(ring.col[0], ring.col[1], ring.col[2]);
    const s = skin(ring.y); si.push(s[0], s[1], 0, 0); sw.push(s[2], s[3], 0, 0);
    for (let j = 0; j < n; j++) {
      const j2 = closed ? (j + 1) % n : j + 1, a = ri * segs + j, b = ri * segs + j2;
      if (top) idx.push(ci, a, b); else idx.push(ci, b, a);
    }
  };
  if (o.capBottom !== false) cap(rings[0], 0, false);
  if (o.capTop !== false) cap(rings[RN - 1], RN - 1, true);
  return finish(pos, col, si, sw, idx, o.plaid ? 1 : 0);
}
function rigidAttrs(g, col, bone, pl = 0) {
  const n = g.attributes.position.count, c = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { c[i * 3] = col[0]; c[i * 3 + 1] = col[1]; c[i * 3 + 2] = col[2]; si[i * 4] = bone; sw[i * 4] = 1; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setAttribute('plaid', new THREE.Float32BufferAttribute(new Float32Array(n).fill(pl), 1));
  return g;
}
function box(w, h, d, x, y, z, col, bone, rot, pl = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rot) { g.rotateX(rot[0] || 0); g.rotateY(rot[1] || 0); g.rotateZ(rot[2] || 0); }
  g.translate(x, y, z);
  return rigidAttrs(g, col, bone, pl);
}
function ell(x, y, z, rx, ry, rz, col, bone, rot, seg = 10, pl = 0) {
  const g = new THREE.SphereGeometry(1, seg, Math.max(5, seg - 3));
  g.scale(rx, ry, rz);
  if (rot) { g.rotateX(rot[0] || 0); g.rotateY(rot[1] || 0); g.rotateZ(rot[2] || 0); }
  g.translate(x, y, z);
  return rigidAttrs(g, col, bone, pl);
}

// Sombreado horneado: manchas de tela, suciedad abajo, pliegues oscuros en codos/rodillas, cavidad bajo las formas.
function bake(g) {
  const p = g.attributes.position, c = g.attributes.color, n = g.attributes.normal;
  const h = (x, y, z) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v); };
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ny = n.getY(i);
    let k = 0.9 + 0.2 * h(Math.round(x * 90), Math.round(y * 90), Math.round(z * 90));
    k *= 0.78 + 0.22 * (ny * 0.5 + 0.5);
    for (const j of [1.14, 0.47]) k *= 1 - 0.3 * Math.exp(-((y - j) * (y - j)) / 0.0008);
    k *= 1 - 0.22 * Math.exp(-((y - 0.77) * (y - 0.77)) / 0.002) * (Math.abs(x) < 0.2 ? 1 : 0);
    let r = c.getX(i) * k, gg = c.getY(i) * k, b = c.getZ(i) * k;
    if (y < 0.55) { const m = Math.min(1, (0.55 - y) * 1.6) * (0.35 + 0.65 * h(Math.round(x * 30), Math.round(y * 30), Math.round(z * 30))); r += (0.16 - r) * m * 0.5; gg += (0.11 - gg) * m * 0.5; b += (0.07 - b) * m * 0.5; }
    c.setXYZ(i, r, gg, b);
  }
  return g;
}

function buildBody() {
  const P = [], c0 = I.chest, pk = I.pack, hb = I.head, PL = 1;
  // ===== TORSO: camisa de franela (cuadros) sobre camiseta, hombros redondeados, cintura marcada =====
  const torsoSkin = (y) => skinY(y, [{ y: 1.12, up: I.chest, low: I.spine, bw: 0.12 }, { y: 0.97, up: I.spine, low: I.hips, bw: 0.08 }]);
  P.push(lathe([
    R(0.7, 0.178, 0.122, SHIRTP, 0, 0, 2.4), R(0.78, 0.174, 0.118, SHIRTP, 0, 0, 2.4), R(0.88, 0.164, 0.11, SHIRTP, 0, 0, 2.4), R(0.98, 0.156, 0.105, SHIRTP, 0, 0, 2.4),
    R(1.08, 0.172, 0.114, SHIRTP, 0, 0.002, 2.5), R(1.18, 0.2, 0.128, SHIRTP, 0, 0.005, 2.6), R(1.28, 0.228, 0.136, SHIRTP, 0, 0.004, 2.7), R(1.36, 0.246, 0.124, SHIRTP, 0, -0.004, 2.5),
    R(1.4, 0.232, 0.112, SHIRTP, 0, -0.006, 2.3), R(1.428, 0.17, 0.098, SHIRTP, 0, -0.008, 2.2), R(1.452, 0.11, 0.084, SHIRTP, 0, -0.008), R(1.472, 0.075, 0.068, SHIRTP), R(1.484, 0.04, 0.045, SHIRTP)
  ], 32, torsoSkin, { k: 4, wr: 0.012, plaid: 1 }));
  // ===== CUELLO, cuello de camisa, camiseta =====
  const neckSkin = (y) => skinY(y, [{ y: 1.56, up: I.head, low: I.neck, bw: 0.05 }, { y: 1.46, up: I.neck, low: I.chest, bw: 0.04 }]);
  P.push(lathe([R(1.4, 0.085, 0.08, SKIN), R(1.45, 0.07, 0.07, SKIN), R(1.52, 0.063, 0.066, SKIN, 0, 0.003), R(1.58, 0.06, 0.066, SKIN, 0, 0.006), R(1.62, 0.062, 0.068, SKIN, 0, 0.006)], 16, neckSkin, { k: 3 }));
  P.push(lathe([R(1.42, 0.125, 0.11, SHIRTP, 0, -0.004, 2.2), R(1.455, 0.1, 0.094, SHIRTP, 0, -0.004, 2.2), R(1.5, 0.088, 0.086, SHIRTP, 0, -0.006, 2.2), R(1.515, 0.082, 0.08, SHIRTP, 0, -0.006)], 22, rigid(I.chest), { k: 2, wr: 0.02, plaid: 1, capTop: false, capBottom: false, arc: [0.9, Math.PI * 2 - 0.9] }));
  P.push(lathe([R(1.37, 0.14, 0.125, TEE, 0, 0.004, 2.2), R(1.415, 0.105, 0.108, TEE, 0, 0.006, 2.2), R(1.45, 0.082, 0.088, TEE, 0, 0.004), R(1.478, 0.07, 0.076, TEE, 0, 0.002)], 14, rigid(I.chest), { k: 2, capBottom: false, capTop: false, arc: [-0.95, 0.95] }));
  // ===== CABEZA =====
  const HEAD0 = P.length;
  const H = rigid(I.head);
  const HR = [
    R(1.555, 0.045, 0.05, SKIN2, 0, 0.012), R(1.58, 0.072, 0.082, SKIN2, 0, 0.014), R(1.605, 0.088, 0.098, SKIN2, 0, 0.014, 2.5), R(1.64, 0.098, 0.108, SKIN, 0, 0.01, 2.5),
    R(1.68, 0.102, 0.114, SKIN, 0, 0.006, 2.4), R(1.72, 0.102, 0.116, SKIN, 0, 0.003, 2.3), R(1.76, 0.098, 0.112, SKIN, 0, 0, 2.2), R(1.8, 0.087, 0.1, SKIN), R(1.83, 0.062, 0.074, SKIN), R(1.848, 0.026, 0.034, SKIN)
  ];
  P.push(lathe(HR, 32, H, { k: 3 }));
  // barba de varios días (parche continuo sobre mejillas y mentón) — sigue la forma de la cabeza
  const BR = [R(1.572, 0.075, 0.086, STUB, 0, 0.014, 2.5), R(1.6, 0.093, 0.101, STUB, 0, 0.014, 2.5), R(1.635, 0.101, 0.111, STUB, 0, 0.011, 2.5), R(1.66, 0.103, 0.115, STUB, 0, 0.008, 2.4), R(1.672, 0.102, 0.115, STUB2, 0, 0.007, 2.4)];
  P.push(lathe(BR, 28, H, { k: 3, arc: [-2.15, 2.15], capBottom: false, capTop: false }));
  // facciones: pómulos, mandíbula, frente, nariz, ojos con párpados, cejas, boca, orejas
  for (const sx of [1, -1]) {
    P.push(ell(sx * 0.06, 1.69, 0.076, 0.032, 0.024, 0.03, SKIN, hb), // pómulo
      ell(sx * 0.052, 1.616, 0.062, 0.04, 0.03, 0.05, STUB, hb, [0, 0, sx * -0.4]), // mandíbula
      ell(sx * 0.036, 1.704, 0.106, 0.021, 0.0125, 0.012, EYEW, hb), ell(sx * 0.036, 1.704, 0.113, 0.0095, 0.0095, 0.006, IRIS, hb), ell(sx * 0.036, 1.704, 0.117, 0.004, 0.004, 0.003, [0.01, 0.01, 0.01], hb),
      ell(sx * 0.036, 1.716, 0.108, 0.026, 0.0075, 0.014, SKIN2, hb, [0.15, 0, sx * -0.05]), ell(sx * 0.036, 1.692, 0.108, 0.023, 0.005, 0.012, SKIN2, hb), // párpados
      ell(sx * 0.038, 1.73, 0.11, 0.032, 0.0085, 0.013, BROW, hb, [0.1, 0, sx * -0.18]), // ceja
      ell(sx * 0.103, 1.69, -0.006, 0.011, 0.034, 0.024, SKIN, hb), ell(sx * 0.107, 1.69, -0.006, 0.006, 0.022, 0.014, SKIN2, hb), // oreja
      ell(sx * 0.022, 1.658, 0.122, 0.013, 0.01, 0.012, SKIN, hb)); // aleta nariz
  }
  P.push(ell(0, 1.738, 0.098, 0.07, 0.022, 0.026, SKIN, hb), // arcos superciliares
    ell(0, 1.69, 0.116, 0.012, 0.034, 0.014, SKIN, hb, [-0.2, 0, 0]), ell(0, 1.66, 0.134, 0.019, 0.015, 0.016, SKIN, hb), // nariz
    ell(0, 1.622, 0.113, 0.03, 0.0085, 0.013, [0.36, 0.17, 0.14], hb), ell(0, 1.608, 0.111, 0.024, 0.0075, 0.012, [0.4, 0.2, 0.16], hb), ell(0, 1.614, 0.119, 0.02, 0.0018, 0.003, [0.1, 0.03, 0.03], hb), // labios
    ell(0, 1.644, 0.122, 0.03, 0.007, 0.01, STUB2, hb), // bigote
    ell(0, 1.575, 0.062, 0.03, 0.02, 0.03, STUB, hb)); // mentón
  // pelo corto castaño con canas en las sienes y patillas
  P.push(ell(0, 1.775, -0.012, 0.108, 0.088, 0.124, HAIR, hb, null, 14), ell(0, 1.8, 0.03, 0.09, 0.05, 0.09, HAIR, hb, [-0.2, 0, 0]), ell(0, 1.755, -0.075, 0.1, 0.085, 0.06, HAIR, hb),
    ell(0, 1.72, -0.09, 0.088, 0.07, 0.04, HAIR, hb), ell(0, 1.69, -0.1, 0.075, 0.05, 0.03, HAIR, hb), ell(0, 1.773, 0.08, 0.085, 0.026, 0.04, HAIR, hb, [-0.35, 0, 0]),
    ell(0.097, 1.7, 0.03, 0.01, 0.034, 0.012, STUB, hb), ell(-0.097, 1.7, 0.03, 0.01, 0.034, 0.012, STUB, hb));
  for (let i = HEAD0; i < P.length; i++) P[i].translate(0, -0.032, 0);
  // ===== BRAZOS: hombro redondeado (deltoides), manga arremangada, antebrazo con vello, mano =====
  for (const sx of [1, -1]) {
    const S = sx > 0 ? 'L' : 'R', cx = sx * 0.265, up = I['uarm' + S], fa = I['farm' + S], hd = I['hand' + S];
    const jt = [{ y: 1.42, up: c0, low: up, bw: 0.06 }, { y: 1.14, up, low: fa, bw: 0.08 }, { y: 0.9, up: fa, low: hd, bw: 0.03 }];
    P.push(ell(cx - sx * 0.01, 1.385, 0, 0.088, 0.09, 0.08, SHIRTP, up, null, 14, PL));
    P.push(lathe([
      R(1.45, 0.07, 0.07, SHIRTP, cx), R(1.42, 0.08, 0.077, SHIRTP, cx, 0, 2.1), R(1.37, 0.081, 0.078, SHIRTP, cx, 0.002), R(1.3, 0.076, 0.074, SHIRTP, cx, 0.004),
      R(1.23, 0.066, 0.07, SHIRTP, cx, 0.005), R(1.17, 0.058, 0.061, SHIRTP, cx, 0.002), R(1.12, 0.056, 0.058, SHIRTP, cx, -0.002),
      R(1.09, 0.06, 0.06, SHIRTP, cx), R(1.05, 0.063, 0.063, SHIRTP2, cx), R(1.025, 0.064, 0.064, SHIRTP2, cx)
    ], 26, (y) => skinY(y, jt), { k: 4, wr: 0.018, plaid: 1 }));
    P.push(lathe([R(1.03, 0.05, 0.052, SKIN, cx), R(0.99, 0.047, 0.05, SKIN, cx), R(0.95, 0.04, 0.043, SKIN, cx), R(0.9, 0.034, 0.037, SKIN, cx), R(0.88, 0.033, 0.036, SKIN, cx)], 18, (y) => skinY(y, jt), { k: 3 }));
    P.push(lathe([R(0.915, 0.036, 0.038, SKIN2, cx), R(0.895, 0.036, 0.04, SKIN2, cx), R(0.875, 0.034, 0.036, SKIN2, cx)], 14, rigid(hd), { capTop: false }));
    P.push(ell(cx, 0.83, 0.002, 0.042, 0.05, 0.026, GLOVE, hd, null, 12), ell(cx, 0.8, -0.008, 0.038, 0.026, 0.02, GLOVE, hd, null, 12));
    for (let i = 0; i < 4; i++) {
      const fx = cx + (i - 1.5) * 0.0185, ln = i === 0 || i === 3 ? 0.85 : 1;
      P.push(ell(fx, 0.775, 0.03, 0.009, 0.02 * ln, 0.0105, GLOVE, hd, [0.3, 0, 0]), ell(fx, 0.745, 0.042, 0.0088, 0.017 * ln, 0.0098, GLOVE, hd, [0.9, 0, 0]));
    }
    P.push(ell(cx - sx * 0.04, 0.81, 0.03, 0.012, 0.026, 0.012, GLOVE, hd, [0.5, 0, sx * 0.2]));
  }
  P.push(ell(0.265, 0.925, 0, 0.03, 0.014, 0.03, [0.07, 0.07, 0.08], I.farmL), ell(0.265, 0.93, 0, 0.022, 0.007, 0.022, [0.45, 0.45, 0.5], I.farmL), box(0.07, 0.012, 0.014, 0.265, 0.925, 0, [0.05, 0.05, 0.05], I.farmL)); // reloj
  // ===== PIERNAS: jeans oscuros con muslos y pantorrillas, botas marrones =====
  for (const sx of [1, -1]) {
    const S = sx > 0 ? 'L' : 'R', cx = sx * 0.09, th = I['thigh' + S], sh = I['shin' + S], ft = I['foot' + S];
    const legSkin = (y) => skinY(y, [{ y: 0.89, up: I.hips, low: th, bw: 0.07 }, { y: 0.47, up: th, low: sh, bw: 0.11 }, { y: 0.08, up: sh, low: ft, bw: 0.04 }]);
    P.push(lathe([
      R(0.96, 0.1, 0.112, JEANS, cx, -0.006, 2.2), R(0.88, 0.112, 0.12, JEANS, cx, -0.01, 2.2), R(0.8, 0.108, 0.114, JEANS, cx, -0.006), R(0.7, 0.094, 0.098, JEANS, cx, -0.002),
      R(0.6, 0.077, 0.083, JEANS, cx, 0.002), R(0.52, 0.067, 0.074, JEANS, cx, 0.004), R(0.47, 0.066, 0.072, JEANS, cx, 0.007), R(0.41, 0.065, 0.07, JEANS, cx, 0.0),
      R(0.34, 0.069, 0.078, JEANS, cx, -0.013), R(0.27, 0.062, 0.068, JEANS, cx, -0.006), R(0.2, 0.06, 0.064, JEANS, cx), R(0.15, 0.07, 0.074, JEANS_D, cx)
    ], 28, legSkin, { k: 4, wr: 0.016, f: () => 1.06 }));
    P.push(lathe([R(0.04, 0.057, 0.075, BOOT, cx, 0.012), R(0.09, 0.056, 0.066, BOOT, cx, 0.006), R(0.16, 0.056, 0.062, BOOT, cx), R(0.22, 0.06, 0.066, BOOT2, cx), R(0.255, 0.062, 0.068, BOOT2, cx)], 22, legSkin, { k: 3, capTop: false }));
    P.push(ell(cx, 0.055, 0.085, 0.051, 0.046, 0.13, BOOT, ft, null, 14), ell(cx, 0.042, 0.17, 0.048, 0.037, 0.07, BOOT, ft, null, 14), ell(cx, 0.026, 0.195, 0.047, 0.021, 0.066, RUBBER, ft),
      box(0.098, 0.03, 0.3, cx, 0.015, 0.08, SOLE, ft), box(0.092, 0.045, 0.07, cx, 0.045, -0.03, [0.06, 0.04, 0.03], ft),
      ell(cx, 0.49, 0.07, 0.05, 0.05, 0.02, JEANS_D, sh), ell(cx, 0.82, -0.098, 0.082, 0.075, 0.042, JEANS, I.hips));
    for (const y of [0.15, 0.185, 0.22]) P.push(box(0.046, 0.007, 0.01, cx, y, 0.064, [0.55, 0.5, 0.42], sh));
  }
  // ===== CINTURÓN, BOLSAS, CUCHILLO =====
  P.push(lathe([R(0.9, 0.17, 0.118, LEATHER, 0, 0, 2.4), R(0.935, 0.178, 0.121, LEATHER, 0, 0, 2.4), R(0.97, 0.178, 0.121, LEATHER, 0, 0, 2.4)], 28, rigid(I.hips)));
  P.push(box(0.045, 0.04, 0.014, 0, 0.935, 0.126, [0.5, 0.46, 0.36], I.hips), box(0.028, 0.026, 0.016, 0, 0.935, 0.128, LEATHER, I.hips));
  P.push(box(0.07, 0.09, 0.07, 0.19, 0.89, 0.0, LEATHER, I.hips), box(0.07, 0.07, 0.075, 0.19, 0.93, 0.0, LEATHER, I.hips), box(0.06, 0.1, 0.08, -0.2, 0.84, 0.0, PACK, I.hips), box(0.065, 0.02, 0.085, -0.2, 0.89, 0.0, LEATHER, I.hips));
  P.push(box(0.012, 0.11, 0.03, 0.085, 0.37, 0.1, [0.5, 0.5, 0.52], I.shinR), box(0.014, 0.05, 0.035, 0.085, 0.43, 0.1, LEATHER, I.shinR));
  // botones y plaquita de la camisa
  P.push(box(0.012, 0.5, 0.012, 0, 1.14, 0.122, [0.04, 0.05, 0.08], c0, null, PL));
  // ===== MOCHILA =====
  const PK0 = P.length;
  P.push(box(0.32, 0.42, 0.17, 0, 1.27, -0.19, PACK, pk), box(0.3, 0.1, 0.18, 0, 1.5, -0.19, JACKET2, pk), ell(0.17, 1.2, -0.2, 0.05, 0.1, 0.045, PACK, pk), ell(-0.17, 1.2, -0.2, 0.05, 0.1, 0.045, PACK, pk),
    box(0.34, 0.1, 0.1, 0, 1.0, -0.22, ROLL, pk), ell(0, 1.58, -0.2, 0.16, 0.04, 0.045, ROLL, pk, [0, 0, 1.5708]),
    box(0.085, 0.2, 0.1, 0.19, 1.18, -0.19, JACKET2, pk), box(0.085, 0.2, 0.1, -0.19, 1.18, -0.19, JACKET2, pk),
    ell(-0.205, 1.2, -0.12, 0.028, 0.085, 0.028, [0.1, 0.22, 0.32], pk), box(0.058, 0.02, 0.058, -0.205, 1.3, -0.12, [0.05, 0.05, 0.05], pk),
    ell(0.13, 0.98, -0.285, 0.033, 0.036, 0.028, [0.4, 0.4, 0.42], pk));
  for (const y of [1.12, 1.26, 1.4]) P.push(box(0.335, 0.014, 0.185, 0, y, -0.19, [0.12, 0.12, 0.07], pk));
  for (const x of [-0.1, 0.1]) P.push(box(0.022, 0.4, 0.012, x, 1.27, -0.28, LEATHER, pk), box(0.03, 0.025, 0.014, x, 1.2, -0.285, [0.5, 0.45, 0.35], pk));
  for (let i = PK0; i < P.length; i++) { P[i].translate(0, -1.33, 0.19); P[i].scale(0.88, 0.88, 0.88); P[i].translate(0, 1.33, -0.19); }
  // tirantes de la mochila sobre los hombros
  for (const sx of [1, -1]) P.push(box(0.05, 0.015, 0.2, sx * 0.13, 1.455, 0.0, [0.1, 0.1, 0.07], c0, [0.0, 0, 0]), box(0.036, 0.34, 0.014, sx * 0.13, 1.27, 0.139, [0.1, 0.1, 0.07], c0));
  return bake(mergeGeometries(P));
}

// ---------- Datos de pose para armas (en el espacio del pecho) ----------
const POSE = {
  pistol: { low: { T: [-0.13, -0.02, 0.3], E: [0.75, 0, 0] }, aim: { T: [-0.06, 0.19, 0.46], E: [0, 0, 0] }, L: [0.05, -0.07, 0.0] },
  rifle:  { low: { T: [-0.17, -0.02, 0.2], E: [0.95, 0.3, 0] }, aim: { T: [-0.1, 0.13, 0.28], E: [0, 0, 0] }, L: [0.0, -0.05, 0.3] },
  bat:    { low: { T: [-0.27, -0.12, 0.17], E: [-1.0, 0, 0] }, aim: { T: [-0.27, -0.12, 0.17], E: [-1.0, 0, 0] }, L: [0, 0, 0.13] }
};

const DOWN = new THREE.Vector3(0, -1, 0);
const L1 = 0.28, L2 = 0.27, T1 = 0.42, T2 = 0.39, REACH = 0.795;

function fabricMat() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xc8c8c8, roughness: 0.92, metalness: 0.0, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP;\nattribute float plaid;\nvarying float vPl;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position; vPl = plaid;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vOP;
varying float vPl;
float hh(vec3 p){ p = fract(p*0.3183099+0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vn3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f); return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ float w = vn3(vOP * vec3(160.0, 60.0, 160.0)) * 0.6 + vn3(vOP * 520.0) * 0.4; diffuseColor.rgb *= 0.78 + 0.44 * w;
  if (vPl > 0.5) { float v = vOP.x * 0.75 + vOP.z * 0.65, h = vOP.y;
    float lv = smoothstep(0.82, 1.0, abs(fract(v * 15.0) * 2.0 - 1.0)), lh = smoothstep(0.82, 1.0, abs(fract(h * 15.0) * 2.0 - 1.0));
    float bv = smoothstep(0.45, 0.55, abs(fract(v * 3.7) * 2.0 - 1.0)), bh = smoothstep(0.45, 0.55, abs(fract(h * 3.7) * 2.0 - 1.0));
    diffuseColor.rgb *= 0.7 + 0.35 * (bv + bh) * 0.5; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(2.1, 1.9, 1.6) + vec3(0.01), max(lv, lh) * 0.55); } }`);
  };
  m.customProgramCacheKey = () => 'fabric3';
  return m;
}

// Pata del pie en el ciclo de marcha: c∈[0,1) fracción del ciclo (0 = contacto del talón, adelante)
function footCycle(c, Ls, st, lift, out) {
  const half = st * Ls * 0.5;
  if (c < st) {
    const u = c / st;
    out.z = half * (1 - 2 * u);
    out.pitch = u < 0.14 ? lerp(-0.3, 0, sm(u / 0.14)) : u < 0.62 ? 0 : lerp(0, 0.6, sm((u - 0.62) / 0.38));
    out.y = 0.16 * Math.sin(Math.max(0, out.pitch)) + (u < 0.14 ? 0.05 * Math.sin((1 - u / 0.14) * 1.2) : 0);
  } else {
    const u = (c - st) / (1 - st), e = u * u * (3 - 2 * u);
    out.z = -half + 2 * half * (0.55 * u + 0.45 * e);
    out.y = lift * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.8)), 0.9) + 0.16 * Math.sin(Math.max(0, lerp(0.6, 0.1, clamp(u / 0.3, 0, 1)))) * (1 - u);
    out.pitch = u < 0.3 ? lerp(0.6, 0.1, sm(u / 0.3)) : lerp(0.1, -0.3, sm((u - 0.3) / 0.7));
  }
  return out;
}

export class Survivor {
  constructor(glowTex) {
    this.root = new THREE.Group();
    this.bones = DEF.map((d) => { const b = new THREE.Bone(); b.name = d[0]; b.position.set(d[2], d[3], d[4]); return b; });
    DEF.forEach((d, i) => { if (d[1] >= 0) this.bones[d[1]].add(this.bones[i]); });
    this.b = {}; NAMES.forEach((n, i) => (this.b[n] = this.bones[i]));
    this.root.add(this.bones[0]);
    this.root.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(this.bones);
    const mesh = new THREE.SkinnedMesh(buildBody(), fabricMat());
    mesh.add(this.bones[0]);
    mesh.bind(skeleton);
    mesh.castShadow = true; mesh.frustumCulled = false;
    this.mesh = mesh; this.root.add(mesh);

    this.weapons = {};
    for (const id of ['pistol', 'rifle', 'bat']) {
      const w = buildWeapon(id, glowTex); w.position.set(0, -0.065, 0);
      this.b.handR.add(w); this.weapons[id] = w;
    }
    this.weaponId = 'pistol'; this.pendingW = null; this.swapT = 0;
    this.r = {}; NAMES.forEach((n) => (this.r[n] = [0, 0, 0]));
    this.t = 0; this.sp = 0; this.cr = 0; this.aimW = 0; this.pitch = 0; this.rel = 0; this.lastSpd = 0; this.lean = 0; this.cycle = 0; this.lastStep = 0; this.phase = 0;
    this.accS = 0; this.jt = -1; this.air = false; this.airW = 0; this.landT = 0; this.landK = 0; this.vyS = 0; this.rec = 0; this.atk = null; this.punchHand = 0; this.hitDone = false;
    this.hy = 0.915; this.prevHy = 0.915; this.prevHv = 0;
    this.spr = { pack: { x: 0, v: 0 }, head: { x: 0, v: 0 }, chest: { x: 0, v: 0 }, side: { x: 0, v: 0 } };
    this.fT = [{ x: 0, y: 0.08, z: 0, pitch: 0, yaw: 0 }, { x: 0, y: 0.08, z: 0, pitch: 0, yaw: 0 }];
    this.onEvent = null;
    this._e = new THREE.Euler(); this._q = new THREE.Quaternion(); this._q2 = new THREE.Quaternion(); this._q3 = new THREE.Quaternion(); this._q4 = new THREE.Quaternion();
    this._v = new THREE.Vector3(); this._v2 = new THREE.Vector3(); this._TR = new THREE.Vector3(); this._TL = new THREE.Vector3();
    this._Qw = new THREE.Quaternion(); this._g = new THREE.Vector3(); this._h = new THREE.Vector3();
    this._fo = { z: 0, y: 0, pitch: 0 };
    this.setWeapon('pistol', true);
  }

  get weapon() { return this.weapons[this.weaponId] || null; }
  setWeapon(id, instant) {
    if (instant) { this.weaponId = id; this.pendingW = null; }
    else { this.pendingW = id; this.swapT = 0; this.atk = null; }
  }
  fire() { this.rec = 1; }
  jump() { if (this.jt < 0 && !this.air && this.landT < 0.12 && !(this.atk && this.atk.type === 'reload')) { this.jt = 0; return true; } return false; }
  melee() {
    const f = this.weaponId === 'fists';
    this.atk = { type: f ? 'punch' : 'swing', t: 0, dur: f ? 0.46 : 0.72, hand: (this.punchHand ^= 1) }; this.hitDone = false;
  }
  reload(dur) { this.atk = { type: 'reload', t: 0, dur, e1: false, e2: false, e3: false }; }
  bolt() { this.atk = { type: 'bolt', t: 0, dur: 0.95, e1: false, e2: false }; }
  get busy() { return !!this.atk || !!this.pendingW; }
  emit(n, a) { if (this.onEvent) this.onEvent(n, a); }

  // Brazo con IK de dos huesos. Entrada: objetivo de la muñeca en espacio del pecho.
  solveArm(sx, T, qU, qF) {
    const S = this._v2.set(sx * 0.265, 0.21, 0), v = this._v.copy(T).sub(S);
    let d = v.length();
    if (d < 1e-5) v.set(0, 0, 1); else v.multiplyScalar(1 / d);
    const dd = clamp(d, 0.1, L1 + L2 - 0.003);
    const a = Math.acos(clamp((L1 * L1 + dd * dd - L2 * L2) / (2 * L1 * dd), -1, 1));
    const hint = new THREE.Vector3(sx * 0.7, -1, -0.35);
    hint.addScaledVector(v, -hint.dot(v));
    if (hint.lengthSq() < 1e-6) hint.set(0, -1, 0);
    hint.normalize();
    const u = new THREE.Vector3().copy(v).multiplyScalar(Math.cos(a)).addScaledVector(hint, Math.sin(a));
    qU.setFromUnitVectors(DOWN, u);
    const E = new THREE.Vector3().copy(S).addScaledVector(u, L1);
    const tgt = new THREE.Vector3().copy(S).addScaledVector(v, dd);
    const f = tgt.sub(E).normalize();
    const qFw = new THREE.Quaternion().setFromUnitVectors(DOWN, f);
    qF.copy(qU).invert().multiply(qFw);
  }
  // Pierna con IK: objetivo del tobillo en espacio de la cadera (la rodilla se dobla hacia delante)
  solveLeg(sx, T, qT, qS) {
    const S = this._v2.set(sx * 0.09, -0.04, 0), v = this._v.copy(T).sub(S);
    const d = Math.max(v.length(), 1e-4); v.multiplyScalar(1 / d);
    const dd = clamp(d, 0.15, T1 + T2 - 0.002);
    const a = Math.acos(clamp((T1 * T1 + dd * dd - T2 * T2) / (2 * T1 * dd), -1, 1));
    const hint = new THREE.Vector3(sx * 0.12, 0, 1);
    hint.addScaledVector(v, -hint.dot(v));
    if (hint.lengthSq() < 1e-6) hint.set(0, 0, 1);
    hint.normalize();
    const u = new THREE.Vector3().copy(v).multiplyScalar(Math.cos(a)).addScaledVector(hint, Math.sin(a));
    qT.setFromUnitVectors(DOWN, u);
    const K = new THREE.Vector3().copy(S).addScaledVector(u, T1);
    const f = new THREE.Vector3().copy(S).addScaledVector(v, dd).sub(K).normalize();
    qS.copy(qT).invert().multiply(new THREE.Quaternion().setFromUnitVectors(DOWN, f));
  }

  update(dt, s) {
    const b = this.b, r = this.r, k = (rt) => 1 - Math.exp(-rt * dt);
    this.t += dt;
    this.sp += (s.speed - this.sp) * k(6);
    this.cr += (s.crouch - this.cr) * k(7);
    this.aimW += ((s.aim ? 1 : 0) - this.aimW) * k(9);
    this.pitch += (s.pitch - this.pitch) * k(10);
    this.rel += (s.aimRel - this.rel) * k(10);
    this.mvAng = (this.mvAng || 0) + (clamp(s.mvAng || 0, -1, 1) - (this.mvAng || 0)) * k(8);
    this.rec = Math.max(0, this.rec - dt * 5.5);
    const sp = this.sp, run = clamp((sp - 2.0) / 2.2, 0, 1), walk = clamp(sp / 1.0, 0, 1), cr = this.cr;
    const acc = (this.sp - this.lastSpd) / Math.max(dt, 1e-3); this.lastSpd = this.sp;
    this.accS += (acc - this.accS) * k(6);
    this.lean += (clamp(this.accS * 0.03, -0.2, 0.22) - this.lean) * k(8);
    const brake = clamp(-this.accS / 5, 0, 1);

    // --- salto: anticipación, aire, aterrizaje ---
    if (this.jt >= 0) { this.jt += dt; if (this.jt >= 0.12) { this.jt = -1; this.emit('jumpgo'); } }
    if (s.air && !this.air) this.air = true;
    if (!s.air && this.air) { this.air = false; this.landK = clamp(-this.vyS / 6, 0.35, 1.25); this.landT = 0.34; this.emit('land', this.landK); this.spr.pack.v += 1.5 * this.landK; this.spr.head.v += 1.2 * this.landK; }
    this.vyS = s.vy || 0;
    this.airW += ((this.air ? 1 : 0) - this.airW) * k(14);
    this.landT = Math.max(0, this.landT - dt);
    const pre = this.jt >= 0 ? sm(clamp(this.jt / 0.12, 0, 1)) : 0, landE = this.landK * Math.pow(this.landT / 0.34, 1.4), airW = this.airW;
    const turn = clamp(s.turn || 0, -6, 6), idleW = 1 - clamp(sp / 1.0, 0, 1);

    // --- cambio de arma ---
    let vis = 1;
    if (this.pendingW) {
      this.swapT += dt;
      vis = this.swapT < 0.2 ? 1 - this.swapT / 0.2 : this.swapT < 0.4 ? (this.swapT - 0.2) / 0.2 : 1;
      if (this.swapT >= 0.2 && this.weaponId !== this.pendingW) this.weaponId = this.pendingW;
      if (this.swapT >= 0.4) this.pendingW = null;
    }
    for (const id in this.weapons) this.weapons[id].visible = id === this.weaponId && vis > 0.05;

    // --- ataques (temporizadores y eventos) ---
    const atk = this.atk;
    if (atk) {
      atk.t += dt;
      if (atk.type === 'swing' && !this.hitDone && atk.t >= 0.31) { this.hitDone = true; this.emit('hit'); }
      if (atk.type === 'punch' && !this.hitDone && atk.t >= 0.15) { this.hitDone = true; this.emit('hit'); }
      if (atk.type === 'reload') {
        if (!atk.e1 && atk.t > atk.dur * 0.22) { atk.e1 = true; this.emit('magout'); }
        if (!atk.e2 && atk.t > atk.dur * 0.62) { atk.e2 = true; this.emit('magin'); }
        if (!atk.e3 && atk.t > atk.dur * 0.82) { atk.e3 = true; this.emit('rack'); }
      }
      if (atk.type === 'bolt') {
        if (!atk.e1 && atk.t > 0.22) { atk.e1 = true; this.emit('bolt1'); }
        if (!atk.e2 && atk.t > 0.55) { atk.e2 = true; this.emit('bolt2'); }
      }
      if (atk.t >= atk.dur) { const ty = atk.type; this.atk = null; this.emit('end', ty); }
    }

    // --- ciclo de marcha: longitud de zancada según velocidad; pies sin deslizar sobre el suelo ---
    const Ls = (sp <= 1.7 ? 0.5 + 0.3 * sp : 1.01 + 0.45 * (sp - 1.7)) * (1 - 0.2 * cr), stF = lerp(0.62, 0.34, run);
    const rw = sm(clamp((sp - 2.0) / 1.4, 0, 1));
    const mw = sm(clamp((sp - 0.12) / 0.5, 0, 1)) * (1 - this.airW) * (1 - clamp(pre * 3, 0, 1)) * (1 - clamp(landE, 0, 1)), lw = 1 - mw;
    const stride = lerp(lerp(CL.walk.L, CL.run.L, rw), CL.sneak.L, cr), cadence = Math.min(3.4, sp / stride);
    this.cycle += (s.back ? -1 : 1) * cadence * dt; this.cycle -= Math.floor(this.cycle);
    const cL = this.cycle, cRr = (cL + 0.5) % 1;
    const stepIdx = Math.floor(cL * 2);
    if (stepIdx !== this.lastStep) {
      this.lastStep = stepIdx;
      if (sp > 0.5 && !this.air) { this.emit('step', { run, crouch: cr, foot: stepIdx & 1 }); const imp = (0.35 + run * 1.1) * (1 - cr * 0.5); this.spr.pack.v += imp; this.spr.head.v += imp * 0.7; this.spr.chest.v += imp * 0.5; }
    }
    if (mw > 0.002) {
      samplePose(CL.walk, this.cycle, PA); samplePose(CL.run, this.cycle, PB); blendPose(PA, PB, rw, PA);
      samplePose(CL.sneak, this.cycle, PB); blendPose(PA, PB, cr, PA);
    }
    const phi = 2 * Math.PI * cL + Math.PI / 2, sw = Math.sin(phi); // sw>0 ⇒ pierna izquierda adelante
    this.phase = phi;
    const wk = sm(clamp((sp - 0.08) / 0.7, 0, 1)), lift = lerp(0.07, 0.2, run) * (1 - 0.3 * cr), fw = 0.09 + 0.035 * cr - 0.008 * run;
    const targ = this.fT;
    for (let i = 0; i < 2; i++) {
      const sxl = i === 0 ? 1 : -1, c = i === 0 ? cL : cRr, f = footCycle(c, Ls, stF, lift, this._fo), T = targ[i];
      const idleZ = (i === 0 ? 0.03 : -0.03);
      let z = lerp(idleZ, f.z, wk), y = lerp(0, f.y, wk), pitch = lerp(0, f.pitch, wk);
      // aire: pierna adelantada recogida, la otra atrás
      if (airW > 0.001) { z = lerp(z, i === 0 ? 0.3 : -0.14, airW); y = lerp(y, i === 0 ? 0.34 : 0.26, airW); pitch = lerp(pitch, i === 0 ? 0.25 : 0.55, airW); }
      T.x = sxl * fw; T.y = 0.08 + y; T.z = z; T.pitch = pitch; T.yaw = sxl * 0.07;
    }
    // altura de cadera: la que permite alcanzar ambos pies con la pierna casi extendida (bamboleo natural)
    const hzs = -0.1 * cr - 0.05 * landE;
    let lunge = 0; if (atk && atk.type === 'swing') { const u = atk.t / atk.dur; lunge = 0.11 * Math.sin(clamp((u - 0.12) / 0.55, 0, 1) * Math.PI); } else if (atk && atk.type === 'punch') { lunge = 0.06 * Math.sin(clamp(atk.t / atk.dur, 0, 1) * Math.PI); }
    let hyMax = 0.915 - 0.26 * cr - (0.015 + 0.025 * run) * walk;
    for (let i = 0; i < 2; i++) {
      const dz = targ[i].z - hzs, dx = targ[i].x - (i === 0 ? 1 : -1) * 0.09, yA = targ[i].y;
      hyMax = Math.min(hyMax, 0.04 + yA + Math.sqrt(Math.max(0.04, REACH * REACH - dz * dz - dx * dx)));
    }
    this.hy += (hyMax - this.hy) * k(40);
    const hyFinal = this.hy - 0.17 * pre - 0.3 * landE - 0.03 * brake - 0.012 * Math.sin(this.t * 1.5) * idleW;
    const hv = (hyFinal - this.prevHy) / Math.max(dt, 1e-3), ha = (hv - this.prevHv) / Math.max(dt, 1e-3); this.prevHy = hyFinal; this.prevHv = hv;
    const stanceX = Math.sin(2 * Math.PI * cL) * lerp(0.03, 0.022, run) * wk * (1 - cr * 0.4);
    b.hips.position.set(stanceX * lw + Math.sin(this.t * 0.45) * 0.014 * idleW + PA.hx * mw, lerp(hyFinal, PA.hy - 0.03 * brake, mw), hzs + PA.hz * mw + lunge);

    // --- resortes secundarios (mochila, cabeza, pecho) ---
    const spring = (S, kk, dd, force) => { S.v += (-kk * S.x - dd * S.v + force) * dt; S.x += S.v * dt; S.x = clamp(S.x, -0.45, 0.45); return S.x; };
    const haC = clamp(ha, -150, 150);
    const sPack = spring(this.spr.pack, 70, 7, -haC * 0.22 - this.accS * 0.6 * 0 );
    const sHead = spring(this.spr.head, 90, 9, -haC * 0.12);
    const sChest = spring(this.spr.chest, 110, 11, -haC * 0.05);
    const sSide = spring(this.spr.side, 60, 6, -turn * 1.2);

    for (const n of NAMES) { r[n][0] = r[n][1] = r[n][2] = 0; }
    // caderas: peso, balanceo y rotación opuesta al torso
    const hipsYaw = -sw * lerp(0.09, 0.17, run) * walk * lw;
    r.hips = [0.05 * lw + (run * 0.13 + 0.06 * cr) * lw + this.lean + 0.22 * pre + 0.3 * landE - 0.1 * airW, hipsYaw, -sw * 0.05 * walk * lw - clamp(turn * 0.025, -0.14, 0.14) + Math.sin(this.t * 0.45) * 0.03 * idleW];
    const aimP = this.aimW;
    const twist = this.rel * clamp(aimP + (this.atk ? 0.5 : 0), 0, 1);
    const breath = Math.sin(this.t * 1.7) * 0.014;
    r.spine = [0.04 * lw + (0.17 * cr + run * 0.04) * lw + 0.1 * run * mw - this.pitch * 0.3 * aimP - this.rec * 0.03, -hipsYaw * 0.55 + twist * 0.35, sw * 0.03 * walk * lw];
    r.chest = [breath + 0.14 * cr * lw + 0.05 * run * mw - this.pitch * 0.7 * aimP - this.rec * 0.02 + sChest * 0.6, -hipsYaw * 0.4 + twist * 0.5, Math.sin(this.t * 0.8) * 0.01 + sw * 0.02 * walk * lw];
    if (atk && atk.type === 'swing') { const u = atk.t / atk.dur; const yawk = u < 0.3 ? -0.6 * sm(u / 0.3) : u < 0.5 ? lerp(-0.6, 0.7, sm((u - 0.3) / 0.2)) : lerp(0.7, 0, sm((u - 0.5) / 0.5)); r.chest[1] += yawk; r.spine[0] += 0.2 * Math.sin(u * Math.PI); r.chest[0] += 0.08 * Math.sin(u * Math.PI); }
    if (atk && atk.type === 'punch') { const u = atk.t / atk.dur; const sgn = atk.hand ? 1 : -1; r.chest[1] += sgn * 0.3 * Math.sin(Math.min(1, u * 1.6) * Math.PI); r.spine[0] += 0.08 * Math.sin(u * Math.PI); }
    const sumX = r.hips[0] + r.spine[0] + r.chest[0], sumY = r.hips[1] + r.spine[1] + r.chest[1];
    r.neck = [-sumX * 0.45 - this.pitch * 0.1, -sumY * 0.3, 0];
    r.head = [-sumX * 0.4 - this.pitch * 0.2 + sHead * 0.8, -sumY * 0.25 + Math.sin(this.t * 0.5) * 0.02, sSide * 0.3];
    r.chest[1] -= clamp(turn * 0.05, -0.3, 0.3); r.head[1] += clamp(turn * 0.05, -0.3, 0.3) + Math.sin(this.t * 0.37) * 0.14 * idleW * (1 - aimP); r.neck[1] += Math.sin(this.t * 0.37 + 0.4) * 0.06 * idleW * (1 - aimP);
    r.spine[0] += 0.1 * pre + 0.14 * landE - this.lean * 0.4; r.chest[0] += 0.08 * landE - 0.1 * brake;
    r.pack = [sPack * 0.9 + this.lean * 0.5, 0, sSide * 0.25];
    // brazos libres (balanceo contrario a las piernas, codos más flexionados al correr)
    for (const sx of [1, -1]) {
      const S = sx > 0 ? 'L' : 'R', ph = phi + (sx > 0 ? 0 : Math.PI);
      const armA = lerp(0.24, 0.8, run) * walk;
      r['uarm' + S] = [armA * Math.sin(ph) + 0.05 * Math.sin(this.t * 1.1 + sx), 0, sx * (0.07 + 0.05 * cr + 0.04 * run)];
      r['farm' + S] = [-(0.2 + 1.0 * run * walk + 0.3 * cr) - (0.25 + 0.5 * run) * Math.max(0, -Math.sin(ph)) * walk, 0, 0];
      r['hand' + S] = [0, 0, 0];
    }
    for (const S of ['L', 'R']) {
      r['uarm' + S][0] += 0.8 * pre - 1.3 * airW - 0.45 * landE;
      r['uarm' + S][2] += (S === 'L' ? 1 : -1) * (0.5 * airW + 0.15 * landE);
      r['farm' + S][0] -= 0.5 * airW + 0.4 * landE;
    }
    // aplicar FK
    for (const n of NAMES) b[n].quaternion.setFromEuler(this._e.set(r[n][0], r[n][1], r[n][2], 'XYZ'));
    if (mw > 0.002) {
      for (const n of ['hips', 'spine', 'chest', 'neck', 'head']) { b[n].quaternion.premultiply(QI.identity().slerp(PA.q[n], mw)); }
      for (const n of ['uarmL', 'farmL', 'handL', 'uarmR', 'farmR', 'handR']) b[n].quaternion.slerp(PA.q[n], mw);
      // desplazamiento lateral al apuntar: piernas hacia la dirección de movimiento, torso mirando al frente
      if (Math.abs(this.mvAng) > 0.002) {
        const psi = this.mvAng * mw;
        b.hips.quaternion.premultiply(QY.setFromAxisAngle(YAX, psi));
        b.spine.quaternion.premultiply(QY.setFromAxisAngle(YAX, -psi * 0.5)); b.chest.quaternion.premultiply(QY);
      }
    }

    // --- piernas con IK (pies plantados en el suelo, pitch de pie con rodar talón-punta) ---
    {
      const Qh = b.hips.quaternion, Qi = this._q4.copy(Qh).invert(), hp = b.hips.position, qT = this._q, qS = this._q2, Tp = this._g, Qd = this._q3, ee = this._e;
      for (let i = 0; i < 2; i++) {
        const sx = i === 0 ? 1 : -1, S = i === 0 ? 'L' : 'R', F = targ[i];
        Tp.set(F.x, F.y, F.z).sub(hp).applyQuaternion(Qi);
        this.solveLeg(sx, Tp, qT, qS);
        b['thigh' + S].quaternion.copy(qT); b['shin' + S].quaternion.copy(qS);
        // orientación deseada del pie en el espacio del cuerpo → local
        Qd.setFromEuler(ee.set(F.pitch, F.yaw, 0, 'YXZ'));
        const chain = new THREE.Quaternion().copy(Qh).multiply(qT).multiply(qS).invert();
        b['foot' + S].quaternion.copy(chain.multiply(Qd));
        if (mw > 0.002) for (const n of ['thigh', 'shin', 'foot']) b[n + S].quaternion.slerp(PA.q[n + S], mw);
      }
    }
    this.root.updateMatrixWorld(true);

    // --- brazos con IK hacia el arma / golpes ---
    const wid = this.weaponId, QW = this._Qw, TR = this._TR, TL = this._TL, ve = this._v;
    let wR = 0, wL = 0, useWeapon = false, Er = [0, 0, 0], Tr = [0, 0, 0], offL = [0, 0, 0], qLeftExtra = null;
    const vv = vis;
    if (wid === 'pistol' || wid === 'rifle' || wid === 'bat') {
      const P = POSE[wid], a = wid === 'bat' ? 0 : aimP;
      Tr = [lerp(P.low.T[0], P.aim.T[0], a), lerp(P.low.T[1], P.aim.T[1], a), lerp(P.low.T[2], P.aim.T[2], a)];
      Er = [lerp(P.low.E[0], P.aim.E[0], a), lerp(P.low.E[1], P.aim.E[1], a), lerp(P.low.E[2], P.aim.E[2], a)];
      offL = P.L; wR = 1; wL = wid === 'bat' ? 0 : 1; useWeapon = true;
      const mv = walk * (1 - a);
      Tr[1] += Math.sin(phi * 2) * 0.012 * mv + Math.sin(this.t * 1.5) * 0.003; Tr[2] += Math.cos(phi) * 0.01 * mv;
      Er[0] += Math.sin(phi * 2) * 0.04 * mv;
      { const sw2 = a * (1 - walk * 0.7); Tr[1] += Math.sin(this.t * 1.3) * 0.0045 * sw2; Tr[0] += Math.sin(this.t * 0.9 + 1) * 0.003 * sw2; Er[1] += Math.sin(this.t * 0.7) * 0.008 * sw2; Er[0] += Math.sin(this.t * 1.1) * 0.006 * sw2; }
      if (atk && atk.type === 'reload') { const ru = atk.t / atk.dur, env = Math.sin(clamp((ru - 0.08) / 0.78, 0, 1) * Math.PI), tl = wid === 'rifle' ? 0.6 : 1; Er[2] += 0.5 * env * tl; Er[0] -= 0.4 * env * tl; Tr[2] -= 0.07 * env; Tr[1] += 0.04 * env; Tr[0] += 0.04 * env; }
      Tr[2] -= 0.035 * this.rec * (wid === 'rifle' ? 1.3 : 1); Tr[1] += 0.012 * this.rec; Er[0] -= 0.065 * this.rec * (wid === 'rifle' ? 1.4 : 1);
      Tr[1] -= 0.22 * (1 - vv) + 0.05 * pre + 0.05 * landE; Er[0] += 0.5 * (1 - vv); Tr[1] += 0.04 * airW; Tr[2] += 0.05 * brake;
      if (atk && atk.type === 'bolt') { const u = atk.t / atk.dur, bump = Math.sin(clamp(u, 0, 1) * Math.PI); Tr[2] -= 0.05 * bump; Er[2] += 0.7 * bump; Tr[1] -= 0.03 * bump; }
      if (atk && atk.type === 'swing') {
        const u = atk.t / atk.dur;
        const K = [
          { u: 0.0, T: [-0.27, -0.12, 0.17], E: [-1.0, 0, 0] },
          { u: 0.3, T: [-0.36, 0.26, -0.04], E: [-1.85, -0.5, 0.0] },
          { u: 0.42, T: [-0.05, 0.1, 0.5], E: [-0.15, 0.2, 0.0] },
          { u: 0.55, T: [0.3, 0.04, 0.36], E: [0.1, 1.25, 0.0] },
          { u: 1.0, T: [-0.27, -0.12, 0.17], E: [-1.0, 0, 0] }
        ];
        let i = 0; while (i < K.length - 2 && u > K[i + 1].u) i++;
        const t = sm(clamp((u - K[i].u) / (K[i + 1].u - K[i].u), 0, 1));
        for (let q = 0; q < 3; q++) { Tr[q] = lerp(K[i].T[q], K[i + 1].T[q], t); Er[q] = lerp(K[i].E[q], K[i + 1].E[q], t); }
        wL = u < 0.95 ? sm(Math.min(1, u * 8)) : 0;
      }
    } else if (atk && atk.type === 'punch') {
      useWeapon = false;
    }

    const qU = this._q, qF = this._q2, chestW = this._q3, tmp = this._q4;
    this.b.chest.getWorldQuaternion(chestW);
    const solveAndApply = (sx, T, wIK, handQ) => {
      const S = sx > 0 ? 'L' : 'R', u = this.b['uarm' + S], f = this.b['farm' + S], h = this.b['hand' + S];
      this.solveArm(sx, T, qU, qF);
      const fkU = u.quaternion.clone(), fkF = f.quaternion.clone(), fkH = h.quaternion.clone();
      const finU = fkU.slerp(qU, wIK), finF = fkF.slerp(qF, wIK);
      u.quaternion.copy(finU); f.quaternion.copy(finF);
      // orientación de la mano = orientación deseada en el mundo → local
      tmp.copy(chestW).multiply(finU).multiply(finF).invert().multiply(chestW).multiply(handQ);
      h.quaternion.copy(fkH.slerp(tmp, wIK));
    };

    if (useWeapon) {
      QW.setFromEuler(this._e.set(Er[0], Er[1], Er[2], 'YXZ'));
      TR.set(Tr[0], Tr[1], Tr[2]);
      solveAndApply(-1, TR, wR, QW);
      // mano izquierda
      const gripO = this._g.set(0, -0.065, 0).applyQuaternion(QW).add(TR); // origen del arma
      TL.set(offL[0], offL[1], offL[2]).applyQuaternion(QW).add(gripO).add(this._h.set(0, 0.065, 0).applyQuaternion(QW)); // muñeca = agarre + 0.065 por encima
      if (atk && atk.type === 'reload') {
        const u = atk.t / atk.dur;
        const pouch = new THREE.Vector3(0.2, -0.3, 0.1), well = new THREE.Vector3(0, -0.13, wid === 'rifle' ? 0.06 : 0.0).applyQuaternion(QW).add(gripO);
        const slF = new THREE.Vector3(0, 0.03, 0.14).applyQuaternion(QW).add(gripO), slB = new THREE.Vector3(0, 0.03, 0.04).applyQuaternion(QW).add(gripO);
        const keys = wid === 'pistol'
          ? [{ u: 0, p: TL.clone() }, { u: 0.2, p: pouch }, { u: 0.4, p: pouch.clone() }, { u: 0.55, p: well.clone().add(new THREE.Vector3(0, -0.05, 0)) }, { u: 0.7, p: well.clone() }, { u: 0.78, p: slF }, { u: 0.86, p: slB }, { u: 1, p: TL.clone() }]
          : [{ u: 0, p: TL.clone() }, { u: 0.16, p: pouch }, { u: 0.3, p: pouch.clone() }, { u: 0.42, p: well.clone().add(new THREE.Vector3(0, -0.05, 0)) }, { u: 0.5, p: well.clone() }, { u: 0.58, p: pouch.clone() }, { u: 0.7, p: well.clone().add(new THREE.Vector3(0, -0.05, 0)) }, { u: 0.8, p: well.clone() }, { u: 1, p: TL.clone() }];
        let i = 0; while (i < keys.length - 2 && u > keys[i + 1].u) i++;
        const t = sm(clamp((u - keys[i].u) / (keys[i + 1].u - keys[i].u), 0, 1));
        TL.copy(keys[i].p).lerp(keys[i + 1].p, t);
      }
      const ql = new THREE.Quaternion().copy(QW);
      solveAndApply(1, TL, wL, ql);
    } else if (atk && atk.type === 'punch') {
      const u = atk.t / atk.dur;
      const ext = u < 0.2 ? -0.3 * (u / 0.2) : u < 0.45 ? lerp(-0.3, 1, (u - 0.2) / 0.25) : lerp(1, 0, sm((u - 0.45) / 0.55));
      const env = sm(Math.min(1, u * 7)) * (u > 0.8 ? 1 - (u - 0.8) / 0.2 : 1);
      const qq = new THREE.Quaternion().setFromEuler(this._e.set(-1.45, 0, 0));
      const guardR = new THREE.Vector3(-0.17, 0.05, 0.27), guardL = new THREE.Vector3(0.17, 0.05, 0.27);
      const jab = (g, sx) => g.clone().add(new THREE.Vector3(sx * 0.05, 0.12, 0.3)).multiplyScalar(1).lerp(g, 0).add(new THREE.Vector3(0, 0, 0));
      const strikeR = new THREE.Vector3(-0.11, 0.18, 0.58), strikeL = new THREE.Vector3(0.11, 0.18, 0.58);
      const rightHits = atk.hand === 1;
      const tR = guardR.clone().lerp(strikeR, rightHits ? clamp(ext, -0.3, 1) : 0), tL = guardL.clone().lerp(strikeL, rightHits ? 0 : clamp(ext, -0.3, 1));
      solveAndApply(-1, tR, env, qq); solveAndApply(1, tL, env, qq);
      void jab;
    }
  }
}
