import test from 'node:test';
import assert from 'node:assert/strict';
import { arena, tick, tap } from './arena.mjs';
import { heldWeapon, candlelight } from '../src/game/candlelight.ts';
import { generateFloor } from '../src/game/dungeon.ts';
import { weapons, power, newPack } from '../src/game/inventory.ts';
import { nextStep } from '../src/game/pursuit.ts';
import { PALETTE_ORDER, TileType } from '../src/game/types.ts';

function ranged(kind) {
  const a = arena('knight', kind);
  Object.assign(a.e, { gy: 3, y: 3.5, actionCooldown: 0 });
  tick(a.g, 1);
  return a;
}
test('rush commits to a lane, respects pillars and can still be parried', () => {
  for (const action of ['strafe', 'pillar', 'parry', 'stand']) {
    const { g, p, e } = ranged('warden');
    assert.equal(e.telegraphKind, 'charge');
    if (action === 'strafe') tap(g, 'strafeLeft');
    if (action === 'pillar') g.floor.tiles[4][6] = TileType.Pillar;
    tick(g, 44);
    if (action === 'parry') g.handleButtonDown('b');
    tick(g, 10);
    assert.equal(p.hp, action === 'stand' ? p.maxHp - e.atk : p.maxHp);
    assert.equal(e.gy, action === 'strafe' ? 6 : action === 'pillar' ? 3 : 5);
    assert.equal(p.parries, Number(action === 'parry'));
  }
});
test('volley aims at the announced square through a save and a sidestep', () => {
  const { g, p, e } = ranged('bat');
  assert.equal(e.telegraphKind, 'volley');
  tap(g, 'strafeLeft');
  g.saveRunToSlot(0, 'duck');
  assert.ok(g.loadRunFromSlot('slot_0'));
  assert.deepEqual(g.floor.enemies[0].aim, [6, 6]);
  tick(g, 46);
  assert.ok(Math.abs(g.projectiles[0].vx) < 0.001);
  tick(g, 58);
  assert.equal(g.player.hp, p.maxHp);
});
test('wraith stalks out of sight, cultists retreat once before shooting', () => {
  const { g, e, p } = ranged('wraith');
  assert.equal(e.telegraphKind, 'volley');
  Object.assign(e, { state: 'idle', actionCooldown: 0, telegraphKind: undefined });
  p.dir = 2;
  tick(g, 1);
  assert.equal(e.gy, 4);
  assert.equal(e.state, 'idle');
  Object.assign(e, { kind: 'cultist', actionCooldown: 0 });
  tick(g, 1);
  assert.equal(e.gy, 3);
  tick(g, 65);
  assert.equal(e.telegraphKind, 'volley');
});
test('pursuit routes around blockers, ignores unseen players and stops at doors', () => {
  const { g, e } = arena();
  Object.assign(e, { gy: 3, y: 3.5, actionCooldown: 0 });
  g.floor.tiles[4][6] = TileType.Door;
  tick(g, 75);
  assert.equal(e.gy, 3);
  assert.equal(e.lastSeen, undefined);
  assert.deepEqual(
    nextStep(e, [6, 6], (x, y) => x >= 6 && !(x === 6 && y === 4)),
    [7, 3],
  );
  assert.equal(
    nextStep(e, [6, 6], () => false),
    undefined,
  );
});
test('phase II keeps committed attack intact and changes next ranged pattern', () => {
  for (const boss of ['archon', 'warden', 'king', 'sentinel', 'automaton']) {
    const { g, e } = ranged(boss);
    const attack = e.telegraphKind;
    g.damageEnemy(e, Math.ceil(e.maxHp / 2), false, true);
    assert.equal(e.phase, 2);
    assert.equal(e.telegraphKind, attack);
    Object.assign(e, { actionCooldown: 0, state: 'idle', pattern: 2 });
    tick(g, 1);
    const expected = { archon: 'nova', king: 'nova', warden: 'charge', sentinel: 'volley', automaton: 'volley' };
    assert.equal(e.telegraphKind, expected[boss]);
    if (boss === 'automaton') {
      tick(g, 50);
      assert.equal(g.projectiles.length, 3);
    }
  }
});
test('only five boss rewards per ten-floor descent', () => {
  const bosses = [];
  for (let level = 1; level <= 10; level++) {
    const f = generateFloor(level, 'MOSS');
    for (const e of f.enemies) if (e.isBoss) bosses.push([level, e.kind]);
  }
  assert.deepEqual(bosses, [
    [3, 'warden'],
    [5, 'king'],
    [6, 'sentinel'],
    [8, 'automaton'],
    [10, 'archon'],
  ]);
});
test('boss offers offense plus utility, never duplicate equipment', () => {
  const { g, p } = arena();
  p.weapon = 'staff';
  p.spellsUnlocked = ['mend', 'firebolt', 'frost', 'thunder'];
  g.receive('sunblade');
  g.presentUpgradeChoice(g.floor.enemies[0]);
  assert.equal(g.choices.length, 2);
  assert.equal(g.choices[0].id, 'sharpen');
  assert.notEqual(g.choices[1].id, 'sharpen');
  p.atk = 25;
  assert.equal(power(p), 19);
  assert.equal(power(p, 'shortsword'), 19);
  assert.equal(p.atk, 25);
});
test('empty normal-mode pack gets a flask after four dry kills', () => {
  const { g, p, e } = arena('knight', 'bat');
  p.potions = 0;
  p.pack = newPack(0);
  const rand = Math.random;
  try {
    Math.random = () => 0.99;
    for (let i = 0; i < 4; i++) {
      assert.equal(p.potions, 0);
      g.damageEnemy({ ...e }, 999, false, true);
    }
    assert.equal(p.potions, 1);
  } finally {
    Math.random = rand;
  }
});
test('suspending a charged attack cancels it without free damage or guard', () => {
  const { g, e, p } = arena();
  g.handleButtonDown('a');
  tick(g, 24);
  const elapsed = g.elapsedSec;
  g.setSuspended(true);
  tick(g, 150);
  assert.equal(g.elapsedSec, elapsed);
  g.handleButtonUp('a');
  assert.equal(e.hp, e.maxHp);
  assert.equal(p.blockActive, false);
  assert.equal(p.stamina, p.maxStamina);
  assert.equal(p.chargeRatio, 0);
});
test('every weapon has its own blade or head, and every palette renders after resizing', () => {
  assert.equal(candlelight.length, 256);
  const art = new Set();
  for (const name of Object.keys(weapons)) {
    const sprite = heldWeapon(name);
    assert.ok(sprite.data.every((n) => n >= -1 && n < 32));
    art.add(sprite.data.join());
  }
  assert.equal(art.size, Object.keys(weapons).length);
  const { g } = arena();
  g.ctx.createImageData = (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) });
  g.ctx.putImageData = (img) => assert.equal(img.width, g.canvas.width);
  g.player.hp = 1;
  for (const palette of PALETTE_ORDER) {
    g.setPalette(palette);
    g.setViewportWidth(432);
    g.setGhosting(true);
    g.setViewportWidth(160);
  }
});

