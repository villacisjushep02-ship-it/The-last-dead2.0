import * as THREE from 'three';
import { createWorld, HOUSE, groundH } from './world.js';
import { Player } from './player.js';
import { TIERS, detectTier, Adaptive } from './quality.js';

const params = new URLSearchParams(location.search);
const SHOT = params.has('shot');
const A = (p) => `./assets/${p}`;
const $ = (id) => document.getElementById(id);

// ---------- Renderer ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', stencil: false, preserveDrawingBuffer: SHOT });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
$('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.15, 160);

// ---------- Calidad ----------
const MODES = ['auto', 'low', 'mid', 'high'];
let mode = 'auto';
try { mode = localStorage.getItem('tld2-mode') || 'auto'; } catch (e) {}
if (!MODES.includes(mode)) mode = 'auto';
const tierName = () => (mode === 'auto' ? detectTier() : mode);

let world = null;
const adaptive = new Adaptive(renderer, SHOT ? 'mid' : tierName(), (lvl) => world && world.configure(TIERS[adaptive.tierKey || tierName()], lvl));
adaptive.tierKey = SHOT ? 'mid' : tierName();
adaptive.locked = mode !== 'auto';
const modeBtn = $('b-quality');
const labelMode = () => { modeBtn.textContent = mode === 'auto' ? `Auto` : { low: 'Baja', mid: 'Media', high: 'Alta' }[mode]; };
labelMode();
modeBtn.addEventListener('click', () => {
  mode = MODES[(MODES.indexOf(mode) + 1) % MODES.length];
  try { localStorage.setItem('tld2-mode', mode); } catch (e) {}
  adaptive.tierKey = tierName(); adaptive.locked = mode !== 'auto';
  adaptive.setTier(adaptive.tierKey);
  labelMode();
});

// ---------- Estado ----------
const player = new Player();
let yaw = 0, pitch = -0.02, shoulder = 1, flashOn = true, runHold = false, crouchOn = false;
const input = { jx: 0, jy: 0, key: { w: 0, a: 0, s: 0, d: 0 } };

// ---------- Controles táctiles ----------
const joyBase = $('joy'), joyKnob = $('knob');
let joyId = null, joyOrigin = { x: 0, y: 0 }, lookId = null, lastLook = { x: 0, y: 0 };
const JOY_R = 56;
window.addEventListener('pointerdown', (e) => {
  if (e.target.closest('.btn') || e.target.id === 'title') return;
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
$('b-light').addEventListener('click', () => { flashOn = !flashOn; });
$('b-shoulder').addEventListener('click', () => { shoulder *= -1; });
$('b-crouch').addEventListener('click', () => { crouchOn = !crouchOn; $('b-crouch').classList.toggle('on', crouchOn); });
const bRun = $('b-run');
bRun.addEventListener('pointerdown', () => { runHold = true; bRun.classList.add('on'); });
['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => bRun.addEventListener(ev, () => { runHold = false; bRun.classList.remove('on'); }));
let showStats = false;
$('title').addEventListener('click', () => { showStats = !showStats; $('stats').style.display = showStats ? 'block' : 'none'; });
window.addEventListener('keydown', (e) => {
  if (e.key in input.key) input.key[e.key] = 1;
  if (e.key === 'f') flashOn = !flashOn;
  if (e.key === 'q') shoulder *= -1;
  if (e.key === 'c') { crouchOn = !crouchOn; $('b-crouch').classList.toggle('on', crouchOn); }
});
window.addEventListener('keyup', (e) => { if (e.key in input.key) input.key[e.key] = 0; });
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- Colisiones ----------
let colliders = [];
function collide(p) {
  const pr = 0.38;
  for (const c of colliders) {
    const dx = p.x - c.x, dz = p.z - c.z, min = c.r + pr;
    if (dx > min || dx < -min || dz > min || dz < -min) continue;
    const d = Math.hypot(dx, dz);
    if (d < min && d > 1e-4) { p.x = c.x + (dx / d) * min; p.z = c.z + (dz / d) * min; }
  }
  const ex = HOUSE.hw + pr, ez = HOUSE.hd + pr, rx = p.x - HOUSE.x, rz = p.z - HOUSE.z;
  if (Math.abs(rx) < ex && Math.abs(rz) < ez) {
    if (ex - Math.abs(rx) < ez - Math.abs(rz)) p.x = HOUSE.x + Math.sign(rx || 1) * ex;
    else p.z = HOUSE.z + Math.sign(rz || 1) * ez;
  }
}

// ---------- Bucle ----------
const fwd = new THREE.Vector3(), right = new THREE.Vector3(), mv = new THREE.Vector3(), f3 = new THREE.Vector3();
const head = new THREE.Vector3(), camPos = new THREE.Vector3(), look = new THREE.Vector3();
const bootT = performance.now();
let targetRot = Math.PI, t = 0, last = performance.now(), raf = 0, frames = 0, ready = false, camH = 1.55, fpsAcc = 0, fpsN = 0;

function frame(now) {
  raf = requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.05); last = now; t += dt;
  if (!SHOT) adaptive.tick(dt);

  const jx = input.jx + input.key.d - input.key.a, jy = input.jy + input.key.w - input.key.s;
  const mag = Math.min(1, Math.hypot(jx, jy));
  fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw)); right.set(Math.cos(yaw), 0, -Math.sin(yaw));
  const pp = player.group.position;
  player.crouchTarget = crouchOn ? 1 : 0;
  if (mag > 0.08) {
    mv.copy(fwd).multiplyScalar(jy).addScaledVector(right, jx).normalize();
    const run = !crouchOn && (runHold || mag > 0.85);
    const speed = crouchOn ? 1.25 : run ? 4.4 : 1.7 * Math.max(0.6, mag);
    pp.addScaledVector(mv, speed * dt);
    collide(pp);
    targetRot = Math.atan2(mv.x, mv.z);
    player.play(crouchOn ? 'Walk' : run ? 'Run' : 'Walk', crouchOn ? 0.62 : run ? 1 : 0.9 + mag * 0.4);
  } else player.play('Idle');
  pp.y += (groundH(pp.x, pp.z) - pp.y) * Math.min(1, dt * 14);
  let d = targetRot - player.group.rotation.y;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  player.group.rotation.y += d * Math.min(1, dt * 10);
  player.update(dt);

  // cámara al hombro
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  f3.set(-Math.sin(yaw) * cp, sp, -Math.cos(yaw) * cp);
  camH += ((crouchOn ? 1.2 : 1.65) - camH) * Math.min(1, dt * 6);
  head.set(pp.x, pp.y + camH, pp.z);
  // la cámara no atraviesa árboles, rocas ni la casa: se acerca al personaje si algo bloquea el rayo
  let dist = 3.0;
  for (let s = 0.6; s <= 3.0; s += 0.4) {
    const sx = head.x - f3.x * s + right.x * shoulder * 0.8 * (s / 3.0), sz = head.z - f3.z * s + right.z * shoulder * 0.8 * (s / 3.0);
    let hit = Math.abs(sx - HOUSE.x) < HOUSE.hw + 0.35 && Math.abs(sz - HOUSE.z) < HOUSE.hd + 0.35;
    if (!hit) for (const c of colliders) { const dx = sx - c.x, dz = sz - c.z, r = c.r + 0.3; if (dx * dx + dz * dz < r * r) { hit = true; break; } }
    if (hit) { dist = Math.max(0.9, s - 0.4); break; }
  }
  camPos.copy(head).addScaledVector(f3, -dist).addScaledVector(right, shoulder * 0.8 * (dist / 3.0));
  camPos.y = Math.max(groundH(camPos.x, camPos.z) + 0.3, camPos.y);
  look.copy(head).addScaledVector(f3, 6).addScaledVector(right, shoulder * 0.75);
  if (SHOT) camera.position.copy(camPos); else camera.position.lerp(camPos, Math.min(1, dt * 12));
  camera.lookAt(look);

  if (world) world.update(dt, t, head.set(pp.x, pp.y, pp.z), flashOn, f3);
  if (world && !SHOT && !params.has('fixed')) world.setPhase(Math.min(1, t / 420)); // atardecer → noche en ~7 min

  renderer.render(scene, camera);

  fpsAcc += dt; fpsN++;
  if (showStats && fpsAcc > 0.5) {
    const i = renderer.info.render;
    $('stats').textContent = `${Math.round(fpsN / fpsAcc)} fps · res ${adaptive.pr.toFixed(2)} · calls ${i.calls} · tris ${(i.triangles / 1000).toFixed(0)}k · nivel ${adaptive.level}`;
    fpsAcc = 0; fpsN = 0;
  } else if (fpsAcc > 2) { fpsAcc = 0; fpsN = 0; }

  if (SHOT && ready && performance.now() - bootT > 3500 && ++frames === 8) {
    const i = renderer.info;
    console.log('INFO ' + JSON.stringify({ calls: i.render.calls, tris: i.render.triangles, geos: i.memory.geometries, tex: i.memory.textures, progs: i.programs ? i.programs.length : 0 }));
    window.__ready = true; cancelAnimationFrame(raf);
  }
}
document.addEventListener('visibilitychange', () => {
  if (SHOT) return;
  if (document.hidden) cancelAnimationFrame(raf);
  else { last = performance.now(); raf = requestAnimationFrame(frame); }
});

// ---------- Arranque ----------
(async () => {
  const tier = TIERS[adaptive.tierKey];
  const [w] = await Promise.all([
    createWorld({ scene, renderer, camera, A, tier, shot: SHOT }),
    player.load(A('characters/Soldier.glb'))
  ]);
  world = w; colliders = w.colliders;
  scene.add(player.group);
  player.group.position.set(0, 0, 8); player.group.rotation.y = Math.PI;
  if (SHOT) {
    yaw = parseFloat(params.get('yaw') ?? '0'); pitch = parseFloat(params.get('pitch') ?? '-0.02');
    player.group.position.set(parseFloat(params.get('px') ?? '0'), 0, parseFloat(params.get('pz') ?? '8'));
    player.group.position.y = groundH(player.group.position.x, player.group.position.z);
    flashOn = params.get('light') !== '0';
    crouchOn = params.get('crouch') === '1'; player.crouch = crouchOn ? 1 : 0; camH = crouchOn ? 1.2 : 1.65;
    if (params.get('anim')) player.play(params.get('anim'));
    if (params.has('phase')) w.setPhase(parseFloat(params.get('phase')));
    targetRot = parseFloat(params.get('rot') ?? String(Math.PI)); player.group.rotation.y = targetRot;
  } else {
    try { await renderer.compileAsync(scene, camera); } catch (e) {}
  }
  ready = true;
  $('loading').style.display = 'none';
  last = performance.now();
  raf = requestAnimationFrame(frame);
})();
