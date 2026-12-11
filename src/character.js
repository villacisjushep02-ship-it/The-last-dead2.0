// Superviviente procedural: cuerpo con malla "skinned", esqueleto de 17 huesos y animación por capas
// (marcha/carrera/agachado en las piernas, torso con peso e inercia, brazos con IK hacia el arma).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildWeapon, WEAPONS } from './weapons.js';

// nombre, padre, x, y, z (local). Cuerpo mirando a +Z; su izquierda es +X.
const DEF = [
  ['hips', -1, 0, 0.93, 0], ['spine', 0, 0, 0.08, 0], ['chest', 1, 0, 0.2, 0], ['neck', 2, 0, 0.27, 0], ['head', 3, 0, 0.1, 0],
  ['uarmL', 2, 0.265, 0.21, 0], ['farmL', 5, 0, -0.28, 0], ['handL', 6, 0, -0.27, 0],
  ['uarmR', 2, -0.265, 0.21, 0], ['farmR', 8, 0, -0.28, 0], ['handR', 9, 0, -0.27, 0],
  ['thighL', 0, 0.09, -0.04, 0], ['shinL', 11, 0, -0.42, 0], ['footL', 12, 0, -0.39, 0],
  ['thighR', 0, -0.09, -0.04, 0], ['shinR', 14, 0, -0.42, 0], ['footR', 15, 0, -0.39, 0]
];
const NAMES = DEF.map((d) => d[0]);
const I = {}; NAMES.forEach((n, i) => (I[n] = i));

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sm = (t) => t * t * (3 - 2 * t);

// ---------- Colores ----------
const JACKET = [0.15, 0.17, 0.1], JACKET2 = [0.2, 0.22, 0.13], SHIRT = [0.4, 0.1, 0.08], JEANS = [0.13, 0.16, 0.23], BOOT = [0.1, 0.065, 0.04],
  SKIN = [0.62, 0.42, 0.32], SKIN2 = [0.5, 0.35, 0.27], HAIR = [0.07, 0.05, 0.04], GLOVE = [0.09, 0.07, 0.06], PACK = [0.2, 0.2, 0.12],
  ROLL = [0.3, 0.24, 0.15], LEATHER = [0.17, 0.1, 0.06], SCARF = [0.42, 0.08, 0.06], SOLE = [0.03, 0.03, 0.03];

// ---------- Constructores de geometría con pesos de piel ----------
function skinY(y, joints) {
  for (const j of joints) {
    if (Math.abs(y - j.y) < j.bw) { const t = sm((j.y + j.bw - y) / (2 * j.bw)); return [j.up, j.low, 1 - t, t]; }
  }
  let b = joints[0].up;
  for (const j of joints) if (y < j.y) b = j.low;
  return [b, b, 1, 0];
}
const rigid = (b) => () => [b, b, 1, 0];
const R = (y, rx, rz, col, cx = 0, cz = 0) => ({ y, rx, rz, col, cx, cz });

