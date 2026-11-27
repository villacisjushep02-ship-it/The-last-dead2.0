import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';

const params = new URLSearchParams(location.search);
const SHOT = params.has('shot');
const A = (p) => `./assets/${p}`;

// ---------- Renderer ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: SHOT });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.getElementById('app').appendChild(renderer.domElement);
const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x06090d);
scene.fog = new THREE.FogExp2(0x0b121a, 0.028);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 250);

// ---------- Utilidades ----------
const gltf = new GLTFLoader();
const loadGLTF = (url) => new Promise((res, rej) => gltf.load(url, res, undefined, rej));
const texLoader = new THREE.TextureLoader();
function pbr(slot, repeat, extra = {}) {
  const t = (k, srgb) => {
    const x = texLoader.load(A(`textures/${slot}/${k}.jpg`));
    x.wrapS = x.wrapT = THREE.RepeatWrapping;
    x.repeat.set(repeat, repeat);
    x.anisotropy = maxAniso;
    if (srgb) x.colorSpace = THREE.SRGBColorSpace;
    return x;
  };
  return new THREE.MeshStandardMaterial({
    map: t('diff', true), normalMap: t('nor'), roughnessMap: t('rough'), roughness: 1, metalness: 0, ...extra
  });
}
let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const colliders = []; // círculos {x,z,r}
const HOUSE = { x: 0, z: -9, hw: 3.4, hd: 2.8 };

// ---------- Luces ----------
const moon = new THREE.DirectionalLight(0x9db6e8, 1.6);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
Object.assign(moon.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 90 });
moon.shadow.bias = -0.0005; moon.shadow.normalBias = 0.04;
scene.add(moon, moon.target);
scene.add(new THREE.HemisphereLight(0x2a3d55, 0x120e0a, 0.55));

const flash = new THREE.SpotLight(0xfff1d6, 90, 38, 0.42, 0.65, 1.5);
flash.castShadow = true;
flash.shadow.mapSize.set(1024, 1024);
flash.shadow.bias = -0.0004;
scene.add(flash, flash.target);

// ---------- Entorno (HDRI) ----------
new RGBELoader().load(A('hdri/night.hdr'), (hdr) => {
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = hdr;
  scene.environmentIntensity = 0.45;
  scene.background = hdr;
  scene.backgroundBlurriness = 0.25;
  scene.backgroundIntensity = 0.35;
});

// ---------- Suelo ----------
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), pbr('ground', 90, { color: 0xbfc7b8 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// ---------- Casa ----------
function buildHouse() {
  const g = new THREE.Group();
  const wallMat = pbr('wood', 3, { color: 0x9a8f86 });
  const walls = new THREE.Mesh(new THREE.BoxGeometry(HOUSE.hw * 2, 3.2, HOUSE.hd * 2), wallMat);
  walls.position.y = 1.6;
  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(5.6, 2.2, 4),
    new THREE.MeshStandardMaterial({ color: 0x1b1714, roughness: 0.95 })
  );
  roof.rotation.y = Math.PI / 4; roof.scale.set(1, 1, 0.82); roof.position.y = 4.3;
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.2, 0.12), new THREE.MeshStandardMaterial({ color: 0x2a1c12, roughness: 0.9 }));
  door.position.set(0, 1.1, HOUSE.hd + 0.05);
  const glass = new THREE.MeshStandardMaterial({ color: 0x1a1208, emissive: 0xff9a45, emissiveIntensity: 1.8 });
  for (const x of [-2, 2]) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.1), glass);
    w.position.set(x, 1.9, HOUSE.hd + 0.04); g.add(w);
  }
  g.add(walls, roof, door);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
  g.position.set(HOUSE.x, 0, HOUSE.z);
  scene.add(g);
  const wl = new THREE.PointLight(0xff9a45, 14, 14, 2); wl.position.set(0, 1.9, HOUSE.z + HOUSE.hd + 1.2);
  scene.add(wl);
  return wl;
}
const windowLight = buildHouse();

