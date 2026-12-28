import { TEX_SIZE, TileType } from './types';

/** Sprite bitmap using 4 palette shades (0..3) and -1 for transparent */
export interface Sprite {
  w: number;
  h: number;
  data: Int8Array;
}

function parseAsciiSprite(rows: string[]): Sprite {
  const h = rows.length;
  const w = rows[0].length;
  const data = new Int8Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = rows[y];
    for (let x = 0; x < w; x++) {
      const ch = row[x] ?? '.';
      if (ch === '.' || ch === ' ') data[y * w + x] = -1;
      else if (ch === '0' || ch === '#') data[y * w + x] = 0;
      else if (ch === '1' || ch === '=') data[y * w + x] = 1;
      else if (ch === '2' || ch === '+') data[y * w + x] = 2;
      else if (ch === '3' || ch === '@') data[y * w + x] = 3;
      else data[y * w + x] = -1;
    }
  }
  return { w, h, data };
}

// Build ragged silhouettes from a hand-drawn half, with an alternate pose
// that changes the arms and hem independently of the floating animation.
function shroud(archon: boolean, raised: boolean): Sprite {
  const crown = archon
    ? [
        '...3...........3..',
        '...23....3....323.',
        '...232...23...232.',
        '....232..123.22321',
        '....1232..22323221',
        '.....1232223233323',
        '......102311222111',
      ]
    : ['...............011', '.............01221', '............022111', '...........0211100'];
  const face = [
    '..........01100233',
    '..........01202332',
    '.........012102110',
    '.........011103000',
    '........0111102000',
    '........0212100232',
    '.......02112100112',
    '.......01102100120',
    '......010012100120',
    '.........021100011',
  ];
  if (archon) {
    face[0] = '...........2223233';
    face[1] = '.........131203332';
    face[2] = '........0210322110';
    face[3] = '........0110320000';
    face[4] = '.......01210023000';
    face[5] = '.......02121002332';
    face[6] = '......012101210113';
    face[7] = '....2.011201021323';
    face[8] = '....12310011021212';
    face[9] = '.....0211010011211';
  }
  const arms = raised
    ? [
        '3..2....0121100001',
        '23..3.012211210000',
        '123.30221011122211',
        '.23222111001011132',
        '..1321101102211012',
        '...02100.011210001',
        '....10..0110100112',
      ]
    : [
        '........0121100001',
        '......012211210000',
        '.....0211011122211',
        '....02111001011132',
        '...011101102211012',
        '...02100.011210001',
        '...010..0110100112',
      ];
  const robe = [
    '...010..0211011023',
    '...120.01110102112',
    '..2320.02110201101',
    '..3011.01101011021',
    '.2..13.01002101121',
    '.3..2.01101.102110',
    '......010.0.01110.',
    '.....01...1.0210..',
    '.....0....0.010...',
    '............10....',
    '............0.....',
  ];
  if (raised) {
    for (let i = 0; i < 5; i++) robe[i] = '......' + robe[i].slice(6);
    robe[7] = '......01...01201..';
    robe[8] = '......0.....01.0..';
    robe[9] = '.............0....';
  }
  const half = [...crown, ...face, ...arms, ...robe];
  const rows = half.map((row) => row + [...row].reverse().join(''));
  return parseAsciiSprite(rows);
}

function hash2D(x: number, y: number, seed: number): number {
  let n = x * 374761393 + y * 668265263 + seed * 1442695041;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

// ============================================================
// 32x32 PROCEDURAL DUNGEON WALL TEXTURES (values 0..3)
// ============================================================
function makeBrickWall(seed: number, moss = false, skull = false, cracked = false): Uint8Array {
  const tex = new Uint8Array(TEX_SIZE * TEX_SIZE);
  // Subtle staggered ashlar stone with rounded bevels, mortar shadow & micro-grain
  for (let y = 0; y < TEX_SIZE; y++) {
    const row = Math.floor(y / 8);
    const localY = y % 8;
    const offset = row % 2 === 1 ? 8 : row === 2 ? 4 : 0;
    for (let x = 0; x < TEX_SIZE; x++) {
      const shiftedX = (x + offset) % TEX_SIZE;
      const brickW = 16;
      const bx = shiftedX % brickW;
      const brickId = row * 4 + Math.floor(shiftedX / brickW);
      const r = hash2D(x, y, seed);
      const r2 = hash2D(x >> 1, y >> 1, seed + 53);
      const br = hash2D(brickId, row, seed + 19);

      let c = 2;
      // Mortar joints with soft bevel edges
      if (localY === 0 || bx === 0) {
        c = r > 0.72 ? 1 : 0;
      } else if (localY === 7 || bx === brickW - 1) {
        c = 1;
      } else if (localY === 1 && bx > 0 && bx < brickW - 1) {
        // Upper stone highlight lip (softened so it doesn't strobe)
        c = br > 0.52 ? 3 : 2;
      } else if (bx === 1 && localY > 1 && localY < 7) {
        c = br > 0.65 ? 3 : 2;
      } else {
        // Rich stone face with broad mottled grain
        c = br > 0.58 ? 2 : br > 0.18 ? 2 : 1;
        if (r2 > 0.72) c = Math.max(1, c - 1);
        else if (r2 < 0.16 && localY < 5) c = Math.min(3, c + 1);
        // Subtle fine pitting
        if (r > 0.93) c = Math.max(0, c - 1);
        else if (r < 0.045 && localY < 4) c = Math.min(3, c + 1);
      }

      // Chipped stone corners on select bricks
      if (
        ((localY === 1 && bx === 1) || (localY === 1 && bx === brickW - 2) ||
          (localY === 6 && bx === 1) || (localY === 6 && bx === brickW - 2)) &&
        br > 0.48
      ) {
        c = 1;
      }

      // Architectural ceiling cornice & floor plinth ambient occlusion
      if (y === 0 || y === 31) c = 0;
      else if (y === 1 || y === 30) c = Math.min(c, 1);
      else if (y === 2) c = Math.min(c, 2);
      else if (y === 29) c = r > 0.5 ? 1 : Math.min(c, 2);

      // Organic hanging moss clusters & creeping base moss
      if (moss) {
        const vineWave =
          Math.sin((x + seed) * 0.42) * 3.2 +
          Math.cos((x + seed * 0.5) * 0.95) * 2.1;
        const topDrop = Math.floor(4.5 + vineWave + hash2D(x >> 1, 1, seed + 33) * 4);
        const cluster =
          hash2D(x >> 1, y >> 1, seed + 71) > 0.66 &&
          Math.hypot(x - 8, y - 16) < 6;
        const bottomCreep = 28 - Math.floor(hash2D(x >> 1, 2, seed + 89) * 5 + Math.sin(x * 0.6) * 1.4);

        if (y > 0 && y < topDrop) {
          c = y === topDrop - 1 ? 0 : (x + y) % 3 === 0 ? 2 : 1;
        } else if (y >= bottomCreep && y < 31) {
          c = y === bottomCreep ? 2 : r2 > 0.55 ? 1 : 0;
        } else if (cluster && y > 3 && y < 29) {
          c = r > 0.5 ? 1 : 2;
        }
      }

      tex[y * TEX_SIZE + x] = c;
    }
  }

  if (skull) {
    // Recessed gothic arched stone niche with detailed shaded skull
    for (let y = 6; y <= 26; y++) {
      for (let x = 8; x <= 23; x++) {
        const dx = x - 15.5;
        if (y < 14 && dx * dx + (y - 13) * (y - 13) > 54) continue;
        const onOuter =
          y === 26 ||
          x === 8 ||
          x === 23 ||
          (y < 14 && dx * dx + (y - 13) * (y - 13) > 40);
        if (onOuter) {
          tex[y * TEX_SIZE + x] = y === 26 ? 3 : y < 11 ? 2 : 1;
        } else if (y === 25) {
          tex[y * TEX_SIZE + x] = 2;
        } else {
          tex[y * TEX_SIZE + x] = 0;
        }
      }
    }
    const sk = parseAsciiSprite([
      '..233332..',
      '.23333332.',
      '.23233232.',
      '.20022002.',
      '.20022002.',
      '.23200232.',
      '..233332..',
      '..102021..',
      '..121212..',
      '...0110...',
    ]);
    for (let sy = 0; sy < sk.h; sy++) {
      for (let sx = 0; sx < sk.w; sx++) {
        const v = sk.data[sy * sk.w + sx];
        if (v >= 0) tex[(12 + sy) * TEX_SIZE + (11 + sx)] = v;
      }
    }
  }

  if (cracked) {
    // Deep branching fracture with beveled bright stone lip & rubble chips
    const crackPts: [number, number][] = [
      [15, 2], [16, 3], [15, 4], [14, 5], [14, 6], [15, 7], [16, 8], [17, 9],
      [16, 10], [15, 11], [13, 12], [12, 13], [13, 14], [14, 15], [16, 16],
      [17, 17], [18, 18], [17, 19], [16, 20], [15, 21], [14, 22], [15, 23],
      [16, 24], [15, 25], [13, 26], [12, 27], [11, 28],
      [17, 10], [18, 10], [19, 11], [20, 12], [21, 13],
      [11, 14], [10, 15], [9, 15], [8, 16],
      [18, 19], [19, 20], [20, 20], [21, 21],
    ];
    for (const [cx, cy] of crackPts) {
      if (cx > 0 && cy > 0 && cx < 31 && cy < 31) {
        tex[cy * TEX_SIZE + cx] = 0;
        if (cx + 1 < 31) tex[cy * TEX_SIZE + cx + 1] = 3;
        if (cx - 1 > 0 && tex[cy * TEX_SIZE + cx - 1] > 1) tex[cy * TEX_SIZE + cx - 1] = 1;
      }
    }
    // Fallen chips at base hint at hollow wall
    for (const [rx, ry] of [[10, 29], [13, 29], [16, 29], [14, 28]]) {
      tex[ry * TEX_SIZE + rx] = 2;
    }
  }

  return tex;
}

function makeCisternWall(): Uint8Array {
  const tex = makeBrickWall(77, false, false, false);
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const idx = y * TEX_SIZE + x;
      const r = hash2D(x, y, 307);
      // Vertical damp seepage streaks down from top cornice
      if (hash2D(x >> 1, 0, 311) > 0.7 && y > 1 && y < 23 && r > 0.25) {
        tex[idx] = Math.max(0, tex[idx] - 1);
      }
      // Subtle waterline sheen & darker wet lower masonry
      const wave = Math.round(Math.sin(x * 0.52) * 1.1);
      if (y + wave === 23) tex[idx] = 3;
      else if (y + wave === 24) tex[idx] = 2;
      else if (y > 24 && y < 31) {
        tex[idx] = (x + y) % 5 === 0 ? 1 : 0;
      }
      // Arched recessed iron drainage grate in center
      const dx = x - 15.5;
      const inArch = y >= 10 && y <= 19 && Math.abs(dx) <= 4.5 && (y >= 14 || dx * dx + (y - 14) * (y - 14) <= 20);
      if (inArch) {
        const edge = Math.abs(dx) >= 3.5 || y === 19 || (y < 14 && dx * dx + (y - 14) * (y - 14) > 12);
        if (edge) tex[idx] = y === 19 ? 3 : 2;
        else tex[idx] = x % 2 === 0 ? 1 : 0;
      }
    }
  }
  return tex;
}

