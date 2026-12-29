import { itemArt } from './itemArt';
import { buckler, candlelight, grain, drawWeapon, surface } from './candlelight';
import { icon, weaponArt } from './gearArt';
import {
  idGrade,
  packLayout,
  actions,
  selected,
  describe,
  countItem,
  worn,
  isWeapon,
  isSupply,
  isRelic,
  power,
  staminaCost,
  slotFor,
  weapons,
  type PackMenu,
  type LootPreview,
  LOOT_PREVIEW_SECONDS,
} from './inventory';
import { COMBAT, parryWindow } from './combat';
import { isTileBlockingRay } from './dungeon';
import { drawOutlinedText, drawPixelText } from './font';
import { CEIL_TEXTURES, FLOOR_TEXTURES, SPRITES, Sprite, WALL_TEXTURES, blitSprite } from './textures';
import {
  ARMOR_META,
  BiomeId,
  DIR_DX,
  DIR_DY,
  EncounterState,
  Enemy,
  FloorData,
  FloatingText,
  GameMode,
  HUD_H,
  HUD_Y,
  OFFHAND_META,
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
  WEAPON_META,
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
  // Softened dither band prevents harsh pixel-crawl shimmer during movement
  let out = base;
  if (frac > 0.72) {
    out = base + 1;
  } else if (frac > 0.28) {
    const norm = (frac - 0.28) / 0.44;
    out = norm > bayer(sx, sy) ? base + 1 : base;
  }
  return out < 0 ? 0 : out > 3 ? 3 : out;
}

export interface RenderState {
  menu: PackMenu;
  mode: GameMode;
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
  victoryChoice: number;
  lootPreview?: LootPreview;
  toastText: string | null;
  toastTimer: number;
  lightningFlash: number;
  transitionAlpha: number;
  transitionLabel: string;
  save: SaveData;
  elapsedSec: number;
  screenFlash: number;
  screenFlashShade: 0 | 3;
  ghosting: boolean;
  showMinimap: boolean;
}

export class DungeonRenderer {
  private candlelit = false;
  private w = SCREEN_W;
  private fb = new Uint8Array(SCREEN_W * SCREEN_H);
  private zBuffer = new Float32Array(SCREEN_W);
  private imgData: ImageData | null = null;
  private ghostBuf = new Float32Array(SCREEN_W * SCREEN_H * 3);
  private ghostReady = false;
  private lightGrid = new Float32Array(25 * 25);

  public setWidth(width: number): void {
    const nextW = Math.max(SCREEN_W, Math.min(432, Math.round(width / 2) * 2));
    if (nextW === this.w) return;
    this.w = nextW;
    this.fb = new Uint8Array(this.w * SCREEN_H);
    this.zBuffer = new Float32Array(this.w);
    this.ghostBuf = new Float32Array(this.w * SCREEN_H * 3);
    this.imgData = null;
    this.ghostReady = false;
  }

  private ensureImageData(ctx: CanvasRenderingContext2D): ImageData {
    if (!this.imgData || this.imgData.width !== this.w) {
      this.imgData = ctx.createImageData(this.w, SCREEN_H);
    }
    return this.imgData;
  }

