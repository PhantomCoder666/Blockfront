import { useRef, useState } from 'react';
import { Anchor, Crosshair, Menu, RotateCw, Swords, Target } from 'lucide-react';
import type { BlockfrontEngine, HudState } from '../game/engine';
import { SCORESTREAKS } from '../shared/gunsmith';

interface MobileTouchHudProps {
  engine: BlockfrontEngine | null;
  hud: HudState;
  autoFire: boolean;
  onOpenPause: () => void;
  onToggleScoreboard?: () => void;
}

const STICK_RADIUS = 48;

export function MobileTouchHud({
  engine,
  hud,
  autoFire,
  onOpenPause,
  onToggleScoreboard,
}: MobileTouchHudProps) {
  const movePtrId = useRef<number | null>(null);
  const moveOrigin = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lookPtrId = useRef<number | null>(null);
  const lastLook = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const [stickState, setStickState] = useState<{
    active: boolean;
    cx: number;
    cy: number;
    dx: number;
    dy: number;
  }>({ active: false, cx: 0, cy: 0, dx: 0, dy: 0 });

  const [adsHeld, setAdsHeld] = useState(false);

  const onMoveZoneDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (movePtrId.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    movePtrId.current = e.pointerId;
    moveOrigin.current = { x: e.clientX, y: e.clientY };
    setStickState({ active: true, cx: e.clientX, cy: e.clientY, dx: 0, dy: 0 });
    engine?.setTouchInput(0, 0, false);
  };

  const onMoveZoneMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (movePtrId.current !== e.pointerId) return;
    let dx = e.clientX - moveOrigin.current.x;
    let dy = e.clientY - moveOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    if (dist > STICK_RADIUS) {
      dx = (dx / dist) * STICK_RADIUS;
      dy = (dy / dist) * STICK_RADIUS;
    }
    setStickState((prev) => ({ ...prev, dx, dy }));
    const normX = dx / STICK_RADIUS;
    const normY = -dy / STICK_RADIUS;
    const sprint = normY > 0.78 && Math.abs(normX) < 0.55;
    engine?.setTouchInput(normX, normY, sprint);
  };

  const onMoveZoneUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (movePtrId.current !== e.pointerId) return;
    movePtrId.current = null;
    setStickState({ active: false, cx: 0, cy: 0, dx: 0, dy: 0 });
    engine?.setTouchInput(0, 0, false);
  };

  const onLookZoneDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPtrId.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    lookPtrId.current = e.pointerId;
    lastLook.current = { x: e.clientX, y: e.clientY };
  };

  const onLookZoneMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPtrId.current !== e.pointerId) return;
    const dx = e.clientX - lastLook.current.x;
    const dy = e.clientY - lastLook.current.y;
    lastLook.current = { x: e.clientX, y: e.clientY };
    engine?.addTouchLook(dx, dy);
  };

  const onLookZoneUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPtrId.current !== e.pointerId) return;
    lookPtrId.current = null;
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-25 select-none touch-none">
      {/* Left-Half Virtual Movement Stick Pad */}
      <div
        onPointerDown={onMoveZoneDown}
        onPointerMove={onMoveZoneMove}
        onPointerUp={onMoveZoneUp}
        onPointerCancel={onMoveZoneUp}
        className="pointer-events-auto fixed bottom-0 left-0 top-16 w-1/2 touch-none"
      />

      {/* Right-Half Camera Look Pad */}
      <div
        onPointerDown={onLookZoneDown}
        onPointerMove={onLookZoneMove}
        onPointerUp={onLookZoneUp}
        onPointerCancel={onLookZoneUp}
        className="pointer-events-auto fixed bottom-0 right-0 top-16 w-1/2 touch-none"
      />

      {/* Joystick Visual */}
      {stickState.active ? (
        <div
          className="pointer-events-none fixed -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/30 bg-slate-950/35"
          style={{
            left: stickState.cx,
            top: stickState.cy,
            width: STICK_RADIUS * 2,
            height: STICK_RADIUS * 2,
          }}
        >
          <div
            className="absolute left-1/2 top-1/2 h-11 w-11 -translate-x-1/2 -translate-y-1/2 rounded-full border border-amber-300 bg-amber-400/75 shadow-lg"
            style={{
              transform: `translate(calc(-50% + ${stickState.dx}px), calc(-50% + ${stickState.dy}px))`,
            }}
          />
        </div>
      ) : (
        <div className="pointer-events-none fixed bottom-24 left-12 flex h-24 w-24 items-center justify-center rounded-full border border-white/20 bg-slate-950/25">
          <div className="h-10 w-10 rounded-full border border-white/35 bg-white/15" />
        </div>
      )}

      {/* Top Quick Utility Controls (Pause & Scoreboard) */}
      <div
        className={`pointer-events-auto fixed flex gap-1.5 ${
          hud.inHub
            ? 'left-4 top-16 flex-row items-center'
            : 'left-[154px] top-[62px] flex-col items-start'
        }`}
      >
        <button
          onClick={onOpenPause}
          className="flex h-10 items-center gap-1.5 rounded-md border border-white/20 bg-[#0f172a]/88 px-3 text-xs font-bold text-white active:scale-95"
        >
          <Menu className="h-3.5 w-3.5 text-amber-400" />
          Menu
        </button>
        {!hud.inHub && onToggleScoreboard && (
          <button
            onClick={onToggleScoreboard}
            className="flex h-10 items-center rounded-md border border-white/20 bg-[#0f172a]/88 px-3 text-xs font-semibold text-slate-200 active:scale-95"
          >
            Scores
          </button>
        )}
        {autoFire && (
          <span className="rounded border border-emerald-400/40 bg-emerald-950/75 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
            AUTO-FIRE ON
          </span>
        )}
      </div>

      {/* Interactive Hub Prompt Tap Button */}
      {hud.inHub && hud.hubPrompt && (
        <button
          onClick={() => engine?.triggerVirtualInteract()}
          className="pointer-events-auto fixed bottom-36 left-1/2 -translate-x-1/2 rounded-lg border-2 border-amber-400 bg-[#0f172a]/95 px-6 py-3 text-sm font-black text-white shadow-xl active:scale-95"
        >
          Tap to {hud.hubPrompt.label}
        </button>
      )}

      {/* Clickable Loadout Quick Switcher (top-bottom center) */}
      {hud.mode !== 'gun-game' && (
        <div className="pointer-events-auto fixed bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1.5">
          {([0, 1, 2, 3] as const).map((idx) => {
            const labels = ['1', '2', '3', '4'];
            const active =
              (idx === 0 && hud.activeSlot === 'primary') ||
              (idx === 1 && hud.activeSlot === 'secondary') ||
              (idx === 2 && hud.activeSlot === 'melee') ||
              (idx === 3 && hud.activeSlot === 'utility');
            return (
              <button
                key={idx}
                onClick={() => engine?.equipSlotIndex(idx)}
                className={`flex h-11 w-11 items-center justify-center rounded-md border font-mono-nums text-sm font-bold active:scale-95 ${
                  active
                    ? 'border-amber-400 bg-amber-500 text-slate-950'
                    : 'border-white/15 bg-[#0f172a]/85 text-slate-300'
                }`}
              >
                {labels[idx]}
              </button>
            );
          })}
        </div>
      )}

      {/* Clickable Ready Scorestreaks (Top-Right Below Killfeed) */}
      {!hud.inHub && (hud.streaksReady.uav || hud.streaksReady.turret || hud.streaksReady.orbital) && (
        <div className="pointer-events-auto fixed right-4 top-28 flex flex-col items-end gap-1.5">
          {SCORESTREAKS.filter((st) => hud.streaksReady[st.id]).map((st) => (
            <button
              key={st.id}
              onClick={() => engine?.triggerStreak(st.id)}
              className="rounded border border-amber-400 bg-amber-500/90 px-3 py-1.5 text-xs font-black text-slate-950 shadow-lg active:scale-95"
            >
              DEPLOY {st.shortName.toUpperCase()}
            </button>
          ))}
        </div>
      )}

      {/* Right-Side Combat Action Cluster (min 44px touch targets) */}
      <div className="pointer-events-auto fixed bottom-24 right-5 flex flex-col items-end gap-3">
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => engine?.triggerGrapple()}
            aria-label="Grapple Hook"
            className={`flex h-12 w-12 items-center justify-center rounded-full border active:scale-95 ${
              hud.grappleActive || hud.grappleCooldownPct >= 1
                ? 'border-cyan-400 bg-cyan-500/25 text-cyan-200'
                : 'border-white/15 bg-[#0f172a]/85 text-slate-500'
            }`}
          >
            <Anchor className="h-5 w-5" />
          </button>
          <button
            onClick={() => engine?.triggerVirtualReload()}
            aria-label="Reload"
            className="flex h-12 w-12 items-center justify-center rounded-full border border-white/25 bg-[#0f172a]/85 text-white active:scale-95"
          >
            <RotateCw className="h-5 w-5" />
          </button>
          <button
            onClick={() => {
              const next = !adsHeld;
              setAdsHeld(next);
              engine?.setVirtualAds(next);
            }}
            aria-label="Aim Down Sights"
            className={`flex h-13 w-13 items-center justify-center rounded-full border text-xs font-bold active:scale-95 ${
              adsHeld || hud.ads
                ? 'border-amber-400 bg-amber-500 text-slate-950'
                : 'border-white/25 bg-[#0f172a]/85 text-white'
            }`}
          >
            <Target className="h-5 w-5" />
          </button>
          <button
            onClick={() => engine?.triggerVirtualQuickMelee()}
            aria-label="Quick Melee"
            className="flex h-12 w-12 items-center justify-center rounded-full border border-white/25 bg-[#0f172a]/85 text-white active:scale-95"
          >
            <Swords className="h-5 w-5" />
          </button>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex flex-col gap-2">
            <button
              onClick={() => engine?.triggerVirtualJump()}
              className="flex h-12 w-16 items-center justify-center rounded-lg border border-white/25 bg-[#0f172a]/85 text-xs font-bold text-white active:scale-95"
            >
              JUMP
            </button>
            <button
              onClick={() => engine?.triggerVirtualCrouchSlide()}
              className="flex h-11 w-16 items-center justify-center rounded-lg border border-white/25 bg-[#0f172a]/85 text-xs font-bold text-slate-200 active:scale-95"
            >
              SLIDE
            </button>
          </div>

          <button
            onPointerDown={(e) => {
              e.stopPropagation();
              engine?.setVirtualFire(true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              engine?.setVirtualFire(false);
            }}
            onPointerCancel={() => engine?.setVirtualFire(false)}
            onPointerLeave={() => engine?.setVirtualFire(false)}
            aria-label="Fire Weapon"
            className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-amber-300 bg-amber-500/90 text-slate-950 shadow-xl active:scale-95"
          >
            <Crosshair className="h-8 w-8" />
          </button>
        </div>
      </div>
    </div>
  );
}