function makeAshWall(): Uint8Array {
  const tex = makeBrickWall(103, false, false, false);
  // Darkened scorched volcanic basalt with branching ember fissures
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const idx = y * TEX_SIZE + x;
      const r = hash2D(x, y, 211);
      // Darken mid-tones slightly for basalt mood
      if (tex[idx] === 3 && r > 0.4) tex[idx] = 2;
      else if (tex[idx] === 2 && r > 0.48) tex[idx] = 1;
      // Glowing ember veins along select mortar seams
      if (
        (y === 16 && x > 4 && x < 27) ||
        (y === 8 && x > 14 && x < 25) ||
        (x === 16 && y > 8 && y < 24)
      ) {
        tex[idx] = r > 0.4 ? 3 : 2;
      } else if (y === 15 && x > 5 && x < 26 && r > 0.65) {
        tex[idx] = 2;
      }
    }
  }
  return tex;
}

function makePillarWall(): Uint8Array {
  const tex = new Uint8Array(TEX_SIZE * TEX_SIZE);
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const r = hash2D(x, y, 409);
      // Sculpted capital (top) & stepped plinth (bottom)
      if (y < 6 || y > 25) {
        const edge = y === 0 || y === 5 || y === 26 || y === 31;
        const stepIn = (y === 4 || y === 27) && (x < 2 || x > 29);
        if (edge || stepIn) tex[y * TEX_SIZE + x] = 0;
        else if (y === 1 || y === 28) tex[y * TEX_SIZE + x] = x < 3 || x > 28 ? 1 : 3;
        else if (y === 2 || y === 29) tex[y * TEX_SIZE + x] = x < 4 || x > 27 ? 1 : 2;
        else tex[y * TEX_SIZE + x] = r > 0.8 ? 1 : 2;
      } else {
        // Cylindrical shaded fluted column with subtle stone band at center
        const nx = (x - 15.5) / 14;
        const cyl = Math.max(0, 1 - nx * nx * 0.92);
        const flute = x % 4;
        let base = cyl > 0.72 ? 2 : cyl > 0.35 ? 1 : 0;
        if (x < 3 || x > 28) base = 0;
        else if (y === 15 || y === 16) base = y === 15 ? Math.min(3, base + 1) : 1;
        else if (flute === 0) base = 0;
        else if (flute === 1 && cyl > 0.3) base = Math.min(3, base + 1);
        else if (r > 0.92) base = Math.max(0, base - 1);
        tex[y * TEX_SIZE + x] = base;
      }
    }
  }
  return tex;
}

function makeDoorWall(locked: boolean, boss = false): Uint8Array {
  const tex = new Uint8Array(TEX_SIZE * TEX_SIZE);
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      // Beveled stone arch frame surrounding the door
      const dx = x - 15.5;
      const archCut = y < 8 && dx * dx + (y - 8) * (y - 8) > 132;
      const inFrame = x < 4 || x > 27 || y < 3 || archCut;
      if (inFrame) {
        const seam = y % 8 === 0 || x === 3 || x === 28 || y === 2;
        const r = hash2D(x, y, 521);
        tex[y * TEX_SIZE + x] = seam ? 0 : x === 4 || x === 27 ? 3 : r > 0.78 ? 1 : 2;
        continue;
      }
      if (locked || boss) {
        // Forged iron bars with cross-bracing & bevel highlights
        const bar = x % 4 === 0 || x % 4 === 1;
        const cross = y === 9 || y === 17 || y === 25;
        if (cross) {
          tex[y * TEX_SIZE + x] = x % 4 === 0 ? 3 : 2;
        } else if (y === 10 || y === 18 || y === 26) {
          tex[y * TEX_SIZE + x] = 0;
        } else if (bar) {
          tex[y * TEX_SIZE + x] = x % 4 === 0 ? 2 : 1;
          if (y === 4 || y === 30) tex[y * TEX_SIZE + x] = 3;
        } else {
          tex[y * TEX_SIZE + x] = 0;
        }
      } else {
        // Heavy oak plank door with wood grain, iron straps, rivets & ring knocker
        const plank = x % 6 === 0;
        const band = y === 9 || y === 10 || y === 22 || y === 23;
        if (band) {
          const rivet = (x === 7 || x === 12 || x === 19 || x === 24) && (y === 9 || y === 22);
          tex[y * TEX_SIZE + x] = rivet ? 3 : y === 9 || y === 22 ? 1 : 0;
        } else if (plank) {
          tex[y * TEX_SIZE + x] = 0;
        } else {
          const grain = hash2D(x, Math.floor(y / 3), 88);
          const edgeLight = x % 6 === 1;
          tex[y * TEX_SIZE + x] = edgeLight ? 2 : grain > 0.55 ? 2 : 1;
        }
      }
    }
  }
  if (locked) {
    const pad = parseAsciiSprite([
      '..2332..',
      '.300003.',
      '.30..03.',
      '23333332',
      '22200222',
      '22200222',
      '22110122',
      '11111111',
      '.000000.',
    ]);
    for (let py = 0; py < pad.h; py++) {
      for (let px = 0; px < pad.w; px++) {
        const v = pad.data[py * pad.w + px];
        if (v >= 0) tex[(13 + py) * TEX_SIZE + (12 + px)] = v;
      }
    }
  } else if (!boss) {
    // Forged ring knocker / handle
    tex[15 * TEX_SIZE + 23] = 3;
    tex[16 * TEX_SIZE + 22] = 2;
    tex[16 * TEX_SIZE + 24] = 3;
    tex[17 * TEX_SIZE + 22] = 2;
    tex[17 * TEX_SIZE + 24] = 3;
    tex[18 * TEX_SIZE + 23] = 3;
    tex[16 * TEX_SIZE + 23] = 0;
    tex[17 * TEX_SIZE + 23] = 0;
  } else {
    // Boss cathedral crest seal
    const sig = parseAsciiSprite([
      '3.3.3.3',
      '2333332',
      '2033302',
      '2003002',
      '2330332',
      '.20302.',
      '..232..',
    ]);
    for (let py = 0; py < sig.h; py++) {
      for (let px = 0; px < sig.w; px++) {
        const v = sig.data[py * sig.w + px];
        if (v >= 0) tex[(12 + py) * TEX_SIZE + (13 + px)] = v;
      }
    }
  }
  return tex;
}

