export interface RankTierInfo {
  id: string;
  label: string;
  division: string;
  color: string;
  bg: string;
  border: string;
  minMmr: number;
  nextMmr: number | null;
}

const RANK_BANDS: { id: string; division: string; min: number; step: number; color: string; bg: string; border: string }[] = [
  { id: 'bronze', division: 'Bronze', min: 0, step: 333, color: '#d97706', bg: 'rgba(217, 119, 6, 0.14)', border: 'rgba(217, 119, 6, 0.45)' },
  { id: 'silver', division: 'Silver', min: 1000, step: 100, color: '#cbd5e1', bg: 'rgba(203, 213, 225, 0.14)', border: 'rgba(203, 213, 225, 0.45)' },
  { id: 'gold', division: 'Gold', min: 1300, step: 100, color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.16)', border: 'rgba(251, 191, 36, 0.55)' },
  { id: 'platinum', division: 'Platinum', min: 1600, step: 100, color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.16)', border: 'rgba(56, 189, 248, 0.55)' },
  { id: 'diamond', division: 'Diamond', min: 1900, step: 100, color: '#a855f7', bg: 'rgba(168, 85, 247, 0.16)', border: 'rgba(168, 85, 247, 0.55)' },
  { id: 'apex', division: 'Apex', min: 2200, step: 400, color: '#f43f5e', bg: 'rgba(244, 63, 94, 0.18)', border: 'rgba(244, 63, 94, 0.65)' },
];

export const PRESTIGE_UNLOCK_LEVEL = 25;
export const MAX_PRESTIGE = 10;
export const PRESTIGE_ROMAN = ['0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

export function getRankInfo(rawMmr = 1000): RankTierInfo {
  const mmr = Math.max(0, Math.round(rawMmr));
  let bandIdx = 0;
  for (let i = RANK_BANDS.length - 1; i >= 0; i--) {
    if (mmr >= RANK_BANDS[i].min) {
      bandIdx = i;
      break;
    }
  }
  const band = RANK_BANDS[bandIdx];
  if (band.id === 'apex') {
    return {
      id: 'apex',
      label: 'Apex',
      division: 'Apex',
      color: band.color,
      bg: band.bg,
      border: band.border,
      minMmr: 2200,
      nextMmr: null,
    };
  }
  const nextBand = RANK_BANDS[bandIdx + 1];
  const offset = mmr - band.min;
  const sub = Math.min(2, Math.floor(offset / band.step));
  const tierRoman = ['I', 'II', 'III'][sub];
  const nextSubStart = sub < 2 ? band.min + (sub + 1) * band.step : nextBand.min;
  return {
    id: `${band.id}-${sub + 1}`,
    label: `${band.division} ${tierRoman}`,
    division: band.division,
    color: band.color,
    bg: band.bg,
    border: band.border,
    minMmr: band.min + sub * band.step,
    nextMmr: nextSubStart,
  };
}

export function computeRankedDelta(
  currentMmr: number,
  opponentAvgMmr: number,
  result: 'win' | 'loss' | 'draw',
  eliminations: number,
  headshots: number,
  isPlacement = false
): number {
  const expected = 1 / (1 + Math.pow(10, (opponentAvgMmr - currentMmr) / 400));
  const actual = result === 'win' ? 1 : result === 'draw' ? 0.5 : 0;
  const kFactor = isPlacement ? 48 : 34;
  const perfBonus = result === 'win' ? Math.min(8, Math.floor(eliminations * 0.6 + headshots * 0.8)) : Math.min(4, Math.floor(eliminations * 0.4));
  let delta = Math.round(kFactor * (actual - expected)) + perfBonus;
  if (result === 'win' && delta < 16) delta = 16;
  if (result === 'loss' && delta > -10) delta = -10;
  if (result === 'draw') delta = Math.max(0, Math.round(perfBonus * 0.5));
  if (currentMmr + delta < 0) return -currentMmr;
  return delta;
}

export function formatPrestigeBadge(prestige = 0): string {
  const p = Math.max(0, Math.min(MAX_PRESTIGE, Math.floor(prestige)));
  return p > 0 ? `P${PRESTIGE_ROMAN[p]}` : '';
}