function finish(pos, col, si, sw, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
function sub(rings, k) {
  const out = [];
  for (let i = 0; i < rings.length - 1; i++) {
    const a = rings[i], b = rings[i + 1];
    for (let j = 0; j < k; j++) { const t = j / k; out.push({ y: a.y + (b.y - a.y) * t, rx: a.rx + (b.rx - a.rx) * t, rz: a.rz + (b.rz - a.rz) * t, cx: a.cx + (b.cx - a.cx) * t, cz: a.cz + (b.cz - a.cz) * t, col: mixc(a.col, b.col, t) }); }
  }
  out.push(rings[rings.length - 1]); return out;
}
function lathe(rings, n, skin, o = {}) {
  if (o.sub) rings = sub(rings, o.sub);
  const wr = o.wr || 0;
  const pos = [], col = [], si = [], sw = [], idx = [];
  const closed = !o.arc, segs = closed ? n : n + 1;
  const a0 = o.arc ? o.arc[0] : 0, a1 = o.arc ? o.arc[1] : Math.PI * 2;
  for (const r of rings) {
    for (let j = 0; j < segs; j++) {
      const a = a0 + ((a1 - a0) * j) / n;
      const w = wr ? 1 + wr * (Math.sin(a * 3 + r.y * 47) + 0.6 * Math.sin(a * 5 - r.y * 83 + 1.3) + 0.5 * Math.sin(r.y * 120 + a)) : 1;
      pos.push(r.cx + r.rx * w * Math.sin(a), r.y, r.cz + r.rz * w * Math.cos(a));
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
  return finish(pos, col, si, sw, idx);
}
function box(w, h, d, x, y, z, col, bone, rot) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rot) { g.rotateX(rot[0] || 0); g.rotateY(rot[1] || 0); g.rotateZ(rot[2] || 0); }
  g.translate(x, y, z);
  const n = g.attributes.position.count, c = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { c[i * 3] = col[0]; c[i * 3 + 1] = col[1]; c[i * 3 + 2] = col[2]; si[i * 4] = bone; sw[i * 4] = 1; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  return g;
}


// Sombreado horneado en colores: manchas de tela, suciedad abajo, pliegues oscuros en codos/rodillas y bajo la ropa.
function bake(g) {
  const p = g.attributes.position, c = g.attributes.color, n = g.attributes.normal;
  const h = (x, y, z) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v); };
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ny = n.getY(i);
    let k = 0.9 + 0.2 * h(Math.round(x * 90), Math.round(y * 90), Math.round(z * 90));
    k *= 0.8 + 0.2 * (ny * 0.5 + 0.5); // cavidad: caras hacia abajo más oscuras
    for (const j of [1.14, 0.47]) k *= 1 - 0.28 * Math.exp(-((y - j) * (y - j)) / 0.0009);   // pliegues en codo y rodilla
    k *= 1 - 0.25 * Math.exp(-((y - 0.77) * (y - 0.77)) / 0.002) * (Math.abs(x) < 0.2 ? 1 : 0); // bajo la chaqueta
    let r = c.getX(i) * k, gg = c.getY(i) * k, b = c.getZ(i) * k;
    if (y < 0.55) { const m = Math.min(1, (0.55 - y) * 1.6) * (0.35 + 0.65 * h(Math.round(x * 30), Math.round(y * 30), Math.round(z * 30))); r += (0.16 - r) * m * 0.55; gg += (0.11 - gg) * m * 0.55; b += (0.07 - b) * m * 0.55; }
    c.setXYZ(i, r, gg, b);
  }
  return g;
}

