import type { Item, Pack } from './inventory';
export const SCREEN_W = 160;
export const SCREEN_H = 144;
export const VIEW_H = 112;
export const HUD_Y = VIEW_H;
export const HUD_H = SCREEN_H - VIEW_H; // 32px

export const TEX_SIZE = 32;

export type PaletteId = 'crypt' | 'dmg' | 'pocket' | 'light' | 'amber' | 'blood';

export interface Palette {
  id: PaletteId;
  name: string;
  short: string;
  colors: [[number, number, number], [number, number, number], [number, number, number], [number, number, number]];
  hex: [string, string, string, string];
  led: string;
}

export const PALETTES: Record<PaletteId, Palette> = {
  crypt: {
    id: 'crypt', name: 'Candlelight', short: 'LIT',
    colors: [[9,11,13],[51,61,61],[132,138,117],[239,225,191]],
    hex: ['#090b0d','#333d3d','#848a75','#efe1bf'], led: '#e46941',
  },
  dmg: {
    id: 'dmg',
    name: 'Soft Olive',
    short: 'DMG',
    colors: [
      [26, 38, 30],
      [62, 86, 66],
      [130, 152, 112],
      [194, 206, 168],
    ],
    hex: ['#1a261e', '#3e5642', '#829870', '#c2cea8'],
    led: '#c9504a',
  },
  pocket: {
    id: 'pocket',
    name: 'Warm Silver',
    short: 'PKT',
    colors: [
      [28, 30, 35],
      [78, 83, 90],
      [148, 154, 158],
      [212, 215, 210],
    ],
    hex: ['#1c1e23', '#4e535a', '#949a9e', '#d4d7d2'],
    led: '#cf5353',
  },
  light: {
    id: 'light',
    name: 'Muted Teal',
    short: 'LGT',
    colors: [
      [20, 38, 42],
      [44, 86, 92],
      [104, 154, 152],
      [186, 216, 210],
    ],
    hex: ['#14262a', '#2c565c', '#689a98', '#bad8d2'],
    led: '#58c4a6',
  },
  amber: {
    id: 'amber',
    name: 'Soft Sepia',
    short: 'AMB',
    colors: [
      [34, 25, 18],
      [90, 65, 42],
      [164, 124, 74],
      [220, 194, 146],
    ],
    hex: ['#221912', '#5a412a', '#a47c4a', '#dcc292'],
    led: '#d99043',
  },
  blood: {
    id: 'blood',
    name: 'Dusty Wine',
    short: 'BLD',
    colors: [
      [34, 20, 25],
      [86, 48, 59],
      [156, 98, 108],
      [216, 180, 179],
    ],
    hex: ['#221419', '#56303b', '#9c626c', '#d8b4b3'],
    led: '#d15a6c',
  },
};

export const PALETTE_ORDER: PaletteId[] = ['crypt', 'dmg', 'pocket', 'light', 'amber', 'blood'];

export const enum TileType {
  Empty = 0,
  Brick = 1,
  Moss = 2,
  Skull = 3,
  Secret = 4,
  Pillar = 5,
  LockedDoor = 6,
  Door = 7,
  Stairs = 8,
  Trap = 9,
  BossGate = 10,
  Cistern = 11,
  Ash = 12,
  Gate = 13,
  Frost = 14,
  Fungal = 15,
  Clock = 16,
  Storm = 17,
  Void = 18,
  Ascent = 19,
}

export type BiomeId =
  | 'moss'
  | 'bone'
  | 'cistern'
  | 'ash'
  | 'ossuary'
  | 'frost'
  | 'fungal'
  | 'clock'
  | 'storm'
  | 'void';

export type DifficultyId = 'normal' | 'hardcore';

export type MutatorId = 'none' | 'darkness' | 'glass' | 'turbo' | 'mimics';

export interface MutatorDef {
  id: MutatorId;
  short: string;
  labelEn: string;
  labelId: string;
  descEn: string;
  descId: string;
}

export const MUTATORS: MutatorDef[] = [
  { id: 'none', short: 'OFF', labelEn: 'None', labelId: 'Normal', descEn: 'Standard rules', descId: 'Aturan standar' },
  { id: 'darkness', short: 'DRK', labelEn: 'Darkness', labelId: 'Gelap', descEn: 'Low torch light', descId: 'Obor redup' },
  { id: 'glass', short: 'GLS', labelEn: 'Glass', labelId: 'Kaca', descEn: '+60% ATK, -2 HP', descId: '+60% ATK, -2 HP' },
  { id: 'turbo', short: 'TRB', labelEn: 'Turbo', labelId: 'Cepat', descEn: 'Fast foes', descId: 'Musuh lincah' },
  { id: 'mimics', short: 'MIM', labelEn: 'Mimics', labelId: 'Mimic', descEn: 'Sneaky chests', descId: 'Banyak peti palsu' },
];

