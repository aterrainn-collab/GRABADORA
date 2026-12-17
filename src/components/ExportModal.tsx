import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Film,
  Loader2,
  Plus,
  RefreshCw,
  Subtitles,
  Trash2,
  X,
} from 'lucide-react';
import type { ExportFormat, RecordedClip } from '../types/recorder';
import type { SubtitleCue, SubtitleStyleConfig } from '../types/subtitles';
import { triggerNativeDownload } from '../hooks/useMediaStudio';
import { convertClipInBrowser } from '../utils/browserConverter';
import {
  OPTIONAL_EXPORT_FORMATS,
  estimateConversionSeconds,
  formatBytes,
  formatDuration,
} from '../utils/formatEstimation';
import { buildSrtContent, exportClipWithBurnedSubtitles } from '../utils/subtitleBurnExporter';
import { renderActiveSubtitleAtTime } from '../utils/subtitleRenderer';

interface ExportModalProps {
  clips: RecordedClip[];
  activeClip: RecordedClip | null;
  subtitleStyle: SubtitleStyleConfig;
  onUpdateClipSubtitles: (clipId: string, subtitles: SubtitleCue[]) => void;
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

interface BurnProgressState {
  status: 'processing' | 'done' | 'error';
  percent: number;
  downloadUrl?: string;
  filename?: string;
  outputSize?: number;
  elapsedSec?: number;
  error?: string;
}

export function ExportModal({
  clips,
  activeClip,
  subtitleStyle,
  onUpdateClipSubtitles,
  onSelectClip,
  onClose,
}: ExportModalProps) {
  const [rightTab, setRightTab] = useState<'subtitles' | 'convert'>('subtitles');
  const [selectedFormat, setSelectedFormat] = useState<ExportFormat>('mp4');
  const [burnContainer, setBurnContainer] = useState<'mp4' | 'webm'>('mp4');
  const [conversion, setConversion] = useState<ConversionProgressState | null>(null);
  const [burnState, setBurnState] = useState<BurnProgressState | null>(null);

  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewOverlayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const cues = activeClip?.subtitles ?? [];

  // Default tab: if clip has subtitles or dictation was enabled, open subtitles editor; otherwise still handy
  useEffect(() => {
    setConversion(null);
    setBurnState(null);
    if (activeClip && activeClip.subtitles.length > 0) {
      setRightTab('subtitles');
    }
  }, [activeClip?.id]);

  // Revoke object URLs on unmount/change
  useEffect(() => {
    const url = conversion?.downloadUrl;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [conversion?.downloadUrl]);

  useEffect(() => {
    const url = burnState?.downloadUrl;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [burnState?.downloadUrl]);

  // Sync live transparent Canvas subtitle overlay over the video playback preview
  useEffect(() => {
    if (!activeClip) return;
    let rafId = 0;

    const renderFrame = () => {
      const video = previewVideoRef.current;
      const canvas = previewOverlayCanvasRef.current;
      if (video && canvas) {
        const w = activeClip.width;
        const h = activeClip.height;
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, w, h);
          if (cues.length > 0) {
            renderActiveSubtitleAtTime(ctx, w, h, cues, video.currentTime, subtitleStyle);
          }
        }
      }
      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [activeClip, cues, subtitleStyle]);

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

  const updateCue = (cueId: string, patch: Partial<SubtitleCue>) => {
    const next = cues.map((c) => (c.id === cueId ? { ...c, ...patch } : c));
    onUpdateClipSubtitles(activeClip.id, next);
    setBurnState(null);
  };

  const deleteCue = (cueId: string) => {
    const next = cues.filter((c) => c.id !== cueId);
    onUpdateClipSubtitles(activeClip.id, next);
    setBurnState(null);
  };

  const addCueAtCurrentTime = () => {
    const currentT = previewVideoRef.current?.currentTime ?? 0;
    const startSec = Number(currentT.toFixed(1));
    const endSec = Number(Math.min(activeClip.durationSec + 2, startSec + 2.5).toFixed(1));
    const newCue: SubtitleCue = {
      id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}_${Math.random()}`,
      startSec,
      endSec,
      text: 'Nuevo subtítulo',
    };
    const next = [...cues, newCue].sort((a, b) => a.startSec - b.startSec);
    onUpdateClipSubtitles(activeClip.id, next);
    setBurnState(null);
  };

  const jumpToTime = (sec: number) => {
    if (previewVideoRef.current) {
      previewVideoRef.current.currentTime = Math.max(0, sec);
    }
  };

  const stampCurrentTime = (cueId: string, field: 'startSec' | 'endSec') => {
    const t = Number((previewVideoRef.current?.currentTime ?? 0).toFixed(1));
    const target = cues.find((c) => c.id === cueId);
    if (!target) return;
    if (field === 'startSec') {
      updateCue(cueId, {
        startSec: t,
        endSec: Math.max(t + 0.4, target.endSec),
      });
    } else {
      updateCue(cueId, {
        endSec: Math.max(target.startSec + 0.4, t),
      });
    }
  };

  const downloadSrt = () => {
    const srt = buildSrtContent(cues);
    const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const base = activeClip.filename.replace(/\.[^.]+$/, '');
    triggerNativeDownload(url, `${base}.srt`);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const startSubtitleBurnExport = async () => {
    if (cues.length === 0) return;
    try {
      setBurnState({ status: 'processing', percent: 1 });
      const result = await exportClipWithBurnedSubtitles(
        activeClip,
        cues,
        subtitleStyle,
        burnContainer,
        (pct) => {
          setBurnState((prev) =>
            prev ? { ...prev, status: 'processing', percent: pct } : prev,
          );
        },
      );
      setBurnState({
        status: 'done',
        percent: 100,
        downloadUrl: result.url,
        filename: result.filename,
        outputSize: result.sizeBytes,
        elapsedSec: result.elapsedSec,
      });
      triggerNativeDownload(result.url, result.filename);
    } catch (err) {
      setBurnState({
        status: 'error',
        percent: 0,
        error:
          err instanceof Error
            ? err.message
            : 'No se pudo exportar el video con subtítulos.',
      });
    }
  };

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
  const isConvertBusy =
    conversion?.status === 'loading-engine' || conversion?.status === 'processing';
  const isBurnBusy = burnState?.status === 'processing';

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 md:p-6">
      <div className="w-full max-w-6xl max-h-[92vh] rounded-xl bg-[#131720] border border-white/[0.1] shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-white/[0.08]">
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
                <span aria-hidden="true">·</span>
                <span>{cues.length} subtítulos</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => triggerNativeDownload(activeClip.url, activeClip.filename)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white hover:bg-slate-200 text-[#0C0E12] text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Descargar original sin subtítulos (.{activeClip.extension.toUpperCase()})
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors"
              aria-label="Cerrar panel de exportación"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body Split: Video + Live Subtitle Overlay (left) | Subtitle Editor & Export (right) */}
        <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.08]">
          {/* Left: Video Playback + Live Transparent Subtitle Canvas Overlay */}
          <div className="lg:col-span-6 p-5 flex flex-col gap-4 bg-[#0C0E12] overflow-y-auto studio-scroll">
            <div className="relative w-full aspect-video rounded-lg overflow-hidden border border-white/[0.08] bg-black flex items-center justify-center">
              <video
                ref={previewVideoRef}
                key={activeClip.id}
                src={activeClip.url}
                controls
                playsInline
                className="w-full h-full object-contain"
              />
              <canvas
                ref={previewOverlayCanvasRef}
                className="absolute inset-0 w-full h-full object-contain pointer-events-none"
              />
            </div>

            {activeClip.autoDownloaded && (
              <div className="flex items-center gap-2 text-xs text-emerald-400">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  El video original sin subtítulos se descargó automáticamente al detener la grabación.
                </span>
              </div>
            )}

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
                        {formatDuration(c.durationSec)} · {c.subtitles.length} subt.
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right: Tabs for Subtitles Editor & Optional Conversion */}
          <div className="lg:col-span-6 flex flex-col min-h-0 bg-[#131720]">
            {/* Tab Bar */}
            <div className="p-3 border-b border-white/[0.08] shrink-0">
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#0C0E12] rounded-lg border border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setRightTab('subtitles')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors inline-flex items-center justify-center gap-1.5 ${
                    rightTab === 'subtitles'
                      ? 'bg-[#1D222D] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Subtitles className="w-3.5 h-3.5" />
                  Editar subtítulos ({cues.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab('convert')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors inline-flex items-center justify-center gap-1.5 ${
                    rightTab === 'convert'
                      ? 'bg-[#1D222D] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Convertir formato
                </button>
              </div>
            </div>

            {rightTab === 'subtitles' ? (
              <div className="flex-1 min-h-0 flex flex-col">
                {/* Cue Toolbar */}
                <div className="flex items-center justify-between gap-2 px-5 py-3 border-b border-white/[0.07] shrink-0">
                  <span className="text-xs text-slate-400">
                    Corrige el texto y los tiempos antes de incrustar
                  </span>
                  <div className="flex items-center gap-2">
                    {cues.length > 0 && (
                      <button
                        type="button"
                        onClick={downloadSrt}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs text-slate-300 transition-colors whitespace-nowrap"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        .SRT
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={addCueAtCurrentTime}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Añadir subtítulo
                    </button>
                  </div>
                </div>

                {/* Editable Cue List */}
                <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-4 space-y-2.5">
                  {cues.length === 0 ? (
                    <div className="py-10 px-4 text-center space-y-3 border border-dashed border-white/[0.1] rounded-lg">
                      <p className="text-xs text-slate-400">
                        No se registraron subtítulos por voz en esta grabación. Puedes añadirlos
                        manualmente o descargar el video original de inmediato arriba.
                      </p>
                      <button
                        type="button"
                        onClick={addCueAtCurrentTime}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-white transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Añadir primer subtítulo
                      </button>
                    </div>
                  ) : (
                    cues.map((cue, index) => (
                      <div
                        key={cue.id}
                        className="p-3 rounded-lg bg-[#171B24] border border-white/[0.08] space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-[11px] font-mono">
                            <span className="text-slate-500 mr-1">#{index + 1}</span>
                            <label className="inline-flex items-center gap-1 text-slate-400">
                              <span>Ini</span>
                              <input
                                type="number"
                                step="0.1"
                                min={0}
                                value={cue.startSec}
                                onChange={(e) => {
                                  const v = Math.max(0, Number(e.target.value) || 0);
                                  updateCue(cue.id, {
                                    startSec: v,
                                    endSec: Math.max(v + 0.2, cue.endSec),
                                  });
                                }}
                                className="w-16 bg-[#0C0E12] border border-white/[0.1] rounded px-1.5 py-1 text-slate-200"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => stampCurrentTime(cue.id, 'startSec')}
                              title="Usar tiempo actual del video como inicio"
                              className="px-1.5 py-1 rounded bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 text-[10px]"
                            >
                              Actual
                            </button>

                            <span className="text-slate-600">→</span>

                            <label className="inline-flex items-center gap-1 text-slate-400">
                              <span>Fin</span>
                              <input
                                type="number"
                                step="0.1"
                                min={0.2}
                                value={cue.endSec}
                                onChange={(e) => {
                                  const v = Math.max(cue.startSec + 0.2, Number(e.target.value) || 0.2);
                                  updateCue(cue.id, { endSec: v });
                                }}
                                className="w-16 bg-[#0C0E12] border border-white/[0.1] rounded px-1.5 py-1 text-slate-200"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => stampCurrentTime(cue.id, 'endSec')}
                              title="Usar tiempo actual del video como fin"
                              className="px-1.5 py-1 rounded bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 text-[10px]"
                            >
                              Actual
                            </button>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => jumpToTime(cue.startSec)}
                              className="px-2 py-1 rounded bg-blue-600/15 hover:bg-blue-600/25 text-blue-300 text-[11px] font-medium"
                            >
                              Ir
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteCue(cue.id)}
                              title="Eliminar subtítulo"
                              className="p-1.5 rounded text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <textarea
                          rows={2}
                          value={cue.text}
                          onChange={(e) => updateCue(cue.id, { text: e.target.value })}
                          className="w-full bg-[#0C0E12] border border-white/[0.1] rounded-md px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-blue-500 resize-none"
                        />
                      </div>
                    ))
                  )}
                </div>

                {/* Fast Burn-In Export Footer */}
                <div className="p-4 border-t border-white/[0.08] bg-[#101319] space-y-3 shrink-0">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-slate-200">
                      Incrustar subtítulos al exportar
                    </span>
                    <div className="flex items-center gap-1 bg-[#0C0E12] p-0.5 rounded-md border border-white/[0.08]">
                      <button
                        type="button"
                        disabled={isBurnBusy}
                        onClick={() => setBurnContainer('mp4')}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors ${
                          burnContainer === 'mp4'
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        MP4 rápido
                      </button>
                      <button
                        type="button"
                        disabled={isBurnBusy}
                        onClick={() => setBurnContainer('webm')}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors ${
                          burnContainer === 'webm'
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        WebM rápido
                      </button>
                    </div>
                  </div>

                  {burnState && (
                    <div className="p-2.5 rounded-lg bg-[#0C0E12] border border-white/[0.08] space-y-1.5">
                      {burnState.status === 'error' ? (
                        <p className="text-xs text-red-400">{burnState.error}</p>
                      ) : burnState.status === 'done' ? (
                        <div className="flex items-center justify-between gap-2 text-xs text-emerald-400">
                          <span className="inline-flex items-center gap-1.5 font-medium">
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            Exportado ({formatBytes(burnState.outputSize ?? 0)} ·{' '}
                            {(burnState.elapsedSec ?? 0).toFixed(1)} s)
                          </span>
                          {burnState.downloadUrl && burnState.filename && (
                            <button
                              type="button"
                              onClick={() =>
                                triggerNativeDownload(burnState.downloadUrl!, burnState.filename!)
                              }
                              className="text-blue-400 hover:text-blue-300 font-medium underline"
                            >
                              Volver a descargar
                            </button>
                          )}
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center justify-between text-xs">
                            <span className="inline-flex items-center gap-1.5 text-slate-200">
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
                              Incrustando subtítulos por hardware...
                            </span>
                            <span className="font-mono text-slate-300">{burnState.percent}%</span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                            <div
                              style={{ width: `${Math.max(4, burnState.percent)}%` }}
                              className="h-full bg-blue-500 transition-[width] duration-200"
                            />
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={cues.length === 0 || isBurnBusy}
                    onClick={startSubtitleBurnExport}
                    className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <Subtitles className="w-4 h-4" />
                    {isBurnBusy
                      ? 'Exportando video con subtítulos...'
                      : `Exportar video con subtítulos (${burnContainer.toUpperCase()})`}
                  </button>
                </div>
              </div>
            ) : (
              /* Optional Format Conversion Tab (no subtitles burn, pure FFmpeg WASM format convert) */
              <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Convertir formato en el navegador (opcional)
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Convierte el archivo original sin subtítulos a otro formato. Todo el proceso
                    ocurre localmente en tu navegador.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-1.5">
                  {OPTIONAL_EXPORT_FORMATS.map((fmt) => (
                    <button
                      key={fmt.format}
                      type="button"
                      disabled={isConvertBusy}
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
                                triggerNativeDownload(
                                  conversion.downloadUrl!,
                                  conversion.filename!,
                                )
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
                  disabled={isConvertBusy}
                  onClick={startConversion}
                  className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isConvertBusy ? 'animate-spin' : ''}`} />
                  {isConvertBusy
                    ? 'Procesando en el navegador...'
                    : `Convertir y descargar (.${selectedMeta.ext.toUpperCase()})`}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
