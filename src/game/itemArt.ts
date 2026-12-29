import { isWeapon, type Item } from './inventory';
import { candlelight } from './candlelight';
import type { Sprite } from './textures';

// Inventory plates are drawn at 32px. Each part has its own facets, lit from
// the upper left. Indices refer to the same materials as the first-person view.
type Point = [number, number];
const steel = [5, 7, 9, 11],
  gold = [13, 15, 16, 17],
  hide = [12, 13, 14, 15];
const ice = [5, 24, 25, 26],
  ruby = [18, 19, 20, 21],
  violet = [5, 27, 28, 29];
const fire = [19, 21, 22, 23];

function plate(id: Item): Sprite {
  const pixels = new Int8Array(1024).fill(-1);
  function dot(x: number, y: number, c: number) {
    if (x >= 0 && y >= 0 && x < 32 && y < 32) pixels[y * 32 + x] = c;
  }
  function line(c: number, x: number, y: number, u: number, v: number) {
    const n = Math.max(1, Math.abs(u - x), Math.abs(v - y));
    for (let i = 0; i <= n; i++) dot(Math.round(x + ((u - x) * i) / n), Math.round(y + ((v - y) * i) / n), c);
  }
  function poly(c: number, ...pts: Point[]) {
    for (let y = 0; y < 32; y++) {
      const edges: number[] = [];
      pts.forEach(([x1, y1], i) => {
        const [x2, y2] = pts[(i + 1) % pts.length];
        if (y1 > y !== y2 > y) edges.push(x1 + ((x2 - x1) * (y - y1)) / (y2 - y1));
      });
      edges.sort((a, b) => a - b);
      for (let i = 0; i < edges.length; i += 2)
        for (let x = Math.ceil(edges[i]); x <= edges[i + 1]; x++) dot(x, y, c);
    }
    pts.forEach(([x, y], i) => line(c, x, y, ...pts[(i + 1) % pts.length]));
  }
  function oval(c: number, x: number, y: number, w: number, h = w) {
    for (let j = -h; j <= h; j++) {
      const d = Math.round(w * Math.sqrt(1 - (j * j) / (h * h)));
      line(c, x - d, y + j, x + d, y + j);
    }
  }
  function jewel(x: number, y: number, r: number, m: number[]) {
    poly(m[0], [x, y - r - 1], [x + r + 1, y], [x, y + r + 1], [x - r - 1, y]);
    poly(m[1], [x, y - r], [x + r, y], [x, y + r], [x - r, y]);
    poly(m[2], [x, y - r], [x + 1, y], [x, y + r - 1], [x - r, y]);
    line(m[3], x - r + 1, y, x, y - r + 1);
    dot(x - 1, y - 1, 11);
  }
  function stud(x: number, y: number) {
    oval(12, x, y, 1);
    dot(x, y, 16);
    dot(x, y - 1, 17);
  }
  function trim(x: number, y: number, w: number) {
    line(12, x - w, y + 1, x + w, y + 1);
    line(15, x - w, y, x + w, y);
    line(17, x - w, y, x - 1, y);
    dot(x - w + 1, y, 11);
  }
  function flame(x: number, y: number, m: number[]) {
    poly(
      m[1],
      [x - 2, y],
      [x - 5, y - 5],
      [x - 4, y - 10],
      [x - 2, y - 7],
      [x + 1, y - 14],
      [x + 3, y - 10],
      [x + 3, y - 6],
      [x + 5, y - 8],
      [x + 4, y - 3],
      [x + 2, y],
    );
    poly(m[2], [x - 1, y], [x - 3, y - 5], [x - 1, y - 4], [x + 1, y - 10], [x + 3, y - 4], [x + 1, y]);
    line(m[3], x, y - 1, x + 1, y - 5);
    dot(x - 4, y - 13, m[2]);
    dot(x + 5, y - 12, m[3]);
  }
  if (isWeapon(id) || id === 'torchblade') {
    const pole = ['axe', 'frostaxe', 'staff', 'spear', 'mace'].includes(id);
    const m =
      id === 'voidblade'
        ? violet
        : id === 'frostaxe'
          ? ice
          : id === 'sunblade'
            ? gold
            : id === 'bloodfang'
              ? ruby
              : id === 'torchblade'
                ? fire
                : steel;
    const tip = pole ? 24 : 11;
    // Bound grip and pommel
    for (let i = -2; i <= 2; i++) line([15, 17, 14, 13, 12][i + 2], 4, 27 + i, tip, 31 - tip + i);
    for (let i = 5; i <= tip; i += 3) line(12, i - 1, 30 - i, i + 1, 32 - i);
    jewel(4, 27, 2, pole ? steel : gold);
    if (id === 'axe' || id === 'frostaxe') {
      const frost = id === 'frostaxe';
      poly(
        m[1],
        [10, 4],
        [18, 7],
        [25, 6],
        [24, 12],
        [28, 17],
        [30, 22],
        [25, 29],
        [20, 20],
        [17, 13],
        [9, 12],
        [3, 7],
      );
      poly(m[2], [3, 7], [10, 4], [17, 7], [20, 10], [11, 10], [12, 16], [7, 13]);
      poly(m[0], [17, 9], [24, 12], [27, 21], [24, 24], [21, 16], [14, 12]);
      poly(m[2], [19, 14], [24, 15], [30, 21], [26, 28], [23, 29], [24, 23]);
      line(m[3], 3, 7, 11, 15);
      line(m[3], 29, 21, 24, 29);
      if (frost) {
        poly(25, [8, 3], [15, 5], [20, 2], [18, 8], [11, 9]);
        poly(26, [22, 15], [29, 12], [27, 18], [30, 19], [26, 22]);
        line(11, 9, 3, 15, 5);
        line(11, 26, 15, 24, 20);
      } else {
        poly(14, [20, 10], [26, 11], [26, 17], [23, 13]);
        line(10, 10, 5, 14, 6);
      }
      line(frost ? 26 : 11, 9, 5, 15, 8);
      line(frost ? 24 : 6, 6, 8, 12, 11);
      line(frost ? 11 : 9, 25, 18, 28, 21);
      line(14, 13, 16, 16, 19);
      line(17, 14, 15, 17, 18);
      jewel(20, 11, 3, gold);
    } else if (id === 'mace') {
      for (const [dx, dy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 0],
      ]) {
        poly(
          8,
          [20 + dx * 5 - dy * 3, 11 + dy * 5 + dx * 3],
          [20 + dx * 10, 11 + dy * 10],
          [20 + dx * 5 + dy * 3, 11 + dy * 5 - dx * 3],
        );
        line(11, 20 + dx * 6, 11 + dy * 6, 20 + dx * 10, 11 + dy * 10);
      }
      oval(5, 20, 11, 7);
      oval(8, 19, 10, 6);
      oval(6, 21, 12, 5);
      line(11, 13, 9, 17, 5);
      jewel(20, 11, 4, gold);
    } else if (id === 'staff') {
      oval(13, 21, 10, 9);
      oval(16, 21, 9, 8);
      oval(-1, 21, 8, 7);
      line(17, 13, 8, 17, 3);
      line(17, 26, 15, 29, 10);
      jewel(21, 9, 5, violet);
      jewel(14, 17, 3, gold);
      line(11, 13, 3, 13, 7);
      line(11, 11, 5, 15, 5);
    } else if (id === 'spear') {
      poly(6, [15, 15], [18, 7], [30, 1], [24, 13], [16, 16]);
      poly(10, [15, 15], [18, 7], [30, 1]);
      line(11, 18, 7, 30, 1);
      line(8, 17, 15, 30, 1);
      line(16, 13, 15, 16, 18);
      line(17, 14, 14, 17, 17);
      poly(20, [13, 15], [7, 14], [2, 18], [8, 17], [9, 19]);
    } else if (id === 'cleaver') {
      poly(6, [9, 19], [21, 2], [29, 9], [28, 15], [16, 24]);
      poly(9, [10, 19], [21, 2], [26, 7], [14, 21]);
      line(11, 9, 19, 21, 2);
      line(10, 16, 24, 28, 15);
      oval(4, 21, 7, 2);
      dot(21, 7, -1);
      line(5, 15, 19, 23, 11);
      line(19, 21, 20, 21, 17);
      dot(20, 18, 20);
      dot(23, 16, 19);
      line(16, 7, 17, 15, 25);
      line(13, 7, 18, 15, 26);
      stud(12, 22);
    } else {
      const wide = id === 'greatsword';
      const w = wide ? 5 : id === 'knife' ? 2 : 3;
      const end = id === 'knife' ? 23 : 29;
      const bend = id === 'bloodfang' ? 4 : 0;
      const top: Point = [end - bend, 31 - end];
      const edge: Point = [end - 6 - w, 31 - end + 6 - w];
      const back: Point = [end - 6 + w, 31 - end + 6 + w];
      poly(m[1], [11 - w, 20 - w], edge, top, back, [11 + w, 20 + w]);
      poly(m[2], [11 - w, 20 - w], edge, top, [end - 6, 31 - end + 6], [11, 20]);
      line(m[3], 11 - w, 20 - w, ...edge);
      line(11, ...edge, ...top);
      line(m[0], 13, 18, end - 6, 31 - end + 6);
      line(m[3], 14, 16, 18, 12);
      for (let i = 14; i < end - 5; i += 4) dot(i, 31 - i, id === 'sunblade' ? 11 : 16);
      if (id === 'greatsword' || id === 'shortsword' || id === 'knife') {
        line(8, 12 + w, 19 + w, end - 6 + w, 31 - end + 6 + w);
        line(6, 14 + w, 16 + w, end - 6 + w, 30 - end + 6 + w);
        line(11, 14 - w, 17 - w, 16, 14);
        line(10, 16, 14, 16 + w, 14 + w);
        if (wide) {
          line(6, 11, 15, 17, 9);
          line(17, 13, 17, 16, 14);
        }
      }
      if (id === 'bloodfang') for (let i = 14; i < 22; i += 4) poly(21, [i, 30 - i], [i - 4, 30 - i], [i, 28 - i]);
      if (id === 'sunblade' || id === 'voidblade') {
        for (let i = 15; i < 25; i += 4) jewel(i, 31 - i, 1, m);
        line(m[3], 9, 16, 8, 10);
        line(m[2], 15, 22, 21, 23);
      }
      if (id === 'torchblade') flame(21, 18, fire);
      const g = id === 'knife' ? 4 : wide ? 8 : 6;
      for (let i = -1; i <= 2; i++) line([17, 16, 14, 12][i + 1], 10 - g, 21 - g + i, 10 + g, 21 + g + i);
      stud(10 - g, 21 - g);
      stud(10 + g, 21 + g);
      jewel(11, 20, 3, m === steel ? ice : m === gold ? ruby : m);
    }
  } else if (['potion', 'bile', 'tonic', 'mystery'].includes(id)) {
    const m = id === 'potion' ? ruby : id === 'bile' ? steel : id === 'tonic' ? ice : violet;
    const width = id === 'bile' ? 6 : id === 'potion' ? 10 : 11;
    for (let y = 6; y <= 29; y++) {
      const w =
        y < 11
          ? 4
          : id === 'tonic'
            ? Math.min(12, 4 + Math.floor((y - 10) / 2))
            : id === 'mystery'
              ? Math.min(10, 4 + 2 * (y - 10), 31 - y + 4)
              : Math.round(width * Math.sqrt(Math.max(0, 1 - ((y - 20) / 10) ** 2)));
      for (let dx = -w; dx <= w; dx++) {
        const r = Math.abs(dx);
        let c = r === w ? (dx < 0 ? 10 : 7) : r === w - 1 ? 5 : y < 16 ? 4 : m[dx < -2 ? 2 : dx > 3 ? 0 : 1];
        if (y === 16 && r < w - 1) c = m[3];
        if (y > 25 && r < w - 1) c = m[2];
        if (dx === 2 - w && y > 11 && y < 20) c = 11;
        dot(16 + dx, y, c);
      }
    }
    poly(14, [12, 2], [20, 2], [19, 8], [13, 8]);
    line(16, 13, 2, 19, 2);
    line(13, 17, 3, 17, 5);
    trim(16, 6, 6);
    trim(16, 9, 5);
    if (id === 'mystery') {
      line(16, 7, 14, 24, 25);
      line(15, 7, 25, 24, 14);
      jewel(16, 20, 4, gold);
    } else if (id === 'potion') {
      for (let i = -1; i <= 1; i++) {
        line(17, 17 + i, 19, 17 + i, 25);
        line(17, 14, 22 + i, 20, 22 + i);
      }
    } else if (id === 'tonic') jewel(16, 22, 4, ice);
    else line(11, 14, 19, 14, 24);
    dot(17, 14, 10);
    dot(19, 12, 8);
    const bottom = id === 'tonic' ? 12 : id === 'mystery' ? 6 : id === 'potion' ? 4 : 3;
    line(7, 16 - bottom, 29, 16 + bottom, 29);
    line(10, 16 - bottom, 29, 15, 29);
    line(8, 13, 8, 13, 11);
    dot(14, 3, 17);
    dot(19, 4, 12);
    if (id === 'potion') {
      line(21, 10, 25, 13, 27);
      dot(11, 25, 23);
      dot(22, 18, 21);
    }
    if (id === 'tonic') {
      line(11, 7, 27, 10, 20);
      line(25, 22, 20, 25, 27);
    }
  } else if (id === 'broth') {
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 8; j++) dot(10 + i * 6 + Math.round(Math.sin(j)), 5 + j, 8 + (j % 3));
    oval(14, 16, 17, 13, 9);
    oval(13, 18, 18, 10, 8);
    trim(16, 26, 7);
    oval(17, 16, 16, 14, 4);
    oval(12, 16, 16, 12, 3);
    oval(21, 16, 16, 11, 2);
    line(23, 7, 16, 12, 15);
    line(15, 20, 16, 29, 8);
    line(17, 20, 15, 29, 7);
  } else if (id === 'salt') {
    poly(14, [6, 4], [15, 7], [23, 4], [20, 12], [27, 23], [24, 28], [6, 28], [4, 23], [12, 11]);
    poly(15, [5, 24], [12, 13], [15, 14], [10, 26]);
    poly(13, [18, 13], [27, 23], [24, 28], [10, 28], [21, 24]);
    trim(16, 11, 6);
    jewel(16, 21, 4, steel);
    jewel(25, 27, 3, steel);
    jewel(29, 25, 2, ice);
  } else if (id === 'grimoire') {
    poly(13, [5, 6], [23, 2], [27, 23], [10, 29], [6, 26]);
    poly(9, [8, 23], [25, 19], [26, 25], [10, 28]);
    line(11, 10, 26, 25, 23);
    poly(27, [4, 5], [23, 2], [26, 21], [7, 25]);
    line(16, 5, 5, 22, 2);
    line(15, 6, 6, 9, 24);
    line(15, 7, 24, 26, 20);
    jewel(16, 13, 6, gold);
    jewel(16, 13, 4, violet);
    line(20, 20, 24, 21, 29);
    line(19, 21, 24, 22, 29);
  } else if (id === 'dagger') {
    for (const d of [-1, 1]) {
      const x = 16 - 10 * d;
      line(16, x, 26, 16, 16);
      line(14, x, 27, 16, 17);
      poly(7, [16 - 6 * d, 18], [16 + 12 * d, 3], [16 - 2 * d, 22]);
      line(11, 16 - 6 * d, 18, 16 + 12 * d, 3);
      line(15, 16 - 8 * d, 16, 16, 24);
      jewel(16 - 4 * d, 20, 2, ruby);
    }
  } else if (id === 'buckler' || id === 'tower' || id === 'compass' || id === 'aegis_rune') {
    const round = id === 'buckler' || id === 'compass';
    const m = id === 'aegis_rune' ? violet : id === 'tower' ? ice : hide;
    if (round) {
      oval(7, 16, 16, 13);
      oval(16, 15, 15, 12);
      oval(17, 15, 15, 11);
      oval(5, 16, 16, 11);
      oval(m[1], 16, 16, 10);
    } else {
      poly(15, [4, 6], [16, 2], [28, 6], [26, 21], [16, 30], [6, 21]);
      poly(17, [4, 6], [16, 2], [16, 28], [6, 20]);
      poly(m[0], [6, 7], [16, 5], [26, 7], [24, 20], [16, 27], [8, 20]);
      poly(m[1], [7, 8], [16, 5], [16, 25], [9, 19]);
    }
    for (const d of [-1, 1]) for (const h of [-1, 1]) stud(16 + d * 8, 16 + h * 8);
    if (id === 'compass') {
      line(16, 7, 16, 25, 16);
      line(16, 16, 7, 16, 25);
      poly(20, [12, 15], [22, 6], [19, 18]);
      poly(11, [12, 15], [10, 26], [19, 18]);
      stud(16, 16);
    } else if (id === 'buckler') {
      for (let x = 10; x <= 22; x += 6) line(12, x, 9, x, 23);
      oval(4, 16, 16, 7);
      oval(7, 16, 16, 6);
      oval(9, 15, 15, 4);
      oval(11, 14, 14, 2);
    } else {
      line(16, 16, 6, 16, 24);
      line(17, 9, 13, 23, 13);
      jewel(16, 13, 5, id === 'tower' ? steel : ruby);
      if (id === 'aegis_rune')
        for (const d of [-1, 1]) poly(29, [16 + 9 * d, 15], [16 + 14 * d, 4], [16 + 11 * d, 19]);
    }
  } else if (['leather', 'ironplate', 'shadowcloak', 'tunic', 'dragonscale'].includes(id)) {
    const m =
      id === 'leather'
        ? hide
        : id === 'ironplate'
          ? steel
          : id === 'shadowcloak'
            ? violet
            : id === 'dragonscale'
              ? ruby
              : ice;
    if (id === 'shadowcloak') {
      poly(
        27,
        [2, 29],
        [6, 12],
        [11, 4],
        [18, 2],
        [25, 10],
        [29, 28],
        [21, 24],
        [19, 30],
        [13, 26],
        [9, 29],
        [8, 25],
      );
      poly(28, [3, 27], [7, 11], [11, 5], [9, 15]);
      line(29, 8, 9, 14, 3);
      poly(0, [10, 13], [16, 6], [22, 13], [17, 16], [12, 15]);
      for (const x of [11, 16, 21]) line(5, 16, 15, x, 25);
      jewel(16, 16, 3, gold);
    } else {
      for (const d of [-1, 1]) {
        const pt = (x: number, y: number): Point => [16 + d * x, y];
        poly(m[1], pt(0, 8), pt(6, 4), pt(13, 7), pt(15, 14), pt(9, 16), pt(8, 26), pt(0, 29));
        poly(m[2], pt(0, 10), pt(7, 7), pt(8, 14), pt(0, 18));
        poly(m[0], pt(0, 17), pt(9, 14), pt(8, 25), pt(0, 27));
        if (id === 'dragonscale') poly(16, pt(6, 8), pt(14, 1), pt(12, 12));
        line(m[3], ...pt(6, 4), ...pt(13, 7));
        line(m[0], ...pt(6, 5), ...pt(10, 16));
        line(m[3], ...pt(0, 16), ...pt(7, 13));
        if (id === 'ironplate' || id === 'dragonscale')
          for (let h = 17; h <= 23; h += 3) line(m[2], ...pt(0, h + 2), ...pt(7, h));
        stud(...pt(12, 10));
      }
      if (id === 'leather') {
        line(15, 8, 14, 15, 17);
        line(15, 16, 17, 23, 14);
        line(14, 9, 19, 21, 19);
        for (let i = 0; i < 4; i++) line(i === 1 ? 16 : i === 2 ? 14 : 12, 8 + i, 6, 22 + i, 24);
        jewel(15, 13, 2, gold);
      }
      if (id === 'tunic') for (let i = 0; i < 3; i++) line(10, 13, 10 + 3 * i, 18, 12 + 3 * i);
      trim(16, 24, 9);
      jewel(16, 24, 2, id === 'dragonscale' ? fire : gold);
      if (id === 'dragonscale') jewel(16, 13, 4, gold);
    }
  } else if (['reed', 'rivet', 'thorn', 'spur', 'ember_ring'].includes(id)) {
    const m = id === 'thorn' ? ruby : id === 'rivet' ? steel : gold;
    oval(m[0], 16, 19, 12, 10);
    oval(m[2], 15, 18, 11, 10);
    oval(m[3], 14, 17, 10, 9);
    oval(m[1], 16, 19, 10, 8);
    oval(-1, 16, 19, 8, 6);
    if (id === 'ember_ring') flame(16, 15, fire);
    else if (id === 'rivet')
      for (let i = 0; i < 8; i++)
        stud(Math.round(16 + 10 * Math.cos((i * Math.PI) / 4)), Math.round(19 + 8 * Math.sin((i * Math.PI) / 4)));
    else if (id === 'reed') {
      poly(25, [8, 11], [9, 4], [16, 10], [23, 4], [23, 10], [16, 13]);
      jewel(16, 10, 3, ice);
    } else {
      for (const d of [-1, 1]) {
        poly(m[2], [16 + 7 * d, 10], [16 + 12 * d, 2], [16 + 10 * d, 14]);
        if (id === 'thorn') poly(20, [16 + 10 * d, 15], [16 + 15 * d, 12], [16 + 11 * d, 21]);
      }
      jewel(16, 10, 5, id === 'thorn' ? ruby : steel);
    }
  } else if (id === 'lantern') {
    oval(15, 16, 7, 5);
    oval(-1, 16, 7, 3);
    poly(14, [5, 11], [16, 5], [27, 11]);
    trim(16, 11, 11);
    for (const x of [8, 23]) {
      line(15, x, 12, x, 26);
      line(17, x + 1, 12, x + 1, 26);
    }
    flame(16, 26, fire);
    trim(16, 26, 11);
    trim(16, 28, 8);
  } else if (id === 'fang') {
    poly(8, [7, 6], [25, 4], [23, 17], [17, 25], [6, 30], [12, 20], [12, 14]);
    poly(11, [8, 7], [16, 10], [15, 20], [6, 30], [12, 18]);
    trim(16, 7, 10);
    trim(16, 5, 9);
    jewel(16, 7, 4, ruby);
    line(20, 18, 17, 17, 23);
  } else {
    for (const d of [-1, 1])
      for (let i = 0; i < 11; i++) {
        const x = 16 + (11 - i) * d;
        dot(x, i + 2, i % 2 ? 15 : 17);
        dot(x, i + 3, 13);
      }
    if (id === 'bell') {
      oval(16, 16, 27, 3);
      poly(14, [5, 25], [9, 21], [11, 13], [16, 10], [21, 13], [23, 21], [27, 25]);
      poly(16, [8, 23], [12, 13], [16, 12], [14, 22]);
      trim(16, 24, 11);
      jewel(16, 12, 2, steel);
    } else if (id === 'chalice') {
      trim(16, 27, 6);
      line(16, 16, 21, 16, 26);
      poly(15, [6, 12], [26, 12], [22, 20], [16, 23], [10, 20]);
      trim(16, 12, 10);
      jewel(16, 17, 4, ruby);
    } else {
      jewel(16, 19, 10, gold);
      if (id === 'wisp') {
        jewel(16, 19, 8, violet);
        flame(16, 24, ice);
      } else {
        jewel(16, 19, 8, ice);
        line(11, 11, 14, 15, 14);
        line(11, 13, 12, 13, 16);
      }
    }
  }
  return { w: 32, h: 32, data: pixels };
}