function buildBody() {
  const P = [], N = 12, c0 = I.chest;
  // --- torso (chaqueta) ---
  const torsoSkin = (y) => skinY(y, [{ y: 1.12, up: I.chest, low: I.spine, bw: 0.1 }, { y: 0.97, up: I.spine, low: I.hips, bw: 0.07 }]);
  P.push(lathe([
    R(0.78, 0.168, 0.108, JACKET), R(0.84, 0.178, 0.114, JACKET), R(0.95, 0.172, 0.108, JACKET), R(1.06, 0.166, 0.104, JACKET),
    R(1.18, 0.192, 0.118, JACKET2), R(1.3, 0.214, 0.128, JACKET2), R(1.4, 0.2, 0.118, JACKET), R(1.45, 0.13, 0.09, JACKET), R(1.47, 0.07, 0.065, JACKET)
  ], 16, torsoSkin, { sub: 3, wr: 0.012 }));
  P.push(lathe([R(0.76, 0.17, 0.11, SHIRT), R(0.8, 0.172, 0.112, SHIRT)], N, rigid(I.hips), { capBottom: false })); // camisa asomando por debajo
  P.push(lathe([R(1.43, 0.1, 0.09, SHIRT), R(1.49, 0.092, 0.084, SHIRT)], N, rigid(I.chest))); // cuello de camisa
  // --- cuello, cabeza ---
  const neckSkin = (y) => skinY(y, [{ y: 1.56, up: I.head, low: I.neck, bw: 0.05 }, { y: 1.46, up: I.neck, low: I.chest, bw: 0.04 }]);
  P.push(lathe([R(1.44, 0.06, 0.06, SKIN), R(1.52, 0.052, 0.055, SKIN), R(1.6, 0.052, 0.055, SKIN)], 10, neckSkin));
  P.push(lathe([R(1.45, 0.088, 0.083, SCARF), R(1.5, 0.08, 0.077, SCARF), R(1.545, 0.07, 0.07, SCARF)], 10, rigid(I.neck))); // pañuelo
  const H = rigid(I.head);
  P.push(lathe([
    R(1.55, 0.03, 0.04, SKIN2, 0, 0.01), R(1.575, 0.068, 0.08, SKIN2, 0, 0.012), R(1.6, 0.084, 0.098, SKIN2, 0, 0.01), R(1.64, 0.094, 0.11, SKIN, 0, 0.006),
    R(1.69, 0.1, 0.116, SKIN, 0, 0.004), R(1.74, 0.098, 0.113, SKIN, 0, 0.004), R(1.78, 0.088, 0.1, SKIN), R(1.81, 0.06, 0.07, SKIN), R(1.83, 0.02, 0.03, SKIN)
  ], 18, H, { sub: 2 }));
  P.push(lathe([R(1.62, 0.094, 0.106, HAIR, 0, -0.012), R(1.68, 0.108, 0.124, HAIR, 0, -0.012), R(1.74, 0.107, 0.122, HAIR, 0, -0.012), R(1.79, 0.095, 0.108, HAIR, 0, -0.01)],
    14, H, { arc: [0.95, 5.33], capBottom: false, capTop: false }));
  P.push(lathe([R(1.785, 0.092, 0.106, HAIR, 0, -0.006), R(1.82, 0.055, 0.065, HAIR, 0, -0.006), R(1.835, 0.02, 0.03, HAIR)], 14, H));
  const hb = I.head;
  P.push(box(0.17, 0.035, 0.03, 0, 1.775, 0.095, HAIR, hb), box(0.03, 0.016, 0.012, 0.037, 1.696, 0.109, [0.03, 0.02, 0.02], hb), box(0.03, 0.016, 0.012, -0.037, 1.696, 0.109, [0.03, 0.02, 0.02], hb),
    box(0.045, 0.01, 0.014, 0.037, 1.72, 0.108, HAIR, hb), box(0.045, 0.01, 0.014, -0.037, 1.72, 0.108, HAIR, hb),
    box(0.028, 0.045, 0.03, 0, 1.667, 0.118, SKIN2, hb), box(0.05, 0.009, 0.012, 0, 1.628, 0.108, [0.3, 0.12, 0.1], hb),
    box(0.014, 0.04, 0.03, 0.1, 1.68, -0.005, SKIN, hb), box(0.014, 0.04, 0.03, -0.1, 1.68, -0.005, SKIN, hb));
  // --- brazos ---
  for (const sx of [1, -1]) {
    const S = sx > 0 ? 'L' : 'R', cx = sx * 0.265, up = I['uarm' + S], fa = I['farm' + S], hd = I['hand' + S];
    P.push(lathe([R(1.13, 0.042, 0.042, JACKET, cx), R(1.2, 0.046, 0.046, JACKET, cx), R(1.3, 0.05, 0.05, JACKET2, cx), R(1.39, 0.054, 0.054, JACKET2, cx), R(1.44, 0.047, 0.047, JACKET, cx), R(1.468, 0.02, 0.02, JACKET, cx)],
      12, (y) => skinY(y, [{ y: 1.14, up, low: fa, bw: 0.07 }]), { sub: 3, wr: 0.016 }));
    P.push(lathe([R(0.88, 0.031, 0.031, SKIN, cx), R(0.95, 0.034, 0.034, SKIN, cx), R(1.0, 0.037, 0.037, SKIN, cx), R(1.02, 0.045, 0.045, JACKET2, cx), R(1.08, 0.043, 0.043, JACKET, cx), R(1.14, 0.043, 0.043, JACKET, cx), R(1.16, 0.04, 0.04, JACKET, cx)],
      12, (y) => skinY(y, [{ y: 1.14, up, low: fa, bw: 0.07 }, { y: 0.88, up: fa, low: hd, bw: 0.025 }]), { sub: 3, wr: 0.016 }));
    P.push(lathe([R(0.755, 0.028, 0.02, GLOVE, cx), R(0.79, 0.042, 0.028, GLOVE, cx), R(0.84, 0.04, 0.03, GLOVE, cx), R(0.885, 0.034, 0.032, GLOVE, cx)], 8, rigid(hd)));
    P.push(box(0.016, 0.05, 0.026, cx + sx * 0.036, 0.83, 0.014, GLOVE, hd));
  }
  // --- piernas y botas ---
  for (const sx of [1, -1]) {
    const S = sx > 0 ? 'L' : 'R', cx = sx * 0.09, th = I['thigh' + S], sh = I['shin' + S], ft = I['foot' + S];
    P.push(lathe([R(0.46, 0.062, 0.062, JEANS, cx), R(0.55, 0.07, 0.074, JEANS, cx), R(0.7, 0.08, 0.085, JEANS, cx), R(0.84, 0.088, 0.092, JEANS, cx), R(0.92, 0.082, 0.09, JEANS, cx)],
      14, (y) => skinY(y, [{ y: 0.9, up: I.hips, low: th, bw: 0.05 }, { y: 0.47, up: th, low: sh, bw: 0.09 }]), { sub: 3, wr: 0.016 }));
    P.push(lathe([R(0.09, 0.056, 0.06, BOOT, cx), R(0.14, 0.057, 0.061, BOOT, cx), R(0.22, 0.06, 0.064, BOOT, cx), R(0.26, 0.064, 0.068, LEATHER, cx), R(0.3, 0.054, 0.058, JEANS, cx), R(0.4, 0.058, 0.06, JEANS, cx), R(0.48, 0.062, 0.064, JEANS, cx)],
      12, (y) => skinY(y, [{ y: 0.47, up: th, low: sh, bw: 0.09 }, { y: 0.09, up: sh, low: ft, bw: 0.04 }]), { sub: 3, wr: 0.014 }));
    P.push(box(0.1, 0.09, 0.26, cx, 0.05, 0.075, BOOT, ft), box(0.105, 0.028, 0.285, cx, 0.014, 0.08, SOLE, ft), box(0.09, 0.05, 0.08, cx, 0.045, 0.19, BOOT, ft));
  }
  // --- cinturón, bolsas, funda ---
  P.push(lathe([R(0.92, 0.176, 0.116, LEATHER), R(0.965, 0.176, 0.116, LEATHER)], N, rigid(I.hips)));
  P.push(box(0.04, 0.035, 0.012, 0, 0.945, 0.12, [0.45, 0.4, 0.3], I.hips));
  P.push(box(0.06, 0.16, 0.1, -0.19, 0.84, 0.02, LEATHER, I.hips), box(0.07, 0.07, 0.07, 0.19, 0.9, 0.0, LEATHER, I.hips), box(0.06, 0.1, 0.08, 0.2, 0.82, 0.03, JACKET2, I.hips));
  // --- mochila, correas, linterna ---
  const c = I.chest;
  P.push(box(0.32, 0.42, 0.17, 0, 1.27, -0.19, PACK, c), box(0.3, 0.1, 0.18, 0, 1.5, -0.19, JACKET2, c), box(0.09, 0.2, 0.08, 0.17, 1.2, -0.2, PACK, c), box(0.09, 0.2, 0.08, -0.17, 1.2, -0.2, PACK, c),
    box(0.34, 0.1, 0.1, 0, 1.0, -0.22, ROLL, c), box(0.3, 0.07, 0.07, 0, 1.58, -0.2, ROLL, c));
  P.push(box(0.045, 0.38, 0.02, 0.1, 1.3, 0.122, LEATHER, c), box(0.045, 0.38, 0.02, -0.1, 1.3, 0.122, LEATHER, c), box(0.22, 0.03, 0.02, 0, 1.27, 0.128, LEATHER, c),
    box(0.03, 0.08, 0.03, 0.12, 1.22, 0.14, [0.06, 0.06, 0.06], c));
  // --- detalles de ropa y equipo ---
  P.push(lathe([R(1.41, 0.118, 0.102, JACKET2), R(1.46, 0.108, 0.096, JACKET2), R(1.5, 0.1, 0.09, JACKET)], 14, rigid(I.chest), { capBottom: false, capTop: false })); // cuello alto
  P.push(box(0.012, 0.5, 0.012, 0, 1.14, 0.12, [0.07, 0.07, 0.06], c0), box(0.075, 0.032, 0.014, 0.1, 0.9, 0.108, JACKET2, I.spine, [0, 0, 0.1]), box(0.075, 0.032, 0.014, -0.1, 0.9, 0.108, JACKET2, I.spine, [0, 0, -0.1]),
    box(0.07, 0.05, 0.016, 0.09, 1.26, 0.128, JACKET2, c0), box(0.07, 0.05, 0.016, -0.09, 1.26, 0.128, JACKET2, c0),
    box(0.1, 0.014, 0.07, 0.235, 1.425, 0, JACKET, c0, [0, 0, -0.25]), box(0.1, 0.014, 0.07, -0.235, 1.425, 0, JACKET, c0, [0, 0, 0.25]));
  for (const sx of [1, -1]) {
    const S = sx > 0 ? 'L' : 'R', cx = sx * 0.265, fa = I['farm' + S], hd = I['hand' + S], cx2 = sx * 0.09, sh = I['shin' + S];
    P.push(box(0.05, 0.075, 0.05, cx, 1.14, -0.01, [0.1, 0.11, 0.07], fa)); // codera
    for (let i = 0; i < 4; i++) P.push(box(0.011, 0.04, 0.014, cx + (i - 1.5) * 0.0105, 0.74, 0.024, GLOVE, hd));
    P.push(box(0.075, 0.07, 0.014, cx2, 0.49, 0.073, [0.08, 0.1, 0.16], sh)); // rodillera
    P.push(lathe([R(0.255, 0.068, 0.071, JEANS, cx2), R(0.29, 0.063, 0.066, [0.1, 0.12, 0.18], cx2), R(0.31, 0.058, 0.06, JEANS, cx2)], 10, rigid(sh), { capTop: false })); // dobladillo
    for (const y of [0.16, 0.2, 0.24]) P.push(box(0.045, 0.007, 0.01, cx2, y, 0.062, [0.55, 0.5, 0.42], sh)); // cordones
  }
  P.push(box(0.045, 0.018, 0.045, 0.265, 0.93, 0, [0.07, 0.07, 0.08], I.farmL)); // reloj
  P.push(box(0.04, 0.012, 0.04, 0.265, 0.93, 0, [0.3, 0.3, 0.32], I.farmL));
  // mochila: bolsillos, botella, correas de compresión, taza
  P.push(box(0.085, 0.2, 0.1, 0.19, 1.18, -0.19, JACKET2, c0), box(0.085, 0.2, 0.1, -0.19, 1.18, -0.19, JACKET2, c0), box(0.055, 0.17, 0.055, -0.205, 1.2, -0.12, [0.1, 0.22, 0.32], c0),
    box(0.058, 0.02, 0.058, -0.205, 1.3, -0.12, [0.05, 0.05, 0.05], c0), box(0.065, 0.07, 0.055, 0.13, 0.98, -0.285, [0.4, 0.4, 0.42], c0));
  for (const y of [1.12, 1.26, 1.4]) P.push(box(0.335, 0.014, 0.185, 0, y, -0.19, [0.12, 0.12, 0.07], c0));
  for (const x of [-0.1, 0.1]) P.push(box(0.022, 0.4, 0.012, x, 1.27, -0.28, LEATHER, c0), box(0.03, 0.025, 0.014, x, 1.2, -0.285, [0.5, 0.45, 0.35], c0));
  P.push(box(0.05, 0.22, 0.02, 0.3, 1.0, 0.0, JACKET, c0)); // 
  // cuchillo en la bota y tira de la funda
  P.push(box(0.012, 0.11, 0.03, 0.085, 0.37, 0.1, [0.5, 0.5, 0.52], I.shinR), box(0.014, 0.05, 0.035, 0.085, 0.43, 0.1, LEATHER, I.shinR));
  P.push(box(0.065, 0.02, 0.105, -0.19, 0.93, 0.02, LEATHER, I.hips), box(0.02, 0.1, 0.045, -0.2, 0.78, 0.035, LEATHER, I.thighR));
  // cara y pelo extra
  P.push(box(0.034, 0.012, 0.008, 0.037, 1.696, 0.106, [0.85, 0.82, 0.78], hb), box(0.034, 0.012, 0.008, -0.037, 1.696, 0.106, [0.85, 0.82, 0.78], hb),
    box(0.1, 0.045, 0.012, 0, 1.612, 0.103, [0.18, 0.12, 0.1], hb), box(0.05, 0.008, 0.012, 0, 1.612, 0.108, [0.3, 0.12, 0.1], hb),
    box(0.05, 0.04, 0.03, 0.095, 1.74, -0.02, HAIR, hb), box(0.05, 0.04, 0.03, -0.095, 1.74, -0.02, HAIR, hb), box(0.14, 0.07, 0.04, 0, 1.7, -0.11, HAIR, hb),
    box(0.1, 0.03, 0.04, 0.02, 1.805, 0.075, HAIR, hb, [-0.3, 0, 0.2]), box(0.07, 0.025, 0.04, -0.05, 1.8, 0.06, HAIR, hb, [-0.2, 0, -0.25]));
  return bake(mergeGeometries(P));
}

