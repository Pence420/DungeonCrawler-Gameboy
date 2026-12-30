import { alertNearby, planEnemy } from './pursuit';
import {
  actions,
  baseItems,
  bossRewards,
  commonWeapons,
  isAmulet,
  isRing,
  utilityRelics,
  CAPACITY,
  countItem,
  describe,
  isRelic,
  isSupply,
  isWeapon,
  newPack,
  packLayout,
  owns,
  power,
  selected,
  slotFor,
  staminaCost,
  storeItem,
  take,
  weapons,
  worn,
  type Item,
  type PackMenu,
  type LootPreview,
  LOOT_PREVIEW_SECONDS,
  type Supply,
} from './inventory';
import { COMBAT, interrupt, parryWindow, recover, spendStamina } from './combat';
import { audio } from './audio';
import {
  anchorWallProps,
  generateFloor,
  hashSeed,
  isTileBlockingMove,
  makeEnemy,
  meetKeeper,
  randomSeedCode,
  revealAround,
  scaleEnemyForRun,
  spawnMimicAt,
  syncEntityIdCounter,
} from './dungeon';
import { DungeonRenderer } from './renderer';
import {
  ACHIEVEMENTS,
  ARMOR_META,
  AchievementId,
  ActiveQuest,
  ArmorKind,
  CAMP_UPGRADES,
  CampUpgradeId,
  DIR_ANGLE,
  DIR_DX,
  DIR_DY,
  DifficultyId,
  Dir,
  EncounterState,
  Enemy,
  FloorData,
  FloatingText,
  GameMode,
  HERO_CLASSES,
  HERO_CLASS_ORDER,
  HeroClassId,
  HudSnapshot,
  LORE_ENTRIES,
  MUTATORS,
  MusicTrackId,
  MutatorId,
  OFFHAND_META,
  OffhandKind,
  PALETTE_ORDER,
  PaletteId,
  Particle,
  PlayerState,
  Projectile,
  QUEST_POOL,
  QuestId,
  RELICS,
  RelicId,
  RunSaveSlotMeta,
  ReturnFloor,
  RunSaveSnapshot,
  SCREEN_W,
  SPELLS,
  SaveData,
  ShopItem,
  SpellId,
  TileType,
  UpgradeChoice,
  VIEW_H,
  VirtualButton,
  WEAPON_META,
  WeaponKind,
  getEffectiveSpellMpCost,
} from './types';

const SAVE_KEY = 'mosscrypt_gb_save_v3';
const SLOTS_KEY = 'mosscrypt_gb_slots_v1';
const STORY_FLOORS = 10;

function pickInitialQuests(): ActiveQuest[] {
  return QUEST_POOL.slice(0, 3).map((q) => ({ id: q.id, progress: 0, claimed: false }));
}

function defaultCampUpgrades(): Record<CampUpgradeId, number> {
  return { forge: 0, vial: 0, charm: 0, boot: 0 };
}

function defaultSave(): SaveData {
  return {
    bestFloor: 1,
    bestScore: 0,
    wins: 0,
    bestTimeSec: null,
    unlockedEndless: false,
    achievements: [],
    bestiary: {},
    totalKills: 0,
    totalSecrets: 0,
    totalParries: 0,
    campShards: 0,
    campUpgrades: defaultCampUpgrades(),
    quests: pickInitialQuests(),
    loreFound: [],
    totalCombos: 0,
  };
}

function loadSave(): SaveData {
  try {
    const raw =
      localStorage.getItem(SAVE_KEY) ||
      localStorage.getItem('mosscrypt_gb_save_v2') ||
      localStorage.getItem('mosscrypt_gb_save_v1');
    if (raw) {
      const p = JSON.parse(raw) as Partial<SaveData>;
      return {
        ...defaultSave(),
        bestFloor: typeof p.bestFloor === 'number' ? p.bestFloor : 1,
        bestScore: typeof p.bestScore === 'number' ? p.bestScore : 0,
        wins: typeof p.wins === 'number' ? p.wins : 0,
        bestTimeSec: typeof p.bestTimeSec === 'number' ? p.bestTimeSec : null,
        unlockedEndless: Boolean(p.unlockedEndless || (p.wins ?? 0) > 0),
        achievements: Array.isArray(p.achievements) ? p.achievements : [],
        bestiary: p.bestiary && typeof p.bestiary === 'object' ? p.bestiary : {},
        totalKills: typeof p.totalKills === 'number' ? p.totalKills : 0,
        totalSecrets: typeof p.totalSecrets === 'number' ? p.totalSecrets : 0,
        totalParries: typeof p.totalParries === 'number' ? p.totalParries : 0,
        campShards: typeof p.campShards === 'number' ? p.campShards : 0,
        campUpgrades: { ...defaultCampUpgrades(), ...(p.campUpgrades ?? {}) },
        quests: (() => {
          const validIds = new Set(QUEST_POOL.map((d) => d.id));
          const filtered = Array.isArray(p.quests)
            ? p.quests.filter((q) => q && validIds.has(q.id) && typeof q.progress === 'number')
            : [];
          return filtered.length > 0 ? filtered : pickInitialQuests();
        })(),
        loreFound: Array.isArray(p.loreFound) ? p.loreFound.filter((id): id is string => typeof id === 'string') : [],
        totalCombos: typeof p.totalCombos === 'number' ? p.totalCombos : 0,
      };
    }
  } catch {
    // ignore storage errors
  }
  return defaultSave();
}

function writeSave(save: SaveData): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // ignore storage errors
  }
}

