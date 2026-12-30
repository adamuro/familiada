import { CHAR_WIDTH, glyphDots, textWidth, upper } from './font.ts';

/** Bitmapa tablicy: które krążki są obrócone na żółtą stronę. */
export class Dots {
  readonly data: Uint8Array;
  readonly cols: number;
  readonly rows: number;

  constructor(cols: number, rows: number) {
    this.cols = cols;
    this.rows = rows;
    this.data = new Uint8Array(cols * rows);
  }

  set(x: number, y: number, on = true) {
    if (x >= 0 && x < this.cols && y >= 0 && y < this.rows) this.data[y * this.cols + x] = on ? 1 : 0;
  }

  get(x: number, y: number) {
    return x >= 0 && x < this.cols && y >= 0 && y < this.rows && this.data[y * this.cols + x] === 1;
  }

  text(text: string, x: number, y: number) {
    [...upper(text)].forEach((char, i) => {
      for (const [dx, dy] of glyphDots(char)) this.set(x + i * CHAR_WIDTH + dx, y + dy);
    });
  }

  textRight(text: string, right: number, y: number) {
    this.text(text, right - textWidth(text) + 1, y);
  }

  textCenter(text: string, y: number) {
    this.text(text, Math.round((this.cols - textWidth(text)) / 2), y);
  }

  /** Rząd pojedynczych kropek w miejscu nieodkrytej odpowiedzi. */
  leader(x: number, chars: number, y: number) {
    for (let i = 0; i < chars; i++) {
      this.set(x + i * CHAR_WIDTH + 2, y + 6);
    }
  }

  /** Ukośny krzyżyk błędu. */
  cross(x: number, y: number, width: number, height: number, thickness: number) {
    for (let row = 0; row < height; row++) {
      const start = Math.round((row / (height - 1)) * (width - thickness));
      for (let i = 0; i < thickness; i++) {
        this.set(x + start + i, y + row);
        this.set(x + width - 1 - start - i, y + row);
      }
    }
  }

  bitmap(rows: readonly string[], x: number, y: number) {
    rows.forEach((row, dy) => [...row].forEach((c, dx) => c === '#' && this.set(x + dx, y + dy)));
  }

  /**
   * Duży napis: rasteryzuje zwykły font do kropek i centruje go w poziomie.
   * Zwraca pierwszy wolny wiersz pod napisem.
   */
  headline(text: string, top: number, maxHeight: number, maxWidth = this.cols - 10): number {
    const image = rasterize(upper(text), maxWidth, maxHeight);
    const left = Math.round((this.cols - image.cols) / 2);
    for (let y = 0; y < image.rows; y++) {
      for (let x = 0; x < image.cols; x++) if (image.get(x, y)) this.set(left + x, top + y);
    }
    return top + image.rows;
  }
}

const headlines = new Map<string, Dots>();

function rasterize(text: string, maxWidth: number, maxHeight: number): Dots {
  const key = `${text}|${maxWidth}|${maxHeight}`;
  const cached = headlines.get(key);
  if (cached) return cached;

  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const { canvas } = ctx;
  let result = new Dots(1, 1);
  for (let size = Math.round(maxHeight * 1.5); size >= 7; size--) {
    canvas.width = Math.ceil(size * text.length) + 20;
    canvas.height = size * 2;
    ctx.font = `800 ${size}px "Barlow"`;
    ctx.letterSpacing = '1px';
    ctx.fillText(text, 5, Math.round(size * 1.4));
    const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const lit = (x: number, y: number) => data[(y * width + x) * 4 + 3]! > 115;

    let [x0, y0, x1, y1] = [width, height, -1, -1];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!lit(x, y)) continue;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = y;
      }
    }
    if (x1 < 0) break;
    if (x1 - x0 + 1 > maxWidth || y1 - y0 + 1 > maxHeight) continue;
    result = new Dots(x1 - x0 + 1, y1 - y0 + 1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (lit(x, y)) result.set(x - x0, y - y0);
    break;
  }
  // Póki font się nie wczytał, wynik byłby narysowany zastępczym krojem.
  if (document.fonts.check('800 20px "Barlow"')) headlines.set(key, result);
  return result;
}
