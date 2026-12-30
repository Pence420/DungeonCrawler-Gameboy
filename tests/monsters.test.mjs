import test from 'node:test';
import assert from 'node:assert/strict';
import { arena, tick } from './arena.mjs';
import { generateFloor, makeEnemy } from '../src/game/dungeon.ts';
import { interrupt } from '../src/game/combat.ts';
import { BESTIARY_LIST } from '../src/game/types.ts';
import { monsterSprite } from '../src/game/monsters.ts';
import { monsterInk } from '../src/game/monsterArt.ts';

test('all bestiary entries have distinct animated sprites and render in both palette modes', () => {
  const seen = new Set();
  for (const { kind } of BESTIARY_LIST) {
    const boss = makeEnemy(kind, 0, 0, 1).isBoss;
    for (const rage of boss ? [false, true] : [false]) {
      for (const pose of ['idle', 'breath', 'windup', 'strike']) {
        const frame = monsterSprite(kind, pose, rage);
        assert.equal(frame, monsterSprite(kind, pose, rage));
        assert.equal(frame.data.length, 64 * 64);
        assert.ok(frame.data.filter((v) => v >= 0).length > 350, kind);
        const key = Buffer.from(frame.data).toString('base64');
        assert.ok(!seen.has(key), kind + ' ' + pose);
        seen.add(key);
        for (const v of new Set(frame.data)) {
          if (v === -1) continue;
          assert.ok(v >= 0);
          for (const lit of [false, true]) {
            for (const light of [0.22, 1.1]) {
              const c = monsterInk(v, lit, light);
              assert.ok(Number.isInteger(c) && c >= 0 && c < (lit ? 256 : 4));
            }
          }
        }
      }
    }
  }
});

test('each new enemy has a guaranteed debut and can recur in Endless', () => {
  const unlocks = [
    ['hound', 2],
    ['widow', 4],
    ['leech', 6],
  ];
  const endless = new Set();
  for (let i = 0; i < 15; i++) {
    const seed = 'HUNT' + i;
    for (let level = 1; level <= 6; level++) {
      const foes = generateFloor(level, seed).enemies;
      for (const [kind, debut] of unlocks) {
        if (level <= debut) assert.equal(foes.filter((e) => e.kind === kind).length, Number(level === debut));
      }
    }
    for (const e of generateFloor(11, seed, true).enemies) endless.add(e.kind);
  }
  for (const [kind] of unlocks) assert.ok(endless.has(kind));
});

test('a hound rush commits to the lane and allows sidesteps or a timed guard', () => {
  for (const response of ['dodge', 'parry', 'none']) {
    const { g, e, p } = arena('knight', 'hound', 2);
    Object.assign(e, { gy: 3, y: 3.5, actionCooldown: 0 });
    tick(g, 1);
    assert.equal(e.telegraphKind, 'charge');
    assert.deepEqual(e.aim, [6, 6]);
    if (response === 'dodge') p.gx++;
    tick(g, 36);
    if (response === 'parry') g.handleButtonDown('b');
    tick(g, 8);
    assert.equal(p.hp, p.maxHp - (response === 'none' ? 1 : 0));
    assert.equal(p.parries, Number(response === 'parry'));
    assert.equal(e.gx, 6);
    assert.equal(e.gy, response === 'dodge' ? 6 : 5);
  }
});

test('the widow spends its only alarm on commitment and never damages with the bell', () => {
  for (const stopped of [true, false]) {
    const { g, p, e } = arena('knight', 'widow', 4);
    const listener = makeEnemy('slime', 9, 5, 4);
    listener.actionCooldown = 20;
    g.floor.enemies.push(listener);
    e.actionCooldown = 0;
    tick(g, 1);
    assert.equal(e.telegraphKind, 'toll');
    if (stopped) assert.ok(interrupt(e, 'stagger'));
    tick(g, 77);
    assert.equal(p.hp, p.maxHp);
    assert.deepEqual(listener.lastSeen, stopped ? undefined : [6, 5]);
    e.actionCooldown = 0;
    tick(g, 1);
    assert.equal(e.state, 'windup');
    assert.equal(e.telegraphKind, undefined);
  }
});

test('leech drains only on an unguarded bite, once, and cannot take stamina below zero', () => {
  for (const response of ['none', 'low', 'block', 'partial', 'parry', 'dodge']) {
    const { g, p, e } = arena('knight', 'leech', 6);
    e.actionCooldown = 0;
    tick(g, 1);
    assert.equal(e.telegraphKind, 'drain');
    if (response === 'partial') p.shieldTier = 1;
    const guarding = response === 'block' || response === 'partial';
    if (guarding) g.handleButtonDown('b');
    if (response === 'dodge') p.gy++;
    tick(g, 39);
    if (response === 'parry') g.handleButtonDown('b');
    if (response === 'low') {
      p.stamina = 8;
      p.regenDelay = 1;
    }
    tick(g, 6);
    const cost = guarding ? 25 : response === 'none' ? 18 : 0;
    assert.equal(p.stamina, response === 'low' ? 0 : p.maxStamina - cost, response);
    assert.equal(p.parries, Number(response === 'parry'));
    assert.equal(p.hp < p.maxHp, ['none', 'low', 'partial'].includes(response), response);
  }
});
