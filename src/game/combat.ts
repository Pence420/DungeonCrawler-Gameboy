import type { Enemy, PlayerState } from './types';

// All windows are simulation seconds (pause and hit stop freeze these).
export const COMBAT = {
  costs: [15, 24, 35],
  lightRecovery: 0.29,
  rogueRecovery: 0.24,
  heavyRecovery: 0.48,
  heavyMiss: 0.68,
  counterChargeRate: 1.8,
  attackPower: [1, 1.45, 2.1],
  parryWindow: 0.15,
  parryCooldown: 0.68,
  regenDelay: 0.7,
  exhaustion: 1,
  critCap: 0.55,
  curseKills: 3,
} as const;

export function parryWindow(p: PlayerState): number {
  return COMBAT.parryWindow + Math.min(0.05, p.parryBonus);
}

export function spendStamina(p: PlayerState, cost: number): void {
  p.stamina = Math.max(0, p.stamina - cost);
  p.regenDelay = COMBAT.regenDelay;
  if (p.stamina < COMBAT.costs[0]) {
    p.exhausted = COMBAT.exhaustion;
    p.blockActive = false;
    p.blockTimer = 0;
  }
}

export function recover(p: PlayerState, dt: number, charging: boolean): void {
  p.exhausted = Math.max(0, p.exhausted - dt);
  p.regenDelay = Math.max(0, p.regenDelay - dt);
  p.parryCooldown = Math.max(0, p.parryCooldown - dt);
  p.potionCooldown = Math.max(0, p.potionCooldown - dt);
  if (!p.blockActive && !charging && !p.regenDelay) {
    p.stamina = Math.min(p.maxStamina, p.stamina + p.staminaRegen * dt * (p.pack.ring === 'reed' ? 1.2 : 1));
  }
  // Resting can replenish only a finite reserve per floor. Kills still grant MP.
  const rate = p.mpRegen * (p.offhand === 'grimoire' ? 1.3 : 1);
  const amount = Math.min(p.mpReserve, p.maxMp - p.mp, rate * dt);
  p.mpReserve -= amount;
  p.mp += amount;
}

// After an interrupt, give the enemy one attack attempt before another stun.
// A successful parry always opens a fresh counter window at impact.
export function interrupt(e: Enemy, state: 'stagger' | 'frozen'): boolean {
  if (e.state === 'dead' || e.resolute) return false;
  e.state = state;
  e.telegraphKind = undefined;
  e.timer = e.isBoss ? 0.6 : state === 'frozen' ? 1.6 : 1;
  e.resolute = true;
  return true;
}
