import { useState } from 'react';
import { Check, Copy, Crown, LogOut, Play, UserMinus, UserPlus, Users, X } from 'lucide-react';
import { formatPrestigeBadge, getRankInfo } from '../shared/ranked';
import type { FriendRelation, GameMode, PartyState, PlayerProfile, QueueMode } from '../shared/types';

interface SocialDrawerProps {
  profile: PlayerProfile;
  party: PartyState | null;
  friends: FriendRelation[];
  friendsOnline: Record<string, 'online' | 'in-lobby' | 'in-match'>;
  onClose: () => void;
  onCreateParty: () => void;
  onJoinParty: (code: string) => void;
  onLeaveParty: () => void;
  onTogglePartyReady: (ready: boolean) => void;
  onKickPartyMember: (memberId: string) => void;
  onQueueAsParty: (mode: QueueMode) => void;
  onCreateCustomAsParty: (mode: GameMode) => void;
  onInviteFriendToParty: (friendUid: string) => void;
  onAddFriend: (callsign: string) => Promise<void>;
  onAcceptFriend: (edgeId: string) => Promise<void>;
  onRemoveFriend: (edgeId: string) => Promise<void>;
}

export function SocialDrawer({
  profile,
  party,
  friends,
  friendsOnline,
  onClose,
  onCreateParty,
  onJoinParty,
  onLeaveParty,
  onTogglePartyReady,
  onKickPartyMember,
  onQueueAsParty,
  onCreateCustomAsParty,
  onInviteFriendToParty,
  onAddFriend,
  onAcceptFriend,
  onRemoveFriend,
}: SocialDrawerProps) {
  const [partyInput, setPartyInput] = useState('');
  const [friendCallsignInput, setFriendCallsignInput] = useState('');
  const [addingFriend, setAddingFriend] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const isLeader = party ? party.leaderId === profile.uid : false;
  const meMember = party?.members.find((m) => m.id === profile.uid);

  const accepted = friends.filter((f) => f.status === 'accepted');
  const incomingReqs = friends.filter((f) => f.status === 'pending' && f.addresseeId === profile.uid);
  const outgoingReqs = friends.filter((f) => f.status === 'pending' && f.requesterId === profile.uid);

  const handleCopyInviteLink = () => {
    if (!party) return;
    const url = `${window.location.origin}${window.location.pathname}?party=${party.partyCode}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const submitAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!friendCallsignInput.trim() || addingFriend) return;
    setAddingFriend(true);
    try {
      await onAddFriend(friendCallsignInput.trim());
      setFriendCallsignInput('');
    } finally {
      setAddingFriend(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/70">
      <div className="flex h-full w-full max-w-md flex-col border-l border-white/15 bg-[#0f172a] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Users className="h-5 w-5 text-sky-400" />
            <h2 className="font-display text-2xl font-extrabold text-white">Squad & Friends</h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close Social Drawer"
            className="rounded border border-white/10 p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-5 bf-scrollbar">
          {/* === PARTY SQUAD === */}
          <section className="rounded-lg border border-white/12 bg-[#111827] p-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-bold text-white">Party Squad (Max 4)</h3>
              {party && (
                <button
                  onClick={handleCopyInviteLink}
                  className="flex items-center gap-1.5 rounded border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-300 hover:bg-sky-500/25"
                >
                  {copiedLink ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  {copiedLink ? 'Link Copied' : `Copy Invite (${party.partyCode})`}
                </button>
              )}
            </div>

            {!party ? (
              <div className="mt-3 space-y-2.5">
                <button
                  onClick={onCreateParty}
                  className="w-full rounded bg-sky-500 py-2 text-xs font-extrabold text-slate-950 hover:bg-sky-400"
                >
                  Create Squad Party
                </button>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={6}
                    value={partyInput}
                    onChange={(e) => setPartyInput(e.target.value.toUpperCase())}
                    placeholder="Party Code"
                    className="flex-1 rounded border border-white/15 bg-[#0b1120] px-3 py-1.5 font-mono-nums text-xs uppercase text-white outline-none focus:border-sky-400"
                  />
                  <button
                    onClick={() => {
                      if (partyInput.trim().length >= 4) onJoinParty(partyInput.trim().toUpperCase());
                    }}
                    className="rounded border border-white/15 bg-slate-800 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-700"
                  >
                    Join
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                <div className="space-y-1.5">
                  {party.members.map((m) => {
                    const rank = getRankInfo(m.mmr);
                    const pBadge = formatPrestigeBadge(m.prestige);
                    return (
                      <div
                        key={m.id}
                        className="flex items-center justify-between rounded border border-white/10 bg-[#0b1120] px-3 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          {m.id === party.leaderId && <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" />}
                          <span className="truncate font-semibold text-white">{m.callsign}</span>
                          {pBadge && <span className="font-mono-nums text-[10px] font-bold text-amber-300">{pBadge}</span>}
                          <span className="font-mono-nums text-[10px]" style={{ color: rank.color }}>
                            {rank.label}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={m.ready ? 'font-bold text-emerald-400' : 'text-slate-500'}>
                            {m.ready ? 'Ready' : 'Not Ready'}
                          </span>
                          {isLeader && m.id !== profile.uid && (
                            <button
                              onClick={() => onKickPartyMember(m.id)}
                              className="text-slate-500 hover:text-red-400"
                              title="Kick member"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => onTogglePartyReady(!meMember?.ready)}
                    className={`flex-1 rounded py-2 text-xs font-bold ${
                      meMember?.ready
                        ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                        : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                    }`}
                  >
                    {meMember?.ready ? 'Ready ✓' : 'Mark Ready'}
                  </button>
                  <button
                    onClick={onLeaveParty}
                    className="flex items-center gap-1 rounded border border-red-500/35 bg-red-950/40 px-3 py-2 text-xs font-semibold text-red-300 hover:bg-red-900/50"
                  >
                    <LogOut className="h-3.5 w-3.5" /> Leave
                  </button>
                </div>

                {isLeader && (
                  <div className="border-t border-white/10 pt-2.5">
                    <div className="mb-1.5 text-[11px] font-semibold text-slate-400">Leader Launch with Squad</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        onClick={() => {
                          onQueueAsParty('2v2');
                          onClose();
                        }}
                        className="flex items-center justify-center gap-1 rounded bg-sky-500/20 border border-sky-400/40 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-500/30"
                      >
                        <Play className="h-3 w-3" /> 2v2 Casual
                      </button>
                      <button
                        onClick={() => {
                          onQueueAsParty('ranked-2v2');
                          onClose();
                        }}
                        className="flex items-center justify-center gap-1 rounded bg-amber-500/20 border border-amber-400/40 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/30"
                      >
                        <Play className="h-3 w-3" /> Ranked 2v2
                      </button>
                      <button
                        onClick={() => {
                          onQueueAsParty('koth');
                          onClose();
                        }}
                        className="rounded border border-white/15 bg-[#0b1120] py-1.5 text-xs font-semibold text-white hover:border-amber-400"
                      >
                        King of Hill
                      </button>
                      <button
                        onClick={() => {
                          onCreateCustomAsParty('custom');
                          onClose();
                        }}
                        className="rounded border border-white/15 bg-[#0b1120] py-1.5 text-xs font-semibold text-white hover:border-amber-400"
                      >
                        Custom Lobby
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* === FRIENDS LIST === */}
          <section className="rounded-lg border border-white/12 bg-[#111827] p-4 space-y-3">
            <h3 className="font-display text-xl font-bold text-white">Friends ({accepted.length})</h3>

            {profile.isGuest ? (
              <p className="text-xs text-slate-400">
                Sign in with an account to add friends and sync your squad list across sessions.
              </p>
            ) : (
              <>
                <form onSubmit={submitAddFriend} className="flex gap-2">
                  <input
                    type="text"
                    value={friendCallsignInput}
                    onChange={(e) => setFriendCallsignInput(e.target.value)}
                    placeholder="Add by exact Callsign..."
                    className="flex-1 rounded border border-white/15 bg-[#0b1120] px-3 py-1.5 text-xs text-white outline-none focus:border-amber-400"
                  />
                  <button
                    type="submit"
                    disabled={addingFriend || !friendCallsignInput.trim()}
                    className="flex items-center gap-1 rounded bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                  >
                    <UserPlus className="h-3.5 w-3.5" /> Add
                  </button>
                </form>

                {incomingReqs.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-amber-300">Incoming Requests</div>
                    {incomingReqs.map((req) => {
                      const otherUid = req.users.find((u) => u !== profile.uid) ?? '';
                      const name = req.profiles?.[otherUid] ?? 'Operator';
                      return (
                        <div key={req.id} className="flex items-center justify-between rounded border border-amber-400/30 bg-[#0b1120] px-3 py-2 text-xs">
                          <span className="font-semibold text-white">{name}</span>
                          <div className="flex gap-1.5">
                            <button
                              onClick={() => onAcceptFriend(req.id)}
                              className="rounded bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-emerald-400"
                            >
                              Accept
                            </button>
                            <button
                              onClick={() => onRemoveFriend(req.id)}
                              className="rounded border border-white/15 px-2 py-1 text-[11px] text-slate-400 hover:text-white"
                            >
                              Decline
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {outgoingReqs.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[11px] text-slate-400">Sent Pending</div>
                    {outgoingReqs.map((req) => {
                      const otherUid = req.users.find((u) => u !== profile.uid) ?? '';
                      const name = req.profiles?.[otherUid] ?? 'Operator';
                      return (
                        <div key={req.id} className="flex items-center justify-between rounded bg-[#0b1120] px-3 py-1.5 text-xs text-slate-400">
                          <span>{name}</span>
                          <button onClick={() => onRemoveFriend(req.id)} className="text-[11px] hover:text-red-400">
                            Cancel
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="space-y-1.5">
                  {accepted.length === 0 ? (
                    <div className="py-4 text-center text-xs text-slate-500">
                      No friends added yet. Search a callsign above to squad up!
                    </div>
                  ) : (
                    accepted.map((fr) => {
                      const otherUid = fr.users.find((u) => u !== profile.uid) ?? '';
                      const name = fr.profiles?.[otherUid] ?? 'Operator';
                      const st = friendsOnline[otherUid];
                      const dotClass =
                        st === 'in-match'
                          ? 'bg-amber-400'
                          : st === 'in-lobby'
                          ? 'bg-sky-400'
                          : st === 'online'
                          ? 'bg-emerald-400'
                          : 'bg-slate-600';
                      const stLabel =
                        st === 'in-match'
                          ? 'In Match'
                          : st === 'in-lobby'
                          ? 'In Lobby'
                          : st === 'online'
                          ? 'Online'
                          : 'Offline';
                      return (
                        <div
                          key={fr.id}
                          className="flex items-center justify-between rounded border border-white/10 bg-[#0b1120] px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} />
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-white">{name}</div>
                              <div className="text-[10px] text-slate-400">{stLabel}</div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {st && (
                              <button
                                onClick={() => onInviteFriendToParty(otherUid)}
                                className="rounded border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-300 hover:bg-sky-500/25"
                              >
                                Invite
                              </button>
                            )}
                            <button
                              onClick={() => onRemoveFriend(fr.id)}
                              className="p-1 text-slate-500 hover:text-red-400"
                              title="Remove friend"
                            >
                              <UserMinus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
