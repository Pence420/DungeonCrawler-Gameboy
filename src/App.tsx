import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Flame,
  Frame,
  Gamepad2,
  Ghost,
  Grid3X3,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Monitor,
  Save,
  Smartphone,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { audio } from './game/audio';
import { GameEngine } from './game/engine';
import {
  ACHIEVEMENTS,
  ARMOR_META,
  CampUpgradeId,
  DifficultyId,
  HudSnapshot,
  LORE_ENTRIES,
  MUSIC_TRACKS,
  MUTATORS,
  MusicTrackId,
  MutatorId,
  OFFHAND_META,
  PALETTES,
  PALETTE_ORDER,
  PaletteId,
  QUEST_POOL,
  QuestId,
  RELICS,
  SCREEN_H,
  SCREEN_W,
  SHELL_SKINS,
  SHELL_SKIN_ORDER,
  SPELLS,
  ShellSkinId,
  VirtualButton,
  WEAPON_META,
  getEffectiveSpellMpCost,
} from './game/types';
import { HandheldShell } from './components/HandheldShell';
import { CodexModal } from './components/CodexModal';
import { CampModal } from './components/CampModal';
import { SaveSlotsModal } from './components/SaveSlotsModal';

const INITIAL_HUD: HudSnapshot = {
  mode: 'BOOT',
  floor: 1,
  floorName: 'B1 MOSS HALL',
  biome: 'moss',
  seed: 'STORY1',
  isEndless: false,
  heroClass: 'knight',
  difficulty: 'normal',
  mutator: 'none',
  hp: 8,
  maxHp: 8,
  mp: 48,
  maxMp: 48,
  spell: 'mend',
  spellsUnlocked: ['mend'],
  spellCooldown: 0,
  mpReserve: 0,
  curseKillsLeft: 0,
  passiveRelics: [],
  poisoned: false,
  gold: 15,
  score: 0,
  keys: 0,
  potions: 2,
  weapon: 'shortsword',
  offhand: 'buckler',
  armor: 'tunic',
  atk: 7,
  def: 0,
  critChance: 0.12,
  kills: 0,
  parries: 0,
  secrets: 0,
  combosHit: 0,
  elapsedSec: 0,
  bestScore: 0,
  bestFloor: 1,
  wins: 0,
  unlockedEndless: false,
  achievements: [],
  bestiary: {},
  loreFound: [],
  totalCombos: 0,
  campShards: 0,
  campUpgrades: { forge: 0, vial: 0, charm: 0, boot: 0 },
  quests: QUEST_POOL.slice(0, 3).map((q) => ({ id: q.id, progress: 0, claimed: false })),
  saveSlots: [],
};

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

