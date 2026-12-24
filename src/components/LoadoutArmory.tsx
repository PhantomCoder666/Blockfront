import { Check, Crosshair, Flame, Lock, Shield, Wrench, Zap } from 'lucide-react';
import { useState } from 'react';
import { WeaponPreview } from '../game/WeaponPreview';
import {
  ATTACHMENTS,
  attachmentUnlockKey,
  DEFAULT_PERKS,
  getStreakCost,
  getWeaponAttachments,
  isAttachmentUnlocked,
  isGunsmithEligible,
  isPerkUnlocked,
  PERKS,
  resolveWeaponWithAttachments,
  SCORESTREAKS,
} from '../shared/gunsmith';
import { getMasteryProgress } from '../shared/mastery';
import type {
  AttachmentSlot,
  PerkId,
  PerkSelection,
  PerkSlot,
  PlayerProfile,
  WeaponSlot,
  WeaponSpec,
} from '../shared/types';
import { FINISHERS, getWeaponById, getWeaponsBySlot, SKINS } from '../shared/weapons';

interface LoadoutArmoryProps {
  profile: PlayerProfile;
  onEquipWeapon: (slot: WeaponSlot, weaponId: string) => void;
  onUnlockWeapon: (weapon: WeaponSpec) => void;
  onEquipSkin: (slot: WeaponSlot, skinId: string) => void;
  onUnlockSkin: (skinId: string, cost: number) => void;
  onEquipFinisher: (finisherId: string) => void;
  onUnlockFinisher: (finisherId: string, cost: number) => void;
  onEquipAttachment: (weaponId: string, slot: AttachmentSlot, attachmentId: string) => void;
  onUnlockAttachment: (weaponId: string, slot: AttachmentSlot, attachmentId: string, cost: number) => void;
  onEquipPerk: (slot: PerkSlot, perkId: PerkId) => void;
  onUnlockPerk: (slot: PerkSlot, perkId: PerkId, cost: number) => void;
}

const SLOTS: { id: WeaponSlot; label: string }[] = [
  { id: 'primary', label: 'Primary' },
  { id: 'secondary', label: 'Secondary' },
  { id: 'melee', label: 'Melee' },
  { id: 'utility', label: 'Utility' },
];

const ATT_SLOTS: { id: AttachmentSlot; label: string }[] = [
  { id: 'optic', label: 'Optic' },
  { id: 'muzzle', label: 'Muzzle' },
  { id: 'mag', label: 'Magazine' },
  { id: 'underbarrel', label: 'Underbarrel' },
];

const PERK_SLOTS: { id: PerkSlot; label: string }[] = [
  { id: 'mobility', label: 'Mobility Perk' },
  { id: 'handling', label: 'Handling Perk' },
  { id: 'survivor', label: 'Survivor Perk' },
];