test('a stationary player cannot idle between a pair of shots at maximum range', () => {
  for (const kind of ['cultist', 'automaton', 'archon']) {
    const { g, p, e } = ranged(kind);
    tick(g, 120);
    assert.ok(p.hp < p.maxHp, kind);
  }
});

test('sound travels around a corner, stops at closed doors and loses a quiet player', () => {
  const { g, e, p } = arena('knight', 'skeleton');
  for (const row of g.floor.tiles) row.fill(TileType.Brick);
  for (const [x, y] of [
    [6, 6],
    [6, 5],
    [6, 4],
    [7, 4],
    [8, 4],
    [9, 4],
  ])
    g.floor.tiles[y][x] = TileType.Empty;
  Object.assign(e, { gx: 9, gy: 4, x: 9.5, y: 4.5, actionCooldown: 0 });
  g.floor.tiles[4][7] = TileType.Door;
  g.makeNoise(7);
  assert.equal(e.lastSeen, undefined);
  g.floor.tiles[4][7] = TileType.Empty;
  g.makeNoise(4);
  assert.equal(e.lastSeen, undefined);
  g.makeNoise(7);
  assert.deepEqual(e.lastSeen, [6, 6]);
  tick(g, 1);
  assert.equal(e.gx, 8);
  g.floor.tiles[4][7] = TileType.Door;
  tick(g, 610);
  assert.equal(e.lastSeen, undefined);
  assert.equal(e.gx, 8);
  assert.equal(p.hp, p.maxHp);
});

test('axe sweep hits flanks once, spear thrust respects cover and mace shatters armor', () => {
  const { g, e, p } = arena('knight', 'golem');
  g.wear('axe');
  const side = { ...e, id: e.id + 1, gx: 7, gy: 6 };
  const rear = { ...e, id: e.id + 2, gy: 7 };
  g.floor.enemies.push(side, rear);
  g.performPrimaryAction(2);
  assert.ok(side.hp < side.maxHp && e.hp < e.maxHp);
  assert.equal(rear.hp, rear.maxHp);
  assert.equal(p.stamina, 59);
  const s = arena();
  s.g.wear('spear');
  s.e.gy = 3;
  s.g.floor.tiles[4][6] = TileType.Door;
  s.g.performPrimaryAction(2);
  assert.equal(s.e.hp, s.e.maxHp);
  s.g.floor.tiles[4][6] = TileType.Empty;
  s.p.attackTimer = 0;
  s.g.performPrimaryAction(2);
  assert.ok(s.e.hp < s.e.maxHp);
  const m = arena();
  m.g.wear('mace');
  m.g.performPrimaryAction(2);
  assert.equal(m.e.armorBroken, true);
});

test('knife step strike requires a successful sidestep and expires in simulation time', () => {
  for (const delay of [0, 22]) {
    const { g, p, e } = arena();
    g.wear('knife');
    p.critChance = 0;
    e.gx = 7;
    tap(g, 'strafeRight');
    tick(g, delay);
    tap(g);
    assert.equal(e.maxHp - e.hp, delay === 0 ? 9 : 6);
    assert.equal(p.stepStrike, 0);
  }
});
