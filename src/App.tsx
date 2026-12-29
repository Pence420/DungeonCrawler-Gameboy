import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Settings,
  Maximize,
  Minimize,
  Volume2,
  VolumeX,
  X,
  Menu,
  ChevronRight,
  ChevronLeft,
  Shield,
  Swords,
  ArrowUp,
  ArrowDown,
  CornerUpLeft,
  CornerUpRight,
  ArrowLeft,
  ArrowRight,
  Backpack,
  Map,
  FlaskConical,
  Wand,
  RotateCw,
  Pause,
  Play,
} from 'lucide-react';
import { portrait, PORTRAIT_SIZE } from './game/portraits';
import { candlelight } from './game/candlelight';
import { audio } from './game/audio';
import { GameEngine } from './game/engine';
import {
  HERO_CLASSES,
  CampUpgradeId,
  DifficultyId,
  HudSnapshot,
  MUSIC_TRACKS,
  MUTATORS,
  MusicTrackId,
  MutatorId,
  PALETTES,
  PALETTE_ORDER,
  PaletteId,
  QUEST_POOL,
  QuestId,
  SCREEN_H,
  SCREEN_W,
  VirtualButton,
  SPELLS,
} from './game/types';
import { CodexModal } from './components/CodexModal';
import { CampModal } from './components/CampModal';
import { SaveSlotsModal } from './components/SaveSlotsModal';

