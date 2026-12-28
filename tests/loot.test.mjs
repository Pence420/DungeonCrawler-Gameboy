import test from 'node:test';
import assert from 'node:assert/strict';
import { arena, tap } from './arena.mjs';
import { generateFloor } from '../src/game/dungeon.ts';
import { ARMOR_META, OFFHAND_META } from '../src/game/types.ts';
import { countItem, idGrade, owns, supplies, weapons, bossRewards, eliteRewards, describe, power, staminaCost } from '../src/game/inventory.ts';

test('no unearned elite or boss loot on regular or Endless floors', () => {
  const restricted = new Set([...Object.values(bossRewards).flat(), ...eliteRewards.flat()]);
  const seen = new Set();
  for (let n = 0; n < 12; n++) {
    for (let level = 1; level <= 20; level++) {
      const f = generateFloor(level, 'LOOT' + n, level > 10);
      const guards = f.enemies.filter(e => e.eliteLoot);
      assert.equal(guards.length, Number(level > 10 ? level % 3 !== 0 : [2, 4, 7, 9].includes(level)));
      for (const e of guards) {
        assert.ok(!e.isBoss);
        seen.add(e.eliteLoot[0]);
        for (const item of e.eliteLoot) assert.equal(idGrade(item), 'ELITE');
      }
      for (const prop of f.props) {
        if (prop.item) assert.ok(!restricted.has(prop.item), prop.item);
      }
    }
  }
  for (const id of eliteRewards.flat()) assert.ok(seen.has(id), id);
});

test('ordinary chest, relic pickup and merchant cannot grant restricted gear', () => {
  const { g, p } = arena();
  const restricted = new Set([...Object.values(bossRewards).flat(), ...eliteRewards.flat()]);
  for (let i = 0; i < 40; i++) {
    g.presentUpgradeChoice(undefined, i, 2);
    for (const option of g.choices) {
      assert.ok(!restricted.has(option.id.split(':').at(-1)));
      assert.ok(!['heart', 'sharpen', 'mana'].includes(option.id));
    }
  }
  for (let i = 0; i < 4; i++) g.grantPassiveRelic();
  for (let i = 0; i < 5; i++) {
    g.shopItems = [];
    g.openShop();
    p.gold = 500;
    for (const it of g.shopItems) g.buyShopItem(it);
  }
  for (const item of restricted) assert.ok(!owns(p, item), item);
});

test('elite loot persists through a save, skips owned items, and drops exactly once even on burn', () => {
  const { g } = arena();
  g.floor = generateFloor(4, 'BURN');
  const find = () => g.floor.enemies.find(e => e.eliteLoot);
  const pool = find().eliteLoot;
  g.receive(pool[0]);
  g.saveRunToSlot(0, 'Guard');
  g.loadRunFromSlot('slot_0');
  const e = find();
  assert.deepEqual(e.eliteLoot, pool);
  g.damageEnemy(e, e.hp, false, true);
  g.damageEnemy(e, 20, false);
  assert.equal(countItem(g.player.pack, pool[1]), 1);
  assert.equal(countItem(g.player.pack, pool[2]), 0);
  assert.equal(g.player.keys, 0);
  assert.equal(g.mode, 'PLAYING');
});

test('a full pack leaves the earned elite drop at the player, recoverable after saving', () => {
  const { g, p, e } = arena('knight', 'skeleton', 2);
  e.eliteLoot = ['greatsword', 'axe'];
  for (let i = 0; i < 11; i++) g.receive('knife');
  g.damageEnemy(e, e.hp, false);
  g.saveRunToSlot(0, 'Full');
  g.loadRunFromSlot('slot_0');
  assert.equal(g.floor.props.filter(pr => pr.item === 'greatsword').length, 1);
  g.player.pack.slots.pop();
  g.collectPickupAt(p.gx, p.gy);
  assert.equal(countItem(g.player.pack, 'greatsword'), 1);
});

test('boss signature rewards work for both choices, also for specialist weapons and Endless', () => {
  for (const [kind, pair] of Object.entries(bossRewards)) {
    for (const index of [0, 1]) {
      const { g, p, e } = arena('pyro', kind, kind === 'archon' ? 15 : 6);
      g.runEndless = kind === 'archon';
      g.wear('staff');
      g.damageEnemy(e, e.hp, true);
      assert.equal(g.mode, 'CHOICE');
      assert.deepEqual(g.choices.map(c => c.id.split(':').at(-1)), pair);
      g.applyChoice(g.choices[index]);
      assert.ok(owns(p, pair[index]));
      assert.ok(!owns(p, pair[1 - index]));
      assert.equal(g.mode, 'PLAYING');
    }
  }
});

