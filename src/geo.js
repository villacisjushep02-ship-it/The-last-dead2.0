// Geometría procedural ligera (con colores de vértice) para móvil de gama media.
// Todo es indexado y tiene position/normal/uv/color para poder fusionarse con mergeGeometries.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export function mulberry(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const UP = new THREE.Vector3(0, 1, 0);
const setColor = (geo, r, g, b) => {
  const n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = r; a[i * 3 + 1] = g; a[i * 3 + 2] = b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
};

// Cilindro cónico desde "start" en dirección "dir"
export function taperedCyl(start, dir, len, rTop, rBot, seg, col, capped = true) {
  const g = new THREE.CylinderGeometry(rTop, rBot, len, seg, 1, !capped);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize()));
  g.translate(start.x, start.y, start.z);
  return setColor(g, col[0], col[1], col[2]);
}

// "Falda" de ramas de un pino: ápice + anillo medio + anillo exterior caído
function skirt(y0, r, h, N, rnd, shade, tint) {
  const pos = [], col = [], idx = [];
  const put = (x, y, z, k) => {
    pos.push(x, y, z);
    col.push(tint[0] * k * shade, tint[1] * k * shade, tint[2] * k * shade);
  };
  put(0, y0 + h, 0, 1.25);
  const rot = rnd() * 6.28;
  for (let i = 0; i < N; i++) {
    const a = rot + (i / N) * Math.PI * 2, rr = r * 0.6 * (0.9 + rnd() * 0.2);
    put(Math.cos(a) * rr, y0 + h * 0.5 + (rnd() - 0.5) * 0.12, Math.sin(a) * rr, 1.0);
  }
  for (let i = 0; i < N; i++) {
    const a = rot + (i / N) * Math.PI * 2 + 0.05, rr = r * ((i & 1) ? 0.72 : 1.0) * (0.85 + rnd() * 0.3);
    put(Math.cos(a) * rr, y0 - 0.12 * r + (rnd() - 0.5) * 0.18, Math.sin(a) * rr, (i & 1) ? 0.62 : 0.78);
  }
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N, m0 = 1 + i, m1 = 1 + j, o0 = 1 + N + i, o1 = 1 + N + j;
    idx.push(0, m0, m1, m0, o0, o1, m0, o1, m1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Pino. lod 0 ≈ 330 triángulos, lod 1 ≈ 90.
export function pine(lod, seed = 1) {
  const rnd = mulberry(seed);
  const H = 7.2, parts = [];
  parts.push(taperedCyl(new THREE.Vector3(0, 0, 0), UP, H * 0.78, 0.06, 0.24, 6, [0.2, 0.14, 0.09], false));
  const tiers = lod === 0 ? 7 : 4, N = lod === 0 ? 12 : 7;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const y0 = 1.5 + t * (H - 2.9);
    const r = (2.0 - t * 1.5) * (lod === 0 ? 1 : 1.12);
    const h = (1.55 - t * 0.45) * (lod === 0 ? 1 : 1.35);
    const shade = 0.55 + t * 0.55;
    parts.push(skirt(y0, r, h, N, rnd, shade, [0.25, 0.31, 0.17]));
  }
  return mergeGeometries(parts);
}

const nz = (x, y, z) => Math.sin(x * 1.7 + y * 2.3) * Math.cos(z * 1.9 + x * 1.1) * 0.5 + Math.sin(y * 3.1 + z * 2.7) * 0.5;

// Roca de ~320 triángulos con UV por proyección para reutilizar una textura de roca
export function rock(seed = 1) {
  const rnd = mulberry(seed);
  let g = new THREE.IcosahedronGeometry(1, 2);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position, n = p.count;
  const col = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  const ox = rnd() * 10, oy = rnd() * 10, oz = rnd() * 10, v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const d = 1 + 0.3 * nz(v.x * 1.7 + ox, v.y * 1.7 + oy, v.z * 1.7 + oz) + 0.14 * nz(v.x * 4.3 + oz, v.y * 4.3 + ox, v.z * 4.3 + oy) + 0.05 * nz(v.x * 9.1 + oy, v.y * 9.1 + oz, v.z * 9.1 + ox);
    let x = v.x * d, y = v.y * d * 0.72, z = v.z * d * 0.92;
    if (y < -0.32) y = -0.32 + (y + 0.32) * 0.15;
    p.setXYZ(i, x, y, z);
    const k = 0.85 + 0.4 * Math.min(1, Math.max(0, (y + 0.4) / 1.2));
    col[i * 3] = k * 0.95; col[i * 3 + 1] = k * 0.95; col[i * 3 + 2] = k;
    uv[i * 2] = x * 0.7 + z * 0.35; uv[i * 2 + 1] = y * 0.7 + z * 0.35;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

// Árbol seco ramificado (~580 triángulos)
export function deadTree(seed = 1) {
  const rnd = mulberry(seed), parts = [];
  const branch = (start, dir, len, r0, depth) => {
    const k = 0.85 + rnd() * 0.3;
    parts.push(taperedCyl(start, dir, len, r0 * 0.6, r0, 5, [0.34 * k, 0.29 * k, 0.24 * k]));
    if (depth <= 0) return;
    const kids = depth === 3 ? 4 : 2;
    for (let i = 0; i < kids; i++) {
      const d = dir.clone().add(new THREE.Vector3((rnd() - 0.5) * 1.5, rnd() * 0.4 + 0.15, (rnd() - 0.5) * 1.5)).normalize();
      const s = start.clone().addScaledVector(dir, len * (0.4 + rnd() * 0.55));
      branch(s, d, len * 0.58, r0 * 0.5, depth - 1);
    }
  };
  branch(new THREE.Vector3(0, 0, 0), UP, 4.2, 0.22, 3);
  return mergeGeometries(parts);
}

// Tronco caído
export function fallenLog(seed = 1) {
  const rnd = mulberry(seed);
  const len = 3 + rnd() * 3;
  const g = taperedCyl(new THREE.Vector3(-len / 2, 0.24, 0), new THREE.Vector3(1, 0, 0), len, 0.2, 0.27, 7, [0.36, 0.31, 0.26]);
  return g;
}

// Mata de pasto: 7 hojas, 21 triángulos
export function grassTuft(seed = 1) {
  const rnd = mulberry(seed);
  const pos = [], col = [], idx = [];
  let base = 0;
  for (let b = 0; b < 7; b++) {
    const a = rnd() * 6.28, off = rnd() * 0.16;
    const cx = Math.cos(a) * off, cz = Math.sin(a) * off;
    const h = 0.28 + rnd() * 0.34, w = 0.016 + rnd() * 0.012;
    const la = rnd() * 6.28, lean = 0.12 + rnd() * 0.22;
    const lx = Math.cos(la) * lean, lz = Math.sin(la) * lean;
    const sx = Math.cos(a + 1.57), sz = Math.sin(a + 1.57);
    const v = 0.8 + rnd() * 0.4;
    const P = [
      [cx - sx * w, 0, cz - sz * w, 0.05, 0.08, 0.04],
      [cx + sx * w, 0, cz + sz * w, 0.05, 0.08, 0.04],
      [cx + sx * w * 0.7 + lx * h * 0.35, h * 0.55, cz + sz * w * 0.7 + lz * h * 0.35, 0.17, 0.23, 0.08],
      [cx - sx * w * 0.7 + lx * h * 0.35, h * 0.55, cz - sz * w * 0.7 + lz * h * 0.35, 0.17, 0.23, 0.08],
      [cx + lx * h, h, cz + lz * h, 0.30, 0.37, 0.14]
    ];
    for (const q of P) { pos.push(q[0], q[1], q[2]); col.push(q[3] * v, q[4] * v, q[5] * v); }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3, base + 3, base + 2, base + 4);
    base += 5;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const nrm = new Float32Array(pos.length); for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  g.setIndex(idx);
  return g;
}

// Inyecta balanceo por viento (y normales sin voltear) en un material Lambert instanciado
export function addSway(mat, timeUniform, amp, flatNormals = false, nearFade = false) {
  // three.js cachea programas por el texto de onBeforeCompile; la amplitud va en la clave para no mezclar materiales
  mat.customProgramCacheKey = () => `sway-${amp}-${flatNormals}-${nearFade}`;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = timeUniform;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `
        vec3 transformed = vec3( position );
        #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x * 0.6 + instanceMatrix[3].z * 0.45;
        #else
          float ph = 0.0;
        #endif
        float bend = position.y * position.y;
        transformed.x += sin( uTime * 1.7 + ph ) * bend * ${amp.toFixed(4)};
        transformed.z += cos( uTime * 1.3 + ph * 1.3 ) * bend * ${(amp * 0.65).toFixed(4)};
        ${nearFade ? `
        #ifdef USE_INSTANCING
          float cd = distance( ( modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz, cameraPosition );
          transformed.y *= smoothstep( 1.0, 3.2, cd );
        #endif` : ''}
      `);
    if (flatNormals) {
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>',
        'float faceDirection = gl_FrontFacing ? 1.0 : -1.0;\nvec3 normal = normalize( vNormal );\nvec3 nonPerturbedNormal = normal;');
    }
  };
  return mat;
}