// ---------- Datos de pose para armas (en el espacio del pecho) ----------
const POSE = {
  pistol: { low: { T: [-0.13, -0.02, 0.3], E: [0.75, 0, 0] }, aim: { T: [-0.06, 0.19, 0.46], E: [0, 0, 0] }, L: [0.05, -0.07, 0.0] },
  rifle:  { low: { T: [-0.17, -0.02, 0.2], E: [0.95, 0.3, 0] }, aim: { T: [-0.1, 0.13, 0.28], E: [0, 0, 0] }, L: [0.0, -0.05, 0.3] },
  bat:    { low: { T: [-0.27, -0.12, 0.17], E: [-1.0, 0, 0] }, aim: { T: [-0.27, -0.12, 0.17], E: [-1.0, 0, 0] }, L: [0, 0, 0.13] }
};

const DOWN = new THREE.Vector3(0, -1, 0);
const L1 = 0.28, L2 = 0.27;

function fabricMat() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xc8c8c8, roughness: 0.92, metalness: 0.0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vOP;
float hh(vec3 p){ p = fract(p*0.3183099+0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vn3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f); return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ float w = vn3(vOP * vec3(160.0, 60.0, 160.0)) * 0.6 + vn3(vOP * 520.0) * 0.4; diffuseColor.rgb *= 0.78 + 0.44 * w; }`);
  };
  m.customProgramCacheKey = () => 'fabric1';
  return m;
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
    this.t = 0; this.sp = 0; this.cr = 0; this.aimW = 0; this.pitch = 0; this.rel = 0; this.lastSpd = 0; this.lean = 0; this.phase = 0; this.lastStep = 0;
    this.accS = 0; this.jt = -1; this.air = false; this.airW = 0; this.landT = 0; this.landK = 0; this.vyS = 0; this.rec = 0; this.atk = null; this.punchHand = 0; this.hitDone = false;
    this.onEvent = null;
    this._e = new THREE.Euler(); this._q = new THREE.Quaternion(); this._q2 = new THREE.Quaternion(); this._q3 = new THREE.Quaternion(); this._q4 = new THREE.Quaternion();
    this._v = new THREE.Vector3(); this._v2 = new THREE.Vector3(); this._TR = new THREE.Vector3(); this._TL = new THREE.Vector3();
    this._Qw = new THREE.Quaternion(); this._g = new THREE.Vector3(); this._h = new THREE.Vector3();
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

  // Resuelve un brazo con IK de dos huesos. Entrada: objetivo de la muñeca en espacio del pecho.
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

  update(dt, s) {
    const b = this.b, r = this.r, k = (rt) => 1 - Math.exp(-rt * dt);
    this.t += dt;
    this.sp += (s.speed - this.sp) * k(6);
    this.cr += (s.crouch - this.cr) * k(7);
    this.aimW += ((s.aim ? 1 : 0) - this.aimW) * k(9);
    this.pitch += (s.pitch - this.pitch) * k(10);
    this.rel += (s.aimRel - this.rel) * k(10);
    this.rec = Math.max(0, this.rec - dt * 5.5);
    const sp = this.sp, run = clamp((sp - 2.0) / 2.2, 0, 1), walk = clamp(sp / 1.0, 0, 1), cr = this.cr;
    const acc = (this.sp - this.lastSpd) / Math.max(dt, 1e-3); this.lastSpd = this.sp;
    this.accS += (acc - this.accS) * k(6);
    this.lean += (clamp(this.accS * 0.03, -0.2, 0.22) - this.lean) * k(8);
    const brake = clamp(-this.accS / 5, 0, 1);

    // --- salto: anticipación, aire, aterrizaje ---
    if (this.jt >= 0) { this.jt += dt; if (this.jt >= 0.12) { this.jt = -1; this.emit('jumpgo'); } }
    if (s.air && !this.air) this.air = true;
    if (!s.air && this.air) { this.air = false; this.landK = clamp(-this.vyS / 6, 0.35, 1.25); this.landT = 0.34; this.emit('land', this.landK); }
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

    // --- marcha ---
    const stride = lerp(lerp(1.25, 2.3, run), 0.95, cr);
    this.phase += (s.back ? -1 : 1) * (sp / stride) * Math.PI * 2 * dt;
    const phi = this.phase;
    const st = Math.floor(phi / Math.PI);
    if (st !== this.lastStep) { this.lastStep = st; if (sp > 0.5) this.emit('step', { run, crouch: cr, foot: st & 1 }); }
    const A = lerp(0.3, 0.82, run) * walk, KN = lerp(0.85, 1.45, run) * walk, bob = lerp(0.012, 0.05, run) * walk, sw = Math.sin(phi);
    for (const n of NAMES) { r[n][0] = r[n][1] = r[n][2] = 0; }

    // caderas: peso, balanceo y rotación opuesta al torso
    const hipsYaw = sw * lerp(0.08, 0.16, run) * walk;
    b.hips.position.set(sw * 0.018 * walk, 0.93 - 0.31 * cr - bob * Math.abs(Math.cos(phi)) - 0.012 * Math.sin(this.t * 1.5) - 0.17 * pre - 0.3 * landE - 0.03 * brake + 0.05 * airW, 0);
    b.hips.position.x += Math.sin(this.t * 0.45) * 0.014 * idleW;
    r.hips = [0.05 + run * 0.13 + this.lean + 0.1 * cr + 0.22 * pre + 0.3 * landE - 0.1 * airW, hipsYaw, -sw * 0.05 * walk - clamp(turn * 0.025, -0.14, 0.14) + Math.sin(this.t * 0.45) * 0.03 * idleW];
    const aimP = this.aimW;
    const twist = this.rel * clamp(aimP + (this.atk ? 0.5 : 0), 0, 1);
    const breath = Math.sin(this.t * 1.7) * 0.012;
    r.spine = [0.04 + 0.25 * cr + run * 0.04 - this.pitch * 0.3 * aimP - this.rec * 0.05, -hipsYaw * 0.55 + twist * 0.35, sw * 0.03 * walk];
    r.chest = [breath + 0.2 * cr - this.pitch * 0.7 * aimP - this.rec * 0.04, -hipsYaw * 0.4 + twist * 0.5, Math.sin(this.t * 0.8) * 0.01 + sw * 0.02 * walk];
    // peso al golpear
    if (atk && atk.type === 'swing') { const u = atk.t / atk.dur; const yawk = u < 0.3 ? -0.9 * sm(u / 0.3) : u < 0.5 ? lerp(-0.9, 0.95, sm((u - 0.3) / 0.2)) : lerp(0.95, 0, sm((u - 0.5) / 0.5)); r.chest[1] += yawk; r.spine[0] += 0.12 * Math.sin(u * Math.PI); }
    if (atk && atk.type === 'punch') { const u = atk.t / atk.dur; const sgn = atk.hand ? 1 : -1; r.chest[1] += sgn * 0.3 * Math.sin(Math.min(1, u * 1.6) * Math.PI); r.spine[0] += 0.08 * Math.sin(u * Math.PI); }
    const sumX = r.hips[0] + r.spine[0] + r.chest[0], sumY = r.hips[1] + r.spine[1] + r.chest[1];
    r.neck = [-sumX * 0.45 - this.pitch * 0.1, -sumY * 0.3, 0];
    r.head = [-sumX * 0.4 - this.pitch * 0.2, -sumY * 0.25 + Math.sin(this.t * 0.5) * 0.02, 0];
    r.chest[1] -= clamp(turn * 0.05, -0.3, 0.3); r.head[1] += clamp(turn * 0.05, -0.3, 0.3) + Math.sin(this.t * 0.37) * 0.14 * idleW * (1 - aimP); r.neck[1] += Math.sin(this.t * 0.37 + 0.4) * 0.06 * idleW * (1 - aimP);
    r.spine[0] += 0.1 * pre + 0.14 * landE - this.lean * 0.4; r.chest[0] += 0.08 * landE - 0.1 * brake;

    // piernas
    for (const sx of [1, -1]) {
      const S = sx > 0 ? 'L' : 'R', ph = phi + (sx > 0 ? 0 : Math.PI);
      const th = -A * Math.sin(ph) - 1.0 * cr;
      const kn = 0.05 + KN * Math.pow(Math.max(0, Math.cos(ph)), 1.3) + 1.7 * cr;
      r['thigh' + S] = [th, 0, sx * (0.03 + 0.08 * cr)];
      r['shin' + S] = [kn, 0, 0];
      r['foot' + S] = [-(th + kn) * 0.8 + 0.12 * Math.sin(ph + 1.2) * walk, 0, 0];
    }
    // piernas: salto y aterrizaje
    for (const sx of [1, -1]) {
      const S = sx > 0 ? 'L' : 'R', lead = sx > 0 ? 1 : 0;
      r['thigh' + S][0] += -(0.75 * pre + 1.05 * landE) - brake * 0.18;
      r['shin' + S][0] += 1.15 * pre + 1.7 * landE;
      r['foot' + S][0] += -(0.45 * pre + 0.8 * landE);
      if (airW > 0.01) {
        r['thigh' + S][0] = lerp(r['thigh' + S][0], lead ? -0.85 : 0.2, airW);
        r['shin' + S][0] = lerp(r['shin' + S][0], lead ? 1.0 : 1.5, airW);
        r['foot' + S][0] = lerp(r['foot' + S][0], lead ? 0.3 : 0.5, airW);
        r['thigh' + S][2] = lerp(r['thigh' + S][2], sx * 0.12, airW);
      }
    }
    // brazos libres (balanceo contrario a las piernas)
    for (const sx of [1, -1]) {
      const S = sx > 0 ? 'L' : 'R', ph = phi + (sx > 0 ? 0 : Math.PI);
      const armA = lerp(0.22, 0.75, run) * walk;
      r['uarm' + S] = [armA * Math.sin(ph) + 0.05 * Math.sin(this.t * 1.1 + sx), 0, sx * (0.07 + 0.05 * cr)];
      r['farm' + S] = [-(0.18 + 0.9 * run * walk + 0.3 * cr) - 0.2 * Math.max(0, -Math.sin(ph)) * walk, 0, 0];
      r['hand' + S] = [0, 0, 0];
    }

    for (const S of ['L', 'R']) {
      r['uarm' + S][0] += 0.8 * pre - 1.3 * airW - 0.45 * landE;
      r['uarm' + S][2] += (S === 'L' ? 1 : -1) * (0.5 * airW + 0.15 * landE);
      r['farm' + S][0] -= 0.5 * airW + 0.4 * landE;
    }
    // aplicar FK
    for (const n of NAMES) b[n].quaternion.setFromEuler(this._e.set(r[n][0], r[n][1], r[n][2], 'XYZ'));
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
      Tr[2] -= 0.06 * this.rec * (wid === 'rifle' ? 1.4 : 1); Tr[1] += 0.02 * this.rec; Er[0] -= 0.12 * this.rec * (wid === 'rifle' ? 1.6 : 1);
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
        const keys = [{ u: 0, p: TL.clone() }, { u: 0.2, p: pouch }, { u: 0.42, p: pouch.clone() }, { u: 0.6, p: well.clone().add(new THREE.Vector3(0, -0.05, 0)) }, { u: 0.8, p: well.clone() }, { u: 1, p: TL.clone() }];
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