function loadRunSlots(): RunSaveSnapshot[] {
  try {
    const raw = localStorage.getItem(SLOTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeRunSlots(slots: RunSaveSnapshot[]): void {
  try {
    localStorage.setItem(SLOTS_KEY, JSON.stringify(slots));
  } catch {
    // ignore storage errors
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private renderer = new DungeonRenderer();
  private rafId = 0;
  private lastTs = 0;
  private destroyed = false;

  private mode: GameMode = 'TITLE';

  private floor: FloorData;
  private otherFloor?: ReturnFloor;
  private player: PlayerState;
  private projectiles: Projectile[] = [];
  private particles: Particle[] = [];
  private floatingTexts: FloatingText[] = [];
  private save: SaveData = loadSave();

  private time = 0;
  private elapsedSec = 0;
  private shakeTimer = 0;
  private shakeMag = 0;
  private hitStop = 0;
  private screenFlash = 0;
  private screenFlashShade: 0 | 3 = 3;
  private lightningFlash = 0;

  private lootPreview?: LootPreview;
  private toastQueue: string[] = [];
  private toastText: string | null = null;
  private toastTimer = 0;

  private transitionAlpha = 0;
  private transitionDir: -1 | 0 | 1 = 0;
  private transitionLabel = '';
  private transitionMidCb: (() => void) | null = null;

  private choices: UpgradeChoice[] = [];
  private choiceIndex = 0;
  private shopItems: ShopItem[] = [];
  private shopIndex = 0;
  private encounter: EncounterState | null = null;
  private encounterIndex = 0;
  private classCursor: HeroClassId = 'knight';
  private selectEndless = false;
  private selectDifficulty: DifficultyId = 'normal';
  private selectMutator: MutatorId = 'none';
  private customSeed = '';
  private activeSeed = 'STORY1';
  private runEndless = false;
  private victoryChoice = 0;

  private paletteId: PaletteId = 'crypt';
  private ghosting = false;
  private showMinimap = true;
  private smoothSteps = true;
  private runSlots: RunSaveSnapshot[] = loadRunSlots();
  private onPaletteChange?: (id: PaletteId) => void;
  private onHudChange?: (snap: HudSnapshot) => void;
  private hudThrottle = 0;
  private overlayCooldown = 0;
  private nextProjId = 1;
  private blockHeld = false;
  private aHeld = false;
  private chargeTime = 0;
  private chargeNotified = false;

  constructor(
    canvas: HTMLCanvasElement,
    opts?: {
      initialPalette?: PaletteId;
      onPaletteChange?: (id: PaletteId) => void;
      onHudChange?: (snap: HudSnapshot) => void;
    },
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Could not initialize 2D context');
    this.ctx = ctx;
    this.ctx.imageSmoothingEnabled = false;

    this.paletteId = opts?.initialPalette ?? 'crypt';
    this.onPaletteChange = opts?.onPaletteChange;
    this.onHudChange = opts?.onHudChange;

    this.floor = generateFloor(1, 'STORY1', false, 'normal', 'none');
    this.player = this.createInitialPlayer(this.floor, 'knight', 'normal', 'none');
    this.emitHud();
  }

  private createInitialPlayer(
    f: FloorData,
    heroClass: HeroClassId,
    difficulty: DifficultyId,
    mutator: MutatorId,
  ): PlayerState {
    const cls = HERO_CLASSES[heroClass];
    const up = this.save.campUpgrades;
    const isGlass = mutator === 'glass';
    const startOffhand: OffhandKind =
      heroClass === 'pyro' ? 'grimoire' : heroClass === 'rogue' ? 'dagger' : 'buckler';
    const startArmor: ArmorKind = heroClass === 'knight' ? 'leather' : 'tunic';
    const armorHpBonus = startArmor === 'leather' ? 2 : 0;
    const maxHp = Math.max(3, cls.hp + armorHpBonus + (up.boot ?? 0) - (isGlass ? 2 : 0));
    const baseAtk = cls.atk + (up.forge ?? 0);
    const atk = isGlass ? Math.round(baseAtk * 1.6) : baseAtk;
    const maxMp = cls.mp + (up.charm ?? 0) * 10;
    const mpRegen = cls.mpRegen + (up.charm ?? 0);
    return {
      heroClass,
      difficulty,
      mutator,
      gx: f.spawnX,
      gy: f.spawnY,
      dir: f.spawnDir,
      x: f.spawnX + 0.5,
      y: f.spawnY + 0.5,
      angle: DIR_ANGLE[f.spawnDir],
      fromX: f.spawnX + 0.5,
      fromY: f.spawnY + 0.5,
      fromAngle: DIR_ANGLE[f.spawnDir],
      moveT: 1,
      moveDur: 0.13,
      stepCooldown: 0,
      hp: maxHp,
      maxHp,
      mp: maxMp,
      maxMp,
      mpRegen,
      regenDelay: 0,
      exhausted: 0,
      parryCooldown: 0,
      potionCooldown: 0,
      mpReserve: Math.floor(maxMp / 2),
      curseKillsLeft: 0,
      stamina: 100,
      maxStamina: 100,
      staminaRegen: heroClass === 'rogue' ? 54 : startArmor === 'leather' ? 44 : 38,
      atk,
      critChance: cls.critChance + (startOffhand === 'dagger' ? 0.1 : 0),
      parryBonus: cls.parryBonus,
      gearVersion: 1,
      weapon: cls.weapon,
      offhand: startOffhand,
      armor: startArmor,
      spell: cls.spell,
      spellsUnlocked: [cls.spell],
      spellCooldown: 0,
      passiveRelics: [],
      killStreakForHeal: 0,
      poisonTimer: 0,
      poisonTick: 0,
      shieldTier: heroClass === 'knight' ? 2 : 1,
      keys: 0,
      pack: newPack((heroClass === 'knight' ? 2 : 1) + (up.vial ?? 0)),
      potions: (heroClass === 'knight' ? 2 : 1) + (up.vial ?? 0),
      gold: heroClass === 'rogue' ? 35 : 15,
      relics: 0,
      score: 0,
      kills: 0,
      secrets: 0,
      parries: 0,
      spellsCast: 0,
      attackTimer: 0,
      attackDur: 0,
      attackCombo: 0,
      recoil: 0,
      castFlash: 0,
      blockActive: false,
      blockTimer: 0,
      hurtFlash: 0,
      healFlash: 0,
      bobPhase: 0,
      bumpX: 0,
      bumpY: 0,
      invulnTimer: 0,
      mood: 'calm',
      moodTimer: 0,
      combosHit: 0,
      floorCurseSpeed: 1,
      altarPacts: 0,
      chargeRatio: 0,
      chargeReady: false,
      heavySlashFlash: 0,
    };
  }

  private suspended = false;

  public setSuspended(value: boolean): void {
    this.suspended = value;
    if (value) this.releaseInputs();
  }

  public releaseInputs(): void {
    this.resetCharge();
    this.handleButtonUp('b');
  }

  public start(): void {
    this.lastTs = performance.now();
    const loop = (ts: number) => {
      if (this.destroyed) return;
      const rawDt = (ts - this.lastTs) / 1000;
      this.lastTs = ts;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      const inMenu = this.mode === 'TITLE' || this.mode === 'CLASS_SELECT';
      if (!this.suspended && (!inMenu || this.transitionDir)) {
        this.update(dt);
        this.render();
      }
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  public destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.rafId);
    audio.stopMusic();
  }

  public setCanvas(canvas: HTMLCanvasElement): void {
    if (this.canvas === canvas) return;
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      this.ctx = ctx;
      this.render();
    }
  }

  public setViewportWidth(width: number): void {
    const clamped = Math.max(SCREEN_W, Math.min(432, Math.round(width / 2) * 2));
    if (this.canvas.width !== clamped) {
      this.canvas.width = clamped;
    }
    this.ctx.imageSmoothingEnabled = false;
    this.renderer.setWidth(clamped);
    this.render();
  }

  public setDifficulty(diff: DifficultyId): void {
    this.selectDifficulty = diff;
    audio.sfxClick();
    this.emitHud();
  }

  public setMutator(mut: MutatorId): void {
    this.selectMutator = mut;
    audio.sfxClick();
    this.emitHud();
  }

  public setVolume(v: number): void {
    audio.unlock();
    audio.setVolume(v);
  }

  public setTrackOverride(track: MusicTrackId): void {
    audio.unlock();
    audio.setTrackOverride(track);
  }

  public setCustomSeed(seed: string): void {
    this.customSeed = seed.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  }

  public setPalette(id: PaletteId): void {
    this.paletteId = id;
    audio.sfxClick();
  }

  public setGhosting(enabled: boolean): void {
    this.ghosting = enabled;
  }

  public setShowMinimap(enabled: boolean): void {
    this.showMinimap = enabled;
  }

  public setSmoothSteps(enabled: boolean): void {
    this.smoothSteps = enabled;
  }

  public setAmbienceEnabled(enabled: boolean): void {
    audio.setAmbienceEnabled(enabled);
  }

  public toggleMinimap(): boolean {
    this.showMinimap = !this.showMinimap;
    audio.sfxClick();
    return this.showMinimap;
  }

  private getArmorDef(): number {
    return this.player.armor === 'ironplate' || this.player.armor === 'dragonscale' ? 1 : 0;
  }

  private isPoisonImmune(): boolean {
    return (
      this.player.pack.amulet === 'wisp' ||
      this.player.armor === 'shadowcloak' ||
      this.player.armor === 'dragonscale'
    );
  }

  private isDualWield(): boolean {
    return this.player.offhand === 'dagger' || this.player.offhand === 'torchblade';
  }

  private getSpellMpCost(sp: SpellId): number {
    return getEffectiveSpellMpCost(sp, this.player.offhand);
  }

  private getSpellDmgMult(): number {
    const p = this.player;
    return (
      1 +
      (p.offhand === 'grimoire' ? 0.2 : 0) +
      (p.weapon === 'staff' ? 0.35 : 0) +
      (p.pack.amulet === 'opal' ? 0.15 : 0)
    );
  }

  public buyCampUpgrade(id: CampUpgradeId): boolean {
    const def = CAMP_UPGRADES.find((u) => u.id === id);
    if (!def) return false;
    const lv = this.save.campUpgrades[id] ?? 0;
    if (lv >= def.maxLevel) return false;
    const cost = def.baseCost + lv * def.costStep;
    if (this.save.campShards < cost) {
      audio.sfxBump();
      return false;
    }
    this.save.campShards -= cost;
    this.save.campUpgrades[id] = lv + 1;
    writeSave(this.save);
    audio.sfxBuy();
    this.emitHud();
    return true;
  }

  public claimQuest(id: QuestId): boolean {
    const q = this.save.quests.find((item) => item.id === id);
    const def = QUEST_POOL.find((d) => d.id === id);
    if (!q || !def || q.claimed || q.progress < def.goal) return false;
    q.claimed = true;
    this.save.campShards += def.rewardShards;
    // Rotate in a fresh unpicked quest if all 3 are claimed
    if (this.save.quests.every((item) => item.claimed)) {
      const currentIds = new Set(this.save.quests.map((item) => item.id));
      const nextPool = QUEST_POOL.filter((d) => !currentIds.has(d.id));
      const chosen = nextPool.length >= 3 ? nextPool.slice(0, 3) : QUEST_POOL.slice(0, 3);
      this.save.quests = chosen.map((d) => ({ id: d.id, progress: 0, claimed: false }));
    }
    writeSave(this.save);
    audio.sfxQuest();
    this.toastQueue.push(`+${def.rewardShards} SHARDS`);
    this.emitHud();
    return true;
  }

  public refreshQuests(): void {
    const shuffled = [...QUEST_POOL].sort(() => Math.random() - 0.5).slice(0, 3);
    this.save.quests = shuffled.map((d) => ({ id: d.id, progress: 0, claimed: false }));
    writeSave(this.save);
    audio.sfxClick();
    this.emitHud();
  }

  private advanceQuest(id: QuestId, delta = 1): void {
    let changed = false;
    for (const q of this.save.quests) {
      if (q.id !== id || q.claimed) continue;
      const def = QUEST_POOL.find((d) => d.id === id);
      if (!def || q.progress >= def.goal) continue;
      q.progress = Math.min(def.goal, q.progress + delta);
      changed = true;
      if (q.progress >= def.goal) {
        this.toastQueue.push(`QUEST: ${def.titleEn.toUpperCase()}`);
        audio.sfxQuest();
      }
    }
    if (changed) writeSave(this.save);
  }

  public saveRunToSlot(slotIndex: number, nameInput: string): boolean {
    if (this.mode !== 'PLAYING' && this.mode !== 'PAUSED' && this.mode !== 'MAP') return false;
    const id = `slot_${slotIndex}`;
    const cleanName = nameInput.trim().slice(0, 18) || `Slot ${slotIndex + 1} · ${this.floor.name}`;
    const meta: RunSaveSlotMeta = {
      id,
      name: cleanName,
      floor: this.floor.level,
      floorName: this.floor.name,
      heroClass: this.player.heroClass,
      difficulty: this.player.difficulty,
      mutator: this.player.mutator,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      score: this.player.score,
      seed: this.activeSeed,
      savedAt: Date.now(),
    };
    const snap: RunSaveSnapshot = {
      meta,
      projectiles: structuredClone(this.projectiles),
      shopItems: structuredClone(this.shopItems),
      worldTime: this.time,
      otherFloor: structuredClone(this.otherFloor),
      floor: JSON.parse(JSON.stringify(this.floor)) as FloorData,
      player: JSON.parse(JSON.stringify(this.player)) as PlayerState,
      elapsedSec: this.elapsedSec,
      runEndless: this.runEndless,
      activeSeed: this.activeSeed,
      paletteId: this.paletteId,
    };
    const existingIdx = this.runSlots.findIndex((s) => s.meta.id === id);
    if (existingIdx >= 0) this.runSlots[existingIdx] = snap;
    else this.runSlots.push(snap);
    writeRunSlots(this.runSlots);
    audio.sfxPickup();
    this.toastQueue.push(`SAVED: ${cleanName.slice(0, 12).toUpperCase()}`);
    this.emitHud();
    return true;
  }

  public loadRunFromSlot(slotId: string): boolean {
    const snap = this.runSlots.find((s) => s.meta.id === slotId);
    if (!snap) return false;
    audio.unlock();
    this.lootPreview = undefined;
    this.floor = JSON.parse(JSON.stringify(snap.floor)) as FloorData;
    this.otherFloor = structuredClone(snap.otherFloor);
    if (this.otherFloor) syncEntityIdCounter(this.otherFloor.floor);
    syncEntityIdCounter(this.floor);
    if (!this.floor.gateLinks) this.floor.gateLinks = {};
    if (!this.floor.doorAnim) this.floor.doorAnim = {};
    if (!this.floor.doorOpening) this.floor.doorOpening = {};
    if (!this.floor.trapTimers) this.floor.trapTimers = {};
    if (!this.floor.wallCracks) this.floor.wallCracks = {};
    anchorWallProps(this.floor);
    // Finalize any half-opened doors so loaded runs never freeze doors mid-slide
    for (const key of Object.keys(this.floor.doorOpening)) {
      const [sx, sy] = key.split(',').map(Number);
      if ((this.floor.doorAnim[key] ?? 0) >= 0.45 && this.floor.tiles[sy]?.[sx] !== undefined) {
        this.floor.tiles[sy][sx] = TileType.Empty;
        delete this.floor.doorOpening[key];
      }
    }
    this.player = structuredClone(snap.player);
    const p = this.player;
    // Legacy slots predate combat timers. Never grant free immunity on reload.
    if (!Array.isArray(p.passiveRelics)) p.passiveRelics = [];
    if (!p.pack) {
      p.pack = newPack(p.potions);
      const excess = p.potions - countItem(p.pack,'potion');
      for (let i=0;i<excess;i++) this.dropItem('potion');
      p.potions -= excess;
      for (const id of p.passiveRelics?.splice(3) ?? []) this.receive(id);
    }
    // Older saves kept the starter sword implicit. With a full legacy pack,
    // REMOVE still restores it once a slot is free.
    if (!owns(p, 'shortsword') && !storeItem(p.pack, 'shortsword')) {
      this.toastQueue.push('FREE SLOT / REMOVE TO DRAW SWORD');
    }
    p.stepCooldown ??= 0;
    p.regenDelay ??= 0;
    p.exhausted ??= 0;
    p.parryCooldown ??= 0;
    p.potionCooldown ??= 0;
    p.mpReserve ??= 0;
    p.curseKillsLeft ??= p.floorCurseSpeed > 1 ? COMBAT.curseKills : 0;
    p.blockTimer = 0;
    this.resetCharge();
    if (!p.offhand) p.offhand = 'buckler';
    this.updateGuardStats();
    if (!this.player.armor) this.player.armor = 'tunic';
    if (!p.gearVersion) {
      // Old snapshots baked equipment bonuses into ATK and crit. Preserve
      // permanent forge/altar upgrades when converting the equipped blade.
      const legacy = { sunblade: [4, 0], voidblade: [6, 0.1], frostaxe: [8, 0.1], bloodfang: [9, 0.18] };
      const old = legacy[p.weapon as keyof typeof legacy];
      if (old) {
        p.atk += weapons[p.weapon].atk - old[0];
        p.critChance += (weapons[p.weapon].crit ?? 0) - old[1];
      }
      this.equipArmor(p.armor);
      p.gearVersion = 1;
    }
    if (!Array.isArray(this.player.spellsUnlocked) || this.player.spellsUnlocked.length === 0) {
      this.player.spellsUnlocked = [this.player.spell];
    }
    if (typeof this.player.combosHit !== 'number') this.player.combosHit = 0;
    if (typeof this.player.floorCurseSpeed !== 'number' || this.player.floorCurseSpeed <= 0) this.player.floorCurseSpeed = 1;
    if (typeof this.player.altarPacts !== 'number') this.player.altarPacts = 0;
    if (typeof this.player.heavySlashFlash !== 'number') this.player.heavySlashFlash = 0;
    if (typeof this.player.poisonTimer !== 'number') this.player.poisonTimer = 0;
    if (typeof this.player.poisonTick !== 'number') this.player.poisonTick = 0;
    this.player.blockActive = false;
    this.time = snap.worldTime ?? this.time;
    this.elapsedSec = snap.elapsedSec;
    this.runEndless = snap.runEndless;
    this.activeSeed = snap.activeSeed;
    this.classCursor = this.player.heroClass;
    this.selectEndless = this.runEndless;
    this.selectDifficulty = this.player.difficulty;
    this.selectMutator = this.player.mutator;
    this.paletteId = snap.paletteId;
    this.onPaletteChange?.(snap.paletteId);
    this.transitionDir = 0;
    this.transitionAlpha = 0;
    this.transitionMidCb = null;
    this.projectiles = structuredClone(snap.projectiles ?? []);
    this.particles = [];
    this.floatingTexts = [];
    this.shopItems = structuredClone(snap.shopItems ?? []);
    this.choices = [];
    this.encounter = null;
    this.encounterIndex = 0;
    this.hitStop = 0;
    this.shakeTimer = 0;
    this.shakeMag = 0;
    this.screenFlash = 0;
    this.lightningFlash = 0;
    this.blockHeld = false;
    this.overlayCooldown = 0.2;
    this.mode = 'PLAYING';
    const liveBoss = this.floor.enemies.find((e) => e.isBoss && e.state !== 'dead');
    audio.setMusicMood(this.floor.level, Boolean(liveBoss), this.floor.biome, liveBoss?.phase ?? 1);
    audio.startMusic();
    audio.sfxKey();
    this.toastQueue.push(`LOADED B${this.floor.level}`);
    this.emitHud();
    return true;
  }

  public deleteRunSlot(slotId: string): void {
    this.runSlots = this.runSlots.filter((s) => s.meta.id !== slotId);
    writeRunSlots(this.runSlots);
    audio.sfxClick();
    this.emitHud();
  }

  public exportLinkCode(): string {
    const planning = this.mode === 'TITLE' || this.mode === 'CLASS_SELECT';
    const seed = (planning ? this.customSeed : this.activeSeed) || 'STORY1';
    const d = this.selectDifficulty === 'hardcore' ? 'H' : 'N';
    const m = this.selectMutator;
    const c = this.classCursor;
    const e = this.selectEndless ? '1' : '0';
    return `MCX-${seed}-${d}-${m}-${c}-${e}`;
  }

  public importLinkCode(raw: string): boolean {
    const clean = raw.trim().toUpperCase();
    const parts = clean.split('-');
    if (parts.length < 6 || parts[0] !== 'MCX') {
      audio.sfxBump();
      return false;
    }
    const seed = parts[1].replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'STORY1';
    const diff: DifficultyId = parts[2] === 'H' ? 'hardcore' : 'normal';
    const mutRaw = parts[3].toLowerCase() as MutatorId;
    const mut: MutatorId = MUTATORS.some((x) => x.id === mutRaw) ? mutRaw : 'none';
    const clsRaw = parts[4].toLowerCase() as HeroClassId;
    const cls: HeroClassId = HERO_CLASS_ORDER.includes(clsRaw) ? clsRaw : 'knight';
    const endless = parts[5] === '1';

    this.customSeed = seed;
    this.selectDifficulty = diff;
    this.selectMutator = mut;
    this.classCursor = cls;
    this.selectEndless = endless;
    this.startNewGame(cls, endless);
    return true;
  }

  public cyclePalette(): void {
    const idx = PALETTE_ORDER.indexOf(this.paletteId);
    const next = PALETTE_ORDER[(idx + 1) % PALETTE_ORDER.length];
    this.paletteId = next;
    this.onPaletteChange?.(next);
    audio.sfxClick();
  }

  public openClassSelect(): void {
    audio.unlock();
    audio.sfxClick();
    this.mode = 'CLASS_SELECT';
    audio.stopMusic();
    this.emitHud();
  }

  public cycleSpell(): void {
    audio.unlock();
    const list = this.player.spellsUnlocked;
    if (list.length <= 1) return;
    const idx = list.indexOf(this.player.spell);
    this.player.spell = list[(idx + 1) % list.length];
    audio.sfxClick();
    this.addFloat(SPELLS[this.player.spell].short, SCREEN_W / 2, 46, 3);
    this.emitHud();
  }

  public startNewGame(heroClass: HeroClassId = this.classCursor, endless = this.selectEndless): void {
    audio.unlock();
    audio.sfxStairs();
    this.otherFloor = undefined;
    this.classCursor = heroClass;
    this.selectEndless = endless;
    this.runEndless = endless;
    this.lootPreview = undefined;
    this.activeSeed = this.customSeed.length >= 2 ? this.customSeed : randomSeedCode();
    this.floor = generateFloor(1, this.activeSeed, endless, this.selectDifficulty, this.selectMutator);
    this.player = this.createInitialPlayer(this.floor, heroClass, this.selectDifficulty, this.selectMutator);
    this.projectiles = [];
    this.particles = [];
    this.floatingTexts = [];
    this.elapsedSec = 0;
    this.blockHeld = false;
    this.resetCharge();
    this.shopItems = [];
    this.choices = [];
    this.encounter = null;
    this.encounterIndex = 0;
    this.hitStop = 0;
    this.shakeTimer = 0;
    this.shakeMag = 0;
    this.screenFlash = 0;
    this.lightningFlash = 0;
    this.overlayCooldown = 0;
    audio.setMusicMood(1, false, this.floor.biome);
    audio.startMusic();
    this.startTransition(this.floor.name, () => {
      this.mode = 'PLAYING';
      this.emitHud();
    });
  }

  private enterEndlessContinuation(): void {
    audio.unlock();
    audio.sfxStairs();
    this.otherFloor = undefined;
    this.selectEndless = true;
    this.runEndless = true;
    this.lootPreview = undefined;
    this.activeSeed = this.customSeed.length >= 2 ? this.customSeed : randomSeedCode();
    const startEndlessFloor = STORY_FLOORS + 1;
    const nextFloor = generateFloor(startEndlessFloor, this.activeSeed, true, this.player.difficulty, this.player.mutator);
    this.startTransition(`ENDLESS ${nextFloor.name}`, () => {
      this.floor = nextFloor;
      this.shopItems = [];
      this.choices = [];
      this.encounter = null;
      this.encounterIndex = 0;
      this.player.gx = nextFloor.spawnX;
      this.player.gy = nextFloor.spawnY;
      this.player.dir = nextFloor.spawnDir;
      this.player.x = nextFloor.spawnX + 0.5;
      this.player.y = nextFloor.spawnY + 0.5;
      this.player.fromX = this.player.x;
      this.player.fromY = this.player.y;
      this.player.angle = DIR_ANGLE[nextFloor.spawnDir];
      this.player.fromAngle = this.player.angle;
      this.player.moveT = 1;
      this.player.hp = this.player.maxHp;
      this.player.mp = this.player.maxMp;
      this.player.mpReserve = Math.floor(this.player.maxMp / 2);
      this.player.blockTimer = 0;
      this.player.poisonTimer = 0;
      this.player.blockActive = false;
      this.blockHeld = false;
      this.resetCharge();
      this.projectiles = [];
      this.particles = [];
      this.floatingTexts = [];
      this.hitStop = 0;
      this.shakeTimer = 0;
      this.shakeMag = 0;
      this.screenFlash = 0;
      this.lightningFlash = 0;
      this.mode = 'PLAYING';
      this.unlockAchievement('endless_delver');
      audio.setMusicMood(startEndlessFloor, true, nextFloor.biome);
      audio.startMusic();
      this.updateSave();
      this.emitHud();
    });
  }

  private startTransition(label: string, onMid: () => void): void {
    this.transitionLabel = label;
    this.transitionDir = 1;
    this.transitionMidCb = onMid;
    this.transitionAlpha = 0.05;
  }

  private scoreMult(): number {
    return this.player.difficulty === 'hardcore' ? 2 : 1;
  }

  private addScore(points: number): void {
    this.player.score += points * this.scoreMult();
  }

  private menu: PackMenu = { cursor: 0, action: -1, message: '' };

  public togglePack(): void {
    if (this.transitionDir || (this.mode !== 'PLAYING' && this.mode !== 'PACK')) return;
    this.resetCharge();
    this.handleButtonUp('b');
    const drop = this.lootPreview;
    const index = drop?.stored ? this.player.pack.slots.findIndex(s => s.id === drop.item) : -1;
    this.menu = {
      cursor: Math.max(0, index),
      action: -1,
      message: drop && !drop.stored ? 'FULL / LOOT ON GROUND' : '',
    };
    this.lootPreview = undefined;
    this.mode = this.mode === 'PACK' ? 'PLAYING' : 'PACK';
    this.emitHud();
  }

  private dropItem(item: Item, gx = this.player.gx, gy = this.player.gy) {
    const id = Math.min(0, ...this.floor.props.map((pr) => pr.id)) - 1;
    this.floor.props.push({ id, kind: 'loot', item, gx, gy, x: gx + 0.5, y: gy + 0.5 });
  }

  private receive(item: Item) {
    const p = this.player;
    if (!storeItem(p.pack, item)) {
      this.dropItem(item);
      this.toastQueue.push('PACK FULL / ON GROUND');
    }
    p.potions = countItem(p.pack, 'potion');
  }

  private gainRelic(id: RelicId) {
    const p = this.player;
    if (owns(p, id)) return;
    if (p.passiveRelics.length < 3) this.wear(id);
    else this.receive(id);
  }

  // Equipment never stacks. Reuse the selected cell even when the pack is full.
  private swapGear(index: number) {
    const p = this.player;
    const id = p.pack.slots[index].id;
    const old = isRelic(id) ? undefined : worn(p)[slotFor(id)];
    if (old) p.pack.slots[index] = { id: old, count: 1 };
    else take(p.pack, index);
    this.wear(id);
  }

  private wear(id: Item) {
    const p = this.player;
    if (isWeapon(id)) {
      const old = weapons[p.weapon];
      const next = weapons[id];
      p.atk += next.atk - old.atk;
      p.critChance += (next.crit ?? 0) - (old.crit ?? 0);
      p.weapon = id;
    } else if (id in ARMOR_META) this.equipArmor(id as ArmorKind);
    else if (id in OFFHAND_META) this.equipOffhand(id as OffhandKind);
    else if (isRing(id)) p.pack.ring = id;
    else if (isAmulet(id)) p.pack.amulet = id;
    else if (isRelic(id)) {
      p.passiveRelics.push(id);
      if (id === 'lantern') revealAround(this.floor, p.gx, p.gy, 4);
    }
    if (this.isPoisonImmune()) p.poisonTimer = 0;
  }

  private rewardGear(id: Item) {
    const old = worn(this.player)[slotFor(id)];
    if (old === id) return;
    if (old && !storeItem(this.player.pack, old)) {
      this.dropItem(id);
      this.toastQueue.push('PACK FULL / REWARD ON GROUND');
      return;
    }
    this.wear(id);
  }

  public useQuick(index: 0 | 1): void {
    this.consume(this.player.pack.quick[index]);
  }

  private consume(id: Supply): boolean {
    const p = this.player;
    const i = p.pack.slots.findIndex((s) => s.id === id);
    if (
      this.mode !== 'PLAYING' ||
      this.transitionDir ||
      p.potionCooldown ||
      p.attackTimer ||
      this.blockHeld ||
      this.aHeld
    )
      return false;
    if (i < 0) {
      this.addFloat('EMPTY', SCREEN_W / 2, 44, 3);
      return false;
    }
    if (id === 'potion') {
      const before = p.potions;
      this.usePotion();
      return before > p.potions;
    }
    if (id === 'tonic' && p.mp < p.maxMp) p.mp = Math.min(p.maxMp, p.mp + 30);
    else if (id === 'salt' && p.stamina < p.maxStamina) p.stamina = Math.min(p.maxStamina, p.stamina + 45);
    else if (id === 'broth' && p.hp * 2 <= p.maxHp) {
      p.hp = Math.min(p.maxHp, p.hp + 2);
      p.stamina = Math.min(p.maxStamina, p.stamina + 20);
      p.healFlash = 0.4;
    } else if (id === 'bile' && (p.poisonTimer > 0 || p.mp < p.maxMp)) {
      p.poisonTimer = 0;
      p.mp = Math.min(p.maxMp, p.mp + 15);
    } else return false;
    take(p.pack, i);
    p.potionCooldown = 1.2;
    p.attackDur = 0;
    p.attackTimer = 0.35;
    this.addFloat(describe(id)[0].toUpperCase(), SCREEN_W / 2, 44, 3);
    audio.sfxHeal();
    this.emitHud();
    return true;
  }

  public clickPack(x: number, y: number, back = false): boolean {
    if (this.mode !== 'PACK') return false;
    if (back) {
      this.packInput('b');
      return true;
    }
    const { slot, pitch, panel, right } = packLayout(this.canvas.width);
    for (let i = 0; i < 20; i++) {
      const pos = slot(i);
      if (x < pos.x || x >= pos.x + pitch || y < pos.y || y >= pos.y + 18) continue;
      this.menu = {cursor: i, action: -1, message: ''};
      this.packInput('a');
      return true;
    }
    if (x >= panel && x < right && y >= 101 && y < 114) {
      const arrow = this.menu.action >= 0;
      this.packInput(arrow && x < panel + 19 ? 'left' : arrow && x >= right - 19 ? 'right' : 'a');
    } else if (y >= 131) {
      const dx = x - this.canvas.width / 2;
      if (!this.menu.message && this.menu.action < 0 && dx >= -38 && dx < 0) this.packInput('a');
      else if (!this.menu.message && this.menu.action >= 0 && dx >= -5 && dx < 16) this.packInput('a');
      else this.packInput('b');
    } else this.menu.action = -1;
    return true;
  }

  private packInput(btn: VirtualButton) {
    const m = this.menu,
      p = this.player,
      pack = p.pack;
    m.message = '';
    const options = actions(p, m);
    if (btn === 'start' || btn === 'select') return this.togglePack();
    if (btn === 'b') {
      if (m.action < 0) return this.togglePack();
      m.action = -1;
      return;
    }
    const dx = btn === 'right' ? 1 : btn === 'left' ? -1 : 0;
    const dy = btn === 'down' ? 1 : btn === 'up' ? -1 : 0;
    if (btn !== 'a') {
      if (m.action >= 0) m.action = (m.action + dx + dy + options.length) % options.length;
      else m.cursor = (m.cursor + dx + dy * 4 + 20) % 20;
      return;
    }
    const id = selected(p, m);
    if (!id || !options.length) {
      m.message = id ? 'BASE GEAR' : 'EMPTY';
      return;
    }
    if (m.action < 0) {
      m.action = 0;
      return;
    }
    const op = options[m.action];
    m.action = -1;
    if (op === 'DROP') {
      take(pack, m.cursor);
      this.dropItem(id);
      m.message = 'DROPPED AT FEET';
    } else if (op === 'IDENTIFY') {
      if (pack.slots.length === CAPACITY && pack.slots[m.cursor].count > 1) {
        m.message = 'FREE ONE SLOT';
        return;
      }
      take(pack, m.cursor);
      const result = (['tonic', 'salt', 'potion'] as const)[(this.floor.level + this.activeSeed.charCodeAt(0)) % 3];
      storeItem(pack, result);
      m.message = describe(result)[0].toUpperCase();
    } else if (op === 'USE' && isSupply(id)) {
      this.mode = 'PLAYING';
      if (this.consume(id)) return;
      this.mode = 'PACK';
      m.message = 'CANNOT USE NOW';
    } else if (isSupply(id)) {
      pack.quick[op === 'QUICK 1' ? 0 : 1] = id;
      m.message = op + ' SET';
    } else if (p.attackTimer || p.exhausted) {
      m.message = 'WAIT FOR RECOVERY';
    } else if (op === 'REMOVE') {
      const slot = m.cursor - CAPACITY;
      const starter = slot < 3 ? pack.slots.findIndex((stack) => stack.id === baseItems[slot]) : -1;
      if (starter >= 0) {
        this.swapGear(starter);
        m.message = 'STOWED ' + describe(id)[0].toUpperCase();
        this.emitHud();
        return;
      }
      if (!storeItem(pack, id)) {
        m.message = 'PACK FULL';
        return;
      }
      if (slot < 3) this.wear(baseItems[slot]);
      else if (slot === 3) delete pack.ring;
      else if (slot === 4) delete pack.amulet;
      else p.passiveRelics.splice(slot - 5, 1);
    } else {
      if (isRelic(id) && p.passiveRelics.length >= 3) {
        m.message = 'REMOVE A RELIC';
        return;
      }
      this.swapGear(m.cursor);
      m.message = 'EQUIPPED ' + describe(id)[0].toUpperCase();
    }
    p.potions = countItem(pack, 'potion');
    this.emitHud();
  }

  private grantPassiveRelic(): RelicId | null {
    const missing = utilityRelics.filter((r) => !owns(this.player,r));
    if (missing.length === 0) return null;
    const picked = missing[Math.floor(Math.random() * missing.length)];
    this.gainRelic(picked);
    return picked;
  }

  private unlockAchievement(id: AchievementId): void {
    if (this.save.achievements.includes(id)) return;
    this.save.achievements.push(id);
    writeSave(this.save);
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (def) {
      this.toastQueue.push(`* ${def.title.toUpperCase()} *`);
      audio.sfxAchievement();
    }
    this.emitHud();
  }

  public handleButtonDown(btn: VirtualButton): void {
    audio.unlock();
    if (this.transitionDir !== 0) return;

    if (this.mode === 'PACK') return this.packInput(btn);
    if (this.mode === 'TITLE') {
      if (btn === 'start' || btn === 'a') this.openClassSelect();
      else if (btn === 'b' || btn === 'select') this.cyclePalette();
      return;
    }

    if (this.mode === 'CLASS_SELECT') {
      if (btn === 'left') {
        const i = HERO_CLASS_ORDER.indexOf(this.classCursor);
        this.classCursor = HERO_CLASS_ORDER[(i + HERO_CLASS_ORDER.length - 1) % HERO_CLASS_ORDER.length];
        audio.sfxClick();
      } else if (btn === 'right') {
        const i = HERO_CLASS_ORDER.indexOf(this.classCursor);
        this.classCursor = HERO_CLASS_ORDER[(i + 1) % HERO_CLASS_ORDER.length];
        audio.sfxClick();
      } else if (btn === 'up' || btn === 'down') {
        this.selectEndless = !this.selectEndless;
        audio.sfxClick();
      } else if (btn === 'a' || btn === 'start') {
        this.startNewGame(this.classCursor, this.selectEndless);
      } else if (btn === 'b' || btn === 'select') {
        this.mode = 'TITLE';
        audio.sfxClick();
      }
      this.emitHud();
      return;
    }

    if (this.mode === 'VICTORY') {
      if (this.overlayCooldown > 0) return;
      if (btn === 'up' || btn === 'down' || btn === 'left' || btn === 'right') {
        this.victoryChoice = this.victoryChoice === 0 ? 1 : 0;
        audio.sfxClick();
      } else if (btn === 'a' || btn === 'start') {
        if (this.victoryChoice === 0) this.enterEndlessContinuation();
        else this.openClassSelect();
      }
      return;
    }

    if (this.mode === 'GAME_OVER') {
      if (this.overlayCooldown > 0) return;
      if (btn === 'start' || btn === 'a') this.openClassSelect();
      return;
    }

    if (this.mode === 'PAUSED') {
      if (btn === 'select') { this.mode='PLAYING'; this.togglePack(); return; }
      if (btn === 'start' || btn === 'a' || btn === 'b') {
        this.mode = 'PLAYING';
        audio.sfxClick();
        this.emitHud();
      }
      return;
    }

    if (this.mode === 'MAP') {
      if (btn === 'select' || btn === 'b' || btn === 'start' || btn === 'a') {
        this.mode = 'PLAYING';
        audio.sfxClick();
        this.emitHud();
      }
      return;
    }

    if (this.mode === 'CHOICE') {
      if (this.overlayCooldown > 0) return;
      if (btn === 'up' || btn === 'left') {
        this.choiceIndex = (this.choiceIndex + this.choices.length - 1) % this.choices.length;
        audio.sfxClick();
      } else if (btn === 'down' || btn === 'right') {
        this.choiceIndex = (this.choiceIndex + 1) % this.choices.length;
        audio.sfxClick();
      } else if (btn === 'a' || btn === 'start') {
        const ch = this.choices[this.choiceIndex];
        if (ch) this.applyChoice(ch);
      }
      return;
    }

    if (this.mode === 'SHOP') {
      if (this.overlayCooldown > 0) return;
      if (btn === 'up' || btn === 'left') {
        this.shopIndex = (this.shopIndex + this.shopItems.length - 1) % this.shopItems.length;
        audio.sfxClick();
      } else if (btn === 'down' || btn === 'right') {
        this.shopIndex = (this.shopIndex + 1) % this.shopItems.length;
        audio.sfxClick();
      } else if (btn === 'a' || btn === 'start') {
        const it = this.shopItems[this.shopIndex];
        if (it) this.buyShopItem(it);
      } else if (btn === 'b' || btn === 'select') {
        this.mode = 'PLAYING';
        audio.sfxClick();
        this.emitHud();
      }
      return;
    }

    if (this.mode === 'ENCOUNTER' && this.encounter) {
      if (this.overlayCooldown > 0) return;
      const opts = this.encounter.options;
      if (btn === 'up' || btn === 'left') {
        this.encounterIndex = (this.encounterIndex + opts.length - 1) % opts.length;
        audio.sfxClick();
      } else if (btn === 'down' || btn === 'right') {
        this.encounterIndex = (this.encounterIndex + 1) % opts.length;
        audio.sfxClick();
      } else if (btn === 'a' || btn === 'start') {
        const opt = opts[this.encounterIndex];
        if (opt) this.resolveEncounterOption(opt.id);
      } else if (btn === 'b' || btn === 'select') {
        this.encounter = null;
        this.mode = 'PLAYING';
        audio.sfxClick();
        this.emitHud();
      }
      return;
    }

    if (btn === 'start') {
      this.resetCharge();
      this.mode = 'PAUSED';
      audio.sfxClick();
      this.emitHud();
      return;
    }
    if (btn === 'select') {
      this.resetCharge();
      this.mode = 'MAP';
      audio.sfxClick();
      this.emitHud();
      return;
    }

    switch (btn) {
      case 'up': this.tryMove(this.player.dir); break;
      case 'down': this.tryMove(((this.player.dir + 2) % 4) as Dir); break;
      case 'left': this.tryTurn(-1); break;
      case 'right': this.tryTurn(1); break;
      case 'strafeLeft': this.tryMove(((this.player.dir + 3) % 4) as Dir); break;
      case 'strafeRight': this.tryMove(((this.player.dir + 1) % 4) as Dir); break;
      case 'a':
        if (this.aHeld || this.blockHeld || this.player.attackTimer > 0) break;
        if (this.tryInteractOnly()) {
          this.resetCharge();
        } else {
          if (this.player.exhausted > 0) break;
          this.aHeld = true;
          this.chargeTime = 0;
          this.chargeNotified = false;
        }
        break;
      case 'b':
        if (this.blockHeld) break;
        this.blockHeld = true;
        this.resetCharge();
        this.performBlock();
        break;
    }
  }

  public handleButtonUp(btn: VirtualButton): void {
    if (btn === 'b') {
      this.blockHeld = false;
      this.player.blockTimer = 0;
      this.player.blockActive = false;
    } else if (btn === 'a') {
      if (this.aHeld && this.mode === 'PLAYING') {
        const ratio = this.player.chargeRatio;
        const wasReady = this.player.chargeReady;
        this.resetCharge();
        this.performPrimaryAction(wasReady ? 2 : ratio >= 0.35 ? 1 : 0);
      } else {
        this.resetCharge();
      }
    }
  }

  private resetCharge(): void {
    this.aHeld = false;
    this.chargeTime = 0;
    this.chargeNotified = false;
    this.player.chargeRatio = 0;
    this.player.chargeReady = false;
  }

  public castSpell(): void {
    if (this.mode !== 'PLAYING') return;
    audio.unlock();
    const p = this.player;
    const sp = SPELLS[p.spell];
    const mpCost = this.getSpellMpCost(p.spell);
    const dmgMult = this.getSpellDmgMult();
    // Use base ATK for spells. A large melee bonus shouldn't outcast the staff.
    const spellPower = power(p, 'shortsword');
    if (this.blockHeld || this.aHeld || p.attackTimer || p.exhausted || this.transitionDir || p.spellCooldown) {
      audio.sfxBump();
      return;
    }
    if (p.spell === 'mend' && p.hp >= p.maxHp && p.poisonTimer <= 0) {
      audio.sfxBump();
      this.addFloat('FULL HP', SCREEN_W / 2, 42, 2);
      return;
    }
    if (p.mp < mpCost) {
      audio.sfxBump();
      this.addFloat('LOW MP', SCREEN_W / 2, 42, 2);
      return;
    }

    p.attackDur = 0;
    p.attackTimer = 0.32;
    p.mp -= mpCost;
    p.spellCooldown = sp.cooldown;
    p.castFlash = 0.7;
    p.recoil = 0.55;
    p.spellsCast += 1;
    if (p.spellsCast >= 5) this.unlockAchievement('spell_weaver');

    if (p.spell === 'firebolt') {
      audio.sfxFireball();
      this.projectiles.push({
        id: this.nextProjId++,
        x: p.x + DIR_DX[p.dir] * 0.4,
        y: p.y + DIR_DY[p.dir] * 0.4,
        vx: DIR_DX[p.dir] * 5.6,
        vy: DIR_DY[p.dir] * 5.6,
        fromPlayer: true,
        dmg: Math.round((spellPower + 8) * dmgMult),
        life: 1.6,
        kind: 'fire',
      });
      this.spawnParticles(SCREEN_W / 2, 48, 10, 3);
      this.addFloat('FIREBOLT!', SCREEN_W / 2, 34, 3);
    } else if (p.spell === 'frost') {
      audio.sfxSpellFrost();
      this.screenFlash = 0.45;
      this.screenFlashShade = 3;
      this.spawnParticles(SCREEN_W / 2, 48, 16, 3);
      let hitCount = 0;
      let comboTriggered = false;
      for (const e of this.floor.enemies) {
        if (e.state === 'dead') continue;
        if (Math.hypot(e.x - p.x, e.y - p.y) <= 3.6 && this.hasLineOfSight(p.x, p.y, e.x, e.y)) {
          if ((e.burnTimer ?? 0) > 0) {
            this.triggerElementalCombo(e, 'steam');
            comboTriggered = true;
          } else if ((e.shockTimer ?? 0) > 0) {
            this.triggerElementalCombo(e, 'conduct');
            comboTriggered = true;
          } else {
            interrupt(e, 'frozen');
            this.damageEnemy(e, Math.max(4, Math.round(spellPower * 0.9 * dmgMult)), false);
          }
          hitCount++;
          if (this.mode !== 'PLAYING') break;
        }
      }
      if (!comboTriggered) this.addFloat(hitCount > 0 ? 'FROST HIT' : 'FROST NOVA', SCREEN_W / 2, 34, 3);
    } else if (p.spell === 'mend') {
      audio.sfxHeal();
      const heal = Math.min(2, p.maxHp - p.hp);
      p.hp += Math.max(0, heal);
      p.poisonTimer = 0;
      p.healFlash = 0.45;
      this.setMood('grin', 0.8);
      this.spawnParticles(SCREEN_W / 2, VIEW_H - 12, 12, 3);
      this.addFloat(heal > 0 ? `+${heal} HP` : 'CURED', SCREEN_W / 2, 36, 3);
    } else if (p.spell === 'thunder') {
      audio.sfxSpellThunder();
      this.lightningFlash = 0.25;
      this.screenFlash = 0.55;
      this.screenFlashShade = 3;
      this.shake(3.0, 0.2);
      const fx = p.gx + DIR_DX[p.dir];
      const fy = p.gy + DIR_DY[p.dir];
      let target: Enemy | undefined;
      for (let dist = 1; dist <= 4; dist++) {
        const tx = p.gx + DIR_DX[p.dir] * dist;
        const ty = p.gy + DIR_DY[p.dir] * dist;
        const found = this.findEnemyAt(tx, ty);
        if (found) { target = found; break; }
        if (isTileBlockingMove(this.floor, tx, ty)) break;
      }
      if (!target) {
        target = this.floor.enemies.find(
          (e) =>
            e.state !== 'dead' && Math.hypot(e.gx - fx, e.gy - fy) < 2.2 && this.hasLineOfSight(p.x, p.y, e.x, e.y),
        );
      }
      if (target) {
        if (target.state === 'frozen') {
          this.triggerElementalCombo(target, 'shatter');
        } else if ((target.burnTimer ?? 0) > 0) {
          this.triggerElementalCombo(target, 'overload');
        } else {
          target.shockTimer = 4.2;
          this.damageEnemy(target, Math.round((spellPower + 12) * dmgMult), true);
        }
      } else {
        this.addFloat('SMITE!', SCREEN_W / 2, 34, 3);
      }
    }
    this.emitHud();
  }

  private triggerElementalCombo(
    target: Enemy,
    kind: 'steam' | 'shatter' | 'overload' | 'conduct'
  ): void {
    const p = this.player;
    p.combosHit += 1;
    this.save.totalCombos += 1;
    writeSave(this.save);
    this.addScore(140);
    this.unlockAchievement('combo_master');
    audio.sfxCombo(kind);
    this.hitStop = 0.075;
    this.screenFlash = 0.62;
    this.screenFlashShade = 3;
    this.shake(kind === 'overload' ? 4.0 : 3.2, 0.25);
    this.spawnParticles(SCREEN_W / 2, 48, 22, 3);

    const floorBonus = this.floor.level;
    if (kind === 'steam') {
      target.burnTimer = 0;
      if (target.state === 'frozen') target.state = 'stagger';
      else interrupt(target, 'stagger');
      const burst = Math.round(12 + floorBonus);
      this.damageEnemy(target, burst, true, false, `STEAM -${burst}`);
      if (this.mode !== 'PLAYING') return;
      // Blind/stagger nearby foes in the steam cloud
      for (const other of this.floor.enemies) {
        if (other.id === target.id || other.state === 'dead') continue;
        if (!this.hasLineOfSight(target.x, target.y, other.x, other.y)) continue;
        if (Math.hypot(other.x - target.x, other.y - target.y) <= 2.6) {
          interrupt(other, 'stagger');
          this.damageEnemy(other, Math.round(6 + this.floor.level), false, true);
          if (this.mode !== 'PLAYING') return;
        }
      }
    } else if (kind === 'shatter') {
      // Consume the freeze without extending the interrupt.
      target.state = 'stagger';
      target.timer = Math.min(target.timer, 0.3);
      const bonus = Math.min(28, Math.round(target.maxHp * 0.1) + 9 + floorBonus);
      this.damageEnemy(target, bonus, true, false, `SHATR -${bonus}`);
    } else if (kind === 'overload') {
      target.burnTimer = 0;
      target.shockTimer = 0;
      const blast = Math.round(14 + floorBonus);
      this.damageEnemy(target, blast, true, false, `BOOM -${blast}`);
      if (this.mode !== 'PLAYING') return;
      for (const other of this.floor.enemies) {
        if (other.id === target.id || other.state === 'dead') continue;
        if (!this.hasLineOfSight(target.x, target.y, other.x, other.y)) continue;
        if (Math.hypot(other.x - target.x, other.y - target.y) <= 2.5) {
          interrupt(other, 'stagger');
          this.damageEnemy(other, Math.round(10 + this.floor.level), true, true);
          if (this.mode !== 'PLAYING') return;
        }
      }
    } else {
      target.shockTimer = 0;
      interrupt(target, 'frozen');
      const z = Math.round(10 + floorBonus);
      this.damageEnemy(target, z, true, false, `CNDCT -${z}`);
      // Arc lightning to nearest other foe
      let closest: Enemy | null = null;
      let bestD = 3.9;
      for (const other of this.floor.enemies) {
        if (other.id === target.id || other.state === 'dead') continue;
        if (!this.hasLineOfSight(target.x, target.y, other.x, other.y)) continue;
        const d = Math.hypot(other.x - target.x, other.y - target.y);
        if (d < bestD) { bestD = d; closest = other; }
      }
      if (closest && this.mode === 'PLAYING') {
        closest.shockTimer = 3.0;
        this.damageEnemy(closest, Math.round(9 + this.floor.level), false, true, 'ARC!');
      }
    }
  }

  public usePotion(): void {
    if (this.mode !== 'PLAYING') return;
    audio.unlock();
    if (this.transitionDir || this.player.potionCooldown || this.player.attackTimer || this.blockHeld || this.aHeld) return;
    if (this.player.potions <= 0 || (this.player.hp >= this.player.maxHp && this.player.poisonTimer <= 0)) {
      audio.sfxBump();
      return;
    }
    this.player.potionCooldown = 1.2;
    this.player.attackDur = 0;
    this.player.attackTimer = 0.35;
    take(this.player.pack,this.player.pack.slots.findIndex(s=>s.id==='potion'));
    this.player.potions -= 1;
    const heal = Math.min(3, this.player.maxHp - this.player.hp);
    this.player.hp += heal;
    this.player.poisonTimer = 0; // Potion cures poison!
    this.player.healFlash = 0.4;
    this.setMood('grin', 0.9);
    audio.sfxHeal();
    this.addFloat(heal > 0 ? `+${heal} HP` : 'CURED', SCREEN_W / 2, 34, 3);
    this.spawnParticles(SCREEN_W / 2, VIEW_H - 12, 10, 3);
    this.emitHud();
  }

  private setMood(mood: PlayerState['mood'], dur: number): void {
    this.player.mood = mood;
    this.player.moodTimer = dur;
  }

  private shake(mag: number, dur: number): void {
    this.shakeMag = Math.max(this.shakeMag, mag);
    this.shakeTimer = Math.max(this.shakeTimer, dur);
  }

  private addFloat(text: string, x: number, y: number, color: 0 | 1 | 2 | 3 = 3): void {
    this.floatingTexts.push({ text, x, y, vy: -20, life: 0.78, maxLife: 0.78, color });
  }

  private spawnParticles(cx: number, cy: number, count: number, color: 0 | 1 | 2 | 3): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 25 + Math.random() * 65;
      this.particles.push({
        x: cx, y: cy, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 12,
        size: Math.random() > 0.45 ? 2 : 1, life: 0.28 + Math.random() * 0.24, maxLife: 0.5, color,
      });
    }
  }

  private tryTurn(delta: -1 | 1): void {
    const p = this.player;
    p.fromX = p.x;
    p.fromY = p.y;
    p.fromAngle = p.angle;
    p.dir = ((p.dir + delta + 4) % 4) as Dir;
    p.moveT = this.smoothSteps ? 0 : 1;
    p.moveDur = 0.14;
    if (!this.smoothSteps) p.angle = DIR_ANGLE[p.dir];
    audio.sfxTurn();
  }

  private findEnemyAt(gx: number, gy: number): Enemy | undefined {
    return this.floor.enemies.find((e) => e.state !== 'dead' && e.gx === gx && e.gy === gy);
  }

  private findPropAt(gx: number, gy: number) {
    const interactive = this.floor.props.find(
      (p) =>
        p.gx === gx &&
        p.gy === gy &&
        (p.kind === 'merchant' ||
          p.kind === 'npc_keeper' ||
          p.kind === 'npc_smith' ||
          p.kind === 'npc_healer' ||
          p.kind === 'npc_gambler' ||
          p.kind === 'altar' ||
          p.kind === 'lore_tablet' ||
          p.kind === 'lever' ||
          p.kind === 'chest' ||
          p.kind === 'mimic_chest' ||
          p.kind === 'shrine' ||
          p.kind === 'urn'),
    );
    if (interactive) return interactive;
    return this.floor.props.find(
      (p) =>
        p.gx === gx &&
        p.gy === gy &&
        p.kind !== 'torch' &&
        p.kind !== 'brazier' &&
        p.kind !== 'banner' &&
        p.kind !== 'chain' &&
        p.kind !== 'crystal' &&
        p.kind !== 'bones',
    );
  }

  private hasSolidPropAt(gx: number, gy: number): boolean {
    return this.floor.props.some(
      (pr) =>
        pr.gx === gx &&
        pr.gy === gy &&
        (pr.kind === 'merchant' ||
          pr.kind === 'npc_keeper' ||
          pr.kind === 'npc_smith' ||
          pr.kind === 'npc_healer' ||
          pr.kind === 'npc_gambler' ||
          pr.kind === 'altar' ||
          pr.kind === 'altar_used' ||
          pr.kind === 'lore_tablet' ||
          pr.kind === 'urn' ||
          pr.kind === 'chest' ||
          pr.kind === 'chest_open' ||
          pr.kind === 'mimic_chest' ||
          pr.kind === 'shrine' ||
          pr.kind === 'shrine_used' ||
          pr.kind === 'lever' ||
          pr.kind === 'lever_on'),
    );
  }

  private hasLineOfSight(x1: number, y1: number, x2: number, y2: number): boolean {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    const steps = Math.ceil(dist * 4);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const gx = Math.floor(x1 + dx * t);
      const gy = Math.floor(y1 + dy * t);
      if (isTileBlockingMove(this.floor, gx, gy)) return false;
    }
    return true;
  }

  private makeNoise(range: number, x = this.player.gx, y = this.player.gy) {
    const heard = alertNearby(this.floor.enemies, x, y, range, (gx, gy) => !isTileBlockingMove(this.floor, gx, gy));
    if (heard && range >= 7) {
      audio.sfxStalk();
      this.addFloat('FOOTSTEPS', SCREEN_W / 2, 72, 2);
    }
  }

  private foundSecret() {
    const p = this.player;
    this.floor.secretFound = true;
    p.secrets += 1;
    this.addScore(300);
    this.save.totalSecrets += 1;
    this.save.campShards += 5;
    writeSave(this.save);
    this.advanceQuest('crack_secrets', 1);
    this.unlockAchievement('secret_finder');
    audio.sfxSecret();
    this.addFloat('SECRET!', SCREEN_W / 2, 34, 3);
  }

  private tryMove(dir: Dir): void {
    const p = this.player;
    if (p.stepCooldown > 0) return;
    const nx = p.gx + DIR_DX[dir];
    const ny = p.gy + DIR_DY[dir];

    if (this.floor.veil?.wall === nx+','+ny) {
      this.floor.tiles[ny][nx] = TileType.Empty;
      delete this.floor.veil;
      this.foundSecret();
    }
    const blockingEnemy = this.findEnemyAt(nx, ny);
    const blockingProp = this.hasSolidPropAt(nx, ny);
    if (isTileBlockingMove(this.floor, nx, ny) || blockingEnemy || blockingProp) {
      p.bumpX = DIR_DX[dir] * 0.08;
      p.bumpY = DIR_DY[dir] * 0.08;
      audio.sfxBump();
      this.shake(1.2, 0.08);
      return;
    }

    const strafe = (dir + p.dir) % 2 === 1;
    p.stepStrike = strafe && p.weapon === 'knife' && !p.attackTimer ? 0.32 : 0;
    p.fromX = p.x;
    p.fromY = p.y;
    p.fromAngle = p.angle;
    p.gx = nx;
    p.gy = ny;
    p.moveT = this.smoothSteps ? 0 : 1;
    p.moveDur = 0.17;
    p.stepCooldown = p.moveDur;
    if (!this.smoothSteps) {
      p.x = nx + 0.5;
      p.y = ny + 0.5;
    }
    p.bobPhase += 2.2;
    audio.sfxStep();

    const rad = (p.passiveRelics.includes('lantern') ? 3 : 2) + (p.pack.amulet === 'wisp' ? 1 : 0);
    revealAround(this.floor, nx, ny, rad);
    this.collectPickupAt(nx, ny);

    if (this.spikesRaised(nx, ny)) {
      this.damagePlayer(1, 'SPIKE!');
      p.invulnTimer = 0.95;
      if (this.mode !== 'PLAYING') return;
    }

    // Check pressure plate step trigger!
    const plate = this.floor.props.find((pr) => pr.gx === nx && pr.gy === ny && pr.kind === 'plate');
    if (plate) {
      plate.kind = 'plate_on';
      audio.sfxPlate();
      this.triggerGateLinks(nx, ny, 'PLATE!');
    }
    this.emitHud();
  }

  private litSwitches() {
    return this.floor.props.filter(
      (pr) =>
        (pr.kind === 'lever_on' || pr.kind === 'plate_on') &&
        this.floor.seal?.switches.includes(pr.gx + ',' + pr.gy),
    ).length;
  }

  private triggerGateLinks(tx: number, ty: number, label: string): void {
    const key = `${tx},${ty}`;
    const seal = this.floor.seal;
    if (seal?.switches.includes(key)) {
      const lit = this.litSwitches();
      if (lit < seal.switches.length) {
        this.addFloat('SEAL '+lit+'/2',SCREEN_W/2,42,3);
        return;
      }
    }
    const targets = this.floor.gateLinks?.[key] ?? [];
    let opened = 0;
    for (const gKey of targets) {
      const [gx, gy] = gKey.split(',').map(Number);
      if (this.floor.tiles[gy]?.[gx] === TileType.Gate && !this.floor.doorOpening[gKey]) {
        this.floor.doorOpening[gKey] = true;
        opened++;
      }
    }
    if (opened > 0) {
      audio.sfxGate();
      this.shake(2.4, 0.28);
      this.addScore(110);
      this.addFloat('GATE OPEN!', SCREEN_W / 2, 36, 3);
      this.toastQueue.push('GATE RAISED');
    } else {
      this.addFloat(label, SCREEN_W / 2, 42, 3);
    }
  }

  private collectPickupAt(gx: number, gy: number): void {
    const loot = this.floor.props.filter(pr=>pr.gx===gx && pr.gy===gy && pr.kind==='loot');
    for (const pr of loot) {
      // Only generated duplicates convert to gold. A dropped item (negative
      // id) always remains recoverable, even if its owner has another copy.
      if (pr.id > 0 && pr.item && !isSupply(pr.item) && owns(this.player, pr.item)) {
        this.floor.props.splice(this.floor.props.indexOf(pr), 1);
        this.player.gold += 15;
        this.addFloat('DUPLICATE +15G', SCREEN_W / 2, 40, 3);
        continue;
      }
      if (!pr.item || !storeItem(this.player.pack,pr.item)) {
        this.addFloat('PACK FULL',SCREEN_W/2,36,3);
        break;
      }
      if (this.lootPreview?.item === pr.item) this.lootPreview.stored = true;
      this.floor.props.splice(this.floor.props.indexOf(pr),1);
      this.player.potions = countItem(this.player.pack,'potion');
      this.addFloat(describe(pr.item)[0].toUpperCase(),SCREEN_W/2,40,3);
      audio.sfxPickup();
    }
    const idx = this.floor.props.findIndex(
      (pr) =>
        pr.gx === gx &&
        pr.gy === gy &&
        (pr.kind === 'gold' ||
          pr.kind === 'key' ||
          pr.kind === 'potion' ||
          pr.kind === 'ether' ||
          pr.kind === 'relic'),
    );
    if (idx < 0) return;
    const pr = this.floor.props[idx];
    this.floor.props.splice(idx, 1);

    if (pr.kind === 'gold') {
      this.player.gold += 18;
      this.addScore(50);
      if (this.player.gold >= 200) this.unlockAchievement('rich_raider');
      this.setMood('grin', 0.5);
      audio.sfxPickup();
      this.addFloat('+18G', SCREEN_W / 2, 42, 3);
    } else if (pr.kind === 'key') {
      this.player.keys += 1;
      this.addScore(100);
      this.setMood('grin', 0.8);
      audio.sfxKey();
      this.addFloat('KEY!', SCREEN_W / 2, 40, 3);
    } else if (pr.kind === 'potion') {
      this.receive('potion');
      this.addScore(60);
      this.setMood('grin', 0.6);
      audio.sfxPickup();
      this.addFloat('+POTION', SCREEN_W / 2, 40, 3);
    } else if (pr.kind === 'ether') {
      this.player.mp = this.player.maxMp;
      this.addScore(70);
      this.setMood('grin', 0.6);
      audio.sfxHeal();
      this.addFloat('FULL MP!', SCREEN_W / 2, 40, 3);
    } else if (pr.kind === 'relic') {
      this.player.relics += 1;
      this.player.gold += 45;
      this.addScore(260);
      if (this.player.gold >= 200) this.unlockAchievement('rich_raider');
      const passive = this.grantPassiveRelic();
      this.setMood('grin', 1.1);
      audio.sfxSecret();
      this.addFloat(passive ? RELICS[passive].short : 'RELIC!', SCREEN_W / 2, 38, 3);
      this.spawnParticles(SCREEN_W / 2, 46, 14, 3);
    }
    this.emitHud();
  }

  private improveCrit(bonus: number): void {
    const gain = Math.max(0, Math.min(bonus, COMBAT.critCap - this.player.critChance));
    this.player.critChance += gain;
    this.addFloat(`CRIT +${Math.round(gain * 100)}%`, SCREEN_W / 2, 34, 3);
  }

  private updateGuardStats(): void {
    const p = this.player;
    const buckler = p.heroClass === 'knight' && p.offhand === 'buckler';
    p.shieldTier = p.offhand === 'tower' ? 3 : buckler ? 2 : 1;
    p.parryBonus = p.offhand === 'tower' ? 0.05 : HERO_CLASSES[p.heroClass].parryBonus;
  }

  private equipOffhand(off: OffhandKind): void {
    const p = this.player;
    if (p.offhand === 'dagger' && off !== 'dagger') p.critChance = Math.max(0.05, p.critChance - 0.1);
    if (off === 'dagger' && p.offhand !== 'dagger') p.critChance += 0.1;
    p.offhand = off;
    this.updateGuardStats();
    if (off === 'dagger' || off === 'torchblade') {
      this.unlockAchievement('dual_wielder');
    }
  }

  private equipArmor(arm: ArmorKind): void {
    const p = this.player;
    const prevHpBonus = p.armor === 'leather' || p.armor === 'dragonscale' ? 2 : 0;
    const nextHpBonus = arm === 'leather' || arm === 'dragonscale' ? 2 : 0;
    const prevCritBonus = p.armor === 'shadowcloak' ? 0.12 : 0;
    const nextCritBonus = arm === 'shadowcloak' ? 0.12 : 0;
    const diff = nextHpBonus - prevHpBonus;
    p.armor = arm;
    if (diff !== 0) {
      p.maxHp = Math.max(1, p.maxHp + diff);
      p.hp = Math.max(1, Math.min(p.maxHp, p.hp));
    }
    p.critChance = Math.max(0.05, p.critChance + (nextCritBonus - prevCritBonus));
    const baseStam = p.heroClass === 'rogue' ? 54 : 38;
    p.staminaRegen = arm === 'leather' ? Math.max(baseStam, 44)
      : arm === 'ironplate' || arm === 'dragonscale' ? baseStam - 6 : baseStam;
    if (arm === 'shadowcloak' || arm === 'dragonscale') {
      p.poisonTimer = 0;
    }
  }

  private openShop(): void {
    const missingSpell = (['firebolt', 'frost', 'mend', 'thunder'] as SpellId[]).find(
      (s) => !this.player.spellsUnlocked.includes(s),
    );
    const missingRelic = utilityRelics.find((r) => !owns(this.player,r));
    const missingOffhand = (['dagger', 'grimoire'] as const).find(o => !owns(this.player, o));
    const missingArmor = (['leather', 'ironplate'] as const).find(a => !owns(this.player, a));

    if (this.shopItems.length === 0) {
      this.shopItems = [
        { id: 'potion', title: 'HP POTION', desc: '+1 POTION', cost: 25 },
        { id: 'key', title: 'BRASS KEY', desc: 'UNLOCK GATE', cost: 40 },
        missingOffhand
          ? { id: `offhand:${missingOffhand}`, title: OFFHAND_META[missingOffhand].name.toUpperCase(), desc: 'OFFHAND', cost: 85 }
          : missingRelic
            ? { id: `relic:${missingRelic}`, title: RELICS[missingRelic].name.toUpperCase(), desc: 'PASSIVE', cost: 60 }
            : { id: 'heart', title: 'VITAL ELIXIR', desc: '+1 MAX HP', cost: 85 },
        missingArmor
          ? { id: `armor:${missingArmor}`, title: ARMOR_META[missingArmor].name.toUpperCase(), desc: 'ARMOR', cost: missingArmor === 'leather' ? 60 : 95 }
          : missingSpell
            ? { id: `spell:${missingSpell}`, title: `TOME ${SPELLS[missingSpell].short}`, desc: 'NEW SPELL', cost: 55 }
            : { id: 'blade', title: 'WHETSTONE', desc: '+1 ATK', cost: 95 },
      ];
    } else {
      // Refresh any unsold item the player already acquired elsewhere (e.g. chest/boss)
      this.shopItems = this.shopItems.map((it) => {
        if (it.sold) return it;
        if (it.id.startsWith('relic:') && owns(this.player,it.id.slice(6) as RelicId)) {
          return { id: 'heart', title: 'VITAL ELIXIR', desc: '+1 MAX HP', cost: 85 };
        }
        if (it.id.startsWith('spell:') && this.player.spellsUnlocked.includes(it.id.slice(6) as SpellId)) {
          return { id: 'blade', title: 'WHETSTONE', desc: '+1 ATK', cost: 95 };
        }
        if (it.id.startsWith('offhand:') && owns(this.player, it.id.slice(8) as OffhandKind)) {
          return { id: 'blade', title: 'WHETSTONE', desc: '+1 ATK', cost: 95 };
        }
        if (it.id.startsWith('armor:') && owns(this.player, it.id.slice(6) as ArmorKind)) {
          return { id: 'heart', title: 'VITAL ELIXIR', desc: '+1 MAX HP', cost: 85 };
        }
        return it;
      });
    }
    this.resetCharge();
    this.shopIndex = 0;
    this.overlayCooldown = 0.2;
    this.mode = 'SHOP';
    audio.sfxMerchant();
    this.emitHud();
  }

  private buyShopItem(item: ShopItem): void {
    if (!item || item.sold) { audio.sfxBump(); return; }
    if (this.player.gold < item.cost) {
      audio.sfxBump();
      this.addFloat('NEED GOLD', SCREEN_W / 2, 42, 2);
      return;
    }
    this.player.gold -= item.cost;
    item.sold = true;
    audio.sfxBuy();
    this.unlockAchievement('shopper');

    if (item.id === 'potion') this.receive('potion');
    else if (item.id === 'key') this.player.keys += 1;
    else if (item.id === 'heart') {
      this.player.maxHp += 1;
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 2);
    } else if (item.id === 'blade') this.player.atk += 1;
    else if (item.id.startsWith('offhand:')) {
      this.rewardGear(item.id.slice(8) as OffhandKind);
    } else if (item.id.startsWith('armor:')) {
      this.rewardGear(item.id.slice(6) as ArmorKind);
    } else if (item.id.startsWith('relic:')) {
      const r = item.id.slice(6) as RelicId;
      this.gainRelic(r);
    } else if (item.id.startsWith('spell:')) {
      const sp = item.id.slice(6) as SpellId;
      if (!this.player.spellsUnlocked.includes(sp)) this.player.spellsUnlocked.push(sp);
      this.player.spell = sp;
    }
    this.setMood('grin', 0.8);
    this.emitHud();
  }

  private getContextPrompt(): string | null {
    const p = this.player;
    const fx = p.gx + DIR_DX[p.dir];
    const fy = p.gy + DIR_DY[p.dir];
    if (fx < 0 || fy < 0 || fx >= this.floor.width || fy >= this.floor.height) return null;

    const foe = this.findEnemyAt(fx, fy);
    if (foe?.parried && foe.state === 'stagger' && !p.attackTimer && !p.exhausted && !this.aHeld) {
      const result = this.shoveTarget(foe);
      if (result) return 'TAP Z: ' + result.label;
    }
    const tile = this.floor.tiles[fy][fx];
    if (tile === TileType.Door) return 'A: OPEN DOOR';
    if (tile === TileType.Gate && this.floor.seal?.gate === fx+','+fy) return 'LEVER + PLATE '+this.litSwitches()+'/2';
    if (tile === TileType.Gate) return 'USE LEVER/PLATE';
    if (tile === TileType.LockedDoor) return p.keys > 0 ? 'A: UNLOCK' : 'LOCKED (KEY)';
    if (tile === TileType.Ascent) return 'A: RETURN B'+(this.floor.level-1);
    if (tile === TileType.Stairs) {
      const bossAlive = this.floor.enemies.some((e) => e.isBoss && e.state !== 'dead');
      return bossAlive ? 'DEFEAT BOSS' : !this.runEndless && this.floor.level%2===0 ? 'A: LEAVE REGION' : 'A: DESCEND';
    }
    if (tile === TileType.Secret) {
      const hits = this.floor.wallCracks?.[`${fx},${fy}`] ?? 0;
      return hits > 0 ? `HIT WALL (${hits}/3)` : null;
    }

    const pr = this.findPropAt(fx, fy);
    if (pr?.kind === 'merchant') return 'A: SHOP';
    if (pr?.kind === 'npc_keeper') return this.floor.level === 1 ? 'A: WOUNDED KEEPER' : 'A: LIFT KEEPER';
    if (pr?.kind === 'npc_smith') return 'A: SMITH';
    if (pr?.kind === 'npc_healer') return 'A: HEALER';
    if (pr?.kind === 'npc_gambler') return 'A: GAMBLE';
    if (pr?.kind === 'altar') return 'A: ALTAR';
    if (pr?.kind === 'lore_tablet') return 'A: READ';
    if (pr?.kind === 'lever') return 'A: PULL';
    if (pr?.kind === 'urn') return 'A: SMASH';
    if (pr?.kind === 'chest' || pr?.kind === 'mimic_chest') return 'A: OPEN';
    if (pr?.kind === 'shrine') return 'A: HEAL';
    return null;
  }

  private openEncounter(pr: FloorData['props'][number], silent = false, keepIndex = false): void {
    const p = this.player;
    let enc: EncounterState | null = null;
    if (pr.kind === 'altar') {
      const armorHp = p.armor === 'leather' || p.armor === 'dragonscale' ? 2 : 0;
      if (!silent) audio.sfxAltar();
      enc = {
        kind: 'altar',
        title: 'CURSED ALTAR',
        lines: ['POWER DEMANDS A TOLL.'],
        propId: pr.id,
        options: [
          { id: 'blood', label: 'BLOOD PACT', sub: '-1 HPMAX  +2 ATK', disabled: p.maxHp - armorHp <= 2 },
          { id: 'greed', label: 'GREED SEAL', sub: '+110G HASTE 3 KILLS' },
          { id: 'mana', label: 'MANA WELL', sub: '+25MPMAX -1HP', disabled: p.hp <= 1 },
          { id: 'leave', label: 'WALK AWAY', sub: 'NO PENALTY' },
        ],
      };
    } else if (pr.kind === 'npc_keeper') {
      const wounded = this.floor.level === 1;
      enc = {
        kind: 'keeper',
        title: wounded ? 'WOUNDED KEEPER' : 'LIFT KEEPER',
        lines: [wounded ? 'HELP ME. I RUN THE LIFT ON B2.' : 'ONE WAY. LEAVE B2 LOOT BEHIND.'],
        propId: pr.id,
        options: [
          wounded
            ? { id: 'rescue', label: 'AID KEEPER', sub: '1 RED FLASK', disabled: !p.potions }
            : { id: 'ride', label: 'RIDE TO B3', sub: 'SKIP SEAL' },
          { id: 'leave', label: 'LEAVE', sub: '' },
        ],
      };
    } else if (pr.kind === 'npc_smith') {
      if (!silent) audio.sfxMerchant();
      enc = {
        kind: 'smith',
        title: 'IRON SMITH',
        lines: [pr.used ? 'FORGE IS COLD.' : 'ONE FORGE ONLY.'],
        propId: pr.id,
        options: [
          { id: 'smith_atk', label: 'FORGE EDGE', sub: '+2 ATK', cost: 125, disabled: Boolean(pr.used) || p.gold < 125 },
          { id: 'smith_crit', label: 'HONE BLADE', sub: '+6% CRIT', cost: 40, disabled: Boolean(pr.used) || p.critChance >= COMBAT.critCap || p.gold < 40 },
          { id: 'smith_hp', label: 'TEMPER MAIL', sub: '+1 HPMAX', cost: 50, disabled: Boolean(pr.used) || p.gold < 50 },
          { id: 'leave', label: 'LEAVE', sub: '' },
        ],
      };
    } else if (pr.kind === 'npc_healer') {
      if (!silent) audio.sfxHeal();
      const alreadyFull = p.hp >= p.maxHp && p.poisonTimer <= 0;
      enc = {
        kind: 'healer',
        title: 'CRYPT HEALER',
        lines: ['REST YOUR BONES.'],
        propId: pr.id,
        options: [
          { id: 'heal_full', label: 'FULL MEND', sub: alreadyFull ? 'ALREADY FULL' : 'FULL HP & CURE', cost: 30, disabled: alreadyFull || p.gold < 30 },
          { id: 'heal_mp', label: 'BREW ELIXIR', sub: 'FULL MP +1 POT', cost: 25, disabled: p.gold < 25 },
          { id: 'heal_free', label: 'BLESSING', sub: pr.used ? 'USED' : '+2 HP FREE', disabled: Boolean(pr.used) },
          { id: 'leave', label: 'LEAVE', sub: '' },
        ],
      };
    } else if (pr.kind === 'npc_gambler') {
      if (!silent) audio.sfxMerchant();
      enc = {
        kind: 'gambler',
        title: 'COIN ROGUE',
        lines: [`BETS LEFT: ${3 - (pr.bets ?? 0)}`],
        propId: pr.id,
        options: [
          { id: 'bet_25', label: 'FLIP 25G', sub: 'WIN +50G (52%)', cost: 25, disabled: (pr.bets ?? 0) >= 3 || p.gold < 25 },
          { id: 'bet_50', label: 'FLIP 50G', sub: 'WIN +100G+POT', cost: 50, disabled: (pr.bets ?? 0) >= 3 || p.gold < 50 },
          { id: 'buy_luck', label: 'LUCKY CHARM', sub: pr.used ? 'SOLD' : 'RELIC / +CRT', cost: 65, disabled: Boolean(pr.used) || p.gold < 65 || (p.critChance >= COMBAT.critCap && utilityRelics.every(r => owns(p,r))) },
          { id: 'leave', label: 'LEAVE', sub: '' },
        ],
      };
    } else if (pr.kind === 'lore_tablet') {
      audio.sfxLore();
      const entry = LORE_ENTRIES.find((l) => l.id === pr.loreId) ?? LORE_ENTRIES[0];
      const isNew = !this.save.loreFound.includes(entry.id);
      if (isNew) {
        this.save.loreFound.push(entry.id);
        this.addScore(60);
        p.mp = Math.min(p.maxMp, p.mp + 16);
        this.save.campShards += 3;
        writeSave(this.save);
        if (this.save.loreFound.length >= 3) this.unlockAchievement('lore_keeper');
        this.toastQueue.push(`LORE ${this.save.loreFound.length}/${LORE_ENTRIES.length}`);
      }
      enc = {
        kind: 'lore',
        title: entry.title.toUpperCase(),
        lines: entry.screenLines,
        propId: pr.id,
        loreId: entry.id,
        options: [{ id: 'leave', label: isNew ? 'CLOSE (+60)' : 'CLOSE', sub: '' }],
      };
    }
    if (!enc) return;
    this.resetCharge();
    this.encounter = enc;
    this.encounterIndex = keepIndex ? Math.min(this.encounterIndex, enc.options.length - 1) : 0;
    this.overlayCooldown = keepIndex ? 0.08 : 0.2;
    this.mode = 'ENCOUNTER';
    this.emitHud();
  }

  private resolveEncounterOption(optId: string): void {
    const enc = this.encounter;
    if (!enc) return;
    const p = this.player;
    const pr = this.floor.props.find((x) => x.id === enc.propId);
    const opt = enc.options.find((o) => o.id === optId);
    if (!opt || opt.disabled) {
      audio.sfxBump();
      return;
    }

    if (optId === 'leave') {
      this.encounter = null;
      this.mode = 'PLAYING';
      audio.sfxClick();
      this.emitHud();
      return;
    }

    if (enc.kind === 'keeper' && pr?.kind === 'npc_keeper') {
      if (optId === 'rescue' && this.floor.level === 1) {
        const index = p.pack.slots.findIndex((s) => s.id === 'potion');
        if (index < 0 || p.keeperRescued) return;
        take(p.pack, index);
        p.potions = countItem(p.pack, 'potion');
        p.keeperRescued = true;
        this.floor.props.splice(this.floor.props.indexOf(pr), 1);
        this.toastQueue.push('LIFT BY B2 ENTRANCE');
        audio.sfxHeal();
      } else if (optId === 'ride' && this.floor.level === 2 && p.keeperRescued) {
        this.descendFloor();
      }
      this.encounter = null;
      this.mode = 'PLAYING';
      this.emitHud();
      return;
    }

    if (enc.kind === 'altar' && pr) {
      pr.kind = 'altar_used';
      p.altarPacts += 1;
      this.unlockAchievement('pact_bearer');
      audio.sfxAltar();
      this.screenFlash = 0.55;
      this.screenFlashShade = 0;
      this.shake(3.0, 0.22);
      if (optId === 'blood') {
        p.maxHp = Math.max(2, p.maxHp - 1);
        p.hp = Math.min(p.hp, p.maxHp);
        p.atk += 2;
        this.addScore(120);
        this.addFloat('BLOOD +2ATK', SCREEN_W / 2, 34, 3);
      } else if (optId === 'greed') {
        p.gold += 110;
        if (p.gold >= 200) this.unlockAchievement('rich_raider');
        p.floorCurseSpeed = 1.2;
        p.curseKillsLeft += COMBAT.curseKills;
        this.addFloat('+110G CURSE', SCREEN_W / 2, 34, 3);
      } else if (optId === 'mana') {
        p.maxMp += 25;
        p.mp = p.maxMp;
        p.hp = Math.max(1, p.hp - 1);
        this.addFloat('MANA +25', SCREEN_W / 2, 34, 3);
      }
      this.encounter = null;
      this.mode = 'PLAYING';
      this.emitHud();
      return;
    }

    if (enc.kind === 'smith') {
      const cost = opt.cost ?? 0;
      if (p.gold < cost) { audio.sfxBump(); return; }
      p.gold -= cost;
      audio.sfxBuy();
      if (pr) pr.used = true;
      if (optId === 'smith_atk') { p.atk += 2; this.addFloat('FORGED +2', SCREEN_W / 2, 34, 3); }
      else if (optId === 'smith_crit') this.improveCrit(0.06);
      else if (optId === 'smith_hp') { p.maxHp += 1; p.hp += 1; this.addFloat('HPMAX +1', SCREEN_W / 2, 34, 3); }
      if (pr) this.openEncounter(pr, true, true);
      else { this.encounter = null; this.mode = 'PLAYING'; this.emitHud(); }
      return;
    }

    if (enc.kind === 'healer') {
      const cost = opt.cost ?? 0;
      if (p.gold < cost) { audio.sfxBump(); return; }
      p.gold -= cost;
      audio.sfxHeal();
      p.healFlash = 0.45;
      if (optId === 'heal_full') { p.hp = p.maxHp; p.poisonTimer = 0; this.addFloat('FULL HP!', SCREEN_W / 2, 34, 3); }
      else if (optId === 'heal_mp') { p.mp = p.maxMp; this.receive('potion'); this.addFloat('MP + POT', SCREEN_W / 2, 34, 3); }
      else if (optId === 'heal_free') {
        if (pr) pr.used = true;
        p.hp = Math.min(p.maxHp, p.hp + 2);
        p.poisonTimer = 0;
        this.addFloat('BLESSED!', SCREEN_W / 2, 34, 3);
      }
      if (pr) this.openEncounter(pr, true, true);
      else { this.encounter = null; this.mode = 'PLAYING'; this.emitHud(); }
      return;
    }

    if (enc.kind === 'gambler') {
      const cost = opt.cost ?? 0;
      if (p.gold < cost) { audio.sfxBump(); return; }
      p.gold -= cost;
      if (pr && optId.startsWith('bet_')) pr.bets = (pr.bets ?? 0) + 1;
      if (optId === 'bet_25') {
        const win = Math.random() < 0.52;
        audio.sfxCoin(win);
        if (win) {
          p.gold += 50;
          if (p.gold >= 200) this.unlockAchievement('rich_raider');
          this.addFloat('WIN +50G!', SCREEN_W / 2, 34, 3);
        } else {
          this.addFloat('LOST -25G', SCREEN_W / 2, 34, 2);
        }
      } else if (optId === 'bet_50') {
        const win = Math.random() < 0.45;
        audio.sfxCoin(win);
        if (win) {
          p.gold += 100;
          this.receive('potion');
          if (p.gold >= 200) this.unlockAchievement('rich_raider');
          this.addFloat('JACKPOT!', SCREEN_W / 2, 34, 3);
        } else {
          this.addFloat('LOST -50G', SCREEN_W / 2, 34, 2);
        }
      } else if (optId === 'buy_luck') {
        if (pr) pr.used = true;
        audio.sfxChest();
        const r = this.grantPassiveRelic();
        if (r) this.addFloat(RELICS[r].short, SCREEN_W / 2, 34, 3);
        else this.improveCrit(0.06);
      }
      if (pr) this.openEncounter(pr, true, true);
      else { this.encounter = null; this.mode = 'PLAYING'; this.emitHud(); }
    }
  }

  private tryInteractOnly(): boolean {
    const p = this.player;
    const fx = p.gx + DIR_DX[p.dir];
    const fy = p.gy + DIR_DY[p.dir];
    const enemyInFront = this.findEnemyAt(fx, fy);
    if (enemyInFront || fx < 0 || fy < 0 || fx >= this.floor.width || fy >= this.floor.height) {
      return false;
    }
    const tile = this.floor.tiles[fy][fx];
    const key = `${fx},${fy}`;
    if (this.floor.shortcut?.button === key) {
      const {x,y} = this.floor.shortcut;
      for(let i=x;i<=x+12;i++) this.floor.tiles[y][i] = TileType.Empty;
      delete this.floor.shortcut;
      this.foundSecret();
      revealAround(this.floor,p.gx,p.gy,3);
      audio.sfxGate();
      return true;
    }
    if (tile === TileType.Ascent) {
      if(this.otherFloor?.floor.level===this.floor.level-1) this.descendFloor(true);
      return true;
    }
    if (tile === TileType.Door) {
      if (!this.floor.doorOpening[key]) {
        this.floor.doorOpening[key] = true;
        audio.sfxDoor();
        this.addFloat('OPENING', SCREEN_W / 2, 48, 2);
      }
      return true;
    }
    if (tile === TileType.LockedDoor) {
      if (this.floor.doorOpening[key]) return true;
      if (p.keys > 0) {
        p.keys -= 1;
        this.floor.doorOpening[key] = true;
        audio.sfxKey();
        this.addFloat('UNLOCKED!', SCREEN_W / 2, 46, 3);
        this.emitHud();
      } else {
        audio.sfxBump();
        this.addFloat('NEED KEY', SCREEN_W / 2, 48, 2);
      }
      return true;
    }
    if (tile === TileType.Stairs) {
      const bossAlive = this.floor.enemies.some((e) => e.isBoss && e.state !== 'dead');
      if (bossAlive) {
        audio.sfxBump();
        this.addFloat('SLAY BOSS', SCREEN_W / 2, 48, 3);
        return true;
      }
      this.descendFloor();
      return true;
    }

    const pr = this.findPropAt(fx, fy);
    if (pr?.kind === 'merchant') { this.openShop(); return true; }
    if (
      pr?.kind === 'npc_keeper' ||
      pr?.kind === 'npc_smith' ||
      pr?.kind === 'npc_healer' ||
      pr?.kind === 'npc_gambler' ||
      pr?.kind === 'altar' ||
      pr?.kind === 'lore_tablet'
    ) {
      this.openEncounter(pr);
      return true;
    }
    if (pr?.kind === 'lever') {
      pr.kind = 'lever_on';
      audio.sfxLever();
      this.triggerGateLinks(fx, fy, 'CLICK!');
      this.emitHud();
      return true;
    }
    if (pr?.kind === 'urn') {
      const idx = this.floor.props.indexOf(pr);
      if (idx >= 0) this.floor.props.splice(idx, 1);
      p.attackTimer = p.attackDur = 0.25;
      p.recoil = 0.4;
      audio.sfxUrn();
      this.makeNoise(7, fx, fy);
      this.advanceQuest('smash_urns', 1);
      this.shake(1.8, 0.14);
      this.spawnParticles(SCREEN_W / 2, 54, 14, 2);
      const roll = Math.random();
      if (roll < 0.45) {
        p.gold += 14;
        if (p.gold >= 200) this.unlockAchievement('rich_raider');
        this.addScore(40);
        this.addFloat('+14G', SCREEN_W / 2, 44, 3);
      } else if (roll < 0.65) {
        this.receive('potion');
        this.addFloat('+POTION', SCREEN_W / 2, 44, 3);
      } else if (roll < 0.85) {
        p.mp = p.maxMp;
        this.addFloat('FULL MP!', SCREEN_W / 2, 44, 3);
      } else {
        const sp = scaleEnemyForRun(
          makeEnemy('spider', fx, fy, this.floor.level),
          this.player.difficulty,
          this.player.mutator,
        );
        sp.actionCooldown = 0.55;
        this.floor.enemies.push(sp);
        audio.sfxMimic();
        this.addFloat('SPIDER!', SCREEN_W / 2, 40, 3);
      }
      this.emitHud();
      return true;
    }
    if (pr?.kind === 'chest') {
      pr.kind = 'chest_open';
      audio.sfxChest();
      p.gold += 38;
      this.addScore(120);
      if (p.gold >= 200) this.unlockAchievement('rich_raider');
      this.setMood('grin', 1.0);
      this.spawnParticles(SCREEN_W / 2, 54, 14, 3);
      this.presentUpgradeChoice(undefined, fx, fy);
      return true;
    }
    if (pr?.kind === 'mimic_chest') {
      const idx = this.floor.props.indexOf(pr);
      if (idx >= 0) this.floor.props.splice(idx, 1);
      this.floor.enemies.push(
        spawnMimicAt(fx, fy, this.floor.level, this.player.difficulty, this.player.mutator)
      );
      audio.sfxMimic();
      this.shake(3.5, 0.28);
      this.screenFlash = 0.7;
      this.screenFlashShade = 3;
      this.setMood('hit', 0.8);
      this.addFloat('MIMIC!', SCREEN_W / 2, 34, 3);
      return true;
    }
    if (pr?.kind === 'shrine') {
      pr.kind = 'shrine_used';
      p.hp = p.maxHp;
      p.mp = p.maxMp;
      p.stamina = p.maxStamina;
      p.poisonTimer = 0;
      p.healFlash = 0.55;
      this.setMood('grin', 1.0);
      audio.sfxHeal();
      this.addFloat('RESTORED!', SCREEN_W / 2, 38, 3);
      this.spawnParticles(SCREEN_W / 2, 50, 16, 3);
      this.emitHud();
      return true;
    }
    return false;
  }

  private spikesRaised(x: number, y: number) {
    return this.floor.tiles[y]?.[x] === TileType.Trap &&
      ((this.floor.trapTimers[x + ',' + y] ?? 0) + this.time) % 2.4 > 1.45;
  }

  // Only the first light counter against a parried, adjacent foe can push.
  // Evaluate on release so a lowered spike never inflicts damage.
  private shoveTarget(e: Enemy) {
    const x = e.gx + DIR_DX[this.player.dir], y = e.gy + DIR_DY[this.player.dir];
    if (this.findEnemyAt(x, y) || this.hasSolidPropAt(x, y)) return;
    const t = this.floor.tiles[y]?.[x];
    if (t === TileType.Stairs || t === TileType.Ascent) return;
    if (isTileBlockingMove(this.floor, x, y)) return { label: 'SLAM', bonus: 3, x: e.gx, y: e.gy };
    if (this.spikesRaised(x, y)) return { label: 'SPIKE', bonus: 6, x, y };
    return { label: 'SHOVE', bonus: 0, x, y };
  }

  /** chargeTier: 0 = normal tap slash, 1 = partial charge cleave, 2 = full charge heavy special! */
  private performPrimaryAction(chargeTier: 0 | 1 | 2 = 0): void {
    const p = this.player;
    const fx = p.gx + DIR_DX[p.dir];
    const fy = p.gy + DIR_DY[p.dir];
    const enemyInFront = this.findEnemyAt(fx, fy);

    if (p.attackTimer > 0 || p.exhausted > 0 || p.blockActive) return;
    const cost = staminaCost(p,p.weapon,COMBAT.costs[chargeTier]);
    if (p.stamina < cost) {
      this.addFloat('LOW STAMINA', SCREEN_W / 2, 40, 3);
      audio.sfxBump();
      return;
    }
    spendStamina(p, cost);
    const light = p.heroClass === 'rogue' ? COMBAT.rogueRecovery : COMBAT.lightRecovery;
    p.attackDur = chargeTier === 2 ? COMBAT.heavyRecovery : chargeTier === 1 ? 0.36 : light;
    p.attackDur *= weapons[p.weapon].speed ?? 1;
    p.attackTimer = p.attackDur;
    p.attackCombo = chargeTier > 0 ? 2 : (p.attackCombo + 1) % 3;
    p.recoil = chargeTier === 2 ? 0.95 : chargeTier === 1 ? 0.6 : 0.35;
    if (chargeTier === 2) {
      p.heavySlashFlash = 0.42;
      audio.sfxHeavySlash();
    } else {
      audio.sfxSlash(p.attackCombo);
    }

    if (
      fx >= 0 && fy >= 0 && fx < this.floor.width && fy < this.floor.height &&
      this.floor.tiles[fy][fx] === TileType.Secret
    ) {
      const wKey = `${fx},${fy}`;
      if (!this.floor.wallCracks) this.floor.wallCracks = {};
      const nextHits = (this.floor.wallCracks[wKey] ?? 0) + (p.weapon === 'mace' || chargeTier === 2 ? 3 : chargeTier === 1 ? 2 : 1);
      if (nextHits >= 3) {
        delete this.floor.wallCracks[wKey];
        this.floor.tiles[fy][fx] = TileType.Empty;
        this.foundSecret();
        revealAround(this.floor, fx, fy, 3);
        audio.sfxWallBreak();
        this.makeNoise(9, fx, fy);
        this.shake(3.8, 0.3);
        this.screenFlash = 0.45;
        this.screenFlashShade = 3;
        this.spawnParticles(SCREEN_W / 2, 52, 24, 2);
        this.addFloat('VAULT OPEN!', SCREEN_W / 2, 34, 3);
        this.setMood('grin', 1.1);
        this.emitHud();
      } else {
        this.floor.wallCracks[wKey] = nextHits;
        audio.sfxWallCrack();
        this.shake(2.0, 0.16);
        this.spawnParticles(SCREEN_W / 2, 52, 12, 1);
        this.addFloat(`CRACK ${nextHits}/3`, SCREEN_W / 2, 38, 2);
      }
      return;
    }

    for (const proj of this.projectiles) {
      if (proj.fromPlayer) continue;
      const dx = proj.x - p.x;
      const dy = proj.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist < (chargeTier === 2 ? 2.1 : 1.6)) {
        const dot = (dx * DIR_DX[p.dir] + dy * DIR_DY[p.dir]) / Math.max(0.01, dist);
        if (dot < 0.2) continue;
        proj.fromPlayer = true;
        proj.life = 2.0;
        proj.vx = DIR_DX[p.dir] * 6;
        proj.vy = DIR_DY[p.dir] * 6;
        proj.dmg = power(p) + (chargeTier === 2 ? 12 : 6);
        audio.sfxParry();
        this.addFloat('DEFLECT!', SCREEN_W / 2, 38, 3);
        this.spawnParticles(SCREEN_W / 2, 48, 10, 3);
        return;
      }
    }

    const heavy = chargeTier === 2;
    const stepStrike = p.weapon === 'knife' && chargeTier === 0 && !!p.stepStrike;
    p.stepStrike = 0;
    let drained = false;
    const executeHit = (target: Enemy, reachMult = 1.0) => {
      if (target.state === 'frozen') {
        this.triggerElementalCombo(target, 'shatter');
        return;
      }
      const shove = target.parried && target.state === 'stagger' && target === enemyInFront &&
        !target.isBoss && chargeTier === 0 ? this.shoveTarget(target) : undefined;
      target.parried = false;
      if (p.weapon === 'shortsword' && target.state === 'stagger') {
        p.attackTimer = p.attackDur = Math.min(p.attackDur, 0.22);
      }
      if (heavy) {
        if (p.weapon === 'sunblade') {
          target.burnTimer = 2.5;
          target.burnTick = 0.9;
        }
        if (p.weapon === 'voidblade' && target.state === 'windup') reachMult *= 1.2;
        if (p.weapon === 'cleaver' && target.hp <= target.maxHp / 2) reachMult *= 1.3;
        if (p.weapon === 'staff' && !drained) {
          const amount = Math.min(8, p.mpReserve, p.maxMp - p.mp);
          p.mpReserve -= amount;
          p.mp += amount;
          drained = true;
        }
      }
      const isCrit =
        stepStrike || target.state === 'stagger' || Math.random() < Math.min(COMBAT.critCap, p.critChance);
      const mult = COMBAT.attackPower[chargeTier] * (isCrit ? 1.55 : 1);
      const armored = ['skeleton', 'automaton', 'golem', 'warden'].includes(target.kind);
      const pierce = p.weapon === 'mace' && armored;
      const exposed = target.armorBroken;
      if (pierce && heavy && !exposed) {
        target.armorBroken = true;
        this.addFloat('ARMOR BREAK', SCREEN_W / 2, 59, 3);
      }
      p.bloodied = p.weapon;
      const close = p.weapon === 'spear' && target === enemyInFront;
      const baseDamage = Math.round(power(p) * mult * reachMult * (close ? 0.65 : 1));
      const reduction = armored && target.kind !== 'warden' && !exposed && !pierce ? 1 : 0;
      const bell = p.pack.amulet === 'bell' && target.state === 'stagger' ? 2 : 0;
      const dmg = Math.max(1, baseDamage - reduction + (pierce ? 3 : 0) + (exposed ? 1 : 0) + bell) + (shove?.bonus ?? 0);
      if (p.passiveRelics.includes('ember_ring') && (chargeTier === 2 || Math.random() < 0.35)) {
        target.burnTimer = 3.5;
        target.burnTick = 0.9;
      }
      if (p.weapon === 'frostaxe' && (chargeTier === 2 || Math.random() < 0.18) && target.state !== 'dead') {
        interrupt(target, 'frozen');
      }
      if (p.weapon === 'bloodfang' && isCrit && dmg >= target.hp && p.hp < p.maxHp) {
        p.hp = Math.min(p.maxHp, p.hp + 1);
        this.addFloat('LEECH +1', SCREEN_W / 2, 54, 3);
      }
      this.damageEnemy(
        target,
        dmg,
        isCrit,
        false,
        shove ? shove.label + ' -' + dmg : chargeTier === 2 ? `HEAVY ${dmg}!` : undefined
      );
      if (shove) {
        target.gx = shove.x;
        target.gy = shove.y;
        if (shove.bonus) {
          this.shake(3, 0.2);
          this.hitStop = 0.09;
          this.spawnParticles(SCREEN_W / 2, 52, 12, 3);
          audio.sfxBlock();
        }
      }
      if (p.weapon === 'greatsword' && !target.isBoss) interrupt(target,'stagger');
      if (chargeTier === 2 && target.state !== 'dead') {
        this.hitStop = 0.085;
        this.shake(3.4, 0.24);
        this.spawnParticles(SCREEN_W / 2, 46, 20, 3);
        if (!target.isBoss) {
          interrupt(target, 'stagger');
        }
      }
      // Dual-wield offhand follow-up strike!
      if (this.mode === 'PLAYING' && target.state !== 'dead' && this.isDualWield()) {
        const offMult = p.offhand === 'dagger' ? 0.2 : 0.15;
        const offDmg = Math.max(1, Math.round(power(p) * offMult * reachMult));
        if (p.offhand === 'torchblade') {
          target.burnTimer = 3.0;
          target.burnTick = 0.9;
        }
        this.damageEnemy(target, offDmg, false, true, `OFF -${offDmg}`);
      }
    };

    // Commit the targets before applying hits. A killing blow can open the
    // reward screen, which ends the swing before any further targets.
    const hits: [Enemy, number][] = [];
    if (heavy && p.weapon === 'axe') {
      if (enemyInFront) hits.push([enemyInFront, 1]);
      for (const side of [1, 3]) {
        const dir = (p.dir + side) % 4;
        const flank = this.findEnemyAt(p.gx + DIR_DX[dir], p.gy + DIR_DY[dir]);
        if (flank) hits.push([flank, 0.6]);
      }
    } else {
      let reach = heavy || weapons[p.weapon].reach || (enemyInFront && p.weapon === 'greatsword') ? 2 : 1;
      if (heavy && p.weapon === 'spear') reach = 3;
      const cleave = heavy || p.weapon === 'greatsword';
      for (let distance = 1; distance <= reach; distance++) {
        const x = p.gx + DIR_DX[p.dir] * distance;
        const y = p.gy + DIR_DY[p.dir] * distance;
        if (isTileBlockingMove(this.floor, x, y) || this.hasSolidPropAt(x, y)) break;
        const target = this.findEnemyAt(x, y);
        if (!target) continue;
        const falloff = distance === 1 ? 1 : hits.length ? 0.75 : heavy ? 0.9 : 0.85;
        hits.push([target, falloff]);
        if (!cleave) break;
      }
    }
    if (!hits.length && heavy) p.attackTimer = p.attackDur = COMBAT.heavyMiss;
    if (heavy || hits.length) this.makeNoise(heavy ? 7 : 4);
    for (const [target, multiplier] of hits) {
      if (this.mode !== 'PLAYING') break;
      executeHit(target, multiplier);
    }
  }

  private performBlock(): void {
    const p = this.player;
    if (p.exhausted || p.attackTimer) return;
    p.blockActive = true;
    if (!p.parryCooldown) {
      p.blockTimer = parryWindow(p);
      p.parryCooldown = COMBAT.parryCooldown;
    }
    p.mood = 'guard';
    p.moodTimer = 0.28;
    audio.sfxClick();
  }

  private damageEnemy(
    e: Enemy,
    dmg: number,
    crit: boolean,
    fromBurn = false,
    customLabel?: string
  ): void {
    if (e.state === 'dead') return;
    e.hp -= dmg;
    e.hitFlash = 0.14;

    if (e.isBoss && e.phase === 1 && e.hp > 0 && e.hp <= e.maxHp * 0.5) {
      e.phase = 2;
      e.speed = Math.max(0.55, e.speed * (e.kind === 'archon' || e.kind === 'king' ? 0.78 : 0.9));
      this.screenFlash = 0.65;
      this.screenFlashShade = 3;
      this.shake(3.8, 0.35);
      audio.sfxMimic();
      this.addFloat('PHASE II!', SCREEN_W / 2, 24, 3);
    }

    if (!fromBurn) {
      audio.sfxHit(crit);
      this.hitStop = crit ? 0.065 : 0.03;
      this.player.recoil = crit ? 0.8 : 0.45;
      this.shake(crit ? 2.8 : 1.6, crit ? 0.18 : 0.1);
      this.spawnParticles(SCREEN_W / 2, 48, crit ? 14 : 8, 3);
    }
    this.addFloat(
      customLabel ?? (fromBurn ? `BRN -${dmg}` : crit ? `CRIT ${dmg}!` : `-${dmg}`),
      SCREEN_W / 2,
      34,
      3,
    );

    if (e.hp <= 0) {
      e.state = 'dead';
      this.player.kills += 1;
      if (this.player.curseKillsLeft > 0 && --this.player.curseKillsLeft === 0) {
        this.player.floorCurseSpeed = 1;
        this.addFloat('CURSE LIFTED', SCREEN_W / 2, 58, 3);
      }
      this.player.gold += e.xpGold;
      const killer = this.player;
      killer.mp = Math.min(killer.maxMp, killer.mp + (killer.pack.amulet === 'chalice' ? 16 : 10));
      if (killer.pack.ring === 'spur') killer.stamina = Math.min(killer.maxStamina, killer.stamina + 12);
      this.addScore(e.xpGold * (e.isBoss ? 10 : 5));
      this.save.totalKills += 1;
      this.save.campShards += e.isBoss ? 12 : 2;
      this.save.bestiary[e.kind] = (this.save.bestiary[e.kind] ?? 0) + 1;
      this.advanceQuest('slay_foes', 1);
      if (e.kind === 'skeleton') this.advanceQuest('slay_skels', 1);
      this.unlockAchievement('first_blood');
      if (e.kind === 'mimic') this.unlockAchievement('mimic_slayer');
      if (e.kind === 'warden') this.unlockAchievement('warden_bane');
      if (e.kind === 'king') this.unlockAchievement('crypt_king');
      if (e.kind === 'sentinel' && e.isBoss) this.unlockAchievement('frost_breaker');
      if (e.kind === 'automaton') this.unlockAchievement('clock_smasher');
      if (e.kind === 'archon') this.unlockAchievement('void_slayer');
      if (this.player.gold >= 200) this.unlockAchievement('rich_raider');
      writeSave(this.save);

      // Vampire Fang passive relic heal every 3 kills!
      if (this.player.passiveRelics.includes('fang')) {
        this.player.killStreakForHeal += 1;
        if (this.player.killStreakForHeal >= 3) {
          this.player.killStreakForHeal = 0;
          if (this.player.hp < this.player.maxHp) {
            this.player.hp += 1;
            this.addFloat('FANG +1', SCREEN_W / 2, 56, 3);
          }
        }
      }

      this.setMood('grin', 0.85);
      audio.sfxEnemyDie();
      this.spawnParticles(SCREEN_W / 2, 50, 20, 2);
      this.addFloat(`+${e.xpGold}G`, SCREEN_W / 2, 46, 3);

      if (e.kind === 'archon' && !this.runEndless) {
        this.finishVictory();
        return;
      } else if (e.isBoss) {
        this.player.keys += 1;
        this.addFloat(`${e.name} DOWN`, SCREEN_W / 2, 26, 3);
        audio.sfxVictory();
        this.presentUpgradeChoice(e);
      } else {
        if (e.eliteLoot) {
          const drop = e.eliteLoot.find(id => !owns(this.player, id));
          if (drop) {
            const stored = storeItem(this.player.pack, drop);
            if (!stored) this.dropItem(drop);
            this.lootPreview = { item: drop, stored, remaining: LOOT_PREVIEW_SECONDS };
            audio.sfxPickup();
          } else {
            this.player.gold += 35;
            this.toastQueue.push('ELITE / +35G');
          }
        }
        // Each extra flask slows the next drop. In normal mode a dry streak
        // ends after four kills without supplies, even across floor changes.
        const p = this.player;
        p.dryKills = p.potions ? 0 : (p.dryKills ?? 0) + 1;
        const guaranteed = p.difficulty === 'normal' && p.dryKills >= 4;
        if (guaranteed || Math.random() < 0.24 / (1 + p.potions)) {
          this.receive('potion');
          p.dryKills = 0;
          this.addFloat('+POTION', SCREEN_W / 2, 56, 2);
        }
      }
      this.emitHud();
    }
  }

  private damagePlayer(dmg: number, label = 'OUCH!', attacker?: Enemy, shot?: Projectile): void {
    const p = this.player;
    const isHazard = label === 'PSN!' || label === 'SPIKE!';
    if (p.invulnTimer > 0 && label !== 'PSN!') return;

    const dx = attacker ? attacker.gx - p.gx : -(shot?.vx ?? 0);
    const dy = attacker ? attacker.gy - p.gy : -(shot?.vy ?? 0);
    const frontal = dx * DIR_DX[p.dir] + dy * DIR_DY[p.dir] > Math.hypot(dx, dy) * 0.45;
    const guarding = p.blockActive && frontal && !isHazard;
    if (guarding && p.blockTimer > 0) {
      p.blockTimer = 0;
      p.invulnTimer = 0.15;
      p.parries += 1;
      p.stamina = Math.min(p.maxStamina, p.stamina + 10);
      this.save.totalParries += 1;
      this.advanceQuest('parry_hits', 1);
      if (this.save.totalParries >= 3) this.unlockAchievement('parry_ace');
      audio.sfxParry();
      this.hitStop = 0.08;
      this.screenFlash = 0.55;
      this.screenFlashShade = 3;
      this.shake(2.2, 0.14);
      this.setMood('grin', 0.7);
      this.addFloat('PARRY!', SCREEN_W / 2, 34, 3);
      this.spawnParticles(SCREEN_W / 2, 48, 12, 3);
      if (attacker) {
        if (interrupt(attacker, 'stagger') && !attacker.isBoss) attacker.parried = true;
        attacker.hitFlash = 0.2;
        if (p.passiveRelics.includes('aegis_rune')) {
          this.damageEnemy(attacker, 5, false, true, 'THRN -5');
        }
      }
      this.emitHud();
      return;
    }

    if (guarding) {
      const cost = Math.min(35, 15 + dmg * 5)
        - (p.shieldTier === 3 ? 5 : 0) - (p.pack.ring === 'rivet' ? 5 : 0);
      const enough = p.stamina >= cost;
      spendStamina(p, cost);
      if (enough) {
        dmg = Math.max(0, dmg - Math.min(2, p.shieldTier));
        if (p.offhand === 'buckler') p.dents = Math.min(3, (p.dents ?? 0) + 1);
        audio.sfxBlock();
        this.shake(1.8, 0.12);
        if (!dmg) {
          this.addFloat('BLOCKED', SCREEN_W / 2, 38, 2);
          return;
        }
        label = `BLOCK -${dmg}`;
      } else {
        this.addFloat('GUARD BREAK', SCREEN_W / 2, 52, 3);
      }
    }

    // Apply Armor DEF reduction to non-poison hits (min 1 DMG)
    const armorDef = this.getArmorDef();
    if (armorDef > 0 && !isHazard && dmg > 1) {
      dmg = Math.max(1, dmg - armorDef);
      if (label.startsWith('-')) label = `-${dmg}`;
      else if (label.startsWith('BLOCK -')) label = `BLOCK -${dmg}`;
      else if (label.startsWith('SLAM -')) label = `SLAM -${dmg}`;
      else if (label === 'ZAP!') label = `ZAP -${dmg}`;
    }

    p.hp = Math.max(0, p.hp - dmg);
    if (!guarding && !isHazard && attacker?.kind === 'leech' && dmg > 0 && p.stamina > 0) {
      const drain = Math.min(p.stamina, 18);
      spendStamina(p, drain);
      this.addFloat(`STA -${Math.ceil(drain)}`, SCREEN_W / 2, 52, 3);
    }
    p.hurtFlash = 0.45;
    if (label !== 'PSN!') p.invulnTimer = 0.5;
    // Spider & Sporeling attacks inflict poison (unless immune via armor)!
    if (
      (attacker?.kind === 'spider' || attacker?.kind === 'sporeling') &&
      !this.isPoisonImmune() &&
      p.poisonTimer <= 0 &&
      Math.random() < 0.55
    ) {
      p.poisonTimer = 6.5;
      p.poisonTick = 2.4;
      this.addFloat('POISONED!', SCREEN_W / 2, 48, 3);
    }

    this.setMood('hit', 0.55);
    if (label === 'PSN!') audio.sfxTick();
    else audio.sfxPlayerHurt();
    this.shake(label === 'PSN!' ? 1.5 : 3.4, 0.2);
    this.addFloat(label, SCREEN_W / 2, 36, 3);
    this.emitHud();

    if (p.hp <= 0) this.finishGameOver();
  }

  private presentUpgradeChoice(boss?: Enemy, x = 0, y = 0): void {
    const p = this.player;
    const pair = boss?.isBoss && Object.hasOwn(bossRewards, boss.kind)
      ? bossRewards[boss.kind as keyof typeof bossRewards] : undefined;
    if (pair) {
      // A signature pair, independent of the currently equipped weapon.
      const [blade, gear] = pair;
      const [name, note] = describe(gear);
      const weapon: UpgradeChoice = owns(p, blade)
        ? { id: 'sharpen', title: 'BLADE RUNE', desc: '+1 BASE ATK', icon: 'sword' }
        : { id: blade, title: WEAPON_META[blade].name.toUpperCase(), desc: weapons[blade].note.toUpperCase(), icon: 'sword' };
      const utility: UpgradeChoice = owns(p, gear)
        ? { id: 'heart', title: 'VITAL HEART', desc: '+2 MAX HP & HEAL', icon: 'heart' }
        : { id: 'gear:' + gear, title: name.toUpperCase(), icon: 'shield',
            desc: gear === 'dragonscale' ? '-1 DMG +2 HP / SLOW STA' : note.toUpperCase() };
      this.choices = [weapon, utility];
    } else {
      // Chests offer a basic weapon or tome and a supply. No permanent
      // attack/health upgrades from repeatedly opening ordinary chests.
      const spell = (['firebolt', 'frost', 'mend', 'thunder'] as const).find(id => !p.spellsUnlocked.includes(id));
      const options: UpgradeChoice[] = commonWeapons.filter(id => !owns(p, id)).map(id => ({
        id, title: WEAPON_META[id].name.toUpperCase(), icon: 'sword', desc: id === 'staff' ? 'SPELLS +35% / HEAVY +8 MP' : weapons[id].note.toUpperCase(),
      }));
      if (spell) options.push({ id: 'spell:' + spell, title: 'TOME ' + SPELLS[spell].short, desc: SPELLS[spell].desc, icon: 'spell' });
      const supplies = ['salt', 'tonic', 'broth', 'potion', 'bile'] as const;
      const seed = hashSeed(this.floor.seed + ':CHEST:' + this.floor.level + ':' + x + ':' + y);
      const supply = supplies[(seed >>> 16) % supplies.length];
      const [name, note] = describe(supply);
      this.choices = [
        options.length ? options[seed % options.length] : { id: 'gold', title: 'COIN PURSE', desc: '+25 GOLD', icon: 'heart' },
        { id: 'supply:' + supply, title: name.toUpperCase(), icon: 'heart',
          desc: supply === 'broth' ? 'LOW HP: +2 HP +20 STA' : note.toUpperCase() },
      ];
    }
    this.resetCharge();
    this.choiceIndex = 0;
    this.overlayCooldown = 0.28;
    this.mode = 'CHOICE';
    this.emitHud();
  }

  private applyChoice(choice: UpgradeChoice): void {
    const p = this.player;
    audio.sfxPickup();
    if (isWeapon(choice.id)) this.rewardGear(choice.id);
    else if (choice.id.startsWith('gear:')) {
      const id = choice.id.slice(5) as Item;
      if (isRelic(id)) this.gainRelic(id);
      else this.rewardGear(id);
    } else if (choice.id.startsWith('supply:')) this.receive(choice.id.slice(7) as Supply);
    else if (choice.id === 'gold') p.gold += 25;
    else if (choice.id === 'sharpen') { p.atk += 1; }
    else if (choice.id === 'heart') { p.maxHp += 2; p.hp = p.maxHp; }
    else if (choice.id.startsWith('spell:')) {
      const sp = choice.id.slice(6) as SpellId;
      if (!p.spellsUnlocked.includes(sp)) p.spellsUnlocked.push(sp);
      p.spell = sp;
    }
    this.addScore(150);
    this.mode = 'PLAYING';
    this.addFloat(choice.title, SCREEN_W / 2, 34, 3);
    this.emitHud();
  }

  private descendFloor(ascending = false): void {
    const nextLevel = this.floor.level + (ascending ? -1 : 1);
    const restore = this.otherFloor?.floor.level === nextLevel ? this.otherFloor : undefined;
    if (ascending && !restore) return;
    this.lootPreview = undefined;
    if (!this.runEndless && nextLevel > STORY_FLOORS) {
      this.finishVictory();
      return;
    }
    audio.sfxStairs();
    const nextFloor =
      restore?.floor ??
      generateFloor(
        nextLevel,
        this.activeSeed,
        this.runEndless || nextLevel > STORY_FLOORS,
        this.player.difficulty,
        this.player.mutator,
      );
    const linked = !this.runEndless && (ascending || this.floor.level % 2 === 1);
    const region = Math.ceil(nextLevel / 2);
    this.startTransition(this.runEndless ? nextFloor.name : 'R' + region + ' ' + nextFloor.name, () => {
      this.otherFloor = linked
        ? {
            floor: this.floor,
            shopItems: this.shopItems,
            projectiles: this.projectiles,
            gx: this.player.gx,
            gy: this.player.gy,
            dir: this.player.dir,
          }
        : undefined;
      this.floor = nextFloor;
      if (this.player.keeperRescued) meetKeeper(nextFloor);
      this.shopItems = restore?.shopItems ?? [];
      this.choices = [];
      this.encounter = null;
      this.encounterIndex = 0;

      this.player.gx = restore?.gx ?? nextFloor.spawnX;
      this.player.gy = restore?.gy ?? nextFloor.spawnY;
      this.player.dir = restore?.dir ?? nextFloor.spawnDir;
      this.player.x = this.player.gx + 0.5;
      this.player.y = this.player.gy + 0.5;
      this.player.fromX = this.player.x;
      this.player.fromY = this.player.y;
      this.player.angle = DIR_ANGLE[this.player.dir];
      this.player.fromAngle = this.player.angle;
      this.player.moveT = 1;
      this.player.blockActive = false;
      if (!restore) this.player.invulnTimer = 0.35;
      this.blockHeld = false;
      this.resetCharge();
      // Revisiting an area never refreshes resources, drops or progression.
      if (!restore) {
        this.addScore(200);
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + 1);
        this.player.mp = this.player.maxMp;
        this.player.mpReserve = Math.floor(this.player.maxMp / 2);
        this.player.poisonTimer = 0;
      }
      this.player.blockTimer = 0;
      this.projectiles = restore?.projectiles ?? [];
      this.particles = [];
      this.floatingTexts = [];
      this.hitStop = 0;
      this.shakeTimer = 0;
      this.shakeMag = 0;
      this.screenFlash = 0;
      this.lightningFlash = 0;
      this.mode = 'PLAYING';
      if (!restore && nextLevel >= 3) this.advanceQuest('reach_b3', 1);
      if (nextLevel >= STORY_FLOORS + 1) this.unlockAchievement('endless_delver');
      audio.setMusicMood(
        nextLevel,
        nextFloor.enemies.some((e) => e.isBoss),
        nextFloor.biome,
      );
      this.updateSave();
      this.emitHud();
    });
  }

  private updateSave(won = false): void {
    let changed = false;
    if (this.floor.level > this.save.bestFloor) { this.save.bestFloor = this.floor.level; changed = true; }
    if (this.player.score > this.save.bestScore) { this.save.bestScore = this.player.score; changed = true; }
    if (won) {
      this.save.wins += 1;
      this.save.unlockedEndless = true;
      const t = Math.round(this.elapsedSec);
      if (this.save.bestTimeSec === null || t < this.save.bestTimeSec) this.save.bestTimeSec = t;
      changed = true;
    }
    if (changed) writeSave(this.save);
  }

  private finishVictory(): void {
    this.mode = 'VICTORY';
    this.overlayCooldown = 0.35;
    this.blockHeld = false;
    this.resetCharge();
    this.player.blockActive = false;
    this.projectiles = [];
    this.victoryChoice = 0;
    this.addScore(1000 + this.player.hp * 100);
    this.save.campShards += 25;
    this.unlockAchievement('void_slayer');
    this.updateSave(true);
    audio.stopMusic();
    audio.sfxVictory();
    this.emitHud();
  }

  private finishGameOver(): void {
    this.mode = 'GAME_OVER';
    this.overlayCooldown = 0.35;
    this.blockHeld = false;
    this.resetCharge();
    this.player.blockActive = false;
    this.projectiles = [];
    this.updateSave(false);
    audio.stopMusic();
    audio.sfxGameOver();
    this.emitHud();
  }

  private update(dt: number): void {
    if (this.suspended) return;
    if (this.overlayCooldown > 0) this.overlayCooldown = Math.max(0, this.overlayCooldown - dt);
    if (!['PAUSED', 'PACK', 'MAP', 'CHOICE', 'ENCOUNTER', 'SHOP'].includes(this.mode)) this.time += dt;

    // The reward gets its own window. Keep achievements queued behind it.
    if (this.mode === 'PLAYING' && this.lootPreview) {
      this.lootPreview.remaining -= dt;
      if (this.lootPreview.remaining <= 0) this.lootPreview = undefined;
    } else if (this.mode !== 'PACK') {
      if (this.toastTimer > 0) {
        this.toastTimer -= dt;
        if (this.toastTimer <= 0) this.toastText = null;
      } else if (this.toastQueue.length > 0) {
        this.toastText = this.toastQueue.shift() ?? null;
        this.toastTimer = 2.7;
      }
    }

    if (this.transitionDir === 1) {
      this.transitionAlpha += dt * 3.0;
      if (this.transitionAlpha >= 1) {
        this.transitionAlpha = 1;
        this.transitionMidCb?.();
        this.transitionMidCb = null;
        this.transitionDir = -1;
      }
    } else if (this.transitionDir === -1) {
      this.transitionAlpha -= dt * 2.4;
      if (this.transitionAlpha <= 0) {
        this.transitionAlpha = 0;
        this.transitionDir = 0;
      }
    }

    if (this.screenFlash > 0) this.screenFlash = Math.max(0, this.screenFlash - dt * 3.5);
    if (this.lightningFlash > 0) this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.5);
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      if (this.shakeTimer === 0) this.shakeMag = 0;
    }

    if (this.hitStop > 0) {
      this.hitStop = Math.max(0, this.hitStop - dt);
      return;
    }

    if (this.mode !== 'PLAYING' || this.transitionDir !== 0) return;
    const previousBeat = Math.floor(this.elapsedSec / 1.25);
    this.elapsedSec += dt;
    if (this.player.hp <= this.player.maxHp*0.3 && Math.floor(this.elapsedSec / 1.25) !== previousBeat) {
      audio.sfxHeartbeat();
    }

    // Animate sliding doors!
    for (const key of Object.keys(this.floor.doorOpening)) {
      if (!this.floor.doorOpening[key]) continue;
      const cur = (this.floor.doorAnim[key] ?? 0) + dt * 2.9;
      this.floor.doorAnim[key] = cur;
      if (cur >= 1) {
        const [sx, sy] = key.split(',').map(Number);
        if (this.floor.tiles[sy]?.[sx] !== undefined) {
          this.floor.tiles[sy][sx] = TileType.Empty;
          revealAround(this.floor, sx, sy, 2);
        }
        delete this.floor.doorOpening[key];
      }
    }

    const p = this.player;
    p.stepCooldown = Math.max(0, p.stepCooldown - dt);
    if (p.stepStrike) p.stepStrike = Math.max(0, p.stepStrike - dt);
    if (p.moveT < 1) {
      p.moveT = Math.min(1, p.moveT + dt / p.moveDur);
      const ease = 1 - Math.pow(1 - p.moveT, 3);
      p.x = p.fromX + (p.gx + 0.5 - p.fromX) * ease;
      p.y = p.fromY + (p.gy + 0.5 - p.fromY) * ease;
      p.angle = lerpAngle(p.fromAngle, DIR_ANGLE[p.dir], ease);
    } else {
      p.x = p.gx + 0.5;
      p.y = p.gy + 0.5;
      p.angle = DIR_ANGLE[p.dir];
    }

    p.bumpX *= Math.pow(0.001, dt);
    p.bumpY *= Math.pow(0.001, dt);
    p.recoil = Math.max(0, p.recoil - dt * 4.5);

    if (p.attackTimer > 0) p.attackTimer = Math.max(0, p.attackTimer - dt);
    if (p.heavySlashFlash > 0) p.heavySlashFlash = Math.max(0, p.heavySlashFlash - dt * 2.4);
    if (this.aHeld && p.attackTimer <= 0 && !p.blockActive) {
      // A prompt follow-up fits inside a boss's 600ms stagger. Turning away
      // loses the speed bonus and the interrupted enemy cannot be re-stunned.
      const front = this.findEnemyAt(p.gx + DIR_DX[p.dir], p.gy + DIR_DY[p.dir]);
      this.chargeTime += dt * (front?.state === 'stagger' ? COMBAT.counterChargeRate : 1);
      if (this.chargeTime >= 0.2) {
        p.chargeRatio = Math.min(1, (this.chargeTime - 0.2) / 0.58);
        if (p.chargeRatio >= 1 && !this.chargeNotified) {
          this.chargeNotified = true;
          p.chargeReady = true;
          audio.sfxChargeReady();
          this.spawnParticles(SCREEN_W / 2 + 34, VIEW_H - 22, 10, 3);
        }
      }
    } else if (!this.aHeld) {
      p.chargeRatio = 0;
      p.chargeReady = false;
    }
    if (p.spellCooldown > 0) p.spellCooldown = Math.max(0, p.spellCooldown - dt);
    if (p.castFlash > 0) p.castFlash = Math.max(0, p.castFlash - dt * 2.8);
    if (p.blockTimer > 0) p.blockTimer = Math.max(0, p.blockTimer - dt);
    recover(p, dt, this.aHeld);
    if (this.blockHeld && !p.attackTimer && !p.exhausted && p.stamina >= COMBAT.costs[0]) {
      p.blockActive = true;
    }
    if (p.hurtFlash > 0) p.hurtFlash = Math.max(0, p.hurtFlash - dt);
    if (p.healFlash > 0) p.healFlash = Math.max(0, p.healFlash - dt);
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.moodTimer > 0) {
      p.moodTimer -= dt;
      if (p.moodTimer <= 0) p.mood = 'calm';
    }

    // Player poison status tick
    if (p.poisonTimer > 0) {
      p.poisonTimer -= dt;
      p.poisonTick -= dt;
      if (p.poisonTick <= 0 && p.hp > 1) {
        p.poisonTick = 2.6;
        this.damagePlayer(1, 'PSN!');
        if (this.mode !== 'PLAYING') return;
      }
    }

    // Standing on an armed floor spike trap hurts periodically!
    if (p.invulnTimer <= 0 && this.spikesRaised(p.gx, p.gy)) {
      this.damagePlayer(1, 'SPIKE!');
      p.invulnTimer = 0.95;
      if (this.mode !== 'PLAYING') return;
    }

    // Subtle ambient lightning flicker on Storm Spire!
    if (this.floor.biome === 'storm' && Math.random() < dt * 0.22) {
      this.lightningFlash = Math.max(this.lightningFlash, 0.14);
    }

    let bossActive = false;
    for (const e of this.floor.enemies) {
      if (e.state === 'dead') continue;
      if (e.strikeTime) e.strikeTime = Math.max(0, e.strikeTime - dt);
      if (e.investigating) {
        e.investigating = Math.max(0, e.investigating - dt);
        if (!e.investigating) e.lastSeen = undefined;
      }
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);

      // Smooth enemy interpolation even while stunned/frozen/winding up
      e.x += (e.gx + 0.5 - e.x) * Math.min(1, dt * 8);
      e.y += (e.gy + 0.5 - e.y) * Math.min(1, dt * 8);

      // Enemy burn status damage over time!
      if ((e.burnTimer ?? 0) > 0) {
        e.burnTimer = (e.burnTimer ?? 0) - dt;
        e.burnTick = (e.burnTick ?? 0.9) - dt;
        if (e.burnTick <= 0) {
          e.burnTick = 0.95;
          this.damageEnemy(e, 3, false, true);
          if (this.mode !== 'PLAYING') return;
          if (e.hp <= 0) continue;
        }
      }
      if ((e.shockTimer ?? 0) > 0) {
        e.shockTimer = Math.max(0, (e.shockTimer ?? 0) - dt);
      }

      const distGrid = Math.abs(e.gx - p.gx) + Math.abs(e.gy - p.gy);
      const euclid = Math.hypot(e.x - p.x, e.y - p.y);
      if (e.isBoss && euclid < 7) bossActive = true;

      if (e.state === 'stagger' || e.state === 'frozen') {
        e.timer -= dt;
        if (e.timer <= 0) {
          e.parried = false;
          e.state = 'idle';
          e.telegraphKind = undefined;
          e.actionCooldown = Math.max(0.18, e.speed - (e.isBoss ? 0.6 : 1));
        }
        continue;
      }

      if (e.state === 'windup') {
        e.timer -= dt;
        if (e.timer <= 0) {
          e.strikeTime = 0.24;
          const tKind = e.telegraphKind;
          const [aimX, aimY] = e.aim ?? [p.gx, p.gy];
          e.aim = undefined;
          // Resolve the announced action, even if the player moved. A parry
          // can replace idle with stagger (or death) inside damagePlayer.
          e.state = 'idle';
          e.resolute = false;
          e.actionCooldown = e.speed;
          e.telegraphKind = undefined;
          if (tKind === 'toll') {
            audio.sfxBell();
            this.makeNoise(9, e.gx, e.gy);
            this.addFloat('TOLL!', SCREEN_W / 2, 44, 3);
          } else if (tKind === 'nova' && e.isBoss) {
            // Radial 8-orb boss nova!
            for (let k = 0; k < 8; k++) {
              const ang = (k / 8) * Math.PI * 2;
              this.projectiles.push({
                id: this.nextProjId++,
                x: e.x,
                y: e.y,
                vx: Math.cos(ang) * 3.0,
                vy: Math.sin(ang) * 3.0,
                fromPlayer: false,
                dmg: e.atk,
                life: 2.4,
                kind: e.kind === 'sentinel' ? 'frost' : 'orb',
              });
            }
            audio.sfxSpellThunder();
            this.shake(2.6, 0.22);
          } else if (tKind === 'charge') {
            const dx = Math.sign(aimX - e.gx);
            const dy = Math.sign(aimY - e.gy);
            // A charge ends at the first obstruction, even on a miss.
            for (let step = 0; step < 4 && Math.abs(dx) + Math.abs(dy) === 1; step++) {
              const x = e.gx + dx,
                y = e.gy + dy;
              if (x === p.gx && y === p.gy) {
                this.damagePlayer(e.atk, 'RUSH!', e);
                if (this.mode !== 'PLAYING') return;
                break;
              }
              if (isTileBlockingMove(this.floor, x, y) || this.findEnemyAt(x, y) || this.hasSolidPropAt(x, y))
                break;
              e.gx = x;
              e.gy = y;
              if (x === aimX && y === aimY) break;
            }
          } else if (tKind === 'volley') {
            if (this.hasLineOfSight(e.x, e.y, aimX + 0.5, aimY + 0.5)) {
              const baseAng = Math.atan2(aimY + 0.5 - e.y, aimX + 0.5 - e.x);
              const shots =
                (e.kind === 'archon' || e.kind === 'automaton') && e.phase === 2
                  ? [-0.28, 0, 0.28]
                  : e.kind === 'cultist' ||
                      e.kind === 'automaton' ||
                      (e.kind === 'king' && e.phase === 2) ||
                      e.kind === 'archon'
                    ? // Keep a center shot. A wide symmetric pair misses
                      // stationary targets at three tiles and beyond.
                      [0, (e.pattern ?? 0) % 2 ? 0.26 : -0.26]
                    : [0];
              for (const off of shots) {
                const ang = baseAng + off;
                const spd = e.kind === 'wraith' || e.kind === 'sentinel' ? 3.5 : e.kind === 'archon' ? 3.8 : 3.1;
                this.projectiles.push({
                  id: this.nextProjId++,
                  x: e.x,
                  y: e.y,
                  vx: Math.cos(ang) * spd,
                  vy: Math.sin(ang) * spd,
                  fromPlayer: false,
                  dmg: e.atk,
                  life: 2.6,
                  kind: e.kind === 'sentinel' ? 'frost' : 'orb',
                });
              }
              audio.sfxFireball();
            }
          } else if (distGrid <= 1) {
            const slamDmg = tKind === 'slam' ? e.atk + 1 : e.atk;
            this.damagePlayer(slamDmg, tKind === 'slam' ? `SLAM -${slamDmg}` : `-${slamDmg}`, e);
            if (this.mode !== 'PLAYING') return;
          }
        }
        continue;
      }

      e.actionCooldown -= dt * Math.max(0.7, p.floorCurseSpeed);
      if (e.actionCooldown > 0) continue;
      const inSightRange = euclid <= (e.isBoss ? 7 : 5.8);
      if (!inSightRange && !e.investigating) continue;
      const visible = inSightRange && this.hasLineOfSight(e.gx + 0.5, e.gy + 0.5, p.gx + 0.5, p.gy + 0.5);
      const cue = planEnemy(
        e,
        p,
        visible,
        (x, y) =>
          (x !== p.gx || y !== p.gy) &&
          !isTileBlockingMove(this.floor, x, y) &&
          !this.findEnemyAt(x, y) &&
          !this.hasSolidPropAt(x, y),
      );
      if (cue === 'attack') audio.sfxTelegraph();
      if (cue === 'stalk') audio.sfxStalk();
    }

    const liveBoss = this.floor.enemies.find((e) => e.isBoss && e.state !== 'dead');
    audio.setMusicMood(
      this.floor.level,
      bossActive || (Boolean(liveBoss) && (this.floor.level === 5 || this.floor.level === 10)),
      this.floor.biome,
      liveBoss?.phase ?? 1,
    );

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      if (pr.life <= 0 || isTileBlockingMove(this.floor, Math.floor(pr.x), Math.floor(pr.y))) {
        this.projectiles.splice(i, 1);
        continue;
      }
      if (pr.fromPlayer) {
        const urn = this.floor.props.find(
          (u) => u.kind === 'urn' && Math.hypot(u.x - pr.x, u.y - pr.y) < 0.5
        );
        if (urn) {
          const ui = this.floor.props.indexOf(urn);
          if (ui >= 0) this.floor.props.splice(ui, 1);
          audio.sfxUrn();
          this.makeNoise(7, urn.gx, urn.gy);
          this.advanceQuest('smash_urns', 1);
          this.addScore(40);
          this.player.gold += 14;
          if (this.player.gold >= 200) this.unlockAchievement('rich_raider');
          this.addFloat('+14G', SCREEN_W / 2, 46, 3);
          this.spawnParticles(SCREEN_W / 2, 52, 10, 2);
          this.projectiles.splice(i, 1);
          continue;
        }
        const hit = this.floor.enemies.find((e) => e.state !== 'dead' && Math.hypot(e.x - pr.x, e.y - pr.y) < 0.55);
        if (hit) {
          if (pr.kind === 'fire' && hit.state === 'frozen') {
            this.triggerElementalCombo(hit, 'steam');
          } else if (pr.kind === 'fire' && (hit.shockTimer ?? 0) > 0) {
            this.triggerElementalCombo(hit, 'overload');
          } else {
            if (pr.kind === 'fire') {
              hit.burnTimer = 3.2;
              hit.burnTick = 0.9;
            }
            this.damageEnemy(hit, pr.dmg, true);
          }
          this.projectiles.splice(i, 1);
          if (this.mode !== 'PLAYING') return;
        }
      } else if (Math.hypot(p.x - pr.x, p.y - pr.y) < 0.45) {
        this.damagePlayer(pr.dmg, 'ZAP!', undefined, pr);
        this.projectiles.splice(i, 1);
        if (this.mode !== 'PLAYING') return;
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 120 * dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.y += ft.vy * dt;
      ft.vy *= 0.94;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }

    this.hudThrottle -= dt;
    if (this.hudThrottle <= 0) {
      this.hudThrottle = 0.2;
      this.emitHud();
    }
  }

  private emitHud(): void {
    this.onHudChange?.({
      mode: this.mode,
      floor: this.floor.level,
      floorName: this.floor.name,
      biome: this.floor.biome,
      seed: this.floor.seed,
      isEndless: this.mode === 'CLASS_SELECT' ? this.selectEndless : this.floor.isEndless,
      heroClass: this.mode === 'CLASS_SELECT' ? this.classCursor : this.player.heroClass,
      difficulty:
        this.mode === 'PLAYING' ||
        this.mode === 'PAUSED' ||
        this.mode === 'PACK' ||
        this.mode === 'MAP' ||
        this.mode === 'CHOICE' ||
        this.mode === 'SHOP' ||
        this.mode === 'ENCOUNTER'
          ? this.player.difficulty
          : this.selectDifficulty,
      mutator:
        this.mode === 'PLAYING' ||
        this.mode === 'PAUSED' ||
        this.mode === 'PACK' ||
        this.mode === 'MAP' ||
        this.mode === 'CHOICE' ||
        this.mode === 'SHOP' ||
        this.mode === 'ENCOUNTER'
          ? this.player.mutator
          : this.selectMutator,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      mp: Math.floor(this.player.mp),
      maxMp: this.player.maxMp,
      spell: this.player.spell,
      spellsUnlocked: [...this.player.spellsUnlocked],
      spellCooldown: Math.max(this.player.spellCooldown, this.player.attackTimer, this.player.exhausted),
      mpReserve: Math.ceil(this.player.mpReserve),
      curseKillsLeft: this.player.curseKillsLeft,
      passiveRelics: [...this.player.passiveRelics],
      poisoned: this.player.poisonTimer > 0,
      gold: this.player.gold,
      score: this.player.score,
      keys: this.player.keys,
      potions: this.player.potions,
      quick: this.player.pack.quick.map(id=>describe(id)[0]+' '+countItem(this.player.pack,id)),
      weapon: this.player.weapon,
      offhand: this.player.offhand,
      armor: this.player.armor,
      atk: power(this.player),
      def: this.getArmorDef(),
      critChance: Math.min(COMBAT.critCap, this.player.critChance),
      kills: this.player.kills,
      parries: this.player.parries,
      secrets: this.player.secrets,
      combosHit: this.player.combosHit,
      elapsedSec: this.elapsedSec,
      bestScore: this.save.bestScore,
      bestFloor: this.save.bestFloor,
      wins: this.save.wins,
      unlockedEndless: this.save.unlockedEndless,
      achievements: [...this.save.achievements],
      bestiary: { ...this.save.bestiary },
      loreFound: [...this.save.loreFound],
      totalCombos: this.save.totalCombos,
      campShards: this.save.campShards,
      campUpgrades: { ...this.save.campUpgrades },
      quests: this.save.quests.map((q) => ({ ...q })),
      saveSlots: this.runSlots.map((s) => ({ ...s.meta })),
    });
  }

  private render(): void {
    const shakeX = this.shakeTimer > 0 ? (Math.random() * 2 - 1) * this.shakeMag : 0;
    const shakeY = this.shakeTimer > 0 ? (Math.random() * 2 - 1) * this.shakeMag : 0;
    const bossActive =
      this.floor.enemies.find(
        (e) => e.isBoss && e.state !== 'dead' && Math.hypot(e.x - this.player.x, e.y - this.player.y) < 6.5,
      ) ?? null;

    this.renderer.render(this.ctx, {
      mode: this.mode,
      menu: this.menu,
      floor: this.floor,
      player: this.player,
      projectiles: this.projectiles,
      particles: this.particles,
      floatingTexts: this.floatingTexts,
      time: this.time,
      shakeX,
      shakeY,
      paletteId: this.paletteId,
      prompt: this.mode === 'PLAYING' ? this.getContextPrompt() : null,
      bossActive,
      choices: this.choices,
      choiceIndex: this.choiceIndex,
      shopItems: this.shopItems,
      shopIndex: this.shopIndex,
      encounter: this.encounter,
      encounterIndex: this.encounterIndex,
      victoryChoice: this.victoryChoice,
      lootPreview: this.lootPreview,
      toastText: this.toastText,
      toastTimer: this.toastTimer,
      lightningFlash: this.lightningFlash,
      transitionAlpha: this.transitionAlpha,
      transitionLabel: this.transitionLabel,
      save: this.save,
      elapsedSec: this.elapsedSec,
      screenFlash: this.screenFlash,
      screenFlashShade: this.screenFlashShade,
      ghosting: this.ghosting,
      showMinimap: this.showMinimap,
    });
  }
}
