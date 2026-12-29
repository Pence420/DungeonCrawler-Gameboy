import { ARMOR_META, OFFHAND_META, RELICS, WEAPON_META } from './types';
import type { ArmorKind, OffhandKind, PlayerState, RelicId, WeaponKind } from './types';

export const supplies = ['potion', 'tonic', 'salt', 'mystery', 'broth', 'bile'] as const;
export type Supply = typeof supplies[number];
type Ring = 'reed' | 'thorn' | 'rivet' | 'spur';
type Amulet = 'opal' | 'wisp' | 'bell' | 'chalice';
export type Trinket = Ring | Amulet;
export type Item = WeaponKind | OffhandKind | ArmorKind | RelicId | Supply | Trinket;
export type Stack = { id: Item; count: number };
export type Pack = {
  slots: Stack[];
  ring?: Ring;
  amulet?: Amulet;
  quick: [Supply, Supply];
};
export const CAPACITY = 12;
export const isRing = (id: Item): id is Ring => ['reed', 'thorn', 'rivet', 'spur'].includes(id);
export const isAmulet = (id: Item): id is Amulet => ['opal', 'wisp', 'bell', 'chalice'].includes(id);
export const isSupply = (id: Item): id is Supply => supplies.includes(id as Supply);
export const isWeapon = (id: string): id is WeaponKind => Object.hasOwn(WEAPON_META, id);
export const isRelic = (id: Item): id is RelicId => Object.hasOwn(RELICS, id);
export const baseItems: Item[] = ['shortsword', 'buckler', 'tunic'];
export const weapons: Record<
  WeaponKind,
  { atk: number; crit?: number; cost?: number; speed?: number; reach?: boolean; note: string }
> = {
  shortsword: { atk: 0, note: 'Faster recovery on riposte' },
  cleaver: { atk: 2, cost: 3, speed: 1.12, note: 'Heavy vs wounded' },
  sunblade: { atk: 3, cost: 5, speed: 1.12, reach: true, note: 'Heavy burns / reach 2' },
  voidblade: { atk: 5, crit: 0.06, cost: 8, speed: 1.23, reach: true, note: 'Heavy vs windup / reach 2' },
  frostaxe: { atk: 5, cost: 9, speed: 1.38, note: 'Heavy freezes / tap 18%' },
  bloodfang: { atk: 3, crit: 0.1, cost: 5, note: 'Crit kill heals 1' },
  knife: { atk: -1, crit: 0.14, cost: -2, speed: 0.82, note: 'Tap after strafe for crit' },
  greatsword: { atk: 3, cost: 6, speed: 1.35, note: 'Cleave / stagger' },
  spear: { atk: 1, cost: 2, reach: true, note: 'Reach 2 / heavy thrust 3' },
  mace: { atk: 1, cost: 3, speed: 1.18, note: 'Heavy breaks armor' },
  axe: { atk: 4, cost: 6, speed: 1.24, note: 'Heavy sweeps both sides' },
  staff: { atk: -2, cost: -2, note: 'Spells +35% / heavy draws 8 MP' },
};
const extras = {
  broth: ['Bone broth', 'Half HP or less: +2 HP / +20 STA'],
  bile: ['White bile', 'Cure poison / +15 MP'],
  rivet: ['Rivet band', 'Block costs 5 less STA'],
  spur: ['Wolf spur', 'Kills restore 12 stamina'],
  bell: ['Grave bell', '+2 vs staggered foes'],
  chalice: ['Ash chalice', 'Kills restore 6 extra MP'],
  potion: ['Red flask', 'Heal 3 / cure poison'],
  tonic: ['Star tonic', 'Restore 30 MP'],
  salt: ['Iron salts', 'Restore 45 stamina'],
  mystery: ['Sealed vial', 'Unknown / inspect first'],
  reed: ['Reed band', 'Stamina regen +20%'],
  thorn: ['Thorn pact', 'Cursed: +2 ATK / +5 cost'],
  opal: ['Moon opal', 'Spell power +15%'],
  wisp: ['Wisp charm', 'Sight +1 / poison ward'],
} as const;

// The same tables drive item labels and actual reward selection.
export const bossRewards = {
  warden: ['sunblade', 'tower'],
  king: ['bloodfang', 'wisp'],
  sentinel: ['frostaxe', 'fang'],
  automaton: ['voidblade', 'dragonscale'],
  archon: ['voidblade', 'wisp'], // Endless only
} as const satisfies Record<string, readonly [WeaponKind, Item]>;
export const eliteRewards = [
  ['axe', 'greatsword'],
  ['bell', 'spur', 'opal'],
  ['shadowcloak', 'torchblade', 'ember_ring'],
  ['aegis_rune', 'torchblade', 'shadowcloak', 'ember_ring'],
] as const satisfies readonly (readonly Item[])[];
const bossGear: Item[] = Object.values(bossRewards).flat();
const eliteGear: Item[] = eliteRewards.flat();
export const utilityRelics: RelicId[] = ['lantern', 'compass'];
export const commonWeapons: WeaponKind[] = ['knife', 'mace', 'spear', 'staff', 'cleaver'];