function makeStairsWall(): Uint8Array {
  const tex = new Uint8Array(TEX_SIZE * TEX_SIZE);
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const dx = x - 15.5;
      const inArch = y >= 4 && x >= 4 && x <= 27 && (y >= 9 || dx * dx + (y - 9) * (y - 9) <= 125);
      if (!inArch) {
        const seam = y % 8 === 0 || x === 3 || x === 28;
        const r = hash2D(x, y, 613);
        tex[y * TEX_SIZE + x] = seam ? 0 : x === 4 || x === 27 ? 3 : r > 0.72 ? 1 : 2;
      } else {
        // Descending stone steps with crisp tread highlights and receding wall shadows
        const step = Math.floor((y - 4) / 4);
        const ly = (y - 4) % 4;
        const margin = Math.max(0, 6 - step);
        if (x >= 4 + margin && x <= 27 - margin) {
          tex[y * TEX_SIZE + x] = ly === 0 ? 3 : ly === 1 ? 2 : ly === 2 ? 1 : 0;
        } else {
          const brick = y % 4 === 0;
          tex[y * TEX_SIZE + x] = brick ? 0 : step % 2 === 0 ? 1 : 0;
        }
      }
    }
  }
  // Glowing arch keystone beckoning downward
  tex[1 * TEX_SIZE + 15] = 3;
  tex[1 * TEX_SIZE + 16] = 3;
  tex[2 * TEX_SIZE + 15] = 3;
  tex[2 * TEX_SIZE + 16] = 3;
  tex[3 * TEX_SIZE + 14] = 2;
  tex[3 * TEX_SIZE + 17] = 2;
  return tex;
}

function makeGateWall(): Uint8Array {
  const tex = new Uint8Array(TEX_SIZE * TEX_SIZE);
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const inFrame = x < 3 || x > 28 || y < 3;
      if (inFrame) {
        tex[y * TEX_SIZE + x] = x === 2 || x === 29 || y === 2 ? 0 : (x + y) % 6 === 0 ? 1 : 2;
        continue;
      }
      const bar = x % 5 === 1 || x % 5 === 2;
      const cross = y === 7 || y === 15 || y === 23;
      if (cross) {
        tex[y * TEX_SIZE + x] = x % 5 === 1 ? 3 : 2;
      } else if (y === 8 || y === 16 || y === 24) {
        tex[y * TEX_SIZE + x] = 0;
      } else if (bar) {
        tex[y * TEX_SIZE + x] = x % 5 === 1 ? 2 : 1;
        if (y > 27) tex[y * TEX_SIZE + x] = x % 5 === 1 ? 3 : 2;
      } else {
        tex[y * TEX_SIZE + x] = 0;
      }
    }
  }
  tex[14 * TEX_SIZE + 15] = 2;
  tex[14 * TEX_SIZE + 16] = 2;
  tex[15 * TEX_SIZE + 15] = 3;
  tex[15 * TEX_SIZE + 16] = 3;
  tex[16 * TEX_SIZE + 15] = 2;
  tex[16 * TEX_SIZE + 16] = 2;
  return tex;
}

function makeFrostWall(): Uint8Array {
  const tex = makeBrickWall(131, false, false, false);
  // Sculpted glacial ice blocks with clean diagonal bevel facets & icicles
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const idx = y * TEX_SIZE + x;
      const r = hash2D(x, y, 401);
      const diag1 = (x + y) % 13 === 0;
      const diag2 = (x + y) % 13 === 1;
      if (y === 0 || y === 31) tex[idx] = 0;
      else if (diag1 && y > 3 && y < 27) tex[idx] = 3;
      else if (diag2 && y > 3 && y < 27) tex[idx] = 2;
      else if (tex[idx] === 0 && x % 8 !== 0 && y % 8 !== 0) tex[idx] = 1;
      // Snow drift along lower ledge
      if (y >= 27 - Math.floor(Math.sin(x * 0.45) * 1.3 + 1.3) && y < 31) {
        tex[idx] = y === 30 ? 1 : r > 0.25 ? 3 : 2;
      }
      // Sculpted icicles hanging from cornice
      const icicleLen = [0, 3, 5, 2, 0, 1, 4, 6, 3, 1][x % 10];
      if (y > 0 && y <= icicleLen) {
        tex[idx] = y === icicleLen ? 3 : x % 2 === 0 ? 3 : 2;
      }
    }
  }
  return tex;
}

function makeFungalWall(): Uint8Array {
  const tex = makeBrickWall(157, true, false, false);
  // Layered glowing shelf mushrooms & hanging mycelial tendrils
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const idx = y * TEX_SIZE + x;
      const d1 = Math.hypot((x - 10) * 0.85, (y - 12) * 1.65);
      const d2 = Math.hypot((x - 23) * 0.9, (y - 20) * 1.6);
      if (d1 < 5.0 && y <= 13) {
        tex[idx] = y === 13 ? 1 : d1 < 2.2 ? 3 : (x + y) % 4 === 0 ? 3 : 2;
      } else if (d2 < 4.4 && y <= 21) {
        tex[idx] = y === 21 ? 1 : d2 < 2.0 ? 3 : (x + y) % 4 === 0 ? 3 : 2;
      } else if ((x === 10 && y > 13 && y < 19) || (x === 23 && y > 21 && y < 27)) {
        tex[idx] = 2;
      } else if ((x === 9 && y > 13 && y < 18) || (x === 22 && y > 21 && y < 26)) {
        tex[idx] = 0;
      } else if (hash2D(x, y, 509) > 0.965) {
        tex[idx] = 3;
      }
    }
  }
  return tex;
}

