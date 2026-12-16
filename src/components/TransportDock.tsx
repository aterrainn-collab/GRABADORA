import { Circle, Pause, Play, Square } from 'lucide-react';
import type { QualityPreset, RecordingStatus } from '../types/recorder';
import { formatDuration } from '../utils/formatEstimation';

interface TransportDockProps {
  status: RecordingStatus;
  elapsedSec: number;
  nativeFormatLabel: string;
  qualityPreset: QualityPreset;
  onChangeQualityPreset: (q: QualityPreset) => void;
  fps: 30 | 60;
  onChangeFps: (fps: 30 | 60) => void;
  useCountdown: boolean;
  onChangeUseCountdown: (v: boolean) => void;
  autoDownloadNative: boolean;
  onChangeAutoDownloadNative: (v: boolean) => void;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
}

export function TransportDock({
  status,
  elapsedSec,
  nativeFormatLabel,
  qualityPreset,
  onChangeQualityPreset,
  fps,
  onChangeFps,
  useCountdown,
  onChangeUseCountdown,
  autoDownloadNative,
  onChangeAutoDownloadNative,
  onStart,
  onPause,
  onResume,
  onStop,
}: TransportDockProps) {
  const isRecording = status === 'recording';
  const isPaused = status === 'paused';
  const isLive = isRecording || isPaused;

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3 border-t border-white/[0.08] bg-[#101319] shrink-0">
      {/* Left: Live Status & Tabular Timer */}
      <div className="flex items-center gap-4 min-w-[190px]">
        <div className="flex items-center gap-2 text-xs font-medium">
          {isRecording && (
            <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" aria-hidden="true" />
          )}
          {isPaused && (
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400" aria-hidden="true" />
          )}
          <span
            className={
              isRecording
                ? 'text-red-400'
                : isPaused
                  ? 'text-amber-300'
                  : 'text-slate-400'
            }
          >
            {isRecording && 'Grabando'}
            {isPaused && 'En pausa'}
            {status === 'countdown' && 'Iniciando...'}
            {status === 'idle' && 'Listo para grabar'}
          </span>
        </div>

        <span className="font-mono text-lg font-semibold text-white tabular-nums tracking-tight">
          {formatDuration(elapsedSec)}
        </span>
      </div>

      {/* Center: Transport Controls (Grabar, Pausar/Reanudar, Detener) */}
      <div className="flex items-center gap-2.5">
        {!isLive ? (
          <>
            <button
              type="button"
              onClick={onStart}
              disabled={status === 'countdown'}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <Circle className="w-3.5 h-3.5 fill-current" />
              Grabar ahora
            </button>

            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-white/[0.04] border border-white/[0.07] text-xs text-slate-300 cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={useCountdown}
                onChange={(e) => onChangeUseCountdown(e.target.checked)}
                className="accent-blue-500 rounded"
              />
              Cuenta atrás 3 s
            </label>
          </>
        ) : (
          <>
            {isRecording ? (
              <button
                type="button"
                onClick={onPause}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1C212C] hover:bg-[#252C3A] border border-white/[0.12] text-slate-100 text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <Pause className="w-3.5 h-3.5" />
                Pausar
              </button>
            ) : (
              <button
                type="button"
                onClick={onResume}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Reanudar
              </button>
            )}

            <button
              type="button"
              onClick={onStop}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-white hover:bg-slate-200 text-[#0C0E12] text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              Detener
            </button>
          </>
        )}
      </div>

      {/* Right: Quality, FPS & Native Auto-Download */}
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <div className="flex items-center gap-1.5">
          <select
            value={qualityPreset}
            disabled={isLive}
            onChange={(e) => onChangeQualityPreset(e.target.value as QualityPreset)}
            aria-label="Calidad de grabación"
            className="bg-[#171B24] border border-white/[0.08] rounded-md px-2.5 py-1.5 text-xs text-slate-200 disabled:opacity-45"
          >
            <option value="native">Resolución original</option>
            <option value="1080p">Máx. 1080p</option>
            <option value="720p">Máx. 720p</option>
          </select>

          <select
            value={fps}
            disabled={isLive}
            onChange={(e) => onChangeFps(Number(e.target.value) as 30 | 60)}
            aria-label="Cuadros por segundo"
            className="bg-[#171B24] border border-white/[0.08] rounded-md px-2 py-1.5 text-xs font-mono text-slate-200 disabled:opacity-45"
          >
            <option value={30}>30 fps</option>
            <option value={60}>60 fps</option>
          </select>
        </div>

        <label
          title={`Formato nativo: ${nativeFormatLabel}`}
          className="inline-flex items-center gap-2 text-slate-300 cursor-pointer select-none whitespace-nowrap"
        >
          <input
            type="checkbox"
            checked={autoDownloadNative}
            onChange={(e) => onChangeAutoDownloadNative(e.target.checked)}
            className="accent-blue-500 rounded"
          />
          <span>Descarga automática ({nativeFormatLabel.split(' ')[0]})</span>
        </label>
      </div>
    </div>
  );
}
