import { createDefaultBattlePass } from './battlePass';
import { DEFAULT_PERKS } from './gunsmith';
import type { DailyChallenge, GameMode, PlayerProfile, PlayerSettings } from './types';
import { DEFAULT_LOADOUT, DEFAULT_SKINS } from './weapons';

// Shared validation bounds synced with firebase-blueprint.json & firestore.rules
export const CALLSIGN_REGEX = '^[a-zA-Z0-9_\\- ]{2,20}$';
export const CALLSIGN_MIN = 2;
export const CALLSIGN_MAX = 20;
export const MAX_UNLOCKED_WEAPONS = 64;
export const MAX_UNLOCKED_SKINS = 48;

export const DEFAULT_SETTINGS: PlayerSettings = {
  sensitivity: 1.0,
  fov: 78,
  volume: 0.7,
  crosshairStyle: 'cross',
  crosshairColor: '#22c55e',
  invertY: false,
  showDamageNumbers: true,
  touchControls: 'auto',
  autoFire: false,
  aimAssist: 'auto',
};

export function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function xpForLevel(level: number): number {
  return Math.round(250 + (level - 1) * 140);
}

export function applyXpGain(level: number, currentXp: number, gainedXp: number): { level: number; xp: number; leveledUp: boolean } {
  let lvl = Math.max(1, level);
  let xp = Math.max(0, currentXp) + Math.max(0, gainedXp);
  let leveledUp = false;
  while (xp >= xpForLevel(lvl) && lvl < 200) {
    xp -= xpForLevel(lvl);
    lvl += 1;
    leveledUp = true;
  }
  return { level: lvl, xp, leveledUp };
}

export function calculateMatchRewards(
  mode: GameMode,
  result: 'win' | 'loss' | 'draw',
  eliminations: number,
  headshots: number,
  damage: number
): { xpEarned: number; keysEarned: number } {
  const modeMult = mode === 'ranked-1v1' || mode === 'ranked-2v2' ? 1.35 : mode === 'practice' ? 0.6 : mode === 'custom' ? 0.5 : 1.0;
  const baseXp = result === 'win' ? 180 : result === 'draw' ? 110 : 85;
  const xpEarned = Math.round((baseXp + eliminations * 30 + headshots * 18 + Math.min(200, damage * 0.12)) * modeMult);

  const baseKeys = result === 'win' ? 18 : result === 'draw' ? 10 : 7;
  const keysEarned = Math.max(3, Math.round((baseKeys + eliminations * 2 + headshots * 1) * modeMult));
  return { xpEarned, keysEarned };
}

const CHALLENGE_POOL: Omit<DailyChallenge, 'progress' | 'claimed'>[] = [
  {
    id: 'ch-elims-10',
    title: 'Sharp Closer',
    description: 'Score 10 eliminations in any match mode.',
    metric: 'eliminations',
    target: 10,
    rewardKeys: 20,
    rewardXp: 200,
  },
  {
    id: 'ch-hs-4',
    title: 'Headhunter',
    description: 'Land 4 fatal headshots across duels or practice.',
    metric: 'headshots',
    target: 4,
    rewardKeys: 25,
    rewardXp: 240,
  },
  {
    id: 'ch-win-2',
    title: 'Arena Victor',
    description: 'Win 2 matches in any mode.',
    metric: 'wins',
    target: 2,
    rewardKeys: 30,
    rewardXp: 300,
  },
  {
    id: 'ch-dmg-1200',
    title: 'Heavy Pressure',
    description: 'Deal 1,200 total damage to opponents.',
    metric: 'damage',
    target: 1200,
    rewardKeys: 20,
    rewardXp: 220,
  },
  {
    id: 'ch-match-3',
    title: 'Warmup Grinder',
    description: 'Complete 3 full matches.',
    metric: 'matches',
    target: 3,
    rewardKeys: 18,
    rewardXp: 180,
  },
];

export function generateDailyChallenges(day = todayKey()): DailyChallenge[] {
  let seed = 0;
  for (let i = 0; i < day.length; i++) seed = (seed * 31 + day.charCodeAt(i)) >>> 0;
  const pool = [...CHALLENGE_POOL];
  const picked: DailyChallenge[] = [];
  for (let i = 0; i < 3 && pool.length > 0; i++) {
    const idx = (seed + i * 7) % pool.length;
    const base = pool.splice(idx, 1)[0];
    picked.push({ ...base, progress: 0, claimed: false });
  }
  return picked;
}

export function sanitizeCallsign(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\- ]/g, '').trim().slice(0, CALLSIGN_MAX);
  return cleaned.length >= CALLSIGN_MIN ? cleaned : `Operator_${Math.floor(100 + Math.random() * 899)}`;
}

export function createDefaultProfile(uid: string, callsign: string, isGuest = false): PlayerProfile {
  const day = todayKey();
  return {
    uid,
    callsign: sanitizeCallsign(callsign),
    level: 1,
    xp: 0,
    keys: 60, // generous starter keys so players can unlock their first extra weapon right away
    prestige: 0,
    mmr: 1000,
    rankedWins: 0,
    rankedMatches: 0,
    rankedPeakMmr: 1000,
    weaponMastery: {},
    loadout: { ...DEFAULT_LOADOUT },
    skins: { ...DEFAULT_SKINS },
    weaponAttachments: {},
    unlockedAttachments: [],
    perks: { ...DEFAULT_PERKS },
    unlockedPerks: ['lightweight', 'sleight-of-hand', 'quick-fix'],
    unlockedWeapons: ['vanguard-ar4', 'p14-sidearm', 'combat-blade', 'frag-cube'],
    unlockedSkins: ['standard-slate'],
    stats: {
      wins: 0,
      losses: 0,
      eliminations: 0,
      deaths: 0,
      headshots: 0,
      damageDealt: 0,
      matchesPlayed: 0,
      winStreak: 0,
      bestStreak: 0,
    },
    challengeDay: day,
    challenges: generateDailyChallenges(day),
    battlePass: createDefaultBattlePass(),
    isGuest,
  };
}

export function updateChallengesAfterMatch(
  challenges: DailyChallenge[],
  delta: { eliminations: number; headshots: number; wins: number; matches: number; damage: number; rounds?: number }
): DailyChallenge[] {
  return challenges.map((c) => {
    if (c.claimed) return c;
    let add = 0;
    if (c.metric === 'eliminations') add = delta.eliminations;
    if (c.metric === 'headshots') add = delta.headshots;
    if (c.metric === 'wins') add = delta.wins;
    if (c.metric === 'matches') add = delta.matches;
    if (c.metric === 'damage') add = delta.damage;
    if (c.metric === 'rounds') add = delta.rounds ?? 0;
    return { ...c, progress: Math.min(c.target, c.progress + add) };
  });
}