export function idGrade(id: Item): string {
  if (id === 'thorn') return 'CURSED';
  if (bossGear.includes(id)) return 'BOSS';
  if (eliteGear.includes(id)) return 'ELITE';
  return '';
}

export function describe(id: Item): readonly [string, string] {
  if (isWeapon(id)) return [WEAPON_META[id].name, weapons[id].note];
  if (isRelic(id)) return [RELICS[id].name, RELICS[id].descEn];
  if (id in OFFHAND_META) {
    const gear = OFFHAND_META[id as OffhandKind];
    return [gear.name, gear.descEn];
  }
  if (id in ARMOR_META) {
    const gear = ARMOR_META[id as ArmorKind];
    return [gear.name, gear.descEn];
  }
  return extras[id as keyof typeof extras];
}

export function newPack(potions: number): Pack {
  const pack: Pack = { slots: [], quick: ['potion', 'tonic'] };
  for (let n = 0; n < potions && n < CAPACITY * 3; n++) storeItem(pack, 'potion');
  return pack;
}
export function storeItem(pack: Pack, id: Item): boolean {
  const stack = isSupply(id) && pack.slots.find((s) => s.id === id && s.count < 3);
  if (stack) stack.count++;
  else if (pack.slots.length < CAPACITY) pack.slots.push({ id, count: 1 });
  else return false;
  return true;
}
export function take(pack: Pack, index: number) {
  const stack = pack.slots[index];
  if (stack && --stack.count <= 0) pack.slots.splice(index, 1);
}
export function countItem(pack: Pack, id: Item): number {
  return pack.slots.reduce((n, s) => n + (s.id === id ? s.count : 0), 0);
}

export function worn(p: PlayerState): (Item | undefined)[] {
  return [p.weapon, p.offhand, p.armor, p.pack.ring, p.pack.amulet, ...p.passiveRelics];
}
export function slotFor(id: Item): number {
  if (isWeapon(id)) return 0;
  if (id in OFFHAND_META) return 1;
  if (id in ARMOR_META) return 2;
  if (isRing(id)) return 3;
  if (isAmulet(id)) return 4;
  return 5;
}
export function owns(p: PlayerState, id: Item) {
  return worn(p).includes(id) || countItem(p.pack, id) > 0;
}
// Apply diminishing returns after adding equipment. Never mutate the base
// value here, otherwise swapping a weapon could erase a permanent upgrade.
export function power(p: PlayerState, weapon: WeaponKind = p.weapon) {
  const raw = p.atk + weapons[weapon].atk - weapons[p.weapon].atk + (p.pack.ring === 'thorn' ? 2 : 0);
  return raw <= 16 ? raw : 16 + Math.floor(Math.sqrt(raw - 16));
}
export function staminaCost(p: PlayerState, weapon: WeaponKind, base: number) {
  return base + (weapons[weapon].cost ?? 0) + (p.pack.ring === 'thorn' ? 5 : 0);
}
export const LOOT_PREVIEW_SECONDS = 3;
export type LootPreview = { item: Item; remaining: number; stored: boolean };
export type PackMenu = { cursor: number; action: number; message: string };
export function selected(p: PlayerState, menu: PackMenu) {
  return menu.cursor < CAPACITY ? p.pack.slots[menu.cursor]?.id : worn(p)[menu.cursor - CAPACITY];
}
export function actions(p: PlayerState, menu: PackMenu) {
  const id = selected(p, menu);
  if (!id) return [];
  if (menu.cursor >= CAPACITY) return baseItems.includes(id) ? [] : ['REMOVE'];
  if (id === 'mystery') return ['IDENTIFY', 'DROP'];
  if (isSupply(id)) return ['USE', 'QUICK 1', 'QUICK 2', 'DROP'];
  return baseItems.includes(id) ? ['EQUIP'] : ['EQUIP', 'DROP'];
}

// Shared canvas coordinates keep pointer hit tests aligned with the pixel grid.
export function packLayout(width: number) {
  const w = Math.min(208, width);
  const ox = Math.floor((width - w) / 2);
  const pitch = Math.min(23, Math.floor((w - 88) / 4));
  const panel = ox + 7 + pitch * 4;
  const right = ox + w - 4;
  const slot = (i: number) => ({
    x: ox + 4 + (i % 4) * pitch,
    y: 16 + Math.floor(i / 4) * 18 + (i >= 12 ? 11 : 0),
  });
  return { w, ox, pitch, panel, right, slot };
}
