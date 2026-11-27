// Descarga assets CC0 de Poly Haven + modelo animado de ejemplo de three.js.
// Se ejecuta en GitHub Actions (tiene internet). Escribe public/assets/** y manifest.json
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const API = 'https://api.polyhaven.com';
const OUT = 'public/assets';
const manifest = { textures: {}, models: {}, hdris: {}, characters: {}, log: [] };
const log = (...a) => { const s = a.join(' '); console.log(s); manifest.log.push(s); };

async function getJson(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'the-last-dead-2/1.0' } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
}
async function save(url, path) {
  const r = await fetch(url, { headers: { 'User-Agent': 'the-last-dead-2/1.0' } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, Buffer.from(await r.arrayBuffer()));
}

// Elige el primer asset cuyo id/nombre/categorías/tags coincida con alguna palabra
function pick(list, words, used) {
  for (const w of words) {
    for (const [id, a] of Object.entries(list)) {
      if (used.has(id)) continue;
      const hay = `${id} ${a.name} ${(a.categories || []).join(' ')} ${(a.tags || []).join(' ')}`.toLowerCase();
      if (hay.includes(w)) { used.add(id); return id; }
    }
  }
  return null;
}

async function textures() {
  const list = await getJson(`${API}/assets?t=textures`);
  const used = new Set();
  const wanted = {
    ground: ['forest_ground', 'forest floor', 'mud', 'dirt', 'ground'],
    grass: ['grass', 'moss'],
    bark: ['bark', 'tree'],
    wood: ['wood plank', 'planks', 'wood'],
    rock: ['rock', 'stone'],
    concrete: ['concrete'],
    plaster: ['plaster', 'wall'],
    metal: ['rusty', 'rust', 'metal']
  };
  for (const [slot, words] of Object.entries(wanted)) {
    const id = pick(list, words, used);
    if (!id) { log('textura sin coincidencia:', slot); continue; }
    try {
      const f = await getJson(`${API}/files/${id}`);
      const maps = { diff: 'Diffuse', nor: 'nor_gl', rough: 'Rough', ao: 'AO', disp: 'Displacement', arm: 'arm' };
      const got = {};
      for (const [k, name] of Object.entries(maps)) {
        const u = f[name]?.['2k']?.jpg?.url || f[name]?.['1k']?.jpg?.url;
        if (!u) continue;
        const p = join(OUT, 'textures', slot, `${k}.jpg`);
        await save(u, p);
        got[k] = p.replace('public/', '');
      }
      manifest.textures[slot] = { id, ...got };
      log('textura', slot, '=>', id, Object.keys(got).join(','));
    } catch (e) { log('error textura', slot, id, e.message); }
  }
}

async function models() {
  const list = await getJson(`${API}/assets?t=models`);
  const used = new Set();
  const wanted = {
    tree: ['tree', 'pine'],
    deadtree: ['dead tree', 'stump', 'log'],
    rock: ['boulder', 'rock'],
    barrel: ['barrel'],
    crate: ['crate', 'box'],
    chair: ['chair'],
    table: ['table'],
    lamp: ['lantern', 'lamp'],
    door: ['door'],
    car: ['car', 'truck']
  };
  for (const [slot, words] of Object.entries(wanted)) {
    const id = pick(list, words, used);
    if (!id) { log('modelo sin coincidencia:', slot); continue; }
    try {
      const f = await getJson(`${API}/files/${id}`);
      const g = f.gltf?.['1k']?.gltf || f.gltf?.['2k']?.gltf;
      if (!g) { log('sin gltf', id); continue; }
      const dir = join(OUT, 'models', slot);
      await save(g.url, join(dir, `${id}.gltf`));
      for (const [rel, inc] of Object.entries(g.include || {})) await save(inc.url, join(dir, rel));
      manifest.models[slot] = { id, file: `assets/models/${slot}/${id}.gltf` };
      log('modelo', slot, '=>', id);
    } catch (e) { log('error modelo', slot, id, e.message); }
  }
}

async function hdris() {
  const list = await getJson(`${API}/assets?t=hdris`);
  const used = new Set();
  for (const [slot, words] of Object.entries({ night: ['night', 'moon', 'dark'], dusk: ['dusk', 'sunset', 'overcast'] })) {
    const id = pick(list, words, used);
    if (!id) { log('hdri sin coincidencia:', slot); continue; }
    try {
      const f = await getJson(`${API}/files/${id}`);
      const u = f.hdri?.['1k']?.hdr?.url || f.hdri?.['2k']?.hdr?.url;
      await save(u, join(OUT, 'hdri', `${slot}.hdr`));
      manifest.hdris[slot] = { id, file: `assets/hdri/${slot}.hdr` };
      log('hdri', slot, '=>', id);
    } catch (e) { log('error hdri', slot, id, e.message); }
  }
}

async function characters() {
  const base = 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf';
  for (const name of ['Soldier.glb', 'Xbot.glb', 'Michelle.glb']) {
    try {
      await save(`${base}/${name}`, join(OUT, 'characters', name));
      manifest.characters[name] = `assets/characters/${name}`;
      log('personaje', name);
    } catch (e) { log('error personaje', name, e.message); }
  }
}

for (const step of [textures, models, hdris, characters]) {
  try { await step(); } catch (e) { log('fallo', step.name, e.message); }
}
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
