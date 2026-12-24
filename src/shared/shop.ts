import type { CaseSpec, CharacterSkinSpec, SkinRarity, SkinSpec } from './types';
import { SKINS } from './weapons';

export const RARITY_META: Record<
  SkinRarity,
  { label: string; color: string; bg: string; border: string; refundKeys: number }
> = {
  common: {
    label: 'Common',
    color: '#cbd5e1',
    bg: 'rgba(148, 163, 184, 0.12)',
    border: 'rgba(148, 163, 184, 0.35)',
    refundKeys: 12,
  },
  rare: {
    label: 'Rare',
    color: '#38bdf8',
    bg: 'rgba(56, 189, 248, 0.12)',
    border: 'rgba(56, 189, 248, 0.5)',
    refundKeys: 20,
  },
  epic: {
    label: 'Epic',
    color: '#c084fc',
    bg: 'rgba(192, 132, 252, 0.14)',
    border: 'rgba(192, 132, 252, 0.55)',
    refundKeys: 32,
  },
  mythic: {
    label: 'Mythic',
    color: '#fbbf24',
    bg: 'rgba(251, 191, 36, 0.16)',
    border: 'rgba(251, 191, 36, 0.72)',
    refundKeys: 55,
  },
};

export const CHARACTER_SKINS: CharacterSkinSpec[] = [
  {
    id: 'slate-tactician',
    name: 'Slate Tactician',
    description: 'Standard-issue arena rig built for sharp silhouettes.',
    unlockCost: 0,
    rarity: 'common',
    bodyHex: '#334155',
    armorHex: '#1e293b',
    visorHex: '#38bdf8',
    accentHex: '#2563eb',
  },
  {
    id: 'arctic-ghost',
    name: 'Arctic Ghost',
    description: 'Whiteout urban armor with crisp glacier visor optics.',
    unlockCost: 30,
    rarity: 'rare',
    bodyHex: '#e2e8f0',
    armorHex: '#64748b',
    visorHex: '#0ea5e9',
    accentHex: '#38bdf8',
  },
  {
    id: 'desert-recon',
    name: 'Desert Recon',
    description: 'Sun-washed sandstone rig worn by dune sharpshooters.',
    unlockCost: 30,
    rarity: 'rare',
    bodyHex: '#c29b6c',
    armorHex: '#5c4b37',
    visorHex: '#fde047',
    accentHex: '#f59e0b',
  },
  {
    id: 'hazard-tech',
    name: 'Hazard Tech',
    description: 'High-visibility breaching suit with industrial amber plates.',
    unlockCost: 40,
    rarity: 'rare',
    bodyHex: '#27272a',
    armorHex: '#18181b',
    visorHex: '#fbbf24',
    accentHex: '#f59e0b',
  },
  {
    id: 'crimson-vanguard',
    name: 'Crimson Vanguard',
    description: 'Reinforced scarlet strike armor tuned for aggressive duelists.',
    unlockCost: 55,
    rarity: 'epic',
    bodyHex: '#991b1b',
    armorHex: '#1c1917',
    visorHex: '#fca5a5',
    accentHex: '#ef4444',
  },
  {
    id: 'cyber-ronin',
    name: 'Cyber Ronin',
    description: 'Neon-trimmed night rig favored by katana & dash runners.',
    unlockCost: 65,
    rarity: 'epic',
    bodyHex: '#1e1b4b',
    armorHex: '#0f172a',
    visorHex: '#22d3ee',
    accentHex: '#c084fc',
  },
  {
    id: 'void-phantom',
    name: 'Void Phantom',
    description: 'Stealth obsidian chassis with plasma-magenta visor glow.',
    unlockCost: 70,
    rarity: 'epic',
    bodyHex: '#09090b',
    armorHex: '#18181b',
    visorHex: '#e879f9',
    accentHex: '#a855f7',
  },
  {
    id: 'golden-champion',
    name: 'Golden Champion',
    description: 'Gilded championship armor reserved for apex arena winners.',
    unlockCost: 110,
    rarity: 'mythic',
    bodyHex: '#d97706',
    armorHex: '#1c1917',
    visorHex: '#fef08a',
    accentHex: '#fbbf24',
  },
];

export const CHARACTER_SKIN_MAP = new Map(CHARACTER_SKINS.map((c) => [c.id, c]));

export function getCharacterSkinById(id?: string): CharacterSkinSpec {
  return (id && CHARACTER_SKIN_MAP.get(id)) || CHARACTER_SKINS[0];
}

const CRATE_SKIN_IDS = SKINS.filter((s) => !s.battlePassExclusive && !s.masteryExclusive).map((s) => s.id);

export const WEAPON_CASES: CaseSpec[] = [
  {
    id: 'tactical-crate',
    name: 'Tactical Supply Crate',
    description: 'Balanced starter case packed with clean combat wraps.',
    cost: 25,
    accentHex: '#38bdf8',
    bodyHex: '#1e293b',
    odds: { common: 50, rare: 34, epic: 13, mythic: 3 },
    poolIds: CRATE_SKIN_IDS,
  },
  {
    id: 'neon-vault-case',
    name: 'Neon Vault Case',
    description: 'Upgraded drop odds focused on vibrant Rare & Epic finishes.',
    cost: 45,
    accentHex: '#c084fc',
    bodyHex: '#2e1065',
    odds: { common: 18, rare: 42, epic: 31, mythic: 9 },
    poolIds: CRATE_SKIN_IDS,
  },
  {
    id: 'champion-gold-case',
    name: 'Champion Gold Case',
    description: 'High-roller crate with boosted Epic & Mythic Chrome/Gold odds.',
    cost: 80,
    accentHex: '#fbbf24',
    bodyHex: '#451a03',
    odds: { common: 0, rare: 26, epic: 50, mythic: 24 },
    poolIds: CRATE_SKIN_IDS,
  },
];

export function rollCaseDrop(caseSpec: CaseSpec): SkinSpec {
  const r = Math.random() * 100;
  let targetRarity: SkinRarity = 'common';
  const c = caseSpec.odds.common;
  const ra = c + caseSpec.odds.rare;
  const e = ra + caseSpec.odds.epic;

  if (r < c) targetRarity = 'common';
  else if (r < ra) targetRarity = 'rare';
  else if (r < e) targetRarity = 'epic';
  else targetRarity = 'mythic';

  const pool = SKINS.filter(
    (s) => !s.battlePassExclusive && !s.masteryExclusive && caseSpec.poolIds.includes(s.id) && (s.rarity ?? 'common') === targetRarity
  );
  const nonExclusive = SKINS.filter((s) => !s.battlePassExclusive && !s.masteryExclusive);
  const finalPool = pool.length > 0 ? pool : nonExclusive;
  return finalPool[Math.floor(Math.random() * finalPool.length)];
}
