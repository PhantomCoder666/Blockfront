import { getMasteryProgress } from './mastery';
import type {
  AttachmentSlot,
  PerkId,
  PerkSelection,
  PerkSlot,
  PlayerProfile,
  StreakId,
  WeaponAttachmentSelection,
  WeaponSpec,
} from './types';

export interface AttachmentSpec {
  id: string;
  slot: AttachmentSlot;
  name: string;
  shortName: string;
  description: string;
  unlockCost: number;
  masteryLevelReq: number;
  damageMult?: number;
  headshotMultAdd?: number;
  rangeMult?: number;
  dropoffStartMult?: number;
  recoilPitchMult?: number;
  recoilYawMult?: number;
  spreadHipMult?: number;
  spreadAdsMult?: number;
  reloadMsMult?: number;
  magSizeMult?: number;
  moveSpeedAdd?: number;
  adsFovDelta?: number;
  coverDamageMult?: number;
  suppressed?: boolean;
  zoomOverride?: number;
}

export const ATTACHMENTS: AttachmentSpec[] = [
  // Optics
  {
    id: 'iron',
    slot: 'optic',
    name: 'Factory Iron Sight',
    shortName: 'Iron',
    description: 'Standard open sight picture with zero weight penalty.',
    unlockCost: 0,
    masteryLevelReq: 0,
  },
  {
    id: 'reflex',
    slot: 'optic',
    name: 'Reflex Dot',
    shortName: 'Reflex',
    description: 'Crisp open-frame red dot. Tightens ADS spread by 15%.',
    unlockCost: 15,
    masteryLevelReq: 2,
    spreadAdsMult: 0.85,
    adsFovDelta: -4,
  },
  {
    id: 'acog',
    slot: 'optic',
    name: '2.4x Tactical ACOG',
    shortName: 'ACOG 2.4x',
    description: 'Magnified prism optic. +14% range and -22% ADS spread.',
    unlockCost: 22,
    masteryLevelReq: 3,
    rangeMult: 1.14,
    spreadAdsMult: 0.78,
    adsFovDelta: -14,
    zoomOverride: 2.4,
  },
  {
    id: 'thermal',
    slot: 'optic',
    name: 'Thermal Holo',
    shortName: 'Thermal',
    description: 'High-contrast holo frame. +10% range and -18% ADS spread.',
    unlockCost: 30,
    masteryLevelReq: 5,
    rangeMult: 1.1,
    spreadAdsMult: 0.82,
    adsFovDelta: -10,
  },

  // Muzzles
  {
    id: 'standard',
    slot: 'muzzle',
    name: 'Standard Crown',
    shortName: 'Standard',
    description: 'Balanced factory muzzle crown.',
    unlockCost: 0,
    masteryLevelReq: 0,
  },
  {
    id: 'suppressor',
    slot: 'muzzle',
    name: 'Tactical Suppressor',
    shortName: 'Suppressor',
    description: 'Muffles gunfire, hides minimap shot pings, and trims recoil 12%.',
    unlockCost: 18,
    masteryLevelReq: 2,
    suppressed: true,
    recoilPitchMult: 0.88,
    recoilYawMult: 0.88,
    rangeMult: 0.94,
  },
  {
    id: 'compensator',
    slot: 'muzzle',
    name: 'Ported Compensator',
    shortName: 'Compensator',
    description: 'Vents upward gas to cut vertical recoil by 24% and yaw by 20%.',
    unlockCost: 20,
    masteryLevelReq: 3,
    recoilPitchMult: 0.76,
    recoilYawMult: 0.8,
  },
  {
    id: 'heavy-barrel',
    slot: 'muzzle',
    name: 'Rifled Heavy Barrel',
    shortName: 'Heavy Barrel',
    description: '+18% effective range, +8% projectile damage, and extended falloff.',
    unlockCost: 26,
    masteryLevelReq: 4,
    damageMult: 1.08,
    rangeMult: 1.18,
    dropoffStartMult: 1.15,
  },

  // Magazines
  {
    id: 'standard',
    slot: 'mag',
    name: 'Standard Mag',
    shortName: 'Standard',
    description: 'Factory magazine feed.',
    unlockCost: 0,
    masteryLevelReq: 0,
  },
  {
    id: 'extended',
    slot: 'mag',
    name: 'Extended Drum/Mag',
    shortName: 'Extended',
    description: '+35% magazine capacity and +50% reserve ammo (+10% reload time).',
    unlockCost: 16,
    masteryLevelReq: 2,
    magSizeMult: 1.35,
    reloadMsMult: 1.1,
  },
  {
    id: 'fast',
    slot: 'mag',
    name: 'Fast Mag Pull',
    shortName: 'Fast Mag',
    description: 'Flared well + pull tab cuts reload duration by 28%.',
    unlockCost: 20,
    masteryLevelReq: 3,
    reloadMsMult: 0.72,
  },
  {
    id: 'ap',
    slot: 'mag',
    name: 'Armor-Piercing Rounds',
    shortName: 'AP Rounds',
    description: '+6% headshot multiplier and +55% damage vs destructible cover & turrets.',
    unlockCost: 28,
    masteryLevelReq: 5,
    headshotMultAdd: 0.12,
    coverDamageMult: 1.55,
  },

  // Underbarrels
  {
    id: 'standard',
    slot: 'underbarrel',
    name: 'Clean Rail',
    shortName: 'None',
    description: 'Unencumbered lower handguard.',
    unlockCost: 0,
    masteryLevelReq: 0,
  },
  {
    id: 'grip',
    slot: 'underbarrel',
    name: 'Vertical Foregrip',
    shortName: 'Vert Grip',
    description: 'Stabilizes sustained fire: -20% pitch recoil and -12% yaw drift.',
    unlockCost: 15,
    masteryLevelReq: 2,
    recoilPitchMult: 0.8,
    recoilYawMult: 0.88,
  },
  {
    id: 'laser',
    slot: 'underbarrel',
    name: 'Tactical Blue Laser',
    shortName: 'Tac Laser',
    description: 'Projects a visible cyan targeting beam; -30% hipfire spread.',
    unlockCost: 20,
    masteryLevelReq: 3,
    spreadHipMult: 0.7,
    moveSpeedAdd: 0.03,
  },
  {
    id: 'angled',
    slot: 'underbarrel',
    name: 'Angled Handstop',
    shortName: 'Angled Grip',
    description: '+4% strafe mobility, -15% ADS spread, and 12% quicker reloads.',
    unlockCost: 24,
    masteryLevelReq: 4,
    moveSpeedAdd: 0.04,
    spreadAdsMult: 0.85,
    reloadMsMult: 0.88,
  },
];

