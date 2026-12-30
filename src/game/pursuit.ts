import { DIR_DX, DIR_DY, type Enemy, type PlayerState } from './types';

type Cell = [number, number];
type Free = (x: number, y: number) => boolean;
export function nextStep(e: Enemy, target: Cell, free: Free): Cell | undefined {
  // Search only when the enemy can act. The occupied target is never a step.
  const queue: { x: number; y: number; first?: Cell; distance: number }[] = [{ x: e.gx, y: e.gy, distance: 0 }];
  const seen = new Set([e.gx + ',' + e.gy]);
  for (const { x, y, first, distance } of queue) {
    if (Math.abs(target[0] - x) + Math.abs(target[1] - y) <= 1) return first;
    if (distance >= 10) continue;
    for (let i = 0; i < 4; i++) {
      const nx = x + DIR_DX[i],
        ny = y + DIR_DY[i],
        key = nx + ',' + ny;
      if (seen.has(key) || !free(nx, ny)) continue;
      seen.add(key);
      queue.push({ x: nx, y: ny, first: first ?? [nx, ny], distance: distance + 1 });
    }
  }
}

export function planEnemy(e: Enemy, p: PlayerState, visible: boolean, free: Free) {
  const dx = p.gx - e.gx,
    dy = p.gy - e.gy;
  const dist = Math.abs(dx) + Math.abs(dy);
  const turn = e.pattern ?? 0;
  const enraged = e.phase === 2;
  const watched = -(dx * DIR_DX[p.dir] + dy * DIR_DY[p.dir]) > Math.hypot(dx, dy) * 0.7;
  e.actionCooldown = e.speed * 0.65;
  if (visible) {
    e.lastSeen = [p.gx, p.gy];
    e.investigating = 0;
  }
  if (!e.lastSeen) return;
  const attack = (kind: Enemy['telegraphKind'], duration: number) => {
    e.aim = [p.gx, p.gy];
    e.pattern = turn + 1;
    e.state = 'windup';
    e.timer = duration;
    e.windupDuration = duration;
    e.telegraphKind = kind;
    return 'attack' as const;
  };
  // Committing spends the widow's one alarm, even if interrupted.
  if (visible && e.kind === 'widow' && turn === 0 && dist <= 4) return attack('toll', 1.25);
  if (visible && e.kind === 'hound' && (dx === 0 || dy === 0) && dist >= 2 && dist <= 3)
    return attack('charge', 0.7);
  if (dist === 1) {
    if (e.kind === 'leech') return attack('drain', 0.72);
    if (e.isBoss) {
      const quick = enraged && turn % 2 === 1;
      return attack('slam', quick ? (e.kind === 'automaton' ? 0.95 : 0.58) : 0.78);
    }
    return attack(undefined, e.kind === 'golem' ? 0.78 : e.kind === 'spider' ? 0.44 : 0.56);
  }
  // Ranged enemies commit to an aim point. A cultist retreats just once
  // between shots so it cannot kite the player indefinitely.
  if (visible && e.kind === 'cultist' && dist === 2 && !e.retreated) {
    const x = e.gx - Math.sign(dx),
      y = e.gy - (dx === 0 ? Math.sign(dy) : 0);
    if (free(x, y)) {
      e.gx = x;
      e.gy = y;
      e.retreated = true;
      return;
    }
  }
  const stalking = e.kind === 'wraith' && !watched;
  if (visible && !stalking) {
    if (
      (e.kind === 'warden' || e.kind === 'sentinel') &&
      (dx === 0 || dy === 0) &&
      dist <= 4 &&
      (e.kind === 'warden' || turn % 2 === 1)
    )
      return attack('charge', 0.84);
    if (dist <= e.range && e.range > 1) {
      if (enraged && (e.kind === 'archon' || e.kind === 'king') && turn % 2 === 0) return attack('nova', 0.9);
      if (e.kind !== 'sporeling' || !e.retreated) {
        e.retreated = e.kind === 'sporeling';
        return attack('volley', e.isBoss ? 0.8 : 0.68);
      }
      e.retreated = false;
    }
  }
  const next = nextStep(e, e.lastSeen, free);
  if (!next) {
    if (!visible) e.lastSeen = undefined;
    return;
  }
  [e.gx, e.gy] = next;
  e.actionCooldown = e.speed * (stalking ? 0.52 : 0.85);
  if (stalking) return 'stalk';
}

// Sound travels through open corridors. Only the source cell is remembered.
export function alertNearby(enemies: Enemy[], x: number, y: number, range: number, open: Free) {
  const queue = [{ x, y, distance: 0 }];
  const seen = new Set([x + ',' + y]);
  let heard = 0;
  for (const cell of queue) {
    const listener = enemies.find(e => e.gx === cell.x && e.gy === cell.y && e.state === 'idle' && !e.isBoss);
    if (listener && cell.distance > 1) {
      listener.lastSeen = [x,y];
      listener.investigating = 10;
      heard++;
    }
    if (cell.distance >= range) continue;
    for (let d=0; d<4; d++) {
      const nx = cell.x + DIR_DX[d], ny = cell.y + DIR_DY[d];
      const key = nx + ',' + ny;
      if (seen.has(key) || !open(nx,ny)) continue;
      seen.add(key);
      queue.push({x:nx, y:ny, distance:cell.distance+1});
    }
  }
  return heard;
}