export type MusicTrackId = 'auto' | 'crypt' | 'cistern' | 'ash' | 'boss' | 'silent';

export const MUSIC_TRACKS: { id: MusicTrackId; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'crypt', label: 'Crypt' },
  { id: 'cistern', label: 'Cistern' },
  { id: 'ash', label: 'Ash' },
  { id: 'boss', label: 'Boss' },
  { id: 'silent', label: 'Off' },
];

export type RelicId = 'fang' | 'lantern' | 'aegis_rune' | 'compass' | 'ember_ring';

export interface RelicDef {
  id: RelicId;
  short: string;
  name: string;
  descEn: string;
  descId: string;
}

export const RELICS: Record<RelicId, RelicDef> = {
  fang: { id: 'fang', short: 'FANG', name: 'Vampire Fang', descEn: '+1 HP per 3 kills', descId: '+1 HP tiap 3 kill' },
  lantern: { id: 'lantern', short: 'LNTN', name: 'Ghost Lantern', descEn: 'Brighter vision', descId: 'Cahaya lebih luas' },
  aegis_rune: { id: 'aegis_rune', short: 'THRN', name: 'Thorn Rune', descEn: 'Melee parry deals 5 DMG', descId: 'Parry jarak dekat balas 5 DMG' },
  compass: { id: 'compass', short: 'WAYF', name: 'Wayfinder', descEn: 'Marks stairs on compass', descId: 'Penanda tangga' },
  ember_ring: { id: 'ember_ring', short: 'EMBR', name: 'Ember Ring', descEn: 'Slashes can burn foes', descId: 'Tebasan bisa membakar' },
};

export const RELIC_ORDER: RelicId[] = ['fang', 'lantern', 'aegis_rune', 'compass', 'ember_ring'];

export type HeroClassId = 'knight' | 'pyro' | 'rogue';

export type SpellId = 'firebolt' | 'frost' | 'mend' | 'thunder';

export interface SpellDef {
  id: SpellId;
  name: string;
  short: string;
  mpCost: number;
  cooldown: number;
  desc: string;
}

export const SPELLS: Record<SpellId, SpellDef> = {
  firebolt: { id: 'firebolt', name: 'FIREBOLT', short: 'FIRE', mpCost: 22, cooldown: 0.7, desc: 'SEARING ORB' },
  frost: { id: 'frost', name: 'FROST NOVA', short: 'FRST', mpCost: 28, cooldown: 0.75, desc: 'FREEZE NEAR FOES' },
  mend: { id: 'mend', name: 'MEND LIGHT', short: 'MEND', mpCost: 34, cooldown: 0.9, desc: 'HEAL +2 HP' },
  thunder: { id: 'thunder', name: 'SMITE BOLT', short: 'BOLT', mpCost: 36, cooldown: 0.65, desc: 'HEAVY ARC DMG' },
};

export function getEffectiveSpellMpCost(spell: SpellId, offhand: OffhandKind): number {
  const base = SPELLS[spell].mpCost;
  return offhand === 'grimoire' ? Math.max(8, Math.round(base * 0.8)) : base;
}

export interface HeroClassDef {
  id: HeroClassId;
  name: string;
  short: string;
  hp: number;
  mp: number;
  mpRegen: number;
  atk: number;
  critChance: number;
  parryBonus: number;
  weapon: WeaponKind;
  spell: SpellId;
  perk: string;
}

export const HERO_CLASSES: Record<HeroClassId, HeroClassDef> = {
  knight: {
    id: 'knight', name: 'KNIGHT', short: 'KNT', hp: 8, mp: 48, mpRegen: 5.5, atk: 7,
    critChance: 0.12, parryBonus: 0.05, weapon: 'shortsword', spell: 'mend', perk: '+HP +PARRY',
  },
  pyro: {
    id: 'pyro', name: 'PYROMANCER', short: 'PYR', hp: 5, mp: 90, mpRegen: 10.5, atk: 6,
    critChance: 0.15, parryBonus: 0, weapon: 'shortsword', spell: 'firebolt', perk: '+MP FIREBOLT',
  },
  rogue: {
    id: 'rogue', name: 'ROGUE', short: 'ROG', hp: 6, mp: 64, mpRegen: 7.5, atk: 7,
    critChance: 0.22, parryBonus: 0.02, weapon: 'shortsword', spell: 'frost', perk: '+CRIT FROST',
  },
};

