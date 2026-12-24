import type {
  BattlePassState,
  BattlePassTier,
  GameMode,
  WeeklyMission,
} from './types';

export const SEASON_ID = 'season-1-neon-breach';
export const SEASON_NAME = 'Season 1: Neon Breach';
export const SEASON_TAGLINE = 'Unlock exclusive Neon Breach wraps, operator gear, finishers, and Block Keys across 15 dual-track tiers.';
export const SEASON_END_ISO = '2027-02-15T00:00:00.000Z';
export const BP_PREMIUM_COST = 120;
export const BP_XP_PER_TIER = 500;
export const BP_MAX_TIER = 15;
export const BP_MAX_XP = BP_XP_PER_TIER * BP_MAX_TIER;

export const EXCLUSIVE_SEASON_SKIN_IDS = [
  's1-cobalt-grid',
  's1-phantom-circuit',
  's1-solar-surge',
  's1-obsidian-ember',
  's1-apex-aurora',
] as const;

export const BATTLE_PASS_TIERS: BattlePassTier[] = [
  {
    tier: 1,
    xpRequired: 500,
    free: { kind: 'keys', label: '15 Block Keys', amount: 15, rarity: 'common' },
    premium: { kind: 'keys', label: '30 Block Keys', amount: 30, rarity: 'rare' },
  },
  {
    tier: 2,
    xpRequired: 1000,
    free: { kind: 'xp', label: '+250 Player XP', amount: 250, rarity: 'common' },
    premium: { kind: 'finisher', label: 'Victory Pop', itemId: 'confetti-pop', rarity: 'rare' },
  },
  {
    tier: 3,
    xpRequired: 1500,
    free: { kind: 'keys', label: '20 Block Keys', amount: 20, rarity: 'common' },
    premium: { kind: 'keys', label: '35 Block Keys', amount: 35, rarity: 'rare' },
  },
  {
    tier: 4,
    xpRequired: 2000,
    free: { kind: 'xp', label: '+350 Player XP', amount: 350, rarity: 'common' },
    premium: { kind: 'char-skin', label: 'Arctic Ghost', itemId: 'arctic-ghost', rarity: 'rare' },
  },
  {
    tier: 5,
    xpRequired: 2500,
    free: { kind: 'keys', label: '25 Block Keys', amount: 25, rarity: 'rare' },
    premium: { kind: 'skin', label: 'Phantom Circuit', itemId: 's1-phantom-circuit', rarity: 'epic' },
  },
  {
    tier: 6,
    xpRequired: 3000,
    free: { kind: 'xp', label: '+400 Player XP', amount: 400, rarity: 'common' },
    premium: { kind: 'keys', label: '40 Block Keys', amount: 40, rarity: 'rare' },
  },
  {
    tier: 7,
    xpRequired: 3500,
    free: { kind: 'keys', label: '25 Block Keys', amount: 25, rarity: 'rare' },
    premium: { kind: 'finisher', label: 'Volt Surge', itemId: 'cyber-lightning', rarity: 'epic' },
  },
  {
    tier: 8,
    xpRequired: 4000,
    free: { kind: 'skin', label: 'Gridline Ops', itemId: 's1-cobalt-grid', rarity: 'rare' },
    premium: { kind: 'keys', label: '45 Block Keys', amount: 45, rarity: 'epic' },
  },
  {
    tier: 9,
    xpRequired: 4500,
    free: { kind: 'xp', label: '+500 Player XP', amount: 500, rarity: 'rare' },
    premium: { kind: 'char-skin', label: 'Cyber Ronin', itemId: 'cyber-ronin', rarity: 'epic' },
  },
  {
    tier: 10,
    xpRequired: 5000,
    free: { kind: 'keys', label: '35 Block Keys', amount: 35, rarity: 'rare' },
    premium: { kind: 'skin', label: 'Obsidian Ember', itemId: 's1-obsidian-ember', rarity: 'mythic' },
  },
  {
    tier: 11,
    xpRequired: 5500,
    free: { kind: 'xp', label: '+550 Player XP', amount: 550, rarity: 'rare' },
    premium: { kind: 'keys', label: '50 Block Keys', amount: 50, rarity: 'epic' },
  },
  {
    tier: 12,
    xpRequired: 6000,
    free: { kind: 'keys', label: '40 Block Keys', amount: 40, rarity: 'epic' },
    premium: { kind: 'char-skin', label: 'Void Phantom', itemId: 'void-phantom', rarity: 'epic' },
  },
  {
    tier: 13,
    xpRequired: 6500,
    free: { kind: 'xp', label: '+650 Player XP', amount: 650, rarity: 'epic' },
    premium: { kind: 'finisher', label: 'Dark Collapse', itemId: 'void-implode', rarity: 'epic' },
  },
  {
    tier: 14,
    xpRequired: 7000,
    free: { kind: 'keys', label: '45 Block Keys', amount: 45, rarity: 'epic' },
    premium: { kind: 'keys', label: '80 Block Keys', amount: 80, rarity: 'mythic' },
  },
  {
    tier: 15,
    xpRequired: 7500,
    free: { kind: 'skin', label: 'Solar Surge', itemId: 's1-solar-surge', rarity: 'epic' },
    premium: { kind: 'skin', label: 'Apex Aurora', itemId: 's1-apex-aurora', rarity: 'mythic' },
  },
];

