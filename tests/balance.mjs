import { staminaCost, weapons } from '../src/game/inventory.ts';
import { arena, tap } from './arena.mjs';

// Adjacent duels, no consumables or movement. Test starter gear and a late
// build with the B8 weapon and a forged edge, without Camp buffs.
function duel(hero, boss, level, policy, seed, weapon) {
  let state = seed;
  Math.random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const { g, p, e } = arena(hero, boss, level);
  if (weapon) g.wear(weapon);
  if (policy.startsWith('geared')) {
    g.wear('voidblade');
    p.atk += 2;
  }
  const light = staminaCost(p, p.weapon, 15);
  const timed = ['timed', 'kit', 'geared-kit'].includes(policy);
  let frames = 0;
  let reaction;
  while (frames < 3600 && p.hp > 0 && e.hp > 0) {
    if (!g.hitStop) {
      if (timed && e.state === 'windup') {
        // Vary press timing from 30ms late to 210ms early. Hold through impact.
        reaction ??= Math.random() * 0.24 - 0.03;
        if (!g.blockHeld && e.timer <= reaction) g.handleButtonDown('b');
      } else {
        reaction = undefined;
        if (g.blockHeld) g.handleButtonUp('b');
        if (policy.endsWith('kit') && !p.attackTimer && !p.spellCooldown &&
            (hero === 'pyro' || (hero === 'rogue' && !e.resolute) || (hero === 'knight' && p.hp <= p.maxHp - 2))) {
          g.castSpell();
        }
        if (policy === 'heavy') {
          if (p.chargeReady) g.handleButtonUp('a');
          else if (!g.aHeld && !p.attackTimer && p.stamina >= staminaCost(p, p.weapon, 35)) g.handleButtonDown('a');
        } else if (!p.attackTimer && p.stamina >= light + (timed ? 21 : 0)) tap(g);
      }
    }
    g.update(1 / 60);
    frames++;
  }
  return [Number(e.hp <= 0), frames / 60, p.hp, p.parries, Math.max(0, e.hp)];
}
const original = Math.random;
const rows = [];
for (const [boss, level] of [['warden', 3], ['king', 5], ['sentinel', 6], ['automaton', 8], ['archon', 10]]) {
  const policies = ['rush', 'heavy', 'timed', 'kit'];
  if (level === 10) policies.push('geared-rush', 'geared-kit');
  for (const hero of ['knight', 'pyro', 'rogue']) {
    for (const policy of policies) {
      const results = Array.from({length: 100}, (_, i) => duel(hero, boss, level, policy, i + 1));
      const avg = index => +(results.reduce((sum, row) => sum + row[index], 0) / results.length).toFixed(2);
      rows.push({ boss, hero, policy, wins: Math.round(100 * avg(0)), seconds: avg(1), hp: avg(2), parries: avg(3) });
    }
  }
}
console.table(rows);
// At contact range spear cannot use its reach. Compare rush vs parry + kit
// within each weapon, not across the different battlefield roles.
const comparisons = [];
for (const weapon of Object.keys(weapons)) {
  const row = { weapon };
  for (const policy of ['rush', 'kit']) {
    const duels = ['knight', 'pyro', 'rogue'].flatMap(hero =>
      Array.from({ length: 50 }, (_, i) => duel(hero, 'archon', 10, policy, i + 1, weapon))
    );
    row[policy + ' wins %'] = Math.round(100 * duels.filter(result => result[0]).length / duels.length);
    row[policy + ' boss HP left'] = Math.round(duels.reduce((sum, r) => sum + r[4], 0) / duels.length);
  }
  comparisons.push(row);
}
Math.random = original;
console.table(comparisons);
