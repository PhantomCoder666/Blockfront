import type { WeaponMasteryEntry } from './types';

export interface MasteryMilestone {
  level: number;
  name: string;
  xpRequired: number;
  skinId: string;
  color: string;
}

export const MASTERY_MILESTONES: MasteryMilestone[] = [
  { level: 1, name: 'Bronze Forged', xpRequired: 100, skinId: 'mastery-bronze', color: '#d97706' },
  { level: 2, name: 'Golden Alloy', xpRequired: 300, skinId: 'mastery-gold', color: '#fbbf24' },
  { level: 3, name: 'Diamond Lattice', xpRequired: 650, skinId: 'mastery-diamond', color: '#38bdf8' },
  { level: 4, name: 'Void Obsidian', xpRequired: 1100, skinId: 'mastery-obsidian', color: '#c084fc' },
  { level: 5, name: 'Prismatic Apex', xpRequired: 1800, skinId: 'mastery-prism', color: '#f43f5e' },
];

export const GUN_GAME_LADDER: string[] = [
  'vanguard-ar4',
  'kestrel-smg9',
  'breech-12',
  'pulse-3',
  'splatter-mk2',
  'longshot-m7',
  'viper-auto',
  'ironhorn-44',
  'nova-pistol',
  'stubby-2',
  'recurve-arc',
  'katana-edge',
];

export function getMasteryProgress(entry?: WeaponMasteryEntry): {
  level: number;
  xp: number;
  nextMilestone: MasteryMilestone | null;
  pct: number;
} {
  const xp = entry?.xp ?? 0;
  let level = 0;
  for (const m of MASTERY_MILESTONES) {
    if (xp >= m.xpRequired) level = m.level;
  }
  const nextMilestone = MASTERY_MILESTONES.find((m) => xp < m.xpRequired) ?? null;
  const prevReq = level > 0 ? MASTERY_MILESTONES[level - 1].xpRequired : 0;
  const pct = nextMilestone
    ? Math.max(0, Math.min(100, Math.round(((xp - prevReq) / Math.max(1, nextMilestone.xpRequired - prevReq)) * 100)))
    : 100;
  return { level, xp, nextMilestone, pct };
}

export function applyWeaponMasteryUpdates(
  current: Record<string, WeaponMasteryEntry> | undefined,
  unlockedSkins: string[],
  breakdown: Record<string, { kills: number; headshots: number; damage: number }> | undefined
): {
  nextMastery: Record<string, WeaponMasteryEntry>;
  nextUnlockedSkins: string[];
  newlyUnlockedCamos: { weaponId: string; skinId: string; name: string }[];
} {
  const nextMastery: Record<string, WeaponMasteryEntry> = { ...(current ?? {}) };
  const skinSet = new Set(unlockedSkins);
  const newlyUnlockedCamos: { weaponId: string; skinId: string; name: string }[] = [];

  if (breakdown) {
    for (const [weaponId, stats] of Object.entries(breakdown)) {
      if (!weaponId || (stats.kills <= 0 && stats.damage <= 0)) continue;
      const prev = nextMastery[weaponId] ?? { kills: 0, headshots: 0, damage: 0, xp: 0 };
      const gainedXp = Math.max(5, Math.round(stats.kills * 25 + stats.headshots * 15 + stats.damage * 0.08));
      const updated: WeaponMasteryEntry = {
        kills: prev.kills + Math.max(0, Math.floor(stats.kills)),
        headshots: prev.headshots + Math.max(0, Math.floor(stats.headshots)),
        damage: prev.damage + Math.max(0, Math.floor(stats.damage)),
        xp: prev.xp + gainedXp,
      };
      nextMastery[weaponId] = updated;

      for (const m of MASTERY_MILESTONES) {
        if (updated.xp >= m.xpRequired && !skinSet.has(m.skinId)) {
          skinSet.add(m.skinId);
          newlyUnlockedCamos.push({ weaponId, skinId: m.skinId, name: m.name });
        }
      }
    }
  }

  // Cap stored weapon entries at 48 (highest XP entries kept) to match Firestore rule limits
  const entries = Object.entries(nextMastery)
    .sort((a, b) => b[1].xp - a[1].xp)
    .slice(0, 48);

  return {
    nextMastery: Object.fromEntries(entries),
    nextUnlockedSkins: Array.from(skinSet),
    newlyUnlockedCamos,
  };
}