export const DEFAULT_ATTACHMENTS: WeaponAttachmentSelection = {
  optic: 'iron',
  muzzle: 'standard',
  mag: 'standard',
  underbarrel: 'standard',
};

export interface PerkSpec {
  id: PerkId;
  slot: PerkSlot;
  name: string;
  description: string;
  unlockCost: number;
  accentHex: string;
}

export const PERKS: PerkSpec[] = [
  // Mobility
  {
    id: 'lightweight',
    slot: 'mobility',
    name: 'Lightweight',
    description: '+10% sprint, slide, and wall-run velocity.',
    unlockCost: 0,
    accentHex: '#38bdf8',
  },
  {
    id: 'ghost',
    slot: 'mobility',
    name: 'Phantom Ghost',
    description: 'Invisible to enemy Recon UAV sweeps and quieter footsteps.',
    unlockCost: 30,
    accentHex: '#6366f1',
  },
  {
    id: 'overdrive-hook',
    slot: 'mobility',
    name: 'Grapple Capacitor',
    description: '-30% Grapple Hook recharge cooldown (5.6s instead of 8.0s).',
    unlockCost: 35,
    accentHex: '#06b6d4',
  },

  // Handling
  {
    id: 'sleight-of-hand',
    slot: 'handling',
    name: 'Sleight of Hand',
    description: '30% faster magazine reloads on all weapons.',
    unlockCost: 0,
    accentHex: '#f59e0b',
  },
  {
    id: 'steady-aim',
    slot: 'handling',
    name: 'Steady Aim',
    description: '-25% hipfire and airborne spread across primary & secondary guns.',
    unlockCost: 30,
    accentHex: '#fb923c',
  },
  {
    id: 'demolitionist',
    slot: 'handling',
    name: 'Demolitionist',
    description: '+60% damage vs destructible cover & turrets, +18% blast radius.',
    unlockCost: 35,
    accentHex: '#ef4444',
  },

  // Survivor
  {
    id: 'quick-fix',
    slot: 'survivor',
    name: 'Quick Fix',
    description: 'Immediately restore +45 HP upon eliminating an opponent.',
    unlockCost: 0,
    accentHex: '#22c55e',
  },
  {
    id: 'flak-jacket',
    slot: 'survivor',
    name: 'Flak Jacket',
    description: 'Reduce incoming explosive, RPG, and Orbital damage by 35%.',
    unlockCost: 30,
    accentHex: '#10b981',
  },
  {
    id: 'hardline',
    slot: 'survivor',
    name: 'Hardline',
    description: 'Earn every Scorestreak tier with 1 fewer kill in a life.',
    unlockCost: 40,
    accentHex: '#eab308',
  },
];