// ---------- Árboles (instanciados) ----------
function buildForest(n) {
  const trunkG = new THREE.CylinderGeometry(0.16, 0.3, 4.2, 8); trunkG.translate(0, 2.1, 0);
  const trunkM = new THREE.MeshStandardMaterial({ color: 0x2b2118, roughness: 1 });
  const cones = [[1.7, 2.6, 3.2], [1.35, 2.4, 4.7], [0.95, 2.2, 6.0]].map(([r, h, y]) => {
    const geo = new THREE.ConeGeometry(r, h, 9); geo.translate(0, y, 0); return geo;
  });
  const leafM = new THREE.MeshStandardMaterial({ color: 0x142318, roughness: 1, flatShading: true });
  const trunk = new THREE.InstancedMesh(trunkG, trunkM, n);
  const leaves = cones.map((c) => new THREE.InstancedMesh(c, leafM, n));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), e = new THREE.Euler();
  let i = 0;
  while (i < n) {
    const a = rnd() * Math.PI * 2, r = 9 + rnd() * 80;
    const x = Math.cos(a) * r, z = Math.sin(a) * r - 4;
    if (Math.abs(x - HOUSE.x) < HOUSE.hw + 4 && Math.abs(z - HOUSE.z) < HOUSE.hd + 4) continue;
    const k = 0.8 + rnd() * 1.1;
    p.set(x, 0, z); s.set(k, k * (0.9 + rnd() * 0.5), k);
    q.setFromEuler(e.set(0, rnd() * 6.28, (rnd() - 0.5) * 0.06));
    m.compose(p, q, s);
    trunk.setMatrixAt(i, m); leaves.forEach((l) => l.setMatrixAt(i, m));
    colliders.push({ x, z, r: 0.45 * k });
    i++;
  }
  [trunk, ...leaves].forEach((o) => { o.castShadow = o.receiveShadow = true; scene.add(o); });
}
buildForest(170);

// ---------- Modelos CC0 (rocas, barriles, troncos, lámpara) ----------
async function scatter(url, count, scaleRange, area, collideR) {
  try {
    const { scene: src } = await loadGLTF(url);
    for (let i = 0; i < count; i++) {
      const o = src.clone(true);
      const k = scaleRange[0] + rnd() * (scaleRange[1] - scaleRange[0]);
      const a = rnd() * Math.PI * 2, r = area[0] + rnd() * (area[1] - area[0]);
      const x = Math.cos(a) * r, z = Math.sin(a) * r - 4;
      if (Math.abs(x - HOUSE.x) < HOUSE.hw + 2 && Math.abs(z - HOUSE.z) < HOUSE.hd + 2) continue;
      o.scale.setScalar(k); o.position.set(x, 0, z); o.rotation.y = rnd() * 6.28;
      o.traverse((c) => { if (c.isMesh) { c.castShadow = c.receiveShadow = true; } });
      scene.add(o);
      if (collideR) colliders.push({ x, z, r: collideR * k });
    }
  } catch (e) { console.warn('modelo no cargó', url, e); }
}
let lantern = null;
async function props() {
  await Promise.all([
    scatter(A('models/rock/boulder_01.gltf'), 26, [1.4, 3.2], [7, 55], 1.0),
    scatter(A('models/barrel/Barrel_01.gltf'), 9, [1.4, 1.6], [5, 16], 0.45),
    scatter(A('models/deadtree/dead_quiver_trunk.gltf'), 14, [0.9, 1.6], [8, 50], 0.35)
  ]);
  try {
    const { scene: l } = await loadGLTF(A('models/lamp/Lantern_01.gltf'));
    l.scale.setScalar(1.5); l.position.set(1.6, 0, HOUSE.z + HOUSE.hd + 1.4);
    l.traverse((c) => { if (c.isMesh) c.castShadow = true; });
    scene.add(l);
    lantern = new THREE.PointLight(0xffb060, 10, 12, 2);
    lantern.position.set(1.6, 0.9, HOUSE.z + HOUSE.hd + 1.4);
    scene.add(lantern);
  } catch (e) { console.warn('lámpara no cargó', e); }
}

