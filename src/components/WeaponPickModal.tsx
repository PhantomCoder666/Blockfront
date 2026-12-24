import { useEffect, useState } from 'react';
import { Check, Lock, Swords } from 'lucide-react';
import { soundEngine } from '../game/audio';
import type { LoadoutSelection, NetPlayerState, WeaponSlot, WeaponSpec } from '../shared/types';
import { getWeaponById, getWeaponsBySlot } from '../shared/weapons';

interface WeaponPickModalProps {
  mapName: string;
  modeLabel: string;
  timeRemainingSec: number;
  totalSec?: number;
  loadout: LoadoutSelection;
  unlockedWeapons: string[];
  players?: NetPlayerState[];
  localPlayerId?: string;
  isReady?: boolean;
  onSelectWeapon: (slot: WeaponSlot, weaponId: string) => void;
  onLockIn: () => void;
  onCancel?: () => void;
}

const SLOTS: { id: WeaponSlot; label: string; keyHint: string }[] = [
  { id: 'primary', label: 'Primary', keyHint: '1' },
  { id: 'secondary', label: 'Secondary', keyHint: '2' },
  { id: 'melee', label: 'Melee', keyHint: '3' },
  { id: 'utility', label: 'Utility', keyHint: '4' },
];

export function WeaponPickModal({
  mapName,
  modeLabel,
  timeRemainingSec,
  totalSec = 15,
  loadout,
  unlockedWeapons,
  players,
  localPlayerId,
  isReady = false,
  onSelectWeapon,
  onLockIn,
  onCancel,
}: WeaponPickModalProps) {
  const [slot, setSlot] = useState<WeaponSlot>('primary');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Digit1') setSlot('primary');
      else if (e.code === 'Digit2') setSlot('secondary');
      else if (e.code === 'Digit3') setSlot('melee');
      else if (e.code === 'Digit4') setSlot('utility');
      else if (e.code === 'Enter' && !isReady) {
        e.preventDefault();
        onLockIn();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onLockIn, isReady]);

  const weapons = getWeaponsBySlot(slot);
  const clamped = Math.max(0, Math.min(totalSec, timeRemainingSec));
  const pct = (clamped / totalSec) * 100;
  const clockSec = Math.ceil(clamped);

  const handlePick = (w: WeaponSpec) => {
    const unlocked = w.unlockCost === 0 || unlockedWeapons.includes(w.id);
    if (!unlocked) return;
    soundEngine.playUiClick();
    onSelectWeapon(slot, w.id);
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/72 p-4">
      <div className="flex w-full max-w-5xl max-h-[90vh] flex-col overflow-hidden rounded-xl border border-white/15 bg-[#0f172a] shadow-2xl">
        {/* Top Countdown Bar */}
        <div className="h-1.5 w-full bg-slate-800">
          <div
            className={`h-full transition-all duration-100 ${
              clockSec <= 3 ? 'bg-red-500' : clockSec <= 6 ? 'bg-amber-400' : 'bg-sky-400'
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>

        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
              <Swords className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-3xl font-extrabold leading-none tracking-tight text-white">
                Choose Your Loadout
              </h2>
              <div className="mt-1 text-xs text-slate-400">
                <span className="font-semibold text-slate-200">{mapName}</span>
                <span className="mx-1.5 text-slate-600">·</span>
                <span className="uppercase">{modeLabel}</span>
                <span className="mx-1.5 text-slate-600">·</span>
                <span>Keys 1–4 switch slots</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Match starts in
              </div>
              <div
                className={`font-mono-nums text-3xl font-black leading-none ${
                  clockSec <= 3 ? 'text-red-400' : clockSec <= 6 ? 'text-amber-300' : 'text-white'
                }`}
              >
                {clockSec}s
              </div>
            </div>
            {onCancel && (
              <button
                onClick={onCancel}
                className="rounded border border-white/15 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
              >
                Leave
              </button>
            )}
          </div>
        </div>

        {/* Online Players Lock-In Strip */}
        {players && players.length > 0 && (() => {
          const meTeam = players.find((pl) => pl.id === localPlayerId)?.team;
          return (
            <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-[#0b1120] px-6 py-2">
              {players.map((p) => {
                const isMe = p.id === localPlayerId;
                const isEnemy = !isMe && p.team !== 'ffa' && meTeam && meTeam !== 'ffa' && p.team !== meTeam;
                const locked = p.isBot || p.ready;
                return (
                  <div
                    key={p.id}
                    className={`flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs ${
                      locked
                        ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-300'
                        : 'border-white/10 bg-slate-900 text-slate-300'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        p.team === 'blue' ? 'bg-blue-400' : p.team === 'red' ? 'bg-red-400' : 'bg-amber-400'
                      }`}
                    />
                    <span className={isMe ? 'font-bold text-white' : ''}>
                      {p.callsign}
                      {isMe ? ' (You)' : p.isBot ? ' (Bot)' : isEnemy ? ' (Rival)' : ''}
                    </span>
                    {locked ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />
                    )}
                  </div>
                );
              })}
            </div>
          );
        })()}

        {/* 4-Slot Equipped Bar */}
        <div className="grid grid-cols-2 gap-2.5 border-b border-white/10 bg-[#111827] px-6 py-3 sm:grid-cols-4">
          {SLOTS.map((s) => {
            const w = getWeaponById(loadout[s.id]);
            const active = slot === s.id;
            return (
              <button
                key={s.id}
                onClick={() => {
                  soundEngine.playUiClick();
                  setSlot(s.id);
                }}
                className={`flex flex-col items-start rounded-md border px-3.5 py-2 text-left transition-colors ${
                  active
                    ? 'border-amber-400 bg-amber-500/15'
                    : 'border-white/10 bg-[#0b1120] hover:border-white/25'
                }`}
              >
                <div className="flex w-full items-center justify-between text-[11px]">
                  <span className={active ? 'font-bold text-amber-300' : 'text-slate-400'}>
                    {s.label}
                  </span>
                  <span className="font-mono-nums text-[10px] text-slate-500">[{s.keyHint}]</span>
                </div>
                <div className="mt-0.5 truncate w-full font-display text-lg font-bold leading-tight text-white">
                  {w.name}
                </div>
              </button>
            );
          })}
        </div>

        {/* Scrollable Weapon Selection Grid */}
        <div className="grid flex-1 grid-cols-2 gap-2.5 overflow-y-auto px-6 py-4 sm:grid-cols-3 lg:grid-cols-4 bf-scrollbar">
          {weapons.map((w) => {
            const unlocked = w.unlockCost === 0 || unlockedWeapons.includes(w.id);
            const selected = loadout[slot] === w.id;
            return (
              <button
                key={w.id}
                onClick={() => handlePick(w)}
                disabled={!unlocked}
                className={`flex flex-col justify-between rounded-md border p-3 text-left transition-colors ${
                  selected
                    ? 'border-amber-400 bg-[#1e293b]'
                    : unlocked
                    ? 'border-white/10 bg-[#111827] hover:border-sky-400/60 hover:bg-[#172033]'
                    : 'border-white/5 bg-[#0b1120]/70 opacity-60 cursor-not-allowed'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-display text-lg font-bold leading-tight text-white">
                      {w.name}
                    </span>
                    {selected ? (
                      <Check className="h-4 w-4 shrink-0 text-amber-400" />
                    ) : !unlocked ? (
                      <Lock className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                    ) : null}
                  </div>
                  <div className="mt-0.5 text-[11px] capitalize text-slate-400">
                    {w.category.replace('-', ' ')}
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2 font-mono-nums text-[11px]">
                  {w.healAmount ? (
                    <span className="font-semibold text-emerald-400">+{w.healAmount} HP</span>
                  ) : w.speedBoostMs ? (
                    <span className="font-semibold text-amber-300">Speed Boost</span>
                  ) : (
                    <span className="font-semibold text-slate-200">
                      DMG {w.damage}
                      {w.pellets > 1 ? `×${w.pellets}` : ''}
                    </span>
                  )}
                  <span className="text-slate-400">
                    {unlocked
                      ? w.slot === 'melee'
                        ? `${w.meleeRange ?? 3.2}m`
                        : `MAG ${w.magSize}`
                      : `${w.unlockCost} Keys`}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Footer Lock In */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-[#0b1120] px-6 py-3.5">
          <div className="text-xs text-slate-400">
            Selected:{' '}
            <span className="font-semibold text-slate-200">
              {SLOTS.map((s) => getWeaponById(loadout[s.id]).name).join(' · ')}
            </span>
          </div>
          <button
            disabled={isReady}
            onClick={() => {
              if (isReady) return;
              soundEngine.playUiClick();
              onLockIn();
            }}
            className={`rounded-md px-7 py-2.5 text-sm font-extrabold tracking-wide transition-colors whitespace-nowrap ${
              isReady
                ? 'cursor-default border border-emerald-500/50 bg-emerald-600/20 text-emerald-300'
                : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
            }`}
          >
            {isReady
              ? players && players.length > 0 && players.every((p) => p.isBot || p.ready)
                ? 'Both Ready · Launching...'
                : `Locked In · Waiting (${clockSec}s)`
              : 'Lock In Loadout'}
          </button>
        </div>
      </div>
    </div>
  );
}
