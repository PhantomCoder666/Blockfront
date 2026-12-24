import { LogOut, Trophy } from 'lucide-react';
import { xpForLevel } from '../shared/progression';
import type { MatchRecord, PlayerProfile } from '../shared/types';

interface CareerViewProps {
  profile: PlayerProfile;
  matchHistory: MatchRecord[];
  onClaimChallenge: (challengeId: string) => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
}

export function CareerView({ profile, matchHistory, onClaimChallenge, onOpenAuth, onSignOut }: CareerViewProps) {
  const neededXp = xpForLevel(profile.level);
  const xpPct = Math.min(100, Math.round((profile.xp / neededXp) * 100));
  const kd = profile.stats.deaths > 0 ? (profile.stats.eliminations / profile.stats.deaths).toFixed(2) : profile.stats.eliminations.toFixed(2);
  const hsPct = profile.stats.eliminations > 0 ? Math.round((profile.stats.headshots / profile.stats.eliminations) * 100) : 0;

  return (
    <div className="mx-auto flex h-full max-w-[1200px] flex-col gap-6 overflow-y-auto px-6 py-8 bf-scrollbar">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="font-display text-4xl font-extrabold text-white">{profile.callsign}</h1>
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
        <div>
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

      {/* Stat Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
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