export const DEFAULT_PERKS: PerkSelection = {
  mobility: 'lightweight',
  handling: 'sleight-of-hand',
  survivor: 'quick-fix',
};

export interface ScorestreakSpec {
  id: StreakId;
  keyHint: string;
  name: string;
  shortName: string;
  killsRequired: number;
  description: string;
  accentHex: string;
  durationSec: number;
}

export const SCORESTREAKS: ScorestreakSpec[] = [
  {
    id: 'uav',
    keyHint: '5',
    name: 'Recon UAV',
    shortName: 'UAV',
    killsRequired: 3,
    description: '12s tactical radar sweep marking non-Ghost enemies on the minimap.',
    accentHex: '#38bdf8',
    durationSec: 12,
  },
  {
    id: 'turret',
    keyHint: '6',
    name: 'Sentry Auto-Turret',
    shortName: 'Turret',
    killsRequired: 5,
    description: 'Deploys an automated 180 HP 3D turret that locks onto enemies in sight.',
    accentHex: '#f59e0b',
    durationSec: 22,
  },
  {
    id: 'orbital',
    keyHint: '7',
    name: 'Orbital Sky Strike',
    shortName: 'Orbital',
    killsRequired: 7,
    description: 'Calls down a high-damage sky beam onto your aimed arena coordinate.',
    accentHex: '#ef4444',
    durationSec: 2,
  },
];

export function getStreakCost(id: StreakId, perks?: PerkSelection | null): number {
  const spec = SCORESTREAKS.find((s) => s.id === id);
  const base = spec?.killsRequired ?? 3;
  return perks?.survivor === 'hardline' ? Math.max(1, base - 1) : base;
}

export function getPerkById(id: string | undefined): PerkSpec | undefined {
  return PERKS.find((p) => p.id === id);
}

export function getAttachmentSpec(slot: AttachmentSlot, id: string | undefined): AttachmentSpec {
  const found = ATTACHMENTS.find((a) => a.slot === slot && a.id === id);
  if (found) return found;
  return ATTACHMENTS.find((a) => a.slot === slot)!;
}

export function attachmentUnlockKey(slot: AttachmentSlot, id: string): string {
  return `${slot}:${id}`;
}

export function isGunsmithEligible(weapon: WeaponSpec): boolean {
  return weapon.slot === 'primary' || weapon.slot === 'secondary';
}