// ---------- Jugador ----------
const player = new THREE.Group();
player.position.set(0, 0, 8);
player.rotation.y = Math.PI;
scene.add(player);
let mixer = null, acts = {}, current = null;
async function loadPlayer() {
  const g = await loadGLTF(A('characters/Soldier.glb'));
  const model = g.scene;
  model.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false; } });
  player.add(model);
  mixer = new THREE.AnimationMixer(model);
  for (const c of g.animations) if (['Idle', 'Walk', 'Run'].includes(c.name)) acts[c.name] = mixer.clipAction(c);
  current = acts.Idle; current.play();
}
function play(name) {
  const next = acts[name];
  if (!next || next === current) return;
  next.reset().play();
  next.crossFadeFrom(current, 0.25, false);
  current = next;
}

// ---------- Controles táctiles ----------
const input = { jx: 0, jy: 0, key: { w: 0, a: 0, s: 0, d: 0 } };
let yaw = 0, pitch = 0.12, shoulder = 1, flashOn = true, runHold = false;
const joyBase = document.getElementById('joy'), joyKnob = document.getElementById('knob');
let joyId = null, joyOrigin = { x: 0, y: 0 }, lookId = null, lastLook = { x: 0, y: 0 };
const JOY_R = 56;

window.addEventListener('pointerdown', (e) => {
  if (e.target.closest('.btn')) return;
  if (e.clientX < window.innerWidth * 0.45 && joyId === null) {
    joyId = e.pointerId; joyOrigin = { x: e.clientX, y: e.clientY };
    joyBase.style.display = 'block';
    joyBase.style.left = `${e.clientX - 70}px`; joyBase.style.top = `${e.clientY - 70}px`;
    joyKnob.style.transform = 'translate(0px,0px)';
  } else if (lookId === null) {
    lookId = e.pointerId; lastLook = { x: e.clientX, y: e.clientY };
  }
});
window.addEventListener('pointermove', (e) => {
  if (e.pointerId === joyId) {
    let dx = e.clientX - joyOrigin.x, dy = e.clientY - joyOrigin.y;
    const d = Math.hypot(dx, dy);
    if (d > JOY_R) { dx = (dx / d) * JOY_R; dy = (dy / d) * JOY_R; }
    joyKnob.style.transform = `translate(${dx}px,${dy}px)`;
    input.jx = dx / JOY_R; input.jy = -dy / JOY_R;
  } else if (e.pointerId === lookId) {
    yaw -= (e.clientX - lastLook.x) * 0.0055;
    pitch = Math.max(-0.35, Math.min(0.8, pitch + (e.clientY - lastLook.y) * 0.004));
    lastLook = { x: e.clientX, y: e.clientY };
  }
});
const endPtr = (e) => {
  if (e.pointerId === joyId) { joyId = null; input.jx = input.jy = 0; joyBase.style.display = 'none'; }
  if (e.pointerId === lookId) lookId = null;
};
window.addEventListener('pointerup', endPtr);
window.addEventListener('pointercancel', endPtr);
document.getElementById('b-light').addEventListener('click', () => { flashOn = !flashOn; });
document.getElementById('b-shoulder').addEventListener('click', () => { shoulder *= -1; });
const bRun = document.getElementById('b-run');
bRun.addEventListener('pointerdown', () => { runHold = true; bRun.classList.add('on'); });
['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => bRun.addEventListener(ev, () => { runHold = false; bRun.classList.remove('on'); }));
window.addEventListener('keydown', (e) => { if (e.key in input.key) input.key[e.key] = 1; if (e.key === 'f') flashOn = !flashOn; if (e.key === 'q') shoulder *= -1; });
window.addEventListener('keyup', (e) => { if (e.key in input.key) input.key[e.key] = 0; });
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- Colisiones ----------
function collide(p) {
  const pr = 0.4;
  for (const c of colliders) {
    const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), min = c.r + pr;
    if (d < min && d > 1e-4) { p.x = c.x + (dx / d) * min; p.z = c.z + (dz / d) * min; }
  }
  const ex = HOUSE.hw + pr, ez = HOUSE.hd + pr;
  const rx = p.x - HOUSE.x, rz = p.z - HOUSE.z;
  if (Math.abs(rx) < ex && Math.abs(rz) < ez) {
    if (ex - Math.abs(rx) < ez - Math.abs(rz)) p.x = HOUSE.x + Math.sign(rx || 1) * ex;
    else p.z = HOUSE.z + Math.sign(rz || 1) * ez;
  }
}