function makeClockWall(): Uint8Array {
  const tex = new Uint8Array(TEX_SIZE * TEX_SIZE);
  // Riveted brass plates with interlocking double clockwork gears
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const idx = y * TEX_SIZE + x;
      const frame = x === 0 || y === 0 || x === 31 || y === 31;
      const innerSeam = x === 16 || y === 16;
      if (frame) {
        tex[idx] = 0;
        continue;
      }
      if (x === 1 || y === 1) {
        tex[idx] = 3;
        continue;
      }
      if (x === 30 || y === 30) {
        tex[idx] = 1;
        continue;
      }
      const rivet =
        (x === 3 || x === 28) && (y === 3 || y === 28 || y === 15 || y === 17);
      if (rivet) {
        tex[idx] = 3;
        continue;
      }
      // Large center-left gear + small interlocking upper-right gear
      const dx1 = x - 12;
      const dy1 = y - 18;
      const d1 = Math.hypot(dx1, dy1);
      const a1 = Math.atan2(dy1, dx1);
      const t1 = Math.sin(a1 * 8) > 0.2;

      const dx2 = x - 23;
      const dy2 = y - 10;
      const d2 = Math.hypot(dx2, dy2);
      const a2 = Math.atan2(dy2, dx2);
      const t2 = Math.sin(a2 * 6 + 0.5) > 0.15;

      if (d1 < 2.2) tex[idx] = 0;
      else if (d1 < 3.6) tex[idx] = 3;
      else if (d1 >= 6.4 && d1 <= 8.6) tex[idx] = t1 ? 3 : 2;
      else if (d1 > 8.6 && d1 <= 10.6 && t1) tex[idx] = 1;
      else if (d2 < 1.8) tex[idx] = 0;
      else if (d2 >= 3.2 && d2 <= 4.8) tex[idx] = t2 ? 3 : 2;
      else if (d2 > 4.8 && d2 <= 6.2 && t2) tex[idx] = 1;
      else if (innerSeam) tex[idx] = 1;
      else tex[idx] = (x + y) % 6 === 0 ? 1 : 2;
    }
  }
  return tex;
}

function makeStormWall(): Uint8Array {
  const tex = makeBrickWall(193, false, false, false);
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const idx = y * TEX_SIZE + x;
      const r = hash2D(x, y, 709);
      if (tex[idx] === 2 && r > 0.42) tex[idx] = 1;
      // Subtle diagonal rain sheen
      if ((x * 2 + y) % 15 === 0 && r > 0.48 && y > 2 && y < 29) {
        tex[idx] = Math.min(3, tex[idx] + 1);
      }
    }
  }
  // Carved storm rune crack
  const bolt: [number, number][] = [
    [16, 4], [15, 6], [14, 8], [15, 10], [17, 10], [16, 12], [15, 14], [14, 16], [16, 16], [15, 18], [14, 21],
  ];
  for (const [bx, by] of bolt) {
    tex[by * TEX_SIZE + Math.max(0, bx - 1)] = 0;
    tex[by * TEX_SIZE + bx] = 3;
    tex[Math.min(31, by + 1) * TEX_SIZE + bx] = 2;
  }
  return tex;
}

function makeVoidWall(): Uint8Array {
  const tex = new Uint8Array(TEX_SIZE * TEX_SIZE);
  // Sculpted obsidian monoliths with gentle vertical rift glow & crisp star motes
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const idx = y * TEX_SIZE + x;
      const seam = y % 8 === 0 || (x + Math.floor(y / 8) * 6) % 12 === 0;
      const bevel = y % 8 === 1;
      const r = hash2D(x, y, 911);
      const riftDist = Math.abs(x - 16 + Math.sin(y * 0.34) * 3.5);
      if (riftDist < 0.9 && y > 3 && y < 28) tex[idx] = 3;
      else if (riftDist < 2.1 && y > 3 && y < 28) tex[idx] = 2;
      else if (seam) tex[idx] = 0;
      else if (bevel) tex[idx] = r > 0.45 ? 2 : 1;
      else if (r > 0.975) tex[idx] = 3;
      else tex[idx] = r > 0.55 ? 1 : 0;
    }
  }
  return tex;
}

export const WALL_TEXTURES: Record<number, Uint8Array> = {
  [TileType.Brick]: makeBrickWall(11),
  [TileType.Moss]: makeBrickWall(23, true),
  [TileType.Skull]: makeBrickWall(47, false, true),
  [TileType.Secret]: makeBrickWall(59, true, false, true),
  [TileType.Pillar]: makePillarWall(),
  [TileType.LockedDoor]: makeDoorWall(true),
  [TileType.Door]: makeDoorWall(false),
  [TileType.Stairs]: makeStairsWall(),
  [TileType.Ascent]: makeStairsWall().reverse(),
  [TileType.BossGate]: makeDoorWall(false, true),
  [TileType.Cistern]: makeCisternWall(),
  [TileType.Ash]: makeAshWall(),
  [TileType.Gate]: makeGateWall(),
  [TileType.Frost]: makeFrostWall(),
  [TileType.Fungal]: makeFungalWall(),
  [TileType.Clock]: makeClockWall(),
  [TileType.Storm]: makeStormWall(),
  [TileType.Void]: makeVoidWall(),
};

// ============================================================
// 32x32 PROCEDURAL FLOOR & CEILING TEXTURES (calm mid-tones!)
// ============================================================
function makeFlagstoneFloor(seed: number, tone: 'moss' | 'bone' | 'cistern' | 'ash' | 'ossuary' | 'frost' | 'fungal' | 'clock' | 'storm' | 'void'): Uint8Array {
  const tex = new Uint8Array(TEX_SIZE * TEX_SIZE);
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const idx = y * TEX_SIZE + x;
      const r = hash2D(x, y, seed);
      const r2 = hash2D(x >> 1, y >> 1, seed + 37);
      const row = Math.floor(y / 16);
      const lx = (x + row * 8) % 16;
      const ly = y % 16;
      const seam = lx === 0 || ly === 0;
      const bevel = lx === 1 || ly === 1;

      let c = 1;
      if (tone === 'ossuary') {
        const checker = ((Math.floor(x / 16) + Math.floor(y / 16)) & 1) === 0;
        c = seam ? 0 : checker ? (r2 > 0.72 ? 1 : 2) : (r2 > 0.8 ? 2 : 1);
      } else if (tone === 'cistern') {
        const ripple = Math.sin(x * 0.45 + y * 0.35);
        c = seam ? 0 : ripple > 0.65 ? 2 : ripple < -0.55 ? 1 : 1;
        if (!seam && r > 0.9) c = 2;
      } else if (tone === 'frost') {
        const glint = (x + y) % 14 === 0;
        c = seam ? 1 : glint ? 3 : r2 > 0.4 ? 2 : 1;
      } else if (tone === 'fungal') {
        const cap = Math.hypot(x - 9, y - 9) < 2.3 || Math.hypot(x - 23, y - 22) < 2.0;
        c = seam ? 0 : cap ? 2 : r2 > 0.78 ? 2 : 1;
      } else if (tone === 'clock') {
        const grate = x % 8 === 0 || y % 8 === 0;
        const rivet = (x === 4 || x === 20) && (y === 4 || y === 20);
        c = rivet ? 2 : grate ? 1 : r > 0.85 ? 0 : 1;
      } else if (tone === 'storm') {
        const wet = Math.sin(x * 0.5 + y * 0.25);
        c = seam ? 0 : wet > 0.68 ? 2 : r2 > 0.6 ? 1 : 1;
      } else if (tone === 'void') {
        const grid = x === 0 || y === 0;
        const star = r > 0.985;
        c = grid ? 2 : star ? 3 : r2 > 0.6 ? 1 : 0;
      } else if (tone === 'ash') {
        const vein = (x === 0 || y === 0) && r2 > 0.45;
        c = vein ? 2 : seam ? 0 : r2 > 0.68 ? 2 : 1;
      } else if (tone === 'bone') {
        c = seam ? 0 : bevel ? 2 : r2 > 0.7 ? 2 : 1;
        if (x === 7 && y === 7) c = 0;
      } else {
        // moss flagstone: calm sage stones with tiny tuft specks
        c = seam ? 0 : bevel ? 2 : r2 > 0.65 ? 2 : 1;
        if (!seam && r > 0.94) c = 0;
      }
      tex[idx] = c;
    }
  }
  return tex;
}

