import { arena, tap } from './arena.mjs';

// Adjacent duels, no consumables or movement. Test starter gear and a late
// build with three weapon upgrades and one heart, without Camp or shop buffs.
function duel(hero, boss, level, policy, seed) {
  let state = seed;
  Math.random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const { g, p, e } = arena(hero, boss, level);
  if (policy.startsWith('geared')) {
    for (const id of ['cleaver', 'sunblade', 'voidblade', 'heart']) {
      g.applyChoice({id, title:id});
    }
  }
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
          else if (!g.aHeld && !p.attackTimer && p.stamina >= 35) g.handleButtonDown('a');
        } else if (!p.attackTimer && p.stamina >= (timed ? 36 : 15)) tap(g);
      }
    }
    g.update(1 / 60);
    frames++;
  }
  return [Number(e.hp <= 0), frames / 60, p.hp, p.parries];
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
Math.random = original;
console.table(rows);
