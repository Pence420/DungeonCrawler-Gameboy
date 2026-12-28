import { ARMOR_META, OFFHAND_META, RELICS, WEAPON_META } from './types';
import type { ArmorKind, OffhandKind, PlayerState, RelicId, WeaponKind } from './types';

export type Supply = 'potion' | 'tonic' | 'salt' | 'mystery';
export type Trinket = 'reed' | 'thorn' | 'opal' | 'wisp';
export type Item = WeaponKind | OffhandKind | ArmorKind | RelicId | Supply | Trinket;
export type Stack = { id: Item; count: number };
export type Pack = {
  slots: Stack[];
  ring?: 'reed' | 'thorn';
  amulet?: 'opal' | 'wisp';
  quick: [Supply, Supply];
};
export const CAPACITY = 12;
export const supplies: Supply[] = ['potion', 'tonic', 'salt', 'mystery'];
export const isSupply = (id: Item): id is Supply => supplies.includes(id as Supply);
export const isWeapon = (id: string): id is WeaponKind => Object.hasOwn(WEAPON_META, id);
export const isRelic = (id: Item): id is RelicId => Object.hasOwn(RELICS, id);
export const baseItems: Item[] = ['shortsword', 'buckler', 'tunic'];
export const weapons: Record<
  WeaponKind,
  { atk: number; crit?: number; cost?: number; speed?: number; reach?: boolean; note: string }
> = {
  shortsword: { atk: 0, note: 'Balanced edge' },
  cleaver: { atk: 2, note: 'Heavy chop' },
  sunblade: { atk: 4, reach: true, note: 'Reach 2' },
  voidblade: { atk: 6, crit: 0.1, reach: true, note: 'Reach 2 / crit +10%' },
  frostaxe: { atk: 8, crit: 0.1, note: 'Chance to freeze' },
  bloodfang: { atk: 9, crit: 0.18, note: 'Crit kill heals 1' },
  knife: { atk: -1, crit: 0.14, cost: -3, speed: 0.76, note: 'Quick / crit +14%' },
  greatsword: { atk: 3, cost: 7, speed: 1.5, note: 'Cleave / stagger' },
  spear: { atk: 1, reach: true, note: 'Reach 2 / weak up close' },
  mace: { atk: 1, speed: 1.25, note: 'Break / pierce armor' },
  axe: { atk: 4, cost: 6, speed: 1.24, note: 'High power / high cost' },
  staff: { atk: -2, note: 'Spells +35%' },
};
const extras = {
  potion: ['Red flask', 'Heal 3 / cure poison'],
  tonic: ['Star tonic', 'Restore 30 MP'],
  salt: ['Iron salts', 'Restore 45 stamina'],
  mystery: ['Sealed vial', 'Unknown / inspect first'],
  reed: ['Reed band', 'Stamina regen +20%'],
  thorn: ['Thorn pact', 'Cursed: +2 ATK / +5 cost'],
  opal: ['Moon opal', 'Spell power +15%'],
  wisp: ['Wisp charm', 'Sight +1 / poison ward'],
} as const;

export function idGrade(id: Item): string {
  if (id === 'thorn') return 'CURSED';
  if (id === 'wisp') return 'UNIQUE';
  if (['opal', 'voidblade', 'bloodfang', 'frostaxe', 'sunblade'].includes(id)) return 'RARE';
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
  if (id === 'reed' || id === 'thorn') return 3;
  if (id === 'opal' || id === 'wisp') return 4;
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
  return ['EQUIP', 'DROP'];
}
