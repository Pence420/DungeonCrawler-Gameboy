import React from 'react';
import { Sparkles } from 'lucide-react';
import { PALETTES, PaletteId, SCREEN_H, SCREEN_W, ShellSkinId, VirtualButton } from '../game/types';

interface HandheldShellProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  paletteId: PaletteId;
  shellSkin?: ShellSkinId;
  dotMatrix: boolean;
  borderFrame?: boolean;
  lowBattery?: boolean;
  pressedBtn: VirtualButton | null;
  onBtnDown: (btn: VirtualButton) => void;
  onBtnUp: (btn: VirtualButton) => void;
  onCastSpell?: () => void;
  spellReady?: boolean;
  spellLabel?: string;
}

export const HandheldShell: React.FC<HandheldShellProps> = ({
  canvasRef,
  paletteId,
  shellSkin = 'dmg',
  dotMatrix,
  borderFrame = false,
  lowBattery = false,
  pressedBtn,
  onBtnDown,
  onBtnUp,
  onCastSpell,
  spellReady = false,
  spellLabel = 'SPEL',
}) => {
  const pal = PALETTES[paletteId];

  const bindBtn = (btn: VirtualButton) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      onBtnDown(btn);
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.preventDefault();
      onBtnUp(btn);
    },
    onPointerCancel: () => onBtnUp(btn),
    onPointerLeave: (e: React.PointerEvent) => {
      if ((btn === 'a' || btn === 'b') && !e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        onBtnUp(btn);
      }
    },
  });

  return (
    <div className="relative mx-auto w-full max-w-[420px] select-none touch-none">
      {/* Subtle L / R Strafe Shoulder Triggers */}
      <div className="flex items-end justify-between px-4 -mb-[6px] relative z-0">
        <button
          type="button"
          aria-label="Strafe left"
          data-pressed={pressedBtn === 'strafeLeft'}
          className="h-[22px] w-[78px] rounded-t-[12px] bg-gradient-to-b from-[#a7a399] to-[#8a867c] shadow-[inset_0_2px_1px_rgba(255,255,255,0.55),0_-1px_4px_rgba(0,0,0,0.28)] text-[9px] font-bold tracking-[0.2em] text-[#45433c] transition-transform duration-75 active:translate-y-[2px] data-[pressed=true]:translate-y-[2px] cursor-pointer"
          {...bindBtn('strafeLeft')}
        >
          L · STR
        </button>
        <button
          type="button"
          aria-label="Strafe right"
          data-pressed={pressedBtn === 'strafeRight'}
          className="h-[22px] w-[78px] rounded-t-[12px] bg-gradient-to-b from-[#a7a399] to-[#8a867c] shadow-[inset_0_2px_1px_rgba(255,255,255,0.55),0_-1px_4px_rgba(0,0,0,0.28)] text-[9px] font-bold tracking-[0.2em] text-[#45433c] transition-transform duration-75 active:translate-y-[2px] data-[pressed=true]:translate-y-[2px] cursor-pointer"
          {...bindBtn('strafeRight')}
        >
          STR · R
        </button>
      </div>

      {/* Main DMG-inspired Console Body */}
      <div
        data-skin={shellSkin}
        className="gb-shell relative z-10 flex w-full flex-col rounded-[22px] rounded-br-[64px] p-4 sm:p-5 transition-colors duration-200"
        aria-label="MOSSCRYPT handheld console"
      >
        {/* Top ridge detail */}
        <div className="gb-shell-label mb-3 flex items-center justify-between px-1 text-[9px] font-semibold tracking-[0.22em] text-[#6d6a62]">
          <span className="flex items-center gap-2">
            <span className="inline-block h-[2px] w-7 rounded-full bg-[#9e9a90] shadow-[0_1px_0_rgba(255,255,255,0.6)]" />
            <span>DOT MATRIX</span>
          </span>
          <span className="inline-block h-[2px] w-16 rounded-full bg-[#9e9a90] shadow-[0_1px_0_rgba(255,255,255,0.6)]" />
        </div>

        {/* Recessed Dark Screen Bezel */}
        <div className="gb-bezel relative rounded-[14px] rounded-br-[36px] px-4 pt-4 pb-5 sm:px-5 sm:pt-5 sm:pb-6">
          <div className="mb-2.5 flex items-center justify-between text-[8px] font-semibold tracking-[0.18em] text-[#a6a8b3]">
            <div className="flex items-center gap-1.5">
              <span className="h-[2px] w-6 bg-[#7f2b4b]" />
              <span className="h-[2px] w-6 bg-[#2f4570]" />
            </div>
            <span className="whitespace-nowrap">CRYPT-160 × 144</span>
            <div className="flex items-center gap-1.5">
              <span className="h-[2px] w-6 bg-[#7f2b4b]" />
            </div>
          </div>

          <div className="relative flex items-center">
            <div className="mr-2.5 hidden sm:flex flex-col items-center gap-1 text-[7px] font-semibold tracking-[0.14em] text-[#9b9da8]">
              <span
                className="h-2 w-2 rounded-full transition-all duration-300"
                style={{
                  backgroundColor: lowBattery ? '#8f3a1c' : pal.led,
                  opacity: lowBattery ? 0.55 : 1,
                  boxShadow: lowBattery
                    ? '0 0 3px #8f3a1c, inset 0 1px 1px rgba(0,0,0,0.4)'
                    : `0 0 8px ${pal.led}, inset 0 1px 1px rgba(255,255,255,0.5)`,
                }}
              />
              <span>{lowBattery ? 'LOW' : 'PWR'}</span>
            </div>

            <div
              className="gb-lcd-well relative w-full overflow-hidden rounded-[4px] transition-all duration-200"
              style={{
                backgroundColor: pal.hex[0],
                aspectRatio: '160 / 144',
                padding: borderFrame ? '6px' : '0px',
                backgroundImage: borderFrame
                  ? `repeating-linear-gradient(45deg, ${pal.hex[1]}55 0px, ${pal.hex[1]}55 2px, #25272d 2px, #25272d 4px)`
                  : undefined,
                boxShadow: borderFrame
                  ? `inset 0 0 0 2px ${pal.hex[2]}80, inset 0 3px 10px rgba(0,0,0,0.75)`
                  : undefined,
              }}
            >
              <div className="relative h-full w-full overflow-hidden rounded-[2px]">
                <canvas
                  ref={canvasRef}
                  width={SCREEN_W}
                  height={SCREEN_H}
                  className="pixelated block h-full w-full"
                />
                {dotMatrix && (
                  <div className="gb-dotmatrix pointer-events-none absolute inset-0" />
                )}
                <div className="gb-glass-sheen pointer-events-none absolute inset-0" />
              </div>
            </div>
          </div>
        </div>

        {/* Brand Wordmark */}
        <div className="mt-3 mb-4 flex items-baseline gap-2 px-1">
          <span className="gb-shell-label font-pixel text-[11px] tracking-[0.06em] text-[#28356b]">
            MOSSCRYPT
          </span>
          <span className="gb-shell-label text-[10px] font-semibold tracking-[0.16em] text-[#5e5c55]">
            DX
          </span>
        </div>

        {/* D-Pad + A/B Buttons */}
        <div className="flex items-center justify-between px-2 pb-3 sm:px-3">
          <div className="relative h-[112px] w-[112px] shrink-0">
            <div className="absolute left-1/2 top-1/2 h-[38px] w-[38px] -translate-x-1/2 -translate-y-1/2 rounded-sm bg-[#25272d]" />
            <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#1b1c20] shadow-[inset_0_2px_4px_rgba(0,0,0,0.8)]" />

            <button
              type="button"
              aria-label="Move forward"
              data-pressed={pressedBtn === 'up'}
              className="gb-dpad-btn absolute left-1/2 top-0 flex h-[40px] w-[36px] -translate-x-1/2 items-start justify-center rounded-t-[6px] pt-2 cursor-pointer"
              {...bindBtn('up')}
            >
              <span className="h-0 w-0 border-x-[5px] border-b-[6px] border-x-transparent border-b-[#575963]" />
            </button>

            <button
              type="button"
              aria-label="Move backward"
              data-pressed={pressedBtn === 'down'}
              className="gb-dpad-btn absolute bottom-0 left-1/2 flex h-[40px] w-[36px] -translate-x-1/2 items-end justify-center rounded-b-[6px] pb-2 cursor-pointer"
              {...bindBtn('down')}
            >
              <span className="h-0 w-0 border-x-[5px] border-t-[6px] border-x-transparent border-t-[#575963]" />
            </button>

            <button
              type="button"
              aria-label="Turn left"
              data-pressed={pressedBtn === 'left'}
              className="gb-dpad-btn absolute left-0 top-1/2 flex h-[36px] w-[40px] -translate-y-1/2 items-center justify-start rounded-l-[6px] pl-2 cursor-pointer"
              {...bindBtn('left')}
            >
              <span className="h-0 w-0 border-y-[5px] border-r-[6px] border-y-transparent border-r-[#575963]" />
            </button>

            <button
              type="button"
              aria-label="Turn right"
              data-pressed={pressedBtn === 'right'}
              className="gb-dpad-btn absolute right-0 top-1/2 flex h-[36px] w-[40px] -translate-y-1/2 items-center justify-end rounded-r-[6px] pr-2 cursor-pointer"
              {...bindBtn('right')}
            >
              <span className="h-0 w-0 border-y-[5px] border-l-[6px] border-y-transparent border-l-[#575963]" />
            </button>
          </div>

          <div className="relative flex items-center gap-4 -rotate-[22deg] pr-1">
            <div className="flex flex-col items-center gap-2 mt-5">
              <button
                type="button"
                aria-label="Shield and parry"
                data-pressed={pressedBtn === 'b'}
                className="gb-action-btn h-[50px] w-[50px] rounded-full cursor-pointer"
                {...bindBtn('b')}
              />
              <span className="gb-shell-label text-[10px] font-bold tracking-[0.14em] text-[#353d64]">
                B
              </span>
            </div>
            <div className="flex flex-col items-center gap-2 -mt-5">
              <button
                type="button"
                aria-label="Attack and interact"
                data-pressed={pressedBtn === 'a'}
                className="gb-action-btn h-[50px] w-[50px] rounded-full cursor-pointer"
                {...bindBtn('a')}
              />
              <span className="gb-shell-label text-[10px] font-bold tracking-[0.14em] text-[#353d64]">
                A
              </span>
            </div>
          </div>
        </div>

        {/* Center MAP / START / SPELL & Speaker Slots */}
        <div className="relative mt-2 flex items-end justify-center pb-2">
          <div className="flex items-end gap-5">
            <div className="flex flex-col items-center gap-1.5 -rotate-[24deg]">
              <button
                type="button"
                aria-label="Toggle map"
                data-pressed={pressedBtn === 'select'}
                className="gb-pill-btn h-[12px] w-[42px] rounded-full cursor-pointer"
                {...bindBtn('select')}
              />
              <span className="gb-shell-label text-[8px] font-bold tracking-[0.16em] text-[#353d64]">
                MAP
              </span>
            </div>
            <div className="flex flex-col items-center gap-1.5 -rotate-[24deg]">
              <button
                type="button"
                aria-label="Start or pause"
                data-pressed={pressedBtn === 'start'}
                className="gb-pill-btn h-[12px] w-[42px] rounded-full cursor-pointer"
                {...bindBtn('start')}
              />
              <span className="gb-shell-label text-[8px] font-bold tracking-[0.16em] text-[#353d64]">
                START
              </span>
            </div>
            {onCastSpell && (
              <div className="flex flex-col items-center gap-1 -rotate-[12deg] ml-1">
                <button
                  type="button"
                  aria-label="Cast spell"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    onCastSpell();
                  }}
                  className={`flex h-[24px] w-[24px] items-center justify-center rounded-full border transition-all active:translate-y-[1px] cursor-pointer ${
                    spellReady
                      ? 'bg-[#354b8c] border-[#202f5c] text-[#f5f3ea] shadow-[0_2px_0_#1e2a4d,0_0_8px_rgba(53,75,140,0.45)]'
                      : 'bg-[#6e7075] border-[#515358] text-[#c7c6be] shadow-[0_2px_0_#47494f]'
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                </button>
                <span className="gb-shell-label whitespace-nowrap text-[7px] font-bold tracking-[0.12em] text-[#353d64]">
                  {spellLabel}
                </span>
              </div>
            )}
          </div>

          <div className="pointer-events-none absolute right-2 bottom-0 flex gap-2 -rotate-[26deg]">
            {[0, 1, 2, 3, 4].map((i) => (
              <span
                key={i}
                className="h-9 w-[5px] rounded-full bg-[#928e83] shadow-[inset_0_2px_3px_rgba(30,28,24,0.6),1px_0_0_rgba(255,255,255,0.45)]"
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
