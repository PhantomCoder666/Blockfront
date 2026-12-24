import { useEffect, useRef, useState } from 'react';
import { Check, Crosshair, KeyRound, Package, Palette, Shield, Sparkles, User } from 'lucide-react';
import { soundEngine } from '../game/audio';
import { CHARACTER_SKINS, RARITY_META, rollCaseDrop, WEAPON_CASES } from '../shared/shop';
import type { CaseSpec, PlayerProfile, SkinSpec, WeaponSlot, WeaponSpec } from '../shared/types';
import { SKINS, WEAPONS } from '../shared/weapons';

type ShopTab = 'cases' | 'weapons' | 'wraps' | 'characters';

interface ShopViewProps {
  profile: PlayerProfile;
  onUnlockWeapon: (weapon: WeaponSpec) => void;
  onEquipWeapon: (slot: WeaponSlot, weaponId: string) => void;
  onUnlockSkin: (skinId: string, cost: number) => void;
  onEquipSkinAllSlots: (skinId: string) => void;
  onUnlockCharSkin: (charSkinId: string, cost: number) => void;
  onEquipCharSkin: (charSkinId: string) => void;
  onCaseOpened: (caseSpec: CaseSpec, wonSkin: SkinSpec, isDuplicate: boolean, refundKeys: number) => void;
}

const TILE_W = 148;
const TILE_GAP = 8;
const STEP_W = TILE_W + TILE_GAP;
const WIN_INDEX = 28;
const STRIP_LEN = 36;

