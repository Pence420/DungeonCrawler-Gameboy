import { GameEngine } from '../src/game/engine.ts';
import { makeEnemy } from '../src/game/dungeon.ts';

// Drive the engine in memory without animation frames, audio or browser storage.
globalThis.window = { setTimeout() {}, clearTimeout() {} };
Object.defineProperty(globalThis, 'localStorage', {
  value: { getItem: () => null, setItem() {} }, configurable: true
});
export function arena(hero = 'knight', kind = 'warden', level = 3) {
  const g = new GameEngine({ getContext: () => ({}) });
  const e = makeEnemy(kind, 6, 5, level);
  Object.assign(g.floor, { level, props: [], enemies: [e], spawnX: 6, spawnY: 6, spawnDir: 0 });
  for (let i = 3; i < 10; i++) g.floor.tiles[i].fill(0, 3, 10);
  g.player = g.createInitialPlayer(g.floor, hero, 'normal', 'none');
  g.mode = 'PLAYING';
  return { g, p: g.player, e };
}
export function tick(g, frames) {
  for (let i = 0; i < frames; i++) g.update(1 / 60);
}
export function tap(g, btn = 'a') {
  g.handleButtonDown(btn);
  g.handleButtonUp(btn);
}