export function LoadoutArmory({
  profile,
  onEquipWeapon,
  onUnlockWeapon,
  onEquipSkin,
  onUnlockSkin,
  onEquipFinisher,
  onUnlockFinisher,
  onEquipAttachment,
  onUnlockAttachment,
  onEquipPerk,
  onUnlockPerk,
}: LoadoutArmoryProps) {
  const [slot, setSlot] = useState<WeaponSlot>('primary');
  const [previewWeaponId, setPreviewWeaponId] = useState<string>(profile.loadout.primary);
  const [attTab, setAttTab] = useState<AttachmentSlot>('optic');

  const weapons = getWeaponsBySlot(slot);
  const activeWeapon = weapons.find((w) => w.id === previewWeaponId) ?? getWeaponById(profile.loadout[slot]);
  const equippedId = profile.loadout[slot];
  const equippedSkinId = profile.skins[slot];
  const isWeaponUnlocked = profile.unlockedWeapons.includes(activeWeapon.id) || activeWeapon.unlockCost === 0;
  const masteryEntry = profile.weaponMastery?.[activeWeapon.id];
  const mastery = getMasteryProgress(masteryEntry);

  const perks: PerkSelection = profile.perks ?? DEFAULT_PERKS;
  const currentAttachments = getWeaponAttachments(activeWeapon.id, profile.weaponAttachments);
  const gunsmithEligible = isGunsmithEligible(activeWeapon);
  const resolvedWeapon = resolveWeaponWithAttachments(activeWeapon, currentAttachments, perks);

  const selectSlot = (next: WeaponSlot) => {
    setSlot(next);
    setPreviewWeaponId(profile.loadout[next]);
  };

  const baseRpm = Math.round(60000 / Math.max(50, activeWeapon.fireRateMs));
  const resolvedAcc = Math.round(Math.max(10, 100 - resolvedWeapon.spreadHip * 1100));
  const baseAcc = Math.round(Math.max(10, 100 - activeWeapon.spreadHip * 1100));

  const statRows = [
    { label: 'Damage', val: resolvedWeapon.damage, base: activeWeapon.damage, max: 150 },
    { label: 'Fire Rate', val: baseRpm, base: baseRpm, max: 1200, unit: ' RPM' },
    { label: 'Range', val: resolvedWeapon.range, base: activeWeapon.range, max: 180, unit: 'm' },
    { label: 'Accuracy', val: resolvedAcc, base: baseAcc, max: 100, unit: '%' },
  ];

  const slotAttachments = ATTACHMENTS.filter((a) => a.slot === attTab);

  return (
    <div className="mx-auto flex h-full max-w-[1200px] flex-col gap-6 overflow-y-auto px-6 py-8 bf-scrollbar">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h1 className="font-display text-4xl font-extrabold tracking-tight text-white">Armory &amp; 3D Gunsmith</h1>
          <p className="mt-1 text-sm text-slate-400">
            Configure weapons, 3D attachments, Tactical Perks, and Scorestreaks using Mastery Tiers or Block Keys.
          </p>
        </div>
        <div className="flex items-center gap-6 text-sm">
          <div>
            <span className="text-slate-400">Block Keys </span>
            <span className="font-mono-nums text-lg font-bold text-amber-400">{profile.keys}</span>
          </div>
          <div className="flex items-center gap-1 rounded border border-white/10 bg-[#111827] p-1">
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

      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        {/* Left: Weapon List */}
        <div className="flex max-h-[78vh] flex-col gap-2 overflow-y-auto pr-1 lg:col-span-4 bf-scrollbar">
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

        {/* Right: 3D Preview + Gunsmith + Stats + Perks */}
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
                      ? 'cursor-default border border-emerald-500/40 bg-emerald-600/25 text-emerald-300'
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
                      : 'cursor-not-allowed bg-slate-800 text-slate-500'
                  }`}
                >
                  Unlock for {activeWeapon.unlockCost} Keys
                </button>
              )}
            </div>
          </div>

          <div className="relative h-64 w-full overflow-hidden rounded border border-white/10 bg-[#0b1120]">
            <WeaponPreview
              weaponId={activeWeapon.id}
              skinId={equippedSkinId}
              attachments={gunsmithEligible ? currentAttachments : undefined}
            />
          </div>

          {/* Live Attachment-Resolved Stats */}
          <div className="grid grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-4">
            {statRows.map((row) => {
              const delta = row.val - row.base;
              return (
                <div key={row.label}>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-400">{row.label}</span>
                    <span className="font-mono-nums font-semibold text-white">
                      {row.val}
                      {row.unit ?? ''}
                      {delta !== 0 && (
                        <span className={`ml-1 text-[10px] ${delta > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                          {delta > 0 ? `+${delta}` : delta}
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full rounded-sm bg-slate-800">
                    <div
                      className="h-full rounded-sm bg-amber-400 transition-all"
                      style={{ width: `${Math.min(100, Math.round((row.val / row.max) * 100))}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-3 gap-4 border-t border-white/10 pt-4 text-xs text-slate-400">
            <div>
              Headshot Mult{' '}
              <span className="ml-1 font-mono-nums font-semibold text-white">{resolvedWeapon.headshotMult}×</span>
            </div>
            <div>
              Reload{' '}
              <span className="ml-1 font-mono-nums font-semibold text-white">
                {(resolvedWeapon.reloadMs / 1000).toFixed(2)}s
              </span>
            </div>
            <div>
              Mag / Reserve{' '}
              <span className="ml-1 font-mono-nums font-semibold text-white">
                {resolvedWeapon.magSize} / {resolvedWeapon.reserveAmmo < 0 ? '∞' : resolvedWeapon.reserveAmmo}
              </span>
            </div>
          </div>

          {/* 3D Gunsmith Attachment Forge */}
          {gunsmithEligible && (
            <div className="rounded border border-sky-400/20 bg-[#0b1120] p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Wrench className="h-4 w-4 text-sky-400" />
                  <span>3D Gunsmith Attachments</span>
                  <span className="text-xs font-normal text-slate-400">
                    · Unlock free at Mastery Tier or instant with Block Keys
                  </span>
                </div>
                <div className="flex items-center gap-1 rounded border border-white/10 bg-[#111827] p-0.5">
                  {ATT_SLOTS.map((as) => (
                    <button
                      key={as.id}
                      onClick={() => setAttTab(as.id)}
                      className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors ${
                        attTab === as.id ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {as.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {slotAttachments.map((att) => {
                  const unlocked = isAttachmentUnlocked(activeWeapon.id, att.slot, att.id, profile);
                  const equipped = currentAttachments[att.slot] === att.id;
                  const canAfford = profile.keys >= att.unlockCost;
                  const key = attachmentUnlockKey(att.slot, att.id);
                  const keyOwned = Boolean(profile.unlockedAttachments?.includes(key));

                  return (
                    <button
                      key={att.id}
                      onClick={() => {
                        if (unlocked) onEquipAttachment(activeWeapon.id, att.slot, att.id);
                        else onUnlockAttachment(activeWeapon.id, att.slot, att.id, att.unlockCost);
                      }}
                      disabled={!unlocked && !canAfford}
                      className={`flex flex-col items-start rounded border p-3 text-left transition-colors ${
                        equipped
                          ? 'border-sky-400 bg-[#172554]/50'
                          : unlocked
                          ? 'border-white/10 bg-[#111827] hover:border-white/30'
                          : canAfford
                          ? 'border-amber-400/25 bg-[#111827]/80 hover:border-amber-400/60'
                          : 'cursor-not-allowed border-white/5 bg-[#111827]/40 opacity-65'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white">{att.name}</span>
                        <span
                          className={`font-mono-nums text-[11px] font-semibold ${
                            equipped
                              ? 'text-sky-300'
                              : unlocked
                              ? 'text-emerald-400'
                              : canAfford
                              ? 'text-amber-400'
                              : 'text-slate-500'
                          }`}
                        >
                          {equipped
                            ? 'Equipped'
                            : unlocked
                            ? keyOwned || att.unlockCost === 0
                              ? 'Ready'
                              : `Mastery T${att.masteryLevelReq}`
                            : `${att.unlockCost} Keys · or T${att.masteryLevelReq}`}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-slate-400">{att.description}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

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
                  {mastery.nextMilestone
                    ? `Next: ${mastery.nextMilestone.name} (${mastery.xp}/${mastery.nextMilestone.xpRequired} XP)`
                    : 'Max Mastery Reached'}
                </span>
              </div>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-sm bg-slate-800">
              <div className="h-full bg-amber-400 transition-all" style={{ width: `${mastery.pct}%` }} />
            </div>
          </div>

          {/* Tactical Perks & Scorestreak Tiers */}
          <div className="border-t border-white/10 pt-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Zap className="h-4 w-4 text-amber-400" />
                <span>Tactical Perks</span>
              </div>
              <span className="text-xs text-slate-400">Active across all match modes</span>
            </div>

            <div className="flex flex-col gap-3">
              {PERK_SLOTS.map((ps) => {
                const slotPerks = PERKS.filter((p) => p.slot === ps.id);
                return (
                  <div key={ps.id}>
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {ps.label}
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {slotPerks.map((perk) => {
                        const unlocked = isPerkUnlocked(perk.id, profile);
                        const equipped = perks[ps.id] === perk.id;
                        const canAfford = profile.keys >= perk.unlockCost;
                        return (
                          <button
                            key={perk.id}
                            onClick={() => {
                              if (unlocked) onEquipPerk(ps.id, perk.id);
                              else onUnlockPerk(ps.id, perk.id, perk.unlockCost);
                            }}
                            disabled={!unlocked && !canAfford}
                            className={`flex flex-col items-start rounded border p-2.5 text-left transition-colors ${
                              equipped
                                ? 'border-amber-400 bg-[#1e293b]'
                                : unlocked
                                ? 'border-white/10 bg-[#0b1120] hover:border-white/30'
                                : canAfford
                                ? 'border-amber-400/25 bg-[#0b1120] hover:border-amber-400/60'
                                : 'cursor-not-allowed border-white/5 bg-[#0b1120]/50 opacity-65'
                            }`}
                          >
                            <div className="flex w-full items-center justify-between gap-1.5">
                              <span className="text-xs font-bold text-white" style={{ color: equipped ? perk.accentHex : undefined }}>
                                {perk.name}
                              </span>
                              <span className="font-mono-nums text-[10px] font-semibold text-slate-400">
                                {equipped ? 'Active' : unlocked ? 'Equip' : `${perk.unlockCost} Keys`}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] leading-snug text-slate-400">{perk.description}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Scorestreak Kit Preview */}
            <div className="mt-4 rounded border border-white/10 bg-[#0b1120] p-3.5">
              <div className="mb-2 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 font-semibold text-white">
                  <Crosshair className="h-3.5 w-3.5 text-sky-400" />
                  <span>Armed Scorestreaks</span>
                </div>
                <span className="flex items-center gap-1 text-[11px] text-slate-400">
                  <Shield className="h-3 w-3 text-amber-400" />
                  {perks.survivor === 'hardline' ? 'Hardline Active (-1 Kill Req)' : 'Earn kills without dying'}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {SCORESTREAKS.map((st) => {
                  const cost = getStreakCost(st.id, perks);
                  return (
                    <div key={st.id} className="rounded border border-white/10 bg-[#111827] p-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white">
                          [{st.keyHint}] {st.name}
                        </span>
                        <span className="font-mono-nums text-[11px] font-bold" style={{ color: st.accentHex }}>
                          {cost} Kills
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-slate-400">{st.description}</p>
                    </div>
                  );
                })}
              </div>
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
