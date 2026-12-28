import assert from 'node:assert/strict';
import test from 'node:test';
import { arena, tap, tick } from './arena.mjs';
import { makeEnemy } from '../src/game/dungeon.ts';

function windup(e, timer = 0.1) {
  Object.assign(e, {state: 'windup', timer, telegraphKind: 'slam'});
}

test('timed guard interrupts only the attacker and does not farm MP or score', () => {
  const {g, p, e} = arena();
  const side = makeEnemy('skeleton', 5, 6, 3);
  g.floor.enemies.push(side);
  p.mp = p.mpReserve = 0;
  p.stamina = 60;
  windup(e);
  g.handleButtonDown('b');
  tick(g, 8);
  assert.equal(p.parries, 1);
  assert.equal(p.hp, p.maxHp);
  assert.equal(p.stamina, 70);
  assert.equal(p.mp + p.score, 0);
  assert.equal(e.state, 'stagger');
  assert.equal(side.state, 'idle');
  assert.equal(p.blockTimer, 0);
  g.handleButtonUp('b');
  tick(g, 6);
  const hp = e.hp;
  tap(g);
  assert.equal(hp - e.hp, Math.round(p.atk * 1.55));
  tick(g, 42);
  assert.notEqual(e.state, 'stagger');
});

test('repeated B presses do not refresh the perfect window but guard still works', () => {
  const {g, p, e} = arena();
  windup(e, 0.42);
  for (let i = 0; i < 9; i++) {
    g.handleButtonDown('b');
    tick(g, 3);
    g.handleButtonUp('b');
  }
  assert.equal(p.parries, 0);
  assert.equal(p.hp, p.maxHp - 1);
  assert.equal(p.stamina, 70);
  tick(g, 16);
  g.handleButtonDown('b');
  assert.ok(p.blockTimer > 0);
});

test('rear strikes, rear shots and hazards bypass the shield', () => {
  for (const kind of ['rear', 'shot', 'trap']) {
    const {g, p, e} = arena();
    p.dir = 2;
    g.handleButtonDown('b');
    if (kind === 'rear') windup(e);
    if (kind === 'shot') g.projectiles.push({x:p.x,y:p.y-0.4,vx:0,vy:3,dmg:1,life:1,fromPlayer:false});
    if (kind === 'trap') g.damagePlayer(1, 'SPIKE!');
    tick(g, 8);
    assert.equal(p.parries, 0);
    assert.ok(p.hp < p.maxHp);
  }
});

test('backstep avoids a slam without morphing it into a ranged attack', () => {
  for (const smooth of [true, false]) {
    const {g, p, e} = arena('rogue', 'archon', 10);
    g.setSmoothSteps(smooth);
    windup(e);
    tap(g, 'down');
    tap(g, 'down');
    assert.equal(p.gy, 7);
    tick(g, 12);
    assert.equal(p.hp, p.maxHp);
    assert.equal(g.projectiles.length, 0);
    tap(g, 'down');
    assert.equal(p.gy, 8);
  }
});

test('exhaustion locks attacks but allows movement and delayed regeneration', () => {
  const {g, p} = arena();
  g.floor.enemies = [];
  p.stamina = 15;
  tap(g);
  assert.equal(p.stamina, 0);
  tap(g, 'down');
  assert.equal(p.gy, 7);
  tick(g, 40);
  assert.equal(p.stamina, 0);
  tap(g);
  assert.equal(p.attackTimer, 0);
  tick(g, 28);
  assert.ok(p.stamina >= 15);
  tap(g);
  assert.ok(p.attackTimer > 0);
});

test('holding guard cannot recharge stamina and a failed block breaks guard', () => {
  const {g,p,e} = arena();
  p.stamina = 20;
  windup(e, 0.45);
  g.handleButtonDown('b');
  tick(g, 28);
  assert.equal(p.hp, p.maxHp - 3);
  assert.equal(p.stamina, 0);
  assert.ok(p.exhausted);
  assert.equal(p.blockActive, false);
});

test('heavy whiff costs 35, locks guard and spell, and has extra recovery', () => {
  const {g,p} = arena('pyro');
  g.floor.enemies = [];
  g.handleButtonDown('a');
  tick(g, 50);
  g.handleButtonUp('a');
  assert.equal(p.stamina, 65);
  assert.equal(p.attackTimer, 0.68);
  g.castSpell();
  assert.equal(p.spellsCast, 0);
  g.handleButtonDown('b');
  assert.equal(p.blockActive, false);
  tick(g, 42);
  assert.equal(p.blockActive, true);
  assert.equal(p.blockTimer, 0);
  tap(g);
  assert.equal(p.stamina, 65);
});

