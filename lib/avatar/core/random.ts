export class SeededRandom {
  private state: number;
  constructor(seed: string | number) {
    let hash = 2166136261;
    const text = String(seed);
    for (let i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 16777619); }
    this.state = hash >>> 0 || 1;
  }
  next() { let t = this.state += 0x6D2B79F5; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  int(min: number, max: number) { return Math.floor(this.next() * (max - min + 1)) + min; }
  float(min: number, max: number) { return min + (max - min) * this.next(); }
  bool(chance = 0.5) { return this.next() < chance; }
  pick<T>(items: readonly T[]): T { return items[Math.floor(this.next() * items.length)]; }
}
export function childSeed(seed: string, feature: string) { return `${seed}:${feature}`; }
