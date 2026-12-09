import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Todas las armas apuntan hacia +Z, con el origen en la palma de la mano (empuñadura hacia -Y).
export const WEAPONS = {
  fists:  { id: 'fists',  name: 'Puños',   melee: true,  rof: 0.42, reach: 1.25, shake: 0.22, dmgKind: 'flesh' },
  bat:    { id: 'bat',    name: 'Bate',    melee: true,  rof: 0.8,  reach: 1.9,  shake: 0.5,  dmgKind: 'wood' },
  pistol: { id: 'pistol', name: 'Pistola', melee: false, rof: 0.2,  mag: 12, res: 48, shake: 0.38, recoil: 1.0, spread: 0.010, reloadT: 1.8, snd: 'pistol', range: 90 },
  rifle:  { id: 'rifle',  name: 'Rifle',   melee: false, rof: 1.05, mag: 5,  res: 20, shake: 0.7,  recoil: 1.9, spread: 0.002, reloadT: 2.7, snd: 'rifle',  range: 160, bolt: true }
};
export const ORDER = ['pistol', 'rifle', 'bat', 'fists'];

const METAL = [0.09, 0.09, 0.1], METAL2 = [0.16, 0.16, 0.17], DARK = [0.04, 0.04, 0.045], WOOD = [0.28, 0.15, 0.07], WOOD2 = [0.36, 0.22, 0.1];

function B(w, h, d, x, y, z, col, rx = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  g.translate(x, y, z);
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = col[0]; c[i * 3 + 1] = col[1]; c[i * 3 + 2] = col[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
function CylZ(r0, r1, len, z, col, y = 0, seg = 10) {
  const g = new THREE.CylinderGeometry(r1, r0, len, seg); // r1 en +Z
  g.rotateX(Math.PI / 2); g.translate(0, y, z + len / 2);
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = col[0]; c[i * 3 + 1] = col[1]; c[i * 3 + 2] = col[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.45 });

function flashSprite(tex) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xffc070, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  s.visible = false; s.scale.set(0.5, 0.5, 1);
  return s;
}

export function buildWeapon(id, glowTex) {
  const g = new THREE.Group();
  g.name = id;
  let geo = null, muzzle = [0, 0.03, 0.2];
  if (id === 'pistol') {
    geo = mergeGeometries([
      B(0.03, 0.034, 0.19, 0, 0.03, 0.07, METAL), B(0.028, 0.025, 0.17, 0, 0.006, 0.06, METAL2),
      B(0.032, 0.1, 0.045, 0, -0.045, -0.012, DARK, 0.18), B(0.02, 0.006, 0.05, 0, -0.012, 0.05, METAL2),
      B(0.014, 0.014, 0.025, 0, 0.03, 0.19, METAL2), B(0.008, 0.01, 0.012, 0, 0.052, 0.15, DARK), B(0.014, 0.01, 0.012, 0, 0.052, -0.02, DARK),
      B(0.034, 0.012, 0.03, 0, -0.092, 0.0, METAL2)
    ]);
    muzzle = [0, 0.03, 0.2];
  } else if (id === 'rifle') {
    geo = mergeGeometries([
      B(0.04, 0.05, 0.27, 0, 0.03, 0.05, METAL), B(0.022, 0.022, 0.45, 0, 0.04, 0.42, METAL), B(0.03, 0.03, 0.05, 0, 0.04, 0.66, METAL2),
      B(0.045, 0.1, 0.3, 0, -0.005, -0.22, WOOD, 0.06), B(0.05, 0.13, 0.03, 0, -0.01, -0.385, DARK),
      B(0.035, 0.1, 0.05, 0, -0.05, -0.03, WOOD, 0.3), B(0.04, 0.045, 0.3, 0, 0.012, 0.33, WOOD2),
      CylZ(0.019, 0.019, 0.24, -0.02, DARK, 0.095, 10), CylZ(0.024, 0.024, 0.02, 0.2, DARK, 0.095, 10), CylZ(0.024, 0.024, 0.02, -0.04, DARK, 0.095, 10),
      B(0.012, 0.03, 0.02, 0, 0.065, 0.05, DARK), B(0.012, 0.03, 0.02, 0, 0.065, 0.16, DARK),
      B(0.07, 0.014, 0.014, 0.045, 0.045, -0.02, METAL2), B(0.022, 0.03, 0.05, 0, -0.03, 0.08, DARK)
    ]);
    muzzle = [0, 0.04, 0.69];
  } else if (id === 'bat') {
    const bat = new THREE.CylinderGeometry(0.043, 0.017, 0.86, 10);
    bat.rotateX(Math.PI / 2); bat.translate(0, 0, 0.36);
    const n = bat.attributes.position.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const z = bat.attributes.position.getZ(i); const t = Math.min(1, Math.max(0, (z + 0.07) / 0.86)); c[i * 3] = 0.34 + 0.12 * t; c[i * 3 + 1] = 0.2 + 0.08 * t; c[i * 3 + 2] = 0.09 + 0.04 * t; }
    bat.setAttribute('color', new THREE.BufferAttribute(c, 3));
    geo = mergeGeometries([
      bat.toNonIndexed ? bat : bat,
      CylZ(0.02, 0.02, 0.2, -0.06, [0.03, 0.03, 0.03], 0, 10), // cinta del mango
      CylZ(0.019, 0.019, 0.025, -0.075, [0.08, 0.06, 0.05], 0, 10),
      B(0.012, 0.012, 0.03, 0.04, 0.0, 0.6, METAL2), B(0.012, 0.012, 0.03, -0.04, 0.0, 0.64, METAL2), B(0.012, 0.012, 0.03, 0.0, 0.04, 0.7, METAL2)
    ]);
    muzzle = [0, 0, 0.8];
  }
  if (geo) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    g.add(m);
  }
  const mz = new THREE.Object3D(); mz.position.set(muzzle[0], muzzle[1], muzzle[2]); g.add(mz);
  g.userData.muzzle = mz;
  if (id === 'pistol' || id === 'rifle') {
    const f = flashSprite(glowTex); mz.add(f); g.userData.flash = f;
  }
  g.visible = false;
  return g;
}