export function isAttachmentUnlocked(
  weaponId: string,
  slot: AttachmentSlot,
  attId: string,
  profile: Pick<PlayerProfile, 'unlockedAttachments' | 'weaponMastery'> | null | undefined
): boolean {
  const spec = getAttachmentSpec(slot, attId);
  if (spec.unlockCost === 0 || spec.masteryLevelReq <= 0) return true;
  const key = attachmentUnlockKey(slot, attId);
  if (profile?.unlockedAttachments?.includes(key)) return true;
  const xp = profile?.weaponMastery?.[weaponId]?.xp ?? 0;
  return getMasteryProgress(profile?.weaponMastery?.[weaponId]).level >= spec.masteryLevelReq;
}

export function isPerkUnlocked(
  perkId: PerkId,
  profile: Pick<PlayerProfile, 'unlockedPerks'> | null | undefined
): boolean {
  const spec = getPerkById(perkId);
  if (!spec || spec.unlockCost === 0) return true;
  return Boolean(profile?.unlockedPerks?.includes(perkId));
}

export function getWeaponAttachments(
  weaponId: string,
  map?: Record<string, WeaponAttachmentSelection> | null
): WeaponAttachmentSelection {
  const entry = map?.[weaponId];
  return {
    optic: entry?.optic ?? 'iron',
    muzzle: entry?.muzzle ?? 'standard',
    mag: entry?.mag ?? 'standard',
    underbarrel: entry?.underbarrel ?? 'standard',
  };
}

export interface ResolvedWeaponStats extends WeaponSpec {
  suppressed: boolean;
  coverDamageMult: number;
  hasLaser: boolean;
  appliedAttachments: WeaponAttachmentSelection;
}