// ---------- Bucle ----------
const fwd = new THREE.Vector3(), right = new THREE.Vector3(), mv = new THREE.Vector3();
const head = new THREE.Vector3(), camPos = new THREE.Vector3(), look = new THREE.Vector3();
let targetRot = Math.PI, speedNow = 0;
const clock = new THREE.Clock();
let frames = 0, ready = false;

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;

  const kx = input.key.d - input.key.a, ky = input.key.w - input.key.s;
  let jx = input.jx + kx, jy = input.jy + ky;
  const mag = Math.min(1, Math.hypot(jx, jy));
  fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw)); right.set(Math.cos(yaw), 0, -Math.sin(yaw));
  if (mag > 0.08) {
    mv.copy(fwd).multiplyScalar(jy).addScaledVector(right, jx).normalize();
    const run = runHold || mag > 0.85;
    const speed = (run ? 4.4 : 1.7) * (run ? 1 : Math.max(0.6, mag));
    speedNow = speed;
    player.position.addScaledVector(mv, speed * dt);
    collide(player.position);
    targetRot = Math.atan2(mv.x, mv.z);
    play(run ? 'Run' : 'Walk');
    if (acts.Walk) acts.Walk.timeScale = 0.9 + mag * 0.4;
  } else { speedNow = 0; play('Idle'); }
  let d = targetRot - player.rotation.y;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  player.rotation.y += d * Math.min(1, dt * 10);
  if (mixer) mixer.update(dt);

  // cámara al hombro
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const f3 = new THREE.Vector3(-Math.sin(yaw) * cp, sp, -Math.cos(yaw) * cp);
  head.set(player.position.x, 1.55, player.position.z);
  camPos.copy(head).addScaledVector(f3, -3.1).addScaledVector(right, shoulder * 0.8);
  camPos.y = Math.max(0.35, camPos.y);
  look.copy(head).addScaledVector(f3, 6).addScaledVector(right, shoulder * 0.8);
  camera.position.lerp(camPos, SHOT ? 1 : Math.min(1, dt * 12));
  camera.lookAt(look);

  // linterna sigue la mirada
  flash.visible = flashOn;
  flash.position.copy(head).addScaledVector(right, 0.25);
  flash.target.position.copy(head).addScaledVector(f3, 12);
  // luna sigue al jugador para sombras nítidas
  moon.target.position.copy(player.position);
  moon.position.copy(player.position).add(new THREE.Vector3(-14, 26, -10));

  windowLight.intensity = 14 + Math.sin(t * 8) * 0.6 + Math.sin(t * 21) * 0.4;
  if (lantern) lantern.intensity = 10 + Math.sin(t * 11) * 0.8 + Math.sin(t * 29) * 0.5;

  renderer.render(scene, camera);
  if (ready && ++frames === 6) { window.__ready = true; if (SHOT) return; }
  requestAnimationFrame(frame);
}

// ---------- Arranque ----------
const loading = document.getElementById('loading');
(async () => {
  await Promise.all([loadPlayer(), props()]);
  if (SHOT) {
    yaw = parseFloat(params.get('yaw') ?? '0');
    pitch = parseFloat(params.get('pitch') ?? '0.12');
    player.position.set(parseFloat(params.get('px') ?? '0'), 0, parseFloat(params.get('pz') ?? '8'));
    flashOn = params.get('light') !== '0';
  }
  ready = true;
  loading.style.display = 'none';
})();
frame();