export const HERO_CLASS_ORDER: HeroClassId[] = ['knight', 'pyro', 'rogue'];

export type GameMode =
  | 'TITLE'
  | 'CLASS_SELECT'
  | 'PLAYING'
  | 'PACK'
  | 'MAP'
  | 'PAUSED'
  | 'CHOICE'
  | 'SHOP'
  | 'ENCOUNTER'
  | 'FLOOR_TRANSITION'
  | 'VICTORY'
  | 'GAME_OVER';

export type Dir = 0 | 1 | 2 | 3;

export const DIR_DX: [number, number, number, number] = [0, 1, 0, -1];
export const DIR_DY: [number, number, number, number] = [-1, 0, 1, 0];
export const DIR_ANGLE: [number, number, number, number] = [
  -Math.PI / 2,
  0,
  Math.PI / 2,
  Math.PI,
];

export type EnemyKind =
  | 'hound'
  | 'widow'
  | 'leech'
  | 'slime'
  | 'skeleton'
  | 'bat'
  | 'spider'
  | 'wraith'
  | 'cultist'
  | 'golem'
  | 'mimic'
  | 'warden'
  | 'king'
  | 'sentinel'
  | 'sporeling'
  | 'automaton'
  | 'archon';

export interface Enemy {
  id: number;
  kind: EnemyKind;
  name: string;
  gx: number;
  gy: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  atk: number;
  speed: number;
  state: 'idle' | 'windup' | 'attack' | 'stagger' | 'frozen' | 'hurt' | 'dead';
  timer: number;
  actionCooldown: number;
  hitFlash: number;
  burnTimer?: number;
  burnTick?: number;
  shockTimer?: number;
  resolute?: boolean;
  armorBroken?: boolean;
  parried?: boolean;
  windupDuration?: number;
  strikeTime?: number;
  investigating?: number;
  aim?: [number, number];
  lastSeen?: [number, number];
  pattern?: number;
  retreated?: boolean;
  telegraphKind?: 'slam' | 'volley' | 'charge' | 'nova' | 'toll' | 'drain';
  animPhase: number;
  eliteLoot?: Item[];
  isBoss?: boolean;
  xpGold: number;
  range: number;
  phase?: number;
}

export type PropKind =
  | 'loot'
  | 'chest'
  | 'chest_open'
  | 'mimic_chest'
  | 'shrine'
  | 'shrine_used'
  | 'altar'
  | 'altar_used'
  | 'merchant'
  | 'npc_keeper'
  | 'npc_smith'
  | 'npc_healer'
  | 'npc_gambler'
  | 'lore_tablet'
  | 'key'
  | 'potion'
  | 'ether'
  | 'gold'
  | 'relic'
  | 'urn'
  | 'lever'
  | 'lever_on'
  | 'plate'
  | 'plate_on'
  | 'torch'
  | 'bones'
  | 'brazier'
  | 'banner'
  | 'crystal'
  | 'chain';

export interface Prop {
  item?: Item;
  id: number;
  kind: PropKind;
  gx: number;
  gy: number;
  x: number;
  y: number;
  used?: boolean;
  bets?: number;
  bobOffset?: number;
  gateGroup?: number;
  loreId?: string;
}

export interface Projectile {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fromPlayer: boolean;
  dmg: number;
  life: number;
  kind: 'orb' | 'fire' | 'frost' | 'bolt';
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: 0 | 1 | 2 | 3;
}

export interface FloatingText {
  text: string;
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
  color: 0 | 1 | 2 | 3;
}

export interface UpgradeChoice {
  id: string;
  title: string;
  desc: string;
  icon: 'sword' | 'shield' | 'heart' | 'wand' | 'spell' | 'armor' | 'offhand';
}

export interface ShopItem {
  id: string;
  title: string;
  desc: string;
  cost: number;
  sold?: boolean;
}

export type EncounterKind = 'keeper' | 'altar' | 'smith' | 'healer' | 'gambler' | 'lore';

export interface EncounterOption {
  id: string;
  label: string;
  sub: string;
  cost?: number;
  disabled?: boolean;
}

export interface EncounterState {
  kind: EncounterKind;
  title: string;
  lines: string[];
  options: EncounterOption[];
  propId?: number;
  loreId?: string;
}

export interface LoreEntry {
  id: string;
  title: string;
  screenLines: string[];
  textEn: string;
  textId: string;
}

