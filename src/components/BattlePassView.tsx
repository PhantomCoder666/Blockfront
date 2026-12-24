import { useState } from 'react';
import {
  Award,
  Check,
  Clock,
  Crown,
  Flame,
  KeyRound,
  Lock,
  Shield,
  Sparkles,
  Target,
  Zap,
} from 'lucide-react';
import { soundEngine } from '../game/audio';
import {
  BATTLE_PASS_TIERS,
  BP_MAX_TIER,
  BP_MAX_XP,
  BP_PREMIUM_COST,
  countClaimableBattlePassItems,
  ensureBattlePassState,
  EXCLUSIVE_SEASON_SKIN_IDS,
  getBattlePassTierInfo,
  getDaysUntilSeasonEnd,
  getDaysUntilWeekReset,
  SEASON_NAME,
  SEASON_TAGLINE,
} from '../shared/battlePass';
import { CHARACTER_SKIN_MAP, RARITY_META } from '../shared/shop';
import type { BattlePassReward, PlayerProfile, WeeklyMission } from '../shared/types';
import { FINISHER_MAP, SKIN_MAP } from '../shared/weapons';

type PassSubTab = 'track' | 'missions';

interface BattlePassViewProps {
  profile: PlayerProfile;
  onUnlockPremium: () => void;
  onClaimTierReward: (tier: number, track: 'free' | 'premium') => void;
  onClaimAllRewards: () => void;
  onClaimWeeklyMission: (missionId: string) => void;
  onEquipSkinAllSlots: (skinId: string) => void;
}

function RewardTileVisual({ reward }: { reward: BattlePassReward }) {
  if (reward.kind === 'skin' && reward.itemId) {
    const skin = SKIN_MAP.get(reward.itemId);
    if (skin) {
      return (
        <div
          className="relative h-14 w-full overflow-hidden rounded border border-white/15"
          style={{
            background: `linear-gradient(135deg, ${skin.primaryHex} 0%, ${skin.secondaryHex} 55%, ${skin.accentHex} 100%)`,
          }}
        >
          {skin.battlePassExclusive && (
            <span className="absolute left-1.5 top-1.5 rounded bg-slate-950/85 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-amber-300">
              S1 Exclusive
            </span>
          )}
        </div>
      );
    }
  }

  if (reward.kind === 'char-skin' && reward.itemId) {
    const cs = CHARACTER_SKIN_MAP.get(reward.itemId);
    if (cs) {
      return (
        <div
          className="flex h-14 w-full items-center justify-center rounded border border-white/15"
          style={{
            background: `radial-gradient(circle at 50% 45%, ${cs.accentHex}38, #0b1120 75%)`,
          }}
        >
          <div className="flex flex-col items-center">
            <div
              className="flex h-4 w-4 items-center justify-center rounded-[2px] border border-white/25"
              style={{ backgroundColor: cs.bodyHex }}
            >
              <div className="h-1 w-3 rounded-[1px]" style={{ backgroundColor: cs.visorHex }} />
            </div>
            <div className="mt-0.5 flex items-center gap-0.5">
              <div className="h-4 w-1.5 rounded-[1px]" style={{ backgroundColor: cs.armorHex }} />
              <div
                className="flex h-5 w-5 items-center justify-center rounded-[2px] border border-white/20"
                style={{ backgroundColor: cs.bodyHex }}
              >
                <Shield className="h-3 w-3 opacity-80" style={{ color: cs.accentHex }} />
              </div>
              <div className="h-4 w-1.5 rounded-[1px]" style={{ backgroundColor: cs.armorHex }} />
            </div>
          </div>
        </div>
      );
    }
  }

  if (reward.kind === 'finisher' && reward.itemId) {
    const fin = FINISHER_MAP.get(reward.itemId);
    if (fin) {
      return (
        <div className="flex h-14 w-full items-center justify-center rounded border border-white/15 bg-[#0b1120]">
          <div
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/30"
            style={{
              background: `radial-gradient(circle, ${fin.secondaryHex} 18%, ${fin.primaryHex} 88%)`,
              boxShadow: `0 0 18px ${fin.primaryHex}66`,
            }}
          >
            <Sparkles className="h-4 w-4 text-slate-950" />
          </div>
        </div>
      );
    }
  }

  if (reward.kind === 'keys') {
    return (
      <div className="flex h-14 w-full items-center justify-center gap-1.5 rounded border border-amber-400/25 bg-amber-500/10">
        <KeyRound className="h-5 w-5 text-amber-400" />
        <span className="font-mono-nums text-lg font-black text-white">{reward.amount}</span>
      </div>
    );
  }

  return (
    <div className="flex h-14 w-full items-center justify-center gap-1.5 rounded border border-sky-400/25 bg-sky-500/10">
      <Zap className="h-5 w-5 text-sky-400" />
      <span className="font-mono-nums text-base font-black text-white">+{reward.amount}</span>
    </div>
  );
}

