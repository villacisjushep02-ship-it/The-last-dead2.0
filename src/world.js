import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry, pine, rock, deadTree, fallenLog, grassTuft, addSway, birch, maple, bush, fern } from './geo.js';

export const HOUSE = { x: 0, z: -9, hw: 3.4, hd: 2.8 };
const CELL = 40, GCHUNK = 12;

export function groundH(x, z) {
  const d = Math.hypot(x - HOUSE.x, z - 2);
  const k = THREE.MathUtils.smoothstep(d, 12, 30);
  return k * (Math.sin(x * 0.07 + 1.3) * Math.cos(z * 0.06) * 0.6 + Math.sin(x * 0.13 + z * 0.11) * 0.22 + Math.sin(z * 0.21 - x * 0.05) * 0.1);
}

const C = (h) => new THREE.Color(h);
// [atardecer dorado, noche]
const PAL = {
  sun: [C(0xffb067), C(0x7f93d6)],
  hemiS: [C(0x7d98a6), C(0x24344f)],
  hemiG: [C(0x2c2a1c), C(0x0e0b09)],
  horizon: [C(0xd2a67a), C(0x0d1621)],
  zenith: [C(0x56768f), C(0x04080f)]
};

const SKY_VS = `varying vec3 vDir;
void main(){ vDir = position; gl_Position = (projectionMatrix * modelViewMatrix * vec4(position,1.0)).xyww; }`;
const SKY_FS = `uniform vec3 uHorizon; uniform vec3 uZenith; uniform vec3 uSun; uniform vec3 uSunCol; uniform float uNight; uniform float uT;
varying vec3 vDir;
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x), mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x), f.y); }
float hash(vec3 p){ p = fract(p*0.3183099+0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
void main(){
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHorizon, uZenith, pow(clamp(h,0.0,1.0),0.5));
  float s = max(dot(d, normalize(uSun)),0.0);
  col += uSunCol * (pow(s,6.0)*0.35 + pow(s,48.0)*0.9 + pow(s,600.0)*3.0);
  vec2 cuv = d.xz / (h + 0.18) * 1.1 + vec2(uT * 0.004, 0.0);
  float cl = vn(cuv * 1.6) * 0.55 + vn(cuv * 3.4) * 0.3 + vn(cuv * 7.0) * 0.15;
  cl = smoothstep(0.48, 0.82, cl) * smoothstep(0.02, 0.3, h);
  vec3 ccol = mix(uHorizon, uZenith, 0.4) * 0.95 + uSunCol * (0.35 * pow(s, 3.0));
  col = mix(col, ccol, cl * 0.55);
  float st = step(0.9987, hash(floor(d*400.0))) * smoothstep(0.1,0.5,h) * uNight;
  col += vec3(st);
  if (h < 0.0) col = mix(col, uHorizon*0.9, clamp(-h*8.0,0.0,1.0));
  gl_FragColor = vec4(col,1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export async function createWorld({ scene, renderer, camera, A, tier, shot = false }) {
  const rnd = mulberry(1234);
  const colliders = [];
  const timeU = { value: 0 };
  const texLoader = new THREE.TextureLoader();
  const aniso = Math.min(tier.aniso, renderer.capabilities.getMaxAnisotropy());
  const tex = (path, rep, srgb = true) => {
    const t = texLoader.load(A(path));
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = aniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const cfg = { ...tier };

  // ---------------- Cielo y luces ----------------
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false,
    uniforms: {
      uHorizon: { value: new THREE.Color() }, uZenith: { value: new THREE.Color() },
      uSun: { value: new THREE.Vector3(0.6, 0.3, -0.7) }, uSunCol: { value: new THREE.Color() }, uNight: { value: 0 }, uT: { value: 0 }
    }
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(100, 20, 10), skyMat);
  sky.frustumCulled = false; sky.renderOrder = -1;
  scene.add(sky);

  scene.fog = new THREE.FogExp2(0x000000, 0.02);
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1);
  scene.add(hemi);
  const muzzle = new THREE.PointLight(0xffb060, 0, 9, 1.8);
  scene.add(muzzle);
  const flash = new THREE.SpotLight(0xffefd2, 70, 34, 0.42, 0.75, 1.6);
  scene.add(flash, flash.target);

  const sunDir = new THREE.Vector3();
  let phase = 0;
  const tmpC = new THREE.Color();
  const lerpC = (arr, p, out) => out.copy(arr[0]).lerp(arr[1], p);
  function setPhase(p) {
    phase = THREE.MathUtils.clamp(p, 0, 1);
    const u = skyMat.uniforms;
    lerpC(PAL.horizon, phase, u.uHorizon.value);
    lerpC(PAL.zenith, phase, u.uZenith.value);
    lerpC(PAL.sun, phase, u.uSunCol.value).multiplyScalar(0.9);
    u.uNight.value = THREE.MathUtils.smoothstep(phase, 0.55, 1);
    const el = THREE.MathUtils.lerp(0.2, 0.75, phase), az = 2.4;
    sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    u.uSun.value.copy(sunDir);
    sun.color.copy(PAL.sun[0]).lerp(PAL.sun[1], phase);
    sun.intensity = THREE.MathUtils.lerp(3.4, 1.1, phase);
    hemi.color.copy(PAL.hemiS[0]).lerp(PAL.hemiS[1], phase);
    hemi.groundColor.copy(PAL.hemiG[0]).lerp(PAL.hemiG[1], phase);
    hemi.intensity = THREE.MathUtils.lerp(0.9, 0.5, phase);
    scene.fog.color.copy(u.uHorizon.value).multiplyScalar(0.88);
    scene.fog.density = THREE.MathUtils.lerp(0.021, 0.034, phase);
    renderer.setClearColor(scene.fog.color);
    renderer.toneMappingExposure = THREE.MathUtils.lerp(0.95, 1.3, phase);
  }
  setPhase(shot ? 0.25 : 0);

  // Entorno PBR (solo para el personaje): se genera una sola vez desde el cielo
  {
    const pm = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 16, 8), skyMat));
    scene.environment = pm.fromScene(envScene, 0, 0.1, 200).texture;
    scene.environmentIntensity = 0.55;
    pm.dispose();
  }

  // ---------------- Terreno ----------------
  {
    const SEG = 100, SZ = 300;
    const g = new THREE.PlaneGeometry(SZ, SZ, SEG, SEG);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, groundH(x, z));
      const n = 0.5 + 0.5 * Math.sin(x * 0.045 + Math.cos(z * 0.05) * 2) * Math.cos(z * 0.04 + x * 0.02);
      col[i * 3] = 0.66 + 0.2 * (1 - n); col[i * 3 + 1] = 0.72 + 0.2 * n; col[i * 3 + 2] = 0.58 + 0.08 * n;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = new THREE.MeshLambertMaterial({ map: tex('textures/ground/diff.jpg', 75), normalMap: tex('textures/ground/nor.jpg', 75, false), vertexColors: true });
    const ground = new THREE.Mesh(g, m);
    ground.receiveShadow = true; ground.matrixAutoUpdate = false;
    scene.add(ground);
  }

  // ---------------- Bosque por celdas con LOD (4 especies en parches) ----------------
  const foliageMat = addSway(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), timeU, 0.0032);
  const SPECIES = [
    { name: 'pine', g0: pine(0, 5), g1: pine(1, 5), r: 0.34, h: 9, s0: 0.8, s1: 1.7 },
    { name: 'spruce', g0: pine(0, 8, { H: 9.2, tiers0: 12, N0: 10, r0: 1.35, taper: 1.15, tierH: 1.35, tint: [0.15, 0.25, 0.2] }), g1: pine(1, 8, { H: 9.2, tiers1: 7, N1: 7, r0: 1.35, taper: 1.15, tierH: 1.35, tint: [0.15, 0.25, 0.2] }), r: 0.3, h: 10, s0: 0.75, s1: 1.45 },
    { name: 'birch', g0: birch(0, 3), g1: birch(1, 3), r: 0.2, h: 8, s0: 0.85, s1: 1.45 },
    { name: 'maple', g0: maple(0, 4), g1: maple(1, 4), r: 0.38, h: 7, s0: 0.85, s1: 1.4 }
  ];
  const cells = new Map();
  const patch = (x, z) => Math.sin(x * 0.045 + 1.7) * Math.cos(z * 0.05 - 0.6) + 0.5 * Math.sin((x + z) * 0.11);
  {
    const NT = Math.round(360 * cfg.trees), trees = [];
    const clear = (x, z) => Math.abs(x - HOUSE.x) < 11 && z > -18 && z < 17;
    for (let tries = 0; trees.length < NT && tries < 6000; tries++) {
      const a = rnd() * 6.283, r = 7 + Math.sqrt(rnd()) * 94;
      const x = Math.cos(a) * r, z = Math.sin(a) * r - 3;
      if (clear(x, z)) continue;
      let ok = true;
      for (const t of trees) if ((t.x - x) ** 2 + (t.z - z) ** 2 < 3.4) { ok = false; break; }
      if (!ok) continue;
      const n = patch(x, z), u = rnd();
      // parches: abedules/arces en zonas claras, abetos en zonas altas, pinos de fondo
      const w = [1.2, 0.3 + Math.max(0, n) * 1.4, 0.15 + Math.max(0, -n) * 1.5, 0.1 + Math.max(0, Math.sin(x * 0.06 - z * 0.07)) * 1.0];
      const tot = w[0] + w[1] + w[2] + w[3]; let acc = 0, sp = 0;
      for (; sp < 3; sp++) { acc += w[sp] / tot; if (u < acc) break; }
      const S = SPECIES[sp];
      trees.push({ x, z, sp, s: S.s0 + rnd() * (S.s1 - S.s0), rot: rnd() * 6.28, k: 0.8 + rnd() * 0.4 });
    }
    for (const t of trees) {
      const key = `${Math.floor(t.x / CELL)},${Math.floor(t.z / CELL)}`;
      if (!cells.has(key)) cells.set(key, { cx: (Math.floor(t.x / CELL) + 0.5) * CELL, cz: (Math.floor(t.z / CELL) + 0.5) * CELL, lists: [[], [], [], []], parts: [] });
      cells.get(key).lists[t.sp].push(t);
      colliders.push({ x: t.x, z: t.z, r: SPECIES[t.sp].r * t.s, h: SPECIES[t.sp].h * t.s });
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color();
    for (const c of cells.values()) {
      c.lists.forEach((list, si) => {
        if (!list.length) return;
        const n = list.length, S = SPECIES[si];
        const l0 = new THREE.InstancedMesh(S.g0, foliageMat, n), l1 = new THREE.InstancedMesh(S.g1, foliageMat, n);
        list.forEach((t, i) => {
          p.set(t.x, groundH(t.x, t.z) - 0.1, t.z); s.set(t.s, t.s * (0.9 + t.k * 0.2), t.s);
          q.setFromEuler(e.set((t.k - 1) * 0.1, t.rot, (t.k - 1) * 0.08));
          m.compose(p, q, s);
          l0.setMatrixAt(i, m); l1.setMatrixAt(i, m);
          col.setRGB(t.k, 0.9 + (t.k - 0.8) * 0.3, t.k * 0.9);
          l0.setColorAt(i, col); l1.setColorAt(i, col);
        });
        for (const l of [l0, l1]) { l.computeBoundingSphere(); l.visible = false; scene.add(l); }
        l0.castShadow = true; l0.receiveShadow = true;
        c.parts.push([l0, l1]);
      });
    }
  }

  // ---------------- Rocas, árboles secos, troncos ----------------
  const rockMat = new THREE.MeshLambertMaterial({ map: tex('textures/rock/diff.jpg', 1), vertexColors: true, color: 0xcfc8c0, emissive: 0x1d1a17 });
  const barkTex = tex('textures/bark/diff.jpg', 1);
  const barkMat = new THREE.MeshLambertMaterial({ map: barkTex, vertexColors: true, emissive: 0x15110d });
  function scatter(geo, mat, n, rMin, rMax, sMin, sMax, colR, opts = {}) {
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    let i = 0;
    for (let tries = 0; i < n && tries < 400; tries++) {
      const a = rnd() * 6.283, r = rMin + rnd() * (rMax - rMin), x = Math.cos(a) * r, z = Math.sin(a) * r - 3;
      if (Math.abs(x - HOUSE.x) < HOUSE.hw + 2.5 && Math.abs(z - HOUSE.z) < HOUSE.hd + 2.5) continue;
      const k = sMin + rnd() * (sMax - sMin);
      p.set(x, groundH(x, z) + (opts.y || 0), z);
      s.set(k * (opts.squash ? 1 + rnd() * 0.5 : 1), k, k * (opts.squash ? 1 + rnd() * 0.4 : 1));
      q.setFromEuler(e.set(0, rnd() * 6.28, 0));
      m.compose(p, q, s); mesh.setMatrixAt(i++, m);
      if (colR) colliders.push({ x, z, r: colR * k, h: (opts.h || 1.4) * k });
    }
    mesh.count = i; mesh.computeBoundingSphere();
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
  scatter(rock(3), rockMat, 30, 6, 80, 0.9, 2.4, 0.85, { squash: true });
  scatter(deadTree(2), barkMat, 16, 9, 70, 0.9, 1.5, 0.3, { h: 5 });
  scatter(fallenLog(4), barkMat, 10, 6, 50, 0.9, 1.3, 0);

  // Barriles: geometría de Poly Haven (2.7k tris) instanciada, con textura reducida
  try {
    const gl = new GLTFLoader();
    const g = await new Promise((res, rej) => gl.load(A('models/barrel/Barrel_01.gltf'), res, undefined, rej));
    let mesh0 = null; g.scene.traverse((o) => { if (o.isMesh && !mesh0) mesh0 = o; });
    const geo = mesh0.geometry.clone(); geo.computeBoundingBox();
    const hgt = geo.boundingBox.max.y - geo.boundingBox.min.y, k = 0.95 / hgt;
    geo.translate(0, -geo.boundingBox.min.y, 0); geo.scale(k, k, k);
    const mat = new THREE.MeshLambertMaterial({ map: mesh0.material.map, color: 0xb8aea0 });
    const spots = [[3.8, -4.6], [4.7, -4.2], [-4.4, -5.0], [-5.6, -3.2], [5.9, -8.4], [-6.4, -9.5], [7.2, -2.6], [-3.0, -1.6]];
    const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
    const m = new THREE.Matrix4();
    spots.forEach(([x, z], i) => { m.makeRotationY(rnd() * 6.28).setPosition(x, groundH(x, z), z); mesh.setMatrixAt(i, m); colliders.push({ x, z, r: 0.45, h: 0.95 }); });
    mesh.castShadow = mesh.receiveShadow = true; mesh.computeBoundingSphere(); scene.add(mesh);
  } catch (e) { console.warn('barriles no cargaron', e); }

  // ---------------- Pasto ----------------
  const grass = [];
  if (cfg.grass > 0) {
    const gmat = addSway(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), timeU, 0.35, true, true);
    const tuft = grassTuft(9), HALF = 66, n = Math.round(HALF * 2 / GCHUNK);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color();
    for (let ix = 0; ix < n; ix++) for (let iz = 0; iz < n; iz++) {
      const x0 = -HALF + ix * GCHUNK, z0 = -HALF + iz * GCHUNK, N = 170;
      const mesh = new THREE.InstancedMesh(tuft, gmat, N);
      let k = 0;
      for (let i = 0; i < N; i++) {
        const x = x0 + rnd() * GCHUNK, z = z0 + rnd() * GCHUNK;
        if (Math.abs(x - HOUSE.x) < HOUSE.hw + 0.8 && Math.abs(z - HOUSE.z) < HOUSE.hd + 0.8) continue;
        const sc = 0.6 + rnd() * 0.6;
        p.set(x, groundH(x, z), z); s.set(sc, sc * (0.8 + rnd() * 0.7), sc);
        q.setFromEuler(e.set(0, rnd() * 6.28, 0)); m.compose(p, q, s);
        mesh.setMatrixAt(k, m);
        const v = 0.7 + rnd() * 0.5, dry = rnd() < 0.28; if (dry) col.setRGB(v * 1.35, v * 1.05, v * 0.55); else col.setRGB(v * 0.95, v, v * 0.85); mesh.setColorAt(k, col);
        k++;
      }
      mesh.count = k; mesh.computeBoundingSphere(); mesh.receiveShadow = true; mesh.visible = false;
      mesh.userData.c = [x0 + GCHUNK / 2, z0 + GCHUNK / 2];
      scene.add(mesh); grass.push(mesh);
    }
  }
  let grassOn = true;

  // ---------------- Sotobosque: helechos y arbustos ----------------
  const under = [];
  {
    const fmat = addSway(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), timeU, 0.22, true, false);
    const fern0 = fern(2), bush0 = bush(6), CH = 16, HALF = 80, n = Math.round(HALF * 2 / CH);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color();
    for (let ix = 0; ix < n; ix++) for (let iz = 0; iz < n; iz++) {
      const x0 = -HALF + ix * CH, z0 = -HALF + iz * CH;
      if (Math.hypot(x0 + CH / 2, z0 + CH / 2) > 90) continue;
      for (const [geo, mat, N, sMin, sMax, tag] of [[fern0, fmat, 16, 0.7, 1.3, 'f'], [bush0, foliageMat, 3, 0.8, 1.5, 'b']]) {
        const mesh = new THREE.InstancedMesh(geo, mat, N); let k = 0;
        for (let i = 0; i < N; i++) {
          const x = x0 + rnd() * CH, z = z0 + rnd() * CH;
          if (Math.abs(x - HOUSE.x) < HOUSE.hw + 1.2 && Math.abs(z - HOUSE.z) < HOUSE.hd + 1.2) continue;
          if (Math.abs(x - HOUSE.x) < 6 && z > -6 && z < 14) continue;
          const sc = sMin + rnd() * (sMax - sMin);
          p.set(x, groundH(x, z) - 0.02, z); s.set(sc, sc * (0.85 + rnd() * 0.3), sc);
          q.setFromEuler(e.set(0, rnd() * 6.28, 0)); m.compose(p, q, s); mesh.setMatrixAt(k, m);
          const v = 0.75 + rnd() * 0.45; if (tag === 'b') col.setRGB(v * 0.5, v * 0.62, v * 0.42); else col.setRGB(v, v * (0.95 + rnd() * 0.1), v * 0.85); mesh.setColorAt(k, col);
          k++;
        }
        mesh.count = k; mesh.computeBoundingSphere(); mesh.visible = false; mesh.receiveShadow = true;
        mesh.userData.c = [x0 + CH / 2, z0 + CH / 2]; mesh.userData.far = tag === 'f' ? 1 : 1.6;
        scene.add(mesh); under.push(mesh);
      }
    }
  }

  // ---------------- Casa abandonada ----------------
  const glowTex = glowTexture();
  const glows = [];
  {
    const ni = (g) => (g.index ? g.toNonIndexed() : g);
    const wood = [], dark = [], glow = [];
    const box = (w, h, d, x, y, z, list) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); list.push(ni(g)); };
    const { hw, hd } = HOUSE;
    box(hw * 2, 3.2, hd * 2, 0, 1.6, 0, wood);
    box(3.6, 0.25, 1.7, 0, 0.12, hd + 0.85, wood);
    for (const sx of [-1.7, 1.7]) box(0.18, 2.6, 0.18, sx, 1.5, hd + 1.6, wood);
    box(4.0, 0.14, 2.0, 0, 2.85, hd + 0.95, dark);
    const w = hd + 0.7, shape = new THREE.Shape();
    shape.moveTo(-w, 0); shape.lineTo(w, 0); shape.lineTo(0, 2.1); shape.closePath();
    const roof = new THREE.ExtrudeGeometry(shape, { depth: hw * 2 + 1.0, bevelEnabled: false });
    roof.translate(0, 0, -(hw * 2 + 1) / 2); roof.rotateY(Math.PI / 2); roof.translate(0, 3.2, 0);
    dark.push(roof);
    box(0.7, 2.4, 0.7, 2.2, 4.5, -1.0, dark);
    box(1.1, 2.1, 0.12, 0, 1.05, hd + 0.04, dark);
    for (const sx of [-2, 2]) {
      box(1.15, 1.15, 0.1, sx, 1.9, hd + 0.02, dark); box(0.82, 0.82, 0.12, sx, 1.9, hd + 0.06, glow);
      box(0.06, 0.86, 0.15, sx, 1.9, hd + 0.1, dark); box(0.86, 0.06, 0.15, sx, 1.9, hd + 0.1, dark);
      box(1.35, 0.1, 0.25, sx, 1.28, hd + 0.1, dark);
    }
    for (const sx of [-1.7, -0.85, 0, 0.85, 1.7]) box(0.07, 0.8, 0.07, sx, 0.65, hd + 1.65, dark);
    box(3.5, 0.08, 0.1, 0, 1.05, hd + 1.65, dark);
    box(1.3, 0.2, 0.7, 0, 0.1, hd + 1.9, wood);
    box(0.1, 1.15, 1.15, hw + 0.02, 1.9, 0, dark); box(0.12, 0.82, 0.82, hw + 0.06, 1.9, 0, glow);
    const dirt = (g) => {
      const p = g.attributes.position, c = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) { const k = 0.5 + 0.5 * Math.min(1, Math.max(0, p.getY(i) / 3.2)); c[i * 3] = k; c[i * 3 + 1] = k; c[i * 3 + 2] = k; }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    };
    wood.forEach(dirt); dark.forEach(dirt);
    const mk = (list, mat) => {
      const mesh = new THREE.Mesh(mergeGeometries(list), mat);
      mesh.castShadow = mesh.receiveShadow = true; mesh.position.set(HOUSE.x, 0, HOUSE.z); scene.add(mesh); return mesh;
    };
    mk(wood, new THREE.MeshLambertMaterial({ map: tex('textures/wood/diff.jpg', 1), color: 0x8f867d, vertexColors: true }));
    mk(dark, new THREE.MeshLambertMaterial({ color: 0x2c231b, vertexColors: true }));
    const gm = mk(glow, new THREE.MeshBasicMaterial({ color: 0xe8934a })); gm.castShadow = false;
    for (const [x, y, z] of [[-2, 1.9, hd + 0.7], [2, 1.9, hd + 0.7], [hw + 0.7, 1.9, 0]]) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff9a3c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 }));
      s.scale.set(4.2, 4.2, 1); s.position.set(HOUSE.x + x, y, HOUSE.z + z); scene.add(s); glows.push(s);
    }
    colliders.push({ x: HOUSE.x + 1.7, z: HOUSE.z + hd + 1.6, r: 0.25, h: 2.6 }, { x: HOUSE.x - 1.7, z: HOUSE.z + hd + 1.6, r: 0.25, h: 2.6 });
  }

  // ---------------- Props: coches abandonados, fogata, tienda, cerca, cajas, troncos ----------------
  const fire = { sprites: [], light: null, x: -3.6, z: 3.2 };
  {
    const parts = [];
    const place = (g, col, T, lx, ly, lz, ry = 0) => {
      if (g.index) g = g.toNonIndexed();
      g.rotateY(ry); g.translate(lx, ly, lz); g.rotateY(T.rot); g.translate(T.x, T.y, T.z);
      const n = g.attributes.position.count, c = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const k = 0.9 + 0.2 * rnd(); c[i * 3] = col[0] * k; c[i * 3 + 1] = col[1] * k; c[i * 3 + 2] = col[2] * k; }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); parts.push(g);
    };
    const bx = (T, w, h, d, x, y, z, col, ry = 0, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (rz) g.rotateZ(rz); place(g, col, T, x, y, z, ry); };
    const cy = (T, r, h, x, y, z, col, axis = 'y', seg = 10) => { const g = new THREE.CylinderGeometry(r, r, h, seg); if (axis === 'x') g.rotateZ(Math.PI / 2); else if (axis === 'z') g.rotateX(Math.PI / 2); place(g, col, T, x, y, z); };
    const TT = (x, z, rot) => ({ x, z, rot, y: groundH(x, z) });

    // Coche abandonado (X = largo)
    const car = (x, z, rot, body, tilt = 0) => {
      const T = TT(x, z, rot), glass = [0.03, 0.04, 0.05], rust = [0.2, 0.09, 0.05], tire = [0.03, 0.03, 0.03];
      bx(T, 4.3, 0.62, 1.8, 0, 0.62, 0, body); bx(T, 1.1, 0.12, 1.7, 1.45, 0.96, 0, body, 0, -0.08); bx(T, 1.0, 0.1, 1.7, -1.6, 0.97, 0, body);
      bx(T, 2.1, 0.6, 1.6, -0.15, 1.2, 0, body); bx(T, 1.9, 0.06, 1.55, -0.15, 1.52, 0, body);
      bx(T, 1.98, 0.42, 1.64, -0.15, 1.22, 0, glass); bx(T, 0.06, 0.4, 1.5, 0.82, 1.2, 0, glass, 0, 0.5); bx(T, 0.06, 0.4, 1.5, -1.12, 1.2, 0, glass, 0, -0.5);
      bx(T, 2.12, 0.1, 1.66, -0.15, 1.1, 0, body);
      bx(T, 0.5, 0.1, 0.6, 0.3, 0.96, 0.9, rust, 0.3); bx(T, 0.7, 0.05, 0.9, -1.5, 1.0, -0.3, rust); bx(T, 1.6, 0.12, 0.04, 0, 0.45, 0.91, rust);
      bx(T, 0.12, 0.2, 1.7, 2.18, 0.5, 0, [0.1, 0.1, 0.1]); bx(T, 0.12, 0.2, 1.7, -2.18, 0.5, 0, [0.1, 0.1, 0.1]);
      bx(T, 0.06, 0.12, 0.3, 2.16, 0.78, 0.6, [0.5, 0.5, 0.4]); bx(T, 0.06, 0.12, 0.3, 2.16, 0.78, -0.6, [0.5, 0.5, 0.4]);
      for (const [wx, wz] of [[1.4, 0.92], [1.4, -0.92], [-1.4, 0.92], [-1.4, -0.92]]) { cy(T, 0.36, 0.26, wx, 0.36 - (wx < 0 && wz > 0 ? 0.08 : 0), wz, tire, 'z', 12); cy(T, 0.18, 0.28, wx, 0.36 - (wx < 0 && wz > 0 ? 0.08 : 0), wz, [0.2, 0.2, 0.2], 'z', 8); }
      for (const o of [-1.2, 0, 1.2]) colliders.push({ x: x + Math.cos(-rot) * o, z: z + Math.sin(-rot) * o, r: 0.95, h: 1.6 });
    };
    car(-10.5, 6.5, 0.35, [0.1, 0.16, 0.2]);
    car(12, -13.5, -0.7, [0.18, 0.2, 0.1]);
    car(-17, -14, 1.9, [0.2, 0.07, 0.05]);

    // Tienda de campaña
    {
      const T = TT(-7.2, 1.2, 0); T.rot = 0.5;
      const sh = new THREE.Shape(); sh.moveTo(-1.1, 0); sh.lineTo(1.1, 0); sh.lineTo(0, 1.35); sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: 2.3, bevelEnabled: false }); g.translate(0, 0, -1.15); place(g, [0.2, 0.22, 0.11], T, 0, 0, 0);
      bx(T, 0.9, 0.9, 0.06, 0, 0.45, 1.16, [0.02, 0.02, 0.02], 0, 0); bx(T, 0.06, 0.06, 2.4, 0, 1.36, 0, [0.1, 0.1, 0.08]);
      colliders.push({ x: -7.2 + 0.5, z: 1.2 + 0.7, r: 0.9, h: 1.3 }, { x: -7.2 - 0.5, z: 1.2 - 0.7, r: 0.9, h: 1.3 });
    }
    // Fogata: piedras, troncos y cenizas
    {
      const T = TT(fire.x, fire.z, 0);
      for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283; bx(T, 0.24, 0.17, 0.2, Math.cos(a) * 0.55, 0.08, Math.sin(a) * 0.55, [0.2, 0.19, 0.18], a); }
      cy(T, 0.5, 0.03, 0, 0.02, 0, [0.02, 0.02, 0.02], 'y', 12);
      for (let i = 0; i < 4; i++) { const a = i * 0.8 + 0.3; const g = new THREE.CylinderGeometry(0.07, 0.08, 0.8, 7); g.rotateZ(1.2); place(g, [0.16, 0.09, 0.05], T, 0, 0.18, 0, a); }
      colliders.push({ x: fire.x, z: fire.z, r: 0.75, h: 0.5 });
      // troncos para sentarse
      for (const [dx, dz, a] of [[1.5, 0.5, 0.4], [-0.9, 1.4, 1.2], [0.2, -1.6, 2.6]]) { const g = new THREE.CylinderGeometry(0.2, 0.2, 1.1, 9); g.rotateZ(Math.PI / 2); place(g, [0.22, 0.14, 0.08], T, dx, 0.2, dz, a); colliders.push({ x: fire.x + dx, z: fire.z + dz, r: 0.5, h: 0.4 }); }
    }
    // Cerca de madera rota
    for (let i = 0; i < 9; i++) {
      const x = -15.5, z = -2 - i * 1.8, T = TT(x, z, 0), br = i === 3 || i === 6, tilt = br ? 0.5 : 0.04 * (rnd() - 0.5);
      const g = new THREE.BoxGeometry(0.14, 1.35, 0.14); g.rotateZ(tilt); place(g, [0.26, 0.2, 0.15], T, 0, 0.65, 0);
      if (i < 8 && !br && i !== 2 && i !== 5) { bx(T, 0.06, 0.12, 1.85, 0, 1.05, -0.9, [0.28, 0.22, 0.15], 0, 0.02); bx(T, 0.06, 0.12, 1.85, 0, 0.6, -0.9, [0.28, 0.22, 0.15]); }
      colliders.push({ x, z, r: 0.16, h: 1.3 });
    }
    // Cajas, palé y tarp junto a la casa
    {
      const T = TT(5.6, -4.6, 0.3);
      bx(T, 0.9, 0.9, 0.9, 0, 0.45, 0, [0.34, 0.24, 0.13]); bx(T, 0.9, 0.9, 0.9, 1.0, 0.45, 0.1, [0.3, 0.21, 0.11], 0.2); bx(T, 0.8, 0.8, 0.8, 0.4, 1.3, 0.05, [0.32, 0.22, 0.12], 0.5);
      for (const [x, y] of [[0, 0.45], [1.0, 0.45]]) bx(T, 0.92, 0.07, 0.92, x, y, x * 0.1, [0.18, 0.12, 0.07]);
      bx(T, 1.6, 0.05, 1.2, -1.4, 0.03, 0.6, [0.12, 0.2, 0.3], 0.3); // lona azul
      colliders.push({ x: 5.6, z: -4.6, r: 0.75, h: 1.7 }, { x: 6.5, z: -4.6, r: 0.7, h: 0.9 });
    }
    // Pila de leña pegada a la casa
    {
      const T = TT(-4.2, -6.4, Math.PI / 2);
      for (let r = 0; r < 3; r++) for (let i = 0; i < 5 - r; i++) { const g = new THREE.CylinderGeometry(0.11, 0.11, 1.2, 7); g.rotateX(Math.PI / 2); place(g, [0.28, 0.18, 0.09], T, (i - (4 - r) / 2) * 0.23, 0.12 + r * 0.2, 0); }
      bx(T, 1.3, 0.04, 0.05, 0, 0.6, 0.3, [0.2, 0.13, 0.07]);
      colliders.push({ x: -4.4, z: -6.4, r: 0.8, h: 0.7 });
    }
    // Llantas, conos, señal de tráfico y bidón
    {
      const T0 = TT(-9.2, 8.8, 0);
      for (let i = 0; i < 3; i++) cy(T0, 0.34, 0.2, 0.02 * i, 0.1 + i * 0.2, 0.03 * i, [0.03, 0.03, 0.03], 'y', 12);
      colliders.push({ x: -9.2, z: 8.8, r: 0.4, h: 0.7 });
      for (const [x, z] of [[-6.5, 8.2], [-7.4, 9.6], [-5.5, 10.4]]) { const T = TT(x, z, 0); const g = new THREE.ConeGeometry(0.15, 0.55, 8); place(g, [0.5, 0.12, 0.04], T, 0, 0.28, 0); bx(T, 0.34, 0.04, 0.34, 0, 0.02, 0, [0.05, 0.05, 0.05]); }
      const S = TT(8.5, 4.5, -0.4); cy(S, 0.035, 2.4, 0, 1.2, 0, [0.15, 0.15, 0.15], 'y', 6); bx(S, 0.05, 0.6, 0.6, 0, 2.2, 0, [0.4, 0.07, 0.05], 0, 0); bx(S, 0.06, 0.3, 0.3, 0.01, 2.2, 0, [0.55, 0.52, 0.48]);
      colliders.push({ x: 8.5, z: 4.5, r: 0.12, h: 2.5 });
      const B = TT(7.4, 5.6, 0); cy(B, 0.2, 0.55, 0, 0.28, 0, [0.5, 0.08, 0.05], 'y', 9);
      colliders.push({ x: 7.4, z: 5.6, r: 0.25, h: 0.55 });
    }
    // Porche: mesa, silla, linterna
    {
      const T = TT(HOUSE.x, HOUSE.z + HOUSE.hd + 1.2, 0), y0 = 0.25;
      bx(T, 0.8, 0.05, 0.55, -1.1, y0 + 0.7, 0, [0.28, 0.2, 0.12]); for (const [x, z] of [[-1.4, -0.2], [-0.8, -0.2], [-1.4, 0.2], [-0.8, 0.2]]) bx(T, 0.05, 0.7, 0.05, x, y0 + 0.35, z, [0.22, 0.15, 0.09]);
      bx(T, 0.45, 0.05, 0.45, 0.4, y0 + 0.45, 0.2, [0.25, 0.18, 0.1], 0.4); bx(T, 0.45, 0.5, 0.05, 0.4, y0 + 0.7, 0.42, [0.25, 0.18, 0.1], 0.4);
      for (const [x, z] of [[0.2, 0.0], [0.6, 0.0], [0.2, 0.4], [0.6, 0.4]]) bx(T, 0.04, 0.45, 0.04, x, y0 + 0.22, z, [0.2, 0.14, 0.08]);
      bx(T, 0.18, 0.24, 0.18, -1.1, y0 + 0.85, 0, [0.12, 0.1, 0.08]);
    }
    const mesh = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x100c08 }));
    mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh);

    // Llamas y luz de la fogata
    const fl = document.createElement('canvas'); fl.width = 64; fl.height = 128;
    { const x = fl.getContext('2d'), g = x.createRadialGradient(32, 90, 2, 32, 80, 52); g.addColorStop(0, 'rgba(255,250,200,1)'); g.addColorStop(0.3, 'rgba(255,170,60,.85)'); g.addColorStop(0.7, 'rgba(220,70,10,.3)'); g.addColorStop(1, 'rgba(120,20,0,0)');
      x.fillStyle = g; x.beginPath(); x.moveTo(32, 2); x.bezierCurveTo(60, 50, 62, 90, 32, 126); x.bezierCurveTo(2, 90, 4, 50, 32, 2); x.fill(); }
    const flameTex = new THREE.CanvasTexture(fl); flameTex.colorSpace = THREE.SRGBColorSpace;
    const gy = groundH(fire.x, fire.z);
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9 }));
      sp.position.set(fire.x + (i - 1.5) * 0.12, gy + 0.45, fire.z + (i % 2 ? 0.08 : -0.08)); sp.userData.k = i; scene.add(sp); fire.sprites.push(sp);
    }
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff7a2a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 }));
    halo.scale.set(5.5, 5.5, 1); halo.position.set(fire.x, gy + 0.7, fire.z); scene.add(halo); fire.halo = halo;
    fire.light = new THREE.PointLight(0xff8a3a, 20, 16, 1.7); fire.light.position.set(fire.x, gy + 0.9, fire.z); scene.add(fire.light);
    // farol del porche
    for (const [x, y, z] of [[HOUSE.x - 1.1, 1.5, HOUSE.z + HOUSE.hd + 1.2]]) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffb060, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.7 }));
      s.scale.set(1.6, 1.6, 1); s.position.set(x, y, z); scene.add(s); glows.push(s);
    }
  }

  // ---------------- Esporas flotantes ----------------
  const SP = cfg.spores, spores = new Float32Array(SP * 3);
  for (let i = 0; i < SP; i++) { spores[i * 3] = (rnd() - 0.5) * 24; spores[i * 3 + 1] = 0.3 + rnd() * 5; spores[i * 3 + 2] = (rnd() - 0.5) * 24; }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(spores, 3));
  const points = new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.07, map: glowTex, color: 0xffe0b0, transparent: true, opacity: 0.55, depthWrite: false, sizeAttenuation: true }));
  points.frustumCulled = false; scene.add(points);

  // ---------------- Configuración de calidad ----------------
  function configure(t, level = 0) {
    Object.assign(cfg, t);
    sun.castShadow = level < 2;
    sun.shadow.mapSize.set(cfg.shadow, cfg.shadow);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    const r = cfg.shadowRange;
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 120 });
    sun.shadow.camera.updateProjectionMatrix();
    grassOn = level < 1;
  }
  configure(cfg, 0);

  // ---------------- Actualización por frame ----------------
  const right = new THREE.Vector3(), up = new THREE.Vector3(), tgt = new THREE.Vector3();
  let frame = 5; // la primera llamada ya actualiza visibilidad de celdas
  function update(dt, t, player, flashOn, flashDir) {
    timeU.value = t; skyMat.uniforms.uT.value = t; frame++;
    sky.position.copy(camera.position);

    // sombras estables: el centro de la cámara de luz salta de texel en texel
    const texel = (cfg.shadowRange * 2) / cfg.shadow;
    right.crossVectors(sunDir, THREE.Object3D.DEFAULT_UP).normalize(); up.crossVectors(right, sunDir).normalize();
    const pr = Math.round(player.dot(right) / texel) * texel, pu = Math.round(player.dot(up) / texel) * texel;
    tgt.copy(right).multiplyScalar(pr).addScaledVector(up, pu).addScaledVector(sunDir, player.dot(sunDir));
    sun.target.position.copy(tgt);
    sun.position.copy(tgt).addScaledVector(sunDir, 60);

    if (frame % 6 === 0) {
      for (const c of cells.values()) {
        const dx = Math.max(Math.abs(player.x - c.cx) - CELL / 2, 0), dz = Math.max(Math.abs(player.z - c.cz) - CELL / 2, 0);
        const d = Math.hypot(dx, dz);
        const v0 = d < cfg.lod0, v1 = d >= cfg.lod0 && d < 104;
        for (const [l0, l1] of c.parts) { l0.visible = v0; l1.visible = v1; }
      }
      for (const g of under) {
        const d = Math.hypot(player.x - g.userData.c[0], player.z - g.userData.c[1]);
        g.visible = d < Math.max(cfg.grass, 14) * 1.8 * g.userData.far + 8;
      }
      for (const g of grass) {
        const d = Math.hypot(player.x - g.userData.c[0], player.z - g.userData.c[1]);
        g.visible = grassOn && d < cfg.grass;
      }
    }

    flash.visible = flashOn;
    flash.position.copy(player).setY(player.y + 1.55);
    flash.target.position.copy(flash.position).addScaledVector(flashDir, 12);

    // fogata: llamas ondulantes y luz parpadeante
    const ff = 0.8 + Math.sin(t * 13) * 0.1 + Math.sin(t * 29 + 1) * 0.07 + Math.sin(t * 7.3) * 0.08;
    fire.sprites.forEach((sp, i) => { const w = 0.5 + 0.2 * Math.sin(t * 9 + i * 2), h = 0.9 + 0.5 * Math.sin(t * 11 + i * 1.7) * 0.5 + i * 0.05; sp.scale.set(w, h, 1); sp.position.y = groundH(fire.x, fire.z) + 0.3 + h * 0.45; sp.material.opacity = 0.65 + 0.3 * Math.sin(t * 15 + i); });
    fire.light.intensity = 17 * ff * (0.8 + phase * 0.6); fire.halo.material.opacity = (0.3 + 0.25 * phase) * ff;
    const f = 0.85 + Math.sin(t * 8) * 0.08 + Math.sin(t * 21) * 0.05;
    glows.forEach((g, i) => { g.material.opacity = 0.75 * f * (1 - phase * 0.1) + Math.sin(t * 3 + i) * 0.03; });

    const p = sg.attributes.position.array;
    for (let i = 0; i < SP; i++) {
      const k = i * 3;
      p[k] += Math.sin(t * 0.4 + i) * 0.12 * dt; p[k + 1] += Math.sin(t * 0.6 + i * 1.7) * 0.08 * dt; p[k + 2] += Math.cos(t * 0.35 + i * 0.7) * 0.12 * dt;
      if (p[k] - player.x > 12) p[k] -= 24; else if (p[k] - player.x < -12) p[k] += 24;
      if (p[k + 2] - player.z > 12) p[k + 2] -= 24; else if (p[k + 2] - player.z < -12) p[k + 2] += 24;
    }
    sg.attributes.position.needsUpdate = true;
    points.material.opacity = 0.35 + phase * 0.35;
  }

  // Rayo analítico contra suelo, troncos/rocas (cilindros verticales) y la casa
  const _p = new THREE.Vector3();
  function rayHit(o, d, max) {
    let best = max, type = null, nx = 0, ny = 1, nz = 0;
    // suelo
    let prev = 0;
    for (let t = 0.6; t <= best; t += 0.6) {
      const y = o.y + d.y * t;
      if (y < groundH(o.x + d.x * t, o.z + d.z * t)) {
        let a = prev, b = t;
        for (let i = 0; i < 6; i++) { const m = (a + b) / 2; if (o.y + d.y * m < groundH(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; }
        best = b; type = 'ground'; ny = 1; nx = nz = 0; break;
      }
      prev = t;
    }
    // cilindros
    const a = d.x * d.x + d.z * d.z;
    if (a > 1e-6) for (const c of colliders) {
      if (!c.h) continue;
      const ox = o.x - c.x, oz = o.z - c.z, b = ox * d.x + oz * d.z, cc = ox * ox + oz * oz - c.r * c.r;
      const disc = b * b - a * cc; if (disc < 0) continue;
      const t = (-b - Math.sqrt(disc)) / a; if (t < 0 || t >= best) continue;
      const y = o.y + d.y * t, gy = groundH(c.x, c.z);
      if (y < gy - 0.2 || y > gy + c.h) continue;
      best = t; type = c.h > 3 ? 'tree' : 'rock';
      nx = ox + d.x * t; nz = oz + d.z * t; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; ny = 0;
    }
    // casa
    {
      const lo = [HOUSE.x - HOUSE.hw, 0, HOUSE.z - HOUSE.hd], hi = [HOUSE.x + HOUSE.hw, 3.2, HOUSE.z + HOUSE.hd];
      const oo = [o.x, o.y, o.z], dd = [d.x, d.y, d.z]; let t0 = 0, t1 = best, ax = -1, sg = 0, ok = true;
      for (let i = 0; i < 3; i++) {
        if (Math.abs(dd[i]) < 1e-6) { if (oo[i] < lo[i] || oo[i] > hi[i]) { ok = false; break; } continue; }
        let ta = (lo[i] - oo[i]) / dd[i], tb = (hi[i] - oo[i]) / dd[i], s2 = -1;
        if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; s2 = 1; }
        if (ta > t0) { t0 = ta; ax = i; sg = s2; }
        if (tb < t1) t1 = tb;
        if (t0 > t1) { ok = false; break; }
      }
      if (ok && ax >= 0 && t0 < best) { best = t0; type = 'house'; nx = ny = nz = 0; if (ax === 0) nx = sg; else if (ax === 1) ny = sg; else nz = sg; }
    }
    if (!type) return null;
    return { dist: best, type, point: _p.set(o.x + d.x * best, o.y + d.y * best, o.z + d.z * best).clone(), normal: new THREE.Vector3(nx, ny, nz) };
  }

  return { update, setPhase, rayHit, muzzle, glowTex, configure, colliders, getPhase: () => phase, flash };
}