function makeCeilingTex(seed: number, bright = false, voidTheme = false): Uint8Array {
  const tex = new Uint8Array(TEX_SIZE * TEX_SIZE);
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const idx = y * TEX_SIZE + x;
      const beam = x === 0 || y === 0 || x === 16 || y === 16;
      const coffer = x > 3 && x < 13 && y > 3 && y < 13;
      const coffer2 = x > 19 && x < 29 && y > 19 && y < 29;
      const r2 = hash2D(x >> 1, y >> 1, seed);
      if (voidTheme) {
        tex[idx] = beam ? 1 : hash2D(x, y, seed + 9) > 0.985 ? 2 : 0;
      } else if (beam) {
        tex[idx] = 0;
      } else if (coffer || coffer2) {
        tex[idx] = bright ? (r2 > 0.4 ? 2 : 1) : r2 > 0.7 ? 1 : 0;
      } else {
        tex[idx] = bright ? 1 : r2 > 0.55 ? 1 : 0;
      }
    }
  }
  return tex;
}

export const FLOOR_TEXTURES: Record<string, Uint8Array> = {
  moss: makeFlagstoneFloor(101, 'moss'),
  bone: makeFlagstoneFloor(107, 'bone'),
  cistern: makeFlagstoneFloor(113, 'cistern'),
  ash: makeFlagstoneFloor(127, 'ash'),
  ossuary: makeFlagstoneFloor(137, 'ossuary'),
  frost: makeFlagstoneFloor(149, 'frost'),
  fungal: makeFlagstoneFloor(151, 'fungal'),
  clock: makeFlagstoneFloor(163, 'clock'),
  storm: makeFlagstoneFloor(173, 'storm'),
  void: makeFlagstoneFloor(181, 'void'),
};

export const CEIL_TEXTURES: Record<string, Uint8Array> = {
  moss: makeCeilingTex(201),
  bone: makeCeilingTex(211),
  cistern: makeCeilingTex(223),
  ash: makeCeilingTex(227),
  ossuary: makeCeilingTex(233),
  frost: makeCeilingTex(239, true),
  fungal: makeCeilingTex(241),
  clock: makeCeilingTex(251),
  storm: makeCeilingTex(257),
  void: makeCeilingTex(263, false, true),
};