test('Mend cannot heal indefinitely by resting, reserve resets on descent', () => {
  const {g,p} = arena();
  g.floor.enemies = [];
  p.hp = 1;
  for (let i = 0; i < 5; i++) {
    g.castSpell();
    tick(g, 600);
  }
  assert.equal(p.hp, 5);
  assert.equal(p.mpReserve, 0);
  assert.ok(Math.abs(p.mp - 4) < 0.001);
  g.descendFloor();
  tick(g, 48);
  assert.equal(p.mpReserve, 24);
  assert.equal(p.mp, p.maxMp);
});

test('frost cannot re-lock a boss before it resolves its next attack', () => {
  const {g,p,e} = arena('rogue');
  g.castSpell();
  assert.equal(e.state, 'frozen');
  assert.equal(e.timer, 0.6);
  tick(g, 90);
  assert.equal(e.state, 'windup');
  g.castSpell();
  assert.equal(p.spellsCast, 2);
  assert.equal(e.state, 'windup');
  tick(g, 42);
  assert.ok(p.hp < p.maxHp);
  assert.equal(e.resolute, false);
});

test('Greed Seal follows the player for three kills, including across floors', () => {
  const {g,p} = arena();
  const altar = {id: 901, kind: 'altar'};
  g.floor.props.push(altar);
  g.openEncounter(altar);
  g.resolveEncounterOption('greed');
  assert.equal(p.gold, 125);
  g.descendFloor();
  tick(g, 48);
  assert.equal(p.floorCurseSpeed, 1.2);
  for (let i = 1; i <= 3; i++) {
    g.damageEnemy(makeEnemy('slime', 2, 2, 4), 100, false);
    assert.equal(p.curseKillsLeft, 3 - i);
    assert.equal(p.floorCurseSpeed, i === 3 ? 1 : 1.2);
  }
});

test('forge once per smith, three bets per gambler, including re-entry', () => {
  const {g,p} = arena();
  p.gold = 1000;
  const smith = {id: 900, kind: 'npc_smith'};
  const gambler = {id: 901, kind: 'npc_gambler'};
  g.floor.props.push(smith, gambler);
  for (let i = 0; i < 5; i++) {
    g.openEncounter(smith);
    g.resolveEncounterOption('smith_atk');
    g.openEncounter(gambler);
    g.resolveEncounterOption('bet_25');
  }
  assert.equal(p.atk, 9);
  assert.equal(gambler.bets, 3);
});

test('loading preserves projectiles, shop stock, combat timers and enemy readiness', () => {
  const {g,p,e} = arena();
  g.shopItems = [{id:'blade', sold:true}];
  g.projectiles.push({x:p.x,y:p.y-0.4,vx:0,vy:3,dmg:1,life:1,fromPlayer:false});
  p.mpReserve = 0;
  e.actionCooldown = 0.1;
  tap(g, 'b');
  assert.ok(g.saveRunToSlot(0, 'combat'));
  assert.ok(g.loadRunFromSlot('slot_0'));
  assert.ok(g.player.parryCooldown);
  assert.equal(g.player.mpReserve, 0);
  assert.equal(g.floor.enemies[0].actionCooldown, 0.1);
  assert.ok(g.shopItems[0].sold);
  tick(g, 1);
  assert.equal(g.player.hp, p.hp - 1);
});

test('legacy save initializes combat timers without free MP or invulnerability', () => {
  const {g} = arena();
  g.saveRunToSlot(0, 'old');
  const slot = g.runSlots[0];
  for (const key of ['mpReserve','exhausted','regenDelay','stepCooldown','parryCooldown','potionCooldown','curseKillsLeft']) delete slot.player[key];
  delete slot.shopItems;
  delete slot.projectiles;
  assert.ok(g.loadRunFromSlot('slot_0'));
  tick(g, 1);
  assert.equal(g.player.invulnTimer, 0);
  assert.equal(g.player.mpReserve, 0);
  assert.equal(g.player.stepCooldown, 0);
});

test('combat overlays render on a 160x144 framebuffer', () => {
  const {g,p,e} = arena();
  windup(e);
  const ctx = g.ctx;
  ctx.createImageData = (width,height) => ({width,height,data:new Uint8ClampedArray(width*height*4)});
  const frames = [];
  ctx.putImageData = img => frames.push(img.data.slice());
  g.render();
  p.exhausted = 1;
  g.render();
  assert.equal(frames[0].length, 160*144*4);
  assert.notDeepEqual(frames[0],frames[1]);
});

