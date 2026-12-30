import { grain } from './candlelight';

// Each material has eight values from deepest occlusion to rim light.
// Store material and value together so torch light works on cached frames.
export const iron = 0,
  bone = 8,
  brass = 16,
  blood = 24,
  moss = 32,
  ice = 40,
  veil = 48,
  leather = 56,
  dusk = 64;
export const ember = 72,
  flame = 73,
  white = 74,
  frost = 75,
  violet = 76;
// prettier-ignore
const colors = [
  0, 4, 5, 6, 7, 8, 9, 10,               // iron
  0, 12, 75, 81, 86, 91, 95, 11,         // bone
  0, 12, 13, 14, 15, 16, 17, 31,         // brass
  0, 18, 202, 19, 215, 20, 21, 22,       // blood
  0, 166, 171, 176, 181, 186, 191, 10,   // moss
  0, 230, 236, 241, 246, 252, 25, 26,    // ice
  0, 4, 40, 45, 49, 54, 59, 63,          // veil
  0, 12, 13, 108, 113, 119, 124, 17,     // leather
  0, 4, 5, 27, 7, 28, 9, 29,             // dusk
  21, 22, 31, 26, 29,                     // emissive
];
export function monsterInk(pixel: number, lit: boolean, light = 1, burning = false, frozen = false) {
  if (pixel >= ember) return lit ? colors[pixel] : 3;
  const value = pixel & 7;
  if (!value) return 0;
  const shade = Math.min(7, Math.max(1, Math.round(value * (0.45 + light * 0.55))));
  if (!lit) return Math.floor(shade / 2);
  const material = frozen ? ice : burning ? blood : pixel - value;
  return colors[material + shade];
}

export function raster() {
  const data = new Int8Array(64 * 64).fill(-1);
  function dot(c: number, x: number, y: number) {
    x = Math.round(x);
    y = Math.round(y);
    if (x >= 0 && x < 64 && y >= 0 && y < 64) data[y * 64 + x] = c;
  }
  function line(c: number, ...points: number[]) {
    for (let i = 2; i < points.length; i += 2) {
      const x = points[i - 2],
        y = points[i - 1],
        dx = points[i] - x,
        dy = points[i + 1] - y;
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
      for (let j = 0; j <= steps; j++) dot(c, x + (dx * j) / steps, y + (dy * j) / steps);
    }
  }
  function oval(c: number, x: number, y: number, w: number, h = w, volume = false) {
    for (let j = -h; j <= h; j++)
      for (let i = -w; i <= w; i++) {
        const u = i / w,
          v = j / h,
          r = u * u + v * v;
        if (r > 1.04) continue;
        const shade = 3 + 2 * Math.sqrt(Math.max(0, 1 - r)) - 2 * u - 2.4 * v + grain(i, j) * 1.4 - 1;
        dot(volume ? (r > 0.91 ? 0 : c + Math.min(7, Math.max(1, Math.floor(shade)))) : c, x + i, y + j);
      }
  }
  const bulb = (m: number, x: number, y: number, w: number, h = w) => oval(m, x, y, w, h, true);
  // Scanline fills for angular plates, folds, horns and shards.
  function poly(c: number, ...p: number[]) {
    const ys = p.filter((_, i) => i % 2);
    for (let y = Math.ceil(Math.min(...ys)); y <= Math.max(...ys); y++) {
      const hits: number[] = [];
      for (let i = 0; i < p.length; i += 2) {
        const k = (i + 2) % p.length;
        if (p[i + 1] > y !== p[k + 1] > y)
          hits.push(p[i] + ((y - p[i + 1]) * (p[k] - p[i])) / (p[k + 1] - p[i + 1]));
      }
      hits.sort((a, b) => a - b);
      for (let j = 0; j < hits.length; j += 2) for (let x = Math.ceil(hits[j]); x < hits[j + 1]; x++) dot(c, x, y);
    }
    line(c, ...p, p[0], p[1]);
  }
  function limb(m: number, r: number, ...p: number[]) {
    for (let w = r; w >= 0; w--) {
      const col = w === r ? 0 : m + Math.round(2 + 3 * (1 - w / r));
      const offset = w === 0 && r >= 2 ? -1 : 0;
      for (let i = -w; i <= w; i++)
        for (let j = -w; j <= w; j++)
          if (i * i + j * j <= w * w) line(col, ...p.map((v, k) => v + (k % 2 ? j : i) + offset));
    }
  }
  function spike(m: number, x: number, y: number, tx: number, ty: number, w: number) {
    const dx = tx - x,
      dy = ty - y,
      length = Math.hypot(dx, dy) || 1;
    const a = Math.round((dy * w) / length),
      b = Math.round((-dx * w) / length);
    poly(m + 2, x - a, y - b, tx, ty, x + a, y + b);
    poly(m + 4, x - a, y - b, tx, ty, x, y);
    line(m + 6, x - a, y - b, tx, ty);
    line(0, x + a, y + b, tx, ty);
    dot(m + 7, tx, ty);
  }
  function ring(c: number, x: number, y: number, r: number) {
    for (let i = 0; i < r * 8; i++)
      dot(c, x + Math.sin((i * Math.PI) / (r * 4)) * r, y + Math.cos((i * Math.PI) / (r * 4)) * r);
  }
  return { data, dot, line, oval, bulb, poly, limb, spike, ring };
}