const cache = new Map<string, Sprite>();
export function itemArt(id: Item, small: boolean, color: boolean): Sprite {
  const key = id + (small ? ':slot' : ':detail') + (color ? ':lit' : ':mono');
  const cached = cache.get(key);
  if (cached) return cached;
  const src = small ? itemArt(id, false, true) : color ? plate(id) : itemArt(id, false, true);
  const size = small ? 16 : 32;
  const data = new Int8Array(size * size).fill(-1);
  for (let i = 0; i < data.length; i++) {
    const k = small ? (i % 16) * 2 + Math.floor(i / 16) * 64 : i;
    let c = src.data[k];
    // Preserve thin chains and sharp highlights at half size.
    if (small)
      for (const offset of [1, 32, 33]) {
        const candidate = src.data[k + offset];
        if (candidate >= 0 && (c < 0 || candlelight[candidate][1] > candlelight[c][1] + 64)) c = candidate;
      }
    if (c >= 0 && !color) {
      const [r, g, b] = candlelight[c];
      const luma = (r + 2 * g + b) / 4;
      c = c === 0 ? 0 : luma > 185 ? 3 : luma > 85 ? 2 : 1;
    }
    data[i] = c;
  }
  const result = { w: size, h: size, data };
  cache.set(key, result);
  return result;
}