export function currentWeekKey(date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getDaysUntilSeasonEnd(now = new Date()): number {
  const end = new Date(SEASON_END_ISO).getTime();
  const diff = Math.max(0, end - now.getTime());
  return Math.max(1, Math.ceil(diff / 86400000));
}

export function getDaysUntilWeekReset(now = new Date()): number {
  const day = now.getUTCDay(); // 0=Sun..6=Sat
  const daysLeft = day === 0 ? 1 : 8 - day;
  return daysLeft;
}

const WEEKLY_MISSION_POOL: Omit<WeeklyMission, 'progress' | 'claimed'>[] = [
  {
    id: 'wk-elims-35',
    title: 'Breach Enforcer',
    description: 'Score 35 eliminations across any arena mode.',
    metric: 'eliminations',
    target: 35,
    rewardBpXp: 550,
    rewardKeys: 25,
  },
  {
    id: 'wk-hs-12',
    title: 'Precision Duelist',
    description: 'Land 12 fatal headshots in matches or bot practice.',
    metric: 'headshots',
    target: 12,
    rewardBpXp: 500,
    rewardKeys: 20,
  },
  {
    id: 'wk-wins-5',
    title: 'Win Streak Architect',
    description: 'Claim victory in 5 full matches.',
    metric: 'wins',
    target: 5,
    rewardBpXp: 650,
    rewardKeys: 30,
  },
  {
    id: 'wk-dmg-4500',
    title: 'Overwhelming Fire',
    description: 'Deal 4,500 total damage to rival operators.',
    metric: 'damage',
    target: 4500,
    rewardBpXp: 500,
    rewardKeys: 20,
  },
  {
    id: 'wk-matches-8',
    title: 'Iron Grinder',
    description: 'Complete 8 matches in any competitive or practice queue.',
    metric: 'matches',
    target: 8,
    rewardBpXp: 450,
    rewardKeys: 18,
  },
  {
    id: 'wk-rounds-15',
    title: 'Round Closer',
    description: 'Win 15 individual rounds across duels or practice.',
    metric: 'rounds',
    target: 15,
    rewardBpXp: 480,
    rewardKeys: 22,
  },
];

export function generateWeeklyMissions(weekKey = currentWeekKey()): WeeklyMission[] {
  let seed = 0;
  for (let i = 0; i < weekKey.length; i++) {
    seed = (seed * 37 + weekKey.charCodeAt(i)) >>> 0;
  }
  const pool = [...WEEKLY_MISSION_POOL];
  const picked: WeeklyMission[] = [];
  for (let i = 0; i < 5 && pool.length > 0; i++) {
    const idx = (seed + i * 5) % pool.length;
    const base = pool.splice(idx, 1)[0];
    picked.push({ ...base, progress: 0, claimed: false });
  }
  return picked;
}

export function createDefaultBattlePass(weekKey = currentWeekKey()): BattlePassState {
  return {
    seasonId: SEASON_ID,
    xp: 0,
    premium: false,
    claimedFree: [],
    claimedPremium: [],
    weekKey,
    weeklyMissions: generateWeeklyMissions(weekKey),
  };
}

export function ensureBattlePassState(raw?: BattlePassState): BattlePassState {
  const wk = currentWeekKey();
  if (!raw || raw.seasonId !== SEASON_ID) {
    return createDefaultBattlePass(wk);
  }
  if (raw.weekKey !== wk || !Array.isArray(raw.weeklyMissions) || raw.weeklyMissions.length === 0) {
    return {
      ...raw,
      weekKey: wk,
      weeklyMissions: generateWeeklyMissions(wk),
    };
  }
  return {
    seasonId: SEASON_ID,
    xp: Math.max(0, Math.min(BP_MAX_XP, Math.floor(raw.xp || 0))),
    premium: Boolean(raw.premium),
    claimedFree: Array.isArray(raw.claimedFree) ? Array.from(new Set(raw.claimedFree)) : [],
    claimedPremium: Array.isArray(raw.claimedPremium) ? Array.from(new Set(raw.claimedPremium)) : [],
    weekKey: raw.weekKey,
    weeklyMissions: raw.weeklyMissions.slice(0, 8),
  };
}

export function getBattlePassTierInfo(xp: number): {
  unlockedTier: number;
  currentTierXp: number;
  tierSpanXp: number;
  progressPct: number;
  isMaxTier: boolean;
} {
  const clamped = Math.max(0, Math.min(BP_MAX_XP, Math.floor(xp)));
  const unlockedTier = Math.min(BP_MAX_TIER, Math.floor(clamped / BP_XP_PER_TIER));
  const isMaxTier = unlockedTier >= BP_MAX_TIER;
  const currentTierXp = isMaxTier ? BP_XP_PER_TIER : clamped % BP_XP_PER_TIER;
  const progressPct = isMaxTier ? 100 : Math.min(100, Math.round((currentTierXp / BP_XP_PER_TIER) * 100));
  return {
    unlockedTier,
    currentTierXp,
    tierSpanXp: BP_XP_PER_TIER,
    progressPct,
    isMaxTier,
  };
}

export function calculateMatchBpXp(
  mode: GameMode,
  result: 'win' | 'loss' | 'draw',
  eliminations: number,
  headshots: number,
  damage: number
): number {
  const modeMult = mode === 'practice' ? 0.65 : mode === 'custom' ? 0.5 : 1.0;
  const base = result === 'win' ? 160 : result === 'draw' ? 105 : 80;
  return Math.max(
    30,
    Math.round((base + eliminations * 24 + headshots * 14 + Math.min(180, damage * 0.1)) * modeMult)
  );
}

export function updateWeeklyMissionsAfterMatch(
  missions: WeeklyMission[],
  delta: { eliminations: number; headshots: number; wins: number; matches: number; damage: number; rounds?: number }
): WeeklyMission[] {
  return missions.map((m) => {
    if (m.claimed) return m;
    let add = 0;
    if (m.metric === 'eliminations') add = delta.eliminations;
    if (m.metric === 'headshots') add = delta.headshots;
    if (m.metric === 'wins') add = delta.wins;
    if (m.metric === 'matches') add = delta.matches;
    if (m.metric === 'damage') add = delta.damage;
    if (m.metric === 'rounds') add = delta.rounds ?? 0;
    return { ...m, progress: Math.min(m.target, m.progress + add) };
  });
}

export function countClaimableBattlePassItems(raw?: BattlePassState): {
  freeCount: number;
  premiumCount: number;
  missionCount: number;
  total: number;
} {
  const bp = ensureBattlePassState(raw);
  const { unlockedTier } = getBattlePassTierInfo(bp.xp);
  let freeCount = 0;
  let premiumCount = 0;
  for (let t = 1; t <= unlockedTier; t++) {
    if (!bp.claimedFree.includes(t)) freeCount += 1;
    if (bp.premium && !bp.claimedPremium.includes(t)) premiumCount += 1;
  }
  const missionCount = bp.weeklyMissions.filter((m) => !m.claimed && m.progress >= m.target).length;
  return { freeCount, premiumCount, missionCount, total: freeCount + premiumCount + missionCount };
}