export const LORE_ENTRIES: LoreEntry[] = [
  { id: 'moss_oath', title: 'Moss Oath', screenLines: ['THREE BELLS RANG', 'BEFORE THE STONE', 'SWALLOWED THE SUN.'], textEn: 'Three bells rang before the mossy stone swallowed the sun above.', textId: 'Tiga lonceng berbunyi sebelum batu berlumut menelan matahari di atas.' },
  { id: 'bone_tally', title: 'Bone Tally', screenLines: ['EACH SKULL CARVED', 'KEEPS ONE NAME', 'FROM THE FALL.'], textEn: 'Each skull set into the Bone Cell remembers one fallen guard.', textId: 'Setiap tengkorak di Sel Tulang menyimpan nama satu penjaga yang gugur.' },
  { id: 'cistern_tide', title: 'Cistern Tide', screenLines: ['FROZEN WATERS', 'HOLD NO REFLECTION', 'ONLY ECHOES.'], textEn: 'The flooded cistern answers lanterns with ripples from below.', textId: 'Air cistern yang tergenang memantulkan riak dari kedalaman tak terlihat.' },
  { id: 'ash_furnace', title: 'Ash Furnace', screenLines: ['FIRE AND FROST', 'BIRTH THE STEAM', 'THAT BLINDS ALL.'], textEn: 'Scribes wrote that Fire and Frost collide in blinding steam.', textId: 'Para juru tulis mencatat Api dan Es melahirkan uap yang membutakan.' },
  { id: 'ossuary_crown', title: 'Hollow Crown', screenLines: ['THE KING STAYS', 'STANDING LONG', 'AFTER HE DIES.'], textEn: 'The Ossuary King wears no breath, only iron vows and dust.', textId: 'Raja Ossuary tak lagi bernapas, hanya memegang sumpah besi dan debu.' },
  { id: 'frost_seal', title: 'Glacier Seal', screenLines: ['LIGHTNING SHATTERS', 'WHAT FROST BINDS', 'INTO SILENCE.'], textEn: 'Thunder strikes shatter frozen armor twice as cleanly.', textId: 'Sambar petir memecahkan tubuh beku dengan kehancuran berlipat.' },
  { id: 'fungal_hymn', title: 'Myco Hymn', screenLines: ['BREATHE SHALLOW', 'WHERE THE CAPS', 'GLOW AT MIDNIGHT.'], textEn: 'Myco shades grow wherever torches burn too low for too long.', textId: 'Jamur bayangan tumbuh saat obor dibiarkan redup terlalu lama.' },
  { id: 'clock_gear', title: 'Brass Heart', screenLines: ['ONE EXTRA TOOTH', 'TURNS THE CRYPT', 'TOWARD THE VOID.'], textEn: 'The Brass Colossus winds the crypt gears downward every hour.', textId: 'Kolosus Kuningan memutar roda kripta makin dalam setiap jam.' },
  { id: 'storm_arc', title: 'Sky Coil', screenLines: ['BURN THEN SMITE', 'TO SET THE HALL', 'ABLAZE IN ARCS.'], textEn: 'Flame and lightning trigger overload blasts across nearby foes.', textId: 'Api dan petir memicu ledakan overload yang menyambar musuh sekitar.' },
  { id: 'void_pact', title: 'Rift Mirror', screenLines: ['NO ALTAR GIVES', 'FREE STRENGTH.', 'PAY WITH BLOOD.'], textEn: 'Every cursed altar trades vitality for sharp power or gold.', textId: 'Setiap altar terkutuk menukar darahmu dengan kekuatan atau emas.' },
];

export interface FloorData {
  shortcut?: { button:string; x:number; y:number };
  veil?: { wall:string; cells:string[] };
  seal?: { gate:string; switches:string[] };

  level: number;
  name: string;
  biome: BiomeId;
  seed: string;
  isEndless: boolean;
  width: number;
  height: number;
  tiles: number[][];
  revealed: boolean[][];
  torchMap: number[][];
  /** Animated sliding door progress (0 = closed, 1 = fully raised/open) */
  doorAnim: Record<string, number>;
  doorOpening: Record<string, boolean>;
  spawnX: number;
  spawnY: number;
  spawnDir: Dir;
  stairsX: number;
  stairsY: number;
  enemies: Enemy[];
  props: Prop[];
  secretFound: boolean;
  trapTimers: Record<string, number>;
  /** Maps lever/plate "x,y" to list of gate "gx,gy" coordinates */
  gateLinks: Record<string, string[]>;
  /** Tracks chipped hits (1..2) on breakable secret cracked walls */
  wallCracks: Record<string, number>;
}

export type WeaponKind =
  | 'staff'
  | 'axe'
  | 'mace'
  | 'spear'
  | 'greatsword'
  | 'knife'
  | 'shortsword'
  | 'cleaver'
  | 'sunblade'
  | 'voidblade'
  | 'frostaxe'
  | 'bloodfang';

