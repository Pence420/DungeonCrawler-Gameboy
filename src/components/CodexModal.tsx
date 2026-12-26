import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { SPRITES, Sprite } from '../game/textures';
import {
  ACHIEVEMENTS,
  AchievementId,
  BESTIARY_LIST,
  EnemyKind,
  LORE_ENTRIES,
  PALETTES,
  PaletteId,
} from '../game/types';

interface CodexModalProps {
  open: boolean;
  onClose: () => void;
  paletteId: PaletteId;
  lang: 'id' | 'en';
  achievements: AchievementId[];
  bestiary: Partial<Record<EnemyKind, number>>;
  loreFound: string[];
}

const ENEMY_SPRITE: Record<EnemyKind, Sprite> = {
  slime: SPRITES.slime_0,
  skeleton: SPRITES.skeleton_0,
  spider: SPRITES.spider_0,
  bat: SPRITES.bat_0,
  wraith: SPRITES.wraith_0,
  cultist: SPRITES.cultist_0,
  golem: SPRITES.golem_0,
  mimic: SPRITES.mimic,
  warden: SPRITES.warden_0,
  king: SPRITES.king_0,
  sentinel: SPRITES.sentinel_0,
  sporeling: SPRITES.sporeling_0,
  automaton: SPRITES.automaton_0,
  archon: SPRITES.archon_0,
};

const PixelPreview: React.FC<{ sprite: Sprite; paletteId: PaletteId; discovered: boolean }> = ({
  sprite,
  paletteId,
  discovered,
}) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const pal = PALETTES[paletteId].colors;
    ctx.clearRect(0, 0, c.width, c.height);
    const scale = Math.max(1, Math.floor(Math.min(c.width / sprite.w, c.height / sprite.h)));
    const ox = Math.floor((c.width - sprite.w * scale) / 2);
    const oy = Math.floor((c.height - sprite.h * scale) / 2);
    for (let y = 0; y < sprite.h; y++) {
      for (let x = 0; x < sprite.w; x++) {
        const v = sprite.data[y * sprite.w + x];
        if (v < 0) continue;
        const rgb = discovered ? pal[v] : pal[0];
        ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
        ctx.fillRect(ox + x * scale, oy + y * scale, scale, scale);
      }
    }
  }, [sprite, paletteId, discovered]);

  return (
    <canvas
      ref={ref}
      width={40}
      height={40}
      className="pixelated h-10 w-10 shrink-0 rounded-[3px] border border-white/10"
      style={{ backgroundColor: PALETTES[paletteId].hex[0] }}
    />
  );
};

export const CodexModal: React.FC<CodexModalProps> = ({
  open,
  onClose,
  paletteId,
  lang,
  achievements,
  bestiary,
  loreFound,
}) => {
  const [tab, setTab] = useState<'bestiary' | 'achievements' | 'lore'>('bestiary');
  if (!open) return null;

  const isId = lang === 'id';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[84dvh] w-full max-w-[560px] flex-col rounded-xl border border-white/15 bg-[#18191f] text-[#ecebe6] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <h2 className="font-pixel text-xs text-[#f5f4ef]">
              {isId ? 'CODEX' : 'CODEX'}
            </h2>
            <p className="mt-1 text-xs text-[#919099]">
              {tab === 'bestiary'
                ? `${Object.values(bestiary).filter((n) => (n ?? 0) > 0).length} / ${BESTIARY_LIST.length} ${isId ? 'musuh ditemui' : 'foes slain'}`
                : tab === 'lore'
                  ? `${loreFound.length} / ${LORE_ENTRIES.length} ${isId ? 'tablet dibaca' : 'tablets read'}`
                  : `${achievements.length} / ${ACHIEVEMENTS.length} ${isId ? 'terbuka' : 'unlocked'}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close codex"
            className="flex h-8 w-8 items-center justify-center rounded-md bg-white/[0.06] text-[#d5d4cc] hover:bg-white/15 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex gap-1 border-b border-white/10 px-5 py-2.5">
          <button
            type="button"
            onClick={() => setTab('bestiary')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              tab === 'bestiary'
                ? 'bg-white/15 text-[#f5f4ef]'
                : 'text-[#96959e] hover:bg-white/[0.06] hover:text-[#dfded8]'
            }`}
          >
            {isId ? 'Bestiary' : 'Bestiary'}
          </button>
          <button
            type="button"
            onClick={() => setTab('achievements')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              tab === 'achievements'
                ? 'bg-white/15 text-[#f5f4ef]'
                : 'text-[#96959e] hover:bg-white/[0.06] hover:text-[#dfded8]'
            }`}
          >
            {isId ? 'Pencapaian' : 'Achievements'}
          </button>
          <button
            type="button"
            onClick={() => setTab('lore')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              tab === 'lore'
                ? 'bg-white/15 text-[#f5f4ef]'
                : 'text-[#96959e] hover:bg-white/[0.06] hover:text-[#dfded8]'
            }`}
          >
            Lore
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {tab === 'bestiary' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {BESTIARY_LIST.map((entry) => {
                const count = bestiary[entry.kind] ?? 0;
                const seen = count > 0;
                return (
                  <div
                    key={entry.kind}
                    className={`flex items-center gap-3 rounded-lg border p-2.5 ${
                      seen
                        ? 'border-white/12 bg-white/[0.04]'
                        : 'border-white/[0.06] bg-white/[0.015] opacity-65'
                    }`}
                  >
                    <PixelPreview
                      sprite={ENEMY_SPRITE[entry.kind]}
                      paletteId={paletteId}
                      discovered={seen}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-[#f2f1ec]">
                          {seen ? entry.name : '???'}
                        </span>
                        <span className="font-mono-num text-[10px] text-[#8d8c95]">
                          {entry.biome}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] leading-snug text-[#9b9aa3]">
                        {seen ? (isId ? entry.roleId : entry.roleEn) : isId ? 'Belum dikalahkan' : 'Not yet slain'}
                      </p>
                      {seen && (
                        <div className="mt-1 font-mono-num text-[10px] text-[#b4b3ab]">
                          {isId ? `Kalah: ${count}×` : `Slain: ${count}×`}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : tab === 'achievements' ? (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {ACHIEVEMENTS.map((ach) => {
                const done = achievements.includes(ach.id);
                return (
                  <div
                    key={ach.id}
                    className={`rounded-lg border px-3.5 py-2.5 ${
                      done
                        ? 'border-white/20 bg-white/[0.07]'
                        : 'border-white/[0.06] bg-white/[0.02] opacity-55'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#f2f1ec]">
                        {ach.title}
                      </span>
                      <span className="text-[10px] font-medium text-[#b5b4ac]">
                        {done ? (isId ? 'SELESAI' : 'DONE') : '—'}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#9b9aa3]">
                      {isId ? ach.descId : ach.descEn}
                    </p>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {LORE_ENTRIES.map((lore) => {
                const found = loreFound.includes(lore.id);
                return (
                  <div
                    key={lore.id}
                    className={`rounded-lg border px-3.5 py-2.5 ${
                      found
                        ? 'border-white/20 bg-white/[0.06]'
                        : 'border-white/[0.06] bg-white/[0.02] opacity-55'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[#f2f1ec]">
                      {found ? lore.title : '???'}
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#9b9aa3]">
                      {found ? (isId ? lore.textId : lore.textEn) : isId ? 'Temukan tablet di dungeon' : 'Find this tablet in the crypt'}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
