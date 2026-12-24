import { useEffect, useState } from 'react';
import type { HudState } from '../game/engine';
import type { PlayerSettings, WeaponSlot } from '../shared/types';
import { getWeaponById } from '../shared/weapons';
import { SettingsPanel } from './SettingsPanel';
import { ScopeOverlay } from './ScopeOverlay';

interface MatchHudProps {
  hud: HudState;
  settings: PlayerSettings;
  onUpdateSettings: (next: PlayerSettings) => void;
  onResumeLock: () => void;
  onLeaveMatch: () => void;
  onRematch: () => void;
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
  onUpdateSettings,
  onResumeLock,
  onLeaveMatch,
  onRematch,
  connectionStatus,
}: MatchHudProps) {
  const [showScoreboard, setShowScoreboard] = useState(false);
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
        setShowScoreboard(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Tab') setShowScoreboard(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  const hitAlpha = Math.max(0, 1 - (now - hud.hitmarkerAt) / 210);
  const hurtAlpha = Math.max(0, 1 - (now - hud.hurtAt) / 360);
  const hpPct = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const slots: WeaponSlot[] = ['primary', 'secondary', 'melee', 'utility'];
  const showPauseOverlay =
    !hud.pointerLocked && hud.phase !== 'match-end' && hud.phase !== 'voting' && hud.phase !== 'weapon-pick';

  const bluePlayers = hud.players.filter((p) => p.team === 'blue');
  const redPlayers = hud.players.filter((p) => p.team === 'red');
  const ffaPlayers = hud.players.filter((p) => p.team === 'ffa').sort((a, b) => b.kills - a.kills);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none overflow-hidden">
      {/* Damage Vignette */}
      {hurtAlpha > 0 && (
        <div
          className="fixed inset-0 transition-opacity duration-75"
          style={{
            opacity: hurtAlpha * 0.65,
            boxShadow: 'inset 0 0 110px 36px rgba(239, 68, 68, 0.85)',
          }}
        />
      )}

      {/* Flash Blind Overlay */}
      {hud.blindOpacity > 0.02 && (
        <div className="fixed inset-0 bg-white" style={{ opacity: hud.blindOpacity }} />
      )}

      {/* Sniper & Marksman Scope Overlays */}
      {(hud.phase === 'playing' || hud.phase === 'sudden-death') && <ScopeOverlay hud={hud} />}

      {/* Reconnecting Banner */}
      {hud.mode !== 'practice' && connectionStatus === 'reconnecting' && (
        <div className="fixed left-1/2 top-20 -translate-x-1/2 rounded bg-amber-500/95 px-4 py-1.5 text-xs font-semibold text-slate-950">
          Connection lost — reconnecting to match...
        </div>
      )}

      {/* Top Competitive Match Bar (RIVALS-style FT5 pips + alive dots) */}
      <div className="fixed left-1/2 top-4 flex -translate-x-1/2 flex-col items-center gap-1.5">
        <div className="flex items-center overflow-hidden rounded border border-white/15 bg-[#0f172a]/92">
          <div className="flex items-center gap-3 bg-blue-600/20 px-4 py-1.5 border-r border-white/10">
            <div className="flex flex-col items-end gap-1">
              <div className="flex items-center gap-1">
                {Array.from({ length: Math.min(5, hud.roundsToWin) }).map((_, i) => (
                  <span
                    key={i}
                    className={`h-2 w-2 rounded-[2px] ${
                      i < hud.scoreBlue ? 'bg-blue-400' : 'bg-white/15'
                    }`}
                  />
                ))}
              </div>
              <div className="flex items-center gap-1 text-[10px] font-medium text-blue-300">
                <span>Blue</span>
                {bluePlayers.map((p) => (
                  <span
                    key={p.id}
                    className={`h-1.5 w-1.5 rounded-full ${p.alive ? 'bg-sky-300' : 'bg-slate-600'}`}
                  />
                ))}
              </div>
            </div>
            <span className="font-display text-3xl font-bold leading-none text-white tabular-nums">{hud.scoreBlue}</span>
          </div>

          <div className="flex flex-col items-center justify-center px-5 py-1 min-w-[100px]">
            <span
              className={`font-mono-nums text-lg font-bold leading-tight ${
                hud.suddenDeath ? 'text-red-400' : hud.timeRemainingSec <= 15 ? 'text-amber-400' : 'text-white'
              }`}
            >
              {formatClock(hud.timeRemainingSec)}
            </span>
            <span className="text-[11px] text-slate-400 whitespace-nowrap">
              {hud.suddenDeath ? 'Sudden Death' : `Round ${hud.roundNumber} · FT${hud.roundsToWin}`}
            </span>
          </div>

          <div className="flex items-center gap-3 bg-red-600/20 px-4 py-1.5 border-l border-white/10">
            <span className="font-display text-3xl font-bold leading-none text-white tabular-nums">{hud.scoreRed}</span>
            <div className="flex flex-col items-start gap-1">
              <div className="flex items-center gap-1">
                {Array.from({ length: Math.min(5, hud.roundsToWin) }).map((_, i) => (
                  <span
                    key={i}
                    className={`h-2 w-2 rounded-[2px] ${
                      i < hud.scoreRed ? 'bg-red-400' : 'bg-white/15'
                    }`}
                  />
                ))}
              </div>
              <div className="flex items-center gap-1 text-[10px] font-medium text-red-300">
                {redPlayers.map((p) => (
                  <span
                    key={p.id}
                    className={`h-1.5 w-1.5 rounded-full ${p.alive ? 'bg-rose-400' : 'bg-slate-600'}`}
                  />
                ))}
                <span>Red</span>
              </div>
            </div>
          </div>
        </div>

        {/* Kill Streak Pop Banner */}
        {hud.killStreak >= 2 && now - hud.killStreakAt < 2200 && (
          <div className="rounded border border-amber-400/60 bg-[#0f172a]/92 px-4 py-1 font-display text-sm font-extrabold tracking-wide text-amber-300">
            {hud.killStreakLabel}
          </div>
        )}
      </div>

      {/* Top-Left Map & Match Meta */}
      <div className="fixed left-5 top-4 rounded border border-white/10 bg-[#0f172a]/85 px-3 py-1.5 text-xs text-slate-300">
        <span className="font-semibold text-white">{hud.mapName}</span>
        <span className="mx-1.5 text-slate-500">·</span>
        <span className="uppercase">{hud.mode}</span>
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

      {/* Dynamic Center Crosshair (hipfire vs minimal ADS center dot) */}
      {!hud.isScoped && hud.alive && (hud.phase === 'playing' || hud.phase === 'sudden-death') && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          {hud.ads && (hud.opticType === 'holo' || hud.opticType === 'iron') ? (
            <div
              className="h-1 w-1 rounded-full opacity-60"
              style={{ backgroundColor: settings.crosshairColor }}
            />
          ) : settings.crosshairStyle === 'dot' ? (
            <div className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: settings.crosshairColor }} />
          ) : (
            <div className="relative">
              {/* Top */}
              {settings.crosshairStyle !== 't-shape' && (
                <div className="absolute left-1/2 w-[2px] h-2.5 -translate-x-1/2" style={{ bottom: `${hud.spreadPx}px`, backgroundColor: settings.crosshairColor }} />
              )}
              {/* Bottom */}
              <div className="absolute left-1/2 w-[2px] h-2.5 -translate-x-1/2" style={{ top: `${hud.spreadPx}px`, backgroundColor: settings.crosshairColor }} />
              {/* Left */}
              <div className="absolute top-1/2 h-[2px] w-2.5 -translate-y-1/2" style={{ right: `${hud.spreadPx}px`, backgroundColor: settings.crosshairColor }} />
              {/* Right */}
              <div className="absolute top-1/2 h-[2px] w-2.5 -translate-y-1/2" style={{ left: `${hud.spreadPx}px`, backgroundColor: settings.crosshairColor }} />
              <div className="h-1 w-1 rounded-full" style={{ backgroundColor: settings.crosshairColor }} />
            </div>
          )}
        </div>
      )}

      {/* Hitmarker X (visible both hipfire AND while scoped!) */}
      {hitAlpha > 0 && hud.alive && (hud.phase === 'playing' || hud.phase === 'sudden-death') && (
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

      {/* Round Countdown Banner */}
      {hud.phase === 'countdown' && (
        <div className="fixed left-1/2 top-[34%] -translate-x-1/2 text-center">
          <div className="font-display text-7xl font-extrabold tracking-tight text-white drop-shadow-lg">
            Round {hud.roundNumber}
          </div>
          <div className="mt-1 text-sm font-medium text-amber-300">
            First to {hud.roundsToWin} rounds wins
          </div>
        </div>
      )}

      {/* Round End Banner */}
      {hud.phase === 'round-end' && (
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

      {/* Bottom-Left Health & Movement Readout */}
      <div className="fixed bottom-5 left-5 flex flex-col gap-1.5">
        <div className="w-60 rounded border border-white/15 bg-[#0f172a]/90 p-3">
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
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
            <span>{hud.sliding ? 'Sliding' : hud.sprinting ? 'Sprinting' : 'WASD · Shift · C Slide'}</span>
            <span className="font-mono-nums">
              {hud.kills}K / {hud.deaths}D
            </span>
          </div>
        </div>
      </div>

      {/* Bottom-Right Ammo & 4-Slot Loadout */}
      <div className="fixed bottom-5 right-5 flex flex-col items-end gap-2">
        <div className="flex items-center gap-1.5">
          {slots.map((slot, idx) => {
            const w = getWeaponById(hud.loadout[slot]);
            const active = hud.activeSlot === slot;
            return (
              <div
                key={slot}
                className={`rounded border px-2.5 py-1 text-xs whitespace-nowrap ${
                  active
                    ? 'border-amber-400 bg-amber-500/20 text-white font-semibold'
                    : 'border-white/10 bg-[#0f172a]/85 text-slate-400'
                }`}
              >
                <span className="mr-1 font-mono-nums text-[10px] text-slate-400">{idx + 1}</span>
                {w.name.split(' ')[0]}
              </div>
            );
          })}
        </div>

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

      {/* Eliminated Spectate Notice */}
      {!hud.alive && (hud.phase === 'playing' || hud.phase === 'sudden-death') && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded border border-red-500/40 bg-[#0f172a]/92 px-8 py-4 text-center">
          <div className="font-display text-4xl font-bold text-red-400">Eliminated</div>
          <div className="mt-1 text-xs text-slate-300">Waiting for next round</div>
        </div>
      )}

      {/* Tab Scoreboard */}
      {showScoreboard && (
        <div className="fixed left-1/2 top-1/2 w-[min(680px,92vw)] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-white/15 bg-[#0f172a]/96 p-5">
          <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2">
            <span className="font-display text-2xl font-bold text-white">{hud.mapName} — Scoreboard</span>
            <span className="text-xs text-slate-400">
              {hud.mode.toUpperCase()} · Round {hud.roundNumber}
            </span>
          </div>
          {hud.mode === 'ffa' ? (
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-slate-400 border-b border-white/10">
                <tr>
                  <th className="py-1.5">Player</th>
                  <th className="py-1.5 text-right">Elims</th>
                  <th className="py-1.5 text-right">Deaths</th>
                  <th className="py-1.5 text-right">Damage</th>
                </tr>
              </thead>
              <tbody className="font-mono-nums">
                {ffaPlayers.map((p) => (
                  <tr key={p.id} className={p.id === hud.localPlayerId ? 'text-amber-300' : 'text-slate-200'}>
                    <td className="py-1.5 font-sans font-medium">{p.callsign}</td>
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

      {/* Pause / Click-to-Resume Overlay (when pointer isn't locked) */}
      {showPauseOverlay && (
        <div className="pointer-events-auto fixed inset-0 flex items-center justify-center bg-slate-950/65 p-4">
          <div className="w-full max-w-md rounded-lg border border-white/15 bg-[#0f172a] p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-3xl font-bold text-white">Match Paused</h2>
              <span className="text-xs text-slate-400">{hud.mapName}</span>
            </div>
            <p className="mt-1 text-sm text-slate-400">
              Click Resume to lock your mouse and return to combat. Press Tab in-match for the scoreboard.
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
                  onClick={onResumeLock}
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

            <div className="mt-4 border-t border-white/10 pt-3 text-xs text-slate-400 flex flex-wrap gap-x-3 gap-y-1">
              <span>WASD Move</span>
              <span>·</span>
              <span>Shift Sprint</span>
              <span>·</span>
              <span>C Slide</span>
              <span>·</span>
              <span>RMB / E Scope</span>
              <span>·</span>
              <span>Scroll / V Zoom</span>
              <span>·</span>
              <span>V / I Inspect</span>
              <span>·</span>
              <span>R Reload</span>
              <span>·</span>
              <span>1-4 / Q Switch</span>
              <span>·</span>
              <span>F Quick Melee</span>
              <span>·</span>
              <span>G Utility</span>
            </div>
          </div>
        </div>
      )}

      {/* Match Result Overlay */}
      {hud.phase === 'match-end' && (
        <div className="pointer-events-auto fixed inset-0 flex items-center justify-center bg-slate-950/80 p-4">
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
