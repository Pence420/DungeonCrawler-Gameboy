import type { Sprite } from './textures';
import { isWeapon, type Item } from './inventory';
import type { WeaponKind } from './types';

// Palette-index sprites. Draw the silhouette last so highlights stay legible
// against the pale stone as well as in a dark corridor.
function art(size: number, paint: (stamp: (x: number, y: number, rows: string) => void) => void): Sprite {
  const data = new Int8Array(size * size).fill(-1);
  paint((x, y, rows) =>
    rows.split('/').forEach((row, j) =>
      [...row].forEach((c, i) => {
        if (c !== '.' && x + i >= 0 && x + i < size && y + j >= 0 && y + j < size)
          data[(j + y) * size + i + x] = Number(c);
      }),
    ),
  );
  for (let i = 0; i < data.length; i++)
    if (data[i] > 0) {
      for (const n of [i - 1, i + 1, i - size, i + size])
        if (data[n] === -1 && Math.abs((n % size) - (i % size)) <= 1) data[n] = 0;
    }
  return { w: size, h: size, data };
}
const glyphs: Partial<Record<Item, string>> = {
  broth: '..3..2/...3..3/..2..2/33333333/32212221/23111112/.233112/..2111/..2222',
  bile: '...22/...31/...21/..3221/.322331/.332321/23333221/13222211/.211111',
  rivet: '..2222/.331132/31....21/21....11/31....32/21....11/.321132/..2111',
  spur: '23....32/.32..31/..2332/.32..21/31....21/31....21/.21..12/..2222',
  bell: '2......2/.2....2/..2332/..3221/.321111/.321121/33222221/..1331/...11',
  chalice: '2......2/.2....2/33333333/32111121/.321121/..2331/...31/..2311/.332221',
  potion: '...222/...311/...232/..21112/.3211121/.3123331/.3223221/.2123211/..21111',
  tonic: '..3333/..2111/...21/...32/..3121/.322231/32111121/33222221/21111111',
  salt: '..2112/.323321/..2121/.321112/32133321/31212121/21133311/.211111',
  mystery: '...331/...212/..32221/.3113311/32121131/31112311/21111121/.221311/.111111',
  reed: '..2332/.321112/32....21/31....11/21....12/12....23/.122233/..1122',
  thorn: '1..22..1/.123321/..2112/.21..12/31....12/21....11/.21..12/..2222',
  opal: '2......2/.2....2/..2112/...33/..3231/.323211/.232111/..2111/...11',
  wisp: '2......2/.1....1/..1111/...23/..23.3/.231.2/.321..1/..3212/...11',
  buckler: '..2322/.321112/32123212/31132311/21232211/.211112/..2111',
  tower: '33333332/23122121/21322311/21133111/21233211/21211211/.211111/..2111/...11',
  dagger: '...3...3/..32..32/.32..32/132.132/.21..21/22122212/.11..11/.21..21',
  grimoire: '..222222/.3333321/32111121/31233121/31223121/31111121/32222221/2333332/1111111',
  torchblade: '....3/...32/..3213/.32321/.2331/..21/13332/..21/..11',
  tunic: '22....22/32322321/32111121/..2111/..2111/..3221/..2111/.221111',
  leather: '32....23/23211232/32122121/..2121/..2211/..1121/..3331/..2111',
  ironplate: '232..232/33322332/21233211/.321121/.232231/.211111/.222221/.111111',
  shadowcloak: '...22/..3211/.320011/.221111/.212111/21212111/21211211/21.12.11',
  dragonscale: '3......3/233..332/32133121/13122131/.231231/.123121/.232231/.121211',
  fang: '..33222/.321112/..32111/...3221/...321/...32/..32/.21',
  lantern: '...22/..2..2/.332222/..2111/..2331/..2321/..2111/.332222',
  compass: '..2222/.31..13/21..3312/21.33111/21132112/21.21.12/.31..12/..2211',
  aegis_rune: '3..22..3/.231132/.213312/..2332/.231132/2..32..2/...11',
  ember_ring: '....2/...23/..2312/..3321/.221112/21....21/21....12/.233332/..1111',
};
const heads: Partial<Record<WeaponKind, string>> = {
  mace: '...32..2/..332211/.32213221/3323213211/211232121/..2132211/.3212112/..2111',
  axe: '....23321/...332211/.22321121/..32111/.2311.1/3321..1/32111/321/21',
  frostaxe: '..3...3.3/...323232/.23323211/..321111/.332312.2/3212111/321...21/21.2...1/3',
  staff: '...3..21/..232..1/1.333.21/2133212/.21112/..2321/...121/....32',
  spear: '33/332/2322/.2321/..2112/...12/...2.1',
};
function forge(id: WeaponKind) {
  return art(24, (stamp) => {
    const pole = heads[id];
    const wide = id === 'greatsword' || id === 'cleaver';
    const start = id === 'knife' ? 6 : 2;
    for (let n = start; n <= 19; n++) {
      if (pole) stamp(n - 1, n, '321');
      else if (n <= 15) {
        const row = wide ? '3322111' : '33211';
        const bevel = id === 'cleaver' ? 0 : Math.max(0, Math.floor(row.length / 2) - (n - start));
        stamp(n - Math.floor(row.length / 2) + bevel, n, row.slice(bevel, row.length - bevel));
        if (n > start + 2 && n < 14) {
          stamp(n, n, id === 'voidblade' ? '0' : id === 'sunblade' ? '3' : wide ? '1' : '2');
          if (n % 4 === 0) stamp(n + 1, n, id === 'bloodfang' ? '0' : '3');
        }
      }
    }
    if (pole) stamp(1, 1, pole);
    else {
      for (let t = -5; t <= 5; t++) stamp(14 + t, 15 - t, '321/211');
      stamp(13, 13, '..32/.3231/321231/213211/.2111/..11');
      stamp(8, 19, '332/21');
      stamp(19, 8, '32/21');
    }
    stamp(16, 16, '...221/..32112/.3211311/32113121/21132111/12121122/.1112221/..211111');
    if (id === 'bloodfang') stamp(6, 9, '21/.1/.1');
  });
}
const icons = new Map<Item, Sprite>();
const blades = new Map<WeaponKind, Sprite>();
export function weaponArt(id: WeaponKind) {
  if (!blades.has(id)) blades.set(id, forge(id));
  return blades.get(id)!;
}
export function icon(id: Item) {
  if (!icons.has(id))
    icons.set(
      id,
      art(12, (stamp) => {
        if (id === 'axe' || id === 'frostaxe') {
          stamp(1,1,'..2321/.33221/33221/32121/21..21/.....21/......21/.......21/........21/.........2');
          if (id === 'frostaxe') stamp(6,1,'3/23/123/.123/..23/...3');
        } else if (isWeapon(id)) {
          const blade = weaponArt(id);
          for (let y = 1; y < 11; y++)
            for (let x = 1; x < 11; x++) {
              const v = blade.data[2 * y * 24 + 2 * x];
              if (v >= 1) stamp(x, y, String(v));
            }
          stamp(8, 8, '21/.21/..3');
        } else stamp(2, 1, glyphs[id]!);
      }),
    );
  return icons.get(id)!;
}