  private putPixel(x: number, y: number, c: number): void {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix >= 0 && ix < this.w && iy >= 0 && iy < SCREEN_H) {
      this.fb[iy * this.w + ix] = c & 3;
    }
  }

  private fillRect(x: number, y: number, w: number, h: number, c: number): void {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.w, Math.floor(x + w));
    const y1 = Math.min(SCREEN_H, Math.floor(y + h));
    for (let py = y0; py < y1; py++) {
      const row = py * this.w;
      for (let px = x0; px < x1; px++) {
        this.fb[row + px] = c;
      }
    }
  }

  private ditherRect(x: number, y: number, w: number, h: number, c: number, density: number): void {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.w, Math.floor(x + w));
    const y1 = Math.min(SCREEN_H, Math.floor(y + h));
    for (let py = y0; py < y1; py++) {
      const row = py * this.w;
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
    const { floor, player, time } = st;
    this.candlelit = st.paletteId === 'crypt';
    this.buildTorchLightGrid(floor, player, time);
    const camX = player.x + player.bumpX;
    const camY = player.y + player.bumpY;
    const camAngle = player.angle;
    const stepBounce = player.moveT < 1 ? Math.sin(player.moveT * Math.PI) * 1.4 : 0;
    const bobOffset = Math.sin(player.bobPhase) * 1.5 - stepBounce;
    const viewH = VIEW_H;
    const horizon = Math.floor(viewH / 2 + bobOffset + st.shakeY);
    const isDark = player.mutator === 'darkness';

    const hasLantern = player.passiveRelics.includes('lantern');
    const lightBias = isDark ? (hasLantern ? 0.72 : 0.45) : hasLantern ? 1.12 : 1.0;

    // 1. Raycast floor, ceiling & walls (with animated sliding doors!)
    this.renderWorld3D(floor, camX, camY, camAngle, horizon, viewH, st.shakeX, time, lightBias);

    // 2. Z-sorted sprites
    this.renderSprites3D(st, camX, camY, camAngle, horizon, viewH, lightBias);

    // 3. Ambient biome atmosphere particles
    this.renderBiomeAtmosphere(floor.biome, time, viewH);
    // Pulse in time with the low-health heartbeat, below combat cues and menus.
    if (this.candlelit && player.hp <= player.maxHp * 0.3) {
      const beat = st.elapsedSec % 1.25;
      const pulse = Math.max(0, 1 - Math.min(beat, Math.abs(beat - 0.19)) * 7);
      const width = Math.floor(4 + pulse * 10);
      for (let y = 0; y < VIEW_H; y++)
        for (let x = 0; x < width; x++) {
          if (bayer(x, y) > 1 - x / width) continue;
          this.fb[y * this.w + x] = this.fb[(y + 1) * this.w - 1 - x] = 18;
        }
    }

    const ox = Math.floor((this.w - SCREEN_W) / 2);

    // 4. Active combat/spell particles
    for (const pt of st.particles) {
      if (pt.y < viewH) {
        this.fillRect(pt.x + ox + st.shakeX, pt.y + st.shakeY, pt.size, pt.size, pt.color);
      }
    }

    // 5. Lightning bolt flash
    if (st.lightningFlash > 0) {
      const boltX = Math.floor(this.w / 2 + Math.sin(time * 40) * 6);
      for (let y = 0; y < VIEW_H - 20; y += 6) {
        const j = Math.floor(Math.sin(y * 0.4 + time * 55) * 5);
        this.fillRect(boltX + j, y, 2, 7, 3);
      }
    }

    // 6. Unique First-person weapon/shield viewmodel + recoil + charge bar
    this.renderWeaponViewmodel(player, time, st.shakeX, st.shakeY);

    // 7. Scrolling Top N-E-S-W Compass Bar during play!
    if (st.mode === 'PLAYING') {
      this.renderCompassBar(floor, player, time);
    }

    // 8. Boss HP bar (placed cleanly beneath compass bar!)
    if (st.mode === 'PLAYING' && st.bossActive && st.bossActive.hp > 0) {
      this.renderBossBar(st.bossActive);
    }

    // 9. Contextual prompt
    if (st.mode === 'PLAYING' && st.prompt) {
      const prompt = st.prompt.replace(/^A:/, 'Z:');
      const pw = prompt.length * 4 + 8;
      const px = Math.floor(this.w / 2 - pw / 2);
      const py = VIEW_H - 13;
      this.fillRect(px, py, pw, 9, 0);
      this.fillRect(px, py, pw, 1, 2);
      this.fillRect(px, py + 8, pw, 1, 2);
      drawPixelText(this.fb, this.w, SCREEN_H, prompt, this.w / 2, py + 2, 3, 1, undefined, 'center');
    }

    // 10. Floating combat text
    if (st.mode === 'PLAYING') {
      for (const ft of st.floatingTexts) {
        drawOutlinedText(this.fb, this.w, SCREEN_H, ft.text, ft.x + ox, ft.y, ft.color, 0, 1, 'center');
      }
    }

    // Warn about committed attacks outside the view, including ranged shots.
    if (st.mode === 'PLAYING') {
      for (const e of floor.enemies) {
        if (e.state !== 'windup') continue;
        const dx = e.gx - player.gx;
        const dy = e.gy - player.gy;
        if (!e.telegraphKind && Math.abs(dx) + Math.abs(dy) !== 1) continue;
        const forward = dx * DIR_DX[player.dir] + dy * DIR_DY[player.dir];
        if (forward > 0) continue;
        const side = dy * DIR_DX[player.dir] - dx * DIR_DY[player.dir];
        const label = side === 0 ? '! REAR !' : side < 0 ? '! LEFT' : 'RIGHT !';
        const x = side === 0 ? this.w / 2 : side < 0 ? 17 : this.w - 17;
        drawOutlinedText(this.fb, this.w, SCREEN_H, label, x, side ? 55 : VIEW_H - 32, 3, 0, 1, 'center');
      }
    }

    // 11. Flashes (hurt/heal/spell)
    if (st.screenFlash > 0) {
      this.ditherRect(0, 0, this.w, viewH, st.screenFlashShade, Math.min(0.85, st.screenFlash));
    } else if (player.hurtFlash > 0 && st.mode === 'PLAYING') {
      const f = Math.min(0.65, player.hurtFlash * 1.4);
      this.ditherRect(0, 0, this.w, 8, 0, f);
      this.ditherRect(0, viewH - 8, this.w, 8, 0, f);
      this.ditherRect(0, 0, 10, viewH, 0, f);
      this.ditherRect(this.w - 10, 0, 10, viewH, 0, f);
    } else if (player.healFlash > 0 && st.mode === 'PLAYING') {
      this.ditherRect(0, 0, this.w, viewH, 3, Math.min(0.42, player.healFlash));
    }

    // 12. Bottom status bar
    this.renderHUD(st);

    // 13. Overlays
    if (st.mode === 'PACK') this.renderPack(st);
    else if (st.mode === 'MAP') this.renderFullMapOverlay(st);
    else if (st.mode === 'PAUSED') this.renderPauseOverlay(st);
    else if (st.mode === 'CHOICE') this.renderChoiceOverlay(st);
    else if (st.mode === 'SHOP') this.renderShopOverlay(st);
    else if (st.mode === 'ENCOUNTER' && st.encounter) this.renderEncounterOverlay(st);
    else if (st.mode === 'VICTORY') this.renderVictoryOverlay(st);
    else if (st.mode === 'GAME_OVER') this.renderGameOverOverlay(st);

    // Keep the centre clear for attack cues and interaction prompts.
    if (st.mode === 'PLAYING' && st.lootPreview) {
      const { item, stored, remaining } = st.lootPreview;
      const name = describe(item)[0];
      const hint = stored ? 'ELITE / I PACK' : 'FULL / ON FLOOR';
      const width = 26 + Math.max(hint.length, name.length) * 4;
      const accent = this.candlelit ? (stored ? 25 : 22) : 3;
      const slide = Math.max(0, 1 - Math.min(remaining, LOOT_PREVIEW_SECONDS - remaining) / 0.16);
      const x = 3 - Math.round(width * slide * slide);
      const y = VIEW_H - (st.prompt ? 35 : 23);
      this.drawBox(x, y, width, 20, 0, 1, 0);
      this.fillRect(x, y, 1, 20, accent);
      blitSprite(this.fb, this.w, SCREEN_H, itemArt(item, true, this.candlelit), x + 3, y + 2);
      drawPixelText(this.fb, this.w, SCREEN_H, name, x + 21, y + 4, 3, 1);
      drawPixelText(this.fb, this.w, SCREEN_H, hint, x + 21, y + 11, 2, 1);
      this.fillRect(x, y + 19, Math.ceil(width * remaining / LOOT_PREVIEW_SECONDS), 1, accent);
    } else if (st.mode !== 'PACK' && st.toastText && st.toastTimer > 0) {
      const tw = Math.min(this.w - 12, st.toastText.length * 4 + 14);
      const tx = Math.floor((this.w - tw) / 2);
      const topY = st.mode === 'PLAYING' ? 12 : 3;
      const slide = st.toastTimer > 2.4 ? Math.floor((2.7 - st.toastTimer) * 40 - 12) : topY;
      // A notification must not hide an attack cue or the elite marker.
      const danger = st.mode === 'PLAYING' && (st.bossActive || floor.enemies.some(e =>
        e.state === 'windup' || (e.eliteLoot && e.state !== 'dead' && Math.hypot(e.x - player.x, e.y - player.y) < 6)
      ));
      const ry = danger ? VIEW_H - (st.prompt ? 26 : 13) : Math.min(topY, slide);
      this.drawBox(tx, ry, tw, 11, 0, 3, 2);
      drawPixelText(this.fb, this.w, SCREEN_H, st.toastText, this.w / 2, ry + 3, 3, 1, undefined, 'center');
    }

    // 15. Transition wipe
    if (st.transitionAlpha > 0.01) {
      this.ditherRect(0, 0, this.w, SCREEN_H, 0, st.transitionAlpha);
      if (st.transitionAlpha > 0.65 && st.transitionLabel) {
        drawOutlinedText(
          this.fb,
          this.w,
          SCREEN_H,
          st.transitionLabel,
          this.w / 2,
          SCREEN_H / 2 - 4,
          3,
          0,
          1,
          'center',
        );
      }
    }

    this.blitToCanvas(ctx, st.paletteId, st.ghosting);
  }

  private blitToCanvas(ctx: CanvasRenderingContext2D, paletteId: PaletteId, ghosting: boolean): void {
    const pal = paletteId === 'crypt' ? candlelight : PALETTES[paletteId].colors;
    const img = this.ensureImageData(ctx);
    const out = img.data;
    const total = this.w * SCREEN_H;
    if (ghosting) {
      const keep = this.ghostReady ? 0.34 : 0;
      const fresh = 1 - keep;
      for (let i = 0; i < total; i++) {
        const rgb = pal[this.fb[i]];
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
      for (let i = 0; i < total; i++) {
        const rgb = pal[this.fb[i]];
        const o = i << 2;
        out[o] = rgb[0];
        out[o + 1] = rgb[1];
        out[o + 2] = rgb[2];
        out[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  /** Scrolling N · E · S · W compass strip at top of 3D view + Wayfinder stairs dot */
  private renderCompassBar(floor: FloorData, player: PlayerState, time: number): void {
    const barW = 84;
    const bx = Math.floor((this.w - barW) / 2);
    this.fillRect(bx, 0, barW, 9, 0);
    this.fillRect(bx, 9, barW, 1, 1);
    // center caret
    this.putPixel(this.w / 2, 0, 3);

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
      const sx = Math.floor(this.w / 2 + (diff / halfFov) * (barW / 2 - 4));
      drawPixelText(this.fb, this.w, SCREEN_H, c.label, sx, 2, c.label === 'N' ? 3 : 2, 1, undefined, 'center');
    }

    // Wayfinder relic OR boss slain beacon shows Exit Stairs marker on compass!
    const bossAlive = floor.enemies.some((e) => e.isBoss && e.state !== 'dead');
    if (player.passiveRelics.includes('compass') || !bossAlive) {
      const ang = Math.atan2(floor.stairsY + 0.5 - player.y, floor.stairsX + 0.5 - player.x);
      let diff = ang - player.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const clamped = Math.max(-halfFov, Math.min(halfFov, diff));
      const mx = Math.floor(this.w / 2 + (clamped / halfFov) * (barW / 2 - 5));
      if (Math.floor(time * 4) % 2 === 0 || Math.abs(diff) < 0.35) {
        this.fillRect(mx - 1, 7, 2, 2, 3);
      }
    }
  }

  private renderBiomeAtmosphere(biome: BiomeId, time: number, viewH: number): void {
    const w = this.w;
    const count = Math.round((biome === 'storm' || biome === 'frost' ? 14 : 9) * (w / SCREEN_W));
    for (let i = 0; i < count; i++) {
      const seed = i * 37.1;
      if (biome === 'cistern') {
        const x = (i * 23 + Math.floor(time * 2)) % w;
        const y = Math.floor((time * 48 + seed * 3) % viewH);
        this.putPixel(x, y, 3);
        this.putPixel(x, Math.max(0, y - 1), 2);
      } else if (biome === 'frost') {
        const x = Math.floor((i * 19 + Math.sin(time * 1.4 + seed) * 10 + time * 5 + w) % w);
        const y = Math.floor((time * 18 + seed * 5) % viewH);
        this.putPixel(x, y, 3);
        if (i % 3 === 0) this.putPixel(x + 1, y, 2);
      } else if (biome === 'storm') {
        const x = Math.floor((i * 17 + w * 2 - time * 38) % w);
        const y = Math.floor((time * 92 + seed * 4) % viewH);
        this.putPixel(x, y, 3);
        this.putPixel(Math.min(w - 1, x + 1), Math.max(0, y - 2), 2);
        this.putPixel(Math.min(w - 1, x + 2), Math.max(0, y - 4), 1);
      } else if (biome === 'fungal') {
        const x = Math.floor((i * 23 + Math.sin(time * 0.9 + seed) * 12 + w) % w);
        const y = Math.floor((viewH - ((time * 9 + seed * 3) % viewH)) % viewH);
        if (Math.floor(time * 3 + i) % 4 !== 0) this.putPixel(x, y, i % 2 === 0 ? 3 : 2);
      } else if (biome === 'clock') {
        const x = Math.floor((i * 21 + Math.sin(time * 2.8 + seed) * 6 + w) % w);
        const y = Math.floor(viewH - ((time * 26 + seed * 5) % viewH));
        this.putPixel(x, y, i % 3 === 0 ? 3 : 2);
      } else if (biome === 'void') {
        const x = Math.floor((i * 19 + Math.cos(time * 1.1 + seed) * 14 + w) % w);
        const y = Math.floor(viewH - ((time * 14 + seed * 4) % viewH));
        this.putPixel(x, y, 3);
        if (Math.floor(time * 6 + i) % 3 === 0) this.putPixel(x, Math.min(viewH - 1, y + 1), 2);
      } else if (biome === 'ash') {
        const x = Math.floor((i * 21 + Math.sin(time * 1.8 + seed) * 14 + w) % w);
        const y = Math.floor(viewH - ((time * 22 + seed * 4) % viewH));
        this.putPixel(x, y, i % 2 === 0 ? 3 : 2);
      } else if (biome === 'moss' || biome === 'ossuary') {
        const x = Math.floor((i * 23 + time * 4 + Math.sin(time + seed) * 8) % w);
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
    const fovScale = 0.72 * (this.w / SCREEN_W);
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
        for (let x = 0; x < this.w; x++) this.fb[y * this.w + x] = 0;
        continue;
      }
      const rowDistance = posZ / p;
      const stepX = (rowDistance * (rayDirX1 - rayDirX0)) / this.w;
      const stepY = (rowDistance * (rayDirY1 - rayDirY0)) / this.w;
      let fx = camX + rowDistance * rayDirX0;
      let fy = camY + rowDistance * rayDirY0;

      const baseDistLight = Math.max(0.08, Math.min(0.96, 1.08 - rowDistance * 0.19)) * lightBias;
      const rowOffset = y * this.w;
      const floorTex = FLOOR_TEXTURES[biome] ?? FLOOR_TEXTURES.moss;
      const ceilTex = CEIL_TEXTURES[biome] ?? CEIL_TEXTURES.moss;
      const ceilBias = biome === 'frost' ? 1.06 : biome === 'void' ? 0.78 : biome === 'ash' ? 0.92 : 0.96;

      for (let x = 0; x < this.w; x++) {
        const tx = Math.floor(fx);
        const ty = Math.floor(fy);
        const tu = ((fx - tx) * TEX_SIZE) & (TEX_SIZE - 1);
        const tv = ((fy - ty) * TEX_SIZE) & (TEX_SIZE - 1);
        const tIdx = (tv << 5) | tu;

        let raw = 1;
        if (isFloor) {
          const tile =
            tx >= 0 && ty >= 0 && tx < floor.width && ty < floor.height
              ? floor.tiles[ty][tx]
              : TileType.Brick;
          if (tile === TileType.Trap) {
            const u = tu >> 1;
            const v = tv >> 1;
            const key = `${tx},${ty}`;
            const cycle = ((floor.trapTimers[key] ?? 0) + time) % 2.4;
            const armed = cycle > 1.45;
            const warning = cycle > 1.0 && !armed;
            const spikeSpot = (u === 3 || u === 12) && (v === 3 || v === 12);
            const inner = u >= 2 && u <= 13 && v >= 2 && v <= 13;
            const rattle = warning && Math.floor(time * 12) % 2 === 0;
            raw = spikeSpot
              ? armed ? 2.9 : rattle ? 2.0 : 0.5
              : inner
                ? armed ? 1.15 : warning ? 0.8 : 0.35
                : 1.85;
          } else {
            raw = floorTex[tIdx];
            if (biome === 'cistern') {
              const ripple = Math.sin((fx + fy) * 4.2 + time * 2.8);
              if (ripple > 0.72) raw = Math.min(2.6, raw + 0.48);
              else if (ripple < -0.65) raw = Math.max(0.35, raw - 0.28);
            } else if (biome === 'frost') {
              const glint = Math.sin((fx - fy) * 3.8 + time * 1.4);
              if (glint > 0.78 && raw >= 2) raw = 2.75;
            } else if (biome === 'fungal') {
              if (raw >= 2 && Math.sin(time * 2.2 + tx * 2.1 + ty * 1.7) > 0.45) raw = 2.65;
            } else if (biome === 'storm') {
              const wet = Math.sin(fx * 5 + fy * 3.5 + time * 3.8);
              if (wet > 0.78) raw = Math.min(2.55, raw + 0.42);
            } else if (biome === 'void') {
              if (raw >= 2 && Math.sin(time * 2.0 + tx + ty) > 0.35) raw = 2.65;
            } else if (biome === 'ash') {
              if (raw === 0 && Math.sin(time * 2.2 + tx + ty) > -0.15) raw = 2.15;
            }
          }
        } else {
          raw = ceilTex[tIdx] * ceilBias;
        }

        const torch = this.sampleTorchLight(floor, fx, fy);
        const light = Math.min(1.04, baseDistLight + torch * 0.48);
        if (this.candlelit) {
          const wet = grain(tu >> 1, tv);
          const grit = grain(tu, tv);
          const sheen = isFloor && wet > 0.86 && grit > 0.5 ? torch + 0.34 : 0;
          const worn = raw * (0.68 + grit * 0.27) + sheen;
          this.fb[rowOffset + x] = surface(
            worn,
            light * (isFloor ? 1 : 0.66),
            torch,
            x,
            y,
            biome === 'frost' ? 6 : 0,
          );
        } else this.fb[rowOffset + x] = shadeWithDither(raw, light, x, y);
        fx += stepX;
        fy += stepY;
      }
    }

    const sxShift = Math.round(shakeX);
    for (let x = 0; x < this.w; x++) {
      const cameraX = (2 * x) / this.w - 1;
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
      if (screenX < 0 || screenX >= this.w) continue;

      const tile =
        mapX >= 0 && mapY >= 0 && mapX < floor.width && mapY < floor.height
          ? floor.tiles[mapY][mapX]
          : TileType.Brick;
      const hasSwitch = floor.shortcut?.button === mapX+','+mapY;
      const tex = WALL_TEXTURES[tile] ?? WALL_TEXTURES[TileType.Brick];
      const crackLevel = tile === TileType.Secret ? (floor.wallCracks?.[`${mapX},${mapY}`] ?? 0) : 0;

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
      const sideFactor = side === 1 ? 0.78 : 1.0;
      const distLight = Math.max(0.14, 1.08 - perpDist * 0.15) * lightBias;
      let specialBoost = 0;
      if (tile === TileType.Stairs) specialBoost = 0.22 + Math.sin(time * 3.8) * 0.08;
      else if (tile === TileType.LockedDoor || tile === TileType.Gate) specialBoost = 0.08 + Math.sin(time * 2.8) * 0.03;
      else if (tile === TileType.Secret) specialBoost = 0.06 + crackLevel * 0.08;
      const light = Math.min(1.08, (distLight + torchBoost * 0.56 + specialBoost) * sideFactor);

      const step = TEX_SIZE / Math.max(1, lineHeight);
      let texPos = (drawStart - (horizon - lineHeight / 2)) * step + doorLift * TEX_SIZE;

      const door = tile===TileType.Door || tile===TileType.LockedDoor;
      const spill = grain(mapX,mapY)>0.76 && !door && !hasSwitch;
      const streak = grain(texX+mapX, mapY);
      const edgeFalloff = 1-0.43*((2*x/this.w)-1)**2;
      for (let y = drawStart; y <= drawEnd; y++) {
        const texY = Math.floor(texPos);
        texPos += step;
        if (texY >= TEX_SIZE) {
          // Dark doorway gap revealed beneath sliding door!
          this.fb[y * this.w + screenX] = 0;
          continue;
        }
        const safeY = Math.max(0, Math.min(TEX_SIZE - 1, texY));
        let raw = tex[safeY * TEX_SIZE + texX];
        if (hasSwitch) {
          const mark = Math.abs(texX-16)+Math.abs(safeY-18);
          if(mark<=4) raw=mark===4 ? 0 : mark===3 ? 2 : mark===0 ? 3 : 1;
        }
        if (crackLevel > 0) {
          // Progressive chipped fracture lines hinting wall is close to shattering!
          const diag1 = Math.abs(texX - safeY) <= (crackLevel >= 2 ? 1 : 0);
          const diag2 = crackLevel >= 2 && Math.abs(TEX_SIZE - 1 - texX - safeY) <= 1;
          if ((diag1 && safeY > 4 && safeY < 27) || (diag2 && safeY > 6 && safeY < 25)) {
            raw = 0;
          } else if (crackLevel >= 2 && Math.abs(texX - 15) <= 2 && Math.abs(safeY - 16) <= 2) {
            raw = Math.floor(time * 8) % 2 === 0 ? 3 : 0;
          }
        }
        let shade = shadeWithDither(raw, light, screenX, y);
        // Subtle grounded contact shadow where walls meet floor
        if (y === drawEnd && perpDist < 5.5 && shade > 0) shade -= 1;
        if (this.candlelit) {
          const grit = grain(texX, safeY);
          const blood =
            spill &&
            Math.abs(texX - 14) < 7 &&
            streak > 0.48 &&
            safeY > 8 + grit * 3 &&
            safeY < 11 + 15 * streak ** 3;
          const stain = !door && safeY < streak * streak * 10 + grit * 2;
          const rim = Math.min(safeY, 31 - safeY);
          let relief = raw * (0.76 + 0.26 * grit) + (grit > 0.94 ? 0.24 : 0);
          if (door) {
            relief *= 0.72 + 0.4 * streak;
            if ((safeY === 7 || safeY === 24) && texX % 6 === 3) relief = 3;
          } else if (stain) relief *= 0.54;
          if (blood) relief = 0.8 + relief * 0.65;
          const material = blood ? 5 : stain ? 4 : biome === 'frost' ? 6 : 0;
          const occlusion = 0.58 + Math.min(0.42, rim * 0.07);
          shade = surface(
            relief,
            light * edgeFalloff * occlusion,
            torchBoost + (door ? 0.19 : 0),
            screenX,
            y,
            material,
          );
        }
        this.fb[y * this.w + screenX] = shade;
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
    const fovScale = 0.72 * (this.w / SCREEN_W);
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
      impactIn?: number;
      telegraphKind?: Enemy['telegraphKind'];
      stagger?: boolean;
      frozen?: boolean;
      burning?: boolean;
      shocked?: boolean;
      elite?: boolean;
      hpRatio?: number;
      emissive?: boolean;
      flame?: boolean;
      eyeRow?: number;
      wounds?: number;
      armorBroken?: boolean;
      windupDuration?: number;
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
        case 'loot':
          if (p.item) {sprite=icon(p.item); scale=0.40; vOffset=0.24+bob; emissive=true;}
          break;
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
        case 'npc_keeper':
          sprite = SPRITES.npc_keeper;
          scale = floor.level === 1 ? 0.59 : 0.83;
          vOffset = floor.level === 1 ? 0.23 : 0.1;
          emissive = true;
          break;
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
          sprite = icon('potion'); scale = 0.36; vOffset = 0.22 + bob; emissive = true; break;
        case 'ether':
          sprite = icon('tonic'); scale = 0.36; vOffset = 0.22 + bob; emissive = true; break;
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
          sprite = SPRITES.crystal; scale = 0.62; vOffset = 0.21 + Math.sin(time * 3 + (p.bobOffset ?? 0)) * 0.015; emissive = true; break;
        case 'chain':
          sprite = SPRITES.chain; scale = 0.66; vOffset = -0.24; break;
        case 'bones':
          sprite = SPRITES.bones; scale = 0.45; vOffset = 0.38; break;
      }
      if (!sprite) continue;
      const dx = p.x - camX;
      const dy = p.y - camY;
      list.push({ x: p.x, y: p.y, dist2: dx * dx + dy * dy, sprite, scale, vOffset, emissive, flame:p.kind==='torch'||p.kind==='brazier' });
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
        sprite = e.state === 'windup' ? SPRITES.wraith_1 : SPRITES.wraith_0;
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

      // The windup is tied to the simulated attack clock, including slow
      // slams. A brief follow-through keeps the actual impact legible.
      if (e.state === 'windup') {
        const progress = 1 - Math.min(1, e.timer / (e.windupDuration ?? 0.78));
        const pull = Math.sin(Math.PI * 0.5 * progress);
        const rush = e.telegraphKind === 'charge';
        if (e.kind === 'spider' && progress > 0.2) sprite = SPRITES.spider_rear;
        scale *= 1 - pull * (rush ? 0.18 : 0.08);
        vOffset += pull * (rush ? 0.09 : -0.055);
      } else if (e.strikeTime && e.state === 'idle') {
        const strike = e.strikeTime / 0.24;
        scale *= 1 + strike * 0.19;
        vOffset += strike * 0.075;
      }
      const dx = e.x - camX;
      const dy = e.y - camY;
      list.push({
        x: e.x, y: e.y, dist2: dx * dx + dy * dy, sprite, scale, vOffset,
        flash: e.hitFlash > 0 || (e.state === 'frozen' && Math.floor(time * 8) % 2 === 0),
        flipX,
        telegraph: e.state === 'windup',
        impactIn: e.timer,
        windupDuration: e.windupDuration,
        wounds: e.hp / e.maxHp < 0.3 ? 2 : e.hp / e.maxHp < 0.65 ? 1 : 0,
        armorBroken: e.armorBroken,
        eyeRow: e.kind === 'wraith' ? 7 : e.kind === 'archon' ? 10 : undefined,
        telegraphKind: e.telegraphKind,
        stagger: e.state === 'stagger',
        frozen: e.state === 'frozen',
        burning: (e.burnTimer ?? 0) > 0,
        shocked: (e.shockTimer ?? 0) > 0,
        elite: !!e.eliteLoot,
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

      const spriteScreenX = Math.floor((this.w / 2) * (1 + transformX / transformY)) + sxShift;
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
      const drawEndX = Math.min(this.w - 1, x1);

      const torch = this.sampleTorchLight(floor, item.x, item.y);
      const light = item.emissive
        ? 1.06
        : Math.min(1.1, Math.max(0.22, (1.15 - transformY * 0.13) * lightBias + torch * 0.55));

      let drewAny = false;
      for (let stripe = drawStartX; stripe < drawEndX; stripe++) {
        const zbIdx = stripe - sxShift;
        if (zbIdx < 0 || zbIdx >= this.w) continue;
        if (transformY >= this.zBuffer[zbIdx]) continue;
        drewAny = true;
        let texX = Math.floor(((stripe - x0) * item.sprite.w) / drawW);
        if (item.flipX) texX = item.sprite.w - 1 - texX;
        texX = Math.max(0, Math.min(item.sprite.w - 1, texX));
        for (let py = drawStartY; py < drawEndY; py++) {
          const texY = Math.max(0, Math.min(item.sprite.h - 1, Math.floor(((py - y0) * item.sprite.h) / drawH)));
          const v = item.sprite.data[texY * item.sprite.w + texX];
          if (v < 0) continue;
          if (this.candlelit && texY === item.eyeRow && (texX === 16 || texX === 19)) {
            this.fb[py * this.w + stripe] = item.telegraph ? 23 : 21;
            continue;
          }
          if (!item.flash && v > 0 && (item.wounds || item.armorBroken)) {
            const chest = texY / item.sprite.h;
            const cut = texX + texY - item.sprite.w/2 - item.sprite.h/2;
            if (item.armorBroken && chest>0.35 && chest<0.66 && Math.abs(cut)<1.5) {
              this.fb[py*this.w+stripe] = this.candlelit ? 15 : 0;
              continue;
            }
            if (item.wounds && chest>0.36 && chest<0.8 && Math.abs(cut)<=item.wounds && grain(texX,texY)<0.67) {
              this.fb[py*this.w+stripe] = this.candlelit ? 19 : 1;
              continue;
            }
          }
          const col = item.flash ? 3 : shadeWithDither(v, light, stripe, py);
          this.fb[py * this.w + stripe] =
            !this.candlelit || item.flash || !v
              ? col
              : item.flame && texY < item.sprite.h * 0.49
                ? 20 + v
                : item.flame
                  ? 11 + v * 2
                  : surface(v, light + 0.08, torch, stripe, py, item.burning ? 3 : item.frozen ? 6 : 0);
        }
      }

      if (!drewAny) continue;

      const hasBar = item.hpRatio !== undefined && item.hpRatio < 1 && item.hpRatio > 0 && transformY < 5;
      const statusY = hasBar ? Math.max(11, y0 - 11) : Math.max(11, y0 - 7);
      if (item.telegraph && transformY < 6) {
        // Close enemies can extend above the viewport. Keep the cue below the boss bar.
        const cueY = Math.max(st.bossActive ? 25 : 13, statusY);
        const remaining = item.impactIn ?? 0;
        const imminent = remaining <= parryWindow(st.player);
        const cueX = Math.max(15, Math.min(this.w - 16, spriteScreenX));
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
        this.fillRect(cueX - 14, cueY - 1, 28, 7, 0);
        drawOutlinedText(this.fb, this.w, SCREEN_H, tLabel, cueX, cueY, 3, 0, 1, 'center');
        this.fillRect(cueX - 11, cueY + 6, 22, 4, 0);
        this.fillRect(cueX - 10, cueY + 7, 20, 2, 1);
        const fill = imminent ? 20 : Math.max(1, Math.round(20 * (1 - remaining / (item.windupDuration ?? 0.85))));
        this.fillRect(cueX - 10, cueY + 7, fill, 2, this.candlelit ? (imminent ? 23 : 21) : imminent ? 3 : 2);
      } else if (item.elite && transformY < 6 && !item.frozen && !item.stagger) {
        drawOutlinedText(this.fb, this.w, SCREEN_H, 'ELITE', spriteScreenX, statusY, 3, 0, 1, 'center');
      } else if (item.frozen && y0 > 12 && transformY < 6) {
        drawOutlinedText(this.fb, this.w, SCREEN_H, 'ICE', spriteScreenX, statusY, 3, 0, 1, 'center');
      } else if (item.burning && y0 > 12 && transformY < 6) {
        drawOutlinedText(this.fb, this.w, SCREEN_H, 'BRN', spriteScreenX, statusY, Math.floor(time * 10) % 2 === 0 ? 3 : 2, 0, 1, 'center');
      } else if (item.shocked && y0 > 12 && transformY < 6) {
        drawOutlinedText(this.fb, this.w, SCREEN_H, 'ZAP', spriteScreenX, statusY, Math.floor(time * 14) % 2 === 0 ? 3 : 2, 0, 1, 'center');
      } else if (item.stagger && y0 > 12 && transformY < 6) {
        drawOutlinedText(this.fb, this.w, SCREEN_H, '*', spriteScreenX, statusY, 3, 0, 1, 'center');
      }

      if (hasBar && item.hpRatio !== undefined) {
        const bw = Math.max(10, Math.min(20, Math.floor(drawW * 0.85)));
        const bx = spriteScreenX - Math.floor(bw / 2);
        const by = Math.max(item.elite ? 19 : 11, y0 - 4);
        this.fillRect(bx - 1, by - 1, bw + 2, 4, 0);
        this.fillRect(bx, by, bw, 2, 1);
        this.fillRect(bx, by, Math.max(1, Math.round(bw * item.hpRatio)), 2, 3);
      }
    }
  }

  private renderWeaponViewmodel(player: PlayerState, time: number, shakeX: number, shakeY: number): void {
    const ox = Math.floor((this.w - SCREEN_W) / 2);
    const spread = Math.min(82, Math.round(this.w * 0.29));
    const wingShift = ox + 48 - spread;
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
    let leftX = 12 + wingShift + idleBobX * 0.5 + (player.blockActive ? spread - 21 : 0) + shakeX;
    let leftY =
      VIEW_H -
      (player.offhand === 'buckler' ? 29 : isTome ? 24 + Math.sin(time * 4) * 2 : 22) +
      idleBobY * 0.5 +
      shieldLift +
      recoilY * 0.5 +
      shakeY;
    if (isDual && player.attackTimer > 0 && player.attackDur > 0) {
      const p = Math.max(0, 1 - player.attackTimer / player.attackDur);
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
    if (this.candlelit && player.offhand === 'buckler') {
      blitSprite(this.fb, this.w, VIEW_H, buckler(player.dents), leftX - 9, leftY - 2, 1);
    } else blitSprite(this.fb, this.w, VIEW_H, offSprite, leftX, leftY, leftScale, false, leftForce);
    if (player.blockActive && player.blockTimer > 0) {
      this.ditherRect(leftX, leftY, offSprite.w * leftScale, 3, 3, 0.85);
    }

    const chargeJitter = player.chargeReady ? Math.sin(time * 58) * 1.4 : 0;
    const chargeBack = player.chargeRatio * 10;
    let swX = this.w - 48 - wingShift + idleBobX + chargeBack + chargeJitter + shakeX;
    let swY = VIEW_H - 34 + idleBobY + recoilY + chargeBack * 0.75 + shakeY;
    let flip = false;

    if (player.castFlash > 0) {
      swY -= 10;
      this.ditherRect(swX - 6, swY - 6, 22, 22, 3, player.castFlash);
    }

    // Crisp heavy-slash shockwave crescent across screen center!
    if (player.heavySlashFlash > 0) {
      const cx = this.w / 2;
      const rad = 46;
      for (let i = 0; i < 26; i++) {
        const t = i / 25;
        const ax = cx - rad + t * rad * 2 + shakeX;
        const ay = 52 - Math.sin(t * Math.PI) * 24 + shakeY;
        this.fillRect(ax, ay, 4, 2, 3);
        this.fillRect(ax, ay + 2, 3, 2, Math.floor(time * 24) % 2 === 0 ? 3 : 2);
      }
    }

    const swinging = player.attackTimer > 0 && player.attackDur > 0;
    const phase = swinging ? Math.max(0, 1 - player.attackTimer / player.attackDur) : 0;
    if (swinging && !this.candlelit) {
      const p = phase;
      const swing = Math.sin(p * Math.PI);
      if (player.attackCombo % 2 === 0) {
        swX = ox + 118 - p * 68 + shakeX;
        swY = VIEW_H - 42 - swing * 18 + p * 12 + recoilY + shakeY;
      } else {
        swX = ox + 52 + p * 68 + shakeX;
        swY = VIEW_H - 40 - swing * 16 + p * 10 + recoilY + shakeY;
        flip = true;
      }
      if (p > 0.12 && p < 0.72) {
        for (let i = 0; i < 18; i++) {
          const t = i / 17;
          const ax = ox + (flip ? 42 + t * 76 : 118 - t * 76);
          const ay = 40 + Math.sin(t * Math.PI) * -14 + (t - p) * 32;
          if (Math.abs(t - p) < 0.35) {
            this.fillRect(ax + shakeX, ay + shakeY, 3, 2, 3);
            this.fillRect(ax + shakeX, ay + 2 + shakeY, 2, 1, 2);
          }
        }
      }
    }

    // Unique weapon sprite per tier!
    if (this.candlelit) {
      const thrust = player.weapon === 'spear' || player.weapon === 'knife';
      const sweep = Math.sin(Math.PI * Math.pow(phase, 0.72));
      const handX =
        this.w / 2 + spread + idleBobX + shakeX + chargeBack * 0.6 - sweep * (spread - (thrust ? 28 : 15));
      const handY = VIEW_H - 15 + idleBobY + shakeY + recoilY * 0.36 + chargeBack * 0.5 - sweep * (thrust ? 10 : 5);
      const angle = 0.08 + player.chargeRatio * 0.36 - sweep * (thrust ? 0.05 : 0.78);
      const scale = Math.min(1.16, this.w / 160);
      drawWeapon(
        this.fb,
        this.w,
        VIEW_H,
        player.weapon,
        handX,
        handY,
        angle,
        scale,
        player.bloodied === player.weapon,
      );
      if (player.chargeReady) {
        const glint = (time * 14) % 9;
        this.fillRect(handX - 6 + glint, handY - 5, 3, 2, 23);
      }
    } else blitSprite(this.fb, this.w, VIEW_H, weaponArt(player.weapon), swX, swY - 10, 2, flip);
    if (!this.candlelit && player.chargeReady) {
      const spark = (Math.floor(time * 13) % 9) + 3;
      this.fillRect(swX + (flip ? 23 - spark : spark) * 2, swY - 10 + spark * 2, 3, 3, 3);
    }

    // Compact charge bar while holding attack
    if (player.chargeRatio > 0) {
      const cw = 46;
      const cx = Math.floor(this.w / 2 - cw / 2);
      const cy = VIEW_H - 7;
      this.fillRect(cx - 1, cy - 1, cw + 2, 5, 0);
      this.fillRect(cx, cy, cw, 3, 1);
      const fill = Math.max(2, Math.round(cw * player.chargeRatio));
      this.fillRect(cx, cy, fill, 3, player.chargeReady && Math.floor(time * 16) % 2 === 0 ? 3 : player.chargeReady ? 2 : 3);
      if (player.chargeReady) {
        drawOutlinedText(this.fb, this.w, SCREEN_H, 'HEAVY!', this.w / 2, cy - 8, 3, 0, 1, 'center');
      }
    }
  }

  private renderBossBar(boss: Enemy): void {
    const bw = 92;
    const bx = Math.floor((this.w - bw) / 2);
    const by = 12;
    const teleMap: Record<string, string> = {
      slam: 'SLM',
      nova: 'NOV',
      charge: 'RSH',
      volley: 'SHT',
    };
    const tele = boss.state === 'windup' && boss.telegraphKind ? ` [${teleMap[boss.telegraphKind] ?? '!'}]` : '';
    const label = `${boss.phase === 2 ? `${boss.name} II` : boss.name}${tele}`;
    drawOutlinedText(this.fb, this.w, SCREEN_H, label, this.w / 2, by, 3, 0, 1, 'center');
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
    const ox = Math.floor((this.w - SCREEN_W) / 2);
    this.fillRect(0, HUD_Y, this.w, HUD_H, 0);
    this.fillRect(0, HUD_Y, this.w, 1, 2);
    this.fillRect(0, HUD_Y + 1, this.w, 1, 1);

    // Optional clean widescreen flanking gear panels when extra horizontal space exists!
    if (ox >= 28) {
      const lw = ox - 5;
      this.fillRect(ox - 2, HUD_Y + 3, 1, HUD_H - 6, 1);
      this.fillRect(ox + SCREEN_W + 1, HUD_Y + 3, 1, HUD_H - 6, 1);
      drawPixelText(this.fb, this.w, SCREEN_H, WEAPON_META[player.weapon].short, 3, HUD_Y + 6, 3, 1);
      drawPixelText(this.fb, this.w, SCREEN_H, OFFHAND_META[player.offhand].short, 3, HUD_Y + 15, 2, 1);
      drawPixelText(this.fb, this.w, SCREEN_H, ARMOR_META[player.armor].short, 3, HUD_Y + 23, 2, 1);

      const rx = ox + SCREEN_W + 5;
      if (lw >= 24) {
        drawPixelText(this.fb, this.w, SCREEN_H, `ATK${power(player)}`, rx, HUD_Y + 6, 3, 1);
        drawPixelText(this.fb, this.w, SCREEN_H, `KL:${player.kills}`, rx, HUD_Y + 15, 2, 1);
        const scTxt = lw >= 32 ? `SC:${player.score}` : `${player.score}`;
        drawPixelText(this.fb, this.w, SCREEN_H, scTxt, rx, HUD_Y + 23, 2, 1);
      }
    }

    const psnBlink = player.poisonTimer > 0 && Math.floor(st.time * 8) % 2 === 0;
    this.drawBox(ox + 3, HUD_Y + 4, 24, 24, 1, psnBlink ? 3 : 2, 0);
    blitSprite(this.fb, this.w, SCREEN_H, this.getPortraitForPlayer(player), ox + 7, HUD_Y + 8, 1);
    if (player.poisonTimer > 0) {
      drawPixelText(this.fb, this.w, SCREEN_H, 'PSN', ox + 15, HUD_Y + 22, psnBlink ? 3 : 0, 1, undefined, 'center');
    }

    if (player.maxHp <= 6) {
      for (let i = 0; i < player.maxHp; i++) {
        blitSprite(this.fb, this.w, SCREEN_H, i < player.hp ? SPRITES.icon_heart : SPRITES.icon_heart_empty, ox + 30 + i * 8, HUD_Y + 4, 1);
      }
    } else {
      blitSprite(this.fb, this.w, SCREEN_H, SPRITES.icon_heart, ox + 30, HUD_Y + 4, 1);
      const hpW = 26;
      const hpFill = Math.max(0, Math.round((player.hp / player.maxHp) * hpW));
      this.fillRect(ox + 39, HUD_Y + 5, hpW + 2, 5, 1);
      this.fillRect(ox + 40, HUD_Y + 6, hpW, 3, 0);
      if (hpFill > 0) this.fillRect(ox + 40, HUD_Y + 6, hpFill, 3, this.candlelit ? 20 : 3);
      drawPixelText(this.fb, this.w, SCREEN_H, `${player.hp}/${player.maxHp}`, ox + 69, HUD_Y + 5, 3, 1);
    }
    const flBadge = player.difficulty === 'hardcore' ? `H${floor.level}` : `B${floor.level}`;
    drawPixelText(this.fb, this.w, SCREEN_H, flBadge, ox + 106, HUD_Y + 5, 3, 1, undefined, 'right');

    const mpW = 36;
    const mpFill = Math.round((player.mp / player.maxMp) * mpW);
    this.fillRect(ox + 30, HUD_Y + 13, mpW + 2, 4, 1);
    this.fillRect(ox + 31, HUD_Y + 14, mpW, 2, 0);
    if (mpFill > 0) this.fillRect(ox + 31, HUD_Y + 14, mpFill, 2, this.candlelit ? 25 : 3);
    const sp = SPELLS[player.spell];
    const ready = player.mp >= getEffectiveSpellMpCost(player.spell, player.offhand) && player.spellCooldown <= 0 && !player.blockActive && !player.attackTimer && !player.exhausted;
    drawPixelText(this.fb, this.w, SCREEN_H, `C:${sp.short}`, ox + 70, HUD_Y + 13, ready ? 3 : 1, 1);

    const stW = 36;
    const stFill = Math.round((player.stamina / player.maxStamina) * stW);
    this.fillRect(ox + 31, HUD_Y + 18, stW, 3, 1);
    if (stFill > 0) this.fillRect(ox + 31, HUD_Y + 18, stFill, 3, player.regenDelay ? 2 : this.candlelit ? 16 : 3);
    this.fillRect(ox + 31 + Math.floor(stW * COMBAT.costs[0] / player.maxStamina), HUD_Y + 18, 1, 3, 0);
    if (player.exhausted) {
      drawOutlinedText(this.fb, this.w, SCREEN_H, 'EXHAUSTED', this.w / 2, VIEW_H - 23, 3, 0, 1, 'center');
    } else if (player.parryCooldown > 0) {
      const width = Math.round(28 * (1 - player.parryCooldown / COMBAT.parryCooldown));
      this.fillRect(ox + 71, HUD_Y + 19, 28, 2, 1);
      this.fillRect(ox + 71, HUD_Y + 19, width, 2, 3);
    }

    drawPixelText(this.fb, this.w, SCREEN_H, `G:${player.gold}`, ox + 30, HUD_Y + 22, 3, 1);
    blitSprite(this.fb, this.w, SCREEN_H, SPRITES.icon_key_hud, ox + 64, HUD_Y + 22, 1);
    drawPixelText(this.fb, this.w, SCREEN_H, `${player.keys}`, ox + 73, HUD_Y + 22, 3, 1);
    blitSprite(this.fb, this.w, SCREEN_H, SPRITES.icon_potion_hud, ox + 82, HUD_Y + 22, 1);
    drawPixelText(this.fb, this.w, SCREEN_H, `${player.potions}`, ox + 90, HUD_Y + 22, 3, 1);

    this.fillRect(ox + 108, HUD_Y + 3, 1, HUD_H - 6, 1);

    if (!st.showMinimap) {
      drawPixelText(
        this.fb,
        this.w,
        SCREEN_H,
        floor.isEndless ? 'ENDLESS' : 'REGION ' + Math.ceil(floor.level / 2),
        ox + 113,
        HUD_Y + 6,
        2,
        1,
      );
      drawPixelText(this.fb, this.w, SCREEN_H, this.runTime(st.elapsedSec), ox + 113, HUD_Y + 15, 3, 1);
      drawPixelText(this.fb, this.w, SCREEN_H, 'N: MAP', ox + 113, HUD_Y + 23, 2, 1);
      return;
    }
    const mapX = ox + 112;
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
        else if (t === TileType.Stairs || t === TileType.Ascent) this.fillRect(px, py, cell, cell, Math.floor(st.time * 4) % 2 === 0 ? 3 : 2);
        else if (t === TileType.LockedDoor || t === TileType.Door || t === TileType.Gate) this.fillRect(px, py, cell, cell, 2);
      }
    }
    this.fillRect(cx - 1, cy - 1, 2, 2, Math.floor(st.time * 6) % 2 === 0 ? 3 : 2);
  }

  private renderShopOverlay(st: RenderState): void {
    const ox = Math.floor((this.w - SCREEN_W) / 2);
    this.ditherRect(0, 0, this.w, VIEW_H, 0, 0.72);
    this.drawBox(ox + 6, 6, SCREEN_W - 12, VIEW_H - 12, 0, 3, 2);
    drawPixelText(this.fb, this.w, SCREEN_H, 'PEDDLER', ox + 14, 12, 3, 1);
    drawPixelText(this.fb, this.w, SCREEN_H, `GOLD ${st.player.gold}`, ox + SCREEN_W - 14, 12, 3, 1, undefined, 'right');

    st.shopItems.forEach((it, idx) => {
      const active = idx === st.shopIndex;
      const by = 24 + idx * 17;
      this.drawBox(ox + 11, by, SCREEN_W - 22, 15, active ? 1 : 0, active ? 3 : 1, active ? 2 : 0);
      const label = it.sold ? `${it.title} [SOLD]` : it.title;
      drawPixelText(this.fb, this.w, SCREEN_H, (active ? '>' : ' ') + label, ox + 15, by + 5, it.sold ? 1 : active ? 3 : 2, 1);
      if (!it.sold) {
        const can = st.player.gold >= it.cost;
        drawPixelText(this.fb, this.w, SCREEN_H, `${it.cost}G`, ox + SCREEN_W - 16, by + 5, can ? 3 : 1, 1, undefined, 'right');
      }
    });
    drawPixelText(this.fb, this.w, SCREEN_H, 'Z:BUY  X:LEAVE', this.w / 2, VIEW_H - 14, 2, 1, undefined, 'center');
  }

  private renderEncounterOverlay(st: RenderState): void {
    const enc = st.encounter;
    if (!enc) return;
    const ox = Math.floor((this.w - SCREEN_W) / 2);
    this.ditherRect(0, 0, this.w, VIEW_H, 0, 0.78);
    this.drawBox(ox + 6, 6, SCREEN_W - 12, VIEW_H - 12, 0, 3, 2);
    drawPixelText(this.fb, this.w, SCREEN_H, enc.title, ox + 14, 12, 3, 1);
    if (enc.kind !== 'lore') {
      drawPixelText(this.fb, this.w, SCREEN_H, `${st.player.gold}G`, ox + SCREEN_W - 14, 12, 3, 1, undefined, 'right');
    }

    let y = 22;
    for (const line of enc.lines.slice(0, 3)) {
      drawPixelText(this.fb, this.w, SCREEN_H, line, enc.kind === 'lore' ? this.w / 2 : ox + 14, y, 2, 1, undefined, enc.kind === 'lore' ? 'center' : 'left');
      y += 9;
    }

    const optStartY = enc.kind === 'lore' ? VIEW_H - 34 : 33;
    const rowH = 16;
    enc.options.forEach((opt, idx) => {
      const active = idx === st.encounterIndex;
      const by = optStartY + idx * rowH;
      this.drawBox(ox + 11, by, SCREEN_W - 22, 14, active ? 1 : 0, active ? 3 : 1, active ? 2 : 0);
      const col = opt.disabled ? 1 : active ? 3 : 2;
      drawPixelText(this.fb, this.w, SCREEN_H, (active ? '>' : ' ') + opt.label, ox + 14, by + 4, col, 1);
      const rightTxt = opt.cost ? `${opt.cost}G` : opt.sub;
      if (rightTxt) {
        drawPixelText(this.fb, this.w, SCREEN_H, rightTxt, ox + SCREEN_W - 15, by + 4, opt.disabled ? 1 : active ? 3 : 2, 1, undefined, 'right');
      }
    });

    if (enc.kind !== 'lore') {
      const activeOpt = enc.options[st.encounterIndex];
      const foot = activeOpt?.cost && activeOpt.sub ? activeOpt.sub : 'Z:PICK  X:EXIT';
      drawPixelText(this.fb, this.w, SCREEN_H, foot, this.w / 2, VIEW_H - 13, 2, 1, undefined, 'center');
    }
  }

  private renderPack({ player: p, menu: m }: RenderState) {
    const { w, ox, pitch, panel, right, slot } = packLayout(this.w);
    const mid = Math.floor((panel + right) / 2);
    const ink = this.candlelit ? 4 : 0;
    const edge = this.candlelit ? 6 : 1;
    const gold = this.candlelit ? 16 : 3;
    const label = (
      value: string,
      x: number,
      y: number,
      c: 0 | 1 | 2 | 3 = 3,
      align: 'left' | 'center' | 'right' = 'left',
    ) => drawPixelText(this.fb, this.w, SCREEN_H, value, x, y, c, 1, undefined, align);
    const center = (value: string, y: number, c: 0 | 1 | 2 | 3 = 3) => label(value, mid, y, c, 'center');
    const corners = (x: number, y: number, width: number, h: number, c: number) => {
      for (const dx of [0, width - 1])
        for (const dy of [0, h - 1]) {
          this.fillRect(x + dx - (dx ? 3 : 0), y + dy, 4, 1, c);
          this.fillRect(x + dx, y + dy - (dy ? 3 : 0), 1, 4, c);
        }
    };
    this.fillRect(0, 0, this.w, SCREEN_H, 0);
    this.fillRect(ox + 4, 12, w - 8, 1, edge);
    this.fillRect(ox + 4, 12, 18, 1, gold);
    label('PACK ' + p.pack.slots.length + '/12', ox + 5, 4);
    label('ATK ' + power(p) + '   ' + p.gold + 'G   KEY ' + p.keys, right - 1, 4, 3, 'right');
    const gear = worn(p);
    const tags = ['RH', 'LH', 'AR', 'RG', 'AM', 'R1', 'R2', 'R3'];
    for (let i = 0; i < 20; i++) {
      const { x, y } = slot(i);
      const id = i < 12 ? p.pack.slots[i]?.id : gear[i - 12];
      const active = i === m.cursor;
      const grade = id && idGrade(id);
      const accent = grade === 'BOSS' ? gold : grade === 'ELITE' ? 25 : grade === 'CURSED' ? 20 : edge;
      this.fillRect(x, y, pitch - 1, 17, active ? gold : edge);
      this.fillRect(x + 1, y + 1, pitch - 3, 15, active ? (this.candlelit ? 13 : 1) : ink);
      if (id) {
        blitSprite(
          this.fb,
          this.w,
          SCREEN_H,
          itemArt(id, true, this.candlelit),
          x + Math.floor((pitch - 17) / 2),
          y,
        );
        if (grade) this.fillRect(x + 1, y + 1, 3, 1, this.candlelit ? accent : 2);
        const count = i < 12 ? p.pack.slots[i].count : 1;
        if (count > 1) drawOutlinedText(this.fb, this.w, SCREEN_H, String(count), x + pitch - 6, y + 10, 3, 0);
      } else label(i >= 12 ? tags[i - 12] : '.', x + Math.floor(pitch / 2) - 1, y + 6, active ? 3 : 1, 'center');
      if (active) corners(x, y, pitch - 1, 17, 3);
    }
    label('EQUIPMENT', ox + 4, 72, 2);
    this.fillRect(ox + 44, 74, panel - ox - 49, 1, edge);
    const item = selected(p, m);
    this.drawBox(panel, 16, right - panel, 100, ink, edge, 0);
    corners(panel, 16, right - panel, 100, gold);
    if (item) {
      const [name, desc] = describe(item);
      const grade = idGrade(item);
      const accent = this.candlelit ? (grade === 'ELITE' ? 25 : grade === 'CURSED' ? 20 : gold) : 2;
      // Engraved halo behind the large specimen.
      for (let y = -16; y <= 16; y++)
        for (let x = -16; x <= 16; x++) {
          const d = x * x + y * y;
          if (d >= 229 && d <= 252) this.fillRect(mid + x, 35 + y, 1, 1, edge);
          else if (this.candlelit && d < 220) this.fillRect(mid + x, 35 + y, 1, 1, 5);
        }
      for (const side of [-1, 1]) {
        this.fillRect(mid + side * 23 - 3, 35, 7, 1, edge);
        this.fillRect(mid + side * 23 - 1, 35, 3, 1, accent);
        this.fillRect(mid + side * 23, 34, 1, 3, accent);
      }
      blitSprite(this.fb, this.w, SCREEN_H, itemArt(item, false, this.candlelit), mid - 16, 19);
      center(name, 54);
      const kind = isSupply(item)
        ? 'SUPPLY'
        : isRelic(item)
          ? 'RELIC'
          : ['WEAPON', 'OFFHAND', 'ARMOR', 'RING', 'AMULET'][slotFor(item)];
      center([grade, kind, m.cursor >= 12 ? 'WORN' : ''].filter(Boolean).join(' '), 62, 2);
      const chars = Math.floor((right - panel - 8) / 4);
      let line = '',
        y = 71;
      for (const word of desc.split(' ')) {
        if (line.length + word.length > chars) {
          center(line.trim(), y);
          y += 7;
          line = '';
        }
        line += word + ' ';
      }
      center(line.trim(), y);
      if (isWeapon(item)) {
        center('ATK ' + power(p) + ' > ' + power(p, item), 87);
        center('STA ' + staminaCost(p, item, 15) + ' / ' + staminaCost(p, item, 35), 94, 2);
      } else if (!isSupply(item) && m.cursor < 12 && !isRelic(item)) {
        const old = gear[slotFor(item)];
        center('REPLACES', 87, 2);
        center(old ? describe(old)[0] : 'EMPTY', 94);
      } else if (isSupply(item)) {
        center('OWNED ' + countItem(p.pack, item), 94, 2);
      }
      const opts = actions(p, m);
      if (opts.length) {
        this.fillRect(panel + 4, 102, right - panel - 8, 10, m.action >= 0 ? gold : edge);
        if (m.action >= 0) {
          label('<', panel + 8, 105, 0);
          label('>', right - 11, 105, 0);
          center(opts[m.action], 105, 0);
        } else center('Z  ACTIONS', 105);
      } else center('BASE GEAR', 105, 2);
    } else {
      center('EMPTY SLOT', 56);
      if (m.cursor >= 12)
        center(
          ['MAIN HAND', 'OFF HAND', 'ARMOR', 'RING', 'AMULET', 'RELIC', 'RELIC', 'RELIC'][m.cursor - 12],
          65,
          2,
        );
    }
    p.pack.quick.forEach((id, i) => {
      const x = ox + 4 + Math.floor((i * w) / 2);
      this.fillRect(x, 119, 8, 9, edge);
      label(String(i + 1), x + 2, 121);
      label(describe(id)[0] + '  X' + countItem(p.pack, id), x + 11, 121, countItem(p.pack, id) ? 3 : 2);
    });
    this.fillRect(ox + 4, 130, w - 8, 1, edge);
    label(
      m.message || (m.action < 0 ? 'Z ACTIONS    X CLOSE' : 'L/R CHOOSE    Z OK    X BACK'),
      ox + Math.floor(w / 2),
      134,
      3,
      'center',
    );
  }

  private renderFullMapOverlay(st: RenderState): void {
    const { floor, player } = st;
    const boxX = Math.floor((this.w - (SCREEN_W - 20)) / 2);
    this.ditherRect(0, 0, this.w, VIEW_H, 0, 0.72);
    this.drawBox(boxX, 6, SCREEN_W - 20, VIEW_H - 12, 0, 3, 1);
    drawPixelText(this.fb, this.w, SCREEN_H, floor.isEndless ? floor.name : `REGION ${Math.ceil(floor.level/2)}  ${floor.name}`, this.w / 2, 11, 3, 1, undefined, 'center');

    const cell = Math.min(5,Math.floor(134/floor.width));
    const mapPixW = floor.width * cell;
    const mapPixH = floor.height * cell;
    const ox = Math.floor((this.w - mapPixW) / 2);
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
        } else if (t === TileType.Stairs || t === TileType.Ascent) {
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
        p.kind === 'loot' ||
        p.kind === 'chest' ||
        p.kind === 'key' ||
        p.kind === 'relic' ||
        p.kind === 'shrine' ||
        p.kind === 'merchant' ||
        p.kind === 'npc_keeper' ||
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

    if(floor.seal) {
      for(const pr of floor.props) {
        if(!floor.seal.switches.includes(pr.gx+','+pr.gy)||!floor.revealed[pr.gy][pr.gx]) continue;
        const lit=pr.kind==='lever_on'||pr.kind==='plate_on';
        drawOutlinedText(this.fb,this.w,SCREEN_H,lit?'+':pr.kind==='lever'?'L':'P',ox+pr.gx*cell,oy+pr.gy*cell,3,0);
      }
    }
    const plx = ox + player.gx * cell + (cell >> 1) - 1;
    const ply = oy + player.gy * cell + (cell >> 1) - 1;
    this.fillRect(plx, ply, 3, 3, Math.floor(st.time * 6) % 2 === 0 ? 3 : 2);
    const ddx = [0, 2, 0, -2][player.dir];
    const ddy = [-2, 0, 2, 0][player.dir];
    this.putPixel(plx + 1 + ddx, ply + 1 + ddy, 3);

    if(floor.seal) drawPixelText(this.fb, this.w, SCREEN_H, 'L:LEVER  P:PLATE  +:LIT', this.w/2, VIEW_H-23, 2, 1, undefined,'center');
    drawPixelText(this.fb, this.w, SCREEN_H, `SEED ${floor.seed}   X:CLOSE`, this.w / 2, VIEW_H - 14, 2, 1, undefined, 'center');
  }

  private renderPauseOverlay(st: RenderState): void {
    const ox = Math.floor((this.w - SCREEN_W) / 2);
    this.ditherRect(0, 0, this.w, VIEW_H, 0, 0.65);
    this.drawBox(ox + 22, 18, 116, 76, 0, 3, 1);
    drawPixelText(this.fb, this.w, SCREEN_H, 'PAUSED', this.w / 2, 26, 3, 1, undefined, 'center');
    drawPixelText(this.fb, this.w, SCREEN_H, `SCORE  ${st.player.score}`, this.w / 2, 40, 2, 1, undefined, 'center');
    drawPixelText(this.fb, this.w, SCREEN_H, `KILLS  ${st.player.kills}`, this.w / 2, 50, 2, 1, undefined, 'center');
    drawPixelText(this.fb, this.w, SCREEN_H, `PARRY  ${st.player.parries}`, this.w / 2, 60, 2, 1, undefined, 'center');
    drawPixelText(this.fb, this.w, SCREEN_H, `SEED ${st.floor.seed}`, this.w / 2, 70, 1, 1, undefined, 'center');
    drawPixelText(this.fb, this.w, SCREEN_H, 'ESC:RESUME  M:PACK', this.w / 2, 82, 3, 1, undefined, 'center');
  }

  private renderChoiceOverlay(st: RenderState): void {
    const ox = Math.floor((this.w - SCREEN_W) / 2);
    this.ditherRect(0, 0, this.w, VIEW_H, 0, 0.7);
    this.drawBox(ox + 8, 12, SCREEN_W - 16, 88, 0, 3, 2);
    const source = st.choices.some(c => c.id.startsWith('supply:')) ? 'CHEST' : 'BOSS';
    drawPixelText(this.fb, this.w, SCREEN_H, source + ' / PICK ONE', this.w / 2, 19, 3, 1, undefined, 'center');

    st.choices.forEach((ch, idx) => {
      const active = idx === st.choiceIndex;
      const by = 32 + idx * 29;
      this.drawBox(ox + 14, by, SCREEN_W - 28, 25, active ? 1 : 0, active ? 3 : 2, active ? 2 : 0);
      const comparison = isWeapon(ch.id) ? '  ATK ' + power(st.player) + '>' + power(st.player, ch.id) : '';
      drawPixelText(this.fb, this.w, SCREEN_H, (active ? '> ' : '  ') + ch.title + comparison, ox + 19, by + 5, active ? 3 : 2, 1);
      drawPixelText(this.fb, this.w, SCREEN_H, ch.desc, ox + 27, by + 14, active ? 2 : 1, 1);
    });
    drawPixelText(this.fb, this.w, SCREEN_H, 'Z: PICK  W/S: MOVE', this.w / 2, 91, 2, 1, undefined, 'center');
  }

  private runTime(seconds: number): string {
    return Math.floor(seconds / 60) + ':' + (Math.floor(seconds) % 60).toString().padStart(2, '0');
  }

  private renderVictoryOverlay(st: RenderState): void {
    const ox = Math.floor((this.w - SCREEN_W) / 2);
    this.ditherRect(0, 0, this.w, SCREEN_H, 0, 0.8);
    this.drawBox(ox + 10, 12, SCREEN_W - 20, 120, 0, 3, 2);
    drawOutlinedText(this.fb, this.w, SCREEN_H, 'VICTORY!', this.w / 2, 21, 3, 0, 2, 'center');
    drawPixelText(this.fb, this.w, SCREEN_H, `SCORE  ${st.player.score}   ${this.runTime(st.elapsedSec)}`, ox + 28, 41, 3, 1);
    drawPixelText(this.fb, this.w, SCREEN_H, `GOLD   ${st.player.gold}`, ox + 28, 51, 2, 1);
    drawPixelText(this.fb, this.w, SCREEN_H, `KILLS  ${st.player.kills}`, ox + 28, 61, 2, 1);
    drawPixelText(this.fb, this.w, SCREEN_H, `PARRY  ${st.player.parries}`, ox + 28, 71, 2, 1);
    drawPixelText(this.fb, this.w, SCREEN_H, `SECRET ${st.player.secrets}`, ox + 28, 81, 2, 1);

    const opt0 = st.victoryChoice === 0;
    this.drawBox(ox + 18, 95, SCREEN_W - 36, 13, opt0 ? 1 : 0, opt0 ? 3 : 1, 0);
    drawPixelText(this.fb, this.w, SCREEN_H, (opt0 ? '> ' : '  ') + 'ENDLESS B11+', this.w / 2, 99, opt0 ? 3 : 2, 1, undefined, 'center');

    const opt1 = st.victoryChoice === 1;
    this.drawBox(ox + 18, 111, SCREEN_W - 36, 13, opt1 ? 1 : 0, opt1 ? 3 : 1, 0);
    drawPixelText(this.fb, this.w, SCREEN_H, (opt1 ? '> ' : '  ') + 'NEW RUN', this.w / 2, 115, opt1 ? 3 : 2, 1, undefined, 'center');
  }

  private renderGameOverOverlay(st: RenderState): void {
    const ox = Math.floor((this.w - SCREEN_W) / 2);
    this.ditherRect(0, 0, this.w, SCREEN_H, 0, 0.8);
    this.drawBox(ox + 14, 18, SCREEN_W - 28, 108, 0, 2, 1);
    drawOutlinedText(this.fb, this.w, SCREEN_H, 'YOU DIED', this.w / 2, 30, 3, 0, 2, 'center');
    drawPixelText(this.fb, this.w, SCREEN_H, `FLOOR  B${st.floor.level}    ${this.runTime(st.elapsedSec)}`, ox + 30, 52, 2, 1);
    drawPixelText(this.fb, this.w, SCREEN_H, `SCORE  ${st.player.score}`, ox + 30, 62, 3, 1);
    drawPixelText(this.fb, this.w, SCREEN_H, `BEST   ${st.save.bestScore}`, ox + 30, 72, 2, 1);
    drawPixelText(this.fb, this.w, SCREEN_H, `KILLS  ${st.player.kills}`, ox + 30, 82, 2, 1);
    drawPixelText(this.fb, this.w, SCREEN_H, `SEED ${st.floor.seed}`, ox + 30, 92, 1, 1);
    if (Math.floor(st.time * 2.5) % 2 === 0) {
      drawPixelText(this.fb, this.w, SCREEN_H, 'ENTER: RETRY', this.w / 2, 110, 3, 1, undefined, 'center');
    }
  }
}
