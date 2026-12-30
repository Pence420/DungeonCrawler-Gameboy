import { commonWeapons, eliteRewards, supplies } from './inventory';
import {
  BiomeId,
  DIR_DX,
  DIR_DY,
  DifficultyId,
  Dir,
  Enemy,
  EnemyKind,
  FloorData,
  LORE_ENTRIES,
  MutatorId,
  Prop,
  TileType,
} from './types';

let nextEntityId = 1;

export function syncEntityIdCounter(floor: FloorData): void {
  let maxId = nextEntityId;
  for (const e of floor.enemies) if (e.id >= maxId) maxId = e.id + 1;
  for (const p of floor.props) if (p.id >= maxId) maxId = p.id + 1;
  nextEntityId = maxId;
}

const FLOOR_META: { name: string; biome: BiomeId }[] = [
  { name: 'B1 MOSS HALL', biome: 'moss' },
  { name: 'B2 BONE CELL', biome: 'bone' },
  { name: 'B3 CISTERN', biome: 'cistern' },
  { name: 'B4 ASH CRYPT', biome: 'ash' },
  { name: 'B5 OSSUARY', biome: 'ossuary' },
  { name: 'B6 FROST VAULT', biome: 'frost' },
  { name: 'B7 FUNGAL DEPTH', biome: 'fungal' },
  { name: 'B8 CLOCKWORKS', biome: 'clock' },
  { name: 'B9 STORM SPIRE', biome: 'storm' },
  { name: 'B10 VOID THRONE', biome: 'void' },
];

const BIOME_CYCLE: BiomeId[] = [
  'moss',
  'bone',
  'cistern',
  'ash',
  'ossuary',
  'frost',
  'fungal',
  'clock',
  'storm',
  'void',
];

const BIOME_LABELS: Record<BiomeId, string> = {
  moss: 'MOSS',
  bone: 'BONE',
  cistern: 'CISTERN',
  ash: 'ASHEN',
  ossuary: 'OSSUARY',
  frost: 'FROST',
  fungal: 'FUNGAL',
  clock: 'CLOCK',
  storm: 'STORM',
  void: 'VOID',
};

