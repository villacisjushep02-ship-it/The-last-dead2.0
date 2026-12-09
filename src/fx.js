import * as THREE from 'three';

// Temblor de cámara por "trauma" (Perlin-like con senos): trauma^2 controla la amplitud.
export class Shake {
  constructor() { this.tr = 0; this.t = 0; this.pos = new THREE.Vector3(); this.rot = new THREE.Vector3(); }
  add(a) { this.tr = Math.min(1, this.tr + a); }
  update(dt) {
    this.t += dt; this.tr = Math.max(0, this.tr - dt * 1.7);
    const k = this.tr * this.tr, t = this.t * 38;
    this.rot.set(Math.sin(t * 1.3) * 0.022 * k + Math.sin(t * 0.7) * 0.01 * k, Math.sin(t * 1.1 + 2) * 0.02 * k, Math.sin(t * 0.9 + 4) * 0.03 * k);
    this.pos.set(Math.sin(t * 1.7) * 0.05 * k, Math.sin(t * 1.9 + 1) * 0.04 * k, 0);
  }
}

// Trazadoras (líneas aditivas) y partículas de impacto, con piscinas fijas (sin crear objetos por disparo).
export class Fx {
  constructor(scene, glowTex) {
    this.scene = scene;
    this.NT = 8; this.tracers = [];
    const tm = new THREE.LineBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    for (let i = 0; i < this.NT; i++) {
      const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
      const l = new THREE.Line(g, tm.clone()); l.visible = false; l.frustumCulled = false; scene.add(l);
      this.tracers.push({ l, life: 0 });
    }
    this.NP = 160; this.pi = 0;
    this.pos = new Float32Array(this.NP * 3); this.vel = new Float32Array(this.NP * 3); this.life = new Float32Array(this.NP);
    this.col = new Float32Array(this.NP * 3);
    const g = new THREE.BufferGeometry();
    for (let i = 0; i < this.NP; i++) this.pos[i * 3 + 1] = -999;
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.12, map: glowTex, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true }));
    this.pts.frustumCulled = false; scene.add(this.pts);
    this.col.fill(0);
    // marcas de impacto
    this.NH = 24; this.hi = 0; this.holes = [];
    const hm = new THREE.MeshBasicMaterial({ color: 0x0a0806, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const hg = new THREE.CircleGeometry(0.06, 8);
    for (let i = 0; i < this.NH; i++) { const m = new THREE.Mesh(hg, hm); m.visible = false; scene.add(m); this.holes.push(m); }
    this._q = new THREE.Quaternion(); this._z = new THREE.Vector3(0, 0, 1);
  }
  tracer(a, b) {
    const T = this.tracers.find((x) => x.life <= 0) || this.tracers[0];
    const p = T.l.geometry.attributes.position; p.setXYZ(0, a.x, a.y, a.z); p.setXYZ(1, b.x, b.y, b.z); p.needsUpdate = true;
    T.l.visible = true; T.life = 0.06; T.l.material.opacity = 0.9;
  }
  burst(p, n, nrm, kind) {
    const dust = kind === 'ground' || kind === 'rock', wood = kind === 'tree';
    for (let i = 0; i < n; i++) {
      const k = this.pi++ % this.NP, o = k * 3;
      this.pos[o] = p.x; this.pos[o + 1] = p.y; this.pos[o + 2] = p.z;
      const sp = 1.2 + Math.random() * 3.2;
      this.vel[o] = (nrm.x + (Math.random() - 0.5) * 1.2) * sp; this.vel[o + 1] = (nrm.y + Math.random() * 0.8) * sp + 0.8; this.vel[o + 2] = (nrm.z + (Math.random() - 0.5) * 1.2) * sp;
      this.life[k] = 0.45 + Math.random() * 0.35;
      if (wood) { this.col[o] = 0.5; this.col[o + 1] = 0.34; this.col[o + 2] = 0.2; }
      else if (dust) { this.col[o] = 0.42; this.col[o + 1] = 0.38; this.col[o + 2] = 0.32; }
      else { this.col[o] = 1; this.col[o + 1] = 0.8; this.col[o + 2] = 0.45; }
    }
  }
  hole(p, nrm) {
    const h = this.holes[this.hi++ % this.NH];
    h.position.copy(p).addScaledVector(nrm, 0.02); h.quaternion.setFromUnitVectors(this._z, nrm); h.visible = true;
  }
  update(dt) {
    for (const T of this.tracers) if (T.life > 0) { T.life -= dt; T.l.material.opacity = Math.max(0, T.life / 0.06) * 0.9; if (T.life <= 0) T.l.visible = false; }
    for (let k = 0; k < this.NP; k++) {
      if (this.life[k] <= 0) continue;
      this.life[k] -= dt; const o = k * 3;
      this.vel[o + 1] -= 9 * dt;
      this.pos[o] += this.vel[o] * dt; this.pos[o + 1] += this.vel[o + 1] * dt; this.pos[o + 2] += this.vel[o + 2] * dt;
      const f = Math.max(0, this.life[k] * 2); this.col[o] *= 0.94 + f * 0.0; this.col[o + 1] *= 0.94; this.col[o + 2] *= 0.94;
      if (this.life[k] <= 0) { this.pos[o + 1] = -999; this.col[o] = this.col[o + 1] = this.col[o + 2] = 0; }
    }
    this.pts.geometry.attributes.position.needsUpdate = true; this.pts.geometry.attributes.color.needsUpdate = true;
  }
}