export type OffhandKind = 'buckler' | 'tower' | 'dagger' | 'grimoire' | 'torchblade';

export type ArmorKind = 'tunic' | 'leather' | 'ironplate' | 'shadowcloak' | 'dragonscale';

export interface GearMeta {
  name: string;
  short: string;
  descEn: string;
  descId: string;
}

export const WEAPON_META: Record<WeaponKind, GearMeta> = {
  knife: { name: 'Dirk', short: 'KNIF', descEn: 'Quick / crit +14%', descId: 'Quick / crit +14%' },
  greatsword: { name: 'Greatsword', short: 'GREA', descEn: 'Cleave and stagger', descId: 'Cleave and stagger' },
  spear: { name: 'Spear', short: 'SPEA', descEn: 'Reach 2', descId: 'Reach 2' },
  mace: { name: 'Mace', short: 'MACE', descEn: 'Break and pierce', descId: 'Break and pierce' },
  axe: { name: 'War axe', short: 'AXE', descEn: 'High stamina cost', descId: 'High stamina cost' },
  staff: { name: 'Ash staff', short: 'STAF', descEn: 'Spell boost', descId: 'Spell boost' },
  shortsword: { name: 'Short Sword', short: 'SWORD', descEn: 'Balanced blade', descId: 'Pedang seimbang' },
  cleaver: { name: 'Iron Cleaver', short: 'CLVR', descEn: '+2 ATK heavy chop', descId: '+2 ATK tebasan berat' },
  sunblade: { name: 'Sunblade', short: 'SUNB', descEn: '+3 ATK, heavy burns', descId: '+3 ATK, bakar' },
  voidblade: { name: 'Voidblade', short: 'VOID', descEn: '+5 ATK, reach 2, +6% crit', descId: '+5 ATK, jarak 2, +6% kritis' },
  frostaxe: { name: 'Frost Axe', short: 'FRAX', descEn: '+5 ATK, heavy freezes', descId: '+5 ATK, membekukan' },
  bloodfang: { name: 'Bloodfang', short: 'BFNG', descEn: '+3 ATK, crit kill heals', descId: '+3 ATK, kill kritis +1 HP' },
};

export const OFFHAND_META: Record<OffhandKind, GearMeta> = {
  buckler: { name: 'Buckler', short: 'BKLR', descEn: 'Standard guard/parry', descId: 'Tameng standar' },
  tower: { name: 'Tower Shield', short: 'TOWR', descEn: '+DEF & wide parry', descId: '+DEF & parry lebar' },
  dagger: { name: 'Twin Dagger', short: 'DW:D', descEn: '+10% crit / +20% hit', descId: '+10% kritis / +20% serangan' },
  grimoire: { name: 'Grimoire', short: 'TOME', descEn: '+30% MP regen, +20% spell', descId: '+30% MP regen, +20% sihir' },
  torchblade: { name: 'Ember Blade', short: 'DW:F', descEn: '+15% hit / burn', descId: '+15% serangan / bakar' },
};

export const ARMOR_META: Record<ArmorKind, GearMeta> = {
  tunic: { name: 'Tunic', short: 'TUNC', descEn: 'Light starter cloth', descId: 'Kain ringan awal' },
  leather: { name: 'Leather Mail', short: 'LTHR', descEn: '+2 Max HP, +stamina', descId: '+2 Max HP, +stamina' },
  ironplate: { name: 'Iron Plate', short: 'IRON', descEn: '-1 DMG / slower STA', descId: '-1 DMG / STA lambat' },
  shadowcloak: { name: 'Shadow Cloak', short: 'SHDW', descEn: '+12% crit, no poison', descId: '+12% crit, kebal racun' },
  dragonscale: { name: 'Dragonscale', short: 'DRGN', descEn: '-1 DMG +2 HP / NO PSN SLOW STA', descId: '-1 DMG +2 HP / kebal racun / STA lambat' },
};

