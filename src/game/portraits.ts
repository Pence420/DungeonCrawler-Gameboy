import type { HeroClassId, PlayerState } from './types';
import type { Sprite } from './textures';

export const PORTRAIT_SIZE = 26;
type Mood = PlayerState['mood'];

// Hand-pixelled busts. A dot leaves the background visible. Each swatch
// carries a separate value for the four-shade palettes so folds stay legible.
const ink: Record<string, [number, number]> = {
  '#': [0, 0], a: [4, 0], b: [5, 1], c: [6, 1], d: [7, 1],
  e: [8, 2], f: [9, 2], g: [10, 3], W: [11, 3],
  k: [12, 0], n: [13, 1], t: [14, 1], s: [15, 2], h: [16, 2], H: [17, 3],
  r: [18, 0], R: [19, 1], F: [20, 1], o: [21, 2], y: [22, 2], Y: [23, 3],
  u: [24, 1], v: [25, 2], V: [26, 3],
};

const faces: Record<HeroClassId, string[]> = {
  knight: [
    '........###rRFFFFRr##.....',
    '.....##rrRFFooRrrrRFFR#...',
    '....#RFFFRr#hHht##rrRFFr..',
    '...#RFr##bcchHtbbb##.rrR#.',
    '..#Rr.#dfgfehHtccdba#..rR#',
    '..r#.#eggfedhHtcbcdba#.r#.',
    '.#r.#dggfeechtndbbcba#..#.',
    '.#..#fgfeecdhtncbaabbc#...',
    '...#egfeddcsHHhtbaabcb#...',
    '...#cbbccctHshHhk###ab#...',
    '...#Hhhtnnkefdc#nthhht#...',
    '...#dk#####fgdc######c#...',
    '...#c#knnnkeWdc#nnnk#b#...',
    '...#df#hhstfgdcsttn#cb#...',
    '...#dg#sshsgWectstn#cb#...',
    '...#efc#ttnkdakntnk#dc#...',
    '...#cfc#nkttnnttkk#bca#...',
    '...#bdba#k#####kna#bc##...',
    '..##accb#kthhhstk#bcba##..',
    '.#cr#abca#nknnkk#acba#rc#.',
    '##drr#abca#knnk#acba#rRdd#',
    '#egcRr#bbbbaaaabbb##rRcefe',
    'gfcbrRRr##cdeedc##rRRrcbfd',
    'edba#rRFFr#######rRFr#abcg',
    'cc#dca#rRRRshHhtRRr#acd#bb',
    'aa#abcba#rrthHhnrr#abca#aa',
  ],
  pyro: [
    '..............o#.....r....',
    '.....o......#oy#....Ro....',
    '....#o.....#oYyr..#Ryo#...',
    '....Ryo#..RoyyF#.#oyyR#...',
    '..#.oyyR#oyYyoFRRoyYoR#o..',
    '.#o#RyYooyYYoFRRoYyoFRRo#.',
    '.#yoFoyYYyyoFRoyyyoFRRFy#.',
    '.#oyFoyYoFRntnRooFRRRFyo#.',
    '..RyoyyoRnthYhtnRRrRoyoR#.',
    '.#oFoyoRnthyoYhtnrRFyyRr#.',
    '.#RFyoRnsthhYhsttnrFooRr#.',
    '.#RyoRntsshshtssttnRoFrr#.',
    '.#RoyRnssstshsttttnrFRrR#.',
    '..RyoRnthsnhhstsntnrRrrr#.',
    '.#RoRkntshhHhstsstnrRrkR#.',
    '.#RRh#nstshhsntstnnrR#h#..',
    '..r#H#nntstnkknttnn#r#H#..',
    '.#r#h#rnttsssttttnr#r#h#..',
    '.r#tyh#rntnkkkntnr#rrtyh#.',
    '##r#h#rr#ntssstnk#rrr#h#r#',
    'oRr###rRr#ntttnk#rRrr##rFo',
    'FoFRrr##rnk###knr##rrRFooR',
    'rRFyoFRrknnntnnnkrRFoyyFRr',
    '#rrRFoFFRrthHhtrRFooFRrr##',
    'tnk#rrrRFntYoytnFRrr#kkntt',
    'hhtnnkk#rRshYhsRr#kkntthhh',
  ],
  rogue: [
    '...........####...........',
    '.........#uvvuu##.........',
    '.......#uVvuuucaa##.......',
    '......#vVvuuucbaaaa#......',
    '.....#vvuucuuubaabbc#.....',
    '....#uvuuuubbuuuaaaac#....',
    '...#uvuuuu#####uucaaab#...',
    '...#vuuu#fgfdba##ucaba#...',
    '..#uvuu#ggfcfebaa#ucaba#..',
    '..#vuu#efdcebdbbba#ubaa#..',
    '..#uu#dbstgcttnnnba#uca#..',
    '.#vu#dntstfstttttnna#uca#.',
    '.#uu#cntststssstttnk#uca#.',
    '.#uc#btssthssntstntk#bca#.',
    '.#ub#nsshhshtntsttnk#aca#.',
    '.#uc#untstsnkknttnu#bba#..',
    '.#ub#uuvuuubbbbuuuc#aba#..',
    '.#cb#buuvvvuuuuucb#aba#...',
    '.#bb#abuucbbaaccc#aba#....',
    '.#ba##abuuuuucbb#abcb##...',
    '##b#c##abbbbaaa#bcduucb##.',
    'ubb#ucb##aaaa##bcuuucbaac#',
    'cua#uuucb####bcuuvucbaaabu',
    'ucab#uuvvuuuuuvvucb#thtnab',
    'cabaa#cbbuuuuucbb#nthHhtna',
    'baa#ba##ccbbbba##ntthtnaba',
  ],
};

