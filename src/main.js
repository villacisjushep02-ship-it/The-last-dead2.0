import * as THREE from 'three';

// ---------- Renderer ----------
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
renderer.outputColorSpace = THREE.SRGBColorSpace;
app.appendChild(renderer.domElement);

// ---------- Scene: bosque nocturno con niebla ----------
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05080b);
scene.fog = new THREE.FogExp2(0x070c10, 0.045);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(0, 1.7, 6);

// Luz: luna + relleno hemisférico tenue
const moon = new THREE.DirectionalLight(0x8fa8d8, 1.4);
moon.position.set(-12, 22, -8);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
moon.shadow.camera.left = -30; moon.shadow.camera.right = 30;
moon.shadow.camera.top = 30; moon.shadow.camera.bottom = -30;
moon.shadow.camera.near = 1; moon.shadow.camera.far = 80;
moon.shadow.bias = -0.0004;
scene.add(moon);
scene.add(new THREE.HemisphereLight(0x1b2a3a, 0x0a0805, 0.35));

// Suelo
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(200, 200, 1, 1),
  new THREE.MeshStandardMaterial({ color: 0x1a2016, roughness: 0.95, metalness: 0 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Placeholder de árboles (los reemplazarán los módulos de vegetación)
const trunkMat = new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 1 });
const leafMat = new THREE.MeshStandardMaterial({ color: 0x0f1a12, roughness: 1 });
function tree(x, z, s) {
  const g = new THREE.Group();
  const t = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * s, 0.2 * s, 2.4 * s, 8), trunkMat);
  t.position.y = 1.2 * s; t.castShadow = true;
  const c = new THREE.Mesh(new THREE.ConeGeometry(1.1 * s, 3.4 * s, 8), leafMat);
  c.position.y = 3.6 * s; c.castShadow = true;
  g.add(t, c); g.position.set(x, 0, z);
  scene.add(g);
}
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let i = 0; i < 90; i++) {
  const a = rnd() * Math.PI * 2, r = 8 + rnd() * 38;
  tree(Math.cos(a) * r, Math.sin(a) * r, 0.8 + rnd() * 0.9);
}

// Placeholder de la casa
const house = new THREE.Mesh(
  new THREE.BoxGeometry(5, 3, 4),
  new THREE.MeshStandardMaterial({ color: 0x3a3430, roughness: 0.9 })
);
house.position.set(0, 1.5, -6);
house.castShadow = house.receiveShadow = true;
scene.add(house);

// Luz cálida de ventana
const win = new THREE.PointLight(0xffa860, 8, 12, 2);
win.position.set(0, 1.6, -3.8);
win.castShadow = true;
scene.add(win);

// ---------- Cámara táctil (orbitar arrastrando) ----------
let yaw = 0, pitch = 0.05, dragging = false, lx = 0, ly = 0;
const el = renderer.domElement;
el.addEventListener('pointerdown', (e) => { dragging = true; lx = e.clientX; ly = e.clientY; });
window.addEventListener('pointerup', () => (dragging = false));
window.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  yaw -= (e.clientX - lx) * 0.005;
  pitch = Math.max(-0.5, Math.min(0.5, pitch - (e.clientY - ly) * 0.004));
  lx = e.clientX; ly = e.clientY;
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Modo captura: ?shot=1 deja una cámara fija y marca la página como lista
const params = new URLSearchParams(location.search);
const shot = params.has('shot');
if (shot) { yaw = parseFloat(params.get('yaw') || '0.35'); }

const clock = new THREE.Clock();
let frames = 0;
function loop() {
  const t = clock.getElapsedTime();
  win.intensity = 8 + Math.sin(t * 9) * 0.4 + Math.sin(t * 23) * 0.25;
  camera.position.set(Math.sin(yaw) * 6, 1.7, Math.cos(yaw) * 6);
  camera.lookAt(0, 1.5 + pitch * 4, -3);
  renderer.render(scene, camera);
  if (++frames === 5) window.__ready = true;
  requestAnimationFrame(loop);
}
loop();
