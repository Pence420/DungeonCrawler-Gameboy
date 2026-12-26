// Crisp 3x5 bitmap pixel font (uppercase, digits, basic symbols)
// Each glyph is 5 rows of 3-bit numbers (MSB = left pixel)
const GLYPHS_3X5: Record<string, number[]> = {
  '0': [0b111, 0b101, 0b101, 0b101, 0b111],
  '1': [0b010, 0b110, 0b010, 0b010, 0b111],
  '2': [0b111, 0b001, 0b111, 0b100, 0b111],
  '3': [0b111, 0b001, 0b111, 0b001, 0b111],
  '4': [0b101, 0b101, 0b111, 0b001, 0b001],
  '5': [0b111, 0b100, 0b111, 0b001, 0b111],
  '6': [0b111, 0b100, 0b111, 0b101, 0b111],
  '7': [0b111, 0b001, 0b010, 0b010, 0b010],
  '8': [0b111, 0b101, 0b111, 0b101, 0b111],
  '9': [0b111, 0b101, 0b111, 0b001, 0b111],
  A: [0b010, 0b101, 0b111, 0b101, 0b101],
  B: [0b110, 0b101, 0b110, 0b101, 0b110],
  C: [0b111, 0b100, 0b100, 0b100, 0b111],
  D: [0b110, 0b101, 0b101, 0b101, 0b110],
  E: [0b111, 0b100, 0b110, 0b100, 0b111],
  F: [0b111, 0b100, 0b110, 0b100, 0b100],
  G: [0b111, 0b100, 0b101, 0b101, 0b111],
  H: [0b101, 0b101, 0b111, 0b101, 0b101],
  I: [0b111, 0b010, 0b010, 0b010, 0b111],
  J: [0b001, 0b001, 0b001, 0b101, 0b111],
  K: [0b101, 0b101, 0b110, 0b101, 0b101],
  L: [0b100, 0b100, 0b100, 0b100, 0b111],
  M: [0b101, 0b111, 0b111, 0b101, 0b101],
  N: [0b111, 0b101, 0b101, 0b101, 0b101],
  O: [0b111, 0b101, 0b101, 0b101, 0b111],
  P: [0b111, 0b101, 0b111, 0b100, 0b100],
  Q: [0b111, 0b101, 0b101, 0b111, 0b001],
  R: [0b110, 0b101, 0b110, 0b101, 0b101],
  S: [0b111, 0b100, 0b111, 0b001, 0b111],
  T: [0b111, 0b010, 0b010, 0b010, 0b010],
  U: [0b101, 0b101, 0b101, 0b101, 0b111],
  V: [0b101, 0b101, 0b101, 0b101, 0b010],
  W: [0b101, 0b101, 0b111, 0b111, 0b101],
  X: [0b101, 0b101, 0b010, 0b101, 0b101],
  Y: [0b101, 0b101, 0b010, 0b010, 0b010],
  Z: [0b111, 0b001, 0b010, 0b100, 0b111],
  ':': [0b000, 0b010, 0b000, 0b010, 0b000],
  '!': [0b010, 0b010, 0b010, 0b000, 0b010],
  '?': [0b111, 0b001, 0b010, 0b000, 0b010],
  '-': [0b000, 0b000, 0b111, 0b000, 0b000],
  '+': [0b000, 0b010, 0b111, 0b010, 0b000],
  '/': [0b001, 0b001, 0b010, 0b100, 0b100],
  '.': [0b000, 0b000, 0b000, 0b000, 0b010],
  ',': [0b000, 0b000, 0b000, 0b010, 0b100],
  '[': [0b110, 0b100, 0b100, 0b100, 0b110],
  ']': [0b011, 0b001, 0b001, 0b001, 0b011],
  '(': [0b010, 0b100, 0b100, 0b100, 0b010],
  ')': [0b010, 0b001, 0b001, 0b001, 0b010],
  '>': [0b100, 0b010, 0b001, 0b010, 0b100],
  '<': [0b001, 0b010, 0b100, 0b010, 0b001],
  '*': [0b101, 0b010, 0b111, 0b010, 0b101],
  ' ': [0b000, 0b000, 0b000, 0b000, 0b000],
  "'": [0b010, 0b010, 0b000, 0b000, 0b000],
  '·': [0b000, 0b000, 0b010, 0b000, 0b000],
  '_': [0b000, 0b000, 0b000, 0b000, 0b111],
  '=': [0b000, 0b111, 0b000, 0b111, 0b000],
  '&': [0b010, 0b101, 0b010, 0b101, 0b011],
  '%': [0b101, 0b001, 0b010, 0b100, 0b101],
};

// Wider custom 5x7 font only for MOSSCRYPT logo / big headers
export function measurePixelText(text: string, scale = 1): number {
  if (!text.length) return 0;
  return text.length * 4 * scale - scale;
}

export function drawPixelText(
  fb: Uint8Array,
  fbW: number,
  fbH: number,
  text: string,
  x: number,
  y: number,
  color: 0 | 1 | 2 | 3,
  scale = 1,
  shadowColor?: 0 | 1 | 2 | 3,
  align: 'left' | 'center' | 'right' = 'left'
): void {
  const upper = text.toUpperCase();
  const totalW = measurePixelText(upper, scale);
  let startX = Math.floor(x);
  if (align === 'center') startX = Math.floor(x - totalW / 2);
  else if (align === 'right') startX = Math.floor(x - totalW);
  const startY = Math.floor(y);

  const put = (px: number, py: number, c: number) => {
    if (px >= 0 && px < fbW && py >= 0 && py < fbH) {
      fb[py * fbW + px] = c;
    }
  };

  for (let i = 0; i < upper.length; i++) {
    const glyph = GLYPHS_3X5[upper[i]] ?? GLYPHS_3X5[' '];
    const gx = startX + i * 4 * scale;
    for (let r = 0; r < 5; r++) {
      const row = glyph[r];
      for (let c = 0; c < 3; c++) {
        if (row & (1 << (2 - c))) {
          if (shadowColor !== undefined) {
            for (let sy = 0; sy < scale; sy++) {
              for (let sx = 0; sx < scale; sx++) {
                put(gx + c * scale + sx + scale, startY + r * scale + sy + scale, shadowColor);
              }
            }
          }
          for (let sy = 0; sy < scale; sy++) {
            for (let sx = 0; sx < scale; sx++) {
              put(gx + c * scale + sx, startY + r * scale + sy, color);
            }
          }
        }
      }
    }
  }
}

export function drawOutlinedText(
  fb: Uint8Array,
  fbW: number,
  fbH: number,
  text: string,
  x: number,
  y: number,
  color: 0 | 1 | 2 | 3,
  outline: 0 | 1 | 2 | 3,
  scale = 1,
  align: 'left' | 'center' | 'right' = 'left'
): void {
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ];
  for (const [dx, dy] of dirs) {
    drawPixelText(fb, fbW, fbH, text, x + dx, y + dy, outline, scale, undefined, align);
  }
  drawPixelText(fb, fbW, fbH, text, x, y, color, scale, undefined, align);
}
