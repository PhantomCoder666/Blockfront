import { useEffect, useState } from 'react';
import { Anchor, ChevronLeft, ChevronRight, Eye, Flag, Pause, Radio, Video } from 'lucide-react';
import type { HudState } from '../game/engine';
import { getPerkById, SCORESTREAKS } from '../shared/gunsmith';
import { getRankInfo } from '../shared/ranked';
import type { PlayerSettings, StreakId, WeaponSlot } from '../shared/types';
import { getWeaponById } from '../shared/weapons';
import { ScopeOverlay } from './ScopeOverlay';
import { SettingsPanel } from './SettingsPanel';

interface MatchHudProps {
  hud: HudState;
  settings: PlayerSettings;
  touchActive?: boolean;
  mobilePaused?: boolean;
  showScoreboardOverride?: boolean;
  onSetMobilePaused?: (paused: boolean) => void;
  onUpdateSettings: (next: PlayerSettings) => void;
  onResumeLock: () => void;
  onLeaveMatch: () => void;
  onRematch: () => void;
  onSkipKillcam?: () => void;
  onCycleSpectator?: (dir: number) => void;
  onToggleFreeCam?: () => void;
  onTriggerStreak?: (streak: StreakId) => void;
  connectionStatus?: 'connecting' | 'connected' | 'reconnecting' | 'disconnected';
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export function MatchHud({
  hud,
  settings,
  touchActive = false,
  mobilePaused = false,
  showScoreboardOverride = false,
  onSetMobilePaused,
  onUpdateSettings,
  onResumeLock,
  onLeaveMatch,
  onRematch,
  onSkipKillcam,
  onCycleSpectator,
  onToggleFreeCam,
  onTriggerStreak,
  connectionStatus,
}: MatchHudProps) {
  const [tabScoreboard, setTabScoreboard] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [now, setNow] = useState(() => performance.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(performance.now()), 50);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        e.preventDefault();
        setTabScoreboard(true);
      } else if (e.code === 'Space' && hud.killcam) {
        e.preventDefault();
        onSkipKillcam?.();
      } else if (e.code === 'KeyV' && hud.spectating) {
        onToggleFreeCam?.();
      } else if ((e.code === 'ArrowLeft' || e.code === 'BracketLeft') && hud.spectating) {
        onCycleSpectator?.(-1);
      } else if ((e.code === 'ArrowRight' || e.code === 'BracketRight') && hud.spectating) {
        onCycleSpectator?.(1);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Tab') setTabScoreboard(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [hud.killcam, hud.spectating, onCycleSpectator, onSkipKillcam, onToggleFreeCam]);

  const showScoreboard = tabScoreboard || showScoreboardOverride;
  const hitAlpha = Math.max(0, 1 - (now - hud.hitmarkerAt) / 210);
  const hurtAlpha = Math.max(0, 1 - (now - hud.hurtAt) / 360);
  const hpPct = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const slots: WeaponSlot[] = ['primary', 'secondary', 'melee', 'utility'];
  const showPauseOverlay =
    hud.phase !== 'match-end' &&
    hud.phase !== 'voting' &&
    hud.phase !== 'weapon-pick' &&
    !hud.killcam &&
    (touchActive ? mobilePaused : !hud.pointerLocked);

  const bluePlayers = hud.players.filter((p) => p.team === 'blue');
  const redPlayers = hud.players.filter((p) => p.team === 'red');
  const ffaPlayers = hud.players.filter((p) => p.team === 'ffa').sort((a, b) => (b.gunTier ?? b.kills) - (a.gunTier ?? a.kills));
  const localTeam = hud.players.find((p) => p.id === hud.localPlayerId)?.team;

  const isGunGame = hud.mode === 'gun-game';
  const isKoth = hud.mode === 'koth';
  const isFfa = hud.mode === 'ffa' || isGunGame;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none overflow-hidden">
      {/* Damage Vignette */}
      {!hud.killcam && hurtAlpha > 0 && (
        <div
          className="fixed inset-0 transition-opacity duration-75"
          style={{
            opacity: hurtAlpha * 0.65,
            boxShadow: 'inset 0 0 110px 36px rgba(239, 68, 68, 0.85)',
          }}
        />
      )}

      {/* Flash Blind Overlay */}
      {!hud.killcam && hud.blindOpacity > 0.02 && (
        <div className="fixed inset-0 bg-white" style={{ opacity: hud.blindOpacity }} />
      )}

      {/* Sniper & Marksman Scope Overlays */}
      {(hud.phase === 'playing' || hud.phase === 'sudden-death') && !hud.killcam && <ScopeOverlay hud={hud} />}

      {/* Reconnecting Banner */}
      {hud.mode !== 'practice' && connectionStatus === 'reconnecting' && (
        <div className="fixed left-1/2 top-20 -translate-x-1/2 rounded bg-amber-500/95 px-4 py-1.5 text-xs font-semibold text-slate-950">
          Connection lost — reconnecting to match...
        </div>
      )}

      {/* Top Match Scoreboard Bar */}
      <div className="fixed left-1/2 top-4 flex -translate-x-1/2 flex-col items-center gap-1.5">
        {isGunGame ? (
          <div className="flex items-center gap-4 overflow-hidden rounded border border-amber-400/35 bg-[#0f172a]/92 px-5 py-2">
            <div className="text-right">
              <div className="text-[10px] font-bold uppercase text-amber-300">Gun Game Ladder</div>
              <div className="font-mono-nums text-xl font-black text-white">
                Tier {hud.gunTier + 1} / {hud.gunMaxTier}
              </div>
            </div>
            <div className="h-8 w-px bg-white/15" />
            <div className="text-center">
              <div className="font-mono-nums text-lg font-bold text-white">{formatClock(hud.timeRemainingSec)}</div>
              <div className="text-[10px] text-slate-400">{hud.activeWeaponName}</div>
            </div>
            <div className="h-8 w-px bg-white/15" />
            <div className="text-left">
              <div className="text-[10px] text-slate-400">Leader</div>
              <div className="font-mono-nums text-sm font-bold text-sky-300">
                {ffaPlayers[0]?.callsign ?? '—'} (T{(ffaPlayers[0]?.gunTier ?? 0) + 1})
              </div>
            </div>
          </div>
        ) : (
          <div className="flex items-center overflow-hidden rounded border border-white/15 bg-[#0f172a]/92">
            <div className="flex items-center gap-3 bg-blue-600/20 px-4 py-1.5 border-r border-white/10">
              <div className="flex flex-col items-end gap-1">
                {!isKoth && hud.roundsToWin <= 10 && (
                  <div className="flex items-center gap-1">
                    {Array.from({ length: Math.min(5, hud.roundsToWin) }).map((_, i) => (
                      <span
                        key={i}
                        className={`h-2 w-2 rounded-[2px] ${i < hud.scoreBlue ? 'bg-blue-400' : 'bg-white/15'}`}
                      />
                    ))}
                  </div>
                )}
                <div className="flex items-center gap-1 text-[10px] font-medium text-blue-300">
                  <span>{isFfa ? 'You' : localTeam === 'blue' ? 'Blue (YOU)' : 'Blue'}</span>
                  {!isFfa &&
                    bluePlayers.map((p) => (
                      <span key={p.id} className={`h-1.5 w-1.5 rounded-full ${p.alive ? 'bg-sky-300' : 'bg-slate-600'}`} />
                    ))}
                </div>
              </div>
              <span className="font-display text-3xl font-bold leading-none text-white tabular-nums">{hud.scoreBlue}</span>
            </div>

            <div className="flex flex-col items-center justify-center px-5 py-1 min-w-[110px]">
              <span
                className={`font-mono-nums text-lg font-bold leading-tight ${
                  hud.suddenDeath ? 'text-red-400' : hud.timeRemainingSec <= 15 ? 'text-amber-400' : 'text-white'
                }`}
              >
                {formatClock(hud.timeRemainingSec)}
              </span>
              <span className="text-[11px] text-slate-400 whitespace-nowrap">
                {isKoth
                  ? `Hill · FT${hud.roundsToWin}`
                  : isFfa
                  ? `FFA · FT${hud.roundsToWin}`
                  : hud.suddenDeath
                  ? 'Sudden Death'
                  : `Round ${hud.roundNumber} · FT${hud.roundsToWin}`}
              </span>
            </div>

            <div className="flex items-center gap-3 bg-red-600/20 px-4 py-1.5 border-l border-white/10">
              <span className="font-display text-3xl font-bold leading-none text-white tabular-nums">{hud.scoreRed}</span>
              <div className="flex flex-col items-start gap-1">
                {!isKoth && hud.roundsToWin <= 10 && (
                  <div className="flex items-center gap-1">
                    {Array.from({ length: Math.min(5, hud.roundsToWin) }).map((_, i) => (
                      <span
                        key={i}
                        className={`h-2 w-2 rounded-[2px] ${i < hud.scoreRed ? 'bg-red-400' : 'bg-white/15'}`}
                      />
                    ))}
                  </div>
                )}
                <div className="flex items-center gap-1 text-[10px] font-medium text-red-300">
                  {!isFfa &&
                    redPlayers.map((p) => (
                      <span key={p.id} className={`h-1.5 w-1.5 rounded-full ${p.alive ? 'bg-rose-400' : 'bg-slate-600'}`} />
                    ))}
                  <span>{isFfa ? 'Leader' : localTeam === 'red' ? 'Red (YOU)' : 'Red'}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* King of the Hill Capture Indicator */}
        {isKoth && hud.kothHill && (
          <div
            className={`flex items-center gap-2 rounded border px-3.5 py-1 text-xs font-bold ${
              hud.kothHill.contested
                ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                : hud.kothHill.owner === 'blue'
                ? 'border-blue-400/60 bg-blue-500/20 text-blue-200'
                : hud.kothHill.owner === 'red'
                ? 'border-red-400/60 bg-red-500/20 text-red-200'
                : 'border-white/15 bg-[#0f172a]/90 text-slate-300'
            }`}
          >
            <Flag className="h-3.5 w-3.5" />
            <span>
              {hud.kothHill.contested
                ? 'Hill Contested'
                : hud.kothHill.owner === 'blue'
                ? 'Blue Controls Hill'
                : hud.kothHill.owner === 'red'
                ? 'Red Controls Hill'
                : 'Hill Neutral'}
            </span>
            <span className="text-slate-400">·</span>
            <span className="font-mono-nums text-[11px]">Moves in {hud.kothHill.rotatesInSec}s</span>
          </div>
        )}

        {/* Kill Streak Pop Banner */}
        {hud.killStreak >= 2 && now - hud.killStreakAt < 2200 && (
          <div className="rounded border border-amber-400/60 bg-[#0f172a]/92 px-4 py-1 font-display text-sm font-extrabold tracking-wide text-amber-300">
            {hud.killStreakLabel}
          </div>
        )}
      </div>

      {/* Top-Left Map, Tactical Minimap & Match Meta */}
      <div className="fixed left-5 top-4 flex flex-col items-start gap-2">
        <div className="flex items-center gap-2">
          <div className="rounded border border-white/10 bg-[#0f172a]/85 px-3 py-1.5 text-xs text-slate-300">
            <span className="font-semibold text-white">{hud.mapName}</span>
            <span className="mx-1.5 text-slate-500">·</span>
            <span className="uppercase">{hud.mode}</span>
          </div>
          {touchActive && (
            <button
              onClick={() => onSetMobilePaused?.(!mobilePaused)}
              aria-label="Pause Match"
              className="pointer-events-auto flex h-8 w-8 items-center justify-center rounded border border-white/15 bg-[#0f172a]/90 text-white"
            >
              <Pause className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Tactical Radar Minimap */}
        {!hud.killcam && (hud.phase === 'playing' || hud.phase === 'sudden-death' || hud.phase === 'countdown') && (() => {
          const me = hud.players.find((p) => p.id === hud.localPlayerId);
          const myX = me?.x ?? 0;
          const myZ = me?.z ?? 0;
          const yaw = me?.yaw ?? 0;
          const cosY = Math.cos(yaw);
          const sinY = Math.sin(yaw);
          const radarRange = 46;
          const radiusPx = 56;
          const sizePx = 124;
          const center = sizePx / 2;

          const toRadar = (wx: number, wz: number) => {
            const dx = wx - myX;
            const dz = wz - myZ;
            const right = dx * cosY - dz * sinY;
            const forward = -dx * sinY - dz * cosY;
            let px = (right / radarRange) * radiusPx;
            let py = -(forward / radarRange) * radiusPx;
            const d = Math.hypot(px, py);
            const clamped = d > radiusPx - 5;
            if (clamped) {
              const s = (radiusPx - 5) / d;
              px *= s;
              py *= s;
            }
            return { x: center + px, y: center + py, clamped };
          };

          const hillPt = hud.kothHill ? toRadar(hud.kothHill.x, hud.kothHill.z) : null;

          return (
            <div className="flex flex-col items-start gap-1">
              <div
                className={`relative overflow-hidden rounded-md border bg-[#0b1120]/88 ${
                  hud.uavActive ? 'border-sky-400/60' : 'border-white/15'
                }`}
                style={{ width: sizePx, height: sizePx }}
              >
                <svg width={sizePx} height={sizePx} className="block">
                  {/* Radar rings */}
                  <circle cx={center} cy={center} r={radiusPx * 0.48} fill="none" stroke="rgba(148,163,184,0.16)" strokeWidth={1} />
                  <circle cx={center} cy={center} r={radiusPx} fill="none" stroke="rgba(148,163,184,0.22)" strokeWidth={1} />
                  {/* Forward vision cone */}
                  <path
                    d={`M ${center} ${center} L ${center - 28} ${center - radiusPx} L ${center + 28} ${center - radiusPx} Z`}
                    fill={hud.uavActive ? 'rgba(56,189,248,0.14)' : 'rgba(255,255,255,0.05)'}
                  />
                  {/* KOTH Hill marker */}
                  {hillPt && (
                    <rect
                      x={hillPt.x - 4}
                      y={hillPt.y - 4}
                      width={8}
                      height={8}
                      transform={`rotate(45 ${hillPt.x} ${hillPt.y})`}
                      fill={
                        hud.kothHill?.owner === 'blue'
                          ? '#60a5fa'
                          : hud.kothHill?.owner === 'red'
                          ? '#f87171'
                          : '#fbbf24'
                      }
                      opacity={0.9}
                    />
                  )}
                  {/* Minimap blips */}
                  {hud.minimapBlips.map((b) => {
                    const pt = toRadar(b.x, b.z);
                    if (b.kind === 'turret') {
                      return (
                        <rect
                          key={b.id}
                          x={pt.x - 3}
                          y={pt.y - 3}
                          width={6}
                          height={6}
                          fill="#f59e0b"
                          stroke="#0f172a"
                          strokeWidth={1}
                        />
                      );
                    }
                    const fill = b.kind === 'ally' ? '#38bdf8' : '#ef4444';
                    return (
                      <circle
                        key={b.id}
                        cx={pt.x}
                        cy={pt.y}
                        r={pt.clamped ? 2.6 : 3.4}
                        fill={fill}
                        stroke="#0b1120"
                        strokeWidth={1}
                      />
                    );
                  })}
                  {/* Local player center chevron */}
                  <polygon
                    points={`${center},${center - 5} ${center + 4},${center + 4} ${center},${center + 2} ${center - 4},${center + 4}`}
                    fill="#34d399"
                  />
                </svg>
                {hud.uavActive && (
                  <div className="absolute bottom-1 left-1.5 flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-sky-300">
                    <Radio className="h-2.5 w-2.5" />
                    UAV
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Top-Right Kill Feed */}
      <div className="fixed right-5 top-4 flex w-72 flex-col items-end gap-1.5">
        {hud.killFeed.slice(-4).map((evt) => (
          <div
            key={evt.id}
            className="flex items-center gap-2 rounded border border-white/10 bg-[#0f172a]/88 px-3 py-1 text-xs"
          >
            <span className={evt.killerTeam === 'blue' ? 'font-semibold text-blue-400' : 'font-semibold text-red-400'}>
              {evt.killerName}
            </span>
            <span className="text-slate-400">
              {evt.headshot ? `${evt.weaponName} [HS]` : evt.weaponName}
            </span>
            <span className={evt.victimTeam === 'blue' ? 'font-semibold text-blue-300' : 'font-semibold text-red-300'}>
              {evt.victimName}
            </span>
          </div>
        ))}
      </div>

      {/* Floating Damage Numbers */}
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

      {/* Dynamic Center Crosshair */}
      {!hud.isScoped && hud.alive && !hud.killcam && (hud.phase === 'playing' || hud.phase === 'sudden-death') && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          {hud.ads && (hud.opticType === 'holo' || hud.opticType === 'iron') ? (
            <div className="h-1 w-1 rounded-full opacity-60" style={{ backgroundColor: settings.crosshairColor }} />
          ) : settings.crosshairStyle === 'dot' ? (
            <div className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: settings.crosshairColor }} />
          ) : (
            <div className="relative">
              {settings.crosshairStyle !== 't-shape' && (
                <div className="absolute left-1/2 w-[2px] h-2.5 -translate-x-1/2" style={{ bottom: `${hud.spreadPx}px`, backgroundColor: settings.crosshairColor }} />
              )}
              <div className="absolute left-1/2 w-[2px] h-2.5 -translate-x-1/2" style={{ top: `${hud.spreadPx}px`, backgroundColor: settings.crosshairColor }} />
              <div className="absolute top-1/2 h-[2px] w-2.5 -translate-y-1/2" style={{ right: `${hud.spreadPx}px`, backgroundColor: settings.crosshairColor }} />
              <div className="absolute top-1/2 h-[2px] w-2.5 -translate-y-1/2" style={{ left: `${hud.spreadPx}px`, backgroundColor: settings.crosshairColor }} />
              <div className="h-1 w-1 rounded-full" style={{ backgroundColor: settings.crosshairColor }} />
            </div>
          )}
        </div>
      )}

      {/* Hitmarker X */}
      {hitAlpha > 0 && hud.alive && !hud.killcam && (hud.phase === 'playing' || hud.phase === 'sudden-death') && (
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

      {/* Killcam / Final-Kill Replay Overlay */}
      {hud.killcam && (
        <div className="pointer-events-auto fixed bottom-24 left-1/2 flex -translate-x-1/2 items-center gap-4 rounded-lg border border-red-400/50 bg-[#0f172a]/95 px-5 py-3 shadow-2xl">
          <div className="flex items-center gap-2">
            <Video className="h-5 w-5 text-red-400" />
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-red-400">
                {hud.killcam.isFinalKill ? 'Final Kill Replay' : 'Killcam'} · {hud.killcam.remainingSec.toFixed(1)}s
              </div>
              <div className="text-sm font-bold text-white">
                {hud.killcam.killerName} <span className="font-normal text-slate-400">with</span>{' '}
                <span className="text-amber-300">{hud.killcam.weaponName}</span>
                {hud.killcam.headshot ? ' [HEADSHOT]' : ''}
              </div>
            </div>
          </div>
          <button
            onClick={onSkipKillcam}
            className="rounded border border-white/20 bg-slate-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-700 whitespace-nowrap"
          >
            Skip [Space]
          </button>
        </div>
      )}

      {/* Spectator Mode Controls Bar */}
      {hud.spectating && !hud.killcam && (
        <div className="pointer-events-auto fixed bottom-24 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-lg border border-sky-400/40 bg-[#0f172a]/92 px-4 py-2.5 shadow-xl">
          <Eye className="h-4 w-4 text-sky-400" />
          <button
            onClick={() => onCycleSpectator?.(-1)}
            aria-label="Previous Player"
            className="rounded border border-white/15 bg-slate-800 p-1 text-white hover:bg-slate-700"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="min-w-[140px] text-center">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">
              {hud.spectating.freeCam ? 'Free Camera (WASD)' : 'Spectating'}
            </div>
            <div className="text-xs font-bold text-white">{hud.spectating.targetName}</div>
          </div>
          <button
            onClick={() => onCycleSpectator?.(1)}
            aria-label="Next Player"
            className="rounded border border-white/15 bg-slate-800 p-1 text-white hover:bg-slate-700"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            onClick={onToggleFreeCam}
            className={`rounded border px-2.5 py-1 text-[11px] font-bold ${
              hud.spectating.freeCam
                ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                : 'border-white/15 bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            Free Cam [V]
          </button>
        </div>
      )}

      {/* Round Countdown Banner */}
      {hud.phase === 'countdown' && (
        <div className="fixed left-1/2 top-[34%] -translate-x-1/2 text-center">
          <div className="font-display text-7xl font-extrabold tracking-tight text-white drop-shadow-lg">
            {isGunGame ? 'Gun Game' : isKoth ? 'King of the Hill' : `Round ${hud.roundNumber}`}
          </div>
          <div className="mt-1 text-sm font-medium text-amber-300">
            {isGunGame
              ? `Eliminate opponents across ${hud.gunMaxTier} weapons`
              : isKoth
              ? `Hold the active hill to ${hud.roundsToWin} points`
              : `First to ${hud.roundsToWin} rounds wins`}
          </div>
        </div>
      )}

      {/* Round End Banner */}
      {hud.phase === 'round-end' && !hud.killcam && (
        <div className="fixed left-1/2 top-[30%] -translate-x-1/2 rounded border border-white/15 bg-[#0f172a]/92 px-10 py-5 text-center">
          <div
            className={`font-display text-5xl font-extrabold tracking-tight ${
              hud.winnerTeam === 'blue' ? 'text-blue-400' : hud.winnerTeam === 'red' ? 'text-red-400' : 'text-amber-300'
            }`}
          >
            {hud.winnerTeam === 'blue' ? 'Blue Wins the Round' : hud.winnerTeam === 'red' ? 'Red Wins the Round' : 'Round Draw'}
          </div>
          {hud.roundReason && <div className="mt-1 text-sm text-slate-300">{hud.roundReason}</div>}
        </div>
      )}

      {/* Bottom-Left Health, Movement & Grapple Readout (hidden if mobile touch joystick sits bottom-left during combat) */}
      {!touchActive && (
        <div className="fixed bottom-5 left-5 flex flex-col gap-1.5">
          {/* Active Perks Line */}
          <div className="flex items-center gap-2 rounded border border-white/10 bg-[#0f172a]/80 px-2.5 py-1 text-[10px] font-medium text-slate-300">
            <span className="text-sky-300">{getPerkById(hud.perks.mobility)?.name}</span>
            <span className="text-slate-600">·</span>
            <span className="text-amber-300">{getPerkById(hud.perks.handling)?.name}</span>
            <span className="text-slate-600">·</span>
            <span className="text-emerald-300">{getPerkById(hud.perks.survivor)?.name}</span>
          </div>

          <div className="w-64 rounded border border-white/15 bg-[#0f172a]/90 p-3">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-medium text-slate-400">Health</span>
              <span className={`font-mono-nums text-2xl font-bold leading-none ${hud.hp < 45 ? 'text-red-400' : 'text-white'}`}>
                {hud.hp}
                <span className="ml-1 text-xs font-normal text-slate-500">/{hud.maxHp}</span>
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-sm bg-slate-800">
              <div
                className={`h-full transition-all duration-100 ${hud.hp < 45 ? 'bg-red-500' : hud.hp < 90 ? 'bg-amber-400' : 'bg-emerald-500'}`}
                style={{ width: `${hpPct}%` }}
              />
            </div>

            {/* Grapple Cooldown Bar */}
            <div className="mt-2.5 flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1 font-medium text-slate-300">
                <Anchor className="h-3 w-3 text-cyan-400" />
                Grapple [X]
              </span>
              <span className={`font-mono-nums text-[10px] font-bold ${hud.grappleActive || hud.grappleCooldownPct >= 1 ? 'text-cyan-300' : 'text-slate-400'}`}>
                {hud.grappleActive ? 'TETHERED' : hud.grappleCooldownPct >= 1 ? 'READY' : `${Math.round(hud.grappleCooldownPct * 100)}%`}
              </span>
            </div>
            <div className="mt-1 h-1 w-full overflow-hidden rounded-sm bg-slate-800">
              <div
                className="h-full bg-cyan-400 transition-all duration-75"
                style={{ width: `${Math.round(hud.grappleCooldownPct * 100)}%` }}
              />
            </div>

            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
              <span className={hud.wallRunning ? 'font-bold text-cyan-300' : undefined}>
                {hud.wallRunning
                  ? 'WALL-RUN [SPACE] KICK'
                  : hud.grappleActive
                  ? 'GRAPPLING'
                  : hud.sliding
                  ? 'SLIDING'
                  : hud.sprinting
                  ? 'SPRINTING'
                  : 'WASD · C Slide · X Hook'}
              </span>
              <span className="font-mono-nums">
                {hud.kills}K / {hud.deaths}D
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Compact Mobile Top-Under-Score HP Strip */}
      {touchActive && (
        <div className="fixed left-1/2 top-20 flex w-44 -translate-x-1/2 items-center gap-2 rounded border border-white/15 bg-[#0f172a]/85 px-2.5 py-1">
          <span className="font-mono-nums text-xs font-bold text-white">{hud.hp}</span>
          <div className="h-1.5 flex-1 overflow-hidden rounded-sm bg-slate-800">
            <div
              className={`h-full ${hud.hp < 45 ? 'bg-red-500' : 'bg-emerald-500'}`}
              style={{ width: `${hpPct}%` }}
            />
          </div>
          <span className="font-mono-nums text-[10px] text-amber-300">
            {hud.ammo}/{hud.reserveAmmo < 0 ? '∞' : hud.reserveAmmo}
          </span>
        </div>
      )}

      {/* Bottom-Right Scorestreaks, Ammo & 4-Slot Loadout */}
      {!touchActive && (
        <div className="fixed bottom-5 right-5 flex flex-col items-end gap-2">
          {/* Scorestreaks Strip */}
          {!isGunGame && (
            <div className="flex items-center gap-1.5">
              {SCORESTREAKS.map((st) => {
                const cost = hud.streakCosts[st.id];
                const ready = hud.streaksReady[st.id];
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onTriggerStreak?.(st.id)}
                    disabled={!ready}
                    className={`pointer-events-auto flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] whitespace-nowrap transition-colors ${
                      ready
                        ? 'border-amber-400 bg-amber-500/25 font-bold text-amber-200 hover:bg-amber-500/35'
                        : 'border-white/10 bg-[#0f172a]/80 text-slate-400'
                    }`}
                  >
                    <span className="font-mono-nums text-[10px]" style={{ color: ready ? st.accentHex : '#94a3b8' }}>
                      [{st.keyHint}]
                    </span>
                    <span>{st.shortName}</span>
                    {!ready && (
                      <span className="font-mono-nums text-[10px] text-slate-500">
                        {Math.min(hud.streakKills, cost)}/{cost}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {!isGunGame && (
            <div className="flex items-center gap-1.5">
              {slots.map((slot, idx) => {
                const w = getWeaponById(hud.loadout[slot]);
                const active = hud.activeSlot === slot;
                return (
                  <div
                    key={slot}
                    className={`rounded border px-2.5 py-1 text-xs whitespace-nowrap ${
                      active
                        ? 'border-amber-400 bg-amber-500/20 font-semibold text-white'
                        : 'border-white/10 bg-[#0f172a]/85 text-slate-400'
                    }`}
                  >
                    <span className="mr-1 font-mono-nums text-[10px] text-slate-400">{idx + 1}</span>
                    {w.name.split(' ')[0]}
                  </div>
                );
              })}
            </div>
          )}

          <div className="min-w-[210px] rounded border border-white/15 bg-[#0f172a]/90 px-4 py-2.5 text-right">
            <div className="text-xs font-medium text-amber-400">{hud.activeWeaponName}</div>
            {hud.activeSlot === 'melee' ? (
              <div className="font-mono-nums text-2xl font-bold text-slate-200">Ready</div>
            ) : (
              <div className="flex items-baseline justify-end gap-1.5">
                <span className={`font-mono-nums text-4xl font-bold leading-none ${hud.ammo === 0 ? 'text-red-400' : 'text-white'}`}>
                  {hud.ammo}
                </span>
                <span className="font-mono-nums text-sm text-slate-400">
                  / {hud.reserveAmmo < 0 ? '∞' : hud.reserveAmmo}
                </span>
              </div>
            )}
            {hud.reloading && (
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-sm bg-slate-800">
                <div className="h-full bg-amber-400" style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }} />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab Scoreboard */}
      {showScoreboard && (
        <div className="fixed left-1/2 top-1/2 z-30 w-[min(680px,92vw)] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-white/15 bg-[#0f172a]/96 p-5">
          <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2">
            <span className="font-display text-2xl font-bold text-white">{hud.mapName} — Scoreboard</span>
            <span className="text-xs text-slate-400">
              {hud.mode.toUpperCase()} · Round {hud.roundNumber}
            </span>
          </div>
          {isFfa ? (
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-slate-400 border-b border-white/10">
                <tr>
                  <th className="py-1.5">Player</th>
                  {isGunGame && <th className="py-1.5 text-right">Tier</th>}
                  <th className="py-1.5 text-right">Elims</th>
                  <th className="py-1.5 text-right">Deaths</th>
                  <th className="py-1.5 text-right">Damage</th>
                </tr>
              </thead>
              <tbody className="font-mono-nums">
                {ffaPlayers.map((p) => (
                  <tr key={p.id} className={p.id === hud.localPlayerId ? 'text-amber-300' : 'text-slate-200'}>
                    <td className="py-1.5 font-sans font-medium">{p.callsign}</td>
                    {isGunGame && <td className="py-1.5 text-right">T{(p.gunTier ?? 0) + 1}</td>}
                    <td className="py-1.5 text-right">{p.kills}</td>
                    <td className="py-1.5 text-right">{p.deaths}</td>
                    <td className="py-1.5 text-right">{p.damage}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {[{ label: 'Blue Team', list: bluePlayers, cls: 'text-blue-400' }, { label: 'Red Team', list: redPlayers, cls: 'text-red-400' }].map((team) => (
                <div key={team.label}>
                  <div className={`mb-1.5 text-xs font-semibold ${team.cls}`}>{team.label}</div>
                  <table className="w-full text-left text-xs">
                    <thead className="text-slate-400 border-b border-white/10">
                      <tr>
                        <th className="py-1">Player</th>
                        <th className="py-1 text-right">K</th>
                        <th className="py-1 text-right">D</th>
                        <th className="py-1 text-right">DMG</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono-nums">
                      {team.list.map((p) => (
                        <tr key={p.id} className={p.id === hud.localPlayerId ? 'text-amber-300' : 'text-slate-200'}>
                          <td className="py-1 font-sans">{p.callsign} {p.isBot ? '(Bot)' : ''}</td>
                          <td className="py-1 text-right">{p.kills}</td>
                          <td className="py-1 text-right">{p.deaths}</td>
                          <td className="py-1 text-right">{p.damage}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Pause Overlay */}
      {showPauseOverlay && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-950/65 p-4">
          <div className="w-full max-w-md rounded-lg border border-white/15 bg-[#0f172a] p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-3xl font-bold text-white">Match Paused</h2>
              <span className="text-xs text-slate-400">{hud.mapName}</span>
            </div>
            <p className="mt-1 text-sm text-slate-400">
              {touchActive
                ? 'Adjust touch or auto-fire settings below, or tap Resume to return to combat.'
                : 'Click Resume to lock your mouse and return to combat. Press Tab in-match for the scoreboard.'}
            </p>

            {showSettings ? (
              <div className="mt-4">
                <SettingsPanel settings={settings} onChange={onUpdateSettings} />
                <button
                  onClick={() => setShowSettings(false)}
                  className="mt-4 w-full rounded bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
                >
                  Back
                </button>
              </div>
            ) : (
              <div className="mt-5 flex flex-col gap-2.5">
                <button
                  onClick={() => {
                    onSetMobilePaused?.(false);
                    if (!touchActive) onResumeLock();
                  }}
                  className="w-full rounded bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400"
                >
                  Resume Match
                </button>
                <button
                  onClick={() => setShowSettings(true)}
                  className="w-full rounded border border-white/15 bg-slate-800/80 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
                >
                  Controls & Settings
                </button>
                <button
                  onClick={onLeaveMatch}
                  className="w-full rounded border border-red-500/35 bg-red-950/40 px-4 py-2 text-sm font-medium text-red-300 hover:bg-red-900/50"
                >
                  Leave Match
                </button>
              </div>
            )}

            {!touchActive && (
              <div className="mt-4 flex flex-wrap gap-x-3 gap-y-1 border-t border-white/10 pt-3 text-xs text-slate-400">
                <span>WASD Move</span>
                <span>·</span>
                <span>Shift Sprint</span>
                <span>·</span>
                <span>C Slide</span>
                <span>·</span>
                <span>X Grapple Hook</span>
                <span>·</span>
                <span>Wall-Run + Space Kick</span>
                <span>·</span>
                <span>RMB / E Scope</span>
                <span>·</span>
                <span>Scroll / V Zoom</span>
                <span>·</span>
                <span>R Reload</span>
                <span>·</span>
                <span>1-4 Switch</span>
                <span>·</span>
                <span>5/6/7 Streaks</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Match Result Overlay */}
      {hud.phase === 'match-end' && !hud.killcam && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-950/80 p-4">
          <div className="w-full max-w-lg rounded-lg border border-white/15 bg-[#0f172a] p-7 text-center">
            <div className="text-xs font-medium text-slate-400">
              {hud.mode.toUpperCase()} · {hud.mapName}
            </div>
            <h2
              className={`mt-1 font-display text-6xl font-extrabold tracking-tight ${
                hud.practiceResult?.result === 'win' || hud.winnerTeam === 'blue'
                  ? 'text-emerald-400'
                  : hud.practiceResult?.result === 'draw'
                  ? 'text-amber-300'
                  : 'text-red-400'
              }`}
            >
              {hud.practiceResult?.result === 'win'
                ? 'Victory'
                : hud.practiceResult?.result === 'draw'
                ? 'Draw'
                : 'Defeat'}
            </h2>
            <div className="mt-2 font-mono-nums text-3xl font-bold text-white">
              {hud.scoreBlue} — {hud.scoreRed}
            </div>

            {/* Ranked MMR Change */}
            {hud.practiceResult && typeof hud.practiceResult.mmrDelta === 'number' && (
              <div className="mt-3 inline-flex items-center gap-2 rounded border border-white/15 bg-[#111827] px-4 py-1.5 font-mono-nums text-sm">
                <span className={hud.practiceResult.mmrDelta >= 0 ? 'font-bold text-emerald-400' : 'font-bold text-red-400'}>
                  {hud.practiceResult.mmrDelta >= 0 ? `+${hud.practiceResult.mmrDelta}` : hud.practiceResult.mmrDelta} MMR
                </span>
                {typeof hud.practiceResult.newMmr === 'number' && (
                  <>
                    <span className="text-slate-500">→</span>
                    <span className="font-bold text-white">{hud.practiceResult.newMmr}</span>
                    <span className="font-sans text-xs font-bold" style={{ color: getRankInfo(hud.practiceResult.newMmr).color }}>
                      ({getRankInfo(hud.practiceResult.newMmr).label})
                    </span>
                  </>
                )}
              </div>
            )}

            <div className="mt-5 grid grid-cols-4 gap-3 border-y border-white/10 py-4 text-center">
              <div>
                <div className="font-mono-nums text-xl font-bold text-white">{hud.kills}</div>
                <div className="text-xs text-slate-400">Elims</div>
              </div>
              <div>
                <div className="font-mono-nums text-xl font-bold text-white">{hud.deaths}</div>
                <div className="text-xs text-slate-400">Deaths</div>
              </div>
              <div>
                <div className="font-mono-nums text-xl font-bold text-amber-300">{hud.headshots}</div>
                <div className="text-xs text-slate-400">Headshots</div>
              </div>
              <div>
                <div className="font-mono-nums text-xl font-bold text-white">{hud.damageDealt}</div>
                <div className="text-xs text-slate-400">Damage</div>
              </div>
            </div>

            {hud.practiceResult && (
              <div className="mt-4 flex items-center justify-center gap-6 text-sm">
                <span className="text-emerald-300 font-mono-nums font-semibold">+{hud.practiceResult.xpEarned} XP</span>
                <span className="text-amber-300 font-mono-nums font-semibold">+{hud.practiceResult.keysEarned} Block Keys</span>
              </div>
            )}

            <div className="mt-6 flex items-center justify-center gap-3">
              <button
                onClick={onRematch}
                className="rounded bg-amber-500 px-6 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
              >
                Play Again
              </button>
              <button
                onClick={onLeaveMatch}
                className="rounded border border-white/15 bg-slate-800 px-6 py-2.5 text-sm font-medium text-white hover:bg-slate-700 whitespace-nowrap"
              >
                Return to Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