export function ShopView({
  profile,
  onUnlockWeapon,
  onEquipWeapon,
  onUnlockSkin,
  onEquipSkinAllSlots,
  onUnlockCharSkin,
  onEquipCharSkin,
  onCaseOpened,
}: ShopViewProps) {
  const [subTab, setSubTab] = useState<ShopTab>('cases');
  const [weaponSlotFilter, setWeaponSlotFilter] = useState<'all' | WeaponSlot>('all');

  // Case unboxing roulette state
  const [openingCase, setOpeningCase] = useState<CaseSpec | null>(null);
  const [rouletteStrip, setRouletteStrip] = useState<SkinSpec[]>([]);
  const [spinOffset, setSpinOffset] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [wonResult, setWonResult] = useState<{
    skin: SkinSpec;
    isDuplicate: boolean;
    refundKeys: number;
    caseSpec: CaseSpec;
  } | null>(null);
  const timeoutRef = useRef<number | null>(null);
  const tickRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
      tickRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const unlockedChars = profile.unlockedCharSkins ?? ['slate-tactician'];
  const equippedChar = profile.equippedCharSkin ?? 'slate-tactician';

  const startOpenCase = (caseSpec: CaseSpec) => {
    if (spinning || profile.keys < caseSpec.cost) return;
    soundEngine.playUiClick();

    // Clear previous timers
    if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
    tickRef.current.forEach((id) => window.clearTimeout(id));
    tickRef.current = [];

    const won = rollCaseDrop(caseSpec);
    const isDuplicate = profile.unlockedSkins.includes(won.id);
    const rarity = won.rarity ?? 'common';
    const refundKeys = isDuplicate ? RARITY_META[rarity].refundKeys : 0;

    // Build roulette strip with won item guaranteed at WIN_INDEX
    const strip: SkinSpec[] = [];
    for (let i = 0; i < STRIP_LEN; i++) {
      if (i === WIN_INDEX) {
        strip.push(won);
      } else {
        strip.push(rollCaseDrop(caseSpec));
      }
    }

    setOpeningCase(caseSpec);
    setRouletteStrip(strip);
    setWonResult(null);
    setSpinOffset(0);
    setSpinning(true);

    // Subtle random landing offset within the winning tile so it feels organic
    const jitter = (Math.random() - 0.5) * (TILE_W * 0.45);
    const targetOffset = WIN_INDEX * STEP_W + TILE_W / 2 + jitter;

    // Kick CSS transition next frame
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        setSpinOffset(targetOffset);
      });
    });

    // Play decelerating tick cues
    const tickTimes = [180, 340, 510, 700, 920, 1180, 1480, 1820, 2220, 2680, 3040];
    tickRef.current = tickTimes.map((ms) =>
      window.setTimeout(() => soundEngine.playUiClick(), ms)
    );

    // Apply reward & reveal modal when spin completes
    timeoutRef.current = window.setTimeout(() => {
      setSpinning(false);
      setWonResult({ skin: won, isDuplicate, refundKeys, caseSpec });
      if (rarity === 'mythic' || rarity === 'epic') {
        soundEngine.playKillStreak(rarity === 'mythic' ? 5 : 3);
      } else {
        soundEngine.playElimination();
      }
      onCaseOpened(caseSpec, won, isDuplicate, refundKeys);
    }, 3450);
  };

  const closeUnboxing = () => {
    if (spinning) return;
    setOpeningCase(null);
    setWonResult(null);
    setRouletteStrip([]);
  };

  const filteredWeapons =
    weaponSlotFilter === 'all' ? WEAPONS : WEAPONS.filter((w) => w.slot === weaponSlotFilter);

  const tabs: { id: ShopTab; label: string; icon: typeof Package }[] = [
    { id: 'cases', label: 'Cases', icon: Package },
    { id: 'weapons', label: 'Weapons', icon: Crosshair },
    { id: 'wraps', label: 'Weapon Wraps', icon: Palette },
    { id: 'characters', label: 'Character Skins', icon: User },
  ];

  return (
    <div className="mx-auto flex h-full max-w-[1260px] flex-col gap-5 overflow-y-auto px-6 py-7 bf-scrollbar">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h1 className="font-display text-4xl font-extrabold tracking-tight text-white">
            Blockfront Shop
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Spend earned Block Keys on Weapons, Weapon Wraps, Operator Skins, and Crate Unboxings.
          </p>
        </div>

        <div className="flex items-center gap-2.5 rounded-lg border border-amber-400/35 bg-amber-500/12 px-4 py-2">
          <KeyRound className="h-4 w-4 text-amber-400" />
          <span className="text-xs font-medium text-amber-200">Block Keys</span>
          <span className="font-mono-nums text-xl font-black text-white">{profile.keys}</span>
        </div>
      </div>

      {/* Category Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => {
                soundEngine.playUiClick();
                setSubTab(t.id);
              }}
              className={`flex items-center gap-2 rounded-md border px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
                active
                  ? 'border-amber-400 bg-amber-500 text-slate-950'
                  : 'border-white/10 bg-[#111827] text-slate-300 hover:border-white/25 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* === CASES TAB === */}
      {subTab === 'cases' && (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {WEAPON_CASES.map((c) => {
              const canAfford = profile.keys >= c.cost;
              return (
                <div
                  key={c.id}
                  className="flex flex-col justify-between overflow-hidden rounded-xl border bg-[#111827]"
                  style={{ borderColor: `${c.accentHex}55` }}
                >
                  <div>
                    {/* Stylized 3D-feel Crate Visual */}
                    <div
                      className="relative flex h-40 items-center justify-center border-b border-white/10"
                      style={{
                        background: `radial-gradient(circle at 50% 45%, ${c.accentHex}33, ${c.bodyHex} 75%)`,
                      }}
                    >
                      <div
                        className="flex h-24 w-32 flex-col items-center justify-center rounded-lg border-2 shadow-xl"
                        style={{
                          backgroundColor: c.bodyHex,
                          borderColor: c.accentHex,
                          boxShadow: `0 0 28px ${c.accentHex}35`,
                        }}
                      >
                        <Package className="h-10 w-10" style={{ color: c.accentHex }} />
                        <div className="mt-1 h-1 w-14 rounded-full" style={{ backgroundColor: c.accentHex }} />
                      </div>
                    </div>

                    <div className="p-5">
                      <h3 className="font-display text-2xl font-extrabold text-white">{c.name}</h3>
                      <p className="mt-1 text-xs text-slate-400">{c.description}</p>

                      {/* Transparent Drop Odds */}
                      <div className="mt-4 grid grid-cols-2 gap-1.5 text-[11px] font-mono-nums">
                        {(['common', 'rare', 'epic', 'mythic'] as const).map((r) => (
                          <div
                            key={r}
                            className="flex items-center justify-between rounded px-2 py-1"
                            style={{ backgroundColor: RARITY_META[r].bg, color: RARITY_META[r].color }}
                          >
                            <span>{RARITY_META[r].label}</span>
                            <span className="font-bold">{c.odds[r]}%</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-white/10 bg-[#0b1120] p-4">
                    <button
                      onClick={() => startOpenCase(c)}
                      disabled={!canAfford || spinning}
                      className={`flex w-full items-center justify-center gap-2 rounded-md px-4 py-2.5 text-sm font-extrabold transition-colors ${
                        canAfford && !spinning
                          ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      <KeyRound className="h-4 w-4" />
                      Open Case · {c.cost} Keys
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-lg border border-white/10 bg-[#111827] px-5 py-3 text-xs text-slate-400 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-400 shrink-0" />
            <span>
              Duplicates automatically refund <span className="text-amber-300 font-semibold">12–55 Block Keys</span> based on rarity (Common 12 · Rare 20 · Epic 32 · Mythic 55).
            </span>
          </div>
        </div>
      )}

      {/* === WEAPONS TAB === */}
      {subTab === 'weapons' && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'primary', 'secondary', 'melee', 'utility'] as const).map((sl) => (
              <button
                key={sl}
                onClick={() => setWeaponSlotFilter(sl)}
                className={`rounded border px-3 py-1 text-xs font-semibold capitalize transition-colors ${
                  weaponSlotFilter === sl
                    ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                    : 'border-white/10 bg-[#111827] text-slate-400 hover:text-white'
                }`}
              >
                {sl}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {filteredWeapons.map((w) => {
              const unlocked = w.unlockCost === 0 || profile.unlockedWeapons.includes(w.id);
              const equipped = profile.loadout[w.slot] === w.id;
              const canAfford = profile.keys >= w.unlockCost;
              return (
                <div
                  key={w.id}
                  className={`flex flex-col justify-between rounded-lg border p-4 ${
                    equipped
                      ? 'border-emerald-500/50 bg-[#111827]'
                      : unlocked
                      ? 'border-white/10 bg-[#111827]'
                      : 'border-white/10 bg-[#0d1424]'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-display text-xl font-bold leading-tight text-white">
                        {w.name}
                      </span>
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-slate-400">
                        {w.slot}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] capitalize text-slate-400">
                      {w.category.replace('-', ' ')} · DMG {w.damage}
                      {w.pellets > 1 ? `×${w.pellets}` : ''} · MAG {w.magSize}
                    </div>
                    <p className="mt-2 line-clamp-2 text-xs text-slate-400">{w.description}</p>
                  </div>

                  <div className="mt-4">
                    {equipped ? (
                      <div className="flex w-full items-center justify-center gap-1.5 rounded border border-emerald-500/40 bg-emerald-500/15 py-2 text-xs font-bold text-emerald-300">
                        <Check className="h-3.5 w-3.5" /> Equipped
                      </div>
                    ) : unlocked ? (
                      <button
                        onClick={() => onEquipWeapon(w.slot, w.id)}
                        className="w-full rounded border border-white/15 bg-slate-800 py-2 text-xs font-semibold text-white hover:bg-slate-700"
                      >
                        Equip
                      </button>
                    ) : (
                      <button
                        onClick={() => onUnlockWeapon(w)}
                        disabled={!canAfford}
                        className={`flex w-full items-center justify-center gap-1.5 rounded py-2 text-xs font-bold ${
                          canAfford
                            ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                            : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        <KeyRound className="h-3.5 w-3.5" /> Buy · {w.unlockCost}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* === WEAPON WRAPS TAB === */}
      {subTab === 'wraps' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {SKINS.filter((sk) => !sk.battlePassExclusive && !sk.masteryExclusive).map((sk) => {
            const rarity = sk.rarity ?? 'common';
            const meta = RARITY_META[rarity];
            const unlocked = sk.unlockCost === 0 || profile.unlockedSkins.includes(sk.id);
            const equippedAll =
              profile.skins.primary === sk.id &&
              profile.skins.secondary === sk.id &&
              profile.skins.melee === sk.id &&
              profile.skins.utility === sk.id;
            const canAfford = profile.keys >= sk.unlockCost;
            return (
              <div
                key={sk.id}
                className="flex flex-col justify-between overflow-hidden rounded-lg border bg-[#111827]"
                style={{ borderColor: meta.border }}
              >
                <div>
                  <div
                    className="relative h-24 w-full border-b border-white/10"
                    style={{
                      background: `linear-gradient(135deg, ${sk.primaryHex} 0%, ${sk.secondaryHex} 55%, ${sk.accentHex} 100%)`,
                    }}
                  >
                    <span
                      className="absolute right-2 top-2 rounded px-2 py-0.5 text-[10px] font-bold uppercase"
                      style={{ backgroundColor: '#0b1120d8', color: meta.color }}
                    >
                      {meta.label}
                    </span>
                  </div>
                  <div className="p-3.5">
                    <div className="font-display text-xl font-bold text-white">{sk.name}</div>
                    <div className="mt-0.5 text-[11px] capitalize text-slate-400">
                      {sk.pattern} finish · {sk.unlockNote}
                    </div>
                  </div>
                </div>
                <div className="px-3.5 pb-3.5">
                  {equippedAll ? (
                    <div className="flex w-full items-center justify-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 py-2 text-xs font-bold text-emerald-300">
                      <Check className="h-3.5 w-3.5" /> Applied All Slots
                    </div>
                  ) : unlocked ? (
                    <button
                      onClick={() => onEquipSkinAllSlots(sk.id)}
                      className="w-full rounded border border-white/15 bg-slate-800 py-2 text-xs font-semibold text-white hover:bg-slate-700"
                    >
                      Apply to All Slots
                    </button>
                  ) : (
                    <button
                      onClick={() => onUnlockSkin(sk.id, sk.unlockCost)}
                      disabled={!canAfford}
                      className={`flex w-full items-center justify-center gap-1.5 rounded py-2 text-xs font-bold ${
                        canAfford
                          ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      <KeyRound className="h-3.5 w-3.5" /> Buy · {sk.unlockCost}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* === CHARACTER SKINS TAB === */}
      {subTab === 'characters' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {CHARACTER_SKINS.map((cs) => {
            const meta = RARITY_META[cs.rarity];
            const unlocked = cs.unlockCost === 0 || unlockedChars.includes(cs.id);
            const equipped = equippedChar === cs.id;
            const canAfford = profile.keys >= cs.unlockCost;
            return (
              <div
                key={cs.id}
                className="flex flex-col justify-between overflow-hidden rounded-lg border bg-[#111827]"
                style={{ borderColor: equipped ? '#22c55e' : meta.border }}
              >
                <div>
                  {/* Stylized Tactical Block Operator Avatar Preview */}
                  <div
                    className="relative flex h-40 items-center justify-center border-b border-white/10"
                    style={{
                      background: `radial-gradient(circle at 50% 40%, ${cs.accentHex}28, #0b1120 75%)`,
                    }}
                  >
                    <span
                      className="absolute right-2 top-2 rounded px-2 py-0.5 text-[10px] font-bold uppercase"
                      style={{ backgroundColor: '#0b1120d8', color: meta.color }}
                    >
                      {meta.label}
                    </span>

                    <div className="flex flex-col items-center">
                      {/* Head + Visor */}
                      <div
                        className="relative flex h-9 w-9 items-center justify-center rounded-sm border border-white/20"
                        style={{ backgroundColor: cs.bodyHex }}
                      >
                        <div
                          className="h-2.5 w-7 rounded-[2px]"
                          style={{
                            backgroundColor: cs.visorHex,
                            boxShadow: `0 0 10px ${cs.visorHex}`,
                          }}
                        />
                      </div>
                      {/* Torso + Shoulder Accents */}
                      <div className="mt-1 flex items-start gap-1">
                        <div className="h-10 w-3 rounded-sm" style={{ backgroundColor: cs.armorHex }} />
                        <div
                          className="relative flex h-12 w-11 flex-col items-center justify-start rounded-sm border border-white/15 pt-1.5"
                          style={{ backgroundColor: cs.bodyHex }}
                        >
                          <div
                            className="h-1.5 w-8 rounded-[1px]"
                            style={{ backgroundColor: cs.accentHex }}
                          />
                          <Shield className="mt-1.5 h-5 w-5 opacity-70" style={{ color: cs.armorHex }} />
                        </div>
                        <div className="h-10 w-3 rounded-sm" style={{ backgroundColor: cs.armorHex }} />
                      </div>
                      {/* Legs */}
                      <div className="mt-1 flex gap-1.5">
                        <div className="h-8 w-4 rounded-sm" style={{ backgroundColor: cs.armorHex }} />
                        <div className="h-8 w-4 rounded-sm" style={{ backgroundColor: cs.armorHex }} />
                      </div>
                    </div>
                  </div>

                  <div className="p-4">
                    <div className="font-display text-2xl font-bold leading-tight text-white">
                      {cs.name}
                    </div>
                    <p className="mt-1 text-xs text-slate-400">{cs.description}</p>
                  </div>
                </div>

                <div className="px-4 pb-4">
                  {equipped ? (
                    <div className="flex w-full items-center justify-center gap-1.5 rounded border border-emerald-500/40 bg-emerald-500/15 py-2 text-xs font-bold text-emerald-300">
                      <Check className="h-3.5 w-3.5" /> Equipped
                    </div>
                  ) : unlocked ? (
                    <button
                      onClick={() => onEquipCharSkin(cs.id)}
                      className="w-full rounded border border-white/15 bg-slate-800 py-2 text-xs font-semibold text-white hover:bg-slate-700"
                    >
                      Equip Skin
                    </button>
                  ) : (
                    <button
                      onClick={() => onUnlockCharSkin(cs.id, cs.unlockCost)}
                      disabled={!canAfford}
                      className={`flex w-full items-center justify-center gap-1.5 rounded py-2 text-xs font-bold ${
                        canAfford
                          ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      <KeyRound className="h-3.5 w-3.5" /> Buy · {cs.unlockCost}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* === CASE UNBOXING ROULETTE MODAL === */}
      {openingCase && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/86 p-4">
          <div className="w-full max-w-3xl overflow-hidden rounded-xl border border-white/15 bg-[#0f172a] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="font-display text-3xl font-extrabold text-white">
                  {openingCase.name}
                </h2>
                <p className="text-xs text-slate-400">
                  {spinning ? 'Spinning crate drops...' : 'Unboxing complete!'}
                </p>
              </div>
              {!spinning && (
                <button
                  onClick={closeUnboxing}
                  className="rounded border border-white/15 bg-slate-800 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
                >
                  Close
                </button>
              )}
            </div>

            {/* Roulette Viewport */}
            <div className="relative h-36 w-full overflow-hidden rounded-lg border border-white/15 bg-[#0b1120]">
              {/* Center Selector Needle */}
              <div className="pointer-events-none absolute bottom-0 left-1/2 top-0 z-20 w-[3px] -translate-x-1/2 bg-amber-400 shadow-[0_0_12px_#fbbf24]" />

              <div
                className="flex h-full items-center"
                style={{
                  gap: `${TILE_GAP}px`,
                  paddingLeft: '50%',
                  transform: `translateX(${-spinOffset}px)`,
                  transition: spinning
                    ? 'transform 3.3s cubic-bezier(0.12, 0.85, 0.18, 1)'
                    : 'none',
                }}
              >
                {rouletteStrip.map((sk, idx) => {
                  const meta = RARITY_META[sk.rarity ?? 'common'];
                  return (
                    <div
                      key={`${sk.id}-${idx}`}
                      className="flex h-28 shrink-0 flex-col justify-between overflow-hidden rounded-md border-2 bg-[#111827]"
                      style={{ width: `${TILE_W}px`, borderColor: meta.border }}
                    >
                      <div
                        className="h-16 w-full"
                        style={{
                          background: `linear-gradient(135deg, ${sk.primaryHex} 0%, ${sk.secondaryHex} 55%, ${sk.accentHex} 100%)`,
                        }}
                      />
                      <div className="px-2 py-1.5 text-center">
                        <div className="truncate text-xs font-bold text-white">{sk.name}</div>
                        <div className="text-[10px] font-semibold uppercase" style={{ color: meta.color }}>
                          {meta.label}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Reveal Banner */}
            {wonResult && (
              <div
                className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-lg border p-4"
                style={{
                  borderColor: RARITY_META[wonResult.skin.rarity ?? 'common'].border,
                  backgroundColor: RARITY_META[wonResult.skin.rarity ?? 'common'].bg,
                }}
              >
                <div>
                  <div
                    className="text-xs font-bold uppercase tracking-wider"
                    style={{ color: RARITY_META[wonResult.skin.rarity ?? 'common'].color }}
                  >
                    {RARITY_META[wonResult.skin.rarity ?? 'common'].label} Drop
                  </div>
                  <div className="font-display text-3xl font-extrabold text-white">
                    {wonResult.skin.name}
                  </div>
                  {wonResult.isDuplicate && (
                    <div className="mt-0.5 text-xs font-semibold text-amber-300">
                      Duplicate — refunded +{wonResult.refundKeys} Block Keys!
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    onClick={() => {
                      onEquipSkinAllSlots(wonResult.skin.id);
                      closeUnboxing();
                    }}
                    className="rounded-md border border-white/15 bg-slate-800 px-4 py-2 text-xs font-bold text-white hover:bg-slate-700"
                  >
                    Equip All Slots
                  </button>
                  <button
                    onClick={() => startOpenCase(wonResult.caseSpec)}
                    disabled={profile.keys < wonResult.caseSpec.cost}
                    className={`flex items-center gap-1.5 rounded-md px-5 py-2 text-xs font-extrabold ${
                      profile.keys >= wonResult.caseSpec.cost
                        ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                        : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <KeyRound className="h-3.5 w-3.5" /> Open Again ({wonResult.caseSpec.cost})
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
