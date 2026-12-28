import test from 'node:test';
import assert from 'node:assert/strict';
import { arena, tap, tick } from './arena.mjs';
import { generateFloor, revealAround, isTileBlockingMove } from '../src/game/dungeon.ts';
import { countItem, newPack, storeItem, weapons, worn } from '../src/game/inventory.ts';
import { TileType as T, ARMOR_META, OFFHAND_META, RELICS } from '../src/game/types.ts';
import { icon, weaponArt } from '../src/game/gearArt.ts';
import { checkMaps } from './routes.mjs';

function open(g) {
  g.togglePack();
  assert.equal(g.mode, 'PACK');
}
function act(g, slot, action = 0) {
  g.menu.cursor = slot;
  tap(g);
  for (let n = 0; n < action; n++) tap(g, 'right');
  tap(g);
}
function play(level = 1) {
  const { g } = arena();
  g.activeSeed = 'RUN4';
  g.floor = generateFloor(level, g.activeSeed);
  g.player = g.createInitialPlayer(g.floor, 'knight', 'normal', 'none');
  return g;
}

test('12 stacks, 3 per supply, keys and gold outside the pack', () => {
  const pack = newPack(0);
  for (let n = 0; n < 36; n++) assert.ok(storeItem(pack, 'potion'));
  assert.equal(countItem(pack, 'potion'), 36);
  assert.equal(pack.slots.length, 12);
  assert.equal(storeItem(pack, 'potion'), false);
  const { g, p } = arena();
  p.pack = pack;
  g.floor.props.push({ kind: 'key', gx: p.gx, gy: p.gy });
  g.collectPickupAt(p.gx, p.gy);
  assert.equal(p.keys, 1);
});

test('D-pad equip / unequip swaps preserve ATK and the replaced weapon', () => {
  const { g, p } = arena();
  g.receive('mace');
  g.receive('knife');
  open(g);
  tap(g, 'right');
  tap(g);
  tap(g);
  assert.equal(p.weapon, 'mace');
  assert.equal(p.atk, 8);
  for (let i = 0; i < 20; i++) act(g, 1);
  assert.equal(p.weapon, 'mace');
  assert.equal(p.atk, 8);
  assert.equal(countItem(p.pack, 'knife'), 1);
  act(g, 12);
  assert.equal(p.weapon, 'shortsword');
  assert.equal(p.atk, 7);
  assert.equal(countItem(p.pack, 'mace'), 1);
  const t = g.elapsedSec;
  tick(g, 60);
  assert.equal(g.elapsedSec, t);
  tap(g, 'b');
  assert.equal(g.mode, 'PLAYING');
});

test('ring, amulet, armor and offhand persist without duplicate stats', () => {
  const { g, p } = arena();
  for (const id of ['thorn', 'wisp', 'ironplate', 'tower']) g.receive(id);
  open(g);
  for (let i = 0; i < 4; i++) act(g, 1);
  assert.deepEqual(worn(p).slice(0, 5), ['shortsword', 'tower', 'ironplate', 'thorn', 'wisp']);
  assert.ok(g.isPoisonImmune());
  assert.equal(countItem(p.pack, 'leather'), 1);
  tap(g, 'b');
  tap(g);
  assert.equal(p.stamina, 80);
  assert.equal(g.saveRunToSlot(0, 'gear'), true);
  assert.ok(g.loadRunFromSlot('slot_0'));
  assert.deepEqual(worn(g.player), worn(p));
  assert.equal(g.player.shieldTier, 3);
});

test('overflow and drop remain on the floor until there is space', () => {
  const { g, p } = arena();
  for (let n = 0; n < 11; n++) g.receive('axe');
  g.receive('reed');
  g.collectPickupAt(p.gx, p.gy);
  assert.equal(g.floor.props.length, 1);
  open(g);
  act(g, 1, 1);
  assert.equal(g.floor.props.length, 2);
  tap(g, 'b');
  g.collectPickupAt(p.gx, p.gy);
  assert.equal(countItem(p.pack, 'reed'), 1);
  assert.equal(countItem(p.pack, 'axe'), 10);
  assert.equal(g.floor.props[0].item, 'axe');
});

test('legacy potions migrate and a fourth passive can be rotated in', () => {
  const { g } = arena();
  g.saveRunToSlot(0, 'legacy');
  const old = g.runSlots[0].player;
  delete old.pack;
  old.potions = 7;
  old.passiveRelics = ['fang', 'aegis_rune', 'compass', 'lantern'];
  g.loadRunFromSlot('slot_0');
  const p = g.player;
  assert.equal(countItem(p.pack, 'potion'), 7);
  assert.equal(countItem(p.pack, 'lantern'), 1);
  open(g);
  act(g, 3);
  assert.equal(p.passiveRelics.length, 3);
  act(g, 17);
  act(g, 3);
  assert.deepEqual(p.passiveRelics, ['aegis_rune', 'compass', 'lantern']);
  assert.equal(countItem(p.pack, 'fang'), 1);
});