test('a heavy counter fits the parry window and cannot extend boss stagger', () => {
  const {g,p,e} = arena();
  windup(e);
  g.handleButtonDown('b');
  tick(g, 8);
  g.handleButtonUp('b');
  g.handleButtonDown('a');
  tick(g, 33);
  assert.equal(p.chargeReady, true);
  const remaining = e.timer;
  g.handleButtonUp('a');
  assert.equal(e.hp, e.maxHp - 23);
  assert.equal(p.stamina, 65);
  assert.equal(e.timer, remaining);
});

test('heavy cleaves a line of enemies but cannot reach through a solid tile', () => {
  const {g,e} = arena();
  // Keep the line intact while charging, independent of randomized AI timing.
  const second = makeEnemy('skeleton', 6, 4, 3, () => 0.5);
  g.floor.enemies.push(second);
  g.handleButtonDown('a');
  tick(g, 50);
  g.handleButtonUp('a');
  assert.ok(e.hp < e.maxHp && second.hp < second.maxHp);
  const {g: wall, e: behind} = arena();
  behind.gy = 4;
  wall.floor.tiles[5][6] = 1;
  wall.handleButtonDown('a');
  tick(wall, 50);
  wall.handleButtonUp('a');
  assert.equal(behind.hp, behind.maxHp);
});

test('multiple gear swaps give no HP, no extra crit, and respect the combat cap', () => {
  const {g,p} = arena();
  p.hp = 4;
  for (let i = 0; i < 10; i++) {
    g.equipArmor('shadowcloak');
    g.equipOffhand('dagger');
    g.equipArmor('leather');
    g.equipOffhand('buckler');
  }
  assert.equal(p.hp, 4);
  assert.equal(p.maxHp, 10);
  assert.ok(Math.abs(p.critChance - 0.12) < 0.001);
  g.improveCrit(0.5);
  assert.equal(p.critChance, 0.55);
  g.equipOffhand('dagger');
  let hud;
  g.onHudChange = data => { hud = data; };
  g.emitHud();
  assert.equal(hud.critChance, 0.55);
});

test('potions have recovery and cannot be chained instantly', () => {
  const {g,p} = arena();
  p.hp = 1;
  g.usePotion();
  g.usePotion();
  assert.equal(p.hp, 4);
  assert.equal(p.potions, 1);
  tick(g, 74);
  g.usePotion();
  assert.equal(p.hp, 7);
});

test('Bloodfang does not heal from every critical hit against a boss', () => {
  const {g,p,e} = arena();
  p.weapon = 'bloodfang';
  p.hp = 2;
  Object.assign(e, {state:'stagger', timer:0.6});
  tap(g);
  assert.equal(p.hp, 2);
  tick(g, 25);
  e.hp = 1;
  tap(g);
  assert.equal(p.hp, 3);
});

test('class timing windows reward precise input across 30/60/120 fps', () => {
  for (const hero of ['knight','rogue','pyro']) {
    for (const fps of [30,60,120]) {
      for (const lead of [0.10,0.26]) {
        const {g,p,e} = arena(hero);
        windup(e, lead);
        g.handleButtonDown('b');
        for (let i = 0; i < fps * 0.3; i++) g.update(1/fps);
        assert.equal(p.parries, lead < 0.15 ? 1 : 0);
      }
    }
  }
});

test('parrying lethal thorn damage does not resurrect the attacker', () => {
  const {g,p,e} = arena();
  e.hp = 5;
  p.passiveRelics.push('aegis_rune');
  windup(e);
  g.handleButtonDown('b');
  tick(g, 8);
  assert.equal(e.state, 'dead');
  assert.equal(g.mode, 'CHOICE');
  assert.equal(p.kills, 1);
});

test('a new run transitions into play for each class and mode', () => {
  for (const hero of ['knight','rogue','pyro']) {
    for (const endless of [true,false]) {
      const {g} = arena();
      g.setCustomSeed('TEST1');
      g.startNewGame(hero, endless);
      tick(g, 48);
      assert.equal(g.mode, 'PLAYING');
      assert.equal(g.player.heroClass, hero);
      assert.equal(g.floor.isEndless, endless);
      assert.equal(g.player.parryCooldown, 0);
      assert.equal(g.player.stamina, 100);
    }
  }
});
