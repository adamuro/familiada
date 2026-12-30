import type { Dots } from './Dots.ts';

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

/** Fajerwerki z krążków. Rysuj je przed napisem, żeby zostały za nim. */
export class Fireworks {
  private sparks: Spark[] = [];
  private rockets: { x: number; y: number; top: number }[] = [];
  private wait = 0;

  step(cols: number, rows: number) {
    if (--this.wait <= 0) {
      this.rockets.push({ x: 8 + Math.random() * (cols - 16), y: rows, top: 8 + Math.random() * rows * 0.45 });
      this.wait = 9 + Math.random() * 16;
    }
    this.rockets = this.rockets.filter((rocket) => {
      rocket.y -= 3.2;
      if (rocket.y > rocket.top) return true;
      const count = 18 + Math.floor(Math.random() * 14);
      const speed = 1.1 + Math.random() * 0.9;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2;
        const v = speed * (i % 2 ? 1 : 0.6);
        this.sparks.push({ x: rocket.x, y: rocket.y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, life: 12 + Math.random() * 9 });
      }
      return false;
    });
    this.sparks = this.sparks.filter((s) => {
      s.x += s.vx;
      s.y += s.vy;
      s.vx *= 0.94;
      s.vy = s.vy * 0.94 + 0.045;
      return --s.life > 0;
    });
  }

  draw(frame: Dots) {
    for (const r of this.rockets) for (let i = 0; i < 3; i++) frame.set(Math.round(r.x), Math.round(r.y) + i);
    for (const s of this.sparks) frame.set(Math.round(s.x), Math.round(s.y));
  }
}