// Deterministic seeded PRNG (mulberry32)
export function hashSeed(seedStr: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createRng(seedNum: number): () => number {
  let a = seedNum >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomSeedCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function isSolidWall(t: number): boolean {
  return (
    t === TileType.Brick ||
    t === TileType.Moss ||
    t === TileType.Skull ||
    t === TileType.Secret ||
    t === TileType.Pillar ||
    t === TileType.Cistern ||
    t === TileType.Ash ||
    t === TileType.Frost ||
    t === TileType.Fungal ||
    t === TileType.Clock ||
    t === TileType.Storm ||
    t === TileType.Void
  );
}

function isPermanentMountWall(t: number): boolean {
  return isSolidWall(t) && t !== TileType.Secret;
}

/**
 * Snaps wall-mounted torches and banners flush against an adjacent non-secret wall face.
 * Orphan torches sitting in open paths/arenas become grounded floor braziers so nothing floats;
 * orphan banners with no wall behind them are removed cleanly.
 */
export function anchorWallProps(data: FloorData): void {
  const dirs: [number, number][] = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];
  const wallOffset = 0.4;
  const kept: Prop[] = [];

  for (const p of data.props) {
    if (p.kind !== 'torch' && p.kind !== 'banner') {
      kept.push(p);
      continue;
    }

    let bestWall: [number, number] | null = null;
    let pillarFallback: [number, number] | null = null;
    for (const [dx, dy] of dirs) {
      const nx = p.gx + dx;
      const ny = p.gy + dy;
      if (nx < 0 || ny < 0 || nx >= data.width || ny >= data.height) continue;
      const t = data.tiles[ny][nx];
      if (!isPermanentMountWall(t)) continue;
      if (t === TileType.Pillar) {
        if (!pillarFallback) pillarFallback = [dx, dy];
      } else {
        bestWall = [dx, dy];
        break;
      }
    }

    const mount = bestWall ?? pillarFallback;
    if (mount) {
      p.x = p.gx + 0.5 + mount[0] * wallOffset;
      p.y = p.gy + 0.5 + mount[1] * wallOffset;
      kept.push(p);
    } else if (p.kind === 'torch') {
      // Open walkway/arena torch -> convert into a grounded floor-standing iron brazier
      p.kind = 'brazier';
      p.x = p.gx + 0.5;
      p.y = p.gy + 0.5;
      if (data.torchMap[p.gy]) data.torchMap[p.gy][p.gx] = 1;
      kept.push(p);
    }
    // Orphan banners without any solid wall behind them are omitted so they never float
  }

  data.props = kept;
}

function pickWallForBiome(biome: BiomeId, x: number, y: number, level: number): number {
  const h = (x * 73 + y * 131 + level * 29) % 17;
  switch (biome) {
    case 'moss':
      return h < 9 ? TileType.Moss : h === 12 ? TileType.Skull : TileType.Brick;
    case 'bone':
      return h < 6 ? TileType.Skull : h < 10 ? TileType.Moss : TileType.Brick;
    case 'cistern':
      return h < 10 ? TileType.Cistern : h < 13 ? TileType.Moss : TileType.Brick;
    case 'ash':
      return h < 10 ? TileType.Ash : h < 14 ? TileType.Skull : TileType.Brick;
    case 'ossuary':
      return h < 7 ? TileType.Skull : h < 11 ? TileType.Brick : TileType.Ash;
    case 'frost':
      return h < 12 ? TileType.Frost : h < 15 ? TileType.Cistern : TileType.Brick;
    case 'fungal':
      return h < 11 ? TileType.Fungal : h < 15 ? TileType.Moss : TileType.Cistern;
    case 'clock':
      return h < 12 ? TileType.Clock : h < 15 ? TileType.Brick : TileType.Ash;
    case 'storm':
      return h < 11 ? TileType.Storm : h < 14 ? TileType.Cistern : TileType.Brick;
    case 'void':
      return h < 12 ? TileType.Void : h < 15 ? TileType.Skull : TileType.Storm;
  }
}

const wingThreats = [
  { kind: 'hound', level: 2 },
  { kind: 'widow', level: 4 },
  { kind: 'leech', level: 6 },
] as const;

function unlockedThreats(level: number) {
  return wingThreats.filter(t => level >= t.level).map(t => t.kind);
}

export function makeEnemy(kind: EnemyKind, gx: number, gy: number, floor: number, rng = Math.random): Enemy {
  const id = nextEntityId++;
  const scale = 1 + (floor - 1) * 0.17;
  switch (kind) {
    case 'hound':
    case 'widow':
    case 'leech': {
      const [name, health, atk, speed, xpGold] = ({
        hound: ['GRAVE HOUND', 17, 1, 1.15, 18],
        widow: ['BELL WIDOW', 18, 1, 1.45, 21],
        leech: ['MARROW LEECH', 20, 2, 1.35, 24],
      } as const)[kind];
      const hp = Math.round(health * scale);
      return {
        id, kind, name, gx, gy, x: gx + 0.5, y: gy + 0.5, hp, maxHp: hp,
        atk, speed, state: 'idle', timer: 0, actionCooldown: 0.7 + rng() * 0.5,
        hitFlash: 0, animPhase: rng() * 6, xpGold, range: 1,
      };
    }
    case 'slime':
      return {
        id, kind, name: 'MOSS SLIME', gx, gy, x: gx + 0.5, y: gy + 0.5,
        hp: Math.round(14 * scale), maxHp: Math.round(14 * scale),
        atk: 1, speed: 1.55, state: 'idle', timer: 0,
        actionCooldown: 0.7 + rng() * 0.5, hitFlash: 0, animPhase: rng() * 6,
        xpGold: 12, range: 1,
      };
    case 'spider':
      return {
        id, kind, name: 'SPIDER', gx, gy, x: gx + 0.5, y: gy + 0.5,
        hp: Math.round(13 * scale), maxHp: Math.round(13 * scale),
        atk: 1, speed: 1.05, state: 'idle', timer: 0,
        actionCooldown: 0.55 + rng() * 0.4, hitFlash: 0, animPhase: rng() * 6,
        xpGold: 16, range: 1,
      };
    case 'skeleton':
      return {
        id, kind, name: 'SKELETON', gx, gy, x: gx + 0.5, y: gy + 0.5,
        hp: Math.round(22 * scale), maxHp: Math.round(22 * scale),
        atk: 1 + (floor >= 4 ? 1 : 0), speed: 1.35, state: 'idle', timer: 0,
        actionCooldown: 0.8 + rng() * 0.5, hitFlash: 0, animPhase: rng() * 6,
        xpGold: 22, range: 1,
      };
    case 'bat':
      return {
        id, kind, name: 'GLOOM BAT', gx, gy, x: gx + 0.5, y: gy + 0.5,
        hp: Math.round(12 * scale), maxHp: Math.round(12 * scale),
        atk: 1, speed: 1.7, state: 'idle', timer: 0,
        actionCooldown: 1.0 + rng() * 0.6, hitFlash: 0, animPhase: rng() * 6,
        xpGold: 18, range: 3,
      };
    case 'wraith':
      return {
        id, kind, name: 'WRAITH', gx, gy, x: gx + 0.5, y: gy + 0.5,
        hp: Math.round(20 * scale), maxHp: Math.round(20 * scale),
        atk: 1 + (floor >= 5 ? 1 : 0), speed: 1.45, state: 'idle', timer: 0,
        actionCooldown: 0.9 + rng() * 0.5, hitFlash: 0, animPhase: rng() * 6,
        xpGold: 28, range: 4,
      };
    case 'cultist':
      return {
        id, kind, name: 'CULTIST', gx, gy, x: gx + 0.5, y: gy + 0.5,
        hp: Math.round(24 * scale), maxHp: Math.round(24 * scale),
        atk: 2, speed: 1.5, state: 'idle', timer: 0,
        actionCooldown: 0.9 + rng() * 0.4, hitFlash: 0, animPhase: rng() * 6,
        xpGold: 34, range: 4,
      };
    case 'golem':
      return {
        id, kind, name: 'GOLEM', gx, gy, x: gx + 0.5, y: gy + 0.5,
        hp: Math.round(36 * scale), maxHp: Math.round(36 * scale),
        atk: 2 + (floor >= 6 ? 1 : 0), speed: 1.85, state: 'idle', timer: 0,
        actionCooldown: 1.1 + rng() * 0.4, hitFlash: 0, animPhase: rng() * 6,
        xpGold: 42, range: 1,
      };
    case 'mimic':
      return {
        id, kind, name: 'MIMIC', gx, gy, x: gx + 0.5, y: gy + 0.5,
        hp: Math.round(28 * scale), maxHp: Math.round(28 * scale),
        atk: 2, speed: 1.1, state: 'idle', timer: 0,
        actionCooldown: 0.4, hitFlash: 0, animPhase: 0,
        xpGold: 48, range: 1,
      };
    case 'warden':
      return {
        id, kind, name: 'IRON WARDEN', gx, gy, x: gx + 0.5, y: gy + 0.5,
        hp: Math.round(85 * (floor > 3 ? 1 + (floor - 3) * 0.14 : 1)),
        maxHp: Math.round(85 * (floor > 3 ? 1 + (floor - 3) * 0.14 : 1)),
        atk: 2, speed: 1.25, state: 'idle', timer: 0,
        actionCooldown: 0.9, hitFlash: 0, animPhase: 0,
        isBoss: true, phase: 1, xpGold: 110, range: 1,
      };
    case 'king':
      return {
        id, kind, name: 'OSSUARY KING', gx, gy, x: gx + 0.5, y: gy + 0.5,
        hp: Math.round(120 * (floor > 5 ? 1 + (floor - 5) * 0.15 : 1)),
        maxHp: Math.round(120 * (floor > 5 ? 1 + (floor - 5) * 0.15 : 1)),
        atk: 2, speed: 1.05, state: 'idle', timer: 0,
        actionCooldown: 0.85, hitFlash: 0, animPhase: 0,
        isBoss: true, phase: 1, xpGold: 260, range: 4,
      };
    case 'sentinel':
      return {
        id, kind, name: 'FROST SENTINEL', gx, gy, x: gx + 0.5, y: gy + 0.5,
        hp: Math.round(88 * (floor > 6 ? 1 + (floor - 6) * 0.13 : 1)),
        maxHp: Math.round(88 * (floor > 6 ? 1 + (floor - 6) * 0.13 : 1)),
        atk: 3, speed: 1.18, state: 'idle', timer: 0,
        actionCooldown: 0.85, hitFlash: 0, animPhase: 0,
        isBoss: true, phase: 1, xpGold: 150, range: 4,
      };
    case 'sporeling':
      return {
        id, kind, name: 'MYCO SHADE', gx, gy, x: gx + 0.5, y: gy + 0.5,
        hp: Math.round(28 * scale), maxHp: Math.round(28 * scale),
        atk: 2, speed: 1.35, state: 'idle', timer: 0,
        actionCooldown: 0.85 + rng() * 0.4, hitFlash: 0, animPhase: rng() * 6,
        xpGold: 38, range: 3,
      };
    case 'automaton':
      return {
        id, kind, name: 'BRASS COLOSSUS', gx, gy, x: gx + 0.5, y: gy + 0.5,
        hp: Math.round(135 * (floor > 8 ? 1 + (floor - 8) * 0.14 : 1)),
        maxHp: Math.round(135 * (floor > 8 ? 1 + (floor - 8) * 0.14 : 1)),
        atk: 3, speed: 1.22, state: 'idle', timer: 0,
        actionCooldown: 0.9, hitFlash: 0, animPhase: 0,
        isBoss: true, phase: 1, xpGold: 220, range: 4,
      };
    case 'archon':
      return {
        id, kind, name: 'VOID ARCHON', gx, gy, x: gx + 0.5, y: gy + 0.5,
        hp: Math.round(185 * (floor > 10 ? 1 + (floor - 10) * 0.15 : 1)),
        maxHp: Math.round(185 * (floor > 10 ? 1 + (floor - 10) * 0.15 : 1)),
        atk: 3, speed: 0.98, state: 'idle', timer: 0,
        actionCooldown: 0.85, hitFlash: 0, animPhase: 0,
        isBoss: true, phase: 1, xpGold: 400, range: 5,
      };
  }
}

export function scaleEnemyForRun(
  e: Enemy,
  difficulty: DifficultyId,
  mutator: MutatorId
): Enemy {
  const hpMult = difficulty === 'hardcore' ? 1.45 : 1;
  const spdMult = (difficulty === 'hardcore' ? 0.84 : 1) * (mutator === 'turbo' ? 0.72 : 1);
  e.maxHp = Math.round(e.maxHp * hpMult);
  e.hp = e.maxHp;
  e.speed = Math.max(0.55, e.speed * spdMult);
  if (difficulty === 'hardcore' && !e.isBoss) e.atk += 1;
  return e;
}

export function spawnMimicAt(
  gx: number,
  gy: number,
  floor: number,
  difficulty: DifficultyId = 'normal',
  mutator: MutatorId = 'none'
): Enemy {
  const e = makeEnemy('mimic', gx, gy, floor);
  e.actionCooldown = 0.55;
  return scaleEnemyForRun(e, difficulty, mutator);
}

function makeProp(kind: Prop['kind'], gx: number, gy: number): Prop {
  return {
    id: nextEntityId++,
    kind,
    gx,
    gy,
    x: gx + 0.5,
    y: gy + 0.5,
    bobOffset: Math.random() * Math.PI * 2,
  };
}

/**
 * Curated B1-B10 templates (guaranteed reachable, cleanly framed doors/gates/secrets,
 * spiders `4`, wraiths `5`, cultists `6`, golems `7`, sporelings `8`, sentinels `9`, etc.).
 */
const MAP_TEMPLATES: string[][] = [
  // B1: Moss Hall — classic loop, secret chest, lever gate to east alcove, Merchant near center-east!
  [
    '#############',
    '#C.t#...#..X#',
    '#..G#...#.t.#',
    '#b..#1.4#...#',
    '###?##D###L##',
    '#...#...#...#',
    '#.t.#.P.#.t.#',
    '#K.1DT.TD..2#',
    '#...#$.e#.H.#',
    '###D##.##g###',
    '#..G#..v#..*#',
    '#t..#tSt#.1.#',
    '#############',
  ],
  // B2: Bone Cell — skull alcoves, trap corridor, pressure plate gate, first wraith & mimic!
  [
    '###############',
    '#X.#..t...t..C#',
    '#..L..P...P..G#',
    '#t.#..2...5...#',
    '##.##.#.T.#.#?#',
    '#..#..#...#..R#',
    '#H.#.t#.2.#...#',
    '#..g..D...#.###',
    '#4.#..#.$e#..M#',
    '###.###D###...#',
    '#K..#..t..#t.1#',
    '#b.2#_.T..#...#',
    '#...D..S..D..G#',
    '###############',
  ],
  // B3: Cistern — flooded water-floor biome, lever gate guarding Brass Key, Iron Warden boss!
  [
    '###############',
    '#......X......#',
    '#..t###.###t..#',
    '#...#P...P#...#',
    '#...#..W..#...#',
    '#...D.....D...#',
    '#t..#P...P#..t#',
    '##?####L####D##',
    '#C.#...t...#.H#',
    '#G.#.5...7.#..#',
    '#..D...Pv..g.K#',
    '#b.#t..S..t#4.#',
    '#..#..$eG..#..#',
    '###############',
  ],
  // B4: Ash Crypt — basalt & magma-veined crypt, pressure plate gate, double secret rooms!
  [
    '###############',
    '#R.#..tXt..#.C#',
    '#..####L####..#',
    '##?#..P.P..#?##',
    '#K.6.......6.H#',
    '#.t#..P.P..#t.#',
    '#..D.7...5.D..#',
    '#..#.T...T.#..#',
    '##.#...M...#.##',
    '#4.#t.$P..t#.4#',
    '#..g...2...D..#',
    '#b.#..tS_t.#G.#',
    '#t*#...t...#t.#',
    '###############',
  ],
  // B5: Ossuary Throne — Grand Cathedral Boss Arena with pulsing spike rhythms vs 2-Phase OSSUARY KING!
  [
    '###############',
    '#R.t...X...t.C#',
    '#..#..#.#..#..#',
    '##D#...Z...#?##',
    '#..P...t...P..#',
    '#t...5...6...t#',
    '#..P.T...T.P..#',
    '#..T...b...T..#',
    '#..P..t.t..P..#',
    '#t.7...*...7.t#',
    '#H.#...#...#G.#',
    '##D#..tSt..#D##',
    '#K.#..$.e..#.C#',
    '###############',
  ],
  // B6: Frost Vault — crystalline chambers, brazier alcoves, lever gate, FROST SENTINEL mini-boss!
  [
    '###############',
    '#Q.#...X...#.C#',
    '#..#..#.#..#..#',
    '##D#...9...#D##',
    '#..F...Q...F..#',
    '#..5...P...5..#',
    '#t.P..T.T..P.t#',
    '#..#..#.#..#..#',
    '#H.####g####.R#',
    '##?#.$.K...#D##',
    '#..#..v.._.#..#',
    '#Q.#t..S..t#G.#',
    '#..#..*eF..#..#',
    '###############',
  ],
  // B7: Fungal Depth — bioluminescent cap halls, poison Myco Shades, crystal groves, secret chest!
  [
    '###############',
    '#R.Q...X...Q.C#',
    '#..#..#.#..#..#',
    '##D####L####D##',
    '#..8...t...8..#',
    '#Q.#.P...P.#.Q#',
    '#..D...T...D..#',
    '#t.#.5...8.#.t#',
    '##?#...P...#.##',
    '#G.#..$.e..#..#',
    '#..g...S...#H.#',
    '#K.#t..v..t#..#',
    '#..#...F...#C.#',
    '###############',
  ],
  // B8: Clockworks — brass riveted forge, dual spike rhythms, BRASS COLOSSUS boss!
  [
    '###############',
    '#B.F...X...F.B#',
    '#..#..#.#..#..#',
    '##D#...O...#D##',
    '#..P...T...P..#',
    '#t...7...7...t#',
    '#..P.T...T.P..#',
    '#..####L####..#',
    '#C.#..F.F..#.R#',
    '##D#...P...#?##',
    '#G.#.K$..e.#..#',
    '#..#t..S..t#H.#',
    '#B.#..*G...#B.#',
    '###############',
  ],
  // B9: Storm Spire — open sky bridges, iron chains, lightning fissures, twin elites!
  [
    '###############',
    '#Y.F...X...F.Y#',
    '#..#..#.#..#..#',
    '##D#...6...#D##',
    '#..9...T...7..#',
    '#t.#.P...P.#.t#',
    '#..D..Y.Y..D..#',
    '#..#.8...6.#..#',
    '##?####L####?##',
    '#R.#..F.F..#.C#',
    '#..g...S...#.H#',
    '#K.#..$ve..#..#',
    '#Y.#t..G..t#Y.#',
    '###############',
  ],
  // B10: Void Throne — Obsidian Rift Cathedral vs 2-Phase VOID ARCHON Grand Final Boss!
  [
    '###############',
    '#Q.F...X...F.Q#',
    '#..#..#.#..#..#',
    '##D#...A...#D##',
    '#..P...Q...P..#',
    '#Y...6...8...Y#',
    '#..P.T...T.P..#',
    '#..T...F...T..#',
    '#..P..t.t..P..#',
    '#Q.9...*...7.Q#',
    '#H.#...#...#R.#',
    '##D#..tSt..#?##',
    '#C.#..$.e..#.C#',
    '###############',
  ],
];

// Stitch six seeded chambers onto the east edge, leaving the authored arena intact.
// The core can only be entered through its old spawn component (before keys/gates).
function addWing(f: FloorData, solid: (kind: Prop['kind']) => boolean) {
  const rng = createRng(hashSeed(f.seed + ':WING:' + f.level));
  const pick = <T,>(items: readonly T[]) => items[Math.floor(rng() * items.length)];
  const edge = f.width - 1;
  const blocked = new Set(f.props.filter((p) => solid(p.kind)).map((p) => p.gx + ',' + p.gy));
  const seen = new Set<string>();
  const queue = [[f.spawnX, f.spawnY]];
  let ax = f.spawnX,
    ay = f.spawnY;
  for (const [x, y] of queue) {
    const key = x + ',' + y;
    if (seen.has(key) || blocked.has(key) || isTileBlockingMove(f, x, y)) continue;
    seen.add(key);
    if (x > ax || (x === ax && Math.abs(y - f.spawnY) < Math.abs(ay - f.spawnY))) [ax, ay] = [x, y];
    for (let d = 0; d < 4; d++) queue.push([x + DIR_DX[d], y + DIR_DY[d]]);
  }
  // Route around existing interactables, never replace them or their locks.
  const paths = [[[ax, ay]]];
  const visited = new Set<string>();
  for (const path of paths) {
    const [x, y] = path[path.length - 1];
    const k = x + ',' + y;
    if (visited.has(k) || x < 1 || y < 1 || y >= f.height - 1 || blocked.has(k)) continue;
    const t = f.tiles[y][x];
    if (t !== TileType.Empty && t !== TileType.Trap && (!isSolidWall(t) || t === TileType.Secret)) continue;
    visited.add(k);
    if (x === edge) {
      for (const [tx, ty] of path) if (isSolidWall(f.tiles[ty][tx])) f.tiles[ty][tx] = TileType.Empty;
      ay = y;
      break;
    }
    for (const d of [1, 0, 2, 3]) paths.push([...path, [x + DIR_DX[d], y + DIR_DY[d]]]);
  }

  f.width += 19;
  for (let y = 0; y < f.height; y++) {
    f.revealed[y] = Array(f.width).fill(false);
    for (let x = edge + 1; x < f.width; x++) {
      f.tiles[y].push(pickWallForBiome(f.biome, x, y, f.level));
      f.torchMap[y].push(0);
    }
  }
  const open = (x: number, y: number) => {
    f.tiles[y][x] = TileType.Empty;
  };
  const prop = (kind: Prop['kind'], x: number, y: number, item?: Prop['item']) => {
    f.props.push({ ...makeProp(kind, x, y), item });
  };
  const low = f.height - 4;
  const xs = [edge + 4, edge + 10, edge + 16];
  const ys = [3, low];
  const rooms = ys.flatMap((y) => xs.map((x) => [x, y]));
  for (const [x, y] of rooms) {
    const radius = rng() < 0.55 ? 1 : 2;
    for (let j = y - 1; j <= y + 1; j++) for (let i = x - radius; i <= x + radius; i++) open(i, j);
    f.torchMap[y - 1][x - 1] = 1;
    prop('torch', x - 1, y - 1);
  }
  // Random spanning tree on the room graph, with occasional loops.
  const row = pick(ys);
  const start = row === 3 ? 5 : 2;
  const edges = [
    [0, 1],
    [1, 2],
    [3, 4],
    [4, 5],
    [0, 3],
    [1, 4],
    [2, 5],
  ];
  const groups = rooms.map((_, i) => i);
  const links = new Set<number>();
  while (edges.length) {
    const [a, b] = edges.splice(Math.floor(rng() * edges.length), 1)[0];
    if (groups[a] === groups[b] && rng() > 0.38) continue;
    const prev = groups[b];
    for (let i = 0; i < groups.length; i++) if (groups[i] === prev) groups[i] = groups[a];
    const [x, y] = rooms[a],
      [xx, yy] = rooms[b];
    if (x === xx) {
      links.add(a);
      for (let j = y; j <= yy; j++) open(x, j);
      f.tiles[5][x] = TileType.Door;
    } else {
      const lane = b === start ? y : y + pick([-1, 0, 1]);
      for (let i = x; i <= xx; i++) open(i, lane);
      if (rng() < 0.5) f.tiles[lane][x + 3] = TileType.Door;
    }
  }
  for (let j = Math.min(row, ay); j <= Math.max(row, ay); j++) open(edge + 1, j);
  for (let x = edge + 1; x <= xs[0]; x++) open(x, row);
  f.tiles[ay][edge] = TileType.Door;
  const gate = edge + 1 + ',' + row;
  [f.spawnX, f.spawnY] = rooms[start];
  f.spawnDir = links.has(2) ? (start === 5 ? 0 : 2) : 3;
  if (!f.isEndless && f.level % 2 === 0) {
    f.tiles[f.spawnY][f.spawnX + 2] = TileType.Ascent;
  }
  // An inset stone at the end of the wing opens an optional bypass.
  const rim = row === 3 ? 1 : f.height - 2;
  f.shortcut = { button: xs[0] + ',' + rim, x: xs[0], y: rim };
  const pool: EnemyKind[] =
    f.level < 3
      ? ['slime', 'bat', 'skeleton']
      : f.level < 6
        ? ['spider', 'skeleton', 'wraith']
        : ['golem', 'cultist', 'sporeling'];
  const order = rooms.map((_, i) => i).filter((i) => i !== start);
  const next = () => rooms[order.splice(Math.floor(rng() * order.length), 1)[0]];
  const [lx, ly] = next(),
    [px, py] = next();
  const switches = [lx + ',' + ly, px + ',' + py];
  // A lever and a pressure pad both need to be lit on seal floors.
  if (f.level % 3 === 2) {
    f.tiles[row][edge + 1] = TileType.Gate;
    f.seal = { gate, switches };
    prop('lever', lx, ly);
    prop('plate', px, py);
    for (const k of switches) f.gateLinks[k] = [gate];
  } else {
    prop('loot', lx, ly + 1, pick(['salt', 'mystery', 'tonic', 'bile'] as const));
    f.tiles[py][px] = TileType.Trap;
    f.trapTimers[px + ',' + py] = rng() * 2.4;
  }
  const [wx, wy] = next();
  const starter = pick(commonWeapons);
  const tier = f.isEndless ? (f.level % 3 === 0 ? -1 : f.level % eliteRewards.length)
    : [2, 4, 7, 9].indexOf(f.level);
  if (f.level === 1 && !f.isEndless) prop('loot', wx, wy, starter);
  else if (tier < 0) prop('gold', wx, wy);
  // Keep the corner entrances and the hidden bypass on the rim clear.
  // Both sides of this wall have a route through the center of the room.
  if (!f.isEndless && f.level === 1) prop('npc_keeper', wx, wy === 3 ? wy - 1 : wy + 1);
  const [ex, ey] = next();
  prop('loot', ex + 1, ey + 1, pick(supplies));
  const [bx, by] = next();
  // Teach each threat in an existing wing slot. Keep one roll for seeded layouts.
  const debut = !f.isEndless && wingThreats.find(t => t.level === f.level);
  const visitor = pick(debut ? [debut.kind] : [...pool, ...unlockedThreats(f.level)]);
  f.enemies.push(makeEnemy(visitor, ex, ey, f.level, rng), makeEnemy(pick(pool), bx, by, f.level, rng));
  // A bone trail points to an ordinary-looking stone. No map reveal through it.
  const col = pick([1, 2]);
  const dir = col === 2 ? -1 : pick([-1, 1]);
  const vx = xs[col] + (links.has(col) ? dir : 0);
  const wallX = vx + dir;
  const mid = 6;
  if (!links.has(col)) for (let y = 5; y <= mid; y++) open(vx, y);
  else open(vx, mid);
  const cache = wallX + dir;
  open(cache, mid);
  prop('bones', vx, mid);
  f.veil = { wall: wallX + ',' + mid, cells: [cache + ',' + mid] };
  // Sealed caches reward exploration without bypassing an elite or boss.
  prop('loot', cache, mid, pick(['reed', 'rivet', 'thorn', 'chalice', 'broth'] as const));
  if (tier >= 0) {
    const kind = (['skeleton', 'wraith', 'cultist', 'golem'] as const)[tier];
    const guard = makeEnemy(kind, wx, wy, f.level, rng);
    guard.hp = guard.maxHp = Math.round(guard.maxHp * 1.4);
    guard.speed *= 0.9;
    guard.xpGold += 12;
    // Roll once at generation. Reloading a fight can't reroll its loot.
    const rewards = eliteRewards[tier];
    const start = Math.floor(rng() * rewards.length);
    guard.eliteLoot = [...rewards.slice(start), ...rewards.slice(0, start)];
    f.enemies.push(guard);
  }
  anchorWallProps(f);
  revealAround(f, f.spawnX, f.spawnY, 2);
}
export function meetKeeper(floor: FloorData) {
  if (floor.level !== 2 || floor.isEndless || floor.props.some(p => p.kind === 'npc_keeper')) return;
  // The east edge of the spawn room ends at x+2. Keep the return
  // stairs (same x, spawnY) and all westbound paths clear.
  const x = floor.spawnX + 2;
  const y = [floor.spawnY + 1, floor.spawnY - 1].find(row =>
    !floor.enemies.some(e => e.state !== 'dead' && e.gx === x && e.gy === row) &&
    !floor.props.some(p => p.gx === x && p.gy === row)
  );
  if (y === undefined) return;
  floor.tiles[y][x] = TileType.Empty;
  floor.props.push(makeProp('npc_keeper', x, y));
}

export function generateFloor(
  level: number,
  seed = 'STORY1',
  forceEndless = false,
  difficulty: DifficultyId = 'normal',
  mutator: MutatorId = 'none'
): FloorData {
  const data =
    forceEndless || level > MAP_TEMPLATES.length
      ? generateProceduralFloor(level, seed)
      : buildTemplateFloor(level, seed);


  // Helper: true only if placing a solid prop at (x,y) cannot sever any corridor, T-junction, or doorway
  const isWalkableFloor = (tx: number, ty: number) =>
    tx >= 0 &&
    ty >= 0 &&
    tx < data.width &&
    ty < data.height &&
    (data.tiles[ty][tx] === TileType.Empty || data.tiles[ty][tx] === TileType.Trap);

  const isSolidKind = (k: Prop['kind']) =>
    k === 'merchant' ||
    k === 'urn' ||
    k === 'chest' ||
    k === 'chest_open' ||
    k === 'mimic_chest' ||
    k === 'shrine' ||
    k === 'shrine_used' ||
    k === 'lever' ||
    k === 'lever_on' ||
    k === 'altar' ||
    k === 'altar_used' ||
    k === 'npc_smith' ||
    k === 'npc_healer' ||
    k === 'npc_gambler' ||
    k === 'lore_tablet';

  const wouldDisconnect = (bx: number, by: number): boolean => {
    const blocked = new Set<string>();
    blocked.add(`${bx},${by}`);
    for (const p of data.props) {
      if (isSolidKind(p.kind)) blocked.add(`${p.gx},${p.gy}`);
    }
    const openNeighbors: [number, number][] = [];
    for (const [dx, dy] of [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ]) {
      const nx = bx + dx;
      const ny = by + dy;
      if (isWalkableFloor(nx, ny) && !blocked.has(`${nx},${ny}`)) {
        openNeighbors.push([nx, ny]);
      }
    }
    if (openNeighbors.length <= 1) return false;
    const seen = new Set<string>();
    const q: [number, number][] = [openNeighbors[0]];
    seen.add(`${openNeighbors[0][0]},${openNeighbors[0][1]}`);
    while (q.length > 0) {
      const [cx, cy] = q.shift()!;
      for (const [dx, dy] of [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ]) {
        const nx = cx + dx;
        const ny = cy + dy;
        const k = `${nx},${ny}`;
        if (seen.has(k) || blocked.has(k)) continue;
        if (!isWalkableFloor(nx, ny)) continue;
        seen.add(k);
        q.push([nx, ny]);
      }
    }
    return openNeighbors.some(([nx, ny]) => !seen.has(`${nx},${ny}`));
  };

  const isNonChokepointEmpty = (x: number, y: number): boolean => {
    if (data.tiles[y][x] !== TileType.Empty) return false;
    if (x === data.spawnX && y === data.spawnY) return false;
    if (x === data.stairsX && y === data.stairsY) return false;
    if (Math.abs(x - data.spawnX) + Math.abs(y - data.spawnY) < 2) return false;
    if (data.enemies.some((e) => e.gx === x && e.gy === y)) return false;
    if (data.props.some((p) => p.gx === x && p.gy === y)) return false;
    const n4 = [
      [x, y - 1],
      [x + 1, y],
      [x, y + 1],
      [x - 1, y],
    ];
    let emptyCount = 0;
    for (const [nx, ny] of n4) {
      const t = data.tiles[ny]?.[nx];
      if (
        t === TileType.Door ||
        t === TileType.LockedDoor ||
        t === TileType.Gate ||
        t === TileType.Stairs ||
        t === TileType.Secret ||
        t === TileType.Trap
      ) {
        return false;
      }
      if (isWalkableFloor(nx, ny)) emptyCount++;
    }
    if (emptyCount < 2) return false;
    return !wouldDisconnect(x, y);
  };

  // Scatter breakable clay urns on open non-chokepoint wall-hugging room cells
  const rng = createRng(hashSeed(`${seed}:URN:${level}`));
  let urnCount = 0;
  for (let y = 1; y < data.height - 1 && urnCount < 5; y++) {
    for (let x = 1; x < data.width - 1 && urnCount < 5; x++) {
      if (!isNonChokepointEmpty(x, y)) continue;
      const adjProp = data.props.some(
        (p) =>
          (isSolidKind(p.kind) || p.kind === 'plate') &&
          Math.abs(p.gx - x) + Math.abs(p.gy - y) === 1
      );
      if (adjProp) continue;
      const neighbors = [
        data.tiles[y - 1][x],
        data.tiles[y + 1][x],
        data.tiles[y][x - 1],
        data.tiles[y][x + 1],
      ];
      const nearWall = neighbors.some((t) => isSolidWall(t));
      if (nearWall && rng() < 0.085) {
        data.props.push(makeProp('urn', x, y));
        urnCount++;
      }
    }
  }

  const getReachableNonSecret = (): Set<string> => {
    const visited = new Set<string>();
    const q: [number, number][] = [[data.spawnX, data.spawnY]];
    visited.add(`${data.spawnX},${data.spawnY}`);
    while (q.length > 0) {
      const [cx, cy] = q.shift()!;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= data.width || ny >= data.height) continue;
        const k = `${nx},${ny}`;
        if (visited.has(k)) continue;
        const t = data.tiles[ny][nx];
        // Don't route into Secret wall pockets or through unopened solid props
        if (isSolidWall(t) || t === TileType.Secret) continue;
        if (data.props.some((p) => p.gx === nx && p.gy === ny && isSolidKind(p.kind))) continue;
        visited.add(k);
        q.push([nx, ny]);
      }
    }
    return visited;
  };

  const isSafeFeatureCell = (x: number, y: number, reach: Set<string>): boolean => {
    if (!reach.has(`${x},${y}`)) return false;
    if (!isNonChokepointEmpty(x, y)) return false;
    for (const [dx, dy] of [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ]) {
      const nx = x + dx;
      const ny = y + dy;
      if (data.props.some((p) => p.gx === nx && p.gy === ny && (isSolidKind(p.kind) || p.kind === 'plate'))) {
        return false;
      }
    }
    return true;
  };

  const featureRng = createRng(hashSeed(`${seed}:FEAT:${level}`));
  const placeFeature = (kind: Prop['kind'], extra?: Partial<Prop>) => {
    const reach = getReachableNonSecret();
    const cells: [number, number][] = [];
    for (let y = 1; y < data.height - 1; y++) {
      for (let x = 1; x < data.width - 1; x++) {
        if (isSafeFeatureCell(x, y, reach)) cells.push([x, y]);
      }
    }
    if (cells.length === 0) return;
    const [fx, fy] = cells[Math.floor(featureRng() * cells.length)];
    const prop = makeProp(kind, fx, fy);
    if (extra?.loreId) prop.loreId = extra.loreId;
    data.props.push(prop);
  };

  // 1. Lore Tablet on every floor
  const loreEntry = data.isEndless
    ? LORE_ENTRIES[Math.floor(featureRng() * LORE_ENTRIES.length)]
    : LORE_ENTRIES[(level - 1) % LORE_ENTRIES.length];
  placeFeature('lore_tablet', { loreId: loreEntry.id });

  // 2. Cursed Altar on key Story floors and ~65% of Endless floors
  const spawnAltar = data.isEndless ? featureRng() < 0.65 : level % 2 === 0 || level === 9;
  if (spawnAltar) {
    placeFeature('altar');
  }

  // 3. Wandering Crypt NPC (Blacksmith, Healer, or Gambler)
  const npcCycle: Prop['kind'][] = ['npc_healer', 'npc_smith', 'npc_gambler'];
  const spawnNpc = data.isEndless ? featureRng() < 0.58 : level !== 5 && level !== 10;
  if (spawnNpc) {
    const npcKind = data.isEndless
      ? npcCycle[Math.floor(featureRng() * npcCycle.length)]
      : npcCycle[(level - 1) % npcCycle.length];
    placeFeature(npcKind);
  }

  addWing(data,isSolidKind);

  // Apply Mimics mutator!
  if (mutator === 'mimics') {
    for (const pr of data.props) {
      if (pr.kind === 'chest' && rng() < 0.68) {
        pr.kind = 'mimic_chest';
      }
    }
  }

  // Apply Hardcore & Turbo enemy scaling
  for (const e of data.enemies) {
    scaleEnemyForRun(e, difficulty, mutator);
  }

  return data;
}

