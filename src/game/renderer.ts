import { isTileBlockingRay } from './dungeon';
import { drawOutlinedText, drawPixelText } from './font';
import { SPRITES, Sprite, WALL_TEXTURES, blitSprite } from './textures';
import {
  BiomeId,
  DifficultyId,
  EncounterState,
  Enemy,
  FloorData,
  FloatingText,
  GameMode,
  HERO_CLASSES,
  HERO_CLASS_ORDER,
  HUD_H,
  HUD_Y,
  HeroClassId,
  MUTATORS,
  MutatorId,
  PALETTES,
  PaletteId,
  Particle,
  PlayerState,
  Projectile,
  SCREEN_H,
  SCREEN_W,
  SPELLS,
  SaveData,
  ShopItem,
  TEX_SIZE,
  TileType,
  UpgradeChoice,
  VIEW_H,
  getEffectiveSpellMpCost,
} from './types';

const BAYER4 = [
  0 / 16, 8 / 16, 2 / 16, 10 / 16,
  12 / 16, 4 / 16, 14 / 16, 6 / 16,
  3 / 16, 11 / 16, 1 / 16, 9 / 16,
  15 / 16, 7 / 16, 13 / 16, 5 / 16,
];

function bayer(x: number, y: number): number {
  return BAYER4[((y & 3) << 2) | (x & 3)];
}

function shadeWithDither(rawShade: number, light: number, sx: number, sy: number): number {
  const scaled = rawShade * light;
  const base = Math.floor(scaled);
  const frac = scaled - base;
  const out = frac > bayer(sx, sy) ? base + 1 : base;
  return out < 0 ? 0 : out > 3 ? 3 : out;
}

export interface RenderState {
  mode: GameMode;
  bootTime: number;
  floor: FloorData;
  player: PlayerState;
  projectiles: Projectile[];
  particles: Particle[];
  floatingTexts: FloatingText[];
  time: number;
  shakeX: number;
  shakeY: number;
  paletteId: PaletteId;
  prompt: string | null;
  bossActive: Enemy | null;
  choices: UpgradeChoice[];
  choiceIndex: number;
  shopItems: ShopItem[];
  shopIndex: number;
  encounter: EncounterState | null;
  encounterIndex: number;
  classCursor: HeroClassId;
  selectEndless: boolean;
  selectDifficulty: DifficultyId;
  selectMutator: MutatorId;
  victoryChoice: number;
  toastText: string | null;
  toastTimer: number;
  lightningFlash: number;
  transitionAlpha: number;
  transitionLabel: string;
  save: SaveData;
  elapsedSec: number;
  titleCamX: number;
  titleCamY: number;
  titleCamAngle: number;
  screenFlash: number;
  screenFlashShade: 0 | 3;
  ghosting: boolean;
  showMinimap: boolean;
}

export class GameBoyRenderer {
  private fb = new Uint8Array(SCREEN_W * SCREEN_H);
  private zBuffer = new Float32Array(SCREEN_W);
  private imgData: ImageData | null = null;
  private ghostBuf = new Float32Array(SCREEN_W * SCREEN_H * 3);
  private ghostReady = false;
  private lightGrid = new Float32Array(25 * 25);

  private ensureImageData(ctx: CanvasRenderingContext2D): ImageData {
    if (!this.imgData) {
      this.imgData = ctx.createImageData(SCREEN_W, SCREEN_H);
    }
    return this.imgData;
  }

