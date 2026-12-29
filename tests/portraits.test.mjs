import assert from 'node:assert/strict';
import test from 'node:test';
import { HERO_CLASS_ORDER } from '../src/game/types.ts';
import { playerPortrait, portrait, PORTRAIT_SIZE } from '../src/game/portraits.ts';
import { arena } from './arena.mjs';

test('all class portraits have distinct reactions in Candlelight and classic palettes', () => {
  for (const lit of [true, false]) {
    const seen = new Set();
    for (const hero of HERO_CLASS_ORDER) {
      for (const mood of ['calm', 'hit', 'guard', 'grin', 'low']) {
        const sprite = portrait(hero, mood, lit);
        assert.equal(sprite.w, PORTRAIT_SIZE);
        assert.equal(sprite.h, PORTRAIT_SIZE);
        assert.equal(sprite.data.length, sprite.w * sprite.h);
        assert.ok(sprite.data.every(c => c >= -1 && c < (lit ? 32 : 4)));
        assert.ok(!seen.has(sprite.data.join()), hero + ' ' + mood);
        seen.add(sprite.data.join());
      }
    }
  }
});

test('damage and guard override low health, blinking only affects a calm face', () => {
  for (const hero of HERO_CLASS_ORDER) {
    const { p } = arena(hero);
    const current = () => playerPortrait(p, true, 4.75);
    assert.notDeepEqual(current(), portrait(hero, 'calm', true));
    assert.equal(playerPortrait(p, true, 1), portrait(hero, 'calm', true));
    p.hp = 1;
    assert.equal(current(), portrait(hero, 'low', true));
    p.blockActive = true;
    assert.equal(current(), portrait(hero, 'guard', true));
    p.hurtFlash = 0.2;
    assert.equal(current(), portrait(hero, 'hit', true));
  }
});