export function BattlePassView({
  profile,
  onUnlockPremium,
  onClaimTierReward,
  onClaimAllRewards,
  onClaimWeeklyMission,
  onEquipSkinAllSlots,
}: BattlePassViewProps) {
  const [subTab, setSubTab] = useState<PassSubTab>('track');

  const bp = ensureBattlePassState(profile.battlePass);
  const tierInfo = getBattlePassTierInfo(bp.xp);
  const claimCounts = countClaimableBattlePassItems(bp);
  const totalTierClaimable = claimCounts.freeCount + claimCounts.premiumCount;
  const daysLeft = getDaysUntilSeasonEnd();
  const weekResetDays = getDaysUntilWeekReset();
  const canAffordPremium = profile.keys >= BP_PREMIUM_COST;

  const overallPct = Math.min(100, Math.round((bp.xp / BP_MAX_XP) * 100));

  const handleSubTab = (next: PassSubTab) => {
    soundEngine.playUiClick();
    setSubTab(next);
  };

  return (
    <div className="mx-auto flex h-full max-w-[1280px] flex-col gap-5 overflow-y-auto px-6 py-7 bf-scrollbar">
      {/* === SEASON HERO BANNER === */}
      <div className="relative overflow-hidden rounded-xl border border-cyan-400/30 bg-[#0f172a] p-6">
        <div
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            background:
              'radial-gradient(circle at 12% 18%, rgba(6,182,212,0.5), transparent 45%), radial-gradient(circle at 88% 82%, rgba(168,85,247,0.45), transparent 48%)',
          }}
        />

        <div className="relative flex flex-wrap items-start justify-between gap-5">
          <div className="max-w-xl">
            <div className="flex flex-wrap items-center gap-2.5 text-xs font-bold uppercase tracking-wider">
              <span className="inline-flex items-center gap-1 rounded bg-cyan-500/20 px-2.5 py-0.5 text-cyan-300 border border-cyan-400/30">
                <Flame className="h-3.5 w-3.5" /> Active Season
              </span>
              <span className="inline-flex items-center gap-1 text-slate-300">
                <Clock className="h-3.5 w-3.5 text-amber-400" /> {daysLeft} days left
              </span>
              {bp.premium && (
                <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-2.5 py-0.5 text-amber-300 border border-amber-400/40">
                  <Crown className="h-3.5 w-3.5" /> Premium Active
                </span>
              )}
            </div>
            <h1 className="mt-2 font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
              {SEASON_NAME}
            </h1>
            <p className="mt-1.5 text-sm text-slate-300">{SEASON_TAGLINE}</p>
          </div>

          <div className="flex flex-col items-end gap-3">
            <div className="flex items-center gap-2.5 rounded-lg border border-amber-400/35 bg-amber-500/12 px-4 py-2">
              <KeyRound className="h-4 w-4 text-amber-400" />
              <span className="text-xs font-medium text-amber-200">Block Keys</span>
              <span className="font-mono-nums text-xl font-black text-white">{profile.keys}</span>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              {totalTierClaimable > 0 && (
                <button
                  onClick={() => {
                    soundEngine.playUiClick();
                    onClaimAllRewards();
                  }}
                  className="flex items-center gap-1.5 rounded-md bg-emerald-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 whitespace-nowrap"
                >
                  <Check className="h-4 w-4" /> Claim All ({totalTierClaimable})
                </button>
              )}

              {!bp.premium && (
                <button
                  onClick={() => {
                    soundEngine.playUiClick();
                    onUnlockPremium();
                  }}
                  disabled={!canAffordPremium}
                  className={`flex items-center gap-1.5 rounded-md px-5 py-2.5 text-xs font-extrabold whitespace-nowrap transition-colors ${
                    canAffordPremium
                      ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                      : 'bg-slate-800 text-slate-400 border border-white/10 cursor-not-allowed'
                  }`}
                >
                  <Crown className="h-4 w-4" />
                  Unlock Premium · {BP_PREMIUM_COST} Keys
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Tier Progress Bar */}
        <div className="relative mt-6 rounded-lg border border-white/10 bg-[#0b1120]/90 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2.5">
              <span className="font-display text-2xl font-extrabold text-white">
                Tier {tierInfo.unlockedTier}
              </span>
              <span className="text-slate-400">/ {BP_MAX_TIER}</span>
              {tierInfo.isMaxTier && (
                <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                  Max Tier Reached
                </span>
              )}
            </div>
            <div className="font-mono-nums text-slate-300">
              {tierInfo.isMaxTier ? (
                <span className="text-amber-300 font-bold">{BP_MAX_XP.toLocaleString()} / {BP_MAX_XP.toLocaleString()} BP XP</span>
              ) : (
                <>
                  <span className="text-cyan-300 font-bold">{tierInfo.currentTierXp}</span> / {tierInfo.tierSpanXp} BP XP to Tier {tierInfo.unlockedTier + 1}
                  <span className="ml-3 text-slate-500">({overallPct}% season complete)</span>
                </>
              )}
            </div>
          </div>

          <div className="mt-2.5 h-3 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${overallPct}%`,
                background: 'linear-gradient(90deg, #06b6d4 0%, #a855f7 55%, #f59e0b 100%)',
              }}
            />
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
            <span>Earn BP XP automatically from every match and by claiming Weekly Missions.</span>
            <span className="font-mono-nums text-slate-300">Total: {bp.xp.toLocaleString()} BP XP</span>
          </div>
        </div>
      </div>

      {/* === SUB-TABS === */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => handleSubTab('track')}
            className={`flex items-center gap-2 rounded-md border px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
              subTab === 'track'
                ? 'border-cyan-400 bg-cyan-500 text-slate-950'
                : 'border-white/10 bg-[#111827] text-slate-300 hover:border-white/25 hover:text-white'
            }`}
          >
            <Award className="h-3.5 w-3.5" />
            Reward Track
            {totalTierClaimable > 0 && (
              <span className="rounded-full bg-emerald-400 px-1.5 py-0.5 font-mono-nums text-[10px] font-black text-slate-950">
                {totalTierClaimable}
              </span>
            )}
          </button>

          <button
            onClick={() => handleSubTab('missions')}
            className={`flex items-center gap-2 rounded-md border px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
              subTab === 'missions'
                ? 'border-cyan-400 bg-cyan-500 text-slate-950'
                : 'border-white/10 bg-[#111827] text-slate-300 hover:border-white/25 hover:text-white'
            }`}
          >
            <Target className="h-3.5 w-3.5" />
            Weekly Missions
            {claimCounts.missionCount > 0 && (
              <span className="rounded-full bg-amber-400 px-1.5 py-0.5 font-mono-nums text-[10px] font-black text-slate-950">
                {claimCounts.missionCount}
              </span>
            )}
          </button>
        </div>

        <div className="text-xs text-slate-400">
          {subTab === 'track'
            ? 'Scroll horizontally to inspect all 15 Free & Premium tiers'
            : `Weekly missions refresh in ${weekResetDays} day${weekResetDays === 1 ? '' : 's'}`}
        </div>
      </div>

      {/* === REWARD TRACK TAB === */}
      {subTab === 'track' && (
        <div className="flex flex-col gap-5">
          {/* Dual-Track Horizontal Grid */}
          <div className="rounded-xl border border-white/10 bg-[#0f172a] p-4">
            <div className="overflow-x-auto pb-2 bf-scrollbar">
              <div className="flex gap-3 min-w-max">
                {/* Sticky Track Labels */}
                <div className="sticky left-0 z-10 flex w-28 shrink-0 flex-col gap-3 bg-[#0f172a] pr-2">
                  <div className="h-8 flex items-center text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Tier
                  </div>
                  <div className="flex h-[154px] flex-col items-center justify-center rounded-lg border border-sky-400/25 bg-sky-500/10 p-2 text-center">
                    <Shield className="h-5 w-5 text-sky-400" />
                    <span className="mt-1 font-display text-lg font-bold leading-tight text-white">
                      Free
                    </span>
                    <span className="text-[10px] text-sky-200/80">All Players</span>
                  </div>
                  <div className="flex h-[154px] flex-col items-center justify-center rounded-lg border border-amber-400/40 bg-amber-500/12 p-2 text-center">
                    <Crown className="h-5 w-5 text-amber-400" />
                    <span className="mt-1 font-display text-lg font-bold leading-tight text-amber-200">
                      Premium
                    </span>
                    <span className="text-[10px] text-amber-300/80">
                      {bp.premium ? 'Unlocked' : `${BP_PREMIUM_COST} Keys`}
                    </span>
                  </div>
                </div>

                {/* Tier Columns 1..15 */}
                {BATTLE_PASS_TIERS.map((tier) => {
                  const unlocked = tierInfo.unlockedTier >= tier.tier;
                  const freeClaimed = bp.claimedFree.includes(tier.tier);
                  const premClaimed = bp.claimedPremium.includes(tier.tier);
                  const freeReady = unlocked && !freeClaimed;
                  const premReady = unlocked && bp.premium && !premClaimed;

                  const freeMeta = RARITY_META[tier.free.rarity];
                  const premMeta = RARITY_META[tier.premium.rarity];

                  return (
                    <div key={tier.tier} className="flex w-[166px] shrink-0 flex-col gap-3">
                      {/* Tier Number Pill */}
                      <div
                        className={`flex h-8 items-center justify-between rounded-md border px-2.5 text-xs font-bold ${
                          unlocked
                            ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
                            : 'border-white/10 bg-[#111827] text-slate-500'
                        }`}
                      >
                        <span className="font-mono-nums">T{tier.tier}</span>
                        <span className="font-mono-nums text-[10px] opacity-80">
                          {tier.xpRequired.toLocaleString()} XP
                        </span>
                      </div>

                      {/* Free Track Card */}
                      <div
                        className="flex h-[154px] flex-col justify-between rounded-lg border bg-[#111827] p-2.5"
                        style={{
                          borderColor: freeReady ? '#34d399' : freeMeta.border,
                        }}
                      >
                        <div className="space-y-1.5">
                          <RewardTileVisual reward={tier.free} />
                          <div>
                            <div className="truncate text-xs font-bold text-white">
                              {tier.free.label}
                            </div>
                            <div
                              className="text-[10px] font-semibold uppercase"
                              style={{ color: freeMeta.color }}
                            >
                              {freeMeta.label} · {tier.free.kind === 'skin' ? 'Wrap' : tier.free.kind.toUpperCase()}
                            </div>
                          </div>
                        </div>

                        {freeClaimed ? (
                          <div className="flex items-center justify-center gap-1 rounded border border-emerald-500/35 bg-emerald-500/15 py-1 text-[11px] font-bold text-emerald-300">
                            <Check className="h-3 w-3" /> Claimed
                          </div>
                        ) : freeReady ? (
                          <button
                            onClick={() => {
                              soundEngine.playElimination();
                              onClaimTierReward(tier.tier, 'free');
                            }}
                            className="w-full rounded bg-emerald-500 py-1 text-[11px] font-extrabold text-slate-950 hover:bg-emerald-400"
                          >
                            Claim
                          </button>
                        ) : (
                          <div className="flex items-center justify-center gap-1 rounded bg-slate-800/80 py-1 text-[11px] text-slate-500">
                            <Lock className="h-3 w-3" /> Locked
                          </div>
                        )}
                      </div>

                      {/* Premium Track Card */}
                      <div
                        className={`flex h-[154px] flex-col justify-between rounded-lg border p-2.5 ${
                          bp.premium ? 'bg-[#17192b]' : 'bg-[#0e1320]'
                        }`}
                        style={{
                          borderColor: premReady ? '#fbbf24' : premMeta.border,
                        }}
                      >
                        <div className={`space-y-1.5 ${!bp.premium && !unlocked ? 'opacity-80' : ''}`}>
                          <RewardTileVisual reward={tier.premium} />
                          <div>
                            <div className="truncate text-xs font-bold text-white">
                              {tier.premium.label}
                            </div>
                            <div
                              className="text-[10px] font-semibold uppercase"
                              style={{ color: premMeta.color }}
                            >
                              {premMeta.label} ·{' '}
                              {tier.premium.kind === 'skin'
                                ? 'Wrap'
                                : tier.premium.kind === 'char-skin'
                                ? 'Operator'
                                : tier.premium.kind === 'finisher'
                                ? 'Finisher'
                                : 'Keys'}
                            </div>
                          </div>
                        </div>

                        {premClaimed ? (
                          <div className="flex items-center justify-center gap-1 rounded border border-emerald-500/35 bg-emerald-500/15 py-1 text-[11px] font-bold text-emerald-300">
                            <Check className="h-3 w-3" /> Claimed
                          </div>
                        ) : !bp.premium ? (
                          <div className="flex items-center justify-center gap-1 rounded border border-amber-400/25 bg-amber-500/10 py-1 text-[11px] font-semibold text-amber-300">
                            <Crown className="h-3 w-3" /> Premium
                          </div>
                        ) : premReady ? (
                          <button
                            onClick={() => {
                              soundEngine.playKillStreak(tier.tier >= 10 ? 5 : 3);
                              onClaimTierReward(tier.tier, 'premium');
                            }}
                            className="w-full rounded bg-amber-500 py-1 text-[11px] font-extrabold text-slate-950 hover:bg-amber-400"
                          >
                            Claim
                          </button>
                        ) : (
                          <div className="flex items-center justify-center gap-1 rounded bg-slate-800/80 py-1 text-[11px] text-slate-500">
                            <Lock className="h-3 w-3" /> Tier {tier.tier}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Exclusive Season 1 Weapon Wraps Showcase */}
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">
                  Exclusive Season 1 Weapon Skins
                </h2>
                <p className="text-xs text-slate-400">
                  Not sold in the Shop or dropped in Crates — earn them exclusively on the Neon Breach track.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {EXCLUSIVE_SEASON_SKIN_IDS.map((id) => {
                const skin = SKIN_MAP.get(id);
                if (!skin) return null;
                const rarity = skin.rarity ?? 'rare';
                const meta = RARITY_META[rarity];
                const owned = profile.unlockedSkins.includes(skin.id);
                const equippedAll =
                  profile.skins.primary === skin.id &&
                  profile.skins.secondary === skin.id &&
                  profile.skins.melee === skin.id &&
                  profile.skins.utility === skin.id;

                return (
                  <div
                    key={skin.id}
                    className="flex flex-col justify-between overflow-hidden rounded-lg border bg-[#111827]"
                    style={{ borderColor: meta.border }}
                  >
                    <div>
                      <div
                        className="relative h-20 w-full border-b border-white/10"
                        style={{
                          background: `linear-gradient(135deg, ${skin.primaryHex} 0%, ${skin.secondaryHex} 55%, ${skin.accentHex} 100%)`,
                        }}
                      >
                        <span
                          className="absolute right-2 top-2 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase"
                          style={{ backgroundColor: '#0b1120dc', color: meta.color }}
                        >
                          {meta.label}
                        </span>
                      </div>
                      <div className="p-3">
                        <div className="font-display text-xl font-bold text-white">{skin.name}</div>
                        <div className="mt-0.5 text-[11px] text-slate-400">{skin.unlockNote}</div>
                      </div>
                    </div>

                    <div className="px-3 pb-3">
                      {equippedAll ? (
                        <div className="flex items-center justify-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 py-1.5 text-[11px] font-bold text-emerald-300">
                          <Check className="h-3.5 w-3.5" /> Applied
                        </div>
                      ) : owned ? (
                        <button
                          onClick={() => onEquipSkinAllSlots(skin.id)}
                          className="w-full rounded border border-white/15 bg-slate-800 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-700"
                        >
                          Apply to All
                        </button>
                      ) : (
                        <div className="flex items-center justify-center gap-1 rounded bg-slate-800/70 py-1.5 text-[11px] text-slate-400">
                          <Lock className="h-3 w-3" /> Pass Exclusive
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* === WEEKLY MISSIONS TAB === */}
      {subTab === 'missions' && (
        <div className="flex flex-col gap-3">
          {bp.weeklyMissions.map((m: WeeklyMission) => {
            const pct = Math.min(100, Math.round((m.progress / Math.max(1, m.target)) * 100));
            const ready = !m.claimed && m.progress >= m.target;
            return (
              <div
                key={m.id}
                className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border p-5 ${
                  ready
                    ? 'border-amber-400/60 bg-[#171c2e]'
                    : m.claimed
                    ? 'border-emerald-500/25 bg-[#0f172a]/80 opacity-80'
                    : 'border-white/10 bg-[#111827]'
                }`}
              >
                <div className="min-w-[240px] flex-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="font-display text-2xl font-bold text-white">{m.title}</h3>
                    <span className="inline-flex items-center gap-1 rounded bg-cyan-500/15 px-2 py-0.5 font-mono-nums text-[11px] font-bold text-cyan-300 border border-cyan-400/30">
                      <Zap className="h-3 w-3" /> +{m.rewardBpXp} BP XP
                    </span>
                    <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 font-mono-nums text-[11px] font-bold text-amber-300 border border-amber-400/30">
                      <KeyRound className="h-3 w-3" /> +{m.rewardKeys} Keys
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">{m.description}</p>

                  <div className="mt-3 flex items-center gap-3">
                    <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: m.claimed
                            ? '#10b981'
                            : ready
                            ? '#f59e0b'
                            : '#06b6d4',
                        }}
                      />
                    </div>
                    <span className="font-mono-nums text-xs font-bold text-slate-200 whitespace-nowrap">
                      {m.progress.toLocaleString()} / {m.target.toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="shrink-0">
                  {m.claimed ? (
                    <div className="flex items-center gap-1.5 rounded-md border border-emerald-500/35 bg-emerald-500/15 px-4 py-2 text-xs font-bold text-emerald-300">
                      <Check className="h-4 w-4" /> Completed
                    </div>
                  ) : ready ? (
                    <button
                      onClick={() => {
                        soundEngine.playElimination();
                        onClaimWeeklyMission(m.id);
                      }}
                      className="rounded-md bg-amber-500 px-5 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
                    >
                      Claim Reward
                    </button>
                  ) : (
                    <div className="rounded-md border border-white/10 bg-[#0b1120] px-4 py-2 text-xs font-semibold text-slate-400">
                      {pct}% Done
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          <div className="rounded-lg border border-white/10 bg-[#0f172a] px-4 py-3 text-xs text-slate-400">
            Weekly missions rotate every Monday (UTC) and count eliminations, headshots, wins, damage, matches, and rounds across Online PvP and Bot Practice.
          </div>
        </div>
      )}
    </div>
  );
}