  private putPixel(x: number, y: number, c: number): void {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix >= 0 && ix < SCREEN_W && iy >= 0 && iy < SCREEN_H) {
      this.fb[iy * SCREEN_W + ix] = c & 3;
    }
  }

  private fillRect(x: number, y: number, w: number, h: number, c: number): void {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(SCREEN_W, Math.floor(x + w));
    const y1 = Math.min(SCREEN_H, Math.floor(y + h));
    for (let py = y0; py < y1; py++) {
      const row = py * SCREEN_W;
      for (let px = x0; px < x1; px++) {
        this.fb[row + px] = c & 3;
      }
    }
  }

  private ditherRect(x: number, y: number, w: number, h: number, c: number, density: number): void {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(SCREEN_W, Math.floor(x + w));
    const y1 = Math.min(SCREEN_H, Math.floor(y + h));
    for (let py = y0; py < y1; py++) {
      const row = py * SCREEN_W;
      for (let px = x0; px < x1; px++) {
        if (bayer(px, py) < density) {
          this.fb[row + px] = c & 3;
        }
      }
    }
  }

  private drawBox(x: number, y: number, w: number, h: number, fill: number, borderOuter: number, borderInner: number): void {
    this.fillRect(x, y, w, h, fill);
    this.fillRect(x, y, w, 1, borderOuter);
    this.fillRect(x, y + h - 1, w, 1, borderOuter);
    this.fillRect(x, y, 1, h, borderOuter);
    this.fillRect(x + w - 1, y, 1, h, borderOuter);
    if (w > 4 && h > 4) {
      this.fillRect(x + 1, y + 1, w - 2, 1, borderInner);
      this.fillRect(x + 1, y + h - 2, w - 2, 1, borderInner);
      this.fillRect(x + 1, y + 1, 1, h - 2, borderInner);
      this.fillRect(x + w - 2, y + 1, 1, h - 2, borderInner);
    }
  }

  private buildTorchLightGrid(floor: FloorData, player: PlayerState, time: number): void {
    const w = floor.width;
    const h = floor.height;
    const needed = w * h;
    if (this.lightGrid.length < needed) this.lightGrid = new Float32Array(needed);
    this.lightGrid.fill(0, 0, needed);

    const hasLantern = player.passiveRelics.includes('lantern');
    const flicker = Math.sin(time * 9.5) * 0.06 + Math.sin(time * 17.3) * 0.04;

    if (hasLantern) {
      const px = player.gx;
      const py = player.gy;
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          const nx = px + dx;
          const ny = py + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const d = Math.hypot(dx, dy);
          if (d <= 3.2) {
            const boost = 0.48 * (1 - d / 3.8);
            const idx = ny * w + nx;
            if (boost > this.lightGrid[idx]) this.lightGrid[idx] = boost;
          }
        }
      }
    }

    for (const p of floor.props) {
      if (
        p.kind !== 'torch' &&
        p.kind !== 'brazier' &&
        p.kind !== 'crystal' &&
        p.kind !== 'shrine' &&
        p.kind !== 'relic' &&
        p.kind !== 'merchant' &&
        p.kind !== 'ether'
      ) continue;
      const strength =
        p.kind === 'torch' || p.kind === 'brazier'
          ? 0.62 + flicker
          : p.kind === 'crystal'
            ? 0.48 + Math.sin(time * 5 + (p.bobOffset ?? 0)) * 0.08
            : p.kind === 'merchant'
              ? 0.46 + flicker * 0.5
              : 0.36 + Math.sin(time * 4) * 0.05;
      const rad = p.kind === 'torch' || p.kind === 'brazier' ? 3 : 2;
      for (let dy = -rad; dy <= rad; dy++) {
        for (let dx = -rad; dx <= rad; dx++) {
          const nx = p.gx + dx;
          const ny = p.gy + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const d2 = dx * dx + dy * dy;
          if (d2 <= rad * rad + 0.5) {
            const boost = strength * (1 - Math.sqrt(d2) / (rad + 0.8));
            const idx = ny * w + nx;
            if (boost > this.lightGrid[idx]) this.lightGrid[idx] = boost;
          }
        }
      }
    }
  }

  private sampleTorchLight(floor: FloorData, wx: number, wy: number): number {
    const gx = Math.floor(wx);
    const gy = Math.floor(wy);
    if (gx < 0 || gy < 0 || gx >= floor.width || gy >= floor.height) return 0;
    return this.lightGrid[gy * floor.width + gx] ?? 0;
  }

  public render(ctx: CanvasRenderingContext2D, st: RenderState): void {
    if (st.mode === 'BOOT') {
      this.renderBootScreen(st);
      this.blitToCanvas(ctx, st.paletteId, st.ghosting);
      return;
    }

    const { floor, player, time } = st;
    this.buildTorchLightGrid(floor, player, time);

    const isBackdropMode = st.mode === 'TITLE' || st.mode === 'CLASS_SELECT';
    const camX = isBackdropMode ? st.titleCamX : player.x + player.bumpX;
    const camY = isBackdropMode ? st.titleCamY : player.y + player.bumpY;
    const camAngle = isBackdropMode ? st.titleCamAngle : player.angle;
    const stepBounce =
      !isBackdropMode && player.moveT < 1 ? Math.sin(player.moveT * Math.PI) * 1.4 : 0;
    const bobOffset = isBackdropMode
      ? Math.sin(time * 1.4) * 1.2
      : Math.sin(player.bobPhase) * 1.5 - stepBounce;
    const viewH = isBackdropMode ? SCREEN_H : VIEW_H;
    const horizon = Math.floor(viewH / 2 + bobOffset + st.shakeY);

    const isDark = !isBackdropMode && player.mutator === 'darkness';
    const hasLantern = player.passiveRelics.includes('lantern');
    const lightBias = isDark ? (hasLantern ? 0.72 : 0.45) : hasLantern ? 1.12 : 1.0;

    // 1. Raycast floor, ceiling & walls (with animated sliding doors!)
    this.renderWorld3D(floor, camX, camY, camAngle, horizon, viewH, st.shakeX, time, lightBias);

    // 2. Z-sorted sprites
    this.renderSprites3D(st, camX, camY, camAngle, horizon, viewH, lightBias);

    // 3. Ambient biome atmosphere particles
    this.renderBiomeAtmosphere(floor.biome, time, viewH);

    // 4. Active combat/spell particles
    for (const pt of st.particles) {
      if (pt.y < viewH) {
        this.fillRect(pt.x + st.shakeX, pt.y + st.shakeY, pt.size, pt.size, pt.color);
      }
    }

    // 5. Lightning bolt flash
    if (st.lightningFlash > 0 && !isBackdropMode) {
      const boltX = Math.floor(SCREEN_W / 2 + Math.sin(time * 40) * 6);
      for (let y = 0; y < VIEW_H - 20; y += 6) {
        const j = Math.floor(Math.sin(y * 0.4 + time * 55) * 5);
        this.fillRect(boltX + j, y, 2, 7, 3);
      }
    }

    // 6. Unique First-person weapon/shield viewmodel + recoil
    if (!isBackdropMode) {
      this.renderWeaponViewmodel(player, time, st.shakeX, st.shakeY);
    }

    // 7. Scrolling Top N-E-S-W Compass Bar during play!
    if (st.mode === 'PLAYING') {
      this.renderCompassBar(floor, player, time);
      if (st.showMinimap) {
        this.renderCornerMinimap(floor, player, time);
      }
    }

    // 8. Boss HP bar (placed cleanly beneath compass bar!)
    if (st.mode === 'PLAYING' && st.bossActive && st.bossActive.hp > 0) {
      this.renderBossBar(st.bossActive);
    }

    // 9. Contextual prompt
    if (st.mode === 'PLAYING' && st.prompt) {
      const pw = st.prompt.length * 4 + 8;
      const px = Math.floor(SCREEN_W / 2 - pw / 2);
      const py = VIEW_H - 13;
      this.fillRect(px, py, pw, 9, 0);
      this.fillRect(px, py, pw, 1, 2);
      this.fillRect(px, py + 8, pw, 1, 2);
      drawPixelText(this.fb, SCREEN_W, SCREEN_H, st.prompt, SCREEN_W / 2, py + 2, 3, 1, undefined, 'center');
    }

    // 10. Floating combat text
    if (st.mode === 'PLAYING') {
      for (const ft of st.floatingTexts) {
        drawOutlinedText(this.fb, SCREEN_W, SCREEN_H, ft.text, ft.x, ft.y, ft.color, 0, 1, 'center');
      }
    }

    // 11. Flashes (hurt/heal/spell)
    if (st.screenFlash > 0) {
      this.ditherRect(0, 0, SCREEN_W, viewH, st.screenFlashShade, Math.min(0.85, st.screenFlash));
    } else if (player.hurtFlash > 0 && st.mode === 'PLAYING') {
      const f = Math.min(0.65, player.hurtFlash * 1.4);
      this.ditherRect(0, 0, SCREEN_W, 8, 0, f);
      this.ditherRect(0, viewH - 8, SCREEN_W, 8, 0, f);
      this.ditherRect(0, 0, 10, viewH, 0, f);
      this.ditherRect(SCREEN_W - 10, 0, 10, viewH, 0, f);
    } else if (player.healFlash > 0 && st.mode === 'PLAYING') {
      this.ditherRect(0, 0, SCREEN_W, viewH, 3, Math.min(0.42, player.healFlash));
    }

    // 12. Bottom 32px Game Boy HUD
    if (!isBackdropMode) {
      this.renderHUD(st);
    }

    // 13. Overlays
    if (st.mode === 'TITLE') this.renderTitleOverlay(st);
    else if (st.mode === 'CLASS_SELECT') this.renderClassSelectOverlay(st);
    else if (st.mode === 'MAP') this.renderFullMapOverlay(st);
    else if (st.mode === 'PAUSED') this.renderPauseOverlay(st);
    else if (st.mode === 'CHOICE') this.renderChoiceOverlay(st);
    else if (st.mode === 'SHOP') this.renderShopOverlay(st);
    else if (st.mode === 'ENCOUNTER' && st.encounter) this.renderEncounterOverlay(st);
    else if (st.mode === 'VICTORY') this.renderVictoryOverlay(st);
    else if (st.mode === 'GAME_OVER') this.renderGameOverOverlay(st);

    // 14. Achievement unlock toast
    if (st.toastText && st.toastTimer > 0) {
      const tw = Math.min(SCREEN_W - 12, st.toastText.length * 4 + 14);
      const tx = Math.floor((SCREEN_W - tw) / 2);
      const topY = st.mode === 'PLAYING' ? 12 : 3;
      const slide = st.toastTimer > 2.4 ? Math.floor((2.7 - st.toastTimer) * 40 - 12) : topY;
      const ry = Math.min(topY, slide);
      this.drawBox(tx, ry, tw, 11, 0, 3, 2);
      drawPixelText(this.fb, SCREEN_W, SCREEN_H, st.toastText, SCREEN_W / 2, ry + 3, 3, 1, undefined, 'center');
    }

    // 15. Transition wipe
    if (st.transitionAlpha > 0.01) {
      this.ditherRect(0, 0, SCREEN_W, SCREEN_H, 0, st.transitionAlpha);
      if (st.transitionAlpha > 0.65 && st.transitionLabel) {
        drawOutlinedText(this.fb, SCREEN_W, SCREEN_H, st.transitionLabel, SCREEN_W / 2, SCREEN_H / 2 - 4, 3, 0, 1, 'center');
      }
    }

    this.blitToCanvas(ctx, st.paletteId, st.ghosting);
  }

  private blitToCanvas(ctx: CanvasRenderingContext2D, paletteId: PaletteId, ghosting: boolean): void {
    const pal = PALETTES[paletteId].colors;
    const img = this.ensureImageData(ctx);
    const out = img.data;
    if (ghosting) {
      const keep = this.ghostReady ? 0.34 : 0;
      const fresh = 1 - keep;
      for (let i = 0; i < SCREEN_W * SCREEN_H; i++) {
        const rgb = pal[this.fb[i] & 3];
        const g = i * 3;
        const r = this.ghostBuf[g] * keep + rgb[0] * fresh;
        const gr = this.ghostBuf[g + 1] * keep + rgb[1] * fresh;
        const b = this.ghostBuf[g + 2] * keep + rgb[2] * fresh;
        this.ghostBuf[g] = r;
        this.ghostBuf[g + 1] = gr;
        this.ghostBuf[g + 2] = b;
        const o = i << 2;
        out[o] = r;
        out[o + 1] = gr;
        out[o + 2] = b;
        out[o + 3] = 255;
      }
      this.ghostReady = true;
    } else {
      this.ghostReady = false;
      for (let i = 0; i < SCREEN_W * SCREEN_H; i++) {
        const rgb = pal[this.fb[i] & 3];
        const o = i << 2;
        out[o] = rgb[0];
        out[o + 1] = rgb[1];
        out[o + 2] = rgb[2];
        out[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  /** Classic authentic Game Boy cartridge drop-down boot logo! */
  private renderBootScreen(st: RenderState): void {
    this.fillRect(0, 0, SCREEN_W, SCREEN_H, 3);
    const t = st.bootTime;
    const progress = Math.min(1, t / 0.85);
    const y = Math.floor(-24 + progress * (SCREEN_H / 2 + 16));
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, 'MOSSCRYPT', SCREEN_W / 2, y, 0, 2, undefined, 'center');

    // Crisp sparkle glint after landing
    if (t > 0.85 && t < 1.35) {
      const gx = 32 + Math.floor(((t - 0.85) / 0.5) * 96);
      this.fillRect(gx, y - 2, 3, 18, 2);
      this.fillRect(gx + 1, y - 2, 1, 18, 3);
    }
    if (t > 0.9) {
      drawPixelText(this.fb, SCREEN_W, SCREEN_H, 'DX CARTRIDGE', SCREEN_W / 2, y + 16, 1, 1, undefined, 'center');
    }
  }

  /** Scrolling N · E · S · W compass strip at top of 3D view + Wayfinder stairs dot */
  private renderCompassBar(floor: FloorData, player: PlayerState, time: number): void {
    const barW = 84;
    const bx = Math.floor((SCREEN_W - barW) / 2);
    this.fillRect(bx, 0, barW, 9, 0);
    this.fillRect(bx, 9, barW, 1, 1);
    // center caret
    this.putPixel(SCREEN_W / 2, 0, 3);

    const cardinals: { label: string; angle: number }[] = [
      { label: 'N', angle: -Math.PI / 2 },
      { label: 'E', angle: 0 },
      { label: 'S', angle: Math.PI / 2 },
      { label: 'W', angle: Math.PI },
    ];

    const halfFov = 1.45;
    for (const c of cardinals) {
      let diff = c.angle - player.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) > halfFov) continue;
      const sx = Math.floor(SCREEN_W / 2 + (diff / halfFov) * (barW / 2 - 4));
      drawPixelText(this.fb, SCREEN_W, SCREEN_H, c.label, sx, 2, c.label === 'N' ? 3 : 2, 1, undefined, 'center');
    }

    // Wayfinder relic OR boss slain beacon shows Exit Stairs marker on compass!
    const bossAlive = floor.enemies.some((e) => e.isBoss && e.state !== 'dead');
    if (player.passiveRelics.includes('compass') || !bossAlive) {
      const ang = Math.atan2(floor.stairsY + 0.5 - player.y, floor.stairsX + 0.5 - player.x);
      let diff = ang - player.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const clamped = Math.max(-halfFov, Math.min(halfFov, diff));
      const mx = Math.floor(SCREEN_W / 2 + (clamped / halfFov) * (barW / 2 - 5));
      if (Math.floor(time * 4) % 2 === 0 || Math.abs(diff) < 0.35) {
        this.fillRect(mx - 1, 7, 2, 2, 3);
      }
    }
  }

  /** Toggleable crisp corner minimap inside the 3D view */
  private renderCornerMinimap(floor: FloorData, player: PlayerState, time: number): void {
    const size = 34;
    const x0 = SCREEN_W - size - 2;
    const y0 = 2;
    this.fillRect(x0, y0, size, size, 0);
    this.fillRect(x0, y0, size, 1, 2);
    this.fillRect(x0, y0 + size - 1, size, 1, 2);
    this.fillRect(x0, y0, 1, size, 2);
    this.fillRect(x0 + size - 1, y0, 1, size, 2);

    const cell = 2;
    const half = 7;
    const cx = x0 + Math.floor(size / 2);
    const cy = y0 + Math.floor(size / 2);
    for (let dy = -half; dy <= half; dy++) {
      for (let dx = -half; dx <= half; dx++) {
        const gx = player.gx + dx;
        const gy = player.gy + dy;
        if (gx < 0 || gy < 0 || gx >= floor.width || gy >= floor.height) continue;
        if (!floor.revealed[gy][gx]) continue;
        const t = floor.tiles[gy][gx];
        const px = cx + dx * cell - 1;
        const py = cy + dy * cell - 1;
        if (t === TileType.Empty || t === TileType.Trap) this.fillRect(px, py, cell, cell, 1);
        else if (t === TileType.Stairs) this.fillRect(px, py, cell, cell, Math.floor(time * 5) % 2 === 0 ? 3 : 2);
        else if (t === TileType.LockedDoor || t === TileType.Door || t === TileType.Gate) this.fillRect(px, py, cell, cell, 2);
      }
    }
    // Nearby living foes as tiny dots
    for (const e of floor.enemies) {
      if (e.state === 'dead') continue;
      const dx = e.gx - player.gx;
      const dy = e.gy - player.gy;
      if (Math.abs(dx) > half || Math.abs(dy) > half) continue;
      if (!floor.revealed[e.gy]?.[e.gx]) continue;
      this.fillRect(cx + dx * cell - 1, cy + dy * cell - 1, 2, 2, e.isBoss ? 3 : 2);
    }
    this.fillRect(cx - 1, cy - 1, 2, 2, Math.floor(time * 7) % 2 === 0 ? 3 : 0);
    const mdx = [0, 1, 0, -1][player.dir];
    const mdy = [-1, 0, 1, 0][player.dir];
    this.putPixel(cx + mdx * 2, cy + mdy * 2, 3);
  }

  private renderBiomeAtmosphere(biome: BiomeId, time: number, viewH: number): void {
    const count = biome === 'storm' || biome === 'frost' ? 14 : 9;
    for (let i = 0; i < count; i++) {
      const seed = i * 37.1;
      if (biome === 'cistern') {
        const x = (i * 23 + Math.floor(time * 2)) % SCREEN_W;
        const y = Math.floor((time * 48 + seed * 3) % viewH);
        this.putPixel(x, y, 3);
        this.putPixel(x, Math.max(0, y - 1), 2);
      } else if (biome === 'frost') {
        const x = Math.floor((i * 19 + Math.sin(time * 1.4 + seed) * 10 + time * 5 + SCREEN_W) % SCREEN_W);
        const y = Math.floor((time * 18 + seed * 5) % viewH);
        this.putPixel(x, y, 3);
        if (i % 3 === 0) this.putPixel(x + 1, y, 2);
      } else if (biome === 'storm') {
        const x = Math.floor((i * 17 + SCREEN_W * 2 - time * 38) % SCREEN_W);
        const y = Math.floor((time * 92 + seed * 4) % viewH);
        this.putPixel(x, y, 3);
        this.putPixel(Math.min(SCREEN_W - 1, x + 1), Math.max(0, y - 2), 2);
        this.putPixel(Math.min(SCREEN_W - 1, x + 2), Math.max(0, y - 4), 1);
      } else if (biome === 'fungal') {
        const x = Math.floor((i * 23 + Math.sin(time * 0.9 + seed) * 12 + SCREEN_W) % SCREEN_W);
        const y = Math.floor((viewH - ((time * 9 + seed * 3) % viewH)) % viewH);
        if (Math.floor(time * 3 + i) % 4 !== 0) this.putPixel(x, y, i % 2 === 0 ? 3 : 2);
      } else if (biome === 'clock') {
        const x = Math.floor((i * 21 + Math.sin(time * 2.8 + seed) * 6 + SCREEN_W) % SCREEN_W);
        const y = Math.floor(viewH - ((time * 26 + seed * 5) % viewH));
        this.putPixel(x, y, i % 3 === 0 ? 3 : 2);
      } else if (biome === 'void') {
        const x = Math.floor((i * 19 + Math.cos(time * 1.1 + seed) * 14 + SCREEN_W) % SCREEN_W);
        const y = Math.floor(viewH - ((time * 14 + seed * 4) % viewH));
        this.putPixel(x, y, 3);
        if (Math.floor(time * 6 + i) % 3 === 0) this.putPixel(x, Math.min(viewH - 1, y + 1), 2);
      } else if (biome === 'ash') {
        const x = Math.floor((i * 21 + Math.sin(time * 1.8 + seed) * 14 + SCREEN_W) % SCREEN_W);
        const y = Math.floor(viewH - ((time * 22 + seed * 4) % viewH));
        this.putPixel(x, y, i % 2 === 0 ? 3 : 2);
      } else if (biome === 'moss' || biome === 'ossuary') {
        const x = Math.floor((i * 23 + time * 4 + Math.sin(time + seed) * 8) % SCREEN_W);
        const y = Math.floor((i * 17 + Math.cos(time * 0.8 + seed) * 12 + viewH) % viewH);
        if (Math.floor(time * 2 + i) % 3 !== 0) this.putPixel(x, y, 2);
      }
    }
  }

  private renderWorld3D(
    floor: FloorData,
    camX: number,
    camY: number,
    camAngle: number,
    horizon: number,
    viewH: number,
    shakeX: number,
    time: number,
    lightBias: number
  ): void {
    const dirX = Math.cos(camAngle);
    const dirY = Math.sin(camAngle);
    const fovScale = 0.72;
    const planeX = -dirY * fovScale;
    const planeY = dirX * fovScale;

    const rayDirX0 = dirX - planeX;
    const rayDirY0 = dirY - planeY;
    const rayDirX1 = dirX + planeX;
    const rayDirY1 = dirY + planeY;
    const posZ = 0.5 * viewH;
    const biome = floor.biome;

    for (let y = 0; y < viewH; y++) {
      const isFloor = y >= horizon;
      const p = isFloor ? y - horizon : horizon - y;
      if (p === 0) {
        for (let x = 0; x < SCREEN_W; x++) this.fb[y * SCREEN_W + x] = 0;
        continue;
      }
      const rowDistance = posZ / p;
      const stepX = (rowDistance * (rayDirX1 - rayDirX0)) / SCREEN_W;
      const stepY = (rowDistance * (rayDirY1 - rayDirY0)) / SCREEN_W;
      let fx = camX + rowDistance * rayDirX0;
      let fy = camY + rowDistance * rayDirY0;

      const baseDistLight = Math.max(0.05, Math.min(1, 1.15 - rowDistance * 0.21)) * lightBias;
      const rowOffset = y * SCREEN_W;

      for (let x = 0; x < SCREEN_W; x++) {
        const tx = Math.floor(fx);
        const ty = Math.floor(fy);
        const u = ((fx - tx) * 16) | 0;
        const v = ((fy - ty) * 16) | 0;

        let raw = 1;
        if (isFloor) {
          const tile =
            tx >= 0 && ty >= 0 && tx < floor.width && ty < floor.height
              ? floor.tiles[ty][tx]
              : TileType.Brick;
          if (tile === TileType.Trap) {
            const key = `${tx},${ty}`;
            const cycle = ((floor.trapTimers[key] ?? 0) + time) % 2.4;
            const armed = cycle > 1.45;
            const warning = cycle > 1.0 && !armed;
            const spikeSpot = (u === 3 || u === 12) && (v === 3 || v === 12);
            const inner = u >= 2 && u <= 13 && v >= 2 && v <= 13;
            const rattle = warning && Math.floor(time * 16) % 2 === 0;
            raw = spikeSpot
              ? armed ? 3.2 : rattle ? 2.3 : 0.4
              : inner
                ? armed ? 1.2 : warning ? 0.7 : 0.2
                : 2;
          } else if (biome === 'cistern') {
            const ripple = Math.sin((fx + fy) * 5.2 + time * 3.8);
            raw = u === 0 || v === 0 ? 0.5 : ripple > 0.68 ? 2.6 : ripple < -0.5 ? 0.8 : 1.45;
          } else if (biome === 'frost') {
            const glint = Math.sin((fx - fy) * 4.5 + time * 1.8);
            raw = u === 0 || v === 0 ? 1.0 : glint > 0.72 ? 3.1 : 2.1;
          } else if (biome === 'fungal') {
            const spot = ((u + tx * 5) & 7) === 2 && ((v + ty * 3) & 7) === 3;
            raw = u === 0 || v === 0 ? 0.2 : spot ? 2.9 : 1.0;
          } else if (biome === 'clock') {
            const grate = (u % 4 === 0 || v % 4 === 0);
            raw = u === 0 || v === 0 ? 0.2 : grate ? 2.2 : 0.75;
          } else if (biome === 'storm') {
            const wet = Math.sin((fx * 6 + fy * 4) + time * 5.0);
            raw = u === 0 || v === 0 ? 0.3 : wet > 0.75 ? 2.4 : 1.1;
          } else if (biome === 'void') {
            const grid = u === 0 || v === 0;
            const star = ((tx * 17 + ty * 31 + u * 3 + v * 7) & 63) === 0;
            raw = grid ? 2.5 : star ? 3.1 : 0.35;
          } else if (biome === 'ash') {
            const magma = (u === 0 || v === 0) && Math.sin(time * 2.5 + tx + ty) > -0.25;
            raw = magma ? 3.0 : u === 0 || v === 0 ? 0.4 : 1.05;
          } else if (biome === 'ossuary') {
            const check = ((tx + ty) & 1) === 0;
            raw = u === 0 || v === 0 ? 0 : check ? 2.1 : 0.85;
          } else {
            const seam = u === 0 || v === 0 || (u === 8 && v < 8) || (v === 8 && u >= 8);
            const speck = ((u * 13 + v * 7 + tx * 3 + ty * 5) & 15) === 0;
            raw = seam ? 0 : speck ? 2 : 1.35;
          }
        } else {
          const beam = u === 0 || v === 0;
          const rib = ((u + v) & 7) === 0;
          raw = beam ? 0 : rib ? 0.55 : biome === 'ash' ? 0.75 : biome === 'frost' ? 1.4 : biome === 'void' ? 0.3 : 0.9;
        }

        const torch = this.sampleTorchLight(floor, fx, fy);
        const light = Math.min(1.12, baseDistLight + torch * 0.58);
        this.fb[rowOffset + x] = shadeWithDither(raw, light, x, y);
        fx += stepX;
        fy += stepY;
      }
    }

    const sxShift = Math.round(shakeX);
    for (let x = 0; x < SCREEN_W; x++) {
      const cameraX = (2 * x) / SCREEN_W - 1;
      const rayDirX = dirX + planeX * cameraX;
      const rayDirY = dirY + planeY * cameraX;

      let mapX = Math.floor(camX);
      let mapY = Math.floor(camY);

      const deltaDistX = rayDirX === 0 ? 1e30 : Math.abs(1 / rayDirX);
      const deltaDistY = rayDirY === 0 ? 1e30 : Math.abs(1 / rayDirY);

      let stepX = 0;
      let stepY = 0;
      let sideDistX = 0;
      let sideDistY = 0;

      if (rayDirX < 0) {
        stepX = -1;
        sideDistX = (camX - mapX) * deltaDistX;
      } else {
        stepX = 1;
        sideDistX = (mapX + 1.0 - camX) * deltaDistX;
      }
      if (rayDirY < 0) {
        stepY = -1;
        sideDistY = (camY - mapY) * deltaDistY;
      } else {
        stepY = 1;
        sideDistY = (mapY + 1.0 - camY) * deltaDistY;
      }

      let hit = false;
      let side = 0;
      let steps = 0;
      while (!hit && steps < 24) {
        steps++;
        if (sideDistX < sideDistY) {
          sideDistX += deltaDistX;
          mapX += stepX;
          side = 0;
        } else {
          sideDistY += deltaDistY;
          mapY += stepY;
          side = 1;
        }
        if (isTileBlockingRay(floor, mapX, mapY)) hit = true;
      }

      const perpDist = Math.max(0.08, side === 0 ? sideDistX - deltaDistX : sideDistY - deltaDistY);
      this.zBuffer[x] = perpDist;

      const screenX = x + sxShift;
      if (screenX < 0 || screenX >= SCREEN_W) continue;

      const tile =
        mapX >= 0 && mapY >= 0 && mapX < floor.width && mapY < floor.height
          ? floor.tiles[mapY][mapX]
          : TileType.Brick;
      const tex = WALL_TEXTURES[tile] ?? WALL_TEXTURES[TileType.Brick];

      const lineHeight = Math.floor(viewH / perpDist);
      const drawStart = Math.max(0, Math.floor(horizon - lineHeight / 2));
      const drawEnd = Math.min(viewH - 1, Math.floor(horizon + lineHeight / 2));

      // Animated sliding door / portcullis gate offset!
      const doorLift =
        tile === TileType.Door || tile === TileType.LockedDoor || tile === TileType.Gate
          ? floor.doorAnim[`${mapX},${mapY}`] ?? 0
          : 0;

      let wallX = side === 0 ? camY + perpDist * rayDirY : camX + perpDist * rayDirX;
      wallX -= Math.floor(wallX);
      let texX = Math.floor(wallX * TEX_SIZE);
      if (side === 0 && rayDirX > 0) texX = TEX_SIZE - texX - 1;
      if (side === 1 && rayDirY < 0) texX = TEX_SIZE - texX - 1;
      texX = Math.max(0, Math.min(TEX_SIZE - 1, texX));

      const hitX = camX + perpDist * rayDirX;
      const hitY = camY + perpDist * rayDirY;
      const torchBoost = this.sampleTorchLight(floor, hitX - rayDirX * 0.25, hitY - rayDirY * 0.25);
      const sideFactor = side === 1 ? 0.72 : 1.0;
      const distLight = Math.max(0.11, 1.18 - perpDist * 0.165) * lightBias;
      let specialBoost = 0;
      if (tile === TileType.Stairs) specialBoost = 0.26 + Math.sin(time * 4.5) * 0.12;
      else if (tile === TileType.LockedDoor || tile === TileType.Gate) specialBoost = 0.1 + Math.sin(time * 3.2) * 0.04;
      const light = Math.min(1.18, (distLight + torchBoost * 0.65 + specialBoost) * sideFactor);

      const step = TEX_SIZE / Math.max(1, lineHeight);
      let texPos = (drawStart - (horizon - lineHeight / 2)) * step + doorLift * TEX_SIZE;

      for (let y = drawStart; y <= drawEnd; y++) {
        const texY = Math.floor(texPos);
        texPos += step;
        if (texY >= TEX_SIZE) {
          // Dark doorway gap revealed beneath sliding door!
          this.fb[y * SCREEN_W + screenX] = 0;
          continue;
        }
        const safeY = Math.max(0, Math.min(TEX_SIZE - 1, texY));
        const raw = tex[safeY * TEX_SIZE + texX];
        this.fb[y * SCREEN_W + screenX] = shadeWithDither(raw, light, screenX, y);
      }
    }
  }

  private renderSprites3D(
    st: RenderState,
    camX: number,
    camY: number,
    camAngle: number,
    horizon: number,
    viewH: number,
    lightBias: number
  ): void {
    const dirX = Math.cos(camAngle);
    const dirY = Math.sin(camAngle);
    const fovScale = 0.72;
    const planeX = -dirY * fovScale;
    const planeY = dirX * fovScale;
    const invDet = 1.0 / (planeX * dirY - dirX * planeY);

    interface DrawItem {
      x: number;
      y: number;
      dist2: number;
      sprite: Sprite;
      scale: number;
      vOffset: number;
      flash?: boolean;
      flipX?: boolean;
      telegraph?: boolean;
      telegraphKind?: Enemy['telegraphKind'];
      stagger?: boolean;
      frozen?: boolean;
      burning?: boolean;
      shocked?: boolean;
      hpRatio?: number;
      emissive?: boolean;
    }

    const list: DrawItem[] = [];
    const { floor, time } = st;

    for (const p of floor.props) {
      let sprite: Sprite | null = null;
      let scale = 0.62;
      let vOffset = 0.25;
      let emissive = false;
      const bob = Math.sin(time * 4 + (p.bobOffset ?? 0)) * 0.04;

      switch (p.kind) {
        case 'chest':
        case 'mimic_chest':
          sprite = SPRITES.chest; scale = 0.62; vOffset = 0.24; break;
        case 'chest_open':
          sprite = SPRITES.chest_open; scale = 0.62; vOffset = 0.24; break;
        case 'urn':
          sprite = SPRITES.urn; scale = 0.5; vOffset = 0.3; break;
        case 'lever':
          sprite = SPRITES.lever; scale = 0.52; vOffset = 0.28; emissive = true; break;
        case 'lever_on':
          sprite = SPRITES.lever_on; scale = 0.52; vOffset = 0.28; break;
        case 'plate':
          sprite = SPRITES.plate; scale = 0.56; vOffset = 0.38; emissive = true; break;
        case 'plate_on':
          sprite = SPRITES.plate_on; scale = 0.56; vOffset = 0.4; break;
        case 'shrine':
          sprite = SPRITES.shrine; scale = 0.78; vOffset = 0.16; emissive = true; break;
        case 'shrine_used':
          sprite = SPRITES.shrine; scale = 0.78; vOffset = 0.16; break;
        case 'altar':
          sprite = SPRITES.altar; scale = 0.76; vOffset = 0.16; emissive = true; break;
        case 'altar_used':
          sprite = SPRITES.altar_used; scale = 0.76; vOffset = 0.16; break;
        case 'merchant':
          sprite = Math.floor(time * 2.4) % 2 === 0 ? SPRITES.merchant_0 : SPRITES.merchant_1;
          scale = 0.84; vOffset = 0.11; emissive = true; break;
        case 'npc_smith':
          sprite = SPRITES.npc_smith; scale = 0.84; vOffset = 0.11; emissive = true; break;
        case 'npc_healer':
          sprite = SPRITES.npc_healer; scale = 0.82; vOffset = 0.12; emissive = true; break;
        case 'npc_gambler':
          sprite = SPRITES.npc_gambler; scale = 0.82; vOffset = 0.12; emissive = true; break;
        case 'lore_tablet':
          sprite = SPRITES.lore_tablet; scale = 0.7; vOffset = 0.18; emissive = true; break;
        case 'key':
          sprite = SPRITES.key; scale = 0.36; vOffset = 0.22 + bob; emissive = true; break;
        case 'potion':
          sprite = SPRITES.potion; scale = 0.36; vOffset = 0.22 + bob; emissive = true; break;
        case 'ether':
          sprite = SPRITES.ether; scale = 0.36; vOffset = 0.22 + bob; emissive = true; break;
        case 'gold':
          sprite = SPRITES.gold; scale = 0.3; vOffset = 0.26 + bob; emissive = true; break;
        case 'relic':
          sprite = SPRITES.relic; scale = 0.44; vOffset = 0.14 + bob; emissive = true; break;
        case 'torch':
          sprite = Math.floor(time * 8 + (p.bobOffset ?? 0)) % 2 === 0 ? SPRITES.torch_0 : SPRITES.torch_1;
          scale = 0.5; vOffset = -0.14; emissive = true; break;
        case 'brazier':
          sprite = Math.floor(time * 7 + (p.bobOffset ?? 0)) % 2 === 0 ? SPRITES.brazier_0 : SPRITES.brazier_1;
          scale = 0.64; vOffset = 0.22; emissive = true; break;
        case 'banner':
          sprite = SPRITES.banner; scale = 0.76; vOffset = -0.05; break;
        case 'crystal':
          sprite = SPRITES.crystal; scale = 0.62; vOffset = 0.16 + Math.sin(time * 3 + (p.bobOffset ?? 0)) * 0.03; emissive = true; break;
        case 'chain':
          sprite = SPRITES.chain; scale = 0.66; vOffset = -0.24; break;
        case 'bones':
          sprite = SPRITES.bones; scale = 0.45; vOffset = 0.38; break;
      }
      if (!sprite) continue;
      const dx = p.x - camX;
      const dy = p.y - camY;
      list.push({ x: p.x, y: p.y, dist2: dx * dx + dy * dy, sprite, scale, vOffset, emissive });
    }

    for (const e of floor.enemies) {
      if (e.state === 'dead') continue;
      const anim = Math.floor(time * 4.5 + e.animPhase) % 2;
      let sprite: Sprite = SPRITES.slime_0;
      let scale = 0.72;
      let vOffset = 0.2;
      let flipX = false;

      if (e.kind === 'slime') {
        sprite = anim === 0 ? SPRITES.slime_0 : SPRITES.slime_1;
        scale = e.state === 'windup' ? 0.62 : 0.64;
        vOffset = e.state === 'windup' ? 0.28 : 0.26 - anim * 0.04;
      } else if (e.kind === 'spider') {
        sprite = anim === 0 ? SPRITES.spider_0 : SPRITES.spider_1;
        scale = 0.56; vOffset = 0.3 - (e.state === 'windup' ? 0.08 : 0);
      } else if (e.kind === 'skeleton') {
        sprite = e.state === 'windup' ? SPRITES.skeleton_windup : SPRITES.skeleton_0;
        scale = 0.85; vOffset = 0.1;
        flipX = e.state === 'idle' && anim === 1 && e.actionCooldown < 0.4;
      } else if (e.kind === 'bat') {
        sprite = anim === 0 ? SPRITES.bat_0 : SPRITES.bat_1;
        scale = 0.56; vOffset = -0.06 + Math.sin(time * 6 + e.animPhase) * 0.06;
      } else if (e.kind === 'wraith') {
        sprite = anim === 0 ? SPRITES.wraith_0 : SPRITES.wraith_1;
        scale = 0.82; vOffset = 0.04 + Math.sin(time * 3.5 + e.animPhase) * 0.05;
      } else if (e.kind === 'cultist') {
        sprite = e.state === 'windup' ? SPRITES.cultist_windup : SPRITES.cultist_0;
        scale = 0.86; vOffset = 0.09;
      } else if (e.kind === 'golem') {
        sprite = e.state === 'windup' ? SPRITES.golem_windup : SPRITES.golem_0;
        scale = 0.96; vOffset = 0.04;
      } else if (e.kind === 'mimic') {
        sprite = SPRITES.mimic; scale = 0.72; vOffset = 0.22 - anim * 0.06;
      } else if (e.kind === 'warden') {
        sprite = e.state === 'windup' ? SPRITES.warden_windup : SPRITES.warden_0;
        scale = 0.98; vOffset = 0.04;
      } else if (e.kind === 'king') {
        sprite = e.state === 'windup' ? SPRITES.king_windup : SPRITES.king_0;
        scale = 1.06; vOffset = 0.0;
      } else if (e.kind === 'sentinel') {
        sprite = e.state === 'windup' ? SPRITES.sentinel_windup : SPRITES.sentinel_0;
        scale = 0.96; vOffset = 0.03;
      } else if (e.kind === 'sporeling') {
        sprite = anim === 0 ? SPRITES.sporeling_0 : SPRITES.sporeling_1;
        scale = 0.72; vOffset = 0.2;
      } else if (e.kind === 'automaton') {
        sprite = e.state === 'windup' ? SPRITES.automaton_windup : SPRITES.automaton_0;
        scale = 1.04; vOffset = 0.02;
      } else if (e.kind === 'archon') {
        sprite = e.state === 'windup' ? SPRITES.archon_windup : SPRITES.archon_0;
        scale = 1.1; vOffset = -0.02 + Math.sin(time * 3.5) * 0.03;
      }

      const dx = e.x - camX;
      const dy = e.y - camY;
      list.push({
        x: e.x, y: e.y, dist2: dx * dx + dy * dy, sprite, scale, vOffset,
        flash: e.hitFlash > 0 || (e.state === 'frozen' && Math.floor(time * 8) % 2 === 0),
        flipX,
        telegraph: e.state === 'windup',
        telegraphKind: e.telegraphKind,
        stagger: e.state === 'stagger',
        frozen: e.state === 'frozen',
        burning: (e.burnTimer ?? 0) > 0,
        shocked: (e.shockTimer ?? 0) > 0,
        hpRatio: e.isBoss ? undefined : e.hp / e.maxHp,
      });
    }

    for (const pr of st.projectiles) {
      const dx = pr.x - camX;
      const dy = pr.y - camY;
      list.push({
        x: pr.x, y: pr.y, dist2: dx * dx + dy * dy,
        sprite: pr.kind === 'fire' ? SPRITES.relic : SPRITES.gold,
        scale: pr.kind === 'fire' ? 0.36 : 0.26,
        vOffset: 0.05, emissive: true, flash: Math.floor(time * 16) % 2 === 0,
      });
    }

    list.sort((a, b) => b.dist2 - a.dist2);

    const sxShift = Math.round(st.shakeX);
    for (const item of list) {
      const sx = item.x - camX;
      const sy = item.y - camY;
      const transformX = invDet * (dirY * sx - dirX * sy);
      const transformY = invDet * (-planeY * sx + planeX * sy);
      if (transformY <= 0.14) continue;

      const spriteScreenX = Math.floor((SCREEN_W / 2) * (1 + transformX / transformY)) + sxShift;
      const baseH = Math.abs(Math.floor(viewH / transformY));
      const drawH = Math.max(2, Math.floor(baseH * item.scale));
      const aspect = item.sprite.w / item.sprite.h;
      const drawW = Math.max(2, Math.floor(drawH * aspect));

      const vShift = Math.floor(item.vOffset * baseH);
      const y0 = Math.floor(horizon - drawH / 2 + vShift);
      const y1 = y0 + drawH;
      const x0 = Math.floor(spriteScreenX - drawW / 2);
      const x1 = x0 + drawW;

      const drawStartY = Math.max(0, y0);
      const drawEndY = Math.min(viewH - 1, y1);
      const drawStartX = Math.max(0, x0);
      const drawEndX = Math.min(SCREEN_W - 1, x1);

      const torch = this.sampleTorchLight(floor, item.x, item.y);
      const light = item.emissive
        ? 1.06
        : Math.min(1.1, Math.max(0.22, (1.15 - transformY * 0.13) * lightBias + torch * 0.55));

      let drewAny = false;
      for (let stripe = drawStartX; stripe < drawEndX; stripe++) {
        const zbIdx = stripe - sxShift;
        if (zbIdx < 0 || zbIdx >= SCREEN_W) continue;
        if (transformY >= this.zBuffer[zbIdx]) continue;
        drewAny = true;
        let texX = Math.floor(((stripe - x0) * item.sprite.w) / drawW);
        if (item.flipX) texX = item.sprite.w - 1 - texX;
        texX = Math.max(0, Math.min(item.sprite.w - 1, texX));
        for (let py = drawStartY; py < drawEndY; py++) {
          const texY = Math.max(0, Math.min(item.sprite.h - 1, Math.floor(((py - y0) * item.sprite.h) / drawH)));
          const v = item.sprite.data[texY * item.sprite.w + texX];
          if (v < 0) continue;
          const col = item.flash ? 3 : shadeWithDither(v, light, stripe, py);
          this.fb[py * SCREEN_W + stripe] = col;
        }
      }

      if (!drewAny) continue;

      const hasBar = item.hpRatio !== undefined && item.hpRatio < 1 && item.hpRatio > 0 && transformY < 5;
      const statusY = hasBar ? Math.max(11, y0 - 11) : Math.max(11, y0 - 7);
      if (item.telegraph && y0 > 12 && transformY < 6) {
        const blink = Math.floor(time * 18) % 2 === 0;
        const tLabel =
          item.telegraphKind === 'slam'
            ? '! SLAM'
            : item.telegraphKind === 'nova'
              ? '! NOVA'
              : item.telegraphKind === 'charge'
                ? '! RUSH'
                : item.telegraphKind === 'volley'
                  ? '! SHOT'
                  : '!';
        drawOutlinedText(this.fb, SCREEN_W, SCREEN_H, tLabel, spriteScreenX, statusY, blink ? 3 : 2, 0, 1, 'center');
      } else if (item.frozen && y0 > 12 && transformY < 6) {
        drawOutlinedText(this.fb, SCREEN_W, SCREEN_H, 'ICE', spriteScreenX, statusY, 3, 0, 1, 'center');
      } else if (item.burning && y0 > 12 && transformY < 6) {
        drawOutlinedText(this.fb, SCREEN_W, SCREEN_H, 'BRN', spriteScreenX, statusY, Math.floor(time * 10) % 2 === 0 ? 3 : 2, 0, 1, 'center');
      } else if (item.shocked && y0 > 12 && transformY < 6) {
        drawOutlinedText(this.fb, SCREEN_W, SCREEN_H, 'ZAP', spriteScreenX, statusY, Math.floor(time * 14) % 2 === 0 ? 3 : 2, 0, 1, 'center');
      } else if (item.stagger && y0 > 12 && transformY < 6) {
        drawOutlinedText(this.fb, SCREEN_W, SCREEN_H, '*', spriteScreenX, statusY, 3, 0, 1, 'center');
      }

      if (hasBar && item.hpRatio !== undefined) {
        const bw = Math.max(10, Math.min(20, Math.floor(drawW * 0.85)));
        const bx = spriteScreenX - Math.floor(bw / 2);
        const by = Math.max(11, y0 - 4);
        this.fillRect(bx - 1, by - 1, bw + 2, 4, 0);
        this.fillRect(bx, by, bw, 2, 1);
        this.fillRect(bx, by, Math.max(1, Math.round(bw * item.hpRatio)), 2, 3);
      }
    }
  }

  private renderWeaponViewmodel(player: PlayerState, time: number, shakeX: number, shakeY: number): void {
    const idleBobX = Math.cos(player.bobPhase * 0.5) * 2.5 + Math.sin(time * 2.2) * 0.7;
    const idleBobY = Math.abs(Math.sin(player.bobPhase * 0.5)) * 2.5 + Math.cos(time * 2.2) * 0.7;
    const recoilY = player.recoil * 12;

    const isDual = player.offhand === 'dagger' || player.offhand === 'torchblade';
    const isTome = player.offhand === 'grimoire';
    const offSprite: Sprite =
      player.offhand === 'tower'
        ? SPRITES.tower_shield
        : player.offhand === 'dagger'
          ? SPRITES.off_dagger
          : player.offhand === 'torchblade'
            ? SPRITES.off_torchblade
            : player.offhand === 'grimoire'
              ? SPRITES.off_grimoire
              : SPRITES.shield;

    const shieldLift = player.blockActive ? -22 : 0;
    let leftX = 12 + idleBobX * 0.5 + (player.blockActive ? 28 : 0) + shakeX;
    let leftY = VIEW_H - (isTome ? 24 + Math.sin(time * 4) * 2 : 22) + idleBobY * 0.5 + shieldLift + recoilY * 0.5 + shakeY;
    if (isDual && player.attackTimer > 0) {
      const p = 1 - player.attackTimer / player.attackDur;
      leftX += Math.sin(p * Math.PI) * 34;
      leftY -= Math.sin(p * Math.PI) * 16;
    }
    const leftScale = player.blockActive ? 3 : 2;
    const leftForce =
      player.offhand === 'torchblade' && Math.floor(time * 12) % 2 === 0
        ? 3
        : isTome && player.castFlash > 0.2
          ? 3
          : undefined;
    blitSprite(this.fb, SCREEN_W, VIEW_H, offSprite, leftX, leftY, leftScale, false, leftForce);
    if (player.blockActive && player.blockTimer > 0) {
      this.ditherRect(leftX, leftY, offSprite.w * leftScale, 3, 3, 0.85);
    }

    let swX = SCREEN_W - 48 + idleBobX + shakeX;
    let swY = VIEW_H - 34 + idleBobY + recoilY + shakeY;
    let flip = false;

    if (player.castFlash > 0) {
      swY -= 10;
      this.ditherRect(swX - 6, swY - 6, 22, 22, 3, player.castFlash);
    }

    if (player.attackTimer > 0) {
      const p = 1 - player.attackTimer / player.attackDur;
      const swing = Math.sin(p * Math.PI);
      if (player.attackCombo % 2 === 0) {
        swX = SCREEN_W - 42 - p * 68 + shakeX;
        swY = VIEW_H - 42 - swing * 18 + p * 12 + recoilY + shakeY;
      } else {
        swX = SCREEN_W - 108 + p * 68 + shakeX;
        swY = VIEW_H - 40 - swing * 16 + p * 10 + recoilY + shakeY;
        flip = true;
      }
      if (p > 0.12 && p < 0.72) {
        for (let i = 0; i < 18; i++) {
          const t = i / 17;
          const ax = flip ? 42 + t * 76 : 118 - t * 76;
          const ay = 40 + Math.sin(t * Math.PI) * -14 + (t - p) * 32;
          if (Math.abs(t - p) < 0.35) {
            this.fillRect(ax + shakeX, ay + shakeY, 3, 2, 3);
            this.fillRect(ax + shakeX, ay + 2 + shakeY, 2, 1, 2);
          }
        }
      }
    }

    // Unique weapon sprite per tier!
    const weapSprite: Sprite =
      player.weapon === 'bloodfang'
        ? SPRITES.bloodfang
        : player.weapon === 'frostaxe'
          ? SPRITES.frostaxe
          : player.weapon === 'voidblade'
            ? SPRITES.voidblade
            : player.weapon === 'sunblade'
              ? SPRITES.sunblade
              : player.weapon === 'cleaver'
                ? SPRITES.cleaver
                : SPRITES.sword;
    const swordForce =
      (player.weapon === 'sunblade' ||
        player.weapon === 'voidblade' ||
        player.weapon === 'frostaxe' ||
        player.weapon === 'bloodfang') &&
      Math.floor(time * 12) % 2 === 0
        ? 3
        : undefined;
    blitSprite(this.fb, SCREEN_W, VIEW_H, weapSprite, swX, swY, 3, flip, swordForce);
  }

  private renderBossBar(boss: Enemy): void {
    const bw = 92;
    const bx = Math.floor((SCREEN_W - bw) / 2);
    const by = 12;
    const teleMap: Record<string, string> = {
      slam: 'SLM',
      nova: 'NOV',
      charge: 'RSH',
      volley: 'SHT',
    };
    const tele = boss.state === 'windup' && boss.telegraphKind ? ` [${teleMap[boss.telegraphKind] ?? '!'}]` : '';
    const label = `${boss.phase === 2 ? `${boss.name} II` : boss.name}${tele}`;
    drawOutlinedText(this.fb, SCREEN_W, SCREEN_H, label, SCREEN_W / 2, by, 3, 0, 1, 'center');
    this.fillRect(bx - 1, by + 6, bw + 2, 5, 0);
    this.fillRect(bx, by + 7, bw, 3, 1);
    const fill = Math.max(0, Math.round((boss.hp / boss.maxHp) * bw));
    this.fillRect(bx, by + 7, fill, 3, 3);
  }

  private getPortraitForPlayer(player: PlayerState): Sprite {
    if (player.mood === 'hit' || player.hurtFlash > 0) return SPRITES.face_hit;
    if (player.mood === 'guard' || player.blockActive) return SPRITES.face_guard;
    if (player.mood === 'grin') return SPRITES.face_grin;
    if (player.heroClass === 'pyro') return SPRITES.face_pyro;
    if (player.heroClass === 'rogue') return SPRITES.face_rogue;
    return player.hp <= 2 ? SPRITES.face_hit : SPRITES.face_calm;
  }

  private renderHUD(st: RenderState): void {
    const { player, floor } = st;
    this.fillRect(0, HUD_Y, SCREEN_W, HUD_H, 0);
    this.fillRect(0, HUD_Y, SCREEN_W, 1, 2);
    this.fillRect(0, HUD_Y + 1, SCREEN_W, 1, 1);

    const psnBlink = player.poisonTimer > 0 && Math.floor(st.time * 8) % 2 === 0;
    this.drawBox(3, HUD_Y + 4, 24, 24, 1, psnBlink ? 3 : 2, 0);
    blitSprite(this.fb, SCREEN_W, SCREEN_H, this.getPortraitForPlayer(player), 7, HUD_Y + 8, 1);
    if (player.poisonTimer > 0) {
      drawPixelText(this.fb, SCREEN_W, SCREEN_H, 'PSN', 15, HUD_Y + 22, psnBlink ? 3 : 0, 1, undefined, 'center');
    }

    if (player.maxHp <= 6) {
      for (let i = 0; i < player.maxHp; i++) {
        blitSprite(this.fb, SCREEN_W, SCREEN_H, i < player.hp ? SPRITES.icon_heart : SPRITES.icon_heart_empty, 30 + i * 8, HUD_Y + 4, 1);
      }
    } else {
      // Exact heart + segmented HP bar + numeric readout so 8-12 HP classes never clip!
      blitSprite(this.fb, SCREEN_W, SCREEN_H, SPRITES.icon_heart, 30, HUD_Y + 4, 1);
      const hpW = 26;
      const hpFill = Math.max(0, Math.round((player.hp / player.maxHp) * hpW));
      this.fillRect(39, HUD_Y + 5, hpW + 2, 5, 1);
      this.fillRect(40, HUD_Y + 6, hpW, 3, 0);
      if (hpFill > 0) this.fillRect(40, HUD_Y + 6, hpFill, 3, 3);
      drawPixelText(this.fb, SCREEN_W, SCREEN_H, `${player.hp}/${player.maxHp}`, 69, HUD_Y + 5, 3, 1);
    }
    const flBadge = player.difficulty === 'hardcore' ? `H${floor.level}` : `B${floor.level}`;
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, flBadge, 106, HUD_Y + 5, 3, 1, undefined, 'right');

    const mpW = 36;
    const mpFill = Math.round((player.mp / player.maxMp) * mpW);
    this.fillRect(30, HUD_Y + 13, mpW + 2, 4, 1);
    this.fillRect(31, HUD_Y + 14, mpW, 2, 0);
    if (mpFill > 0) this.fillRect(31, HUD_Y + 14, mpFill, 2, 3);
    const sp = SPELLS[player.spell];
    const ready = player.mp >= getEffectiveSpellMpCost(player.spell, player.offhand) && player.spellCooldown <= 0;
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, `C:${sp.short}`, 70, HUD_Y + 13, ready ? 3 : 1, 1);

    const stW = 36;
    const stFill = Math.round((player.stamina / player.maxStamina) * stW);
    this.fillRect(31, HUD_Y + 18, stW, 1, 1);
    if (stFill > 0) this.fillRect(31, HUD_Y + 18, stFill, 1, 2);

    drawPixelText(this.fb, SCREEN_W, SCREEN_H, `G:${player.gold}`, 30, HUD_Y + 22, 3, 1);
    blitSprite(this.fb, SCREEN_W, SCREEN_H, SPRITES.icon_key_hud, 64, HUD_Y + 22, 1);
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, `${player.keys}`, 73, HUD_Y + 22, 3, 1);
    blitSprite(this.fb, SCREEN_W, SCREEN_H, SPRITES.icon_potion_hud, 82, HUD_Y + 22, 1);
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, `${player.potions}`, 90, HUD_Y + 22, 3, 1);

    this.fillRect(108, HUD_Y + 3, 1, HUD_H - 6, 1);

    const mapX = 112;
    const mapY = HUD_Y + 3;
    const mapW = 45;
    const mapH = 26;
    this.drawBox(mapX, mapY, mapW, mapH, 0, 2, 0);

    const cell = 2;
    const halfCols = Math.floor((mapW - 2) / (cell * 2));
    const halfRows = Math.floor((mapH - 2) / (cell * 2));
    const cx = mapX + Math.floor(mapW / 2);
    const cy = mapY + Math.floor(mapH / 2);

    for (let dy = -halfRows; dy <= halfRows; dy++) {
      for (let dx = -halfCols; dx <= halfCols; dx++) {
        const gx = player.gx + dx;
        const gy = player.gy + dy;
        if (gx < 0 || gy < 0 || gx >= floor.width || gy >= floor.height) continue;
        if (!floor.revealed[gy][gx]) continue;
        const t = floor.tiles[gy][gx];
        const px = cx + dx * cell - 1;
        const py = cy + dy * cell - 1;
        if (t === TileType.Empty || t === TileType.Trap) this.fillRect(px, py, cell, cell, 1);
        else if (t === TileType.Stairs) this.fillRect(px, py, cell, cell, Math.floor(st.time * 4) % 2 === 0 ? 3 : 2);
        else if (t === TileType.LockedDoor || t === TileType.Door || t === TileType.Gate) this.fillRect(px, py, cell, cell, 2);
      }
    }
    this.fillRect(cx - 1, cy - 1, 2, 2, Math.floor(st.time * 6) % 2 === 0 ? 3 : 2);
  }

  private renderTitleOverlay(st: RenderState): void {
    this.ditherRect(0, 14, SCREEN_W, 50, 0, 0.45);
    this.ditherRect(0, 84, SCREEN_W, 54, 0, 0.56);
    drawOutlinedText(this.fb, SCREEN_W, SCREEN_H, 'MOSSCRYPT', SCREEN_W / 2, 24, 3, 0, 3, 'center');
    this.fillRect(24, 43, 112, 1, 0);
    this.fillRect(26, 44, 108, 2, 3);
    this.fillRect(24, 46, 112, 1, 0);
    drawOutlinedText(this.fb, SCREEN_W, SCREEN_H, 'DX EDITION', SCREEN_W / 2, 51, 2, 0, 1, 'center');

    if (Math.floor(st.time * 2.4) % 2 === 0) {
      drawOutlinedText(this.fb, SCREEN_W, SCREEN_H, '> PRESS START <', SCREEN_W / 2, 95, 3, 0, 1, 'center');
    }
    if (st.save.bestScore > 0) {
      drawOutlinedText(this.fb, SCREEN_W, SCREEN_H, `BEST ${st.save.bestScore}  B${st.save.bestFloor}`, SCREEN_W / 2, 111, 2, 0, 1, 'center');
    }
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, 'A:HERO  B:PALETTE', SCREEN_W / 2, 128, 2, 1, 0, 'center');
  }

  private renderClassSelectOverlay(st: RenderState): void {
    this.ditherRect(0, 0, SCREEN_W, SCREEN_H, 0, 0.78);
    this.drawBox(6, 6, SCREEN_W - 12, SCREEN_H - 12, 0, 3, 2);
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, 'PICK HERO', SCREEN_W / 2, 12, 3, 1, undefined, 'center');

    HERO_CLASS_ORDER.forEach((cid, i) => {
      const def = HERO_CLASSES[cid];
      const active = st.classCursor === cid;
      const bx = 12 + i * 47;
      const by = 22;
      this.drawBox(bx, by, 44, 54, active ? 1 : 0, active ? 3 : 1, active ? 2 : 0);
      const face = cid === 'pyro' ? SPRITES.face_pyro : cid === 'rogue' ? SPRITES.face_rogue : SPRITES.face_calm;
      blitSprite(this.fb, SCREEN_W, SCREEN_H, face, bx + 14, by + 5, 1);
      drawPixelText(this.fb, SCREEN_W, SCREEN_H, def.short, bx + 22, by + 24, active ? 3 : 2, 1, undefined, 'center');
      drawPixelText(this.fb, SCREEN_W, SCREEN_H, `HP${def.hp}`, bx + 22, by + 34, 2, 1, undefined, 'center');
      drawPixelText(this.fb, SCREEN_W, SCREEN_H, `MP${def.mp}`, bx + 22, by + 43, 2, 1, undefined, 'center');
    });

    const cur = HERO_CLASSES[st.classCursor];
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, `${cur.name} · ${cur.perk}`, SCREEN_W / 2, 82, 2, 1, undefined, 'center');
    const modeLabel = st.selectEndless ? '< ENDLESS CRYPT >' : '< STORY B1-B10 >';
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, modeLabel, SCREEN_W / 2, 94, 3, 1, undefined, 'center');

    const mut = MUTATORS.find((m) => m.id === st.selectMutator)?.short ?? 'OFF';
    const diff = st.selectDifficulty === 'hardcore' ? 'HARD 2X' : 'NORMAL';
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, `${diff} · MUT:${mut}`, SCREEN_W / 2, 106, 2, 1, undefined, 'center');
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, 'UD:MODE  A:DELVE', SCREEN_W / 2, 121, 3, 1, undefined, 'center');
  }

  private renderShopOverlay(st: RenderState): void {
    this.ditherRect(0, 0, SCREEN_W, VIEW_H, 0, 0.72);
    this.drawBox(6, 6, SCREEN_W - 12, VIEW_H - 12, 0, 3, 2);
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, 'PEDDLER', 14, 12, 3, 1);
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, `GOLD ${st.player.gold}`, SCREEN_W - 14, 12, 3, 1, undefined, 'right');

    st.shopItems.forEach((it, idx) => {
      const active = idx === st.shopIndex;
      const by = 24 + idx * 17;
      this.drawBox(11, by, SCREEN_W - 22, 15, active ? 1 : 0, active ? 3 : 1, active ? 2 : 0);
      const label = it.sold ? `${it.title} [SOLD]` : it.title;
      drawPixelText(this.fb, SCREEN_W, SCREEN_H, (active ? '>' : ' ') + label, 15, by + 5, it.sold ? 1 : active ? 3 : 2, 1);
      if (!it.sold) {
        const can = st.player.gold >= it.cost;
        drawPixelText(this.fb, SCREEN_W, SCREEN_H, `${it.cost}G`, SCREEN_W - 16, by + 5, can ? 3 : 1, 1, undefined, 'right');
      }
    });
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, 'A:BUY  B:LEAVE', SCREEN_W / 2, VIEW_H - 14, 2, 1, undefined, 'center');
  }

  private renderEncounterOverlay(st: RenderState): void {
    const enc = st.encounter;
    if (!enc) return;
    this.ditherRect(0, 0, SCREEN_W, VIEW_H, 0, 0.78);
    this.drawBox(6, 6, SCREEN_W - 12, VIEW_H - 12, 0, 3, 2);
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, enc.title, 14, 12, 3, 1);
    if (enc.kind !== 'lore') {
      drawPixelText(this.fb, SCREEN_W, SCREEN_H, `${st.player.gold}G`, SCREEN_W - 14, 12, 3, 1, undefined, 'right');
    }

    let y = 22;
    for (const line of enc.lines.slice(0, 3)) {
      drawPixelText(this.fb, SCREEN_W, SCREEN_H, line, enc.kind === 'lore' ? SCREEN_W / 2 : 14, y, 2, 1, undefined, enc.kind === 'lore' ? 'center' : 'left');
      y += 9;
    }

    const optStartY = enc.kind === 'lore' ? VIEW_H - 34 : 33;
    const rowH = enc.kind === 'lore' ? 16 : 16;
    enc.options.forEach((opt, idx) => {
      const active = idx === st.encounterIndex;
      const by = optStartY + idx * rowH;
      this.drawBox(11, by, SCREEN_W - 22, 14, active ? 1 : 0, active ? 3 : 1, active ? 2 : 0);
      const col = opt.disabled ? 1 : active ? 3 : 2;
      drawPixelText(this.fb, SCREEN_W, SCREEN_H, (active ? '>' : ' ') + opt.label, 14, by + 4, col, 1);
      const rightTxt = opt.cost ? `${opt.cost}G` : opt.sub;
      if (rightTxt) {
        drawPixelText(this.fb, SCREEN_W, SCREEN_H, rightTxt, SCREEN_W - 15, by + 4, opt.disabled ? 1 : active ? 3 : 2, 1, undefined, 'right');
      }
    });

    if (enc.kind !== 'lore') {
      const activeOpt = enc.options[st.encounterIndex];
      const foot = activeOpt?.cost && activeOpt.sub ? activeOpt.sub : 'A:PICK  B:EXIT';
      drawPixelText(this.fb, SCREEN_W, SCREEN_H, foot, SCREEN_W / 2, VIEW_H - 13, 2, 1, undefined, 'center');
    }
  }

  private renderFullMapOverlay(st: RenderState): void {
    const { floor, player } = st;
    this.ditherRect(0, 0, SCREEN_W, VIEW_H, 0, 0.72);
    this.drawBox(10, 6, SCREEN_W - 20, VIEW_H - 12, 0, 3, 1);
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, floor.name, SCREEN_W / 2, 11, 3, 1, undefined, 'center');

    const cell = 5;
    const mapPixW = floor.width * cell;
    const mapPixH = floor.height * cell;
    const ox = Math.floor((SCREEN_W - mapPixW) / 2);
    const oy = Math.floor(19 + (VIEW_H - 35 - mapPixH) / 2);

    for (let y = 0; y < floor.height; y++) {
      for (let x = 0; x < floor.width; x++) {
        if (!floor.revealed[y][x] && !player.passiveRelics.includes('compass')) continue;
        const t = floor.tiles[y][x];
        const px = ox + x * cell;
        const py = oy + y * cell;
        if (!floor.revealed[y][x]) {
          if (t === TileType.Stairs) this.fillRect(px + 1, py + 1, 3, 3, 3);
          continue;
        }
        if (t === TileType.Empty || t === TileType.Trap) {
          this.fillRect(px, py, cell, cell, 1);
          if (t === TileType.Trap) this.putPixel(px + 2, py + 2, 0);
        } else if (t === TileType.Stairs) {
          this.fillRect(px, py, cell, cell, 3);
          this.fillRect(px + 1, py + 1, 3, 3, 0);
          this.putPixel(px + 2, py + 2, 3);
        } else if (t === TileType.LockedDoor || t === TileType.Gate) {
          this.fillRect(px, py, cell, cell, 2);
          this.putPixel(px + 2, py + 2, 0);
          if (t === TileType.Gate) {
            this.putPixel(px + 1, py + 2, 3);
            this.putPixel(px + 3, py + 2, 3);
          }
        } else if (t === TileType.Door) {
          this.fillRect(px, py, cell, cell, 2);
        } else {
          this.fillRect(px, py, cell, cell, 2);
          this.fillRect(px + 1, py + 1, cell - 2, cell - 2, 0);
        }
      }
    }

    for (const p of floor.props) {
      if (!floor.revealed[p.gy]?.[p.gx]) continue;
      if (
        p.kind === 'chest' ||
        p.kind === 'key' ||
        p.kind === 'relic' ||
        p.kind === 'shrine' ||
        p.kind === 'merchant' ||
        p.kind === 'npc_smith' ||
        p.kind === 'npc_healer' ||
        p.kind === 'npc_gambler' ||
        p.kind === 'altar' ||
        p.kind === 'lore_tablet' ||
        p.kind === 'lever' ||
        p.kind === 'plate'
      ) {
        this.fillRect(ox + p.gx * cell + 1, oy + p.gy * cell + 1, 3, 3, 3);
      }
    }

    const plx = ox + player.gx * cell + 1;
    const ply = oy + player.gy * cell + 1;
    this.fillRect(plx, ply, 3, 3, Math.floor(st.time * 6) % 2 === 0 ? 3 : 2);
    const ddx = [0, 2, 0, -2][player.dir];
    const ddy = [-2, 0, 2, 0][player.dir];
    this.putPixel(plx + 1 + ddx, ply + 1 + ddy, 3);

    drawPixelText(this.fb, SCREEN_W, SCREEN_H, floor.isEndless ? `SEED ${floor.seed}` : 'SEL/B: CLOSE', SCREEN_W / 2, VIEW_H - 14, 2, 1, undefined, 'center');
  }

  private renderPauseOverlay(st: RenderState): void {
    this.ditherRect(0, 0, SCREEN_W, VIEW_H, 0, 0.65);
    this.drawBox(22, 18, 116, 76, 0, 3, 1);
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, 'PAUSED', SCREEN_W / 2, 26, 3, 1, undefined, 'center');
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, `SCORE  ${st.player.score}`, SCREEN_W / 2, 40, 2, 1, undefined, 'center');
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, `KILLS  ${st.player.kills}`, SCREEN_W / 2, 50, 2, 1, undefined, 'center');
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, `PARRY  ${st.player.parries}`, SCREEN_W / 2, 60, 2, 1, undefined, 'center');
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, `SEED ${st.floor.seed}`, SCREEN_W / 2, 70, 1, 1, undefined, 'center');
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, 'START: RESUME', SCREEN_W / 2, 82, 3, 1, undefined, 'center');
  }

  private renderChoiceOverlay(st: RenderState): void {
    this.ditherRect(0, 0, SCREEN_W, VIEW_H, 0, 0.7);
    this.drawBox(8, 12, SCREEN_W - 16, 88, 0, 3, 2);
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, 'CHOOSE BOON', SCREEN_W / 2, 19, 3, 1, undefined, 'center');

    st.choices.forEach((ch, idx) => {
      const active = idx === st.choiceIndex;
      const by = 32 + idx * 29;
      this.drawBox(14, by, SCREEN_W - 28, 25, active ? 1 : 0, active ? 3 : 2, active ? 2 : 0);
      drawPixelText(this.fb, SCREEN_W, SCREEN_H, (active ? '> ' : '  ') + ch.title, 19, by + 5, active ? 3 : 2, 1);
      drawPixelText(this.fb, SCREEN_W, SCREEN_H, ch.desc, 27, by + 14, active ? 2 : 1, 1);
    });
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, 'A: PICK  UD: MOVE', SCREEN_W / 2, 91, 2, 1, undefined, 'center');
  }

  private renderVictoryOverlay(st: RenderState): void {
    this.ditherRect(0, 0, SCREEN_W, SCREEN_H, 0, 0.8);
    this.drawBox(10, 12, SCREEN_W - 20, 120, 0, 3, 2);
    drawOutlinedText(this.fb, SCREEN_W, SCREEN_H, 'VICTORY!', SCREEN_W / 2, 21, 3, 0, 2, 'center');
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, `SCORE  ${st.player.score}`, 28, 41, 3, 1);
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, `GOLD   ${st.player.gold}`, 28, 51, 2, 1);
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, `KILLS  ${st.player.kills}`, 28, 61, 2, 1);
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, `PARRY  ${st.player.parries}`, 28, 71, 2, 1);
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, `SECRET ${st.player.secrets}`, 28, 81, 2, 1);

    const opt0 = st.victoryChoice === 0;
    this.drawBox(18, 95, SCREEN_W - 36, 13, opt0 ? 1 : 0, opt0 ? 3 : 1, 0);
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, (opt0 ? '> ' : '  ') + 'ENDLESS B11+', SCREEN_W / 2, 99, opt0 ? 3 : 2, 1, undefined, 'center');

    const opt1 = st.victoryChoice === 1;
    this.drawBox(18, 111, SCREEN_W - 36, 13, opt1 ? 1 : 0, opt1 ? 3 : 1, 0);
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, (opt1 ? '> ' : '  ') + 'NEW RUN', SCREEN_W / 2, 115, opt1 ? 3 : 2, 1, undefined, 'center');
  }

  private renderGameOverOverlay(st: RenderState): void {
    this.ditherRect(0, 0, SCREEN_W, SCREEN_H, 0, 0.8);
    this.drawBox(14, 18, SCREEN_W - 28, 108, 0, 2, 1);
    drawOutlinedText(this.fb, SCREEN_W, SCREEN_H, 'YOU DIED', SCREEN_W / 2, 30, 3, 0, 2, 'center');
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, `FLOOR  B${st.floor.level}`, 30, 52, 2, 1);
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, `SCORE  ${st.player.score}`, 30, 62, 3, 1);
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, `BEST   ${st.save.bestScore}`, 30, 72, 2, 1);
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, `KILLS  ${st.player.kills}`, 30, 82, 2, 1);
    drawPixelText(this.fb, SCREEN_W, SCREEN_H, `SEED ${st.floor.seed}`, 30, 92, 1, 1);
    if (Math.floor(st.time * 2.5) % 2 === 0) {
      drawPixelText(this.fb, SCREEN_W, SCREEN_H, 'A/START: RETRY', SCREEN_W / 2, 110, 3, 1, undefined, 'center');
    }
  }
}
