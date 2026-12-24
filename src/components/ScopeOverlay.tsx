import type { HudState } from '../game/engine';

interface ScopeOverlayProps {
  hud: HudState;
}

export function ScopeOverlay({ hud }: ScopeOverlayProps) {
  if (!hud.isScoped || !hud.alive) return null;

  if (hud.opticType === 'sniper') {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
          <defs>
            <radialGradient id="bfScopeVignette" cx="50%" cy="50%" r="50%">
              <stop offset="68%" stopColor="rgba(2,6,23,0)" />
              <stop offset="93%" stopColor="rgba(2,6,23,0.45)" />
              <stop offset="100%" stopColor="rgba(2,6,23,0.96)" />
            </radialGradient>
          </defs>
          <path
            fill="#020617"
            fillRule="evenodd"
            d="M0 0 H1920 V1080 H0 Z M960 540 m-370 0 a370 370 0 1 0 740 0 a370 370 0 1 0 -740 0 Z"
          />
          <circle cx="960" cy="540" r="370" fill="url(#bfScopeVignette)" />
          <circle cx="960" cy="540" r="374" fill="none" stroke="#1e293b" strokeWidth="14" />
          <circle cx="960" cy="540" r="367" fill="none" stroke="rgba(148,163,184,0.45)" strokeWidth="1.5" />
          <line x1="590" y1="540" x2="1330" y2="540" stroke="rgba(226,232,240,0.78)" strokeWidth="1.2" />
          <line x1="960" y1="170" x2="960" y2="910" stroke="rgba(226,232,240,0.78)" strokeWidth="1.2" />
          <line x1="590" y1="540" x2="770" y2="540" stroke="#020617" strokeWidth="5.5" />
          <line x1="1150" y1="540" x2="1330" y2="540" stroke="#020617" strokeWidth="5.5" />
          <line x1="960" y1="730" x2="960" y2="910" stroke="#020617" strokeWidth="5.5" />
          <line x1="960" y1="170" x2="960" y2="350" stroke="#020617" strokeWidth="3.5" />
          {[-240, -180, -120, -60, 60, 120, 180, 240].map((offset) => (
            <g key={`h-${offset}`}>
              <line
                x1={960 + offset}
                y1={Math.abs(offset) === 120 || Math.abs(offset) === 240 ? 528 : 533}
                x2={960 + offset}
                y2={Math.abs(offset) === 120 || Math.abs(offset) === 240 ? 552 : 547}
                stroke="rgba(226,232,240,0.85)"
                strokeWidth="1.4"
              />
              <circle cx={960 + offset} cy={540} r="2.2" fill="#0f172a" stroke="rgba(226,232,240,0.75)" strokeWidth="0.9" />
            </g>
          ))}
          {[60, 120, 180, 240].map((offset) => (
            <g key={`v-${offset}`}>
              <line
                x1={offset === 120 || offset === 240 ? 946 : 952}
                y1={540 + offset}
                x2={offset === 120 || offset === 240 ? 974 : 968}
                y2={540 + offset}
                stroke="rgba(226,232,240,0.85)"
                strokeWidth="1.4"
              />
              <line
                x1={offset === 120 || offset === 240 ? 950 : 954}
                y1={540 - offset}
                x2={offset === 120 || offset === 240 ? 970 : 966}
                y2={540 - offset}
                stroke="rgba(226,232,240,0.65)"
                strokeWidth="1.2"
              />
            </g>
          ))}
          <circle cx="960" cy="540" r="3" fill="#ef4444" />
          <circle cx="960" cy="540" r="6" fill="none" stroke="rgba(239,68,68,0.45)" strokeWidth="1" />
        </svg>

        <div className="fixed bottom-[16vh] left-1/2 flex -translate-x-1/2 items-center gap-3 font-mono-nums text-xs text-slate-300/90">
          <span className="font-bold text-amber-300">{hud.scopeZoom.toFixed(1)}×</span>
          {hud.canCycleZoom && <span className="text-slate-400">Scroll / V Zoom</span>}
        </div>
      </div>
    );
  }

  if (hud.opticType === 'acog') {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div
          className="relative h-[46vh] w-[46vh] rounded-full border-[14px] border-slate-950/95"
          style={{ boxShadow: '0 0 0 1px rgba(148,163,184,0.3), inset 0 0 42px rgba(2,6,23,0.65)' }}
        >
          <svg className="h-full w-full" viewBox="0 0 300 300">
            <line x1="20" y1="150" x2="128" y2="150" stroke="rgba(226,232,240,0.75)" strokeWidth="1.5" />
            <line x1="172" y1="150" x2="280" y2="150" stroke="rgba(226,232,240,0.75)" strokeWidth="1.5" />
            <line x1="150" y1="168" x2="150" y2="270" stroke="rgba(226,232,240,0.75)" strokeWidth="1.5" />
            {[186, 210, 234].map((y) => (
              <line key={y} x1="142" y1={y} x2="158" y2={y} stroke="rgba(226,232,240,0.7)" strokeWidth="1.2" />
            ))}
            <polyline points="142,158 150,149 158,158" fill="none" stroke="#22c55e" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="150" cy="150" r="1.8" fill="#4ade80" />
          </svg>
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 font-mono-nums text-[11px] font-semibold text-emerald-300/90">
            {hud.scopeZoom.toFixed(1)}×
          </div>
        </div>
      </div>
    );
  }

  return null;
}
