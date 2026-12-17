import type { RecordingStatus } from '../types/recorder';

export type SidebarTab = 'sources' | 'camera' | 'subtitles';

interface TopBarProps {
  activeNav: 'stage' | 'sources' | 'camera' | 'subtitles' | 'recordings';
  onSelectNav: (nav: 'stage' | 'sources' | 'camera' | 'subtitles' | 'recordings') => void;
  status: RecordingStatus;
  recordingsCount: number;
  onPrimaryAction: () => void;
}

export function TopBar({
  activeNav,
  onSelectNav,
  status,
  recordingsCount,
  onPrimaryAction,
}: TopBarProps) {
  const isLive = status === 'recording' || status === 'paused';

  return (
    <header className="flex items-center justify-between gap-8 px-6 py-3.5 border-b border-white/[0.08] bg-[#101319] shrink-0">
      {/* Zone 1: Single-line Brand Wordmark */}
      <span className="text-base font-bold tracking-tight text-[#F4F5F7] whitespace-nowrap shrink-0">
        Kapture Studio
      </span>

      {/* Zone 2: Clean single-line navigation links */}
      <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
        <button
          type="button"
          onClick={() => onSelectNav('stage')}
          className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
            activeNav === 'stage'
              ? 'text-white border-blue-500'
              : 'text-slate-400 border-transparent hover:text-slate-200'
          }`}
        >
          Escenario
        </button>
        <button
          type="button"
          onClick={() => onSelectNav('sources')}
          className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
            activeNav === 'sources'
              ? 'text-white border-blue-500'
              : 'text-slate-400 border-transparent hover:text-slate-200'
          }`}
        >
          Fuentes
        </button>
        <button
          type="button"
          onClick={() => onSelectNav('camera')}
          className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
            activeNav === 'camera'
              ? 'text-white border-blue-500'
              : 'text-slate-400 border-transparent hover:text-slate-200'
          }`}
        >
          Cámara y máscaras
        </button>
        <button
          type="button"
          onClick={() => onSelectNav('subtitles')}
          className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
            activeNav === 'subtitles'
              ? 'text-white border-blue-500'
              : 'text-slate-400 border-transparent hover:text-slate-200'
          }`}
        >
          Subtítulos
        </button>
        <button
          type="button"
          onClick={() => onSelectNav('recordings')}
          className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
            activeNav === 'recordings'
              ? 'text-white border-blue-500'
              : 'text-slate-400 border-transparent hover:text-slate-200'
          }`}
        >
          Grabaciones{recordingsCount > 0 ? ` (${recordingsCount})` : ''}
        </button>
      </nav>

      {/* Zone 3: 1 Primary Action Button */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onPrimaryAction}
          disabled={status === 'countdown'}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
            isLive
              ? 'bg-white text-[#0C0E12] hover:bg-slate-200'
              : 'bg-[#DC2626] text-white hover:bg-[#B91C1C]'
          }`}
        >
          {isLive ? 'Detener grabación' : 'Iniciar grabación'}
        </button>
      </div>
    </header>
  );
}
