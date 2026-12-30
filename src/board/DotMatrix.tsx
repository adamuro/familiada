import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Dots } from './Dots.ts';

interface Props {
  frame: Dots;
  /** Opóźnienie fali na kolumnę (ms): tablica przerzuca się od lewej do prawej. */
  sweep?: number;
  /** Czas obrotu jednego krążka (ms). */
  flip?: number;
  /** Ile krążków się właśnie obraca, do dźwięku klekotania. */
  onFlip?: (count: number, duration: number) => void;
}

const PHASES = 10;
const JITTER = 45;
/** Poniżej tylu pikseli na krążek rysujemy większy obraz i pomniejszamy go w CSS. */
const MIN_PITCH = 6;

/** Tablica flip-dot: krążki czarne z jednej strony, żółte z drugiej. */
export function DotMatrix({ frame, sweep = 4, flip = 170, onFlip }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine>(null);
  const { cols, rows } = frame;

  useLayoutEffect(() => {
    const e = new Engine(canvas.current!, cols, rows);
    engine.current = e;
    const fit = () => e.resize(box.current!.clientWidth, box.current!.clientHeight, window.devicePixelRatio || 1);
    const observer = new ResizeObserver(fit);
    observer.observe(box.current!);
    fit();
    return () => {
      observer.disconnect();
      e.stop();
    };
  }, [cols, rows]);

  useEffect(() => {
    const changed = engine.current!.show(frame.data, sweep, flip);
    if (changed > 0) onFlip?.(changed, flip + sweep * cols * 0.7);
    // Interesuje nas tylko zmiana obrazu, nie parametrów animacji.
  }, [frame]);

  return (
    <div className="dots" ref={box}>
      <canvas ref={canvas} />
    </div>
  );
}

class Engine {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly canvas: HTMLCanvasElement;
  private readonly cols: number;
  private readonly rows: number;
  private readonly on: Uint8Array;
  private readonly startAt: Float64Array;
  private flip = 170;
  private busyUntil = 0;
  private raf = 0;
  private pitch = 0;
  private sprites = document.createElement('canvas');
  private background = document.createElement('canvas');

  constructor(canvas: HTMLCanvasElement, cols: number, rows: number) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.cols = cols;
    this.rows = rows;
    this.on = new Uint8Array(cols * rows);
    this.startAt = new Float64Array(cols * rows).fill(-Infinity);
  }

  resize(width: number, height: number, dpr: number) {
    const { cols, rows, canvas } = this;
    const fit = Math.min((width * dpr) / cols, (height * dpr) / rows);
    if (fit <= 0) return;
    // Całkowita liczba pikseli na krążek, inaczej na siatce wychodzi mora.
    const pitch = Math.max(MIN_PITCH, Math.floor(fit));
    const cssPitch = (fit < MIN_PITCH ? fit : pitch) / dpr;
    canvas.style.width = `${cssPitch * cols}px`;
    canvas.style.height = `${cssPitch * rows}px`;
    if (pitch !== this.pitch) {
      this.pitch = pitch;
      canvas.width = pitch * cols;
      canvas.height = pitch * rows;
      this.prepare();
    }
    this.draw(performance.now());
  }

  /** Zwraca liczbę krążków, które się obrócą. */
  show(next: Uint8Array, sweep: number, flip: number): number {
    const { on, startAt, cols } = this;
    const now = performance.now();
    let first = cols;
    for (let i = 0; i < on.length; i++) if (on[i] !== next[i]) first = Math.min(first, i % cols);
    let changed = 0;
    for (let i = 0; i < on.length; i++) {
      if (on[i] === next[i]) continue;
      on[i] = next[i]!;
      if (startAt[i]! > now) {
        // Jeszcze nie zdążył ruszyć, więc zostaje na swojej stronie.
        startAt[i] = -Infinity;
        continue;
      }
      changed++;
      startAt[i] = now + ((i % cols) - first) * sweep + Math.random() * JITTER;
      this.busyUntil = Math.max(this.busyUntil, startAt[i]! + flip);
    }
    this.flip = flip;
    if (changed && !this.raf) this.raf = requestAnimationFrame(this.tick);
    return changed;
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private tick = (now: number) => {
    this.draw(now);
    this.raf = now < this.busyUntil ? requestAnimationFrame(this.tick) : 0;
  };

  private draw(now: number) {
    const { ctx, pitch, cols, rows, on, startAt, flip, sprites, background } = this;
    if (!pitch) return;
    ctx.drawImage(background, 0, 0);
    const size = pitch * 2;
    for (let y = 0, i = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++, i++) {
        const t = (now - startAt[i]!) / flip;
        // 0 = czarna strona, 1 = żółta
        const side = t >= 1 ? on[i]! : t <= 0 ? 1 - on[i]! : on[i] ? t : 1 - t;
        if (side === 0) continue;
        const phase = Math.max(1, Math.round(side * PHASES));
        ctx.drawImage(sprites, phase * size, 0, size, size, (x - 0.5) * pitch, (y - 0.5) * pitch, size, size);
      }
    }
  }

  private prepare() {
    const { pitch, cols, rows, sprites, background } = this;
    const size = pitch * 2;
    const r = pitch * 0.43;

    sprites.width = size * (PHASES + 1);
    sprites.height = size;
    const s = sprites.getContext('2d')!;
    for (let phase = 1; phase <= PHASES; phase++) {
      const side = phase / PHASES;
      const cx = phase * size + pitch;
      // Podczas obrotu widać dziurę po krążku, a w niej krążek ustawiony kantem.
      s.fillStyle = '#060607';
      s.beginPath();
      s.arc(cx, pitch, r, 0, Math.PI * 2);
      s.fill();
      const lit = side > 0.5;
      if (lit) {
        const glow = s.createRadialGradient(cx, pitch, r * 0.6, cx, pitch, pitch);
        glow.addColorStop(0, `rgba(232, 238, 60, ${0.3 * side})`);
        glow.addColorStop(1, 'rgba(232, 238, 60, 0)');
        s.fillStyle = glow;
        s.fillRect(phase * size, 0, size, size);
      }
      const face = s.createLinearGradient(cx - r, pitch - r, cx + r, pitch + r);
      face.addColorStop(0, lit ? '#f8fb78' : '#2b2c30');
      face.addColorStop(1, lit ? '#dbe32a' : '#17181a');
      s.fillStyle = face;
      s.beginPath();
      s.ellipse(cx, pitch, r * Math.max(0.12, Math.abs(Math.cos(side * Math.PI))), r, 0, 0, Math.PI * 2);
      s.fill();
    }

    background.width = pitch * cols;
    background.height = pitch * rows;
    const b = background.getContext('2d')!;
    b.fillStyle = '#08080a';
    b.fillRect(0, 0, background.width, background.height);
    const dark = b.createLinearGradient(0, 0, 0, background.height);
    dark.addColorStop(0, '#1f2024');
    dark.addColorStop(1, '#17181b');
    b.fillStyle = dark;
    b.beginPath();
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const cx = (x + 0.5) * pitch;
        const cy = (y + 0.5) * pitch;
        b.moveTo(cx + r, cy);
        b.arc(cx, cy, r, 0, Math.PI * 2);
      }
    }
    b.fill();
  }
}
