import { useEffect, useState } from 'react';
import { Crosshair, Flame, Layers, Shield, ShoppingBag, Swords } from 'lucide-react';
import type { HudState } from '../game/engine';
import type { HubInteractPrompt } from '../shared/types';
import { WEAPONS } from '../shared/weapons';
import { ScopeOverlay } from './ScopeOverlay';

interface HubHudProps {
  hud: HudState;
  winStreak: number;
  touchActive?: boolean;
  mobileMenuOpen?: boolean;
  onSetMobileMenuOpen?: (open: boolean) => void;
  onExitHub: () => void;
  onResumeLock: () => void;
  onTriggerAction: (action: HubInteractPrompt['action']) => void;
  onSelectRangeWeapon: (weaponId: string) => void;
}

export function HubHud({
  hud,
  winStreak,
  touchActive = false,
  mobileMenuOpen = false,
  onSetMobileMenuOpen,
  onExitHub,
  onResumeLock,
  onTriggerAction,
  onSelectRangeWeapon,
}: HubHudProps) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(performance.now()), 50);
    return () => window.clearInterval(id);
  }, []);

  const showPause = touchActive ? mobileMenuOpen : !hud.pointerLocked;
  const hitAlpha = Math.max(0, 1 - (now - hud.hitmarkerAt) / 210);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none overflow-hidden">
      {/* Shared Sniper / ACOG Scope Reticle for Shooting Range */}
      {(hud.pointerLocked || touchActive) && <ScopeOverlay hud={hud} />}

      {/* Floating Damage Numbers on Range Dummies */}
      {hud.damageNumbers.map((d) => {
        const age = (now - d.createdAt) / 750;
        return (
          <div
            key={d.id}
            className={`fixed font-mono-nums text-sm font-bold ${d.headshot ? 'text-amber-300 text-base' : 'text-white'}`}
            style={{
              left: `${d.x}%`,
              top: `${d.y - age * 6}%`,
              opacity: Math.max(0, 1 - age),
              transform: 'translate(-50%, -50%)',
              textShadow: '0 1px 4px rgba(0,0,0,0.85)',
            }}
          >
            {d.amount}
          </div>
        );
      })}

      {/* Top-Left Hub Banner */}
      <div className="fixed left-5 top-4 flex items-center gap-3 rounded border border-white/15 bg-[#0f172a]/92 px-4 py-2">
        <div>
          <div className="font-display text-lg font-extrabold leading-none tracking-tight text-white">
            BLOCKFRONT HUB
          </div>
          <div className="mt-0.5 text-[11px] text-sky-300">
            Duels Plaza · Shooting Range · Armory · Jump Pads
          </div>
        </div>
        {winStreak > 0 && (
          <div className="flex items-center gap-1 border-l border-white/15 pl-3 font-mono-nums text-xs font-bold text-amber-300">
            <Flame className="h-3.5 w-3.5 text-amber-400" />
            {winStreak}W
          </div>
        )}
      </div>

      {/* Top-Right Quick Controls Reminder */}
      {!touchActive && (
        <div className="fixed right-5 top-4 flex items-center gap-2 rounded border border-white/15 bg-[#0f172a]/88 px-3.5 py-2 text-[11px] text-slate-300">
          <span className="text-white font-semibold">V</span> Inspect
          <span className="text-slate-600">·</span>
          <span className="text-white font-semibold">F</span> Quick Melee
          <span className="text-slate-600">·</span>
          <span className="text-white font-semibold">C+Space</span> Slide-Jump
          <span className="text-slate-600">·</span>
          <span className="text-white font-semibold">ESC</span> Menu
        </div>
      )}

      {/* Center Crosshair */}
      {!hud.isScoped && (hud.pointerLocked || touchActive) && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
        </div>
      )}

      {/* Hitmarker X (visible both hipfire AND while scoped in Shooting Range) */}
      {hitAlpha > 0 && (hud.pointerLocked || touchActive) && (
        <div
          className="pointer-events-none fixed left-1/2 top-1/2 h-7 w-7 -translate-x-1/2 -translate-y-1/2"
          style={{ opacity: hitAlpha }}
        >
          <div
            className="absolute left-1/2 top-1/2 h-0.5 w-6 -translate-x-1/2 -translate-y-1/2 rotate-45"
            style={{ backgroundColor: hud.hitmarkerHeadshot ? '#f59e0b' : '#ffffff' }}
          />
          <div
            className="absolute left-1/2 top-1/2 h-0.5 w-6 -translate-x-1/2 -translate-y-1/2 -rotate-45"
            style={{ backgroundColor: hud.hitmarkerHeadshot ? '#f59e0b' : '#ffffff' }}
          />
        </div>
      )}

      {/* Interactive Duel Pad / Station Prompt */}
      {hud.hubPrompt && !touchActive && (
        <div className="fixed bottom-28 left-1/2 -translate-x-1/2">
          <div
            className="flex items-center gap-3 rounded-md border bg-[#0f172a]/94 px-5 py-3 shadow-lg"
            style={{ borderColor: `${hud.hubPrompt.accentHex}88` }}
          >
            <div
              className="flex h-8 w-8 items-center justify-center rounded font-mono-nums text-sm font-black text-slate-950"
              style={{ backgroundColor: hud.hubPrompt.accentHex }}
            >
              E
            </div>
            <div>
              <div className="font-display text-lg font-bold leading-none text-white">
                {hud.hubPrompt.label}
              </div>
              <div className="mt-0.5 text-xs text-slate-300">{hud.hubPrompt.sublabel}</div>
            </div>
          </div>
        </div>
      )}

      {/* Range Active Test Weapon Tag */}
      {hud.rangeWeaponName && (
        <div className="fixed left-1/2 top-16 -translate-x-1/2 rounded border border-amber-400/50 bg-[#0f172a]/92 px-3.5 py-1 text-xs font-semibold text-amber-300">
          Testing: <span className="text-white">{hud.rangeWeaponName}</span>
          <span className="ml-2 text-slate-400 font-normal">(Press 1–4 to return to loadout)</span>
        </div>
      )}

      {/* Bottom-Right Weapon Readout */}
      {!touchActive && (
        <div className="fixed bottom-5 right-5 rounded border border-white/15 bg-[#0f172a]/90 px-4 py-2.5 text-right">
          <div className="text-xs font-medium text-amber-400">{hud.activeWeaponName}</div>
          {hud.activeSlot === 'melee' ? (
            <div className="font-mono-nums text-2xl font-bold text-slate-200">Ready</div>
          ) : (
            <div className="flex items-baseline justify-end gap-1.5">
              <span className="font-mono-nums text-3xl font-bold leading-none text-white">{hud.ammo}</span>
              <span className="font-mono-nums text-xs text-slate-400">/ ∞</span>
            </div>
          )}
        </div>
      )}

      {/* Hub Pause / Quick Navigation Drawer */}
      {showPause && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-2xl rounded-lg border border-white/15 bg-[#0f172a] p-6">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <h2 className="font-display text-3xl font-extrabold text-white">Blockfront Hub</h2>
                <p className="text-xs text-slate-400">
                  Walk onto a Duel Pad, test any weapon on moving dummies, or jump right into a match.
                </p>
              </div>
              <button
                onClick={() => {
                  onSetMobileMenuOpen?.(false);
                  if (!touchActive) onResumeLock();
                }}
                className="rounded bg-amber-500 px-5 py-2 text-sm font-bold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
              >
                Walk Hub
              </button>
            </div>

            {/* Quick Station Shortcuts */}
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              <button
                onClick={() => onTriggerAction('queue-1v1')}
                className="flex flex-col items-start gap-1 rounded border border-sky-500/35 bg-sky-500/10 p-3 text-left hover:bg-sky-500/20"
              >
                <Swords className="h-4 w-4 text-sky-400" />
                <span className="font-display text-lg font-bold text-white">1v1 Duel</span>
              </button>
              <button
                onClick={() => onTriggerAction('queue-2v2')}
                className="flex flex-col items-start gap-1 rounded border border-blue-500/35 bg-blue-500/10 p-3 text-left hover:bg-blue-500/20"
              >
                <Shield className="h-4 w-4 text-blue-400" />
                <span className="font-display text-lg font-bold text-white">2v2 Duel</span>
              </button>
              <button
                onClick={() => onTriggerAction('practice')}
                className="flex flex-col items-start gap-1 rounded border border-amber-500/35 bg-amber-500/10 p-3 text-left hover:bg-amber-500/20"
              >
                <Crosshair className="h-4 w-4 text-amber-400" />
                <span className="font-display text-lg font-bold text-white">Bot Arena</span>
              </button>
              <button
                onClick={() => onTriggerAction('armory')}
                className="flex flex-col items-start gap-1 rounded border border-purple-500/35 bg-purple-500/10 p-3 text-left hover:bg-purple-500/20"
              >
                <Layers className="h-4 w-4 text-purple-400" />
                <span className="font-display text-lg font-bold text-white">Armory</span>
              </button>
              <button
                onClick={() => onTriggerAction('shop')}
                className="flex flex-col items-start gap-1 rounded border border-emerald-500/35 bg-emerald-500/10 p-3 text-left hover:bg-emerald-500/20"
              >
                <ShoppingBag className="h-4 w-4 text-emerald-400" />
                <span className="font-display text-lg font-bold text-white">Shop</span>
              </button>
            </div>

            {/* Shooting Range Free Weapon Test Rack (try ANY gun including locked ones!) */}
            <div className="mt-5">
              <div className="mb-2 text-xs font-semibold text-slate-300">
                Shooting Range — Try Any Weapon (Including Locked)
              </div>
              <div className="grid max-h-56 grid-cols-2 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-3 bf-scrollbar">
                {WEAPONS.map((w) => {
                  const selected = hud.rangeWeaponId === w.id;
                  return (
                    <button
                      key={w.id}
                      onClick={() => {
                        onSelectRangeWeapon(w.id);
                        onResumeLock();
                      }}
                      className={`flex items-center justify-between rounded border px-2.5 py-1.5 text-left text-xs transition-colors ${
                        selected
                          ? 'border-amber-400 bg-amber-500/20 text-white font-semibold'
                          : 'border-white/10 bg-[#111827] text-slate-300 hover:border-amber-400/60 hover:text-white'
                      }`}
                    >
                      <span className="truncate">{w.name}</span>
                      <span className="ml-1 text-[10px] uppercase text-slate-500">{w.slot.slice(0, 3)}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-white/10 pt-3">
              <button
                onClick={onExitHub}
                className="rounded border border-white/15 bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700"
              >
                Return to Main Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
