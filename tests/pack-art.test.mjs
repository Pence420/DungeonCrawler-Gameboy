import test from 'node:test';
import assert from 'node:assert/strict';
import { arena, tap, tick } from './arena.mjs';
import { itemArt } from '../src/game/itemArt.ts';
import { weapons, supplies, packLayout, countItem } from '../src/game/inventory.ts';
import { ARMOR_META, OFFHAND_META, RELICS, TileType as T } from '../src/game/types.ts';
import { makeEnemy } from '../src/game/dungeon.ts';

test('every item has distinct, bounded art in both sizes and palette modes', () => {
  const ids = [
    ...Object.keys(weapons),
    ...Object.keys(ARMOR_META),
    ...Object.keys(OFFHAND_META),
    ...Object.keys(RELICS),
    ...supplies,
    'reed',
    'thorn',
    'rivet',
    'spur',
    'opal',
    'wisp',
    'bell',
    'chalice',
  ];
  for (const small of [false, true])
    for (const color of [true, false]) {
      const seen = new Set();
      for (const id of ids) {
        const art = itemArt(id, small, color);
        assert.equal(art.w, small ? 16 : 32);
        assert.equal(art.h, art.w);
        assert.ok(
          art.data.every((c) => c >= -1 && c < (color ? 32 : 4)),
          id,
        );
        assert.ok(
          art.data.some((c) => c >= 2),
          id,
        );
        assert.ok(!seen.has(art.data.join()), id);
        seen.add(art.data.join());
      }
    }
});

test('pack pointer selection never equips, drops or consumes before confirmation', () => {
  for (const width of [160, 194, 256, 432]) {
    const { g, p } = arena();
    g.canvas.width = width;
    g.receive('axe');
    g.togglePack();
    const { slot, panel, right } = packLayout(width);
    for (let i = 0; i < 20; i++) {
      const { x, y } = slot(i);
      g.clickPack(x + 5, y + 5);
      assert.equal(g.menu.cursor, i);
    }
    const axe = slot(1);
    g.clickPack(axe.x, axe.y);
    g.clickPack(right - 10, 106);
    assert.equal(g.menu.action, 1);
    g.clickPack(panel + 10, 106);
    assert.equal(p.weapon, 'shortsword');
    g.clickPack((panel + right) / 2, 106);
    assert.equal(p.weapon, 'axe');
    assert.equal(countItem(p.pack, 'shortsword'), 1);
    assert.equal(countItem(p.pack, 'potion'), 2);
    g.clickPack(4, 134);
    assert.equal(g.mode, 'PLAYING');
    assert.equal(g.clickPack(0, 0), false);
  }
});

function counter(tile = T.Empty, timer = 0) {
  const { g, p, e } = arena('knight', 'skeleton', 3);
  g.floor.tiles[4][6] = tile;
  g.floor.trapTimers['6,4'] = timer;
  Object.assign(e, { state: 'windup', timer: 0.08, hp: 100, maxHp: 100 });
  g.handleButtonDown('b');
  tick(g, 6);
  g.handleButtonUp('b');
  tick(g, 6);
  assert.equal(e.state, 'stagger');
  return { g, p, e };
}

test('only the first light riposte pushes, with wall and active spike bonuses', () => {
  for (const [tile, timer, label, damage, y] of [
    [T.Empty, 0, 'SHOVE', 10, 4],
    [T.Brick, 0, 'SLAM', 13, 5],
    [T.Door, 0, 'SLAM', 13, 5],
    [T.Trap, 0, 'SHOVE', 10, 4],
    [T.Trap, 1.6, 'SPIKE', 16, 4],
  ]) {
    const { g, e } = counter(tile, timer);
    assert.equal(g.getContextPrompt(), 'TAP Z: ' + label);
    tap(g);
    assert.equal(e.hp, 100 - damage);
    assert.equal(e.gy, y);
    assert.equal(g.floor.tiles[4][6], tile);
    assert.equal(e.parried, false);
    if (y === 5) {
      tick(g, 22);
      tap(g);
      assert.equal(e.hp, 100 - damage - 10);
    }
  }
});

test('ripostes respect occupancy and expire without extending a stun', () => {
  const { g, e } = counter();
  g.floor.enemies.push(makeEnemy('slime', 6, 4, 3));
  tap(g);
  assert.equal(e.gy, 5);
  assert.equal(e.hp, 90);
  const delayed = counter();
  tick(delayed.g, 66);
  assert.equal(delayed.e.parried, false);
  tap(delayed.g);
  assert.equal(delayed.e.gy, 5);
  const charged = counter();
  charged.g.performPrimaryAction(2);
  assert.equal(charged.e.gy, 5);
  assert.equal(charged.e.parried, false);
});

test('elite pickup focuses its own slot only while the notice is visible and never auto-equips', () => {
  for (const wait of [15, 210]) {
    const { g, p, e } = arena('knight', 'skeleton', 2);
    e.eliteLoot = ['greatsword', 'axe'];
    g.receive('salt');
    g.damageEnemy(e, e.hp, false);
    tick(g, wait);
    g.togglePack();
    assert.equal(g.menu.cursor, wait === 15 ? 2 : 0);
    assert.equal(g.menu.action, -1);
    assert.equal(p.weapon, 'shortsword');
    g.togglePack();
    g.togglePack();
    assert.equal(g.menu.cursor, 0);
  }
});

test('elite overflow points to the floor without selecting unrelated gear', () => {
  const { g, p, e } = arena('knight', 'skeleton', 2);
  e.eliteLoot = ['axe'];
  for(let i = 0; i < 11; i++) g.receive('mace');
  g.damageEnemy(e, e.hp, false);
  assert.equal(g.lootPreview.stored, false);
  g.togglePack();
  assert.match(g.menu.message, /GROUND/);
  assert.equal(countItem(p.pack,'axe'), 0);
  assert.equal(g.floor.props.filter(pr => pr.item === 'axe').length, 1);
});
