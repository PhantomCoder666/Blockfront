import { ARENAS } from '../shared/maps';

interface MapsViewProps {
  activePreviewMapId: string;
  onPreviewMap: (mapId: string) => void;
  onPracticeMap: (mapId: string) => void;
}

export function MapsView({ activePreviewMapId, onPreviewMap, onPracticeMap }: MapsViewProps) {
  return (
    <div className="mx-auto flex h-full max-w-[1200px] flex-col gap-6 overflow-y-auto px-6 py-8 bf-scrollbar">
      <div className="border-b border-white/10 pb-4">
        <h1 className="font-display text-4xl font-extrabold text-white">Arenas & Maps</h1>
        <p className="mt-1 text-sm text-slate-400">
          5 compact arenas built for intense 1v1 and 2v2 duels, plus 2 large tactical compounds for TDM and Free-For-All.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {ARENAS.map((arena) => {
          const isPreview = activePreviewMapId === arena.id;
          return (
            <div
              key={arena.id}
              className={`flex flex-col justify-between rounded-lg border bg-[#111827] overflow-hidden transition-colors ${
                isPreview ? 'border-amber-400' : 'border-white/10'
              }`}
            >
              <div>
                <div
                  className="h-32 w-full border-b border-white/10 relative"
                  style={{
                    background: `linear-gradient(155deg, ${arena.skyTop} 0%, ${arena.skyHorizon} 55%, ${arena.groundColor} 100%)`,
                  }}
                >
                  <div className="absolute bottom-3 left-4 text-xs font-semibold text-white drop-shadow">
                    {arena.sizeClass === 'large' ? 'Large Map' : 'Compact Duel Arena'} · {arena.halfW * 2}m × {arena.halfD * 2}m
                  </div>
                </div>
                <div className="p-5">
                  <h2 className="font-display text-2xl font-bold text-white">{arena.name}</h2>
                  <p className="mt-1 text-xs text-slate-400">{arena.tagline}</p>
                  <div className="mt-2.5 text-xs text-slate-500">
                    Modes: <span className="text-slate-300 uppercase">{arena.supportedModes.join(' · ')}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 border-t border-white/10 p-4">
                <button
                  onClick={() => onPreviewMap(arena.id)}
                  className="flex-1 rounded border border-white/15 bg-[#0b1120] py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                >
                  {isPreview ? 'Previewing' : 'Preview'}
                </button>
                <button
                  onClick={() => onPracticeMap(arena.id)}
                  className="flex-1 rounded bg-amber-500 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  Practice Here
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