test('broth and bile respect HP thresholds, shared recovery, caps and quick-slot counts', () => {
  const { g, p } = arena();
  g.receive('broth');
  g.receive('bile');
  p.pack.quick = ['broth', 'bile'];
  g.useQuick(0);
  assert.equal(countItem(p.pack, 'broth'), 1);
  p.hp = 5;
  p.poisonTimer = 3;
  p.stamina = 85;
  p.mp = 0;
  g.useQuick(0);
  g.useQuick(1);
  assert.deepEqual([p.hp, p.stamina, p.mp, p.poisonTimer], [7, 100, 0, 3]);
  assert.equal(countItem(p.pack, 'broth'), 0);
  p.attackTimer = p.potionCooldown = 0;
  g.useQuick(1);
  assert.deepEqual([p.mp, p.poisonTimer], [15, 0]);
  assert.equal(countItem(p.pack, 'bile'), 0);
  for (const id of supplies) assert.ok(describe(id)[1]);
});

test('rivet saves block stamina, bell rewards stagger, spur and chalice pay once per kill', () => {
  const { g, p, e } = arena();
  g.wear('rivet');
  p.blockActive = true;
  g.damagePlayer(2, 'HIT', e);
  assert.equal(p.stamina, 80);
  p.blockActive = false;
  g.wear('bell');
  e.state = 'stagger';
  tap(g);
  assert.equal(e.maxHp - e.hp, Math.round(p.atk * 1.55) + 2);
  g.wear('spur');
  g.wear('chalice');
  p.stamina = p.mp = 0;
  g.damageEnemy(e, e.hp, true);
  g.damageEnemy(e, 1, false);
  assert.deepEqual([p.stamina, p.mp], [12, 16]);
});

test('legacy equipped Bloodfang retains forge upgrades and loses its old bonuses exactly once', () => {
  const { g } = arena();
  g.saveRunToSlot(0, 'Legacy');
  const old = g.runSlots[0].player;
  delete old.gearVersion;
  Object.assign(old, { weapon: 'bloodfang', atk: 7 + 2 + 9, critChance: 0.30 });
  for (let pass = 0; pass < 2; pass++) {
    g.loadRunFromSlot('slot_0');
    assert.equal(g.player.atk, 9 + weapons.bloodfang.atk);
    assert.ok(Math.abs(g.player.critChance - 0.22) < 1e-6);
    g.saveRunToSlot(0, 'Converted');
  }
  g.wear('shortsword');
  assert.equal(g.player.atk, 9);
});

test('staff is a better casting weapon than a late melee sword, heavy armour slows recovery', () => {
  const fire = weapon => {
    const { g } = arena('pyro');
    g.wear(weapon);
    g.castSpell();
    return g.projectiles[0].dmg;
  };
  assert.ok(fire('staff') > fire('voidblade'));
  const { g, p } = arena();
  const initial = p.staminaRegen;
  g.wear('dragonscale');
  assert.ok(p.staminaRegen < initial);
  g.wear('leather');
  assert.equal(p.staminaRegen, initial);
});

test('weapon, armour, offhand and jewellery swaps preserve stats across all three classes', () => {
  for (const hero of ['knight', 'pyro', 'rogue']) {
    const { g, p } = arena(hero);
    const start = { ...p };
    p.hp = 1;
    for (const blade of Object.keys(weapons))
      for (const armor of Object.keys(ARMOR_META))
        for (const off of Object.keys(OFFHAND_META))
          for (const ring of [undefined, 'rivet', 'reed', 'thorn', 'spur'])
            for (const charm of [undefined, 'bell', 'opal', 'wisp', 'chalice']) {
              const preview = power(p, blade);
              g.wear(blade);
              g.wear(armor);
              g.wear(off);
              assert.equal(power(p), preview);
              if (ring) g.wear(ring);
              else delete p.pack.ring;
              if (charm) g.wear(charm);
              else delete p.pack.amulet;
              assert.equal(p.pack.ring, ring);
              assert.equal(p.pack.amulet, charm);
              const light = staminaCost(p, blade, 15);
              const heavy = staminaCost(p, blade, 35);
              assert.ok(light >= 12 && light < heavy && heavy <= p.maxStamina / 2);
              assert.ok(power(p) > 0 && power(p) <= 16);
              assert.equal(p.hp, 1);
            }
    for (const item of [start.weapon, start.armor, start.offhand]) g.wear(item);
    assert.equal(p.atk, start.atk);
    assert.equal(p.maxHp, start.maxHp);
    assert.equal(p.staminaRegen, start.staminaRegen);
    assert.ok(Math.abs(p.critChance - start.critChance) < 1e-6);
  }
});