function buildTemplateFloor(level: number, seed = 'STORY1'): FloorData {

  const idx = Math.max(0, Math.min(MAP_TEMPLATES.length - 1, level - 1));
  const meta = FLOOR_META[idx];
  const tpl = MAP_TEMPLATES[idx];
  const height = tpl.length;
  const width = tpl[0].length;

  const tiles: number[][] = [];
  const revealed: boolean[][] = [];
  const torchMap: number[][] = [];
  const enemies: Enemy[] = [];
  const props: Prop[] = [];

  let spawnX = 1;
  let spawnY = 1;
  let stairsX = 1;
  let stairsY = 1;

  for (let y = 0; y < height; y++) {
    const rowT: number[] = [];
    const rowR: boolean[] = [];
    const rowL: number[] = [];
    const line = tpl[y];
    for (let x = 0; x < width; x++) {
      const ch = line[x] ?? '#';
      let t = TileType.Empty;
      let torch = 0;

      if (ch === '#') t = pickWallForBiome(meta.biome, x, y, level);
      else if (ch === 'P') t = TileType.Pillar;
      else if (ch === '?') t = TileType.Secret;
      else if (ch === 'L') t = TileType.LockedDoor;
      else if (ch === 'g') t = TileType.Gate;
      else if (ch === 'D') t = TileType.Door;
      else if (ch === 'X') { t = TileType.Stairs; stairsX = x; stairsY = y; }
      else if (ch === 'T') t = TileType.Trap;
      else if (ch === 'S') { spawnX = x; spawnY = y; }
      else if (ch === 't') { torch = 1; props.push(makeProp('torch', x, y)); }
      else if (ch === 'v') props.push(makeProp('lever', x, y));
      else if (ch === '_') props.push(makeProp('plate', x, y));
      else if (ch === 'K') props.push(makeProp('key', x, y));
      else if (ch === 'C') props.push(makeProp('chest', x, y));
      else if (ch === 'M') props.push(makeProp('mimic_chest', x, y));
      else if (ch === 'H') props.push(makeProp('shrine', x, y));
      else if (ch === '$') props.push(makeProp('merchant', x, y));
      else if (ch === 'G') props.push(makeProp('gold', x, y));
      else if (ch === 'R') props.push(makeProp('relic', x, y));
      else if (ch === '*') props.push(makeProp('potion', x, y));
      else if (ch === 'e') props.push(makeProp('ether', x, y));
      else if (ch === 'b') props.push(makeProp('bones', x, y));
      else if (ch === 'F') { torch = 1; props.push(makeProp('brazier', x, y)); }
      else if (ch === 'B') props.push(makeProp('banner', x, y));
      else if (ch === 'Q') { torch = 1; props.push(makeProp('crystal', x, y)); }
      else if (ch === 'Y') props.push(makeProp('chain', x, y));
      else if (ch === '1') enemies.push(makeEnemy('slime', x, y, level));
      else if (ch === '2') enemies.push(makeEnemy('skeleton', x, y, level));
      else if (ch === '3') enemies.push(makeEnemy('bat', x, y, level));
      else if (ch === '4') enemies.push(makeEnemy('spider', x, y, level));
      else if (ch === '5') enemies.push(makeEnemy('wraith', x, y, level));
      else if (ch === '6') enemies.push(makeEnemy('cultist', x, y, level));
      else if (ch === '7') enemies.push(makeEnemy('golem', x, y, level));
      else if (ch === '8') enemies.push(makeEnemy('sporeling', x, y, level));
      else if (ch === '9') {
        const sentinel = makeEnemy('sentinel', x, y, level);
        // Late templates reuse the frost sprite as an elite, not a second
        // floor boss. Only B6 grants the Sentinel's key and permanent boon.
        if (level > 6) {
          sentinel.name = 'FROST GUARD';
          sentinel.isBoss = false;
          sentinel.hp = sentinel.maxHp = 65;
          sentinel.atk = 2;
          sentinel.xpGold = 55;
        }
        enemies.push(sentinel);
      }
      else if (ch === 'O') enemies.push(makeEnemy('automaton', x, y, level));
      else if (ch === 'W') enemies.push(makeEnemy('warden', x, y, level));
      else if (ch === 'Z') enemies.push(makeEnemy('king', x, y, level));
      else if (ch === 'A') enemies.push(makeEnemy('archon', x, y, level));

      rowT.push(t);
      rowR.push(false);
      rowL.push(torch);
    }
    tiles.push(rowT);
    revealed.push(rowR);
    torchMap.push(rowL);
  }

  // Link every lever/plate to all Gate tiles on this floor + stagger spike rhythms!
  const gateCoords: string[] = [];
  const trapTimers: Record<string, number> = {};
  let trapIdx = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (tiles[y][x] === TileType.Gate) gateCoords.push(`${x},${y}`);
      if (tiles[y][x] === TileType.Trap) {
        trapTimers[`${x},${y}`] = (trapIdx * 0.75) % 2.4;
        trapIdx++;
      }
    }
  }
  const gateLinks: Record<string, string[]> = {};
  for (const pr of props) {
    if ((pr.kind === 'lever' || pr.kind === 'plate') && gateCoords.length > 0) {
      gateLinks[`${pr.gx},${pr.gy}`] = [...gateCoords];
    }
  }

  let spawnDir: Dir = 0;
  for (let d = 0; d < 4; d++) {
    const nx = spawnX + DIR_DX[d];
    const ny = spawnY + DIR_DY[d];
    if (nx >= 0 && ny >= 0 && nx < width && ny < height && !isSolidWall(tiles[ny][nx])) {
      spawnDir = d as Dir;
      break;
    }
  }

  const floorData: FloorData = {
    level,
    name: meta.name,
    biome: meta.biome,
    seed,
    isEndless: false,
    width,
    height,
    tiles,
    revealed,
    torchMap,
    doorAnim: {},
    doorOpening: {},
    spawnX,
    spawnY,
    spawnDir,
    stairsX,
    stairsY,
    enemies,
    props,
    secretFound: false,
    trapTimers,
    gateLinks,
    wallCracks: {},
  };
  revealAround(floorData, spawnX, spawnY, 2);
  return floorData;
}