test('quick bindings consume real stacks and respect the potion cooldown', () => {
  const { g, p } = arena();
  g.receive('tonic');
  p.mp = 0;
  p.hp = 1;
  open(g);
  act(g, 1, 1);
  act(g, 0, 2);
  tap(g, 'b');
  g.useQuick(0);
  assert.equal(p.mp, 30);
  assert.equal(countItem(p.pack, 'tonic'), 0);
  g.useQuick(1);
  assert.equal(p.hp, 1);
  tick(g, 75);
  g.useQuick(1);
  assert.equal(p.hp, 4);
  assert.equal(p.potions, 1);
  assert.equal(countItem(p.pack, 'potion'), 1);
});

test('unidentified supply reveals exactly one item, without overflow loss', () => {
  const { g, p } = arena();
  g.receive('mystery');
  g.receive('mystery');
  open(g);
  act(g, 1);
  assert.equal(countItem(p.pack, 'mystery'), 1);
  assert.equal(
    p.pack.slots.reduce((sum, s) => sum + s.count, 0),
    4,
  );
});

test('every item and weapon has a nonempty four-shade sprite', () => {
  const ids = [
    ...Object.keys(weapons),
    ...Object.keys(ARMOR_META),
    ...Object.keys(OFFHAND_META),
    ...Object.keys(RELICS),
    'reed',
    'thorn',
    'wisp',
    'opal',
    'mystery',
    'potion',
    'tonic',
    'salt',
  ];
  for (const sprite of [...ids.map(icon), ...Object.keys(weapons).map(weaponArt)]) {
    assert.ok(sprite.data.includes(3));
    assert.ok(sprite.data.every((v) => v >= -1 && v <= 3));
  }
});

test('same seed reproduces topology and loot, distinct seeds vary corridors', () => {
  const a = generateFloor(1, 'RUN4'),
    b = generateFloor(1, 'RUN4'),
    c = generateFloor(1, 'RUN5');
  assert.deepEqual(a.tiles, b.tiles);
  assert.deepEqual(
    a.props.map((p) => [p.kind, p.item, p.gx, p.gy]),
    b.props.map((p) => [p.kind, p.item, p.gx, p.gy]),
  );
  assert.notDeepEqual(a.tiles, c.tiles);
});

test('main path works without hidden walls or prior keys', () => {
  assert.deepEqual(checkMaps(Number(process.env.MAP_SEEDS ?? 10)), {});
});

test('seal gate requires both lever and plate in either order', () => {
  for (const plateFirst of [false, true]) {
    const g = play(2),
      f = g.floor,
      p = g.player;
    const [lever, plate] = f.seal.switches.map((k) => f.props.find((pr) => pr.gx + ',' + pr.gy === k));
    const pull = () => {
      Object.assign(p, { gx: lever.gx, gy: lever.gy + 1, dir: 0 });
      tap(g);
    };
    const step = () => {
      Object.assign(p, { gx: plate.gx, gy: plate.gy + 1, dir: 0 });
      tap(g, 'up');
    };
    (plateFirst ? step : pull)();
    assert.ok(!f.doorOpening[f.seal.gate]);
    (plateFirst ? pull : step)();
    assert.ok(f.doorOpening[f.seal.gate]);
    tick(g, 25);
    const [x, y] = f.seal.gate.split(',').map(Number);
    assert.equal(f.tiles[y][x], T.Empty);
  }
});

test('veil cache is hidden even with extended vision until walked through', () => {
  const g = play(),
    f = g.floor,
    p = g.player;
  const [x, y] = f.veil.wall.split(',').map(Number);
  const [cx, cy] = f.veil.cells[0].split(',').map(Number);
  Object.assign(p, { gx: 2 * x - cx, gy: y, dir: cx > x ? 1 : 3 });
  revealAround(f, p.gx, p.gy, 5);
  assert.equal(f.revealed[cy][cx], false);
  assert.equal(g.getContextPrompt(), null);
  tap(g, 'up');
  assert.equal(p.gx, x);
  assert.equal(p.secrets, 1);
  assert.equal(f.revealed[cy][cx], true);
  tick(g, 12);
  tap(g, 'up');
  assert.equal(p.gx, cx);
  assert.equal(p.pack.slots.length, 2);
});