export interface PlayerState {
  gearVersion?: number;
  pack: Pack;
  stepStrike?: number;
  bloodied?: WeaponKind;
  dents?: number;
  keeperRescued?: boolean;
  heroClass: HeroClassId;
  difficulty: DifficultyId;
  mutator: MutatorId;
  gx: number;
  gy: number;
  dir: Dir;
  x: number;
  y: number;
  angle: number;
  fromX: number;
  fromY: number;
  fromAngle: number;
  moveT: number;
  moveDur: number;
  stepCooldown: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  mpRegen: number;
  stamina: number;
  maxStamina: number;
  staminaRegen: number;
  regenDelay: number;
  exhausted: number;
  parryCooldown: number;
  potionCooldown: number;
  mpReserve: number;
  curseKillsLeft: number;
  atk: number;
  critChance: number;
  parryBonus: number;
  weapon: WeaponKind;
  offhand: OffhandKind;
  armor: ArmorKind;
  spell: SpellId;
  spellsUnlocked: SpellId[];
  spellCooldown: number;
  passiveRelics: RelicId[];
  killStreakForHeal: number;
  dryKills?: number;
  poisonTimer: number;
  poisonTick: number;
  shieldTier: number;
  keys: number;
  potions: number;
  gold: number;
  relics: number;
  score: number;
  kills: number;
  secrets: number;
  parries: number;
  spellsCast: number;
  attackTimer: number;
  attackDur: number;
  attackCombo: number;
  recoil: number;
  castFlash: number;
  blockActive: boolean;
  blockTimer: number;
  hurtFlash: number;
  healFlash: number;
  bobPhase: number;
  bumpX: number;
  bumpY: number;
  invulnTimer: number;
  mood: 'calm' | 'hit' | 'grin' | 'low' | 'guard';
  moodTimer: number;
  combosHit: number;
  floorCurseSpeed: number;
  altarPacts: number;
  chargeRatio: number;
  chargeReady: boolean;
  heavySlashFlash: number;
}

export type AchievementId =
  | 'first_blood'
  | 'parry_ace'
  | 'secret_finder'
  | 'mimic_slayer'
  | 'spell_weaver'
  | 'shopper'
  | 'warden_bane'
  | 'crypt_king'
  | 'endless_delver'
  | 'rich_raider'
  | 'dual_wielder'
  | 'frost_breaker'
  | 'clock_smasher'
  | 'void_slayer'
  | 'combo_master'
  | 'pact_bearer'
  | 'lore_keeper';

export interface AchievementDef {
  id: AchievementId;
  title: string;
  descEn: string;
  descId: string;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_blood', title: 'First Blood', descEn: 'Slay your first foe', descId: 'Kalahkan musuh pertama' },
  { id: 'parry_ace', title: 'Iron Reflex', descEn: 'Land 3 perfect parries', descId: 'Lakukan 3 parry sempurna' },
  { id: 'secret_finder', title: 'Wall Breaker', descEn: 'Find a secret room', descId: 'Temukan ruangan rahasia' },
  { id: 'mimic_slayer', title: 'Chest Hunter', descEn: 'Defeat a Mimic', descId: 'Kalahkan peti Mimic' },
  { id: 'spell_weaver', title: 'Dot Mage', descEn: 'Cast 5 magic spells', descId: 'Gunakan 5 sihir' },
  { id: 'combo_master', title: 'Alchemist', descEn: 'Trigger an elemental combo', descId: 'Picu combo elemen sihir' },
  { id: 'pact_bearer', title: 'Hexed Soul', descEn: 'Accept a Cursed Altar pact', descId: 'Ambil pact Altar Terkutuk' },
  { id: 'lore_keeper', title: 'Lore Seeker', descEn: 'Read 3 Lore Tablets', descId: 'Baca 3 Tablet Lore' },
  { id: 'shopper', title: 'Crypt Patron', descEn: 'Buy from the Merchant', descId: 'Belanja di Pedagang' },
  { id: 'warden_bane', title: 'Warden Bane', descEn: 'Slay the Iron Warden', descId: 'Kalahkan Iron Warden' },
  { id: 'crypt_king', title: 'Crypt Sovereign', descEn: 'Defeat the Ossuary King', descId: 'Kalahkan Ossuary King' },
  { id: 'dual_wielder', title: 'Twin Fangs', descEn: 'Equip a dual-wield offhand', descId: 'Pakai senjata tangan kiri' },
  { id: 'frost_breaker', title: 'Glacier Bane', descEn: 'Slay a Frost Sentinel', descId: 'Kalahkan Frost Sentinel' },
  { id: 'clock_smasher', title: 'Gear Breaker', descEn: 'Defeat the Brass Colossus', descId: 'Kalahkan Brass Colossus' },
  { id: 'void_slayer', title: 'Void Sovereign', descEn: 'Defeat the Void Archon', descId: 'Kalahkan Void Archon' },
  { id: 'endless_delver', title: 'Endless Diver', descEn: 'Reach Endless floor B11+', descId: 'Capai Endless lantai B11+' },
  { id: 'rich_raider', title: 'Gold Hoarder', descEn: 'Hold 200+ gold in a run', descId: 'Kumpulkan 200+ gold dalam 1 run' },
];