/**
 * Guaranteed-solvable procedural seeded dungeon generator for Endless Crypt!
 */
export function generateProceduralFloor(level: number, seed: string): FloorData {
  const rng = createRng(hashSeed(`${seed}:B${level}`));
  const width = 15;
  const height = 15;
  const biome = BIOME_CYCLE[(level - 1) % BIOME_CYCLE.length];

  const tiles: number[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => pickWallForBiome(biome, x, y, level))
  );
  const revealed: boolean[][] = Array.from({ length: height }, () => Array(width).fill(false));
  const torchMap: number[][] = Array.from({ length: height }, () => Array(width).fill(0));

  interface Room {
    x: number;
    y: number;
    w: number;
    h: number;
    cx: number;
    cy: number;
  }

  const rooms: Room[] = [];
  const tryCarveRoom = (rx: number, ry: number, rw: number, rh: number): Room => {
    for (let y = ry; y < ry + rh; y++) {
      for (let x = rx; x < rx + rw; x++) {
        if (x > 0 && y > 0 && x < width - 1 && y < height - 1) {
          tiles[y][x] = TileType.Empty;
        }
      }
    }
    return { x: rx, y: ry, w: rw, h: rh, cx: Math.floor(rx + rw / 2), cy: Math.floor(ry + rh / 2) };
  };

  // Fixed 5-room quadrant + central hub layout -> guaranteed fast, readable, zero dead ends!
  const hub = tryCarveRoom(5, 5, 5, 5);
  rooms.push(hub);
  // Decorate hub corners with pillars on some seeds
  if (rng() > 0.35) {
    tiles[6][6] = TileType.Pillar;
    tiles[6][8] = TileType.Pillar;
    tiles[8][6] = TileType.Pillar;
    tiles[8][8] = TileType.Pillar;
  }

  // 4 outer rooms
  rooms.push(tryCarveRoom(1, 1, 3 + (rng() > 0.5 ? 1 : 0), 3));
  rooms.push(tryCarveRoom(10, 1, 4, 3));
  rooms.push(tryCarveRoom(1, 10, 4, 4));
  rooms.push(tryCarveRoom(10, 10, 4, 4));

  // Connect rooms in guaranteed L-corridors
  const carveCorridor = (x1: number, y1: number, x2: number, y2: number) => {
    let x = x1;
    let y = y1;
    while (x !== x2) {
      tiles[y][x] = TileType.Empty;
      x += x2 > x ? 1 : -1;
    }
    while (y !== y2) {
      tiles[y][x] = TileType.Empty;
      y += y2 > y ? 1 : -1;
    }
    tiles[y][x] = TileType.Empty;
  };

  for (let i = 1; i < rooms.length; i++) {
    carveCorridor(hub.cx, hub.cy, rooms[i].cx, rooms[i].cy);
  }
  // Deterministic Fisher-Yates shuffle for outer room roles
  const order = [1, 2, 3, 4];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = order[i];
    order[i] = order[j];
    order[j] = tmp;
  }
  const spawnRoom = rooms[order[0]];
  const keyRoom = rooms[order[1]];
  const lootRoom = rooms[order[2]];
  const bossRoom = rooms[order[3]];

  const spawnX = spawnRoom.cx;
  const spawnY = spawnRoom.cy;

  // Keep the outer perimeter strictly solid walls; place stairs on the far back interior cell of bossRoom
  const stairsX = bossRoom.cx;
  const stairsY = bossRoom.y === 1 ? bossRoom.y : bossRoom.y + bossRoom.h - 1;
  tiles[stairsY][stairsX] = TileType.Stairs;

  const props: Prop[] = [];
  const enemies: Enemy[] = [];
  const occupied = new Set<string>();
  const keyOf = (x: number, y: number) => `${x},${y}`;
  occupied.add(keyOf(spawnX, spawnY));
  occupied.add(keyOf(stairsX, stairsY));
  occupied.add(keyOf(bossRoom.cx, bossRoom.cy));

  // Torches in hub and corners
  const torchSpots: [number, number][] = [
    [hub.x, hub.y],
    [hub.x + hub.w - 1, hub.y + hub.h - 1],
    [spawnRoom.x, spawnRoom.y],
    [bossRoom.x, bossRoom.y],
  ];
  for (const [tx, ty] of torchSpots) {
    if (tiles[ty][tx] === TileType.Empty && !occupied.has(keyOf(tx, ty))) {
      torchMap[ty][tx] = 1;
      props.push(makeProp('torch', tx, ty));
      occupied.add(keyOf(tx, ty));
    }
  }

  const solidPlaced = new Set<string>();
  const isNearDoorway = (r: Room, fx: number, fy: number) => {
    if (Math.abs(fx - stairsX) + Math.abs(fy - stairsY) <= 1) return true;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = fx + dx;
      const ny = fy + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const inside = nx >= r.x && nx < r.x + r.w && ny >= r.y && ny < r.y + r.h;
      if (!inside && !isSolidWall(tiles[ny][nx])) return true;
    }
    return false;
  };
  const touchesSolidProp = (fx: number, fy: number) => {
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      if (solidPlaced.has(keyOf(fx + dx, fy + dy))) return true;
    }
    return false;
  };

  // Place a brass key & locked door on hub edge? Keep unlocked if boss present, else lock a random inner alcove!
  const placeFreeInRoom = (
    r: Room,
    fn: (x: number, y: number) => void,
    minDistFromSpawn = 0,
    solid = false
  ) => {
    // Prefer outer-edge non-doorway cells for solid props so rooms stay completely navigable
    const candidates: [number, number][] = [];
    for (let fy = r.y; fy < r.y + r.h; fy++) {
      for (let fx = r.x; fx < r.x + r.w; fx++) {
        if (tiles[fy][fx] !== TileType.Empty || occupied.has(keyOf(fx, fy))) continue;
        if (minDistFromSpawn > 0 && Math.abs(fx - spawnX) + Math.abs(fy - spawnY) < minDistFromSpawn) {
          continue;
        }
        if (solid && isNearDoorway(r, fx, fy)) continue;
        candidates.push([fx, fy]);
      }
    }
    if (solid) {
      const spaced = candidates.filter(([fx, fy]) => !touchesSolidProp(fx, fy));
      if (spaced.length > 0) {
        const [fx, fy] = spaced[Math.floor(rng() * spaced.length)];
        occupied.add(keyOf(fx, fy));
        solidPlaced.add(keyOf(fx, fy));
        fn(fx, fy);
        return;
      }
    }
    if (candidates.length > 0) {
      const [fx, fy] = candidates[Math.floor(rng() * candidates.length)];
      occupied.add(keyOf(fx, fy));
      if (solid) solidPlaced.add(keyOf(fx, fy));
      fn(fx, fy);
      return;
    }
    for (let tries = 0; tries < 28; tries++) {
      const fx = r.x + Math.floor(rng() * r.w);
      const fy = r.y + Math.floor(rng() * r.h);
      if (minDistFromSpawn > 0 && Math.abs(fx - spawnX) + Math.abs(fy - spawnY) < minDistFromSpawn) continue;
      if (tiles[fy][fx] === TileType.Empty && !occupied.has(keyOf(fx, fy))) {
        occupied.add(keyOf(fx, fy));
        if (solid) solidPlaced.add(keyOf(fx, fy));
        fn(fx, fy);
        return;
      }
    }
  };

  placeFreeInRoom(keyRoom, (x, y) => props.push(makeProp('key', x, y)));
  placeFreeInRoom(keyRoom, (x, y) => props.push(makeProp('merchant', x, y)), 0, true);
  placeFreeInRoom(
    lootRoom,
    (x, y) => props.push(makeProp(rng() > 0.35 ? 'chest' : 'mimic_chest', x, y)),
    0,
    true
  );
  placeFreeInRoom(lootRoom, (x, y) => props.push(makeProp('shrine', x, y)), 0, true);
  placeFreeInRoom(hub, (x, y) => props.push(makeProp('gold', x, y)));
  placeFreeInRoom(hub, (x, y) => props.push(makeProp(rng() > 0.45 ? 'ether' : 'potion', x, y)));

  // Carve a cracked secret wall pocket right beside the hub north/south wall!
  const gateLinks: Record<string, string[]> = {};
  const secretY = rng() > 0.5 ? 2 : 12;
  const secretX = 7;
  if (tiles[secretY][secretX] !== TileType.Empty) {
    const doorY = secretY === 2 ? 4 : 10;
    const midY = secretY === 2 ? 3 : 11;
    tiles[secretY][secretX] = TileType.Empty;
    tiles[midY][secretX] = TileType.Empty;
    tiles[doorY][secretX] = TileType.Secret;
    props.push(makeProp('relic', secretX, secretY));
    props.push(makeProp('gold', secretX, midY));
    occupied.add(keyOf(secretX, secretY));
    occupied.add(keyOf(secretX, midY));
  }

  // Opposite edge gets a guaranteed lever/plate iron portcullis vault!
  const vaultY = secretY === 2 ? 12 : 2;
  const vaultGateY = vaultY === 12 ? 10 : 4;
  const vaultMidY = vaultY === 12 ? 11 : 3;
  const trigX = 7;
  const trigY = vaultY === 12 ? 8 : 6;
  if (
    !occupied.has(keyOf(7, vaultY)) &&
    !occupied.has(keyOf(7, vaultGateY)) &&
    tiles[trigY][trigX] === TileType.Empty &&
    !occupied.has(keyOf(trigX, trigY))
  ) {
    tiles[vaultY][7] = TileType.Empty;
    tiles[vaultMidY][7] = TileType.Empty;
    tiles[vaultGateY][7] = TileType.Gate;
    props.push(makeProp('potion', 7, vaultY));
    occupied.add(keyOf(7, vaultY));
    // Place guaranteed reachable pressure plate or lever inside central hub
    const triggerKind = rng() > 0.5 ? 'plate' : 'lever';
    props.push(makeProp(triggerKind, trigX, trigY));
    occupied.add(keyOf(trigX, trigY));
    gateLinks[`${trigX},${trigY}`] = [`7,${vaultGateY}`];
  }

  // Decorative biome atmosphere prop in hub (placed after vault trigger so it never blocks it)
  placeFreeInRoom(hub, (x, y) => {
    const deco = biome === 'frost' || biome === 'fungal' || biome === 'void'
      ? 'crystal'
      : biome === 'clock' || biome === 'ash'
        ? 'brazier'
        : biome === 'storm'
          ? 'chain'
          : 'banner';
    if (deco === 'brazier' || deco === 'crystal') torchMap[y][x] = 1;
    props.push(makeProp(deco, x, y));
  });

  // Traps inside hub walkways with staggered spike rhythms
  const trapTimers: Record<string, number> = {};
  if (tiles[7][5] === TileType.Empty && !occupied.has(keyOf(5, 7))) {
    tiles[7][5] = TileType.Trap;
    trapTimers['5,7'] = 0;
  }
  if (tiles[7][9] === TileType.Empty && !occupied.has(keyOf(9, 7))) {
    tiles[7][9] = TileType.Trap;
    trapTimers['9,7'] = 1.2;
  }

  // Enemies scaling by endless depth!
  const enemyPool: EnemyKind[] =
    level >= 10
      ? ['wraith', 'cultist', 'golem', 'sporeling', 'spider']
      : level >= 8
        ? ['skeleton', 'wraith', 'cultist', 'golem', 'sporeling', 'spider']
        : level >= 6
          ? ['spider', 'skeleton', 'bat', 'wraith', 'cultist', 'golem']
          : ['slime', 'spider', 'skeleton', 'bat', 'wraith'];

  enemyPool.push(...unlockedThreats(level));
  const totalFoes = Math.min(8, 4 + Math.floor(level / 3));
  for (let i = 0; i < totalFoes; i++) {
    const r = rooms[i % 2 === 0 ? 0 : order[(i % 3) + 1]];
    placeFreeInRoom(
      r,
      (x, y) => {
        const kind = enemyPool[Math.floor(rng() * enemyPool.length)];
        enemies.push(makeEnemy(kind, x, y, level, rng));
      },
      2
    );
  }

  // Boss every 3rd endless floor (rotating Warden, Sentinel, Automaton, King, Archon!)
  if (level % 3 === 0) {
    const bossCycle: EnemyKind[] = ['warden', 'sentinel', 'automaton', 'king', 'archon'];
    const bossKind = bossCycle[Math.floor(level / 3) % bossCycle.length];
    enemies.push(makeEnemy(bossKind, bossRoom.cx, bossRoom.cy, level, rng));
  }

  let spawnDir: Dir = 0;
  for (let d = 0; d < 4; d++) {
    const nx = spawnX + DIR_DX[d];
    const ny = spawnY + DIR_DY[d];
    if (nx >= 0 && ny >= 0 && nx < width && ny < height && !isSolidWall(tiles[ny][nx])) {
      spawnDir = d as Dir;
      break;
    }
  }

  const floorData: FloorData = {
    level,
    name: `B${level} ${BIOME_LABELS[biome]}`,
    biome,
    seed,
    isEndless: true,
    width,
    height,
    tiles,
    revealed,
    torchMap,
    doorAnim: {},
    doorOpening: {},
    spawnX,
    spawnY,
    spawnDir,
    stairsX,
    stairsY,
    enemies,
    props,
    secretFound: false,
    trapTimers,
    gateLinks,
    wallCracks: {},
  };
  revealAround(floorData, spawnX, spawnY, 2);
  return floorData;
}

export function revealAround(floor: FloorData, cx: number, cy: number, radius = 2): void {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx >= 0 && ny >= 0 && nx < floor.width && ny < floor.height) {
        if (dx * dx + dy * dy <= radius * radius + 1) {
          if (floor.veil?.cells.includes(nx+','+ny)) continue;
          floor.revealed[ny][nx] = true;
        }
      }
    }
  }
}

export function isTileBlockingMove(floor: FloorData, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= floor.width || y >= floor.height) return true;
  const t = floor.tiles[y][x];
  return (
    isSolidWall(t) ||
    t === TileType.LockedDoor ||
    t === TileType.Door ||
    t === TileType.Gate ||
    t === TileType.Stairs ||
    t === TileType.Ascent ||
    t === TileType.BossGate
  );
}

export function isTileBlockingRay(floor: FloorData, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= floor.width || y >= floor.height) return true;
  const t = floor.tiles[y][x];
  return t !== TileType.Empty && t !== TileType.Trap;
}
