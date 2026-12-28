import { PALETTES, type WeaponKind } from './types';
import type { Sprite } from './textures';

// Reserve the first four palette indices for text and the next 28 for metal,
// leather, fire and gems. The remaining seven ramps shade surfaces in the world.
export const candlelight: number[][] = [
  ...PALETTES.crypt.colors,
  [21, 23, 26],
  [39, 40, 42],
  [64, 69, 69],
  [94, 100, 95],
  [129, 141, 133],
  [170, 183, 169],
  [210, 219, 193],
  [255, 249, 218],
  [35, 21, 19],
  [67, 41, 29],
  [111, 70, 40],
  [165, 112, 55],
  [217, 166, 88],
  [255, 222, 151],
  [48, 14, 16],
  [108, 24, 19],
  [183, 46, 24],
  [249, 92, 32],
  [255, 156, 56],
  [255, 232, 151],
  [45, 91, 105],
  [83, 172, 192],
  [173, 247, 242],
  [66, 46, 83],
  [147, 93, 167],
  [244, 175, 249],
  [255, 190, 109],
  [255, 252, 207],
];
for (const [r, g, b] of [
  [154, 173, 160],
  [186, 172, 136],
  [221, 160, 96],
  [255, 139, 47],
  [138, 158, 95],
  [178, 46, 27],
  [104, 148, 177],
]) {
  for (let i = 0; i < 32; i++) {
    const value = (i / 31) ** 1.34;
    candlelight.push([6 + r * value, 8 + g * value, 10 + b * value]);
  }
}

export function surface(raw: number, light: number, warmth: number, x: number, y: number, material = 0) {
  const ramp = material || Math.min(3, Math.floor(warmth * 6));
  const value = Math.round(1 + raw * light * 9 + ((x ^ y) & 1) * 1.3);
  return 32 + ramp * 32 + Math.max(0, Math.min(31, value));
}

// Hash in texture space so scratches stay fixed while the camera turns.
export function grain(x: number, y: number) {
  const n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  return (Math.imul(n ^ (n >>> 13), 1274126177) >>> 24) / 256;
}

const cache = new Map<string, Sprite>();
function sprite(key: string, size: number, paint: (x: number, y: number) => number) {
  let result = cache.get(key);
  if (!result) {
    const data = new Int8Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) data[y * size + x] = paint(x, y);
    result = { w: size, h: size, data };
    cache.set(key, result);
  }
  return result;
}

export function buckler(dents = 0) {
  return sprite('shield' + dents, 48, (x, y) => {
    const u = (x - 24) * 1.16,
      v = y - 24,
      r = Math.hypot(u, v);
    const shade = (u + v) / Math.max(1, r);
    const n = grain(x, y);
    if (r >= 24) return -1;
    if (dents >= 1 && Math.abs(u-8+v*0.18)<1.2 && v < -7) return 4;
    if (dents >= 2 && Math.abs(u+11-v*0.34)<1 && v < 9) return 0;
    if (dents >= 3 && Math.abs(u+v-2)<1 && v < 4) return 5;
    if (r > 23 || Math.abs(r - 19) < 0.9 || Math.abs(r - 8) < 1) return 0;
    if (r > 20 || r < 8) {
      const edge = r > 22 || (r < 7 && r > 6);
      return Math.min(11, Math.max(4, Math.round(7 - shade * 1.7 + n * 1.4 + (edge ? 1 : -1))));
    }
    if (Math.abs(r - 16) < 1.7 && Math.abs(Math.sin(Math.atan2(v, u) * 6)) < 0.47) return n > 0.4 ? 16 : 13;
    if (Math.abs(u) < 2 || Math.abs(v) < 2) return n < 0.4 ? 13 : 15;
    return x % 6 === 0 ? 4 : 12 + Math.floor(n * 1.6 + grain(x, 12) * 1.6);
  });
}

