import * as THREE from 'three';
import { createWorld, HOUSE, groundH } from './world.js';
import { Survivor } from './character.js';
import { WEAPONS, ORDER } from './weapons.js';
import { Sfx } from './audio.js';
import { Shake, Fx } from './fx.js';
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
let survivor = null, sfx = new Sfx(), shake = new Shake(), fx = null;
let yaw = 0, pitch = -0.02, shoulder = 1, flashOn = true, runHold = false, crouchOn = false;
let vy = 0, airborne = false, prevRot = 0, turnS = 0;
let aimOn = false, aimT = 0, fireHold = false, cool = 0, wIdx = 0, screenFlash = 0, muzzleT = 0, recoilPitch = 0;
const ammo = { pistol: { mag: 12, res: 48 }, rifle: { mag: 5, res: 20 } };
const input = { jx: 0, jy: 0, key: { w: 0, a: 0, s: 0, d: 0 } };
const playerG = new THREE.Group();
const wid = () => ORDER[wIdx];

// ---------- Controles táctiles ----------
const joyBase = $('joy'), joyKnob = $('knob');
let joyId = null, joyOrigin = { x: 0, y: 0 }, lookId = null, lastLook = { x: 0, y: 0 };
const JOY_R = 56;
window.addEventListener('pointerdown', (e) => {
  sfx.init();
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
    const k = aimOn ? 0.6 : 1;
    yaw -= (e.clientX - lastLook.x) * 0.0055 * k;
    // arrastrar hacia arriba = mirar hacia arriba
    pitch = Math.max(-0.5, Math.min(0.95, pitch - (e.clientY - lastLook.y) * 0.004 * k));
    lastLook = { x: e.clientX, y: e.clientY };
  }
});
const endPtr = (e) => {
  if (e.pointerId === joyId) { joyId = null; input.jx = input.jy = 0; joyBase.style.display = 'none'; }
  if (e.pointerId === lookId) lookId = null;
};
window.addEventListener('pointerup', endPtr);
window.addEventListener('pointercancel', endPtr);
const tap = (id, fn) => $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); sfx.init(); fn(); });
tap('b-light', () => { flashOn = !flashOn; sfx.click(0.8, 1800); });
tap('b-shoulder', () => { shoulder *= -1; });
tap('b-crouch', () => { crouchOn = !crouchOn; $('b-crouch').classList.toggle('on', crouchOn); });
tap('b-aim', () => { aimOn = !aimOn; $('b-aim').classList.toggle('on', aimOn); });
tap('b-reload', () => doReload());
tap('b-jump', () => doJump());
tap('b-weapon', () => switchWeapon((wIdx + 1) % ORDER.length));
const bRun = $('b-run');
bRun.addEventListener('pointerdown', () => { runHold = true; bRun.classList.add('on'); });
['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => bRun.addEventListener(ev, () => { runHold = false; bRun.classList.remove('on'); }));
const bFire = $('b-fire');
bFire.addEventListener('pointerdown', (e) => { e.preventDefault(); sfx.init(); fireHold = true; bFire.classList.add('on'); });
['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => bFire.addEventListener(ev, () => { fireHold = false; bFire.classList.remove('on'); }));
let showStats = false;
$('title').addEventListener('click', () => { showStats = !showStats; $('stats').style.display = showStats ? 'block' : 'none'; });
window.addEventListener('keydown', (e) => {
  sfx.init();
  if (e.key in input.key) input.key[e.key] = 1;
  if (e.key === 'f') flashOn = !flashOn;
  if (e.key === 'q') shoulder *= -1;
  if (e.key === 'c') { crouchOn = !crouchOn; $('b-crouch').classList.toggle('on', crouchOn); }
  if (e.key === 'r') doReload();
  if (e.key === 'g') doJump();
  if (e.key === 'e') switchWeapon((wIdx + 1) % ORDER.length);
  if (e.key === ' ') fireHold = true;
  if (e.key === 'v') { aimOn = !aimOn; $('b-aim').classList.toggle('on', aimOn); }
});
window.addEventListener('keyup', (e) => { if (e.key in input.key) input.key[e.key] = 0; if (e.key === ' ') fireHold = false; });
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- Armas y combate ----------
function hud() {
  const w = WEAPONS[wid()], a = ammo[w.id];
  $('wname').textContent = w.name;
  $('ammo').textContent = a ? `${a.mag} / ${a.res}` : '—';
  $('b-reload').style.opacity = a ? 1 : 0.25;
}
function switchWeapon(i) {
  if (!survivor || survivor.atk) return;
  wIdx = i; survivor.setWeapon(wid()); cool = 0.4; sfx.click(1, 1300); hud();
}
function doJump() { if (survivor && !airborne && !survivor.atk) survivor.jump(); }
function doReload() {
  const id = wid(), a = ammo[id], W = WEAPONS[id];
  if (!survivor || !a || survivor.busy || a.mag >= W.mag || a.res <= 0) return;
  survivor.reload(W.reloadT); aimT = 0;
}
const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _m = new THREE.Vector3(), _e = new THREE.Vector3();
function tryFire() {
  if (!survivor || cool > 0 || survivor.busy) return;
  const id = wid(), W = WEAPONS[id];
  if (W.melee) { survivor.melee(); cool = W.rof; aimT = 0.8; setTimeout(() => sfx.swing(), id === 'bat' ? 120 : 40); return; }
  const a = ammo[id];
  if (a.mag <= 0) { sfx.dry(); cool = 0.35; if (a.res > 0) doReload(); return; }
  a.mag--; cool = W.rof; aimT = 1.6; hud();
  survivor.fire(); sfx.shot(W.snd);
  shake.add(W.shake); screenFlash = 0.35 + W.shake * 0.4; muzzleT = 0.06;
  recoilPitch += 0.012 * W.recoil;
  // rayo desde la cámara hacia el centro de la mirilla, y trazadora desde la boca del arma
  const fw = _d.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  _o.copy(camera.position).addScaledVector(fw, camDist + 0.4);
  fw.x += (Math.random() - 0.5) * W.spread * 2; fw.y += (Math.random() - 0.5) * W.spread * 2; fw.z += (Math.random() - 0.5) * W.spread * 2; fw.normalize();
  const hit = world.rayHit(_o, fw, W.range);
  const muz = survivor.weapon ? survivor.weapon.userData.muzzle : null;
  if (muz) muz.getWorldPosition(_m); else _m.copy(_o);
  _e.copy(_o).addScaledVector(fw, hit ? hit.dist : W.range);
  fx.tracer(_m, _e);
  if (hit) { fx.burst(hit.point, 10, hit.normal, hit.type); fx.hole(hit.point, hit.normal); setTimeout(() => (hit.type === 'rock' || hit.type === 'house' ? (sfx.thud(hit.type), sfx.ricochet()) : sfx.thud(hit.type)), 40 + hit.dist * 2.5); }
  if (W.bolt) setTimeout(() => survivor && survivor.bolt(), 350);
}
function onSurvivorEvent(n, a) {
  if (n === 'step') sfx.step(a.run, a.crouch);
  else if (n === 'jumpgo') { crouchOn = false; $('b-crouch').classList.remove('on'); vy = 5.6; airborne = true; sfx.jump(); }
  else if (n === 'land') { shake.add(0.1 + 0.22 * a); sfx.land(a); }
  else if (n === 'magout') sfx.magout();
  else if (n === 'magin') sfx.magin();
  else if (n === 'rack') sfx.rack();
  else if (n === 'bolt1') sfx.bolt(1);
  else if (n === 'bolt2') sfx.bolt(2);
  else if (n === 'end' && a === 'reload') {
    const id = wid(), A2 = ammo[id], W = WEAPONS[id], take = Math.min(W.mag - A2.mag, A2.res); A2.mag += take; A2.res -= take; hud();
  } else if (n === 'hit') {
    const id = wid(), W = WEAPONS[id];
    const rot = playerG.rotation.y, o = _o.set(playerG.position.x, playerG.position.y + 1.2, playerG.position.z), d = _d.set(Math.sin(rot), -0.05, Math.cos(rot)).normalize();
    const hit = world.rayHit(o, d, W.reach + 0.4);
    shake.add(hit ? W.shake * 1.2 : W.shake * 0.4); screenFlash = hit ? 0.15 : 0;
    if (hit) { fx.burst(hit.point, 8, hit.normal, hit.type); if (id === 'fists') sfx.punch(); else sfx.thud(hit.type === 'ground' ? 'ground' : 'tree'); }
    else sfx.whoosh();
  }
}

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
let camDist = 3, fov = 54, speedNow = 0, shotFreeze = false, shotAnim = '';
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

function frame(now) {
  raf = requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.05); last = now; t += dt;
  if (!SHOT) adaptive.tick(dt);

  cool = Math.max(0, cool - dt); aimT = Math.max(0, aimT - dt);
  const W = WEAPONS[wid()], gun = !W.melee;
  const aiming = !shotFreeze && ((aimOn && gun) || (gun && aimT > 0) || (W.melee && survivor.atk && aimT > 0));
  const jx = input.jx + input.key.d - input.key.a, jy = input.jy + input.key.w - input.key.s;
  const mag = Math.min(1, Math.hypot(jx, jy));
  fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw)); right.set(Math.cos(yaw), 0, -Math.sin(yaw));
  const pp = playerG.position;
  let back = false, spd = 0, mvAng = 0;
  if (!shotFreeze) {
    if (fireHold) { if (gun && ammo[W.id] && ammo[W.id].mag <= 0 && cool <= 0) tryFire(); else tryFire(); }
    if (mag > 0.08) {
      mv.copy(fwd).multiplyScalar(jy).addScaledVector(right, jx).normalize();
      const run = !crouchOn && !aiming && (runHold || mag > 0.85);
      spd = crouchOn ? 0.95 : aiming ? 1.35 : run ? 3.4 : 1.7 * Math.max(0.6, mag);
      if (survivor.atk && survivor.atk.type !== 'bolt') spd *= 0.55;
      pp.addScaledVector(mv, spd * dt);
      collide(pp);
      if (aiming || (survivor.atk && (survivor.atk.type === 'swing' || survivor.atk.type === 'punch'))) { const an = angDiff(Math.atan2(mv.x, mv.z), playerG.rotation.y); back = Math.abs(an) > 1.75; mvAng = back ? angDiff(an, Math.PI) : an; }
      else targetRot = Math.atan2(mv.x, mv.z);
    }
    speedNow = spd;
    if (aiming || (survivor.atk && (survivor.atk.type === 'swing' || survivor.atk.type === 'punch'))) targetRot = yaw + Math.PI;
    if (airborne) {
      vy -= 15 * dt; pp.y += vy * dt;
      const g = groundH(pp.x, pp.z);
      if (pp.y <= g && vy < 0) { pp.y = g; airborne = false; }
    } else pp.y += (groundH(pp.x, pp.z) - pp.y) * Math.min(1, dt * 14);
    const d = angDiff(targetRot, playerG.rotation.y);
    playerG.rotation.y += d * Math.min(1, dt * (aiming ? 16 : 10));
    turnS += (angDiff(playerG.rotation.y, prevRot) / Math.max(dt, 1e-3) - turnS) * Math.min(1, dt * 10); prevRot = playerG.rotation.y;
    survivor.update(dt, { speed: spd, crouch: crouchOn ? 1 : 0, aim: aiming, pitch, aimRel: angDiff(yaw + Math.PI, playerG.rotation.y), back, mvAng, air: airborne, vy, turn: turnS });
    if (!airborne) vy = 0;
    // retroceso de la mirada
    pitch = Math.min(0.95, pitch + recoilPitch); recoilPitch = 0;
    // luz de la boca
    muzzleT = Math.max(0, muzzleT - dt);
    const fl = survivor.weapon && survivor.weapon.userData.flash;
    if (fl) { fl.visible = muzzleT > 0; if (muzzleT > 0) { fl.material.rotation = Math.random() * 6.28; const k = 0.7 + Math.random() * 0.6; fl.scale.set(k * 0.55, k * 0.55, 1); } }
    if (world) { world.muzzle.intensity = muzzleT > 0 ? 38 : 0; if (muzzleT > 0 && survivor.weapon) survivor.weapon.userData.muzzle.getWorldPosition(world.muzzle.position); }
    shake.update(dt); fx.update(dt);
  }

  // cámara al hombro (más cerca y con zoom al apuntar)
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  f3.set(-Math.sin(yaw) * cp, sp, -Math.cos(yaw) * cp);
  const aw = survivor ? survivor.aimW : 0;
  camH += ((crouchOn ? 1.2 : 1.65) - camH) * Math.min(1, dt * 6);
  head.set(pp.x, pp.y + camH, pp.z);
  const want = (SHOT && params.has('dist') ? parseFloat(params.get('dist')) : 3.0) - 0.8 * aw, sh = SHOT && params.has('dist') ? 0 : 0.8 - 0.1 * aw;
  let dist = want;
  for (let s = 0.6; s <= want; s += 0.4) {
    const sx = head.x - f3.x * s + right.x * shoulder * sh * (s / want), sz = head.z - f3.z * s + right.z * shoulder * sh * (s / want);
    let hit = Math.abs(sx - HOUSE.x) < HOUSE.hw + 0.35 && Math.abs(sz - HOUSE.z) < HOUSE.hd + 0.35;
    if (!hit) for (const c of colliders) { const dx = sx - c.x, dz = sz - c.z, r = c.r + 0.3; if (dx * dx + dz * dz < r * r) { hit = true; break; } }
    if (hit) { dist = Math.max(0.9, s - 0.4); break; }
  }
  camDist = dist;
  camPos.copy(head).addScaledVector(f3, -dist).addScaledVector(right, shoulder * sh * (dist / want));
  const bobA = survivor ? Math.min(1, survivor.sp / 4) : 0;
  camPos.y += Math.sin((survivor ? survivor.phase : 0) * 2) * 0.018 * bobA;
  camPos.y = Math.max(groundH(camPos.x, camPos.z) + 0.3, camPos.y);
  look.copy(head).addScaledVector(f3, 6).addScaledVector(right, shoulder * 0.75);
  if (SHOT) camera.position.copy(camPos); else camera.position.lerp(camPos, Math.min(1, dt * 12));
  camera.lookAt(look);
  if (!shotFreeze || shake.tr > 0) {
    camera.rotateZ(shake.rot.z); camera.rotateX(shake.rot.x); camera.rotateY(shake.rot.y);
    camera.translateX(shake.pos.x); camera.translateY(shake.pos.y);
  }
  const wantFov = 54 - 12 * aw + Math.min(1, speedNow / 4.4) * 4;
  fov += (wantFov - fov) * Math.min(1, dt * 8);
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
  screenFlash = Math.max(0, screenFlash - dt * 5);
  $('flash').style.opacity = screenFlash.toFixed(2);
  $('cross').style.opacity = String(Math.min(1, aw * 1.3));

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
  world = await createWorld({ scene, renderer, camera, A, tier, shot: SHOT });
  colliders = world.colliders;
  survivor = new Survivor(world.glowTex);
  survivor.onEvent = onSurvivorEvent;
  playerG.add(survivor.root); scene.add(playerG);
  fx = new Fx(scene, world.glowTex);
  playerG.position.set(0, 0, 8); playerG.rotation.y = Math.PI;
  hud();
  if (SHOT) {
    yaw = parseFloat(params.get('yaw') ?? '0'); pitch = parseFloat(params.get('pitch') ?? '-0.02');
    playerG.position.set(parseFloat(params.get('px') ?? '0'), 0, parseFloat(params.get('pz') ?? '8'));
    playerG.position.y = groundH(playerG.position.x, playerG.position.z);
    flashOn = params.get('light') !== '0';
    crouchOn = params.get('crouch') === '1'; camH = crouchOn ? 1.2 : 1.65;
    if (params.has('phase')) world.setPhase(parseFloat(params.get('phase')));
    targetRot = parseFloat(params.get('rot') ?? String(Math.PI)); playerG.rotation.y = targetRot;
    const wp = params.get('weapon') || 'pistol'; wIdx = Math.max(0, ORDER.indexOf(wp)); survivor.setWeapon(wid(), true);
    shotAnim = params.get('anim') || 'idle';
    const aimS = params.get('aim') === '1', spdS = shotAnim === 'run' ? 4.4 : shotAnim === 'walk' ? (crouchOn ? 0.95 : params.get('aim') === '1' ? 1.35 : 1.7) : 0, mvaS = parseFloat(params.get('mva') || '0');
    const secs = parseFloat(params.get('at') ?? '1.2'), step = 1 / 30;
    let sAir = false, sVy = 0, sY = 0;
    survivor.onEvent = (n) => { if (n === 'jumpgo') { sVy = 5.6; sAir = true; } };
    if (shotAnim === 'jump') survivor.jump();
    if (shotAnim === 'swing' || shotAnim === 'punch') survivor.melee();
    if (shotAnim === 'reload') survivor.reload(WEAPONS[wid()].reloadT || 1.8);
    if (shotAnim === 'fire') { survivor.fire(); muzzleT = 0.05; shake.add(0.5); }
    for (let k = 0; k < Math.round(secs / step); k++) {
      survivor.update(step, { speed: spdS, crouch: crouchOn ? 1 : 0, aim: aimS || shotAnim === 'fire', pitch, aimRel: 0, back: false, mvAng: mvaS, air: sAir, vy: sVy });
      if (sAir) { sVy -= 15 * step; sY += sVy * step; if (sY <= 0 && sVy < 0) { sY = 0; sAir = false; } } else sVy = 0;
    }
    const fl = survivor.weapon && survivor.weapon.userData.flash; if (fl) fl.visible = shotAnim === 'fire';
    if (shotAnim === 'fire' && world) { world.muzzle.intensity = 38; survivor.root.updateMatrixWorld(true); survivor.weapon.userData.muzzle.getWorldPosition(world.muzzle.position); }
    playerG.position.y += sY; speedNow = spdS; shotFreeze = true;
    if (shotAnim === 'fire') survivor.rec = 1;
  } else {
    try { await renderer.compileAsync(scene, camera); } catch (e) {}
  }
  ready = true;
  $('loading').style.display = 'none';
  last = performance.now();
  raf = requestAnimationFrame(frame);
})();