test('no wall prompt, mace breaks cracked stone, concealed button opens a bypass once', () => {
  const g = play(),
    p = g.player,
    f = g.floor;
  Object.assign(p, { gx: 3, gy: 5, dir: 0 });
  assert.equal(f.tiles[4][3], T.Secret);
  assert.equal(g.getContextPrompt(), null);
  g.wear('mace');
  tap(g);
  assert.equal(f.tiles[4][3], T.Empty);
  const { x, y } = f.shortcut;
  Object.assign(p, { gx: x, gy: y === 1 ? 2 : y - 1, dir: y === 1 ? 0 : 2, attackTimer: 0 });
  tap(g);
  assert.equal(p.secrets, 2);
  for (let i = x; i <= x + 12; i++) assert.equal(isTileBlockingMove(f, i, y), false);
  tap(g);
  assert.equal(p.secrets, 2);
});

test('linked floors survive save/load, no repeated score, heals or loot', () => {
  const g = play();
  g.floor.enemies = [];
  g.floor.props.find((pr) => pr.kind === 'chest').kind = 'chest_open';
  g.shopItems = [{ id: 'blade', sold: true }];
  g.descendFloor();
  tick(g, 50);
  g.player.hp = 3;
  g.player.mp = g.player.mpReserve = 0;
  g.floor.enemies = [];
  const score = g.player.score;
  g.saveRunToSlot(0, 'pair');
  g.loadRunFromSlot('slot_0');
  const p = g.player;
  assert.equal(g.floor.tiles[p.gy][p.gx + 2], T.Ascent);
  p.dir = 1;
  tap(g, 'up');
  tick(g, 12);
  tap(g);
  tick(g, 50);
  assert.equal(g.floor.level, 1);
  assert.ok(g.floor.props.some((pr) => pr.kind === 'chest_open'));
  assert.equal(g.shopItems[0].sold, true);
  g.descendFloor();
  tick(g, 50);
  assert.equal(g.floor.level, 2);
  assert.equal(p.score, score);
  assert.equal(p.hp, 3);
  assert.equal(p.mp, 0);
  g.descendFloor();
  tick(g, 50);
  assert.equal(g.floor.level, 3);
  assert.equal(g.otherFloor, undefined);
});

test('knife, axe and mace have distinct costs, recovery and armor interactions', () => {
  function swing(id) {
    const { g, p, e } = arena('knight', 'golem');
    g.wear(id);
    p.critChance = 0;
    tap(g);
    return { dmg: e.maxHp - e.hp, cost: 100 - p.stamina, recovery: p.attackTimer };
  }
  const knife = swing('knife'),
    axe = swing('axe'),
    sword = swing('shortsword'),
    mace = swing('mace');
  assert.ok(knife.recovery < sword.recovery && knife.cost < sword.cost);
  assert.ok(axe.dmg > sword.dmg && axe.cost > sword.cost);
  assert.ok(mace.dmg > axe.dmg);
});

test('spear reaches two tiles, greatsword cleaves and staff boosts spells', () => {
  const { g, p, e } = arena('pyro', 'golem');
  g.wear('spear');
  e.gy--;
  tap(g);
  assert.ok(e.hp < e.maxHp);
  const back = { ...e, id: e.id + 1 };
  e.gy++;
  g.floor.enemies.push(back);
  g.wear('greatsword');
  p.attackTimer = 0;
  tap(g);
  assert.equal(back.state, 'stagger');
  assert.equal(e.state, 'stagger');
  assert.ok(back.hp < back.maxHp);
  g.wear('staff');
  assert.ok(Math.abs(g.getSpellDmgMult() - 1.55) < 1e-6);
});

test('no duplicate boon stats or ring power after repeated equip cycles', () => {
  const { g, p } = arena();
  g.applyChoice({ id: 'cleaver', title: 'CLEAVER' });
  g.applyChoice({ id: 'sunblade', title: 'SUNBLADE' });
  const atk = p.atk;
  g.applyChoice({ id: 'sunblade', title: 'SUNBLADE' });
  assert.equal(p.atk, atk);
  assert.equal(countItem(p.pack, 'cleaver'), 1);
  g.receive('thorn');
  open(g);
  for (let i = 0; i < 10; i++) {
    act(g, 2);
    act(g, 15);
  }
  assert.equal(p.atk, atk);
  assert.equal(countItem(p.pack, 'thorn'), 1);
});

test('the unique charm is only in B5 and region returns never regenerate it', () => {
  const g = play(5);
  for (let i = 1; i <= 10; i++) {
    const f = generateFloor(i, 'RUN4');
    assert.equal(f.props.filter((pr) => pr.item === 'wisp').length, i === 5 ? 1 : 0);
  }
  const charm = g.floor.props.find((pr) => pr.item === 'wisp');
  g.collectPickupAt(charm.gx, charm.gy);
  g.descendFloor();
  tick(g, 48);
  g.descendFloor(true);
  tick(g, 48);
  assert.equal(countItem(g.player.pack, 'wisp'), 1);
  assert.equal(
    g.floor.props.some((pr) => pr.item === 'wisp'),
    false,
  );
});
