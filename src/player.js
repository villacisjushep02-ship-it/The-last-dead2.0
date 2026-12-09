import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const AX = new THREE.Vector3(1, 0, 0);
const _q = new THREE.Quaternion();

// Ángulos (rad) sobre el eje X local de cada hueso para la pose agachada.
// En este esqueleto el X local de espina/piernas es el X del mundo invertido (medido del GLB):
// inclinar el torso hacia adelante = X local negativo; flexionar cadera = positivo; rodilla = negativo.
const CROUCH = {
  Spine: -0.2, Spine1: -0.2, Spine2: -0.16,
  Neck: 0.22, Head: 0.2,
  LeftUpLeg: 1.0, RightUpLeg: 1.0,
  LeftLeg: -1.7, RightLeg: -1.7,
  LeftFoot: 0.7, RightFoot: 0.7
};

export class Player {
  constructor() {
    this.group = new THREE.Group();
    this.mixer = null; this.acts = {}; this.current = null;
    this.crouch = 0; this.crouchTarget = 0;
    this.offs = []; this.hips = null; this.hipsRest = 100;
  }
  async load(url) {
    const g = await new Promise((res, rej) => new GLTFLoader().load(url, res, undefined, rej));
    const model = g.scene;
    model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true; o.frustumCulled = false;
        if (o.material) {
          o.material.envMapIntensity = 0.7;
          // ropa gastada: quita el naranja del modelo de ejemplo y lo lleva a gris-oliva
          o.material.onBeforeCompile = (sh) => {
            sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>',
              '#include <map_fragment>\nfloat lum = dot(diffuseColor.rgb, vec3(0.299,0.587,0.114));\ndiffuseColor.rgb = mix(vec3(lum), diffuseColor.rgb, 0.2) * vec3(0.40, 0.44, 0.34);');
          };
          o.material.customProgramCacheKey = () => 'worn-clothes';
          o.material.needsUpdate = true;
        }
      }
    });
    this.group.add(model);
    this.mixer = new THREE.AnimationMixer(model);
    for (const c of g.animations) if (['Idle', 'Walk', 'Run'].includes(c.name)) this.acts[c.name] = this.mixer.clipAction(c);
    this.current = this.acts.Idle; this.current.play();
    this.hips = model.getObjectByName('mixamorigHips');
    if (this.hips) this.hipsRest = this.hips.position.z; // en este rig "arriba" es Z local
    for (const [n, a] of Object.entries(CROUCH)) {
      const b = model.getObjectByName('mixamorig' + n);
      if (b) this.offs.push([b, a]);
    }
  }
  play(name, timeScale = 1) {
    const next = this.acts[name];
    if (!next) return;
    next.timeScale = timeScale;
    if (next === this.current) return;
    next.reset().play();
    next.crossFadeFrom(this.current, 0.25, false);
    this.current = next;
  }
  update(dt) {
    this.crouch += (this.crouchTarget - this.crouch) * Math.min(1, dt * 8);
    if (!this.mixer) return;
    this.mixer.update(dt);
    const c = this.crouch;
    if (c > 0.002) {
      if (this.hips) this.hips.position.z -= this.hipsRest * 0.28 * c;
      for (const [b, a] of this.offs) b.quaternion.multiply(_q.setFromAxisAngle(AX, a * c));
    }
  }
}