export interface BestiaryMeta {
  kind: EnemyKind;
  name: string;
  biome: string;
  roleEn: string;
  roleId: string;
}

export const BESTIARY_LIST: BestiaryMeta[] = [
  { kind: 'slime', name: 'Moss Slime', biome: 'B1+', roleEn: 'Bouncy melee hopper', roleId: 'Monster lompat jarak dekat' },
  { kind: 'skeleton', name: 'Skeleton', biome: 'B1+', roleEn: 'Telegraphed sword fighter', roleId: 'Pendekar tulang, enak diparry' },
  { kind: 'spider', name: 'Crypt Spider', biome: 'B1+', roleEn: 'Fast poison ambush crawler', roleId: 'Laba-laba cepat beracun' },
  { kind: 'bat', name: 'Gloom Bat', biome: 'B2+', roleEn: 'Ranged orb flyer', roleId: 'Penembak orb yang bisa dipantul' },
  { kind: 'wraith', name: 'Cistern Wraith', biome: 'B2+', roleEn: 'Drifting frost caster', roleId: 'Hantu penembak es dingin' },
  { kind: 'cultist', name: 'Ash Cultist', biome: 'B3+', roleEn: 'Twin-orb dark acolyte', roleId: 'Penyihir penembak orb kembar' },
  { kind: 'golem', name: 'Stone Golem', biome: 'B3+', roleEn: 'Heavy slow-swing brute', roleId: 'Raksasa batu berdamage besar' },
  { kind: 'mimic', name: 'Lantern Mimic', biome: 'B2+', roleEn: 'Disguised treasure chest', roleId: 'Peti jebakan yang menggigit' },
  { kind: 'hound', name: 'Grave Hound', biome: 'B2+', roleEn: 'Sidestep its straight rush', roleId: 'Geser ke samping saat diterjang' },
  { kind: 'widow', name: 'Bell Widow', biome: 'B4+', roleEn: 'Interrupt the bell or attract hunters', roleId: 'Hentikan lonceng sebelum musuh datang' },
  { kind: 'leech', name: 'Marrow Leech', biome: 'B6+', roleEn: 'Guard its stamina-draining bite', roleId: 'Tangkis gigitan penguras stamina' },
  { kind: 'warden', name: 'Iron Warden', biome: 'B3 Boss', roleEn: 'Armored floor guardian', roleId: 'Boss penjaga besi lantai 3' },
  { kind: 'king', name: 'Ossuary King', biome: 'B5 Boss', roleEn: 'Two-phase crypt sovereign', roleId: 'Boss tulang 2 fase' },
  { kind: 'sentinel', name: 'Frost Sentinel', biome: 'B6 Mini', roleEn: 'Chilling lance guardian', roleId: 'Mini-boss tombak es' },
  { kind: 'sporeling', name: 'Myco Shade', biome: 'B7+', roleEn: 'Venom spore stalker', roleId: 'Pengintai spora beracun' },
  { kind: 'automaton', name: 'Brass Colossus', biome: 'B8 Boss', roleEn: 'Dual-cannon gear juggernaut', roleId: 'Boss mesin kuningan' },
  { kind: 'archon', name: 'Void Archon', biome: 'B10 Boss', roleEn: 'Two-phase rift sovereign', roleId: 'Boss akhir alam void' },
];

export type CampUpgradeId = 'forge' | 'vial' | 'charm' | 'boot';

export interface CampUpgradeDef {
  id: CampUpgradeId;
  npcEn: string;
  npcId: string;
  nameEn: string;
  nameId: string;
  descEn: string;
  descId: string;
  maxLevel: number;
  baseCost: number;
  costStep: number;
}

export const CAMP_UPGRADES: CampUpgradeDef[] = [
  { id: 'forge', npcEn: 'Blacksmith', npcId: 'Pandai Besi', nameEn: 'Tempered Edge', nameId: 'Bilah Tempa', descEn: '+1 starting ATK / lv', descId: '+1 ATK awal / lv', maxLevel: 3, baseCost: 20, costStep: 18 },
  { id: 'vial', npcEn: 'Alchemist', npcId: 'Alkemis', nameEn: 'Spare Flask', nameId: 'Botol Ekstra', descEn: '+1 starting Potion / lv', descId: '+1 Potion awal / lv', maxLevel: 2, baseCost: 25, costStep: 25 },
  { id: 'charm', npcEn: 'Mystic', npcId: 'Mistik', nameEn: 'Mana Sigil', nameId: 'Sigil Mana', descEn: '+10 MP & +1 regen / lv', descId: '+10 MP & +1 regen / lv', maxLevel: 3, baseCost: 20, costStep: 20 },
  { id: 'boot', npcEn: 'Scout', npcId: 'Pengintai', nameEn: 'Moss Cloak', nameId: 'Jubah Lumut', descEn: '+1 starting Max HP / lv', descId: '+1 Max HP awal / lv', maxLevel: 2, baseCost: 30, costStep: 30 },
];

