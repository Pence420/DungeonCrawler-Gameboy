import type { EnemyKind } from './types';
import type { Sprite } from './textures';
import { grain } from './candlelight';
import {
  raster,
  iron,
  bone,
  brass,
  blood,
  moss,
  ice,
  veil,
  leather,
  dusk,
  ember,
  flame,
  white,
  frost,
  violet,
} from './monsterArt';

export type Pose = 'idle' | 'breath' | 'windup' | 'strike';
const cache = new Map<string, Sprite>();
export function monsterSprite(kind: EnemyKind, pose: Pose = 'idle', enraged = false): Sprite {
  const key = kind + pose + enraged;
  let frame = cache.get(key);
  if (!frame) {
    frame = { w: 64, h: 64, data: paint(kind, pose, enraged) };
    cache.set(key, frame);
  }
  return frame;
}

function paint(kind: EnemyKind, pose: Pose, rage: boolean) {
  const { data, dot, line, oval, bulb, poly, limb, spike, ring } = raster();
  const sides = [-1, 1];
  const ready = pose === 'windup',
    hit = pose === 'strike',
    breathe = pose === 'breath' ? 1 : 0;
  const lift = ready ? -3 : hit ? 3 : breathe;
  const glare = ready || rage ? flame : ember;
  function eye(x: number, y: number, c = glare, r = 1) {
    oval(0, x, y, r + 1);
    oval(c, x, y, r);
    dot(white, x, y);
  }
  function skull(x: number, y: number, m = bone, glow = glare, open = 0) {
    bulb(m, x, y - 1, 8, 8);
    poly(m + 3, x - 6, y, x + 6, y, x + 4, y + 8 + open, x - 4, y + 8 + open);
    for (const d of sides) {
      const a = x + 4 * d;
      oval(0, a, y + 1, 3, 2);
      line(m + 6, a + 2 * d, y - 2, x + d, y - 1);
      line(m + 5, x + 6 * d, y + 3, x + 4 * d, y + 4, x + 3 * d, y + 7 + open);
      line(glow, a - d, y + 1, a, y);
      dot(white, a, y + 1);
    }
    line(0, x - 1, y + 4, x, y + 2, x + 1, y + 4);
    oval(0, x, y + 6 + Math.floor(open / 2), 4, 1 + Math.ceil(open / 2));
    for (let i = -3; i <= 3; i += 2) {
      line(m + 6, x + i, y + 5, x + i, y + 6);
      dot(m + 5, x + i, y + 7 + open);
    }
    line(m + 2, x - 2, y - 8, x, y - 5, x - 2, y - 4, x - 1, y - 2);
  }
  function ribs(m: number, y: number) {
    for (let i = 0; i < 4; i++)
      for (const d of sides) {
        const h = y + 4 * i,
          x = 32 + d * (10 - i);
        line(0, 32, h + 2, x, h - 1, x + d, h + 2);
        line(m + 3, 32, h + 1, x, h - 2, x + d, h + 1);
        line(m + 6, 32, h, x, h - 3);
      }
    for (let j = 0; j < 5; j++) bulb(m, 32, y + 3 * j, 2, 2);
  }
  function claw(m: number, x: number, y: number, d: number, length = 7) {
    bulb(m, x, y, 4, 5);
    for (let i = -1; i <= 1; i++) {
      const a = x + i * 3,
        b = y + length - Math.abs(i) * 2;
      line(m + 3, a, y, a + d, b, a - d, b + 3);
      line(m + 6, a - 1, y, a + d - 1, b);
      dot(bone + 7, a - d, b + 3);
    }
  }
  function cloak(m: number, y: number, width: number) {
    poly(m + 1, 32, y - 6, 32 - width, 57, 29, 55, 32, 61, 32 + width, 57);
    for (let i = -4; i <= 4; i++) {
      const x = 32 + Math.round((width * i) / 4),
        h = 61 - Math.floor(grain(i, 7) * 6);
      const sway = breathe * 2 + Math.sign(i) * (ready ? 3 : 0);
      poly(m + 2, 32 + i * 2, y, x - 3 + sway, h - 4, x + sway, h, x + 4 + sway, h - 9);
      line(m + 4, 32 + i * 2, y + 1, x - 2 + sway, h - 8, x + sway, h);
      line(m + 1, 32 + i * 2, y + 11, x + 1 + sway, h - 9);
      dot(m + 5, x + sway, h - 2);
    }
  }
  function chain(x: number, y: number, n: number) {
    for (let i = 0; i < n; i++) {
      const h = y + i * 3;
      oval(0, x, h, 2, 2);
      if (i % 2) line(brass + 4, x, h - 2, x, h + 2);
      else {
        ring(brass + 4, x, h, 2);
        dot(brass + 7, x - 1, h - 2);
      }
    }
  }
  function legs(m: number, heavy = false) {
    for (const d of sides) {
      const x = 32 + 10 * d,
        r = heavy ? 6 : 3;
      limb(m, r, 32 + 6 * d, 36, x, 47, x - d, 58);
      bulb(m, x, 47, r + 1, r);
      bulb(m, x + 2 * d, 59, r + 3, 3);
      line(m + 6, x - 2, 49, x - 3, 56);
    }
  }
  function sparks(c: number, x: number, y: number, r: number, count: number) {
    for (let i = 0; i < count; i++) {
      const a = i * 2.4 + lift / 8,
        dist = r * (0.66 + grain(i, y) * 0.4);
      dot(i % 3 ? c : white, x + Math.sin(a) * dist, y + Math.cos(a) * dist);
    }
  }
  switch (kind) {
    case 'slime': {
      const y = ready ? 37 : hit ? 23 : 32 + 2 * breathe;
      oval(moss + 2, 32, 57, 29, 5);
      bulb(moss, 31, y + 8, 21, 60 - y - 8);
      skull(28, y + 5, moss, glare, 3);
      for (let i = 0; i < 8; i++) {
        const x = 9 + 6 * i,
          h = 53 + Math.round(grain(i, 6) * 4);
        bulb(moss, x, h, 7, 5);
        line(moss + 6, x - 3, h - 3, x, h - 4);
      }
      for (let i = 0; i < 13; i++) {
        const x = 14 + Math.floor(grain(i, 9) * 34),
          h = y - 3 + Math.floor(grain(i, 3) * 20);
        if (Math.abs(x - 28) > 6 || h > y + 10) bulb(moss, x, h, 2 + (i % 3));
      }
      for (const d of sides) {
        const x = 32 + d * 18;
        limb(moss, 3, x, 48, x + d * 5, y + 1, x + d * 3, y - 6);
        bulb(moss, x + d * 3, y - 7, 5);
        eye(x + d * 3, y - 7, flame);
      }
      line(moss + 7, 19, y - 1, 25, y - 4, 30, y - 4);
      break;
    }
    case 'spider': {
      const y = 36 + lift;
      for (const d of sides)
        for (let i = 0; i < 4; i++) {
          const x = 32 + d * (17 + i * 3),
            h = 11 + i * 7 + breathe * (i % 2) * 3;
          const tip = ready && i === 3 ? 19 : 41 + i * 6;
          limb(veil, 2, 32 + 7 * d, y + i * 2, x, h, x + 3 * d, tip - 7, x + d, tip);
          bulb(blood, x, h, 3);
          line(iron + 5, x, h - 1, x + 2 * d, h + 8);
          for (let j = 0; j < 3; j++) line(veil + 4, x + d, h + j * 3, x + 4 * d, h + j * 3 - 3);
        }
      bulb(veil, 32, y - 9, 15, 17);
      for (const d of sides) line(blood + 5, 32 + 8 * d, y - 19, 32 + 3 * d, y - 12, 32 + 6 * d, y - 9, 32, y - 6);
      bulb(veil, 32, y + 3, 14, 11);
      for (const d of sides) {
        const a = 32 + d * 8;
        limb(blood, 3, a, y + 7, a + d * 2, y + 13, 32 + d * 5, y + 18);
        spike(bone, a, y + 13, 32 + d * (ready ? 1 : 4), y + 19, 2);
        for (const [x, h, r] of [
          [4, 4, 2],
          [9, 1, 1],
          [5, -2, 1],
          [2, 0, 1],
        ])
          eye(32 + d * x, y + h, glare, r);
      }
      break;
    }
    case 'bat': {
      const y = 27 + lift;
      for (const d of sides) {
        const x = 32 + d * 21,
          h = ready ? 5 : hit ? 33 : 12 + breathe * 14;
        poly(
          blood + 2,
          32,
          y,
          x,
          h,
          32 + d * 30,
          h + 2,
          32 + d * 29,
          h + 26,
          x,
          h + 19,
          32 + d * 19,
          h + 31,
          32 + d * 12,
          y + 8,
          32 + d * 8,
          y + 18,
        );
        for (let j = 0; j < 3; j++) {
          const tx = 32 + d * (29 - j * 9),
            ty = j === 0 ? h + 26 : j === 1 ? h + 31 : y + 18;
          poly(blood + 3, x, h, tx, ty, tx - 3 * d, ty - 10);
          line(bone + 4, x, h, tx, ty);
        }
        limb(leather, 2, 32 + d * 6, y + 4, x, h, 32 + d * 29, h + 2);
        spike(bone, x, h, x + d * 2, h - 5, 2);
        spike(leather, 32 + d * 6, y, 32 + d * 11, y - 16, 5);
        line(blood + 4, 32 + d * 6, y, 32 + d * 10, y - 12);
        claw(leather, 32 + d * 5, y + 14, d, 4);
      }
      bulb(leather, 32, y + 4, 10, 13);
      oval(0, 32, y + 7, 6, ready ? 9 : 6);
      for (const d of sides) {
        eye(32 + 4 * d, y - 1);
        spike(bone, 32 + 4 * d, y + 3, 32 + 3 * d, y + 10, 2);
      }
      break;
    }
    case 'hound': {
      const y = ready ? 37 : hit ? 24 : 29 + breathe;
      bulb(veil, 32, 36, 17, 13);
      limb(veil, 3, 33, 33, 49, 23, 52, 12, 49, 6);
      for (const d of sides) {
        const x = 32 + d * 15;
        limb(blood, 4, 32 + 7 * d, y + 4, x + d * 6, 40, x, 49, x + d * 4, 56);
        bulb(veil, x + d * 6, 40, 5, 6);
        claw(bone, x + d * 4, 55, d, 4);
        for (let i = 0; i < 4; i++)
          spike(bone, 32 + d * (7 + i * 3), y + 1 + i * 2, 32 + d * (9 + i * 4), y - 14 + i * 5, 3);
      }
      bulb(blood, 32, y + 4, 16, 13);
      ribs(bone, y + 4);
      for (const d of sides) {
        spike(veil, 32 + d * 8, y - 4, 32 + d * 15, y - 21, 5);
        line(blood + 5, 32 + d * 9, y - 5, 32 + d * 13, y - 17);
      }
      bulb(veil, 32, y - 2, 13, 11);
      const jaw = hit ? 18 : ready ? 9 : 13;
      oval(blood + 3, 32, y + 8, 9, jaw - 5);
      oval(0, 32, y + 8, 8, jaw - 6);
      for (const d of sides) {
        line(bone + 5, 32 + d * 10, y - 6, 32 + d * 2, y - 3);
        line(glare, 32 + d * 9, y - 4, 32 + d * 4, y - 2);
        dot(white, 32 + d * 6, y - 3);
        for (let j = 0; j < 3; j++) {
          const x = 32 + d * (7 - 2 * j);
          spike(bone, x, y + 2, x - d, y + (j === 0 ? 10 : 6), 1);
          line(bone + 5, x, y + jaw, x - d, y + jaw - 3);
        }
      }
      for (const x of [25, 27, 38]) {
        const end = y + jaw + (x % 5) + 4;
        line(blood + 3, x, y + jaw, x, end);
        dot(blood + 5, x, end);
      }
      bulb(bone, 32, y, 5, 3);
      oval(0, 32, y + 1, 4, 2);
      break;
    }
    case 'leech': {
      const y = 28 + lift,
        r = ready ? 19 : hit ? 21 : 16 + breathe;
      for (const d of sides)
        for (let i = 0; i < 3; i++) {
          const x = 32 + d * (16 + i * 5);
          limb(blood, 3, 32, y + 8, x, 41 - i * 11, x + 3 * d, 48 - i * 15, x - d, 58 - i * 25);
          spike(bone, x - d, 58 - i * 25, x - d * 6, 60 - i * 25, 2);
        }
      for (let i = 0; i < 5; i++) bulb(blood, 32 + Math.round(4 * Math.sin(i + lift)), 56 - i * 5, 11 + i, 6);
      bulb(blood, 32, y, r + 2, r + 2);
      oval(0, 32, y, r - 2);
      for (let layer = 0; layer < 3; layer++) {
        const radius = r - 2 - 4 * layer,
          n = 26 - layer * 6;
        ring(blood + 4, 32, y, radius);
        for (let i = 0; i < n; i++) {
          const a = (i * Math.PI * 2) / n + layer + lift * 0.07,
            dx = Math.cos(a),
            dy = Math.sin(a),
            tip = radius - 2 - (i % 3);
          line(bone + 6 - layer, 32 + dx * radius, y + dy * radius, 32 + dx * tip, y + dy * tip);
        }
      }
      for (const d of sides) {
        for (let j = 0; j < 3; j++) {
          const x = 32 + d * (j * 4 + 2);
          const h = y + r - j * 2;
          line(blood + 3, x, h - 1, x + d, h + 2, x + d, h + 4 + (x % 5));
          dot(blood + 5, x + d, h + 4 + (x % 5));
        }
      }
      eye(32, y, glare, 2);
      break;
    }
    case 'skeleton': {
      const y = 14 + lift;
      legs(bone);
      bulb(veil, 32, 38, 10, 6);
      limb(bone, 3, 32, y, 32, 37);
      ribs(bone, y + 11);
      limb(bone, 3, 24, y + 8, 15, 31, 11, ready ? 20 : 36);
      const h = ready ? 21 : hit ? 42 : 36 + breathe;
      const tx = ready ? 21 : hit ? 35 : 5,
        ty = ready ? 1 : hit ? 54 : 7;
      spike(iron, 11, h, tx, ty, 4);
      line(iron + 7, 11, h - 3, tx, ty);
      limb(brass, 2, 5, h - 2, 16, h - 4);
      bulb(bone, 11, h, 4);
      bulb(leather, 47, 35, 12, 15);
      for (let j = -2; j <= 2; j++) line(leather + 2, 47 + j * 4, 26, 47 + j * 4, 44);
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5;
        dot(brass + 6, 47 + Math.cos(a) * 10, 35 + Math.sin(a) * 12);
      }
      bulb(iron, 47, 35, 6);
      skull(32, y, bone, glare, ready ? 3 : 0);
      break;
    }
    case 'wraith': {
      const y = 18 + lift;
      cloak(ice, 20, 13);
      for (const d of sides) {
        const x = 32 + d * 22,
          h = ready ? 15 : hit ? 31 : 39 + breathe * 3;
        limb(ice, 3, 32 + d * 6, y + 6, x - d * 4, 32, x, h);
        claw(ice, x, h, d, 11);
        for (let i = 0; i < 3; i++)
          line(ice + 4, 32 + d * (8 + i * 3), y + 9, x - d * i, 41 + i * 5, x - 6 * d, 54 + i * 4);
      }
      bulb(veil, 32, y + 1, 13, 16);
      bulb(iron, 32, y, 9, 12);
      for (const d of sides) {
        const x = 32 + d * 4;
        oval(0, x, y - 2, 3, 3);
        line(0, x, y, x + d, y + 8);
        line(blood + 3, x + d, y, x + 2 * d, y + 6, x + 2 * d, y + 10 + d * 2);
        dot(frost, x, y - 2);
        line(ice + 4, x + 5 * d, y - 4, x + 7 * d, y + 10, x + 2 * d, y + 22);
      }
      oval(0, 32, y + 7, ready ? 4 : 3, ready ? 9 : 7);
      for (const x of [31, 33]) {
        line(iron + 6, x, y + 1, x, y + 2);
        dot(iron + 4, x, y + (ready ? 15 : 13));
      }
      sparks(frost, 32, 32, 28, 14);
      break;
    }
    case 'cultist': {
      const y = 16 + lift;
      cloak(blood, 19, 18);
      for (const d of sides) {
        const x = 32 + 19 * d,
          h = ready ? 23 : hit ? 32 : 38 + breathe;
        limb(blood, 5, 32 + 7 * d, y + 8, x - d * 3, 32, x, h);
        claw(bone, x, h, d, 4);
        if (d === 1) {
          bulb(dusk, x, h - 7, 6);
          eye(x, h - 7, violet, 3);
          sparks(violet, x, h - 7, 10, 10);
        } else {
          poly(iron + 5, x - 2, h - 3, x - 6, h - 14, x, h - 22, x - 2, h - 13, x + 2, h - 3);
          line(iron + 7, x - 2, h - 3, x - 6, h - 14, x, h - 22);
          line(brass + 5, x - 5, h - 4, x + 5, h - 4);
        }
      }
      poly(blood + 3, 32, y - 12, 21, y - 2, 17, y + 12, 32, 32, 47, y + 12, 42, y - 3);
      poly(0, 32, y - 6, 24, y + 3, 32, y + 13, 40, y + 3);
      for (const d of sides) {
        line(blood + 5, 32, y - 11, 32 + d * 9, y - 2, 32 + d * 12, y + 9);
        line(brass + 5, 32, y - 7, 32 + d * 9, y + 3, 32, y + 15);
        line(glare, 32 + d * 6, y + 1, 32 + d * 2, y + 2);
      }
      chain(32, y + 14, 6);
      break;
    }
    case 'widow': {
      const y = 17 + lift,
        swing = ready ? -5 : hit ? 6 : breathe;
      cloak(veil, 17, 18);
      for (const d of sides) {
        const x = 32 + 17 * d;
        poly(veil + 2, 32, y - 12, x, y + 5, x + 6 * d, 46, x - 6 * d, 33, 32, 41);
        for (let i = 0; i < 4; i++)
          line(veil + 4, 32 + d * (7 + i), y - 4, x + i * d, 29, x + d * (i + 3), 42 + i * 3);
        limb(bone, 2, x - d * 5, 24, x + d * 4, 42, 32 + d * 5, 36 + swing);
        chain(x + d * 4, 42, 5);
      }
      limb(brass, 2, 32, 21, 32 + swing, 35, 31, 47);
      bulb(blood, 32 + swing, 31, 4);
      for (const d of sides) claw(bone, 32 + d * 4, 35 + swing, d, 5);
      ring(brass + 5, 32, y - 12, 4);
      bulb(brass, 32, y, 10, 11);
      poly(brass + 3, 23, y - 2, 41, y - 2, 45, y + 7, 19, y + 7);
      for (let i = -8; i <= 8; i++) line(brass + (i < 0 ? 5 : 2), 32 + i, y - 4, 32 + Math.round(i * 1.4), y + 7);
      line(brass + 7, 27, y - 6, 25, y + 5);
      oval(brass + 5, 32, y + 8, 15, 4);
      oval(0, 32, y + 9, 13, 3);
      for (let i = -9; i <= 9; i += 3) line(bone + 5, 32 + i, y + 8, 32 + i, y + 9 + (i % 2));
      eye(32, y + 1, glare, 2);
      if (ready)
        for (const d of sides)
          for (let i = 0; i < 3; i++) line(flame, 32 + d * (18 + i * 4), y + 8, 32 + d * (20 + i * 4), y + 3);
      break;
    }
    case 'sporeling': {
      const y = 19 + lift;
      for (const d of sides) {
        const x = 32 + d * 11;
        limb(moss, 4, 32, 37, x, 46, x + d * 2, 58);
        claw(moss, x + d * 2, 56, d, 3);
        limb(moss, 2, 32, y + 4, x + d * 6, 32, x + d * 11, 38 + lift * 2);
        claw(moss, x + d * 11, 38 + lift * 2, d);
        for (let i = 0; i < 3; i++) bulb(dusk, x + d * (5 + i * 3), 31 + i * 3, 5 - i);
      }
      bulb(moss, 32, 34, 10, 13);
      ribs(moss, 29);
      bulb(dusk, 32, y, 21, 14);
      oval(veil + 1, 32, y + 5, 24, 6);
      for (let i = -7; i <= 7; i++) line(bone + 4, 32 + i * 3, y + 4, 32 + i, y + 9);
      for (let i = 0; i < 12; i++) bulb(bone, 14 + i * 3, y - 2 - Math.floor(grain(i, 5) * 7), (i % 3) + 1);
      eye(32, y + 9, violet, 5);
      oval(0, 32, y + 9, 1, 4);
      sparks(moss + 7, 32, 28, 29, ready ? 48 : 20);
      break;
    }
    case 'mimic': {
      const y = ready ? 13 : hit ? 32 : 22 + breathe * 2;
      for (const d of sides) {
        limb(leather, 4, 32 + 15 * d, 42, 32 + 25 * d, 42, 32 + d * 27, 52);
        claw(bone, 32 + d * 26, 54, d, 4);
      }
      poly(0, 11, y, 53, y, 53, 55, 11, 55);
      for (let x = 12; x < 53; x += 4) {
        spike(bone, x, 46, x + 1, 40 - (x % 3), 2);
        spike(bone, x, y + 1, x + 2, y + 9 + (x % 3), 2);
      }

      for (const h of [y, 53]) {
        poly(leather + 3, 11, h - 10, 53, h - 10, 55, h, 9, h);
        for (let i = 0; i < 3; i++) line(leather + 2, 12, h - i * 3 - 1, 52, h - i * 3 - 1);
        line(brass + 5, 10, h, 54, h);
        for (const x of [15, 48]) {
          limb(brass, 2, x, h - 10, x, h);
          dot(brass + 7, x, h - 6);
        }
      }
      limb(blood, 3, 30, 41, 34, 50, 43, 56, 52, 56, 56, 48 + lift);
      line(blood + 5, 30, 41, 35, 49, 43, 54);
      for (const d of sides) eye(32 + d * 9, y - 4, glare, 2);
      bulb(brass, 32, y, 4, 5);
      oval(0, 32, y, 1, 2);
      break;
    }
    case 'golem':
    case 'warden':
    case 'automaton': {
      const stone = kind === 'golem',
        machine = kind === 'automaton';
      const m = stone ? moss : machine ? brass : iron,
        y = 16 + lift;
      const core = stone ? frost : rage ? white : flame;
      legs(m, true);
      if (!stone)
        for (const d of sides) {
          const x = 32 + d * 16;
          if (machine) {
            limb(iron, 4, x, 26, x, 10);
            for (let j = 0; j < 3; j++) bulb(rage ? blood : veil, x + d * j, 8 - 3 * j + breathe, 4 - j);
          } else {
            spike(brass, x, y + 9, x + d * 6, y - 9, 4);
            if (rage) spike(blood, x - d * 4, y + 6, x - d * 3, 1, 4);
          }
        }
      bulb(m, 32, y + 14, 17, 16);
      for (let i = 0; i < 4; i++) {
        const h = y + 12 + i * 4;
        poly(m + 2, 18 + i, h, 32, h + 3, 46 - i, h, 43 - i, h + 5, 32, h + 8, 21 + i, h + 5);
        line(m + 5, 18 + i, h, 32, h + 4, 46 - i, h);
        dot(brass + 6, 22 + i, h + 3);
        dot(brass + 6, 42 - i, h + 3);
      }
      for (const d of sides) {
        const x = 32 + d * 19,
          h = ready ? 24 : hit ? 35 : 43 + breathe;
        limb(m, 7, x - d * 4, y + 9, x + d * 3, 31, x + d * 2, h);
        if (stone) {
          poly(m + 3, x - 7, y, x + 6, y - 3, x + 9, y + 8, x, y + 14, x - 9, y + 10);
          line(m + 6, x - 7, y + 1, x + 6, y - 2, x + 9, y + 8);
          line(0, x, y, x - 3, y + 6, x + 3, y + 7, x + 2, y + 12);
          bulb(iron, x + d * 2, h, 9, 10);
          for (let i = -1; i <= 1; i++) bulb(m, x + d * 2 + i * 5, h + 3, 3, 5);
        } else {
          bulb(m, x, y + 8, 10, 9);
          for (let i = -1; i <= 1; i++) {
            if (!machine) spike(iron, x + d * i * 5, y + 5, x + d * (i * 6 + 5), y - 3 + i * 2, 2);
            dot(brass + 7, x + i * 5, y + 11);
          }
          if (machine) {
            const r = ready ? 10 : 9;
            bulb(iron, x + d * 2, h, r);
            ring(brass + 5, x + d * 2, h, r - 2);
            oval(0, x + d * 2, h, r - 4);
            ring(ready ? flame : rage ? ember : blood + 3, x + d * 2, h, 4);
            if (ready || hit) eye(x + d * 2, h, core, hit ? 5 : 2);
          } else if (d === 1) {
            bulb(iron, x, h, 7, 8);
            chain(x, h + 3, 5);
            spike(brass, x, h + 12, x, h + 19, 3);
          } else {
            const blade = ready ? 7 : hit ? 45 : h - 16;
            limb(leather, 2, x, h + 6, x, blade);
            poly(iron + 4, 2, blade, 17, blade - 2, 16, blade + 10, 5, blade + 15, 2, blade + 12);
            line(iron + 7, 2, blade, 2, blade + 12, 5, blade + 15, 16, blade + 10);
            for (let i = 0; i < 5; i++)
              line(blood + 4, 4 + i * 2, blade + 11 - i, 4 + i * 2, blade + 14 - i + (i % 3));
            line(iron + 6, 3, blade + 3, 12, blade);
            line(iron + 2, 10, blade + 7, 13, blade + 5, 12, blade + 3, 16, blade);
            line(blood + 3, 5, blade + 13, 5, blade + 18);
            oval(0, 6, blade + 4, 2);
            bulb(iron, x, h, 5);
          }
        }
      }
      if (machine) {
        for (let i = 0; i < 12; i++) {
          const a = (i * Math.PI) / 6 + lift / 5;
          bulb(brass, 32 + Math.round(10 * Math.sin(a)), y + 16 + Math.round(10 * Math.cos(a)), 3);
        }
        bulb(iron, 32, y + 16, 10);
        oval(blood + 4, 32, y + 16, 8);
        oval(core, 32, y + 16, 6);
        for (let i = -2; i <= 2; i++) line(0, 32 + i * 3, y + 10, 32 + i * 3, y + 22);
      }
      bulb(m, 32, y, stone ? 10 : 11, 10);
      if (stone) {
        line(0, 29, y - 9, 33, y - 5, 30, y - 1, 34, y + 4, 33, y + 9);
        line(core, 32, y + 13, 28, y + 17, 32, y + 21, 36, y + 17, 32, y + 13);
      } else {
        for (let i = -3; i <= 3; i++) line(0, 32 + i * 2, y + 2, 32 + i * 2, y + 8 - Math.abs(i));
        line(brass + 5, 32, y - 9, 32, y - 2);
      }
      if (machine) {
        // Riveted copper faceplate and exhaust manifold.
        for (const d of sides) {
          limb(iron, 2, 32 + 7 * d, y + 4, 32 + 11 * d, y + 8, 32 + 15 * d, y + 5);
          for (let j = 0; j < 3; j++) dot(brass + 7, 32 + d * (3 + j * 2), y - 6 + j);
        }
        oval(0, 32, y, 9, 4);
        eye(32, y, core, 3);
        line(0, 32, y - 2, 32, y + 2);
      } else {
        poly(0, 23, y - 2, 32, y, 41, y - 2, 39, y + 2, 32, y + 4, 25, y + 2);
      }
      for (const d of sides) {
        if (!machine) {
          line(core, 32 + d * 7, y, 32 + d * 2, y + 2);
          dot(white, 32 + d * 5, y + 1);
        }
        if (rage) {
          line(ember, 32 + d * 6, y - 1, 32 + d * 4, y - 5, 32 + d * 8, y - 8);
          line(ember, 32 + d * 11, y + 15, 32 + d * 7, y + 19, 32 + d * 10, y + 22, 32 + d * 4, y + 27);
        }
      }
      if (rage) sparks(ember, 32, 31, 29, 38);
      break;
    }
    case 'king': {
      const y = 19 + lift;
      cloak(blood, y, 23);
      for (const d of sides) {
        const x = 32 + 16 * d;
        limb(blood, 6, x - d * 5, y + 8, x + d * 5, 35, x + d * 4, 44 + lift * 3);
        for (let i = 0; i < 4; i++) {
          const a = 32 + d * (6 + i * 4),
            h = y + 10 - i;
          bulb(bone, a, h, 5, 5);
          dot(0, a - 1, h);
          dot(0, a + 1, h);
          line(0, a - 1, h + 2, a + 1, h + 2);
        }
        if (rage) {
          limb(bone, 2, 32 + 7 * d, y, x, 12, x + 5 * d, 4);
          for (let i = 0; i < 3; i++) spike(bone, x + i * d, 12 - 2 * i, x + d * (10 - i * 5), 9 - 4 * i, 2);
        }
      }
      ribs(bone, y + 14);
      for (const d of sides) line(brass + 5, 32 + d * 16, y + 11, 32, y + 26, 32 + d * 3, 55);
      limb(brass, 2, 10, 60, 10, 16 + lift);
      skull(10, 14 + lift, bone, glare, 1);
      claw(bone, 10, 40 + lift * 2, -1);
      claw(bone, 53, 42 + lift * 3, 1, 8);
      if (ready || rage) {
        eye(53, 32 + lift * 3, glare, 4);
        sparks(flame, 53, 32 + lift * 3, 10, 14);
      }
      skull(32, y, bone, glare, rage ? 5 : 2);
      for (let i = -2; i <= 2; i++) spike(brass, 32 + 4 * i, y - 5, 32 + 6 * i, y - 14 + Math.abs(i % 2) * 4, 3);
      line(brass + 6, 23, y - 5, 32, y - 3, 41, y - 5);
      eye(32, y - 5, glare);
      break;
    }
    case 'sentinel': {
      const y = 15 + lift;
      legs(ice);
      for (const d of sides) {
        for (let i = 0; i < 5; i++) {
          const x = 32 + d * (6 + i * 3);
          spike(ice, x, y + 14, x + d * (4 + i * 2), y - 12 + i * 5, 4);
          if (rage) spike(ice, x, y + 10, x + d * 9, 51 - i * 4, 3);
        }
        limb(ice, 4, 32 + d * 10, y + 9, 32 + d * 19, 32, 32 + d * 17, 41 + lift * 2);
        claw(ice, 32 + d * 17, 41 + lift * 2, d);
      }
      bulb(veil, 32, y + 14, 12, 15);
      ribs(ice, y + 11);
      for (const d of sides) {
        spike(ice, 32 + 6 * d, y + 20, 32 + d * 13, 56, 5);
        spike(ice, 32 + d * 5, y, 32 + d * 8, 1, 4);
      }
      skull(32, y, ice, frost, 2);
      if (rage) {
        line(frost, 30, y - 6, 33, y - 2, 31, y + 1, 34, y + 4, 31, y + 9, 35, y + 15, 32, y + 22);
        eye(32, y + 16, frost, 3);
        sparks(frost, 32, 31, 31, 45);
      }
      const h = ready ? 19 : hit ? 34 : 26 + breathe;
      limb(iron, 2, 55, 55 + lift, 13, h);
      spike(ice, 14, h, 1, h - 16, 6);
      line(frost, 2, h - 15, 14, h);
      limb(ice, 2, 9, h + 5, 19, h - 5);
      bulb(ice, 18, h + 4, 4);
      break;
    }
    case 'archon': {
      const y = 22 + lift;
      ring(brass + 4, 32, y, 18);
      ring(brass + 6, 32, y, 16);
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6 + lift / 10;
        const x = 32 + Math.cos(a) * 17,
          h = y + Math.sin(a) * 17;
        if (rage) eye(x, h, violet);
        else dot(white, x, h);
      }
      cloak(dusk, 26, 11);
      for (const d of sides) {
        const x = 32 + 25 * d;
        for (let i = 0; i < 6; i++) {
          const h = 7 + i * 7 + lift * 2;
          spike(dusk, 32 + d * 9, y + 10, x + d * (5 - (i % 2) * 4), h, 6);
          if (rage || i % 2 === 1) eye(x - d * 4, h + Math.round((y + 10 - h) / 3), rage ? glare : violet);
        }
        for (let i = 0; i < 2; i++) {
          const a = 32 + d * (24 - i * 10),
            h = 35 + i * 12 + lift * 3;
          limb(veil, 3, 32 + d * 6, y + 7, a - d * 3, 34, a, h);
          claw(bone, a, h, d, 9 - i);
        }
        spike(bone, 32 + d * 8, y - 3, 32 + d * 11, y - 18, 4);
      }
      bulb(veil, 32, y, 14, 14);
      for (const d of sides)
        for (let i = 0; i < 4; i++) {
          const x = 32 + d * (3 + i * 3);
          line(dusk + 5, x, y + 4, x + d, y + 13 - i, x - d * 2, y + 18 - i);
        }
      const slit = ready || rage ? 9 : 6 - breathe;
      oval(0, 32, y, 13, slit + 2);
      oval(bone + 6, 32, y, 11, slit);
      for (const d of sides) {
        line(blood + 3, 32 + 10 * d, y - 2, 32 + 8 * d, y, 32 + 6 * d, y - 1);
        line(blood + 4, 32 + 9 * d, y + 3, 32 + 7 * d, y + 2, 32 + 7 * d, y + 5);
        line(blood + 3, 32 + 8 * d, y + 5, 32 + 9 * d, y + 10, 32 + 9 * d, y + 16 + d);
      }
      oval(rage ? blood + 5 : dusk + 5, 32, y, 6, slit);
      oval(0, 32, y, 2, slit);
      dot(white, 29, y - 2);
      dot(white, 28, y - 2);
      if (rage) eye(32, y + 16, violet, 3);
      sparks(violet, 32, 31, 31, 26);
      break;
    }
  }
  return data;
}
