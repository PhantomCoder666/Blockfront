import type { PlayerSettings } from '../shared/types';

interface SettingsPanelProps {
  settings: PlayerSettings;
  onChange: (next: PlayerSettings) => void;
}

const CROSSHAIR_COLORS = ['#22c55e', '#f59e0b', '#38bdf8', '#ef4444', '#ffffff'];

export function SettingsPanel({ settings, onChange }: SettingsPanelProps) {
  const update = <K extends keyof PlayerSettings>(key: K, val: PlayerSettings[K]) => {
    onChange({ ...settings, [key]: val });
  };

  return (
    <div className="space-y-4 text-left text-xs text-slate-300">
      <div>
        <div className="mb-1 flex justify-between">
          <span>Mouse Sensitivity</span>
          <span className="font-mono-nums text-white">{settings.sensitivity.toFixed(2)}×</span>
        </div>
        <input
          type="range"
          min={0.2}
          max={2.6}
          step={0.05}
          value={settings.sensitivity}
          onChange={(e) => update('sensitivity', Number(e.target.value))}
          className="w-full accent-amber-500"
        />
      </div>

      <div>
        <div className="mb-1 flex justify-between">
          <span>Field of View (FOV)</span>
          <span className="font-mono-nums text-white">{settings.fov}°</span>
        </div>
        <input
          type="range"
          min={65}
          max={100}
          step={1}
          value={settings.fov}
          onChange={(e) => update('fov', Number(e.target.value))}
          className="w-full accent-amber-500"
        />
      </div>

      <div>
        <div className="mb-1 flex justify-between">
          <span>Audio Volume</span>
          <span className="font-mono-nums text-white">{Math.round(settings.volume * 100)}%</span>
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={settings.volume}
          onChange={(e) => update('volume', Number(e.target.value))}
          className="w-full accent-amber-500"
        />
      </div>

      <div>
        <div className="mb-1.5">Crosshair Style</div>
        <div className="grid grid-cols-3 gap-1.5">
          {(['cross', 't-shape', 'dot'] as const).map((style) => (
            <button
              key={style}
              type="button"
              onClick={() => update('crosshairStyle', style)}
              className={`rounded border px-2 py-1.5 text-xs font-medium capitalize ${
                settings.crosshairStyle === style
                  ? 'border-amber-400 bg-amber-500/20 text-white'
                  : 'border-white/10 bg-[#111827] text-slate-400 hover:text-white'
              }`}
            >
              {style}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between">
        <span>Crosshair Color</span>
        <div className="flex items-center gap-2">
          {CROSSHAIR_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Select crosshair color ${c}`}
              onClick={() => update('crosshairColor', c)}
              className={`h-5 w-5 rounded-sm border ${settings.crosshairColor === c ? 'border-white scale-110' : 'border-white/20'}`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </div>

      <label className="flex items-center justify-between cursor-pointer pt-1">
        <span>Show Floating Damage Numbers</span>
        <input
          type="checkbox"
          checked={settings.showDamageNumbers}
          onChange={(e) => update('showDamageNumbers', e.target.checked)}
          className="h-4 w-4 accent-amber-500"
        />
      </label>

      <label className="flex items-center justify-between cursor-pointer">
        <span>Invert Vertical Look (Y-Axis)</span>
        <input
          type="checkbox"
          checked={settings.invertY}
          onChange={(e) => update('invertY', e.target.checked)}
          className="h-4 w-4 accent-amber-500"
        />
      </label>

      <div className="border-t border-white/10 pt-3">
        <div className="mb-1.5">Mobile Touch Controls</div>
        <div className="grid grid-cols-3 gap-1.5">
          {(['auto', 'on', 'off'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => update('touchControls', mode)}
              className={`rounded border px-2 py-1.5 text-xs font-medium uppercase whitespace-nowrap shrink-0 ${
                (settings.touchControls ?? 'auto') === mode
                  ? 'border-amber-400 bg-amber-500/20 text-white'
                  : 'border-white/10 bg-[#111827] text-slate-400 hover:text-white'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between">
          <span>Touchpad Aim Assist</span>
          <span className="text-[11px] text-slate-400">
            {(settings.aimAssist ?? 'auto') === 'auto'
              ? 'Touch Only'
              : settings.aimAssist === 'on'
              ? 'Trackpad + Touch'
              : 'Off'}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {([
            { mode: 'auto', label: 'Touch' },
            { mode: 'on', label: 'All' },
            { mode: 'off', label: 'Off' },
          ] as const).map(({ mode, label }) => (
            <button
              key={mode}
              type="button"
              onClick={() => update('aimAssist', mode)}
              className={`rounded border px-2 py-1.5 text-xs font-medium uppercase whitespace-nowrap shrink-0 ${
                (settings.aimAssist ?? 'auto') === mode
                  ? 'border-amber-400 bg-amber-500/20 text-white'
                  : 'border-white/10 bg-[#111827] text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="mt-1 text-[11px] text-slate-400">
          Touch only assists the on-screen touch pad; choose All for laptop trackpads.
        </p>
      </div>

      <label className="flex items-center justify-between cursor-pointer">
        <span>Auto-Fire When Crosshair Locks Target</span>
        <input
          type="checkbox"
          checked={Boolean(settings.autoFire)}
          onChange={(e) => update('autoFire', e.target.checked)}
          className="h-4 w-4 accent-amber-500"
        />
      </label>
    </div>
  );
}
