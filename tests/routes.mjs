import { generateFloor, meetKeeper } from '../src/game/dungeon.ts';
import { TileType as T } from '../src/game/types.ts';

// Doors can be opened, urns smashed, enemies fought. Do not assume a spare
// key, hidden passage, shop purchase or any crafting/camp upgrades.
export function routes(f) {
  const solid = new Set(
    f.props
      .filter((p) =>
        [
          'chest',
          'mimic_chest',
          'lever',
          'shrine',
          'merchant',
          'npc_keeper',
          'npc_healer',
          'npc_gambler',
          'npc_smith',
          'lore_tablet',
          'altar',
        ].includes(p.kind),
      )
      .map((p) => p.gx + ',' + p.gy),
  );
  const open = new Set(),
    lit = new Set();
  const cells = new Set();
  const adj = (x, y) => [
    [x + 1, y],
    [x, y + 1],
    [x - 1, y],
    [x, y - 1],
  ];
  const near = (x, y) => adj(x, y).some((pt) => cells.has(pt.join()));
  let changed = true;
  while (changed) {
    changed = false;
    cells.clear();
    const todo = [[f.spawnX, f.spawnY]];
    for (const [x, y] of todo) {
      const k = x + ',' + y;
      if (cells.has(k) || solid.has(k)) continue;
      if (![T.Empty, T.Trap, T.Door].includes(f.tiles[y]?.[x]) && !open.has(k)) continue;
      cells.add(k);
      todo.push(...adj(x, y));
    }
    for (const p of f.props) {
      const k = p.gx + ',' + p.gy;
      if ((p.kind === 'lever' && near(p.gx, p.gy)) || (p.kind === 'plate' && cells.has(k))) lit.add(k);
    }
    for (const k of lit)
      for (const gate of f.gateLinks[k] ?? []) {
        if (gate === f.seal?.gate && !f.seal.switches.every((s) => lit.has(s))) continue;
        if (!open.has(gate)) {
          open.add(gate);
          changed = true;
        }
      }
    const keys = f.props.filter((p) => p.kind === 'key' && cells.has(p.gx + ',' + p.gy)).length;
    let used = 0;
    f.tiles.forEach((row, y) =>
      row.forEach((t, x) => {
        if (t !== T.LockedDoor || !near(x, y)) return;
        if (++used <= keys && !open.has(x + ',' + y)) {
          open.add(x + ',' + y);
          changed = true;
        }
      }),
    );
  }
  const problems = [];
  if (f.props.some(p => p.kind === 'npc_keeper' && !near(p.gx,p.gy))) problems.push('keeper');
  if (!near(f.stairsX, f.stairsY)) problems.push('stairs');
  if (f.enemies.some((e) => e.isBoss && !cells.has(e.gx + ',' + e.gy))) problems.push('boss');
  if (f.enemies.some((e) => e.eliteLoot && !cells.has(e.gx + ',' + e.gy))) problems.push('elite');
  if (f.seal && !open.has(f.seal.gate)) problems.push('seal');
  const [x, y] = f.veil.wall.split(',').map(Number);
  if (!near(x, y) || cells.has(f.veil.wall) || cells.has(f.veil.cells[0])) problems.push('veil');
  if (
    f.props.some(
      (p) => p.kind === 'loot' && !cells.has(p.gx + ',' + p.gy) && !f.veil.cells.includes(p.gx + ',' + p.gy),
    )
  )
    problems.push('loot');
  return problems;
}
export function checkMaps(n) {
  const failed = {};
  for (let i = 0; i < n; i++)
    for (let level = 1; level <= 20; level++) {
      const floor = generateFloor(level, 'RUN' + i, level > 10);
      if (level === 2) meetKeeper(floor);
      for (const issue of routes(floor)) (failed[issue + level] ??= []).push(i);
    }
  return failed;
}