const INITIAL_HUD: HudSnapshot = {
  mode: 'TITLE',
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

function ClassPortrait({ hero, palette }: { hero: HudSnapshot['heroClass']; palette: PaletteId }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    const lit = palette === 'crypt';
    const colors = lit ? candlelight : PALETTES[palette].colors;
    const { w, h, data } = portrait(hero, 'calm', lit);
    const image = ctx.createImageData(w, h);
    data.forEach((index, i) => {
      if (index < 0) return;
      image.data.set(colors[index], i * 4);
      image.data[i * 4 + 3] = 255;
    });
    ctx.putImageData(image, 0, 0);
  }, [hero, palette]);
  return (
    <canvas className="class-portrait pixelated" ref={ref} width={PORTRAIT_SIZE} height={PORTRAIT_SIZE}
      aria-label={HERO_CLASSES[hero].name + ' portrait'} />
  );
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [paletteId, setPaletteId] = useState<PaletteId>('crypt');
  const [settings, setSettings] = useState(false);
  const [selected, setSelected] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const [ghosting, setGhosting] = useState(false);

  const [smoothSteps, setSmoothSteps] = useState(true);
  const [ambienceOn, setAmbienceOn] = useState(true);
  const [showMinimap, setShowMinimap] = useState(true);

  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.65);
  const [trackId, setTrackId] = useState<MusicTrackId>('auto');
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

  const title = hud.mode === 'TITLE';
  const choosing = hud.mode === 'CLASS_SELECT';
  const modal = settings || codexOpen || campOpen || savesOpen;
  const playing = hud.mode === 'PLAYING';
  const canSaveCurrent = playing || hud.mode === 'PAUSED' || hud.mode === 'MAP';
  const hero = HERO_CLASSES[hud.heroClass];

  useEffect(() => {
    const node = stage.current!;
    const observer = new ResizeObserver(() => {
      engineRef.current?.setViewportWidth((SCREEN_H * node.clientWidth) / Math.max(1, node.clientHeight));
    });
    observer.observe(node);
    const sync = () => setIsBrowserFs(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', sync);
    return () => {
      observer.disconnect();
      document.removeEventListener('fullscreenchange', sync);
    };
  }, []);
  useEffect(() => {
    engineRef.current?.setSuspended(modal);
  }, [modal]);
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

  const handlePaletteSelect = useCallback((id: PaletteId) => {
    setPaletteId(id);
    engineRef.current?.setPalette(id);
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

  const handleSeedChange = (val: string) => {
    const clean = val
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 8);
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
      if (k === 'tab' || k === 'm') return 'select';
      if (k === 'enter' || k === 'p' || k === 'escape') return 'start';
      return null;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (modal) {
        if (e.key === 'Escape') {
          if (campOpen || savesOpen || codexOpen) {
            setCampOpen(false);
            setSavesOpen(false);
            setCodexOpen(false);
          } else setSettings(false);
        }
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLButtonElement && ['Enter', ' '].includes(e.key)) return;
      if (title) {
        const k = e.key.toLowerCase();
        if (['w', 'arrowup', 's', 'arrowdown'].includes(k)) {
          e.preventDefault();
          if (e.target instanceof HTMLButtonElement) e.target.blur();
          setSelected((i) => (i + (['w', 'arrowup'].includes(k) ? 4 : 1)) % 5);
          return;
        }
        if (['enter', ' ', 'z', 'j'].includes(k)) {
          e.preventDefault();
          if (!e.repeat) actions[selected][1]();
          return;
        }
        if (k !== 'g') return;
      }
      if (choosing && e.key === 'Escape') {
        handleBtnDown('b');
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
      if (k === 'i' || k === '1' || k === '2') {
        e.preventDefault();
        if (k === 'i') engineRef.current?.togglePack();
        else engineRef.current?.useQuick(k === '1' ? 0 : 1);
        return;
      }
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
      if (k === 'f' || k === 'h') {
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
        handleToggleBrowserFullscreen();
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
      engineRef.current?.releaseInputs();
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
  }, [handleBtnDown, handleBtnUp, codexOpen, campOpen, savesOpen, settings, title, choosing, selected]);

  const tap = (btn: VirtualButton) => {
    handleBtnDown(btn);
    handleBtnUp(btn);
  };
  const actions: [string, () => void][] = [
    ['New Run', () => tap('start')],
    ['Load Run', () => setSavesOpen(true)],
    ['Camp', () => setCampOpen(true)],
    ['Codex', () => setCodexOpen(true)],
    ['Settings', () => setSettings(true)],
  ];
  const pad = (btn: VirtualButton, label: string, content: React.ReactNode) => (
    <button
      aria-label={label}
      title={label}
      data-held={pressedBtn === btn}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        handleBtnDown(btn);
      }}
      onLostPointerCapture={() => handleBtnUp(btn)}
      onClick={(e) => {
        if (!e.detail) tap(btn);
      }}
    >
      {content}
    </button>
  );

  return (
    <div
      className="game"
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (e.target instanceof Element && e.target.closest('button')) e.preventDefault();
      }}
    >
      <div className={'stage ' + (showTouchPad ? 'touch' : '') + (hud.mode === 'PACK' ? ' packing' : '')} ref={stage}>
        <canvas
          ref={canvasRef}
          width={SCREEN_W}
          height={SCREEN_H}
          className="pixelated"
          aria-label="Mosscrypt dungeon"
          onPointerDown={(e) => {
            const canvas = e.currentTarget;
            const rect = canvas.getBoundingClientRect();
            if (engineRef.current?.clickPack(
              (e.clientX - rect.left) * canvas.width / rect.width,
              (e.clientY - rect.top) * canvas.height / rect.height,
              e.button === 2
            )) return;
            if (!showTouchPad) {
              e.currentTarget.setPointerCapture(e.pointerId);
              handleBtnDown(e.button === 2 ? 'b' : 'a');
            }
          }}
          onPointerUp={(e) => handleBtnUp(e.button === 2 ? 'b' : 'a')}
          onPointerCancel={() => engineRef.current?.releaseInputs()}
        />
      </div>
      {(title || choosing) && (
        <main className="gate">
          <div className="ritual">
            {choosing ? <ClassPortrait hero={hud.heroClass} palette={paletteId} /> : (
              <svg className="crest" viewBox="0 0 260 68" aria-hidden="true">
                <path
                  d="M0 38H105L111 41M260 38H155L149 41M49 38l5-2 5 2-5 2zM211 38l-5-2-5 2 5 2z"
                  stroke="currentColor"
                  fill="none"
                />
                <circle cx="130" cy="33" r="18" fill="none" stroke="currentColor" />
                <path
                  fill="currentColor"
                  d="M130 0l4 6-3 5 1 10 12 3 7-4-6 9-12-3v19l-3 19-3-19V26l-12 3-6-9 7 4 12-3 1-10-3-5z"
                />
                <path fill="#bc4328" d="M130 20l3 5-3 6-3-6z" />
              </svg>
            )}
            {title ? (
              <>
                <h1>Mosscrypt</h1>
                <div className="rule">
                  <b>◆</b>
                </div>
                <nav>
                  {actions.map(([name, fn], i) => (
                    <button
                      key={name}
                      onClick={fn}
                      onPointerMove={() => setSelected(i)}
                      onFocus={() => setSelected(i)}
                      className={selected === i ? 'lit' : ''}
                    >
                      {name}
                    </button>
                  ))}
                </nav>
              </>
            ) : (
              <>
                <h2>Choose your class</h2>
                <div className="rule">
                  <b>◆</b>
                </div>
                <div className="pick">
                  <button aria-label="Previous class" onClick={() => tap('left')}>
                    <ChevronLeft />
                  </button>
                  {hero.name}
                  <button aria-label="Next class" onClick={() => tap('right')}>
                    <ChevronRight />
                  </button>
                </div>
                <p>{hero.perk}</p>
                <p className="bindings">
                  WASD move & turn · Q/E strafe
                  <br />Z attack · X guard · I pack
                </p>
                <button className="mode" onClick={() => tap('up')}>
                  ↕　{hud.isEndless ? 'Endless' : 'Descent · 10 floors'}
                </button>
                <button className="lit" onClick={() => tap('start')}>
                  Enter crypt
                </button>
                <button onClick={() => tap('b')}>Back</button>
              </>
            )}
          </div>
          <footer>
            {title ? '↑ ↓  Navigate    ·    Enter  Select' : '← →  Class    ·    ↑ ↓  Mode    ·    Enter  Begin'}
          </footer>
        </main>
      )}
      <div className={'tools ' + (!title && !choosing ? 'compact' : '')}>
        {(title || choosing) && (
          <button onClick={handleToggleMute} aria-label={muted ? 'Unmute' : 'Mute'}>
            {muted ? <VolumeX /> : <Volume2 />}
          </button>
        )}
        {document.fullscreenEnabled && (title || choosing) && (
          <button onClick={handleToggleBrowserFullscreen} aria-label="Fullscreen (G)">
            {isBrowserFs ? <Minimize /> : <Maximize />}
          </button>
        )}
        {!title && hud.mode !== 'PACK' && (
          <button onClick={() => setSettings(true)} aria-label="Menu" title="Settings and controls">
            {choosing ? <Settings /> : <Menu />}
          </button>
        )}
      </div>
      {showTouchPad && hud.mode === 'PACK' && (
        <div className="pack-controls">
          <button aria-label="Previous action" onClick={() => tap('left')}><ArrowLeft /></button>
          <button aria-label="Next action" onClick={() => tap('right')}><ArrowRight /></button>
          <button onClick={() => tap('a')}>Confirm</button>
          <button onClick={() => tap('b')}>Back</button>
          <button aria-label="Close pack" onClick={() => engineRef.current?.togglePack()}><X /></button>
        </div>
      )}
      {!title && !choosing && hud.mode !== 'PACK' && showTouchPad && (
        <div className="pad">
          <aside className="touch-info">
            <span>{hud.floorName}</span>
            <span>{formatTime(hud.elapsedSec)}</span>
          </aside>
          <div>
            {pad('strafeLeft', 'Strafe left', <ArrowLeft />)}
            {pad('up', 'Forward', <ArrowUp />)}
            {pad('strafeRight', 'Strafe right', <ArrowRight />)}
            {pad('left', 'Turn left', <CornerUpLeft />)}
            {pad('down', 'Back', <ArrowDown />)}
            {pad('right', 'Turn right', <CornerUpRight />)}
          </div>
          <div>
            <button aria-label="Pack" onClick={() => engineRef.current?.togglePack()}>
              <Backpack />
            </button>
            {pad('select', 'Map / Select', <Map />)}
            {pad('start', 'Pause / Start', playing ? <Pause /> : <Play />)}
            <button aria-label="Heal" onClick={() => engineRef.current?.usePotion()}>
              <FlaskConical />
            </button>
            <button aria-label="Cast" onClick={() => engineRef.current?.castSpell()}>
              <Wand />
            </button>
            <button aria-label="Cycle spell" onClick={() => engineRef.current?.cycleSpell()}>
              <RotateCw />
            </button>
          </div>
          <div>
            {pad('b', 'Guard / Back', playing ? <Shield /> : 'X')}
            {pad('a', 'Attack / Confirm', playing ? <Swords /> : 'Z')}
          </div>
        </div>
      )}
      {settings && (
        <section className="veil" onClick={() => setSettings(false)}>
          <div role="dialog" aria-label="Settings" className="prefs" onClick={(e) => e.stopPropagation()}>
            <button className="close" aria-label="Close settings" onClick={() => setSettings(false)}>
              <X />
            </button>
            <h2>{title || choosing ? 'Settings' : hud.floorName}</h2>
            {!title && !choosing && (
              <>
                <p>
                  {hud.seed} · {formatTime(hud.elapsedSec)} · {hud.gold} gold · {hud.score} pts ·{' '}
                  {SPELLS[hud.spell].name}
                </p>
                <div className="links">
                  <button onClick={() => setSavesOpen(true)}>Save / Load</button>
                  <button onClick={() => setCampOpen(true)}>Camp</button>
                  <button onClick={() => setCodexOpen(true)}>Codex</button>
                </div>
              </>
            )}
            {(title || choosing) && (
              <>
                <label>
                  Difficulty
                  <select
                    value={hud.difficulty}
                    onChange={(e) => handleDifficultySelect(e.target.value as DifficultyId)}
                  >
                    <option value="normal">Normal</option>
                    <option value="hardcore">Hardcore</option>
                  </select>
                </label>
                <label>
                  Mutator
                  <select value={hud.mutator} onChange={(e) => handleMutatorSelect(e.target.value as MutatorId)}>
                    {MUTATORS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.labelEn}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Seed
                  <input
                    placeholder="Random"
                    value={seedInput}
                    onChange={(e) => handleSeedChange(e.target.value)}
                  />
                </label>
              </>
            )}
            <label>
              Palette
              <select value={paletteId} onChange={(e) => handlePaletteSelect(e.target.value as PaletteId)}>
                {PALETTE_ORDER.map((id) => (
                  <option key={id} value={id}>
                    {PALETTES[id].name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Volume
              <input
                type="range"
                min="0"
                max="1"
                step=".05"
                value={volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
              />
            </label>
            <label>
              Music
              <select value={trackId} onChange={(e) => handleTrackChange(e.target.value as MusicTrackId)}>
                {MUSIC_TRACKS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Camp & codex
              <select value={lang} onChange={(e) => setLang(e.target.value as 'id' | 'en')}>
                <option value="id">Indonesia</option>
                <option value="en">English</option>
              </select>
            </label>
            <div className="links">
              <button onClick={handleToggleMute}>{muted ? 'Unmute' : 'Mute'}</button>
              {document.fullscreenEnabled && (
                <button onClick={handleToggleBrowserFullscreen}>{isBrowserFs ? 'Window' : 'Fullscreen'}</button>
              )}
              <button aria-pressed={showTouchPad} onClick={() => setShowTouchPad(!showTouchPad)}>
                Touch
              </button>
              <button aria-pressed={smoothSteps} onClick={() => setSmoothSteps(!smoothSteps)}>
                Smooth steps
              </button>
              <button aria-pressed={ghosting} onClick={() => setGhosting(!ghosting)}>
                Ghosting
              </button>
              <button aria-pressed={showMinimap} onClick={() => setShowMinimap(!showMinimap)}>
                Minimap
              </button>
              <button aria-pressed={ambienceOn} onClick={() => setAmbienceOn(!ambienceOn)}>
                Ambience
              </button>
            </div>
            <p>
              W S move · A D turn · Q E strafe
              <br />Z / Space / click attack · Hold to charge · X / Shift / right click guard
              <br />Parry, then tap attack to shove a non-boss into walls or raised spikes
              <br />F potion · V cycle · C cast · I pack · 1 / 2 quick use
              <br />M map · N minimap · Esc pause · G fullscreen
            </p>
          </div>
        </section>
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
        onLoadSlot={(slotId) => {
          if (engineRef.current?.loadRunFromSlot(slotId)) setSettings(false);
        }}
        onDeleteSlot={(slotId) => engineRef.current?.deleteRunSlot(slotId)}
        linkCode={engineRef.current?.exportLinkCode() ?? 'MCX-STORY1-N-none-knight-0'}
        onImportLinkCode={(code) => {
          if (!engineRef.current?.importLinkCode(code)) return false;
          setSettings(false);
          setSeedInput(code.split('-')[1].toUpperCase());
          return true;
        }}
      />
    </div>
  );
}
