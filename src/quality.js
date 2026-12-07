// Calidad adaptable para celulares de gama media.
// Idea (igual que en consolas): presupuesto fijo de frame; si no se cumple, se baja resolución primero
// y luego efectos caros (pasto, sombras).
export const TIERS = {
  low:  { prMax: 1.0,  shadow: 512,  shadowRange: 15, grass: 0,  lod0: 20, aniso: 2, spores: 30,  trees: 0.6 },
  mid:  { prMax: 1.25, shadow: 1024, shadowRange: 19, grass: 22, lod0: 28, aniso: 4, spores: 70,  trees: 0.85 },
  high: { prMax: 1.75, shadow: 2048, shadowRange: 24, grass: 32, lod0: 36, aniso: 8, spores: 110, trees: 1.0 }
};

export function detectTier() {
  const cores = navigator.hardwareConcurrency || 6;
  const mem = navigator.deviceMemory || 4;
  if (cores <= 4 || mem <= 3) return 'low';
  if (cores >= 8 && mem >= 8) return 'high';
  return 'mid';
}

export class Adaptive {
  constructor(renderer, tierName, onLevel) {
    this.renderer = renderer;
    this.tier = TIERS[tierName];
    this.min = 0.5;
    this.pr = Math.min(window.devicePixelRatio, this.tier.prMax) * 0.9;
    this.ema = 16.7;
    this.cool = 3;       // segundos de gracia al arrancar (compilación de shaders)
    this.level = 0;      // 0 todo, 1 sin pasto, 2 sin sombras
    this.onLevel = onLevel;
    this.locked = false;
    this.apply();
  }
  apply() {
    this.renderer.setPixelRatio(this.pr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }
  setTier(name) {
    this.tier = TIERS[name];
    this.pr = Math.min(window.devicePixelRatio, this.tier.prMax) * 0.9;
    this.level = 0; this.onLevel(0); this.apply();
  }
  tick(dt) {
    this.ema += (dt * 1000 - this.ema) * 0.07;
    this.cool -= dt;
    if (this.locked || this.cool > 0) return;
    const max = Math.min(window.devicePixelRatio, this.tier.prMax);
    if (this.ema > 24) {
      if (this.pr > this.min + 0.01) { this.pr = Math.max(this.min, this.pr - 0.1); this.cool = 1.2; this.apply(); }
      else if (this.level < 2) { this.level++; this.onLevel(this.level); this.cool = 3; }
    } else if (this.ema < 18.4 && this.pr < max - 0.01) {
      this.pr = Math.min(max, this.pr + 0.05); this.cool = 4; this.apply();
    }
  }
}
