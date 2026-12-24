import { Award, Crown, Flame, LogOut, RefreshCw, Shield, Trophy } from 'lucide-react';
import { getMasteryProgress } from '../shared/mastery';
import { xpForLevel } from '../shared/progression';
import { formatPrestigeBadge, getRankInfo, MAX_PRESTIGE, PRESTIGE_UNLOCK_LEVEL } from '../shared/ranked';
import type { LeaderboardEntry, MatchRecord, PlayerProfile } from '../shared/types';
import { getWeaponById } from '../shared/weapons';

interface CareerViewProps {
  profile: PlayerProfile;
  matchHistory: MatchRecord[];
  leaderboard: LeaderboardEntry[];
  onPrestige: () => void;
  onRefreshLeaderboard: () => void;
  onClaimChallenge: (challengeId: string) => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
}

export function CareerView({
  profile,
  matchHistory,
  leaderboard,
  onPrestige,
  onRefreshLeaderboard,
  onClaimChallenge,
  onOpenAuth,
  onSignOut,
}: CareerViewProps) {
  const neededXp = xpForLevel(profile.level);
  const xpPct = Math.min(100, Math.round((profile.xp / neededXp) * 100));
  const kd = profile.stats.deaths > 0 ? (profile.stats.eliminations / profile.stats.deaths).toFixed(2) : profile.stats.eliminations.toFixed(2);
  const hsPct = profile.stats.eliminations > 0 ? Math.round((profile.stats.headshots / profile.stats.eliminations) * 100) : 0;

  const mmr = profile.mmr ?? 1000;
  const rank = getRankInfo(mmr);
  const peakRank = getRankInfo(profile.rankedPeakMmr ?? mmr);
  const rankSpan = rank.nextMmr !== null ? rank.nextMmr - rank.minMmr : 100;
  const rankPct = rank.nextMmr !== null ? Math.max(0, Math.min(100, Math.round(((mmr - rank.minMmr) / rankSpan) * 100))) : 100;
  const prestige = profile.prestige ?? 0;
  const prestigeBadge = formatPrestigeBadge(prestige);
  const canPrestige = profile.level >= PRESTIGE_UNLOCK_LEVEL && prestige < MAX_PRESTIGE;

  const topMastery = Object.entries(profile.weaponMastery ?? {})
    .sort((a, b) => b[1].xp - a[1].xp)
    .slice(0, 6);

  return (
    <div className="mx-auto flex h-full max-w-[1200px] flex-col gap-6 overflow-y-auto px-6 py-8 bf-scrollbar">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="font-display text-4xl font-extrabold text-white">{profile.callsign}</h1>
            {prestigeBadge && (
              <span className="rounded border border-amber-400/50 bg-amber-500/20 px-2.5 py-0.5 font-mono-nums text-xs font-extrabold text-amber-300">
                {prestigeBadge}
              </span>
            )}
          </div>
          <div className="mt-1 flex items-center gap-3 text-sm text-slate-400">
            <span>Level {profile.level}</span>
            <span>·</span>
            <span className="font-mono-nums text-amber-400">{profile.keys} Block Keys</span>
            <span>·</span>
            <span>{profile.isGuest ? 'Local Guest Profile' : 'Cloud Synced Account'}</span>
          </div>
          <div className="mt-3 flex items-center gap-3">
            <div className="h-2 w-64 overflow-hidden rounded-sm bg-slate-800">
              <div className="h-full bg-amber-400" style={{ width: `${xpPct}%` }} />
            </div>
            <span className="font-mono-nums text-xs text-slate-400">
              {profile.xp} / {neededXp} XP
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {prestige < MAX_PRESTIGE && (
            <button
              onClick={onPrestige}
              disabled={!canPrestige}
              title={canPrestige ? 'Prestige resets Level to 1 for +150 Block Keys' : `Reach Level ${PRESTIGE_UNLOCK_LEVEL} to Prestige`}
              className={`flex items-center gap-1.5 rounded px-4 py-2 text-xs font-extrabold whitespace-nowrap ${
                canPrestige
                  ? 'bg-gradient-to-r from-amber-500 to-rose-500 text-slate-950 hover:brightness-110'
                  : 'border border-white/10 bg-[#111827] text-slate-500 cursor-not-allowed'
              }`}
            >
              <Crown className="h-3.5 w-3.5" />
              {canPrestige ? 'Prestige Now (+150 Keys)' : `Prestige at Lvl ${PRESTIGE_UNLOCK_LEVEL}`}
            </button>
          )}
          {profile.isGuest ? (
            <button
              onClick={onOpenAuth}
              className="rounded bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
            >
              Sign In to Sync Progress
            </button>
          ) : (
            <button
              onClick={onSignOut}
              className="flex items-center gap-2 rounded border border-white/15 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          )}
        </div>
      </div>

      {/* Ranked Division & Stat Strip */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div
          className="flex flex-col justify-between rounded-lg border p-5 lg:col-span-5"
          style={{ borderColor: rank.border, backgroundColor: rank.bg }}
        >
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
                <Shield className="h-4 w-4" style={{ color: rank.color }} />
                Competitive Division
              </div>
              <div className="mt-1 font-display text-4xl font-extrabold" style={{ color: rank.color }}>
                {rank.label}
              </div>
            </div>
            <div className="text-right font-mono-nums">
              <div className="text-2xl font-black text-white">{mmr} MMR</div>
              <div className="text-[11px] text-slate-300">Peak: {peakRank.label} ({profile.rankedPeakMmr ?? mmr})</div>
            </div>
          </div>

          <div className="mt-4">
            <div className="mb-1 flex justify-between font-mono-nums text-[11px] text-slate-300">
              <span>{rank.nextMmr !== null ? `${rank.nextMmr - mmr} MMR to next tier` : 'Top Division Reached'}</span>
              <span>
                {profile.rankedWins ?? 0}W / {(profile.rankedMatches ?? 0) - (profile.rankedWins ?? 0)}L Ranked
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-sm bg-slate-900/80">
              <div className="h-full transition-all" style={{ width: `${rankPct}%`, backgroundColor: rank.color }} />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:col-span-7">
          {[
            { label: 'Wins', value: profile.stats.wins },
            { label: 'Losses', value: profile.stats.losses },
            { label: 'Eliminations', value: profile.stats.eliminations },
            { label: 'K/D Ratio', value: kd },
            { label: 'Headshot %', value: `${hsPct}%` },
            { label: 'Best Streak', value: profile.stats.bestStreak },
          ].map((st) => (
            <div key={st.label} className="rounded border border-white/10 bg-[#111827] p-4">
              <div className="font-mono-nums text-3xl font-bold text-white">{st.value}</div>
              <div className="mt-1 text-xs text-slate-400">{st.label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Top Weapon Mastery */}
      <div className="rounded border border-white/10 bg-[#111827] p-5">
        <div className="mb-3 flex items-center gap-2">
          <Flame className="h-4 w-4 text-amber-400" />
          <h2 className="font-display text-2xl font-bold text-white">Weapon Mastery</h2>
        </div>
        {topMastery.length === 0 ? (
          <div className="py-4 text-xs text-slate-400">
            Score eliminations and damage with any weapon in Bot Arena or Online matches to unlock Mastery Camos.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {topMastery.map(([wId, entry]) => {
              const w = getWeaponById(wId);
              const prog = getMasteryProgress(entry);
              return (
                <div key={wId} className="rounded border border-white/10 bg-[#0b1120] p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-lg font-bold text-white">{w.name}</span>
                    <span className="font-mono-nums text-xs font-bold text-amber-300">Tier {prog.level}/5</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between font-mono-nums text-[11px] text-slate-400">
                    <span>{entry.kills} Kills · {entry.headshots} HS</span>
                    <span>{entry.xp} XP</span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-sm bg-slate-800">
                    <div className="h-full bg-amber-400" style={{ width: `${prog.pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Daily Challenges */}
      <div>
        <div className="mb-3 flex items-center gap-2">
          <Trophy className="h-4 w-4 text-amber-400" />
          <h2 className="font-display text-2xl font-bold text-white">Daily Challenges</h2>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {profile.challenges.map((ch) => {
            const done = ch.progress >= ch.target;
            const pct = Math.min(100, Math.round((ch.progress / ch.target) * 100));
            return (
              <div key={ch.id} className="flex flex-col justify-between rounded border border-white/10 bg-[#111827] p-5">
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-white">{ch.title}</h3>
                    <span className="font-mono-nums text-xs text-amber-400">+{ch.rewardKeys} Keys</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">{ch.description}</p>
                </div>
                <div className="mt-4">
                  <div className="mb-1 flex justify-between font-mono-nums text-xs text-slate-300">
                    <span>
                      {ch.progress} / {ch.target}
                    </span>
                    <span>+{ch.rewardXp} XP</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-sm bg-slate-800">
                    <div className={`h-full ${done ? 'bg-emerald-400' : 'bg-amber-400'}`} style={{ width: `${pct}%` }} />
                  </div>
                  {ch.claimed ? (
                    <div className="mt-3 text-center text-xs font-semibold text-emerald-400">Reward Claimed</div>
                  ) : done ? (
                    <button
                      onClick={() => onClaimChallenge(ch.id)}
                      className="mt-3 w-full rounded bg-amber-500 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                    >
                      Claim Reward
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Global Ranked Leaderboard */}
      <div className="rounded border border-white/10 bg-[#111827] p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-sky-400" />
            <h2 className="font-display text-2xl font-bold text-white">Global Ranked Leaderboard</h2>
          </div>
          <button
            onClick={onRefreshLeaderboard}
            className="flex items-center gap-1.5 rounded border border-white/10 px-3 py-1 text-xs font-semibold text-slate-300 hover:border-white/25 hover:text-white"
          >
            <RefreshCw className="h-3 w-3" /> Refresh
          </button>
        </div>
        {leaderboard.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-400">
            {profile.isGuest
              ? 'Sign in to view and climb the global Ranked MMR standings.'
              : 'No ranked entries synced yet. Play a Ranked match or refresh to sync.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/10 text-xs text-slate-400">
                <tr>
                  <th className="py-2">#</th>
                  <th className="py-2">Operator</th>
                  <th className="py-2">Division</th>
                  <th className="py-2 text-right">MMR</th>
                  <th className="py-2 text-right">Wins</th>
                  <th className="py-2 text-right">Elims</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 font-mono-nums text-xs">
                {leaderboard.slice(0, 25).map((row, i) => {
                  const rInfo = getRankInfo(row.mmr);
                  const isMe = row.uid === profile.uid;
                  const pTag = formatPrestigeBadge(row.prestige);
                  return (
                    <tr key={row.uid} className={isMe ? 'bg-amber-500/10 text-amber-200' : 'text-slate-200'}>
                      <td className="py-2 font-bold">{i + 1}</td>
                      <td className="py-2 font-sans font-semibold text-white">
                        {row.callsign}
                        {pTag && <span className="ml-1.5 font-mono-nums text-[10px] text-amber-300">{pTag}</span>}
                      </td>
                      <td className="py-2 font-sans font-semibold" style={{ color: rInfo.color }}>
                        {row.rankTier}
                      </td>
                      <td className="py-2 text-right font-bold text-white">{row.mmr}</td>
                      <td className="py-2 text-right">{row.wins}</td>
                      <td className="py-2 text-right">{row.eliminations}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Match History */}
      <div className="rounded border border-white/10 bg-[#111827] p-5">
        <h2 className="font-display text-2xl font-bold text-white mb-3">Recent Matches</h2>
        {matchHistory.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-400">
            No completed matches recorded yet. Finish a duel or bot practice match to log your history.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/10 text-xs text-slate-400">
                <tr>
                  <th className="py-2">Result</th>
                  <th className="py-2">Mode</th>
                  <th className="py-2">Arena</th>
                  <th className="py-2 text-right">Score</th>
                  <th className="py-2 text-right">K / D</th>
                  <th className="py-2 text-right">Headshots</th>
                  <th className="py-2 text-right">Rewards</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 font-mono-nums text-xs">
                {matchHistory.map((m) => (
                  <tr key={m.id}>
                    <td
                      className={`py-2.5 font-sans font-semibold capitalize ${
                        m.result === 'win' ? 'text-emerald-400' : m.result === 'loss' ? 'text-red-400' : 'text-amber-300'
                      }`}
                    >
                      {m.result}
                    </td>
                    <td className="py-2.5 uppercase text-slate-300">{m.mode}</td>
                    <td className="py-2.5 font-sans text-white">{m.mapName}</td>
                    <td className="py-2.5 text-right text-white">
                      {m.scoreFor}–{m.scoreAgainst}
                    </td>
                    <td className="py-2.5 text-right text-slate-200">
                      {m.eliminations} / {m.deaths}
                    </td>
                    <td className="py-2.5 text-right text-amber-300">{m.headshots}</td>
                    <td className="py-2.5 text-right text-emerald-300">
                      +{m.xpEarned} XP · +{m.keysEarned}K
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
