import { Check, Copy, Link2, LogOut, Play, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { ARENAS, getArenaById } from '../shared/maps';
import { formatPrestigeBadge, getRankInfo } from '../shared/ranked';
import type { BotDifficulty, GameMode, LobbySettings, RoomSnapshot, TeamId } from '../shared/types';
import { WEAPONS } from '../shared/weapons';

interface LobbyModalProps {
  room: RoomSnapshot;
  localPlayerId: string;
  onLeave: () => void;
  onSwitchTeam: (team: TeamId) => void;
  onUpdateSettings: (settings: Partial<LobbySettings>) => void;
  onVoteMap: (mapId: string) => void;
  onStartMatch: () => void;
}

function getModeTitle(mode: GameMode): string {
  switch (mode) {
    case 'ranked-1v1':
      return 'Ranked 1v1';
    case 'ranked-2v2':
      return 'Ranked 2v2';
    case 'gun-game':
      return 'Gun Game';
    case 'koth':
      return 'King of the Hill';
    case 'tdm':
      return 'Team Deathmatch';
    case 'ffa':
      return 'Free-For-All';
    default:
      return mode.toUpperCase();
  }
}

export function LobbyModal({
  room,
  localPlayerId,
  onLeave,
  onSwitchTeam,
  onUpdateSettings,
  onVoteMap,
  onStartMatch,
}: LobbyModalProps) {
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const isHost = room.hostId === localPlayerId;
  const myVote = room.mapVotes[localPlayerId];

  const copyCode = () => {
    navigator.clipboard?.writeText(room.roomCode).catch(() => {});
    setCopied('code');
    window.setTimeout(() => setCopied(null), 1600);
  };

  const copyInviteLink = () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${room.roomCode}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied('link');
    window.setTimeout(() => setCopied(null), 1800);
  };

  if (room.phase === 'voting') {
    const counts: Record<string, number> = {};
    room.mapOptions.forEach((id) => { counts[id] = 0; });
    Object.values(room.mapVotes).forEach((v) => {
      if (v in counts) counts[v] += 1;
    });

    const goalText =
      room.mode === 'gun-game'
        ? '12 Weapon Ladder'
        : room.mode === 'koth'
        ? `First to ${room.settings.scoreLimit || 100} Hill Pts`
        : room.mode === 'tdm' || room.mode === 'ffa'
        ? `First to ${room.settings.scoreLimit} Elims`
        : `First to ${room.settings.roundsToWin} rounds`;

    const clockSec = Math.max(0, Math.min(10, Math.ceil(room.timeRemainingSec || 0)));
    const votePct = Math.max(0, Math.min(100, ((room.timeRemainingSec || 0) / 10) * 100));
    const isRanked = room.mode.startsWith('ranked-');

    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/85 p-6">
        <div className="w-full max-w-4xl overflow-hidden rounded-lg border border-white/15 bg-[#0f172a]">
          <div className="h-1.5 w-full bg-slate-800">
            <div
              className={`h-full transition-all duration-150 ${
                clockSec <= 3 ? 'bg-red-500' : clockSec <= 6 ? 'bg-amber-400' : 'bg-sky-400'
              }`}
              style={{ width: `${votePct}%` }}
            />
          </div>
          <div className="p-7">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <h2 className="font-display text-4xl font-extrabold text-white">Vote for Next Arena</h2>
                <p className="text-sm text-slate-400">
                  {getModeTitle(room.mode)} · {goalText} · 150 HP
                  {isRanked ? ' · No bots · Ties flip a coin' : ' · Ties flip a coin'}
                </p>
              </div>
              <div className="flex items-center gap-4">
                <div className="text-right">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Voting closes in
                  </div>
                  <div
                    className={`font-mono-nums text-3xl font-black leading-none ${
                      clockSec <= 3 ? 'text-red-400' : clockSec <= 6 ? 'text-amber-300' : 'text-white'
                    }`}
                  >
                    {clockSec}s
                  </div>
                </div>
                <button
                  onClick={onLeave}
                  className="flex items-center gap-1.5 rounded border border-white/15 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
                >
                  <LogOut className="h-3.5 w-3.5" /> Leave
                </button>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
              {room.mapOptions.map((mapId) => {
                const arena = getArenaById(mapId);
                const selected = myVote === mapId;
                return (
                  <button
                    key={mapId}
                    onClick={() => onVoteMap(mapId)}
                    className={`flex flex-col items-start rounded-md border p-5 text-left transition-colors ${
                      selected
                        ? 'border-amber-400 bg-[#1e293b]'
                        : 'border-white/10 bg-[#111827] hover:border-white/30'
                    }`}
                  >
                    <div
                      className="mb-3 h-24 w-full rounded-sm border border-white/10"
                      style={{ background: `linear-gradient(150deg, ${arena.skyTop}, ${arena.groundColor})` }}
                    />
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="font-display text-2xl font-bold text-white">{arena.name}</span>
                      <span className="flex items-center gap-1 font-mono-nums text-sm font-bold text-amber-400">
                        {selected && <Check className="h-4 w-4 text-emerald-400" />}
                        {counts[mapId] ?? 0}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">{arena.tagline}</p>
                  </button>
                );
              })}
            </div>
            <div className="mt-4 text-xs text-slate-400">
              {myVote
                ? `Vote locked on ${getArenaById(myVote).name} — waiting for other players or timer.`
                : 'Click an arena card to cast your vote.'}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const isSingleRoster = room.mode === 'ffa' || room.mode === 'gun-game';
  const blueTeam = room.players.filter((p) => p.team === 'blue');
  const redTeam = room.players.filter((p) => p.team === 'red');
  const ffaList = room.players.filter((p) => p.team === 'ffa');

  const toggleBan = (weaponId: string) => {
    const current = room.settings.bannedWeapons;
    const next = current.includes(weaponId)
      ? current.filter((w) => w !== weaponId)
      : current.length < 6
      ? [...current, weaponId]
      : current;
    onUpdateSettings({ bannedWeapons: next });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/85 p-4">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-white/15 bg-[#0f172a]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 px-6 py-4">
          <div>
            <h2 className="font-display text-3xl font-extrabold text-white">Custom Match Lobby</h2>
            <p className="text-xs text-slate-400">
              {getModeTitle(room.mode)} · Share the room code or invite link with friends to join directly.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={copyCode}
              className="flex items-center gap-2 rounded border border-amber-400/50 bg-amber-500/15 px-3.5 py-2 text-sm font-bold text-amber-300 hover:bg-amber-500/25"
            >
              <span className="font-mono-nums tracking-wider">{room.roomCode}</span>
              {copied === 'code' ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
            </button>
            <button
              onClick={copyInviteLink}
              className="flex items-center gap-1.5 rounded border border-sky-400/45 bg-sky-500/15 px-3 py-2 text-xs font-bold text-sky-300 hover:bg-sky-500/25"
            >
              {copied === 'link' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Link2 className="h-3.5 w-3.5" />}
              {copied === 'link' ? 'Link Copied' : 'Copy Invite Link'}
            </button>
            <button
              onClick={onLeave}
              className="rounded border border-white/15 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              Leave
            </button>
          </div>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-6 overflow-y-auto p-6 lg:grid-cols-12 bf-scrollbar">
          {/* Rosters */}
          <div className="space-y-4 lg:col-span-6">
            {isSingleRoster ? (
              <div className="rounded border border-white/10 bg-[#111827] p-4">
                <div className="mb-2 text-xs font-semibold text-amber-400">
                  {room.mode === 'gun-game' ? 'Gun Game' : 'Free-For-All'} Roster ({ffaList.length}/8)
                </div>
                <div className="space-y-1.5">
                  {ffaList.map((p) => {
                    const rInfo = getRankInfo(p.mmr ?? 1000);
                    const pTag = formatPrestigeBadge(p.prestige);
                    return (
                      <div key={p.id} className="flex items-center justify-between rounded bg-[#0b1120] px-3 py-2 text-sm">
                        <div className="flex items-center gap-2 truncate">
                          <span className="font-medium text-white">
                            {p.callsign} {p.id === room.hostId ? '· Host' : ''}
                          </span>
                          {pTag && <span className="font-mono-nums text-[10px] font-bold text-amber-300">{pTag}</span>}
                          <span className="font-mono-nums text-[10px]" style={{ color: rInfo.color }}>
                            {rInfo.label}
                          </span>
                        </div>
                        <span className="text-xs text-slate-400">{p.connected ? 'Ready' : 'Reconnecting'}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {([
                  { team: 'blue' as TeamId, label: 'Blue Team', list: blueTeam, color: 'text-blue-400' },
                  { team: 'red' as TeamId, label: 'Red Team', list: redTeam, color: 'text-red-400' },
                ]).map((grp) => (
                  <div key={grp.team} className="rounded border border-white/10 bg-[#111827] p-4">
                    <div className="mb-2 flex items-center justify-between">
                      <span className={`text-xs font-semibold ${grp.color}`}>{grp.label} ({grp.list.length})</span>
                      {!room.mode.startsWith('ranked-') && (
                        <button
                          onClick={() => onSwitchTeam(grp.team)}
                          className="text-xs text-slate-400 underline-offset-2 hover:text-white hover:underline"
                        >
                          Join
                        </button>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      {grp.list.length === 0 ? (
                        <div className="rounded bg-[#0b1120] px-3 py-3 text-center text-xs text-slate-500">
                          Empty slot
                        </div>
                      ) : (
                        grp.list.map((p) => {
                          const pTag = formatPrestigeBadge(p.prestige);
                          return (
                            <div key={p.id} className="flex items-center justify-between rounded bg-[#0b1120] px-3 py-2 text-sm">
                              <span className="truncate font-medium text-white">
                                {p.callsign}
                                {pTag && <span className="ml-1.5 font-mono-nums text-[10px] text-amber-300">{pTag}</span>}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {p.isBot ? 'Bot' : p.id === room.hostId ? 'Host' : 'Player'}
                              </span>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Weapon Bans */}
            {room.mode !== 'gun-game' && (
              <div className="rounded border border-white/10 bg-[#111827] p-4">
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-white">
                  <ShieldAlert className="h-4 w-4 text-amber-400" />
                  Competitive Weapon Bans ({room.settings.bannedWeapons.length}/6)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {WEAPONS.filter((w) => w.slot === 'primary' || w.slot === 'secondary').map((w) => {
                    const banned = room.settings.bannedWeapons.includes(w.id);
                    return (
                      <button
                        key={w.id}
                        disabled={!isHost}
                        onClick={() => toggleBan(w.id)}
                        className={`rounded border px-2.5 py-1 text-xs transition-colors ${
                          banned
                            ? 'border-red-500/60 bg-red-950/60 text-red-300 line-through'
                            : 'border-white/10 bg-[#0b1120] text-slate-300 hover:border-white/30'
                        } disabled:cursor-default`}
                      >
                        {w.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Match Settings */}
          <div className="space-y-4 rounded border border-white/10 bg-[#111827] p-5 lg:col-span-6">
            <h3 className="font-display text-2xl font-bold text-white">Match Settings</h3>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-400">Arena Selection</label>
              <select
                disabled={!isHost}
                value={room.settings.selectedMapId ?? ''}
                onChange={(e) => onUpdateSettings({ selectedMapId: e.target.value || null })}
                className="w-full rounded border border-white/15 bg-[#0b1120] px-3 py-2 text-sm text-white outline-none focus:border-amber-400 disabled:opacity-60"
              >
                <option value="">Pre-Match Map Vote (3 Random)</option>
                {ARENAS.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.sizeClass === 'large' ? 'Large' : 'Compact'})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              {room.mode === 'koth' || room.mode === 'tdm' || room.mode === 'ffa' ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-400">
                    {room.mode === 'koth' ? 'Hill Score Limit' : 'Elimination Limit'}
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={250}
                    step={5}
                    disabled={!isHost}
                    value={room.settings.scoreLimit}
                    onChange={(e) =>
                      onUpdateSettings({ scoreLimit: Math.max(10, Math.min(250, Number(e.target.value) || 50)) })
                    }
                    className="w-full rounded border border-white/15 bg-[#0b1120] px-3 py-2 font-mono-nums text-sm text-white disabled:opacity-60"
                  />
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-400">Rounds to Win</label>
                  <input
                    type="number"
                    min={1}
                    max={15}
                    disabled={!isHost}
                    value={room.settings.roundsToWin}
                    onChange={(e) => onUpdateSettings({ roundsToWin: Math.max(1, Math.min(15, Number(e.target.value) || 5)) })}
                    className="w-full rounded border border-white/15 bg-[#0b1120] px-3 py-2 font-mono-nums text-sm text-white disabled:opacity-60"
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-400">Match / Round Timer (sec)</label>
                <input
                  type="number"
                  min={30}
                  max={360}
                  step={15}
                  disabled={!isHost}
                  value={room.settings.roundTimeSec}
                  onChange={(e) => onUpdateSettings({ roundTimeSec: Math.max(30, Math.min(360, Number(e.target.value) || 90)) })}
                  className="w-full rounded border border-white/15 bg-[#0b1120] px-3 py-2 font-mono-nums text-sm text-white disabled:opacity-60"
                />
              </div>
            </div>

            {!room.mode.startsWith('ranked-') && (
              <label className="flex items-center justify-between rounded border border-white/10 bg-[#0b1120] px-3.5 py-2.5 text-sm">
                <span>Fill empty slots with AI bots</span>
                <input
                  type="checkbox"
                  disabled={!isHost}
                  checked={room.settings.botFill}
                  onChange={(e) => onUpdateSettings({ botFill: e.target.checked })}
                  className="h-4 w-4 accent-amber-500"
                />
              </label>
            )}

            {!room.mode.startsWith('ranked-') && room.settings.botFill && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-400">Bot Difficulty</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['rookie', 'skilled', 'veteran'] as BotDifficulty[]).map((diff) => (
                    <button
                      key={diff}
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ botDifficulty: diff })}
                      className={`rounded border py-2 text-xs font-semibold capitalize ${
                        room.settings.botDifficulty === diff
                          ? 'border-amber-400 bg-amber-500/20 text-white'
                          : 'border-white/10 bg-[#0b1120] text-slate-400'
                      }`}
                    >
                      {diff}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-2">
              {isHost ? (
                <button
                  onClick={onStartMatch}
                  className="flex w-full items-center justify-center gap-2 rounded bg-amber-500 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Start Custom Match
                </button>
              ) : (
                <div className="rounded border border-white/10 bg-[#0b1120] px-4 py-3 text-center text-sm text-slate-300">
                  Waiting for host to start the match...
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