export type QuestId = 'slay_foes' | 'parry_hits' | 'crack_secrets' | 'smash_urns' | 'reach_b3' | 'slay_skels';

export interface QuestDef {
  id: QuestId;
  titleEn: string;
  titleId: string;
  goal: number;
  rewardShards: number;
}

export const QUEST_POOL: QuestDef[] = [
  { id: 'slay_foes', titleEn: 'Clear 8 monsters', titleId: 'Kalahkan 8 monster', goal: 8, rewardShards: 18 },
  { id: 'slay_skels', titleEn: 'Defeat 4 Skeletons', titleId: 'Kalahkan 4 Skeleton', goal: 4, rewardShards: 22 },
  { id: 'parry_hits', titleEn: 'Land 3 perfect parries', titleId: 'Lakukan 3 parry sempurna', goal: 3, rewardShards: 24 },
  { id: 'smash_urns', titleEn: 'Smash 5 clay urns', titleId: 'Pecahkan 5 guci tanah', goal: 5, rewardShards: 16 },
  { id: 'crack_secrets', titleEn: 'Crack 1 secret wall', titleId: 'Buka 1 dinding rahasia', goal: 1, rewardShards: 20 },
  { id: 'reach_b3', titleEn: 'Reach floor B3', titleId: 'Capai lantai B3', goal: 1, rewardShards: 28 },
];

export interface ActiveQuest {
  id: QuestId;
  progress: number;
  claimed: boolean;
}

export interface RunSaveSlotMeta {
  id: string;
  name: string;
  floor: number;
  floorName: string;
  heroClass: HeroClassId;
  difficulty: DifficultyId;
  mutator: MutatorId;
  hp: number;
  maxHp: number;
  score: number;
  seed: string;
  savedAt: number;
}

// The two floors of a Story region share one player but keep distinct world state.
export interface ReturnFloor {
  floor: FloorData;
  shopItems: ShopItem[];
  projectiles: Projectile[];
  gx: number;
  gy: number;
  dir: Dir;
}
export interface RunSaveSnapshot {
  otherFloor?: ReturnFloor;
  meta: RunSaveSlotMeta;
  projectiles?: Projectile[];
  shopItems?: ShopItem[];
  worldTime?: number;
  floor: FloorData;
  player: PlayerState;
  elapsedSec: number;
  runEndless: boolean;
  activeSeed: string;
  paletteId: PaletteId;
}

export interface SaveData {
  bestFloor: number;
  bestScore: number;
  wins: number;
  bestTimeSec: number | null;
  unlockedEndless: boolean;
  achievements: AchievementId[];
  bestiary: Partial<Record<EnemyKind, number>>;
  totalKills: number;
  totalSecrets: number;
  totalParries: number;
  campShards: number;
  campUpgrades: Record<CampUpgradeId, number>;
  quests: ActiveQuest[];
  loreFound: string[];
  totalCombos: number;
}

export interface HudSnapshot {
  quick?: string[];
  mpReserve: number;
  curseKillsLeft: number;
  mode: GameMode;
  floor: number;
  floorName: string;
  biome: BiomeId;
  seed: string;
  isEndless: boolean;
  heroClass: HeroClassId;
  difficulty: DifficultyId;
  mutator: MutatorId;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  spell: SpellId;
  spellsUnlocked: SpellId[];
  spellCooldown: number;
  passiveRelics: RelicId[];
  poisoned: boolean;
  gold: number;
  score: number;
  keys: number;
  potions: number;
  weapon: WeaponKind;
  offhand: OffhandKind;
  armor: ArmorKind;
  atk: number;
  def: number;
  critChance: number;
  kills: number;
  parries: number;
  secrets: number;
  combosHit: number;
  elapsedSec: number;
  bestScore: number;
  bestFloor: number;
  wins: number;
  unlockedEndless: boolean;
  achievements: AchievementId[];
  bestiary: Partial<Record<EnemyKind, number>>;
  loreFound: string[];
  totalCombos: number;
  campShards: number;
  campUpgrades: Record<CampUpgradeId, number>;
  quests: ActiveQuest[];
  saveSlots: RunSaveSlotMeta[];
}

export type VirtualButton =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'strafeLeft'
  | 'strafeRight'
  | 'a'
  | 'b'
  | 'select'
  | 'start';