// The brows, eyes and mouth share anchors, but the helmet, veil and hair
// stay on the character through every hit, block and recovery.
const cache = new Map<string, Sprite>();
export function portrait(hero: HeroClassId, mood: Mood, lit: boolean, blink = false): Sprite {
  const key = hero + mood + Number(lit) + Number(blink);
  const existing = cache.get(key);
  if (existing) return existing;
  const n = PORTRAIT_SIZE;
  const data = new Int8Array(n * n).fill(-1);
  function stamp(x: number, y: number, row: string) {
    for (let i = 0; i < row.length; i++) {
      if (row[i] !== '.') data[y * n + x + i] = ink[row[i]][lit ? 0 : 1];
    }
  }
  faces[hero].forEach((row, y) => stamp(0, y, row));
  const pain = mood === 'hit';
  const low = mood === 'low';
  const guard = mood === 'guard';
  const grin = mood === 'grin';
  const knight = hero === 'knight';
  const pyro = hero === 'pyro';
  const eyes = pyro ? 'oWY#' : knight ? '#gV#' : 'nWh#';
  for (const left of [true, false]) {
    const x = left ? 7 : 15;
    const draw = (y: number, row: string) => stamp(x, y, left ? row : [...row].reverse().join(''));
    if (!knight && !low) draw(10, guard ? '##..' : grin ? '.##.' : '#...');
    draw(11, low ? 'nk##' : guard ? 'n###' : grin ? 'kkkn' : 'k###');
    draw(12, pain || blink || (low && !left) ? '####' : guard ? '##W#' : grin ? '#Wh#' : eyes);
    draw(13, pain ? 'nkkn' : low ? 'rnrk' : guard ? 'kknn' : 'nkkk');
  }
  if (hero !== 'rogue') {
    const y = knight ? 17 : 18;
    stamp(10, y, pain ? '#WWg#' : grin ? 'n#hH#' : low ? 'k###n' : 'k###k');
    if (grin) {
      stamp(14, y - 1, 'h#');
      stamp(11, y, 'WHh#');
    }
    if (pain) stamp(11, y + 1, 'rrr');
  } else if (grin) {
    stamp(10, 16, 'vVvuu');
    stamp(15, 15, 'uvVv');
  }
  if (pain || low) {
    stamp(17, 14, 'Rr');
    stamp(16, 15, 'FR');
    stamp(16, 16, 'R');
    if (low) {
      stamp(16, 17, 'r');
      stamp(15, 18, 'R');
      stamp(9, 14, 'rR');
    }
  }
  if (guard && pyro) {
    const blaze = ['..o', '..yo..R', '.oyF..o', '.yyo.oy', 'oYyFoyo', 'yWyyyoF', 'oyYYyo', 'FoyyoR', 'RFooR'];
    blaze.forEach((row, i) => stamp(0, 17 + i, row));
  } else if (guard && !knight) {
    for (let y = 0; y < 9; y++) stamp(1 + y, 17 + y, 'gWdb');
    stamp(0, 16, 'V');
    stamp(1, 17, 'g');
    stamp(2, 22, 'hHh');
    stamp(4, 23, 'ht');
  } else if (guard) {
    // The raised edge of a shield enters at the bottom left.
    for (let y = 0; y < 7; y++) stamp(0, 19 + y, 'b'.repeat(y * 2) + 'cgHk');
    stamp(3, 23, 'hH');
    stamp(4, 24, 't');
  }
  const result = { w: n, h: n, data };
  cache.set(key, result);
  return result;
}

export function playerPortrait(p: PlayerState, lit: boolean, time: number) {
  const mood = p.hurtFlash > 0 || p.mood === 'hit' ? 'hit'
    : p.blockActive || p.mood === 'guard' ? 'guard'
    : p.mood === 'grin' ? 'grin'
    : p.hp <= Math.max(2, p.maxHp * 0.3) ? 'low' : 'calm';
  return portrait(p.heroClass, mood, lit, mood === 'calm' && time % 4.8 > 4.68);
}