export function resolveWeaponWithAttachments(
  weapon: WeaponSpec,
  selection?: Partial<WeaponAttachmentSelection> | null,
  perks?: Partial<PerkSelection> | null
): ResolvedWeaponStats {
  const applied: WeaponAttachmentSelection = {
    optic: selection?.optic ?? 'iron',
    muzzle: selection?.muzzle ?? 'standard',
    mag: selection?.mag ?? 'standard',
    underbarrel: selection?.underbarrel ?? 'standard',
  };

  if (!isGunsmithEligible(weapon)) {
    const reloadMult = perks?.handling === 'sleight-of-hand' ? 0.7 : 1;
    const blastMult = perks?.handling === 'demolitionist' ? 1.18 : 1;
    const moveAdd = perks?.mobility === 'lightweight' ? 0.08 : 0;
    return {
      ...weapon,
      reloadMs: Math.round(weapon.reloadMs * reloadMult),
      blastRadius: weapon.blastRadius ? Number((weapon.blastRadius * blastMult).toFixed(2)) : undefined,
      moveSpeedMult: Number((weapon.moveSpeedMult + moveAdd).toFixed(3)),
      suppressed: false,
      coverDamageMult: perks?.handling === 'demolitionist' ? 1.6 : 1,
      hasLaser: false,
      appliedAttachments: DEFAULT_ATTACHMENTS,
    };
  }

  const optic = getAttachmentSpec('optic', applied.optic);
  const muzzle = getAttachmentSpec('muzzle', applied.muzzle);
  const mag = getAttachmentSpec('mag', applied.mag);
  const under = getAttachmentSpec('underbarrel', applied.underbarrel);
  const parts = [optic, muzzle, mag, under];

  let damageMult = 1;
  let headshotMultAdd = 0;
  let rangeMult = 1;
  let dropoffStartMult = 1;
  let recoilPitchMult = 1;
  let recoilYawMult = 1;
  let spreadHipMult = 1;
  let spreadAdsMult = 1;
  let reloadMsMult = 1;
  let magSizeMult = 1;
  let moveSpeedAdd = 0;
  let adsFovDelta = 0;
  let coverDamageMult = 1;
  let suppressed = false;

  for (const p of parts) {
    if (p.damageMult) damageMult *= p.damageMult;
    if (p.headshotMultAdd) headshotMultAdd += p.headshotMultAdd;
    if (p.rangeMult) rangeMult *= p.rangeMult;
    if (p.dropoffStartMult) dropoffStartMult *= p.dropoffStartMult;
    if (p.recoilPitchMult) recoilPitchMult *= p.recoilPitchMult;
    if (p.recoilYawMult) recoilYawMult *= p.recoilYawMult;
    if (p.spreadHipMult) spreadHipMult *= p.spreadHipMult;
    if (p.spreadAdsMult) spreadAdsMult *= p.spreadAdsMult;
    if (p.reloadMsMult) reloadMsMult *= p.reloadMsMult;
    if (p.magSizeMult) magSizeMult *= p.magSizeMult;
    if (p.moveSpeedAdd) moveSpeedAdd += p.moveSpeedAdd;
    if (p.adsFovDelta) adsFovDelta += p.adsFovDelta;
    if (p.coverDamageMult) coverDamageMult *= p.coverDamageMult;
    if (p.suppressed) suppressed = true;
  }

  if (perks?.handling === 'sleight-of-hand') reloadMsMult *= 0.7;
  if (perks?.handling === 'steady-aim') spreadHipMult *= 0.75;
  if (perks?.handling === 'demolitionist') coverDamageMult *= 1.6;
  if (perks?.mobility === 'lightweight') moveSpeedAdd += 0.08;

  const newMagSize =
    magSizeMult !== 1 && weapon.magSize > 1
      ? Math.max(weapon.magSize + 2, Math.round(weapon.magSize * magSizeMult))
      : weapon.magSize;
  const newReserve =
    weapon.reserveAmmo > 0 && magSizeMult > 1
      ? Math.round(weapon.reserveAmmo * 1.5)
      : weapon.reserveAmmo;

  const baseOpticType = weapon.opticType ?? (weapon.isScoped ? 'sniper' : 'iron');
  const nextOpticType =
    applied.optic === 'acog'
      ? 'acog'
      : applied.optic === 'reflex' || applied.optic === 'thermal'
        ? 'holo'
        : baseOpticType;

  return {
    ...weapon,
    damage: Math.max(1, Math.round(weapon.damage * damageMult)),
    headshotMult: Number((weapon.headshotMult + headshotMultAdd).toFixed(2)),
    range: Math.round(weapon.range * rangeMult),
    dropoffStart: Math.round(weapon.dropoffStart * dropoffStartMult),
    recoilPitch: Number((weapon.recoilPitch * recoilPitchMult).toFixed(4)),
    recoilYaw: Number((weapon.recoilYaw * recoilYawMult).toFixed(4)),
    spreadHip: Number((weapon.spreadHip * spreadHipMult).toFixed(4)),
    spreadAds: Number((weapon.spreadAds * spreadAdsMult).toFixed(4)),
    reloadMs: Math.max(350, Math.round(weapon.reloadMs * reloadMsMult)),
    magSize: newMagSize,
    reserveAmmo: newReserve,
    moveSpeedMult: Number((weapon.moveSpeedMult + moveSpeedAdd).toFixed(3)),
    adsFov: Math.max(18, Math.min(72, weapon.adsFov + adsFovDelta)),
    opticType: nextOpticType,
    isScoped: weapon.isScoped || applied.optic === 'acog',
    scopeZoomLevels:
      weapon.scopeZoomLevels ?? (optic.zoomOverride ? [optic.zoomOverride] : undefined),
    blastRadius:
      weapon.blastRadius
        ? Number((weapon.blastRadius * (perks?.handling === 'demolitionist' ? 1.18 : 1)).toFixed(2))
        : undefined,
    suppressed,
    coverDamageMult: Number(coverDamageMult.toFixed(2)),
    hasLaser: applied.underbarrel === 'laser',
    appliedAttachments: applied,
  };
}