export function heldWeapon(id: WeaponKind) {
  const pole = ['axe', 'frostaxe', 'mace', 'staff', 'spear'].includes(id);
  const gem = id === 'frostaxe' ? 26 : id === 'voidblade' ? 29 : id === 'sunblade' ? 23 : 21;
  const length = id === 'knife' ? 31 : id === 'greatsword' ? 58 : 54;
  const width = id === 'greatsword' ? 6 : id === 'cleaver' ? 7 : id === 'knife' ? 2.7 : 4;
  return sprite(id, 72, (x, y) => {
    // Local coordinates along the blade, relative to the crossguard.
    const t = (47 - x) * 0.6 + (49 - y) * 0.8;
    const u = (x - 47) * 0.8 - (y - 49) * 0.6;
    const d = Math.abs(u);
    const n = grain(x, y);
    const worn = n < 0.11 ? -2 : n > 0.89 ? 1 : 0;
    const bronze = Math.max(12, Math.min(17, Math.round(15 - u * 0.09 + worn)));
    // Articulated gauntlet and leather wraps.
    if (t < -6 && d < 9 + (t < -18 ? 3 : 0)) {
      const rib = Math.floor(-t + u * 0.22) % 5;
      if ((d > 7.5 && t > -18) || rib === 0) return 0;
      return Math.max(4, Math.min(11, Math.round((rib === 1 ? 9 : 6) - u * 0.32 + worn)));
    }
    if (pole) {
      const h = t - 39;
      const steel = Math.max(4, Math.min(11, Math.floor(8 - u * 0.23 + worn)));
      if (id === 'staff') {
        const r = Math.hypot(u, h);
        if (r < 5) return r < 2 ? 31 : gem - (n < 0.6 ? 1 : 2);
        if (r < 10 && r > 6 && (h < 0 || d > 4)) return r > 9 ? 0 : bronze;
      } else if (id === 'mace') {
        const limit = 10 + 3 * Math.cos(6 * Math.atan2(h, u));
        if (Math.hypot(u, h) < limit) return Math.abs(u) % 4 < 1 ? 4 : steel;
      } else if (id === 'spear') {
        if (Math.abs(h) / 18 + d / 6 < 1) return d < 1 ? bronze : steel;
      } else {
        const edge = 17 - h * h * 0.022;
        if (d < edge && Math.abs(h) < 5 + d * 0.52 && (u < 0 || id === 'frostaxe' || d < 7))
          return d > edge - 2 ? (id === 'frostaxe' ? 26 : 11) : d > edge - 4 ? 5 : steel;
      }
      if (t < 39 && d < 3.6)
        return d > 2.6 ? 0 : t > 25 || Math.floor(t) % 9 === 0 ? bronze : Math.round(13.5 - u * 0.5);
      return -1;
    }
    const setting = Math.abs(t) + d;
    if (setting < 7) return setting < 3 ? gem - (u > 0 ? 2 : 0) : setting < 4 ? 12 : setting < 6 ? bronze : 0;
    const guard = t + 1 - 0.025 * d * d;
    if (d < 19 && Math.abs(guard) < (d > 15 ? 3 : 2.5)) {
      return Math.abs(guard) > 2 ? 0 : guard > 1 ? 17 : guard < -1 ? 12 : bronze;
    }
    if (t < 0) return d < 3 ? 13 + (Math.floor(-t) % 3) : -1;
    const tip = length - t;
    const edge = id === 'cleaver' ? width : Math.min(width, tip * 0.34);
    if (tip < 0 || d > edge + 0.75) return -1;
    if (d > edge || (n < 0.07 && d > edge - 1)) return 0;
    if (d > edge - 1) return u < 0 ? 11 : 8;
    if (u < -0.8 && (id === 'bloodfang' || (t > 27 && t < 35)) && n < 0.32) return n < 0.1 ? 19 : 18;
    if (d < 0.85 && t > 7 && tip > 13) return Math.floor(t) % 8 === 0 ? gem : id === 'voidblade' ? 27 : 5;
    if (t > 8 && t < 20 && Math.abs(d - 1.8) < 0.6 && Math.floor(t) % 4 < 2) return 16;
    const glint = (t + u * 0.8) % 17 < 3 ? 2 : 0;
    return Math.max(4, Math.min(11, (u < 0 ? 9 : 6) + glint + worn));
  });
}

// Rotate around the grip so a strike returns to the same resting hand.
// Inverse sampling avoids holes along a one-pixel edge when the blade turns.
export function drawWeapon(
  fb: Uint8Array, width: number, height: number, id: WeaponKind,
  handX: number, handY: number, angle: number, scale: number, bloody: boolean,
) {
  const blade = heldWeapon(id);
  const cos = Math.cos(angle) / scale, sin = Math.sin(angle) / scale;
  const radius = Math.ceil(70 * scale);
  const left = Math.max(0, Math.floor(handX-radius));
  const right = Math.min(width,Math.ceil(handX+radius));
  for (let y=Math.max(0,Math.floor(handY-radius)); y<height; y++) {
    for (let x=left; x<right; x++) {
      const dx=x-handX, dy=y-handY;
      const u=Math.round(47+dx*cos+dy*sin);
      const v=Math.round(49-dx*sin+dy*cos);
      if(u<0 || u>=blade.w || v<0 || v>=blade.h) continue;
      let c=blade.data[v*blade.w+u];
      if(c<0) continue;
      if(bloody && c>=5 && c<11 && v<35 && grain(u,v)>0.48+v*0.012) c=grain(v,u)>0.62?20:19;
      fb[y*width+x]=c;
    }
  }
}
