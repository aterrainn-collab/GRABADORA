import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Download, Film, Loader2, RefreshCw, X } from 'lucide-react';
import type { ExportFormat, RecordedClip } from '../types/recorder';
import { triggerNativeDownload } from '../hooks/useMediaStudio';
import { convertClipInBrowser } from '../utils/browserConverter';
import {
  OPTIONAL_EXPORT_FORMATS,
  estimateConversionSeconds,
  formatBytes,
  formatDuration,
} from '../utils/formatEstimation';

interface ExportModalProps {
  clips: RecordedClip[];
  activeClip: RecordedClip | null;
  onSelectClip: (clip: RecordedClip) => void;
  onClose: () => void;
}

interface ConversionProgressState {
  status: 'loading-engine' | 'processing' | 'done' | 'error';
  percent: number;
  elapsedSec: number;
  etaSec: number | null;
  downloadUrl?: string;
  filename?: string;
  outputSize?: number;
  error?: string;
}

export function ExportModal({
  clips,
  activeClip,
  onSelectClip,
  onClose,
}: ExportModalProps) {
  const [selectedFormat, setSelectedFormat] = useState<ExportFormat>('mp4');
  const [conversion, setConversion] = useState<ConversionProgressState | null>(null);

  // Reset conversion UI when switching clips
  useEffect(() => {
    setConversion(null);
  }, [activeClip?.id]);

  // Revoke converted object URL on unmount/change
  useEffect(() => {
    const url = conversion?.downloadUrl;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [conversion?.downloadUrl]);

  if (!activeClip) {
    return (
      <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-6">
        <div className="w-full max-w-lg rounded-xl bg-[#141821] border border-white/[0.1] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">Grabaciones</h2>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-sm text-slate-400">
            Aún no hay grabaciones en esta sesión. Pulsa «Grabar ahora» para capturar tu pantalla y
            cámara.
          </p>
        </div>
      </div>
    );
  }

  const estimate = estimateConversionSeconds(
    activeClip.durationSec,
    activeClip.width,
    activeClip.height,
    selectedFormat,
  );

  const startConversion = async () => {
    try {
      setConversion({
        status: 'loading-engine',
        percent: 0,
        elapsedSec: 0,
        etaSec: estimate.maxSec,
      });

      const baseName = activeClip.filename.replace(/\.[^.]+$/, '');
      const result = await convertClipInBrowser(
        activeClip.blob,
        activeClip.extension,
        baseName,
        selectedFormat,
        {
          onStage: (stage) => {
            setConversion((prev) => ({
              status: stage,
              percent: stage === 'processing' ? 2 : 0,
              elapsedSec: prev?.elapsedSec ?? 0,
              etaSec: estimate.maxSec,
            }));
          },
          onProgress: (percent, elapsedSec, etaSec) => {
            setConversion((prev) => ({
              ...prev,
              status: 'processing',
              percent,
              elapsedSec,
              etaSec,
            }));
          },
        },
      );

      setConversion({
        status: 'done',
        percent: 100,
        elapsedSec: result.elapsedSec,
        etaSec: 0,
        downloadUrl: result.url,
        filename: result.filename,
        outputSize: result.sizeBytes,
      });

      triggerNativeDownload(result.url, result.filename);
    } catch (err) {
      setConversion({
        status: 'error',
        percent: 0,
        elapsedSec: 0,
        etaSec: null,
        error:
          err instanceof Error
            ? err.message
            : 'No se pudo completar la conversión en el navegador.',
      });
    }
  };

  const selectedMeta =
    OPTIONAL_EXPORT_FORMATS.find((f) => f.format === selectedFormat) ?? OPTIONAL_EXPORT_FORMATS[0];
  const isBusy =
    conversion?.status === 'loading-engine' || conversion?.status === 'processing';

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 md:p-6">
      <div className="w-full max-w-5xl max-h-[92vh] rounded-xl bg-[#131720] border border-white/[0.1] shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-3 min-w-0">
            <Film className="w-5 h-5 text-blue-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white truncate">
                Grabación finalizada · {activeClip.filename}
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono">
                <span>{activeClip.extension.toUpperCase()} nativo</span>
                <span aria-hidden="true">·</span>
                <span>
                  {activeClip.width}×{activeClip.height}
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatDuration(activeClip.durationSec)}</span>
                <span aria-hidden="true">·</span>
                <span>{formatBytes(activeClip.sizeBytes)}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors"
            aria-label="Cerrar panel de exportación"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body Split: Video Preview (left) + Native Download & Optional Conversion (right) */}
        <div className="flex-1 min-h-0 overflow-y-auto studio-scroll grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.08]">
          {/* Left: Video Playback + Clip History */}
          <div className="lg:col-span-7 p-5 flex flex-col gap-4 bg-[#0C0E12]">
            <div className="w-full aspect-video rounded-lg overflow-hidden border border-white/[0.08] bg-black flex items-center justify-center">
              <video
                key={activeClip.id}
                src={activeClip.url}
                controls
                playsInline
                className="w-full h-full object-contain"
              />
            </div>

            {clips.length > 1 && (
              <div className="space-y-2">
                <span className="text-xs font-medium text-slate-400">
                  Grabaciones de esta sesión ({clips.length})
                </span>
                <div className="flex items-center gap-2 overflow-x-auto pb-1 studio-scroll">
                  {clips.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onSelectClip(c)}
                      className={`px-3 py-2 rounded-lg border text-left text-xs shrink-0 transition-colors ${
                        c.id === activeClip.id
                          ? 'bg-blue-600/15 border-blue-500/50 text-white'
                          : 'bg-[#141821] border-white/[0.07] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <div className="font-medium truncate max-w-[160px]">{c.filename}</div>
                      <div className="font-mono text-[11px] text-slate-400 mt-0.5">
                        {formatDuration(c.durationSec)} · {formatBytes(c.sizeBytes)}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right: Default Instant Download + Optional Client-Side Conversion */}
          <div className="lg:col-span-5 p-5 flex flex-col divide-y divide-white/[0.08]">
            {/* 1. Native Format Download (Default, Zero Conversion) */}
            <div className="pb-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Formato original grabado (sin conversión)
                  </h3>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    {activeClip.autoDownloaded
                      ? `El archivo se descargó automáticamente en su formato nativo (.${activeClip.extension}) sin recodificación ni esperas.`
                      : `Descarga directa en el formato nativo en el que se grabó (.${activeClip.extension}), de forma inmediata.`}
                  </p>
                </div>
                {activeClip.autoDownloaded && (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                )}
              </div>

              <button
                type="button"
                onClick={() => triggerNativeDownload(activeClip.url, activeClip.filename)}
                className="w-full py-2.5 px-4 rounded-lg bg-white hover:bg-slate-200 text-[#0C0E12] text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4" />
                Descargar original (.{activeClip.extension.toUpperCase()})
              </button>
            </div>

            {/* 2. Optional Browser Conversion with Approximate Time Warning */}
            <div className="pt-5 space-y-3.5">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Convertir a otro formato (opcional)
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Se ejecuta 100% en tu navegador sin subir el video a ningún servidor. La
                  recodificación requiere tiempo de procesamiento local.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-1.5">
                {OPTIONAL_EXPORT_FORMATS.map((fmt) => (
                  <button
                    key={fmt.format}
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setSelectedFormat(fmt.format);
                      setConversion(null);
                    }}
                    className={`p-2.5 rounded-lg border text-left transition-colors disabled:opacity-50 ${
                      selectedFormat === fmt.format
                        ? 'bg-blue-600/15 border-blue-500/50 text-white'
                        : 'bg-[#171B24] border-white/[0.07] text-slate-300 hover:border-white/[0.15]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>{fmt.name}</span>
                      <span className="font-mono text-[11px] text-slate-400">
                        .{fmt.ext.toUpperCase()}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">{fmt.description}</p>
                  </button>
                ))}
              </div>

              {/* Approximate Conversion Time Warning Box */}
              <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/25 flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-100 leading-relaxed">
                  <span className="font-semibold">Tiempo aproximado de conversión: </span>
                  <span className="font-mono font-semibold text-amber-300">{estimate.label}</span>
                  <span className="block text-[11px] text-amber-200/80 mt-0.5">
                    Estimado en el navegador para {formatDuration(activeClip.durationSec)} a{' '}
                    {activeClip.width}×{activeClip.height} hacia {selectedMeta.name}.
                  </span>
                </div>
              </div>

              {/* Conversion Action or Live Progress */}
              {conversion && (
                <div className="p-3 rounded-lg bg-[#0C0E12] border border-white/[0.08] space-y-2">
                  {conversion.status === 'error' ? (
                    <p className="text-xs text-red-400">{conversion.error}</p>
                  ) : conversion.status === 'done' ? (
                    <div className="flex items-center justify-between gap-2 text-xs text-emerald-400">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        Listo ({formatBytes(conversion.outputSize ?? 0)})
                      </span>
                      <div className="flex items-center gap-3">
                        <span className="font-mono">{conversion.elapsedSec.toFixed(1)} s</span>
                        {conversion.downloadUrl && conversion.filename && (
                          <button
                            type="button"
                            onClick={() =>
                              triggerNativeDownload(conversion.downloadUrl!, conversion.filename!)
                            }
                            className="text-blue-400 hover:text-blue-300 font-medium underline"
                          >
                            Volver a descargar
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-1.5 text-slate-200">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
                          {conversion.status === 'loading-engine'
                            ? 'Cargando motor FFmpeg en el navegador...'
                            : 'Convirtiendo en el navegador...'}
                        </span>
                        <span className="font-mono text-slate-300">
                          {conversion.percent}%
                          {conversion.etaSec !== null && conversion.status === 'processing'
                            ? ` · ~${conversion.etaSec} s rest.`
                            : ''}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                        <div
                          style={{ width: `${Math.max(4, conversion.percent)}%` }}
                          className="h-full bg-blue-500 transition-[width] duration-300"
                        />
                      </div>
                    </>
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={isBusy}
                onClick={startConversion}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                {isBusy
                  ? 'Procesando en el navegador...'
                  : `Convertir y descargar (.${selectedMeta.ext.toUpperCase()})`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
