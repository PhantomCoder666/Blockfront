import { Check, Flame, Lock } from 'lucide-react';
import { useState } from 'react';
import { WeaponPreview } from '../game/WeaponPreview';
import { getMasteryProgress } from '../shared/mastery';
import type { PlayerProfile, WeaponSlot, WeaponSpec } from '../shared/types';
import { FINISHERS, getWeaponById, getWeaponsBySlot, SKINS } from '../shared/weapons';

interface LoadoutArmoryProps {
  profile: PlayerProfile;
  onEquipWeapon: (slot: WeaponSlot, weaponId: string) => void;
  onUnlockWeapon: (weapon: WeaponSpec) => void;
  onEquipSkin: (slot: WeaponSlot, skinId: string) => void;
  onUnlockSkin: (skinId: string, cost: number) => void;
  onEquipFinisher: (finisherId: string) => void;
  onUnlockFinisher: (finisherId: string, cost: number) => void;
}

const SLOTS: { id: WeaponSlot; label: string }[] = [
  { id: 'primary', label: 'Primary' },
  { id: 'secondary', label: 'Secondary' },
  { id: 'melee', label: 'Melee' },
  { id: 'utility', label: 'Utility' },
];

export function LoadoutArmory({
  profile,
  onEquipWeapon,
  onUnlockWeapon,
  onEquipSkin,
  onUnlockSkin,
  onEquipFinisher,
  onUnlockFinisher,
}: LoadoutArmoryProps) {
  const [slot, setSlot] = useState<WeaponSlot>('primary');
  const [previewWeaponId, setPreviewWeaponId] = useState<string>(profile.loadout.primary);

  const weapons = getWeaponsBySlot(slot);
  const activeWeapon = weapons.find((w) => w.id === previewWeaponId) ?? getWeaponById(profile.loadout[slot]);
  const equippedId = profile.loadout[slot];
  const equippedSkinId = profile.skins[slot];
  const isWeaponUnlocked = profile.unlockedWeapons.includes(activeWeapon.id) || activeWeapon.unlockCost === 0;
  const masteryEntry = profile.weaponMastery?.[activeWeapon.id];
  const mastery = getMasteryProgress(masteryEntry);

  const selectSlot = (next: WeaponSlot) => {
    setSlot(next);
    setPreviewWeaponId(profile.loadout[next]);
  };

  const statRows = [
    { label: 'Damage', val: activeWeapon.damage, max: 150 },
    { label: 'Fire Rate', val: Math.round(60000 / Math.max(50, activeWeapon.fireRateMs)), max: 1200, unit: ' RPM' },
    { label: 'Range', val: activeWeapon.range, max: 180, unit: 'm' },
    { label: 'Accuracy', val: Math.round(Math.max(10, 100 - activeWeapon.spreadHip * 1100)), max: 100, unit: '%' },
  ];

  return (
    <div className="mx-auto flex h-full max-w-[1200px] flex-col gap-6 overflow-y-auto px-6 py-8 bf-scrollbar">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h1 className="font-display text-4xl font-extrabold tracking-tight text-white">Armory & Loadout</h1>
          <p className="mt-1 text-sm text-slate-400">
            Configure your 4-slot competitive kit and unlock weapons or wraps with earned Block Keys.
          </p>
        </div>
        <div className="flex items-center gap-6 text-sm">
          <div>
            <span className="text-slate-400">Block Keys </span>
            <span className="font-mono-nums text-lg font-bold text-amber-400">{profile.keys}</span>
          </div>
          <div className="flex items-center gap-1 rounded bg-[#111827] p-1 border border-white/10">
            {SLOTS.map((s) => (
              <button
                key={s.id}
                onClick={() => selectSlot(s.id)}
                className={`rounded px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  slot === s.id ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        {/* Left: Weapon List */}
        <div className="flex max-h-[72vh] flex-col gap-2 overflow-y-auto pr-1 lg:col-span-4 bf-scrollbar">
          {weapons.map((w) => {
            const unlocked = profile.unlockedWeapons.includes(w.id) || w.unlockCost === 0;
            const equipped = equippedId === w.id;
            const selected = activeWeapon.id === w.id;
            return (
              <button
                key={w.id}
                onClick={() => setPreviewWeaponId(w.id)}
                className={`flex flex-col items-start rounded-md border p-4 text-left transition-colors ${
                  selected
                    ? 'border-amber-400 bg-[#1e293b]'
                    : 'border-white/10 bg-[#111827] hover:border-white/25'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="font-display text-2xl font-bold tracking-tight text-white">{w.name}</span>
                  {equipped ? (
                    <span className="flex items-center gap-1 text-xs font-semibold text-emerald-400">
                      <Check className="h-3.5 w-3.5" /> Equipped
                    </span>
                  ) : !unlocked ? (
                    <span className="flex items-center gap-1 font-mono-nums text-xs font-semibold text-amber-400">
                      <Lock className="h-3.5 w-3.5" /> {w.unlockCost} Keys
                    </span>
                  ) : null}
                </div>
                <div className="mt-1 text-xs text-slate-400">
                  {w.category.replace('-', ' ')} · DMG {w.damage}
                  {w.pellets > 1 ? ` ×${w.pellets}` : ''} · MAG {w.magSize}
                </div>
              </button>
            );
          })}
        </div>

        {/* Right: 3D Preview + Stats + Wraps */}
        <div className="flex flex-col gap-5 rounded-lg border border-white/10 bg-[#111827] p-6 lg:col-span-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-4xl font-extrabold text-white">{activeWeapon.name}</h2>
              <p className="mt-1 max-w-xl text-sm text-slate-400">{activeWeapon.description}</p>
            </div>
            <div className="shrink-0">
              {isWeaponUnlocked ? (
                <button
                  onClick={() => onEquipWeapon(slot, activeWeapon.id)}
                  disabled={equippedId === activeWeapon.id}
                  className={`rounded px-5 py-2.5 text-sm font-bold whitespace-nowrap transition-colors ${
                    equippedId === activeWeapon.id
                      ? 'bg-emerald-600/25 text-emerald-300 border border-emerald-500/40 cursor-default'
                      : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                  }`}
                >
                  {equippedId === activeWeapon.id ? 'Equipped in Slot' : `Equip as ${slot}`}
                </button>
              ) : (
                <button
                  onClick={() => onUnlockWeapon(activeWeapon)}
                  disabled={profile.keys < activeWeapon.unlockCost}
                  className={`rounded px-5 py-2.5 text-sm font-bold whitespace-nowrap transition-colors ${
                    profile.keys >= activeWeapon.unlockCost
                      ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                      : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  Unlock for {activeWeapon.unlockCost} Keys
                </button>
              )}
            </div>
          </div>

          <div className="relative h-64 w-full overflow-hidden rounded border border-white/10 bg-[#0b1120]">
            <WeaponPreview weaponId={activeWeapon.id} skinId={equippedSkinId} />
          </div>

          {/* Stats */}
          <div className="grid grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-4">
            {statRows.map((row) => (
              <div key={row.label}>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">{row.label}</span>
                  <span className="font-mono-nums font-semibold text-white">
                    {row.val}
                    {row.unit ?? ''}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full rounded-sm bg-slate-800">
                  <div
                    className="h-full rounded-sm bg-amber-400"
                    style={{ width: `${Math.min(100, Math.round((row.val / row.max) * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-4 border-t border-white/10 pt-4 text-xs text-slate-400">
            <div>
              Headshot Mult <span className="ml-1 font-mono-nums font-semibold text-white">{activeWeapon.headshotMult}×</span>
            </div>
            <div>
              Reload <span className="ml-1 font-mono-nums font-semibold text-white">{(activeWeapon.reloadMs / 1000).toFixed(2)}s</span>
            </div>
            <div>
              Mag / Reserve{' '}
              <span className="ml-1 font-mono-nums font-semibold text-white">
                {activeWeapon.magSize} / {activeWeapon.reserveAmmo < 0 ? '∞' : activeWeapon.reserveAmmo}
              </span>
            </div>
          </div>

          {/* Weapon Mastery Progress */}
          <div className="rounded border border-amber-400/20 bg-[#0b1120] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-semibold text-white">
                <Flame className="h-3.5 w-3.5 text-amber-400" />
                <span>Weapon Mastery · Tier {mastery.level} / 5</span>
              </div>
              <div className="flex items-center gap-3 font-mono-nums text-[11px] text-slate-300">
                <span>{masteryEntry?.kills ?? 0} Kills</span>
                <span>·</span>
                <span>{masteryEntry?.headshots ?? 0} HS</span>
                <span>·</span>
                <span className="text-amber-300">
                  {mastery.nextMilestone ? `Next: ${mastery.nextMilestone.name} (${mastery.xp}/${mastery.nextMilestone.xpRequired} XP)` : 'Max Mastery Reached'}
                </span>
              </div>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-sm bg-slate-800">
              <div className="h-full bg-amber-400 transition-all" style={{ width: `${mastery.pct}%` }} />
            </div>
          </div>

          {/* Wraps / Skins */}
          <div className="border-t border-white/10 pt-4">
            <div className="mb-3 text-sm font-semibold text-white">Wraps for {slot}</div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {SKINS.map((sk) => {
                const isExclusive = Boolean(sk.battlePassExclusive || sk.masteryExclusive);
                const unlocked = profile.unlockedSkins.includes(sk.id) || (!isExclusive && sk.unlockCost === 0);
                const equipped = equippedSkinId === sk.id;
                return (
                  <button
                    key={sk.id}
                    onClick={() => {
                      if (unlocked) onEquipSkin(slot, sk.id);
                      else if (!isExclusive) onUnlockSkin(sk.id, sk.unlockCost);
                    }}
                    disabled={!unlocked && (isExclusive || profile.keys < sk.unlockCost)}
                    className={`flex items-center gap-2.5 rounded border p-2.5 text-left transition-colors ${
                      equipped
                        ? 'border-amber-400 bg-[#1e293b]'
                        : unlocked
                        ? 'border-white/10 bg-[#0b1120] hover:border-white/30'
                        : 'border-white/5 bg-[#0b1120]/60 opacity-75'
                    }`}
                  >
                    <div
                      className="h-7 w-7 shrink-0 rounded-sm border border-white/20"
                      style={{
                        background: `linear-gradient(135deg, ${sk.primaryHex} 50%, ${sk.accentHex} 100%)`,
                      }}
                    />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-white">{sk.name}</div>
                      <div className="font-mono-nums text-[11px] text-slate-400">
                        {equipped
                          ? 'Active'
                          : unlocked
                          ? 'Equip'
                          : sk.masteryExclusive
                          ? 'Weapon Mastery'
                          : sk.battlePassExclusive
                          ? 'Season 1 Pass'
                          : `${sk.unlockCost} Keys`}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Elimination Finishers */}
          <div className="border-t border-white/10 pt-4">
            <div className="mb-3 text-sm font-semibold text-white">Elimination Finishers</div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {FINISHERS.map((fin) => {
                const unlockedList = profile.unlockedFinishers ?? ['prism-shatter'];
                const unlocked = unlockedList.includes(fin.id) || fin.unlockCost === 0;
                const equipped = (profile.equippedFinisher ?? 'prism-shatter') === fin.id;
                return (
                  <button
                    key={fin.id}
                    onClick={() => (unlocked ? onEquipFinisher(fin.id) : onUnlockFinisher(fin.id, fin.unlockCost))}
                    disabled={!unlocked && profile.keys < fin.unlockCost}
                    className={`flex items-center gap-2.5 rounded border p-2.5 text-left transition-colors ${
                      equipped
                        ? 'border-amber-400 bg-[#1e293b]'
                        : unlocked
                        ? 'border-white/10 bg-[#0b1120] hover:border-white/30'
                        : 'border-white/5 bg-[#0b1120]/60 opacity-75'
                    }`}
                  >
                    <div
                      className="h-7 w-7 shrink-0 rounded-full border border-white/25"
                      style={{
                        background: `radial-gradient(circle, ${fin.secondaryHex} 18%, ${fin.primaryHex} 88%)`,
                      }}
                    />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-white">{fin.name}</div>
                      <div className="font-mono-nums text-[11px] text-slate-400">
                        {equipped ? 'Active' : unlocked ? 'Equip' : `${fin.unlockCost} Keys`}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