// ============================================================
// HAND-CRAFTED 4-SHADE PIXEL ART SPRITES
// ============================================================
export const SPRITES = {
  slime_0: parseAsciiSprite([
    '................',
    '................',
    '......0000......',
    '....00333300....',
    '...0333322330...',
    '..033222222230..',
    '..032002200220..',
    '.02220022002220.',
    '.02222222222220.',
    '.02112222221120.',
    '.01111122111110.',
    '0111111111111110',
    '0011101111011100',
    '.00000000000000.',
    '................',
    '................',
  ]),
  slime_1: parseAsciiSprite([
    '................',
    '................',
    '................',
    '................',
    '.....000000.....',
    '...0033333300...',
    '..033322223330..',
    '.03320022002330.',
    '.02220022002220.',
    '0222222222222220',
    '0112222222222110',
    '0111111111111110',
    '0011110000111100',
    '.00000000000000.',
    '................',
    '................',
  ]),
  spider_0: parseAsciiSprite([
    '................',
    '................',
    '..0..........0..',
    '.020..0000..020.',
    '020.00222200.020',
    '0.002133331200.0',
    '.02120322302120.',
    '010.22000022.010',
    '0..0213003120..0',
    '..020.0330.020..',
    '.00...0..0...00.',
    '................',
  ]),
  spider_rear: parseAsciiSprite([
    '..02........20..',
    '.030........030.',
    '.020..0000..020.',
    '..020022220020..',
    '0.002133331200.0',
    '0201203223021020',
    '.01022000022010.',
    '..002130031200..',
    '..020.0330.020..',
    '.020..0..0..020.',
    '.00..........00.',
    '................',
  ]),
  spider_1: parseAsciiSprite([
    '................',
    '................',
    '...0........0...',
    '..020.0000.020..',
    '.02000222200020.',
    '.0.0213333120.0.',
    '0202103223012020',
    '0..0220000220..0',
    '..0.21300312.0..',
    '.020..0330..020.',
    '.00...0..0...00.',
    '................',
  ]),
  skeleton_0: parseAsciiSprite([
    '......000000......',
    '.....03333330.....',
    '....0333333330....',
    '....0300330030....',
    '....0300220030....',
    '.....03300330.....',
    '......0303030...0.',
    '...00.0000000..030',
    '..0220.03230...030',
    '.023220330330.030.',
    '.02232003230..030.',
    '.022220.030..020..',
    '..0110.03030.000..',
    '...00..03.30..0...',
    '.......03.30......',
    '......033.330.....',
    '......030.030.....',
    '......000.000.....',
  ]),
  skeleton_windup: parseAsciiSprite([
    '...............00.',
    '..............030.',
    '......000000.030..',
    '.....0333333030...',
    '....0333333330....',
    '....0303333030....',
    '....0300330030....',
    '.....03300330.....',
    '...00.030303000...',
    '..0220003230.00...',
    '.023220330330.....',
    '.02222003230......',
    '..0110..030.......',
    '...00..03030......',
    '.......03.30......',
    '......033.330.....',
    '......030.030.....',
    '......000.000.....',
  ]),
  bat_0: parseAsciiSprite([
    '................',
    '.00..........00.',
    '0220........0220',
    '01220.0..0.02210',
    '0112200330022110',
    '.01120300302110.',
    '..010033330010..',
    '...0.020020.0...',
    '.....013310.....',
    '......0000......',
    '................',
    '................',
  ]),
  bat_1: parseAsciiSprite([
    '................',
    '................',
    '......0..0......',
    '.....003300.....',
    '..000030030000..',
    '.02210333301220.',
    '0221102002011220',
    '01100.0110.00110',
    '.00...0000...00.',
    '................',
    '................',
    '................',
  ]),
  wraith_0: shroud(false, false),
  wraith_1: shroud(false, true),
  cultist_0: parseAsciiSprite([
    '......0000......',
    '.....011110.....',
    '....01222210....',
    '....01000010....',
    '...0103003010...',
    '...0100000010...',
    '..022100001220..',
    '..021112211120..',
    '.02111233211120.',
    '.02011122111020.',
    '..0.01111110.0..',
    '....01122110....',
    '...0112332110...',
    '...0111221110...',
    '...0110000110...',
    '...0000..0000...',
  ]),
  cultist_windup: parseAsciiSprite([
    '.3....0000....3.',
    '323..011110..323',
    '.3..01222210..3.',
    '.0..01000010..0.',
    '.0.0103003010.0.',
    '.00010000001000.',
    '..022100001220..',
    '..021112211120..',
    '...0112332110...',
    '....01122110....',
    '....01111110....',
    '....01122110....',
    '...0112332110...',
    '...0111221110...',
    '...0110000110...',
    '...0000..0000...',
  ]),
  golem_0: parseAsciiSprite([
    '....00000000....',
    '..002223322200..',
    '.02222222222220.',
    '0221203003021220',
    '0211200000021120',
    '0211222332221120',
    '0000221111220000',
    '0320211221120230',
    '0220212332120220',
    '0210211221120120',
    '0110011111100110',
    '0000.012210.0000',
    '.....021120.....',
    '....02200220....',
    '....01100110....',
    '....00000000....',
  ]),
  golem_windup: parseAsciiSprite([
    '0000..0000..0000',
    '0320.022220.0230',
    '0220022332200220',
    '0210220303220120',
    '.00021000012000.',
    '...0222332220...',
    '...0221111220...',
    '...0211221120...',
    '...0212332120...',
    '...0111221110...',
    '....01111110....',
    '....01122110....',
    '....02200220....',
    '....02200220....',
    '....01100110....',
    '....00000000....',
  ]),
  mimic: parseAsciiSprite([
    '...0000000000...',
    '..033333333330..',
    '.03222222222230.',
    '0323030303030230',
    '0000000000000000',
    '0030033333300300',
    '0000322222230000',
    '0110330000330110',
    '0120003030000210',
    '0112222222222110',
    '0111112222111110',
    '0000000000000000',
  ]),
  warden_0: parseAsciiSprite([
    '.......0000.......',
    '......032230......',
    '....0003333000....',
    '...033030030330...',
    '...030030030030...',
    '..00000333300000..',
    '.0332202332022330.',
    '.0321102112011230.',
    '032111023320111230',
    '021111012210111120',
    '021311023320010120',
    '.0111001111003010.',
    '.0000.022220.300..',
    '......020020.30...',
    '.....0220022030...',
    '.....0110011000...',
    '.....01100110.....',
    '.....000..000.....',
  ]),
  warden_windup: parseAsciiSprite([
    '..............000.',
    '.............03330',
    '.......0000.03230.',
    '......0322303330..',
    '....00033330000...',
    '...033033330330...',
    '...030030030030...',
    '..00000333300000..',
    '.0332202332022330.',
    '.0321102112011230.',
    '032111023320111230',
    '021311012210111120',
    '.011100233200000..',
    '.0000.011110......',
    '......022220......',
    '.....02200220.....',
    '.....01100110.....',
    '.....000..000.....',
  ]),
  king_0: parseAsciiSprite([
    '...0...0000...0...',
    '..030.033330.030..',
    '..03303033030330..',
    '...033333333330...',
    '....0333333330....',
    '....0303333030....',
    '....0300330030....',
    '...003300003300...',
    '..02220333302220..',
    '.0232201221022320.',
    '.0221103333011220.',
    '030110012210011030',
    '03000.023320.00030',
    '030...021120...030',
    '.0...02100120...0.',
    '.....01100110.....',
    '....0220..0220....',
    '....0000..0000....',
  ]),
  king_windup: parseAsciiSprite([
    '0..0...0000...0..0',
    '30030.033330.03003',
    '033330303303033330',
    '.0033333333333300.',
    '....0333333330....',
    '....0333333330....',
    '....0303333030....',
    '...003300003300...',
    '..02220333302220..',
    '.0232201221022320.',
    '.0221103333011220.',
    '..000.012210.000..',
    '......023320......',
    '......021120......',
    '.....02100120.....',
    '.....01100110.....',
    '....0220..0220....',
    '....0000..0000....',
  ]),
  merchant_0: parseAsciiSprite([
    '.....000000.....',
    '....02222220....',
    '...0211111120...',
    '...0100000010...',
    '..010300003010..',
    '..010000000010..',
    '.02210033001220.',
    '0221111221111220',
    '0111233333321110',
    '0101223333221010',
    '.0.0112222110.0.',
    '...0111221110...',
    '..011111111110..',
    '..011100001110..',
    '..00000..00000..',
    '................',
  ]),
  merchant_1: parseAsciiSprite([
    '.....000000.....',
    '....02222220....',
    '...0211111120...',
    '...0100000010...',
    '..010300003010..',
    '..0100000000103.',
    '.022100330012333',
    '022111122111123.',
    '011123333332100.',
    '01012233332210..',
    '.0.0112222110...',
    '...0111221110...',
    '..011111111110..',
    '..011100001110..',
    '..00000..00000..',
    '................',
  ]),
  chest: parseAsciiSprite([
    '...00000000000000...',
    '..0333233333323330..',
    '.032132222212231120.',
    '03221321122211321120',
    '03221322233221321120',
    '02121222033022211210',
    '00000000322300000000',
    '03223220300302232210',
    '02112120300302121110',
    '02113122022022321110',
    '02112111111111221110',
    '03223222222222232210',
    '01101111111111110110',
    '00000000000000000000',
  ]),
  chest_open: parseAsciiSprite([
    '.000000000000000000.',
    '03333233322333233320',
    '03211211111111211120',
    '03111111111111111120',
    '02110100011000101110',
    '02111111111111111110',
    '00000000000000000000',
    '03211111222221111120',
    '02100000000000000010',
    '02000000000000000010',
    '03223222333322232210',
    '02112111211211121110',
    '03223222222222232210',
    '01101111111111110110',
    '00000000000000000000',
  ]),
  shrine: parseAsciiSprite([
    '.....0000.....',
    '....033330....',
    '....032230....',
    '...00333300...',
    '..0222332220..',
    '.033333333330.',
    '.022222222220.',
    '..0011221100..',
    '...01122110...',
    '...01111110...',
    '..0222222220..',
    '.000000000000.',
  ]),
  altar: parseAsciiSprite([
    '..00......00..',
    '.0330.00.0330.',
    '.020003300020.',
    '..0003333000..',
    '.022223322220.',
    '03333333333330',
    '01122033022110',
    '.001103301100.',
    '..0111111110..',
    '..0103333010..',
    '..0111111110..',
    '.022222222220.',
    '01111111111110',
    '00000000000000',
  ]),
  altar_used: parseAsciiSprite([
    '..............',
    '..............',
    '..00......00..',
    '.011000000110.',
    '.011111111110.',
    '02222211222220',
    '01111011011110',
    '.001101101100.',
    '..0111011110..',
    '..0111101110..',
    '..0111111110..',
    '.011111111110.',
    '01111111111110',
    '00000000000000',
  ]),
  npc_keeper: parseAsciiSprite([
    '......0000......',
    '.....032230.....',
    '....03233220....',
    '...0321111220...',
    '...0103003010...',
    '...0101111010...',
    '....02100120..3.',
    '...0122332210232',
    '..01210330110020',
    '..02113003102322',
    '..01021222103232',
    '..00112121100200',
    '...012111210....',
    '..01210201210...',
    '..00000.00000...',
  ]),
  npc_smith: parseAsciiSprite([
    '.....000000.....',
    '....02222220....',
    '...0211111120...',
    '...0103333010...',
    '...0100330010...',
    '..001111111100..',
    '.02223333332220.',
    '0221122332211220',
    '0110022222200330',
    '0100112222110330',
    '.0..01111110.020',
    '....01100110.020',
    '...0111001110.0.',
    '...0111001110...',
    '...0000..0000...',
    '................',
  ]),
  npc_healer: parseAsciiSprite([
    '.....000000.....',
    '....03333330....',
    '...0322222230...',
    '...0203003020...',
    '...0200330020...',
    '..032222222230..',
    '.03322333322330.',
    '0332222332222330',
    '0220223333220030',
    '.0..02233220.030',
    '....02222220.020',
    '...0222222220020',
    '...0222222220.0.',
    '..022222222220..',
    '..000000000000..',
    '................',
  ]),
  npc_gambler: parseAsciiSprite([
    '....00000000....',
    '...0222222220...',
    '.00000000000000.',
    '...0100000010...',
    '...0103003010...',
    '...0100330010.3.',
    '..02211111122030',
    '.02211233211220.',
    '.01112233221110.',
    '.01001122110010.',
    '..0..011110..0..',
    '....01100110....',
    '...0111001110...',
    '...0111001110...',
    '...0000..0000...',
    '................',
  ]),
  lore_tablet: parseAsciiSprite([
    '..00000000..',
    '.0222222220.',
    '023333333320',
    '021111111120',
    '021333333120',
    '021111111120',
    '021331333120',
    '021111111120',
    '021333311120',
    '021111111120',
    '011111111110',
    '012222222210',
    '011111111110',
    '000000000000',
  ]),
  key: parseAsciiSprite([
    '....00000...',
    '...0333320..',
    '..032222110.',
    '..031003210.',
    '..032222110.',
    '...0213120..',
    '....03210...',
    '....03210...',
    '....0321000.',
    '....0323220.',
    '....032100..',
    '....0323210.',
    '....0111110.',
    '.....00000..',
  ]),
  potion: parseAsciiSprite([
    '...0000...',
    '...0220...',
    '....00....',
    '...0330...',
    '..033330..',
    '.03322330.',
    '.03222230.',
    '.03223230.',
    '..011110..',
    '...0000...',
  ]),
  ether: parseAsciiSprite([
    '....00....',
    '...0330...',
    '..032230..',
    '..033330..',
    '.02333320.',
    '.02233220.',
    '.01233210.',
    '..012210..',
    '...0110...',
    '....00....',
  ]),
  gold: parseAsciiSprite([
    '..........',
    '...0000...',
    '..033330..',
    '.03322330.',
    '.03233230.',
    '.03233230.',
    '.03322330.',
    '..033330..',
    '...0000...',
    '..........',
  ]),
  relic: parseAsciiSprite([
    '....00....',
    '...0330...',
    '..033330..',
    '.03322330.',
    '0332332330',
    '0322332230',
    '.03111130.',
    '..011110..',
    '...0330...',
    '....00....',
  ]),
  torch_0: parseAsciiSprite([
    '.......1.....',
    '......1......',
    '.....12......',
    '.....221..1..',
    '...1.2221....',
    '...2123211...',
    '...2223321...',
    '..12333321...',
    '..122333221..',
    '...1223321...',
    '....11211....',
    '..032323230..',
    '..011111110..',
    '...0212120...',
    '...0132210...',
    '....01110....',
    '....03210....',
    '....02110....',
    '....02110....',
    '....01110....',
    '....02210....',
    '.....010.....',
    '......0......',
  ]),
  torch_1: parseAsciiSprite([
    '.....1.......',
    '......1......',
    '......2..1...',
    '.....121.....',
    '..1...221....',
    '....12221....',
    '...1223221...',
    '...12333221..',
    '..12233321...',
    '...1233221...',
    '....11211....',
    '..032323230..',
    '..011111110..',
    '...0212120...',
    '...0132210...',
    '....01110....',
    '....03210....',
    '....02110....',
    '....02110....',
    '....01110....',
    '....02210....',
    '.....010.....',
    '......0......',
  ]),
  bones: parseAsciiSprite([
    '............',
    '............',
    '............',
    '..000..000..',
    '.0333003330.',
    '.0303003030.',
    '030003300030',
    '.0000000000.',
  ]),
  // 16x16 Class & Mood HUD Portraits
  face_calm: parseAsciiSprite([
    '..000000000000..',
    '.02223333332220.',
    '0222233333322220',
    '0211122222211120',
    '0111111111111110',
    '0000000000000000',
    '0133330000333310',
    '0133003333003310',
    '0133003333003310',
    '0133333223333310',
    '.03333222233330.',
    '.03330000003330.',
    '..033333333330..',
    '..002222222200..',
    '.02211111111220.',
    '0000000000000000',
  ]),
  face_hit: parseAsciiSprite([
    '..000000000000..',
    '.02223333332220.',
    '0222233333322220',
    '0211122222211120',
    '0111111111111110',
    '0000000000000000',
    '0130330000330310',
    '0133033333303310',
    '0130333333330310',
    '0133333223333310',
    '.03330000003330.',
    '.03330333303330.',
    '..033000000330..',
    '..002222222200..',
    '.02211111111220.',
    '0000000000000000',
  ]),
  face_grin: parseAsciiSprite([
    '..000000000000..',
    '.02223333332220.',
    '0222233333322220',
    '0211122222211120',
    '0111111111111110',
    '0000000000000000',
    '0133330000333310',
    '0133303333033310',
    '0133033333303310',
    '0133333223333310',
    '.03303333330330.',
    '.03330000003330.',
    '..033333333330..',
    '..002222222200..',
    '.02211111111220.',
    '0000000000000000',
  ]),
  face_guard: parseAsciiSprite([
    '..000000000000..',
    '.02223333332220.',
    '0222233333322220',
    '0211122222211120',
    '0000000000000000',
    '0233000330003320',
    '0233003333003320',
    '0222222222222220',
    '0202020220202020',
    '0202020220202020',
    '.02222222222220.',
    '.01111111111110.',
    '..000000000000..',
    '..002222222200..',
    '.02211111111220.',
    '0000000000000000',
  ]),
  face_pyro: parseAsciiSprite([
    '.....000000.....',
    '...0022222200...',
    '..022113311220..',
    '.02111000011120.',
    '.01100333300110.',
    '0110330330330110',
    '0110330330330110',
    '0110333333330110',
    '0110033223300110',
    '.01100033000110.',
    '.02111000011120.',
    '..022111111220..',
    '..002233332200..',
    '.02211111111220.',
    '0211112332111120',
    '0000000000000000',
  ]),
  face_rogue: parseAsciiSprite([
    '..000000000000..',
    '.02222222222220.',
    '0211112222111120',
    '0110000000000110',
    '0103330000333010',
    '0103303333033010',
    '0103333333333010',
    '0000000000000000',
    '0221112222111220',
    '0211223333221120',
    '.02112222221120.',
    '.01111111111110.',
    '..002222222200..',
    '.02211122111220.',
    '0211111111111120',
    '0000000000000000',
  ]),
  urn: parseAsciiSprite([
    '....0000....',
    '...033330...',
    '....0220....',
    '...023320...',
    '..03222230..',
    '..03211230..',
    '..02122120..',
    '..02111120..',
    '...011110...',
    '....0000....',
  ]),
  lever: parseAsciiSprite([
    '........00..',
    '.......0330.',
    '.......0320.',
    '......0200..',
    '.....020....',
    '....020.....',
    '..00000000..',
    '.0222222220.',
    '.0111111110.',
    '.0000000000.',
  ]),
  lever_on: parseAsciiSprite([
    '..00........',
    '.0330.......',
    '.0230.......',
    '..0020......',
    '....020.....',
    '.....020....',
    '..00000000..',
    '.0333333330.',
    '.0222222220.',
    '.0000000000.',
  ]),
  plate: parseAsciiSprite([
    '............',
    '............',
    '............',
    '............',
    '............',
    '..00000000..',
    '.0333333330.',
    '022220022220',
    '011111111110',
    '.0000000000.',
  ]),
  plate_on: parseAsciiSprite([
    '............',
    '............',
    '............',
    '............',
    '............',
    '............',
    '..00000000..',
    '.0222332220.',
    '.0111221110.',
    '..00000000..',
  ]),
  sword: parseAsciiSprite([
    '..........00..',
    '.........0330.',
    '........03320.',
    '.......03320..',
    '......03320...',
    '.....03320....',
    '....03320.....',
    '...03320......',
    '..03320.......',
    '.003320.......',
    '033020........',
    '.02300........',
    '..0010........',
    '..01100.......',
    '.010030.......',
    '000..00.......',
  ]),
  cleaver: parseAsciiSprite([
    '........0000..',
    '.......033330.',
    '......0333320.',
    '.....03332200.',
    '....0333220...',
    '...03332220...',
    '..03332220....',
    '..0332220.....',
    '..032200......',
    '.003300.......',
    '033020........',
    '.02300........',
    '..0010........',
    '..01100.......',
    '.010030.......',
    '000..00.......',
  ]),
  sunblade: parseAsciiSprite([
    '...........00.',
    '..........0330',
    '.........03330',
    '........033320',
    '.......033320.',
    '......033320..',
    '.....033320...',
    '.0..033320..0.',
    '0300333200030.',
    '.03330233330..',
    '..003302000...',
    '...02300......',
    '..0010........',
    '..01100.......',
    '.010330.......',
    '000..00.......',
  ]),
  voidblade: parseAsciiSprite([
    '..........000.',
    '.........00330',
    '........003030',
    '.......003030.',
    '......003030..',
    '.....003030...',
    '....0030300...',
    '...0030300....',
    '.00030300.....',
    '03003030......',
    '.0300300......',
    '..00200.......',
    '..0010........',
    '..01100.......',
    '.010300.......',
    '000..00.......',
  ]),
  shield: parseAsciiSprite([
    '.....000000.....',
    '...0033333200...',
    '..033221122230..',
    '.0321302203120..',
    '.03121133112120.',
    '0321123322111120',
    '0312332112312210',
    '0311321331212110',
    '0211321321212110',
    '0212122112212110',
    '.03111222211120.',
    '.02113122131110.',
    '..021112211120..',
    '...0221111210...',
    '.....022210.....',
    '......0000......',
  ]),
  icon_heart: parseAsciiSprite([
    '.00.00.',
    '0330330',
    '0333320',
    '0233320',
    '.02220.',
    '..010..',
    '...0...',
  ]),
  icon_heart_empty: parseAsciiSprite([
    '.00.00.',
    '0110110',
    '0100010',
    '0100010',
    '.01010.',
    '..010..',
    '...0...',
  ]),
  icon_key_hud: parseAsciiSprite([
    '.000...',
    '0303000',
    '0333330',
    '.000030',
  ]),
  icon_potion_hud: parseAsciiSprite([
    '..00..',
    '.0220.',
    '033330',
    '032230',
    '.0000.',
  ]),
  frostaxe: parseAsciiSprite([
    '.......00000..',
    '......0333330.',
    '.....033322330',
    '....0333222330',
    '...0332200000.',
    '....0322010...',
    '.....00010....',
    '......0110....',
    '.....0110.....',
    '....0110......',
    '...0110.......',
    '..0110........',
    '.0110.........',
    '.030..........',
    '000...........',
    '..............',
  ]),
  bloodfang: parseAsciiSprite([
    '..........00..',
    '.........030..',
    '........0330..',
    '.......03200..',
    '......03230...',
    '.....03200....',
    '....03230.....',
    '...03200......',
    '..03230.......',
    '.003300.......',
    '033020........',
    '.02300........',
    '..0010........',
    '..01100.......',
    '.010300.......',
    '000..00.......',
  ]),
  tower_shield: parseAsciiSprite([
    '000000000000',
    '033333333330',
    '032223322230',
    '032233332230',
    '032223322230',
    '033333333330',
    '032223322230',
    '031113311130',
    '021113311120',
    '021112211120',
    '.0211111120.',
    '..02222220..',
    '...000000...',
  ]),
  off_dagger: parseAsciiSprite([
    '..00........',
    '.0330.......',
    '.0320.......',
    '..0330......',
    '..0320......',
    '...0330.....',
    '...0320.....',
    '..003300....',
    '..030230....',
    '...0010.....',
    '....0110....',
    '....030.....',
  ]),
  off_torchblade: parseAsciiSprite([
    '.030........',
    '03330.......',
    '.03230......',
    '..0330......',
    '..02330.....',
    '...03230....',
    '...0330.....',
    '..003300....',
    '..030230....',
    '...0010.....',
    '....0110....',
    '....030.....',
  ]),
  off_grimoire: parseAsciiSprite([
    '.000000000..',
    '03333333330.',
    '03220002230.',
    '03203330230.',
    '03203030230.',
    '03203330230.',
    '03220002230.',
    '03111111130.',
    '02222222220.',
    '00000000000.',
  ]),
  brazier_0: parseAsciiSprite([
    '.....030....',
    '....03330...',
    '...0323330..',
    '..003323300.',
    '.0222222220.',
    '.0111111110.',
    '..00111100..',
    '...010010...',
    '...010010...',
    '..00000000..',
  ]),
  brazier_1: parseAsciiSprite([
    '....030.....',
    '...033300...',
    '..03323330..',
    '..003323300.',
    '.0222222220.',
    '.0111111110.',
    '..00111100..',
    '...010010...',
    '...010010...',
    '..00000000..',
  ]),
  banner: parseAsciiSprite([
    '0000000000',
    '0333333330',
    '.02222220.',
    '.02333320.',
    '.02300320.',
    '.02333320.',
    '.02222220.',
    '.01122110.',
    '.01111110.',
    '.01000010.',
    '.00....00.',
  ]),
  crystal: parseAsciiSprite([
    '....030.....',
    '...03330....',
    '..0332330...',
    '..0322230...',
    '.033212330..',
    '.023212320..',
    '..0211120...',
    '..0111110...',
    '...00000....',
  ]),
  chain: parseAsciiSprite([
    '...030..',
    '..02.20.',
    '...030..',
    '...010..',
    '..03.30.',
    '...020..',
    '...010..',
    '..02.20.',
    '...030..',
    '...000..',
  ]),
  sentinel_0: parseAsciiSprite([
    '......0000......',
    '.....033330.....',
    '....03233230....',
    '....03000030....',
    '...0033333300..0',
    '..03322332233003',
    '.032223333222030',
    '.032212332122030',
    '.00331133113003.',
    '...0221111220.0.',
    '...0222002220...',
    '...0110..0110...',
    '..03330..03330..',
    '..00000..00000..',
  ]),
  sentinel_windup: parseAsciiSprite([
    '......0000....00',
    '.....033330..033',
    '....03233230.030',
    '....03300330030.',
    '...00333333030..',
    '..033223322330..',
    '.0322233332220..',
    '.0322123321220..',
    '.0033113311300..',
    '...0221111220...',
    '...0222002220...',
    '...0110..0110...',
    '..03330..03330..',
    '..00000..00000..',
  ]),
  sporeling_0: parseAsciiSprite([
    '....00000000....',
    '..003333333300..',
    '.03323333323330.',
    '0322223332222230',
    '0223322222233220',
    '.00000000000000.',
    '....02233220....',
    '....02033020....',
    '...0122222210...',
    '...0111221110...',
    '....01100110....',
    '....000..000....',
  ]),
  sporeling_1: parseAsciiSprite([
    '....00000000....',
    '..003323323300..',
    '.03333333333330.',
    '0322332222332230',
    '0222222332222220',
    '.00000000000000.',
    '....02233220....',
    '....02033020....',
    '...0122222210...',
    '....01122110....',
    '...0110..0110...',
    '...000....000...',
  ]),
  automaton_0: parseAsciiSprite([
    '...0000000000...',
    '..033322223330..',
    '.03222000022230.',
    '.03220333302230.',
    '0003332222333000',
    '0320322332230230',
    '0320323003230230',
    '0320322332230230',
    '0000222222220000',
    '..022110011220..',
    '..022110011220..',
    '..01110..01110..',
    '.033330..033330.',
    '.000000..000000.',
  ]),
  automaton_windup: parseAsciiSprite([
    '0..0000000000..0',
    '0303333333333030',
    '0332220000222330',
    '.03220333302230.',
    '0003333333333000',
    '0330322332230330',
    '0330323333230330',
    '0320322332230230',
    '0000222222220000',
    '..022110011220..',
    '..022110011220..',
    '..01110..01110..',
    '.033330..033330.',
    '.000000..000000.',
  ]),
  archon_0: shroud(true, false),
  archon_windup: shroud(true, true),
};

export function blitSprite(
  fb: Uint8Array,
  fbW: number,
  fbH: number,
  sprite: Sprite,
  dx: number,
  dy: number,
  scale = 1,
  flipX = false,
  forceColor?: 0 | 1 | 2 | 3
): void {
  const x0 = Math.floor(dx);
  const y0 = Math.floor(dy);
  for (let sy = 0; sy < sprite.h; sy++) {
    for (let sx = 0; sx < sprite.w; sx++) {
      const srcX = flipX ? sprite.w - 1 - sx : sx;
      const v = sprite.data[sy * sprite.w + srcX];
      if (v < 0) continue;
      const col = forceColor !== undefined ? forceColor : v;
      for (let py = 0; py < scale; py++) {
        const ty = y0 + sy * scale + py;
        if (ty < 0 || ty >= fbH) continue;
        for (let px = 0; px < scale; px++) {
          const tx = x0 + sx * scale + px;
          if (tx >= 0 && tx < fbW) {
            fb[ty * fbW + tx] = col;
          }
        }
      }
    }
  }
}