function computeAdaptiveWidth(isScreenOnly: boolean): number {
  if (!isScreenOnly || typeof window === 'undefined') return SCREEN_W;
  const aspect = Math.max(SCREEN_W / SCREEN_H, window.innerWidth / Math.max(1, window.innerHeight));
  const raw = Math.round((SCREEN_H * aspect) / 2) * 2;
  return Math.max(SCREEN_W, Math.min(288, raw));
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [paletteId, setPaletteId] = useState<PaletteId>('dmg');
  const [shellSkin, setShellSkin] = useState<ShellSkinId>(() => {
    try {
      const saved = localStorage.getItem('mosscrypt_shell_skin');
      if (saved && SHELL_SKIN_ORDER.includes(saved as ShellSkinId)) return saved as ShellSkinId;
    } catch {
      // ignore
    }
    return 'dmg';
  });
  const [dotMatrix, setDotMatrix] = useState(true);
  const [ghosting, setGhosting] = useState(false);
  const [borderFrame, setBorderFrame] = useState(false);
  const [smoothSteps, setSmoothSteps] = useState(true);
  const [ambienceOn, setAmbienceOn] = useState(true);
  const [showMinimap, setShowMinimap] = useState(true);
  const [showStats, setShowStats] = useState(true);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.65);
  const [trackId, setTrackId] = useState<MusicTrackId>('auto');
  const [screenOnly, setScreenOnly] = useState<boolean>(() => {
    try {
      return localStorage.getItem('mosscrypt_screen_only') === '1';
    } catch {
      return false;
    }
  });
  const [wideW, setWideW] = useState<number>(() => {
    try {
      return computeAdaptiveWidth(localStorage.getItem('mosscrypt_screen_only') === '1');
    } catch {
      return SCREEN_W;
    }
  });
  const [showTouchPad, setShowTouchPad] = useState<boolean>(() => {
    try {
      return window.matchMedia('(pointer: coarse)').matches;
    } catch {
      return false;
    }
  });
  const [isBrowserFs, setIsBrowserFs] = useState(false);
  const [codexOpen, setCodexOpen] = useState(false);
  const [campOpen, setCampOpen] = useState(false);
  const [savesOpen, setSavesOpen] = useState(false);
  const [lang, setLang] = useState<'id' | 'en'>('id');
  const [seedInput, setSeedInput] = useState('');
  const [pressedBtn, setPressedBtn] = useState<VirtualButton | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new GameEngine(canvas, {
      initialPalette: paletteId,
      onPaletteChange: (id) => setPaletteId(id),
      onHudChange: (snap) => setHud(snap),
    });
    engineRef.current = engine;
    engine.start();
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const nextW = computeAdaptiveWidth(screenOnly);
    setWideW(nextW);
    if (canvas && engineRef.current) {
      engineRef.current.setCanvas(canvas);
      engineRef.current.setViewportWidth(nextW);
    }
  }, [screenOnly]);

  useEffect(() => {
    const syncViewport = () => {
      setIsBrowserFs(Boolean(document.fullscreenElement));
      setWideW(computeAdaptiveWidth(screenOnly));
    };
    document.addEventListener('fullscreenchange', syncViewport);
    window.addEventListener('resize', syncViewport);
    return () => {
      document.removeEventListener('fullscreenchange', syncViewport);
      window.removeEventListener('resize', syncViewport);
    };
  }, [screenOnly]);

  useEffect(() => {
    engineRef.current?.setViewportWidth(wideW);
  }, [wideW]);

  useEffect(() => {
    engineRef.current?.setGhosting(ghosting);
  }, [ghosting]);

  useEffect(() => {
    engineRef.current?.setShowMinimap(showMinimap);
  }, [showMinimap]);

  useEffect(() => {
    engineRef.current?.setSmoothSteps(smoothSteps);
  }, [smoothSteps]);

  useEffect(() => {
    engineRef.current?.setAmbienceEnabled(ambienceOn);
  }, [ambienceOn]);

  useEffect(() => {
    if (hud.mode === 'BOOT') return;
    const sk = SHELL_SKINS[shellSkin];
    if (sk.unlockAchievement && !hud.achievements.includes(sk.unlockAchievement)) {
      setShellSkin('dmg');
      try { localStorage.setItem('mosscrypt_shell_skin', 'dmg'); } catch { /* ignore */ }
    }
  }, [hud.mode, hud.achievements, shellSkin]);

  const handleShellSkinSelect = useCallback((id: ShellSkinId) => {
    setShellSkin(id);
    try { localStorage.setItem('mosscrypt_shell_skin', id); } catch { /* ignore */ }
  }, []);

  const handlePaletteSelect = useCallback((id: PaletteId) => {
    setPaletteId(id);
    engineRef.current?.setPalette(id);
  }, []);

  const handleCyclePalette = useCallback(() => {
    const idx = PALETTE_ORDER.indexOf(paletteId);
    const next = PALETTE_ORDER[(idx + 1) % PALETTE_ORDER.length];
    handlePaletteSelect(next);
  }, [paletteId, handlePaletteSelect]);

  const handleSetScreenOnly = useCallback((next: boolean) => {
    setScreenOnly(next);
    try {
      localStorage.setItem('mosscrypt_screen_only', next ? '1' : '0');
    } catch {
      // ignore
    }
    if (!next && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  const handleToggleBrowserFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    } else {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  }, []);

  const handleBtnDown = useCallback((btn: VirtualButton) => {
    setPressedBtn(btn);
    engineRef.current?.handleButtonDown(btn);
  }, []);

  const handleBtnUp = useCallback((btn: VirtualButton) => {
    setPressedBtn((prev) => (prev === btn ? null : prev));
    engineRef.current?.handleButtonUp(btn);
  }, []);

  const handleToggleMute = useCallback(() => {
    audio.unlock();
    setMuted(audio.toggleMute());
  }, []);

  const handleVolumeChange = useCallback((val: number) => {
    audio.unlock();
    const clamped = Math.max(0, Math.min(1, val));
    setVolume(clamped);
    engineRef.current?.setVolume(clamped);
  }, []);

  const handleTrackChange = useCallback((id: MusicTrackId) => {
    audio.unlock();
    setTrackId(id);
    engineRef.current?.setTrackOverride(id);
  }, []);

  const handleDifficultySelect = useCallback((d: DifficultyId) => {
    audio.unlock();
    engineRef.current?.setDifficulty(d);
  }, []);

  const handleMutatorSelect = useCallback((m: MutatorId) => {
    audio.unlock();
    engineRef.current?.setMutator(m);
  }, []);

  const handleCastSpell = useCallback(() => {
    audio.unlock();
    engineRef.current?.castSpell();
  }, []);

  const handleCycleSpell = useCallback(() => {
    audio.unlock();
    engineRef.current?.cycleSpell();
  }, []);

  const handleUsePotion = useCallback(() => {
    audio.unlock();
    engineRef.current?.usePotion();
  }, []);

  const handleSeedChange = (val: string) => {
    const clean = val.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    setSeedInput(clean);
    engineRef.current?.setCustomSeed(clean);
  };

  useEffect(() => {
    const keyToBtn = (key: string): VirtualButton | null => {
      const k = key.toLowerCase();
      if (k === 'arrowup' || k === 'w') return 'up';
      if (k === 'arrowdown' || k === 's') return 'down';
      if (k === 'arrowleft' || k === 'a') return 'left';
      if (k === 'arrowright' || k === 'd') return 'right';
      if (k === 'q') return 'strafeLeft';
      if (k === 'e') return 'strafeRight';
      if (k === ' ' || k === 'z' || k === 'j') return 'a';
      if (k === 'shift' || k === 'x' || k === 'k') return 'b';
      if (k === 'tab' || k === 'm' || k === 'i') return 'select';
      if (k === 'enter' || k === 'p' || k === 'escape') return 'start';
      return null;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      // Allow typing in the seed / save slot / link code input boxes without hijacking keys
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (codexOpen || campOpen || savesOpen) {
        if (e.key === 'Escape') {
          setCodexOpen(false);
          setCampOpen(false);
          setSavesOpen(false);
        }
        return;
      }
      if (
        e.repeat &&
        e.key.toLowerCase() !== 'arrowup' &&
        e.key.toLowerCase() !== 'w' &&
        e.key.toLowerCase() !== 'arrowdown' &&
        e.key.toLowerCase() !== 's'
      ) {
        return;
      }
      const k = e.key.toLowerCase();
      if (k === 'c' || k === 'u') {
        e.preventDefault();
        engineRef.current?.castSpell();
        return;
      }
      if (k === 'v') {
        e.preventDefault();
        engineRef.current?.cycleSpell();
        return;
      }
      if (k === 'f' || k === 'h' || k === '1') {
        e.preventDefault();
        engineRef.current?.usePotion();
        return;
      }
      if (k === 'n') {
        e.preventDefault();
        setShowMinimap((v) => !v);
        return;
      }
      if (k === 'g') {
        e.preventDefault();
        setScreenOnly((prev) => {
          const next = !prev;
          try {
            localStorage.setItem('mosscrypt_screen_only', next ? '1' : '0');
          } catch {
            // ignore
          }
          if (!next && document.fullscreenElement) {
            document.exitFullscreen?.().catch(() => {});
          }
          return next;
        });
        return;
      }
      const btn = keyToBtn(e.key);
      if (!btn) return;
      e.preventDefault();
      handleBtnDown(btn);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const btn = keyToBtn(e.key);
      if (!btn) return;
      handleBtnUp(btn);
    };

    const onBlur = () => {
      setPressedBtn(null);
      engineRef.current?.handleButtonUp('a');
      engineRef.current?.handleButtonUp('b');
    };

    const onVisibility = () => {
      if (document.hidden) onBlur();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [handleBtnDown, handleBtnUp, codexOpen, campOpen, savesOpen]);

  const pal = PALETTES[paletteId];
  const isId = lang === 'id';
  const activeSpell = SPELLS[hud.spell];
  const activeSpellCost = getEffectiveSpellMpCost(hud.spell, hud.offhand);
  const canCast = hud.mode === 'PLAYING' && hud.mp >= activeSpellCost && hud.spellCooldown <= 0;
  const lowBattery =
    hud.mode === 'PLAYING' && hud.maxHp > 0 && hud.hp / hud.maxHp <= 0.28;
  const canSaveCurrent =
    hud.mode === 'PLAYING' || hud.mode === 'PAUSED' || hud.mode === 'MAP';
  const claimableQuests = hud.quests.filter((q) => {
    const def = QUEST_POOL.find((d) => d.id === q.id);
    return def && !q.claimed && q.progress >= def.goal;
  }).length;

  return (
    <div
      className="relative flex min-h-[100dvh] w-full flex-col items-center justify-center px-4 py-4 sm:py-6 transition-colors duration-300"
      style={{
        background: `radial-gradient(circle at 50% 38%, ${pal.hex[1]}28 0%, #15161a 56%, #0e0f12 100%)`,
      }}
    >
      {screenOnly ? (
        <div
          className="fixed inset-0 z-40 flex flex-col items-center justify-center p-2 sm:p-4 transition-colors duration-300"
          style={{
            background: `radial-gradient(circle at 50% 45%, ${pal.hex[1]}22 0%, #101114 62%, #0a0b0d 100%)`,
          }}
        >
          <div
            className="relative flex items-center justify-center overflow-hidden rounded-[3px] shadow-2xl"
            style={{
              width: `min(98vw, calc(96dvh * ${wideW} / ${SCREEN_H}))`,
              maxHeight: '96dvh',
              aspectRatio: `${wideW} / ${SCREEN_H}`,
              backgroundColor: pal.hex[0],
              boxShadow: `0 0 0 1px ${pal.hex[1]}55, 0 24px 60px rgba(0,0,0,0.6)`,
            }}
          >
            <canvas
              ref={canvasRef}
              width={wideW}
              height={SCREEN_H}
              className="pixelated block h-full w-full"
            />
            {dotMatrix && (
              <div className="gb-dotmatrix pointer-events-none absolute inset-0" />
            )}
          </div>

          {/* Top-right compact screen controls */}
          <div className="fixed top-3 right-3 flex flex-wrap justify-end items-center gap-1.5 sm:top-4 sm:right-4 sm:gap-2">
            <button
              type="button"
              onClick={handleCyclePalette}
              title={isId ? 'Ganti palet warna' : 'Cycle palette'}
              className="flex h-8 items-center gap-1.5 rounded-md bg-white/10 px-2.5 text-[11px] font-medium text-[#ecebe6] hover:bg-white/20 transition-colors cursor-pointer sm:h-9 sm:px-3 sm:text-xs"
            >
              <span
                className="h-2.5 w-2.5 rounded-[2px] border border-black/40"
                style={{ backgroundColor: pal.hex[2] }}
              />
              <span className="hidden sm:inline">{pal.short}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowMinimap((v) => !v)}
              className={`flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-medium transition-colors cursor-pointer sm:h-9 sm:px-3 sm:text-xs ${
                showMinimap
                  ? 'bg-white/20 text-[#f5f4ef]'
                  : 'bg-white/10 text-[#b4b3ab] hover:bg-white/20'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Mini</span>
            </button>
            <button
              type="button"
              onClick={() => setDotMatrix((v) => !v)}
              className={`flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-medium transition-colors cursor-pointer sm:h-9 sm:px-3 sm:text-xs ${
                dotMatrix
                  ? 'bg-white/20 text-[#f5f4ef]'
                  : 'bg-white/10 text-[#b4b3ab] hover:bg-white/20'
              }`}
            >
              <Grid3X3 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Grid</span>
            </button>
            <button
              type="button"
              onClick={() => setShowTouchPad((v) => !v)}
              title={isId ? 'Tombol sentuh' : 'Touch pad'}
              className={`flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-medium transition-colors cursor-pointer sm:h-9 sm:px-3 sm:text-xs ${
                showTouchPad
                  ? 'bg-white/20 text-[#f5f4ef]'
                  : 'bg-white/10 text-[#b4b3ab] hover:bg-white/20'
              }`}
            >
              <Gamepad2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Pad</span>
            </button>
            <button
              type="button"
              onClick={handleToggleMute}
              className="flex h-8 w-8 items-center justify-center rounded-md bg-white/10 text-[#ecebe6] hover:bg-white/20 transition-colors cursor-pointer sm:h-9 sm:w-9"
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={handleToggleBrowserFullscreen}
              title={isId ? 'Layar penuh browser' : 'Browser fullscreen'}
              className="flex h-8 items-center gap-1.5 rounded-md bg-white/10 px-2.5 text-[11px] font-medium text-[#ecebe6] hover:bg-white/20 transition-colors cursor-pointer sm:h-9 sm:px-3 sm:text-xs"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{isBrowserFs ? 'Exit' : 'Full'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleSetScreenOnly(false)}
              title={isId ? 'Kembali ke bodi Game Boy (G)' : 'Back to Game Boy shell (G)'}
              className="flex h-8 items-center gap-1.5 rounded-md bg-white/18 px-2.5 text-[11px] font-medium text-[#f5f4ef] hover:bg-white/28 transition-colors cursor-pointer sm:h-9 sm:px-3 sm:text-xs"
            >
              <Minimize2 className="h-3.5 w-3.5" />
              <span>Shell</span>
            </button>
          </div>

          {/* Optional translucent touch controls for mobile/tablet screen-only play */}
          {showTouchPad && (
            <>
              <div className="fixed bottom-4 left-4 grid grid-cols-3 gap-1 select-none touch-none">
                <div />
                <button
                  type="button"
                  onPointerDown={(e) => { e.preventDefault(); handleBtnDown('up'); }}
                  onPointerUp={() => handleBtnUp('up')}
                  onPointerLeave={() => handleBtnUp('up')}
                  onPointerCancel={() => handleBtnUp('up')}
                  aria-label="Up"
                  className="flex h-12 w-12 items-center justify-center rounded-md bg-white/12 text-sm font-bold text-white/85 active:bg-white/28"
                >
                  ▲
                </button>
                <div />
                <button
                  type="button"
                  onPointerDown={(e) => { e.preventDefault(); handleBtnDown('left'); }}
                  onPointerUp={() => handleBtnUp('left')}
                  onPointerLeave={() => handleBtnUp('left')}
                  onPointerCancel={() => handleBtnUp('left')}
                  aria-label="Left"
                  className="flex h-12 w-12 items-center justify-center rounded-md bg-white/12 text-sm font-bold text-white/85 active:bg-white/28"
                >
                  ◀
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => { e.preventDefault(); handleBtnDown('down'); }}
                  onPointerUp={() => handleBtnUp('down')}
                  onPointerLeave={() => handleBtnUp('down')}
                  onPointerCancel={() => handleBtnUp('down')}
                  aria-label="Down"
                  className="flex h-12 w-12 items-center justify-center rounded-md bg-white/12 text-sm font-bold text-white/85 active:bg-white/28"
                >
                  ▼
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => { e.preventDefault(); handleBtnDown('right'); }}
                  onPointerUp={() => handleBtnUp('right')}
                  onPointerLeave={() => handleBtnUp('right')}
                  onPointerCancel={() => handleBtnUp('right')}
                  aria-label="Right"
                  className="flex h-12 w-12 items-center justify-center rounded-md bg-white/12 text-sm font-bold text-white/85 active:bg-white/28"
                >
                  ▶
                </button>
              </div>
              <div className="fixed bottom-4 right-4 flex flex-col items-end gap-2 select-none touch-none">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onPointerDown={(e) => { e.preventDefault(); handleBtnDown('select'); }}
                    onPointerUp={() => handleBtnUp('select')}
                    onPointerLeave={() => handleBtnUp('select')}
                    className="rounded-md bg-white/10 px-2.5 py-1 text-[10px] font-semibold text-white/80 active:bg-white/25"
                  >
                    MAP
                  </button>
                  <button
                    type="button"
                    onPointerDown={(e) => { e.preventDefault(); handleBtnDown('start'); }}
                    onPointerUp={() => handleBtnUp('start')}
                    onPointerLeave={() => handleBtnUp('start')}
                    className="rounded-md bg-white/10 px-2.5 py-1 text-[10px] font-semibold text-white/80 active:bg-white/25"
                  >
                    OK
                  </button>
                </div>
                <div className="flex gap-2.5">
                  <button
                    type="button"
                    onPointerDown={(e) => { e.preventDefault(); handleBtnDown('b'); }}
                    onPointerUp={() => handleBtnUp('b')}
                    onPointerLeave={() => handleBtnUp('b')}
                    onPointerCancel={() => handleBtnUp('b')}
                    className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15 text-xs font-bold text-white/90 active:bg-white/30"
                  >
                    B
                  </button>
                  <button
                    type="button"
                    onPointerDown={(e) => { e.preventDefault(); handleBtnDown('a'); }}
                    onPointerUp={() => handleBtnUp('a')}
                    onPointerLeave={() => handleBtnUp('a')}
                    onPointerCancel={() => handleBtnUp('a')}
                    className="flex h-12 w-12 items-center justify-center rounded-full bg-white/22 text-xs font-bold text-white active:bg-white/38"
                  >
                    A
                  </button>
                </div>
              </div>
            </>
          )}

          {/* Quick Spell & Potion pills (shifted up if touch pad visible) */}
          <div
            className={`fixed right-4 flex items-center gap-2 ${
              showTouchPad ? 'bottom-32' : 'bottom-4'
            }`}
          >
            {hud.mode === 'PLAYING' && hud.potions > 0 && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  handleUsePotion();
                }}
                disabled={hud.hp >= hud.maxHp && !hud.poisoned}
                className="flex h-9 items-center gap-1 rounded-full bg-white/12 px-3 text-[11px] font-medium text-[#ecebe6] hover:bg-white/22 disabled:opacity-35 cursor-pointer"
              >
                <span>Pot {hud.potions}</span>
              </button>
            )}
            {hud.spellsUnlocked.length > 1 && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  handleCycleSpell();
                }}
                aria-label={isId ? 'Ganti sihir' : 'Swap spell'}
                className="flex h-9 items-center rounded-full bg-white/12 px-2.5 text-[11px] font-medium text-[#ecebe6] hover:bg-white/22 transition-colors cursor-pointer whitespace-nowrap"
              >
                {isId ? 'Ganti' : 'Swap'}
              </button>
            )}
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                handleCastSpell();
              }}
              disabled={!canCast}
              aria-label={`Cast ${activeSpell.name}`}
              className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-[11px] font-semibold shadow-lg transition-all cursor-pointer whitespace-nowrap ${
                canCast
                  ? 'bg-[#f2f1ec]/90 text-[#15161a] hover:bg-[#f2f1ec] active:scale-95'
                  : 'bg-white/10 text-white/45 cursor-not-allowed'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{activeSpell.short}</span>
            </button>
          </div>
        </div>
      ) : (
        <main className="mx-auto grid w-full max-w-[1160px] grid-cols-1 items-center gap-8 lg:grid-cols-[1fr_auto_1fr]">
          {/* Left Panel: Display, Palette, Seed, Codex */}
          <aside className="order-2 flex flex-col gap-5 lg:order-1 lg:pr-6 lg:items-end lg:text-right">
            <div className="space-y-1">
              <h1 className="font-pixel text-sm tracking-wide text-[#f2f1ec]">
                MOSSCRYPT DX
              </h1>
              <p className="text-xs text-[#9c9ba3]">
                {isId ? 'Dungeon crawler 160×144 · B1–B10 & Endless' : 'Dungeon crawler 160×144 · B1–B10 & Endless'}
              </p>
            </div>

            <div className="w-full max-w-[235px] border-t border-white/10 pt-4 space-y-2">
              <div className="text-[11px] font-medium text-[#8b8a93]">
                {isId ? 'Mode tampilan' : 'Display mode'}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSetScreenOnly(false)}
                  className="flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-white/16 px-2.5 py-1.5 text-[11px] font-medium text-[#f5f4ef] ring-1 ring-white/35 cursor-pointer"
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  <span>Handheld</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSetScreenOnly(true)}
                  className="flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-white/[0.06] px-2.5 py-1.5 text-[11px] font-medium text-[#c9c8c0] hover:bg-white/14 hover:text-[#f5f4ef] transition-colors cursor-pointer"
                >
                  <Monitor className="h-3.5 w-3.5" />
                  <span>{isId ? 'Layar saja' : 'Screen only'}</span>
                </button>
              </div>
            </div>

            <div className="w-full max-w-[235px] border-t border-white/10 pt-4 space-y-2.5">
              <div className="text-[11px] font-medium text-[#8b8a93]">
                {isId ? 'Palet layar' : 'Screen palette'}
              </div>
              <div className="flex flex-wrap gap-2 lg:justify-end">
                {PALETTE_ORDER.map((id) => {
                  const p = PALETTES[id];
                  const active = id === paletteId;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handlePaletteSelect(id)}
                      className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-all cursor-pointer ${
                        active
                          ? 'bg-white/16 text-[#f5f4ef] ring-1 ring-white/40'
                          : 'bg-white/[0.04] text-[#9b9aa3] hover:bg-white/10 hover:text-[#e4e3de]'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-[2px] border border-black/40"
                        style={{ backgroundColor: p.hex[2] }}
                      />
                      <span>{p.short}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="w-full max-w-[235px] border-t border-white/10 pt-4 space-y-2.5">
              <div className="text-[11px] font-medium text-[#8b8a93]">
                {isId ? 'Skin bodi' : 'Shell skin'}
              </div>
              <div className="flex flex-wrap gap-2 lg:justify-end">
                {SHELL_SKIN_ORDER.map((id) => {
                  const sk = SHELL_SKINS[id];
                  const unlocked = !sk.unlockAchievement || hud.achievements.includes(sk.unlockAchievement);
                  const active = id === shellSkin;
                  return (
                    <button
                      key={id}
                      type="button"
                      disabled={!unlocked}
                      title={unlocked ? sk.label : isId ? sk.unlockHintId : sk.unlockHintEn}
                      onClick={() => handleShellSkinSelect(id)}
                      className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-all ${
                        !unlocked
                          ? 'bg-white/[0.02] text-[#66656f] opacity-55 cursor-not-allowed'
                          : active
                            ? 'bg-white/16 text-[#f5f4ef] ring-1 ring-white/40 cursor-pointer'
                            : 'bg-white/[0.04] text-[#9b9aa3] hover:bg-white/10 hover:text-[#e4e3de] cursor-pointer'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full border border-black/40"
                        style={{ backgroundColor: sk.swatch }}
                      />
                      <span>{sk.short}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Audio Volume & Music Track */}
            <div className="w-full max-w-[235px] border-t border-white/10 pt-4 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-[#8b8a93]">
                <span>{isId ? 'Volume' : 'Volume'}</span>
                <span className="font-mono-num text-[#c9c8c0]">
                  {muted ? '0%' : `${Math.round(volume * 100)}%`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (muted && v > 0) setMuted(audio.toggleMute());
                  handleVolumeChange(v);
                }}
                aria-label="Audio volume"
                className="w-full h-1.5 rounded-full accent-[#d9d7cf] bg-white/15 cursor-pointer"
              />
              <div className="grid grid-cols-3 gap-1.5 pt-1">
                {MUSIC_TRACKS.map((t) => {
                  const active = t.id === trackId;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleTrackChange(t.id)}
                      className={`whitespace-nowrap rounded-md px-2 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-white/16 text-[#f5f4ef] ring-1 ring-white/35'
                          : 'bg-white/[0.04] text-[#9b9aa3] hover:bg-white/10 hover:text-[#e4e3de]'
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional Seed for Endless Crypt */}
            <div className="w-full max-w-[235px] border-t border-white/10 pt-4 space-y-2">
              <label htmlFor="seed-box" className="block text-[11px] font-medium text-[#8b8a93]">
                {isId ? 'Seed Endless (opsional)' : 'Endless seed (optional)'}
              </label>
              <input
                id="seed-box"
                type="text"
                value={seedInput}
                onChange={(e) => handleSeedChange(e.target.value)}
                placeholder={isId ? 'Acak / misal: KRT7' : 'Random / e.g. KRT7'}
                maxLength={8}
                className="w-full rounded-md border border-white/10 bg-white/[0.05] px-2.5 py-1.5 font-mono-num text-xs text-[#f2f1ec] placeholder:text-[#66656f] focus:border-white/35 focus:outline-none lg:text-right"
              />
            </div>

            <div className="w-full max-w-[235px] border-t border-white/10 pt-4 flex flex-wrap gap-2 lg:justify-end">
              <button
                type="button"
                onClick={handleToggleMute}
                className="flex items-center gap-1.5 rounded-md bg-white/[0.06] px-2.5 py-1.5 text-xs font-medium text-[#dddcd6] hover:bg-white/12 transition-colors cursor-pointer"
              >
                {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                <span>{muted ? (isId ? 'Bisu' : 'Muted') : (isId ? 'Suara' : 'Sound')}</span>
              </button>
              <button
                type="button"
                onClick={() => setDotMatrix((v) => !v)}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  dotMatrix
                    ? 'bg-white/14 text-[#f2f1ec]'
                    : 'bg-white/[0.06] text-[#9b9aa3] hover:bg-white/12'
                }`}
              >
                <Grid3X3 className="h-3.5 w-3.5" />
                <span>Grid</span>
              </button>
              <button
                type="button"
                onClick={() => setGhosting((v) => !v)}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  ghosting
                    ? 'bg-white/14 text-[#f2f1ec]'
                    : 'bg-white/[0.06] text-[#9b9aa3] hover:bg-white/12'
                }`}
              >
                <Ghost className="h-3.5 w-3.5" />
                <span>Ghost</span>
              </button>
              <button
                type="button"
                onClick={() => setBorderFrame((v) => !v)}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  borderFrame
                    ? 'bg-white/14 text-[#f2f1ec]'
                    : 'bg-white/[0.06] text-[#9b9aa3] hover:bg-white/12'
                }`}
              >
                <Frame className="h-3.5 w-3.5" />
                <span>Frame</span>
              </button>
              <button
                type="button"
                onClick={() => setShowMinimap((v) => !v)}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  showMinimap
                    ? 'bg-white/14 text-[#f2f1ec]'
                    : 'bg-white/[0.06] text-[#9b9aa3] hover:bg-white/12'
                }`}
              >
                <MapIcon className="h-3.5 w-3.5" />
                <span>Mini</span>
              </button>
              <button
                type="button"
                onClick={() => setSmoothSteps((v) => !v)}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  smoothSteps
                    ? 'bg-white/14 text-[#f2f1ec]'
                    : 'bg-white/[0.06] text-[#9b9aa3] hover:bg-white/12'
                }`}
              >
                <span>{isId ? 'Halus' : 'Smooth'}</span>
              </button>
              <button
                type="button"
                onClick={() => setAmbienceOn((v) => !v)}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  ambienceOn
                    ? 'bg-white/14 text-[#f2f1ec]'
                    : 'bg-white/[0.06] text-[#9b9aa3] hover:bg-white/12'
                }`}
              >
                <span>Amb</span>
              </button>
              <button
                type="button"
                onClick={() => handleSetScreenOnly(true)}
                className="flex items-center gap-1.5 rounded-md bg-white/[0.06] px-2.5 py-1.5 text-xs font-medium text-[#dddcd6] hover:bg-white/12 transition-colors cursor-pointer"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                <span>{isId ? 'Penuh' : 'Full'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  engineRef.current?.handleButtonUp('a');
                  engineRef.current?.handleButtonUp('b');
                  setPressedBtn(null);
                  setCampOpen(true);
                }}
                className="flex items-center gap-1.5 rounded-md bg-white/[0.08] px-2.5 py-1.5 text-xs font-medium text-[#f2f1ec] hover:bg-white/15 transition-colors cursor-pointer"
              >
                <Flame className="h-3.5 w-3.5 text-[#e0b86b]" />
                <span>{claimableQuests > 0 ? `Camp (${claimableQuests})` : 'Camp'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  engineRef.current?.handleButtonUp('a');
                  engineRef.current?.handleButtonUp('b');
                  setPressedBtn(null);
                  setSavesOpen(true);
                }}
                className="flex items-center gap-1.5 rounded-md bg-white/[0.08] px-2.5 py-1.5 text-xs font-medium text-[#f2f1ec] hover:bg-white/15 transition-colors cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Saves</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  engineRef.current?.handleButtonUp('a');
                  engineRef.current?.handleButtonUp('b');
                  setPressedBtn(null);
                  setCodexOpen(true);
                }}
                className="flex items-center gap-1.5 rounded-md bg-white/[0.08] px-2.5 py-1.5 text-xs font-medium text-[#f2f1ec] hover:bg-white/15 transition-colors cursor-pointer"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Codex</span>
              </button>
              <button
                type="button"
                onClick={() => setLang((l) => (l === 'id' ? 'en' : 'id'))}
                className="rounded-md bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-semibold text-[#b8b7b0] hover:bg-white/12 transition-colors cursor-pointer"
              >
                {lang.toUpperCase()}
              </button>
            </div>
          </aside>

          {/* Center Focal Anchor: Playable Game Boy Console */}
          <section className="order-1 flex justify-center lg:order-2">
            <HandheldShell
              canvasRef={canvasRef}
              paletteId={paletteId}
              shellSkin={shellSkin}
              dotMatrix={dotMatrix}
              borderFrame={borderFrame}
              lowBattery={lowBattery}
              pressedBtn={pressedBtn}
              onBtnDown={handleBtnDown}
              onBtnUp={handleBtnUp}
              onCastSpell={handleCastSpell}
              spellReady={canCast}
              spellLabel={activeSpell.short}
            />
          </section>

          {/* Right Panel: Controls, Active Spell/Potion & Stats */}
          <aside className="order-3 flex flex-col gap-5 lg:pl-6">
            <div className="w-full max-w-[235px] border-t border-white/10 pt-4 lg:border-t-0 lg:pt-0 space-y-2 text-xs">
              <div className="text-[11px] font-medium text-[#8b8a93]">
                {isId ? 'Kontrol' : 'Controls'}
              </div>
              <div className="flex justify-between text-[#c9c8c0]">
                <span>{isId ? 'Gerak / Belok' : 'Move / Turn'}</span>
                <span className="font-mono-num text-[#8b8a93]">WASD</span>
              </div>
              <div className="flex justify-between text-[#c9c8c0]">
                <span>Strafe</span>
                <span className="font-mono-num text-[#8b8a93]">Q/E · L/R</span>
              </div>
              <div className="flex justify-between text-[#c9c8c0]">
                <span>{isId ? 'Tebas / Buka' : 'Slash / Open'}</span>
                <span className="font-mono-num text-[#8b8a93]">Space · Z</span>
              </div>
              <div className="flex justify-between text-[#c9c8c0]">
                <span>{isId ? 'Tahan: Berat' : 'Hold: Heavy'}</span>
                <span className="font-mono-num text-[#8b8a93]">Hold A</span>
              </div>
              <div className="flex justify-between text-[#c9c8c0]">
                <span>{isId ? 'Tahan / Parry' : 'Guard / Parry'}</span>
                <span className="font-mono-num text-[#8b8a93]">Shift · X</span>
              </div>
              <div className="flex justify-between text-[#c9c8c0]">
                <span>{isId ? 'Sihir / Ganti' : 'Spell / Swap'}</span>
                <span className="font-mono-num text-[#8b8a93]">C / V</span>
              </div>
              <div className="flex justify-between text-[#c9c8c0]">
                <span>Potion / Map</span>
                <span className="font-mono-num text-[#8b8a93]">F / M · N</span>
              </div>
              <div className="flex justify-between text-[#c9c8c0]">
                <span>{isId ? 'Layar saja / Bodi' : 'Screen / Shell'}</span>
                <span className="font-mono-num text-[#8b8a93]">G</span>
              </div>
              <p className="leading-relaxed text-[#bcbab4]">
                {isId
                  ? 'Hadapi musuh dan parry saat bar tebasan penuh. Tahan serang setelah parry untuk mengisi tebasan berat lebih cepat. Lepas guard untuk pulihkan stamina. Di bawah 15, kamu kelelahan selama 1 detik.'
                  : 'Face the enemy and parry as the melee meter fills. Hold attack after a parry to charge faster. Release guard to recover stamina. Below 15, you are exhausted for 1 second.'}
              </p>
              <p className="leading-relaxed text-[#bcbab4]">
                {isId
                  ? 'Regen MP menghabiskan cadangan per lantai. Kalahkan musuh untuk +10 MP.'
                  : 'MP regen draws from a limited reserve each floor. Kills restore 10 MP.'}
              </p>
              <div className="flex justify-between text-[#c9c8c0]">
                <span>{isId ? 'Cadangan MP' : 'MP reserve'}</span>
                <span>{hud.mpReserve}</span>
              </div>
              {hud.curseKillsLeft > 0 && (
                <p>{isId ? 'Kutukan tersisa' : 'Haste curse'} · {hud.curseKillsLeft} kills</p>
              )}
            </div>

            {/* Difficulty & Run Mutators */}
            {(() => {
              const inActiveRun =
                hud.mode === 'PLAYING' ||
                hud.mode === 'PAUSED' ||
                hud.mode === 'MAP' ||
                hud.mode === 'CHOICE' ||
                hud.mode === 'SHOP' ||
                hud.mode === 'ENCOUNTER';
              return (
                <div className="w-full max-w-[235px] border-t border-white/10 pt-4 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] font-medium text-[#8b8a93]">
                    <span>{isId ? 'Mode & Mutator' : 'Difficulty & Mutator'}</span>
                    {inActiveRun && (
                      <span className="text-[9px] text-[#72717a]">
                        {isId ? 'Terkunci saat run' : 'Locked mid-run'}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['normal', 'hardcore'] as DifficultyId[]).map((d) => {
                      const active = hud.difficulty === d;
                      return (
                        <button
                          key={d}
                          type="button"
                          disabled={inActiveRun}
                          onClick={() => handleDifficultySelect(d)}
                          className={`whitespace-nowrap rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors ${
                            inActiveRun ? 'cursor-not-allowed opacity-55' : 'cursor-pointer'
                          } ${
                            active
                              ? 'bg-white/16 text-[#f5f4ef] ring-1 ring-white/35'
                              : 'bg-white/[0.04] text-[#9b9aa3] hover:bg-white/10 hover:text-[#e4e3de]'
                          }`}
                        >
                          {d === 'normal' ? 'Normal' : 'Hardcore 2×'}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {MUTATORS.map((m) => {
                      const active = hud.mutator === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          disabled={inActiveRun}
                          title={isId ? m.descId : m.descEn}
                          onClick={() => handleMutatorSelect(m.id)}
                          className={`whitespace-nowrap rounded-md px-2 py-1 text-[10px] font-medium transition-colors ${
                            inActiveRun ? 'cursor-not-allowed opacity-55' : 'cursor-pointer'
                          } ${
                            active
                              ? 'bg-white/16 text-[#f5f4ef] ring-1 ring-white/35'
                              : 'bg-white/[0.04] text-[#9b9aa3] hover:bg-white/10 hover:text-[#e4e3de]'
                          }`}
                        >
                          {isId ? m.labelId : m.labelEn}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {hud.mode !== 'BOOT' && hud.mode !== 'TITLE' && hud.mode !== 'CLASS_SELECT' && (
              <div className="w-full max-w-[235px] border-t border-white/10 pt-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-[#8b8a93]">
                    {hud.isEndless ? 'Endless' : isId ? 'Stat Run' : 'Run Stats'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowStats((v) => !v)}
                    className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                      showStats
                        ? 'bg-white/14 text-[#f2f1ec]'
                        : 'bg-white/[0.04] text-[#9b9aa3] hover:bg-white/10'
                    }`}
                  >
                    <BarChart3 className="h-3 w-3" />
                    <span>{showStats ? (isId ? 'Tutup' : 'Hide') : (isId ? 'Lihat' : 'Show')}</span>
                  </button>
                </div>
                <div className="flex justify-between text-[#c9c8c0]">
                  <span>{hud.isEndless ? 'Endless' : isId ? 'Lantai' : 'Floor'}</span>
                  <span className="font-mono-num text-[#f2f1ec]">
                    {hud.floorName}
                  </span>
                </div>
                <div className="flex justify-between text-[#c9c8c0]">
                  <span>{isId ? 'Skor · Waktu' : 'Score · Time'}</span>
                  <span className="font-mono-num text-[#f2f1ec]">
                    {hud.score} · {formatTime(hud.elapsedSec)}
                  </span>
                </div>
                {showStats && (
                  <div className="space-y-1.5 rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-2 text-[10px]">
                    <div className="flex justify-between text-[#c9c8c0]">
                      <span className="text-[#8b8a93]">WPN</span>
                      <span className="font-medium text-[#f2f1ec]">{WEAPON_META[hud.weapon].short}</span>
                    </div>
                    <div className="flex justify-between text-[#c9c8c0]">
                      <span className="text-[#8b8a93]">OFF</span>
                      <span className="font-medium text-[#f2f1ec]">{OFFHAND_META[hud.offhand].short}</span>
                    </div>
                    <div className="flex justify-between text-[#c9c8c0]">
                      <span className="text-[#8b8a93]">ARM</span>
                      <span className="font-medium text-[#f2f1ec]">{ARMOR_META[hud.armor].short}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1 border-t border-white/10 pt-1.5 text-center font-mono-num">
                      <div>
                        <div className="text-[9px] text-[#7c7b84]">ATK</div>
                        <div className="text-[#f2f1ec]">{hud.atk}</div>
                      </div>
                      <div>
                        <div className="text-[9px] text-[#7c7b84]">DEF</div>
                        <div className="text-[#f2f1ec]">{hud.def}</div>
                      </div>
                      <div>
                        <div className="text-[9px] text-[#7c7b84]">CRT</div>
                        <div className="text-[#f2f1ec]">{Math.round(hud.critChance * 100)}%</div>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-1 border-t border-white/10 pt-1.5 text-center font-mono-num">
                      <div>
                        <div className="text-[9px] text-[#7c7b84]">KIL</div>
                        <div className="text-[#d5d4cc]">{hud.kills}</div>
                      </div>
                      <div>
                        <div className="text-[9px] text-[#7c7b84]">PRY</div>
                        <div className="text-[#d5d4cc]">{hud.parries}</div>
                      </div>
                      <div>
                        <div className="text-[9px] text-[#7c7b84]">SEC</div>
                        <div className="text-[#d5d4cc]">{hud.secrets}</div>
                      </div>
                    </div>
                    <div className="flex justify-between border-t border-white/10 pt-1 font-mono-num text-[9px] text-[#8b8a93]">
                      <span>CMB {hud.combosHit}</span>
                      <span className="text-[#c9c8c0]">{hud.seed}</span>
                    </div>
                  </div>
                )}
                {hud.poisoned && (
                  <div className="flex justify-between text-[11px] font-medium text-[#e0b86b]">
                    <span>{isId ? 'Status' : 'Status'}</span>
                    <span>{isId ? 'TERACUN (PSN)' : 'POISONED (PSN)'}</span>
                  </div>
                )}
                {hud.passiveRelics.length > 0 && (
                  <div className="space-y-1 pt-0.5">
                    <div className="text-[10px] font-medium text-[#8b8a93]">
                      {isId ? 'Relik aktif' : 'Active relics'}
                    </div>
                    <div className="space-y-1">
                      {hud.passiveRelics.map((rid) => {
                        const r = RELICS[rid];
                        return (
                          <div
                            key={rid}
                            className="flex justify-between gap-2 text-[10px] text-[#c9c8c0]"
                          >
                            <span className="whitespace-nowrap font-medium text-[#ecebe6]">{r.short}</span>
                            <span className="truncate text-[#8b8a93]">{isId ? r.descId : r.descEn}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleCastSpell}
                    disabled={!canCast}
                    className="flex flex-1 items-center justify-center gap-1 rounded-md bg-white/[0.1] py-2 text-[11px] font-medium text-[#f2f1ec] transition-colors hover:bg-white/16 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>{activeSpell.short}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleUsePotion}
                    disabled={hud.potions <= 0 || (hud.hp >= hud.maxHp && !hud.poisoned) || hud.mode !== 'PLAYING'}
                    className="flex-1 rounded-md bg-white/[0.08] py-2 text-[11px] font-medium text-[#f2f1ec] transition-colors hover:bg-white/15 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                  >
                    Potion ({hud.potions})
                  </button>
                </div>
                {hud.spellsUnlocked.length > 1 && (
                  <button
                    type="button"
                    onClick={handleCycleSpell}
                    className="w-full rounded-md bg-white/[0.04] py-1.5 text-[11px] text-[#b4b3ab] hover:bg-white/10 cursor-pointer"
                  >
                    {isId ? `Ganti sihir (${hud.spellsUnlocked.length})` : `Cycle spell (${hud.spellsUnlocked.length})`}
                  </button>
                )}
              </div>
            )}

            <div className="w-full max-w-[235px] border-t border-white/10 pt-4 space-y-1.5 text-xs text-[#8b8a93]">
              <div className="flex justify-between">
                <span>{isId ? 'Rekor skor' : 'Best score'}</span>
                <span className="font-mono-num text-[#d5d4cc]">{hud.bestScore}</span>
              </div>
              <div className="flex justify-between">
                <span>{isId ? 'Lantai terjauh' : 'Deepest floor'}</span>
                <span className="font-mono-num text-[#d5d4cc]">B{hud.bestFloor}</span>
              </div>
              <div className="flex justify-between">
                <span>{isId ? 'Pencapaian' : 'Achievements'}</span>
                <span className="font-mono-num text-[#d5d4cc]">
                  {hud.achievements.length} / {ACHIEVEMENTS.length}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Lore</span>
                <span className="font-mono-num text-[#d5d4cc]">
                  {hud.loreFound.length} / {LORE_ENTRIES.length}
                </span>
              </div>
              <p className="pt-2 text-[11px] leading-relaxed text-[#72717a]">
                {isId
                  ? 'Tip: gabungkan Frost + Fire (STEAM), Frost + Smite (SHATTER), atau Burn + Smite (OVERLOAD).'
                  : 'Tip: chain Frost + Fire (STEAM), Frost + Smite (SHATTER), or Burn + Smite (OVERLOAD).'}
              </p>
            </div>
          </aside>
        </main>
      )}

      <CodexModal
        open={codexOpen}
        onClose={() => setCodexOpen(false)}
        paletteId={paletteId}
        lang={lang}
        achievements={hud.achievements}
        bestiary={hud.bestiary}
        loreFound={hud.loreFound}
      />

      <CampModal
        open={campOpen}
        onClose={() => setCampOpen(false)}
        lang={lang}
        campShards={hud.campShards}
        campUpgrades={hud.campUpgrades}
        quests={hud.quests}
        onBuyUpgrade={(id: CampUpgradeId) => engineRef.current?.buyCampUpgrade(id)}
        onClaimQuest={(id: QuestId) => engineRef.current?.claimQuest(id)}
        onRefreshQuests={() => engineRef.current?.refreshQuests()}
      />

      <SaveSlotsModal
        open={savesOpen}
        onClose={() => setSavesOpen(false)}
        lang={lang}
        canSaveCurrent={canSaveCurrent}
        slots={hud.saveSlots}
        onSaveSlot={(idx, name) => engineRef.current?.saveRunToSlot(idx, name)}
        onLoadSlot={(slotId) => engineRef.current?.loadRunFromSlot(slotId)}
        onDeleteSlot={(slotId) => engineRef.current?.deleteRunSlot(slotId)}
        linkCode={engineRef.current?.exportLinkCode() ?? 'MCX-STORY1-N-none-knight-0'}
        onImportLinkCode={(code) => engineRef.current?.importLinkCode(code) ?? false}
      />
    </div>
  );
}
