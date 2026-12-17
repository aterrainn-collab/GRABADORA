import { useEffect, useRef, useState } from 'react';
import { Crop, Eye, Monitor, Move, SlidersHorizontal, Video } from 'lucide-react';
import type {
  CameraOverlayConfig,
  CaptureMode,
  CropRect,
  RecordingStatus,
} from '../types/recorder';
import type { SubtitleStyleConfig } from '../types/subtitles';
import { getCameraCssClipPath, getPolygonSvgPoints } from '../utils/maskDrawing';
import { renderSubtitleText } from '../utils/subtitleRenderer';

interface StudioStageProps {
  screenStream: MediaStream | null;
  cameraStream: MediaStream | null;
  compositorCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  hasScreenStream: boolean;
  hasCameraStream: boolean;
  screenDimensions: { width: number; height: number };
  outputSize: { width: number; height: number };
  captureMode: CaptureMode;
  onChangeCaptureMode: (mode: CaptureMode) => void;
  onSelectScreenSource: (mode?: CaptureMode) => void;
  cropRect: CropRect;
  onChangeCropRect: (rect: CropRect) => void;
  cameraConfig: CameraOverlayConfig;
  onChangeCameraConfig: (updater: (prev: CameraOverlayConfig) => CameraOverlayConfig) => void;
  status: RecordingStatus;
  countdownValue: number;
  subtitleStyle: SubtitleStyleConfig;
  onChangeSubtitleStyle: (updater: (prev: SubtitleStyleConfig) => SubtitleStyleConfig) => void;
  liveSubtitleText: string;
  subtitleAnimReplayKey: number;
}

type DragHandle =
  | 'move'
  | 'nw'
  | 'n'
  | 'ne'
  | 'e'
  | 'se'
  | 's'
  | 'sw'
  | 'w';

interface ActiveInteraction {
  target: 'camera' | 'crop' | 'subtitle';
  handle: DragHandle;
  startX: number;
  startY: number;
  initialCam: CameraOverlayConfig;
  initialCrop: CropRect;
  initialSubX: number;
  initialSubY: number;
  boundsRect: DOMRect;
  stageAspect: number;
}

export function StudioStage({
  screenStream,
  cameraStream,
  compositorCanvasRef,
  hasScreenStream,
  hasCameraStream,
  screenDimensions,
  outputSize,
  captureMode,
  onChangeCaptureMode,
  onSelectScreenSource,
  cropRect,
  onChangeCropRect,
  cameraConfig,
  onChangeCameraConfig,
  status,
  countdownValue,
  subtitleStyle,
  onChangeSubtitleStyle,
  liveSubtitleText,
  subtitleAnimReplayKey,
}: StudioStageProps) {
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const screenVideoElRef = useRef<HTMLVideoElement | null>(null);
  const cameraVideoElRef = useRef<HTMLVideoElement | null>(null);
  const mirrorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const subtitlePreviewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [previewFinalOutput, setPreviewFinalOutput] = useState(false);
  const [interaction, setInteraction] = useState<ActiveInteraction | null>(null);
  const [cropAspectPreset, setCropAspectPreset] = useState<'free' | '16:9' | '4:3' | '9:16' | '1:1'>('free');

  // Attach live MediaStreams to visible preview <video> elements
  useEffect(() => {
    if (screenVideoElRef.current) {
      screenVideoElRef.current.srcObject = screenStream;
      if (screenStream) {
        screenVideoElRef.current.play().catch(() => {});
      }
    }
  }, [screenStream]);

  useEffect(() => {
    if (cameraVideoElRef.current) {
      cameraVideoElRef.current.srcObject = cameraStream;
      if (cameraStream) {
        cameraVideoElRef.current.play().catch(() => {});
      }
    }
  }, [cameraStream]);

  // Mirror compositorCanvas when "Vista previa final" is toggled on
  useEffect(() => {
    if (!previewFinalOutput) return;
    let rafId = 0;
    const render = () => {
      const src = compositorCanvasRef.current;
      const dst = mirrorCanvasRef.current;
      if (src && dst && src.width > 0 && src.height > 0) {
        if (dst.width !== src.width || dst.height !== src.height) {
          dst.width = src.width;
          dst.height = src.height;
        }
        const ctx = dst.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, dst.width, dst.height);
          ctx.drawImage(src, 0, 0);
        }
      }
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [compositorCanvasRef, previewFinalOutput]);

  // Global pointer move/up listeners during drag/resize
  useEffect(() => {
    if (!interaction) return;

    const handleMove = (e: PointerEvent) => {
      const dx = (e.clientX - interaction.startX) / interaction.boundsRect.width;
      const dy = (e.clientY - interaction.startY) / interaction.boundsRect.height;

      if (interaction.target === 'subtitle') {
        const nextX = Math.max(0.1, Math.min(0.9, interaction.initialSubX + dx));
        const nextY = Math.max(0.08, Math.min(0.94, interaction.initialSubY + dy));
        onChangeSubtitleStyle((prev) => ({
          ...prev,
          positionPreset: 'custom',
          x: nextX,
          y: nextY,
        }));
        return;
      }

      if (interaction.target === 'camera') {
        const init = interaction.initialCam;
        const minSize = 0.08;

        if (interaction.handle === 'move') {
          const nextX = Math.max(0, Math.min(1 - init.width, init.x + dx));
          const nextY = Math.max(0, Math.min(1 - init.height, init.y + dy));
          onChangeCameraConfig((prev) => ({ ...prev, x: nextX, y: nextY }));
          return;
        }

        let left = init.x;
        let top = init.y;
        let right = init.x + init.width;
        let bottom = init.y + init.height;

        const h = interaction.handle;
        if (h.includes('w')) left = Math.min(right - minSize, Math.max(0, init.x + dx));
        if (h.includes('e')) right = Math.max(left + minSize, Math.min(1, init.x + init.width + dx));
        if (h.includes('n')) top = Math.min(bottom - minSize, Math.max(0, init.y + dy));
        if (h.includes('s')) bottom = Math.max(top + minSize, Math.min(1, init.y + init.height + dy));

        let nextW = right - left;
        let nextH = bottom - top;

        // Preserve visual aspect ratio on corner drags when lockAspect is enabled
        const isCorner = h.length === 2;
        if (isCorner && init.lockAspect && init.width > 0 && init.height > 0) {
          const ratio = init.height / init.width;
          nextH = nextW * ratio;
          if (top + nextH > 1) {
            nextH = 1 - top;
            nextW = nextH / ratio;
          }
          if (h.includes('n')) {
            top = Math.max(0, bottom - nextH);
          }
          if (h.includes('w')) {
            left = Math.max(0, right - nextW);
          }
        }

        onChangeCameraConfig((prev) => ({
          ...prev,
          x: Math.max(0, Math.min(1 - nextW, left)),
          y: Math.max(0, Math.min(1 - nextH, top)),
          width: Math.max(minSize, Math.min(1, nextW)),
          height: Math.max(minSize, Math.min(1, nextH)),
        }));
      } else {
        // Crop rectangle drag/resize
        const init = interaction.initialCrop;
        const minCrop = 0.12;

        if (interaction.handle === 'move') {
          const nextX = Math.max(0, Math.min(1 - init.width, init.x + dx));
          const nextY = Math.max(0, Math.min(1 - init.height, init.y + dy));
          onChangeCropRect({ ...init, x: nextX, y: nextY });
          return;
        }

        let left = init.x;
        let top = init.y;
        let right = init.x + init.width;
        let bottom = init.y + init.height;

        const h = interaction.handle;
        if (h.includes('w')) left = Math.min(right - minCrop, Math.max(0, init.x + dx));
        if (h.includes('e')) right = Math.max(left + minCrop, Math.min(1, init.x + init.width + dx));
        if (h.includes('n')) top = Math.min(bottom - minCrop, Math.max(0, init.y + dy));
        if (h.includes('s')) bottom = Math.max(top + minCrop, Math.min(1, init.y + init.height + dy));

        onChangeCropRect({
          x: left,
          y: top,
          width: Math.max(minCrop, right - left),
          height: Math.max(minCrop, bottom - top),
        });
      }
    };

    const handleUp = () => {
      setInteraction(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [interaction, onChangeCameraConfig, onChangeCropRect, onChangeSubtitleStyle]);

  // Live transparent Canvas subtitle preview renderer (shares exact rendering engine with export)
  useEffect(() => {
    const showDuringRecording = status === 'recording' && subtitleStyle.enabled && liveSubtitleText.trim().length > 0;
    const showPreRecordPreview = status !== 'recording' && subtitleStyle.showPreviewOnStage;

    const canvas = subtitlePreviewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!showDuringRecording && !showPreRecordPreview) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    let rafId = 0;
    const startedAt = performance.now();
    const cycleDurSec = 2.8;

    const drawFrame = (now: number) => {
      const w = outputSize.width;
      const h = outputSize.height;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.clearRect(0, 0, w, h);

      const textToRender = showDuringRecording
        ? liveSubtitleText
        : subtitleStyle.previewText;

      const elapsedCycle = showDuringRecording
        ? 0.5
        : ((now - startedAt) / 1000) % cycleDurSec;

      renderSubtitleText(
        ctx,
        w,
        h,
        textToRender,
        subtitleStyle,
        elapsedCycle,
        cycleDurSec,
      );

      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafId);
  }, [
    liveSubtitleText,
    outputSize.height,
    outputSize.width,
    status,
    subtitleAnimReplayKey,
    subtitleStyle,
  ]);

  const applyCropPreset = (preset: 'free' | '16:9' | '4:3' | '9:16' | '1:1') => {
    setCropAspectPreset(preset);
    if (preset === 'free') return;

    const targetRatio =
      preset === '16:9'
        ? 16 / 9
        : preset === '4:3'
          ? 4 / 3
          : preset === '9:16'
            ? 9 / 16
            : 1;

    const srcRatio = screenDimensions.width / Math.max(1, screenDimensions.height);
    let w = 0.7;
    let h = (w * srcRatio) / targetRatio;
    if (h > 0.85) {
      h = 0.85;
      w = (h * targetRatio) / srcRatio;
    }
    onChangeCropRect({
      x: Math.max(0, (1 - w) / 2),
      y: Math.max(0, (1 - h) / 2),
      width: Math.min(1, w),
      height: Math.min(1, h),
    });
  };

  const startCameraInteraction = (e: React.PointerEvent, handle: DragHandle) => {
    e.preventDefault();
    e.stopPropagation();

    // Bounds are either the full stage or the crop container when in 'custom' interactive view
    const parentEl = (e.currentTarget as HTMLElement).closest('[data-output-frame="true"]') as HTMLElement | null;
    const rect = parentEl?.getBoundingClientRect() ?? stageBoxRef.current?.getBoundingClientRect();
    if (!rect) return;

    setInteraction({
      target: 'camera',
      handle,
      startX: e.clientX,
      startY: e.clientY,
      initialCam: { ...cameraConfig },
      initialCrop: { ...cropRect },
      initialSubX: subtitleStyle.x,
      initialSubY: subtitleStyle.y,
      boundsRect: rect,
      stageAspect: rect.width / Math.max(1, rect.height),
    });
  };

  const startSubtitleInteraction = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const parentEl = (e.currentTarget as HTMLElement).closest('[data-output-frame="true"]') as HTMLElement | null;
    const rect = parentEl?.getBoundingClientRect() ?? stageBoxRef.current?.getBoundingClientRect();
    if (!rect) return;

    setInteraction({
      target: 'subtitle',
      handle: 'move',
      startX: e.clientX,
      startY: e.clientY,
      initialCam: { ...cameraConfig },
      initialCrop: { ...cropRect },
      initialSubX: subtitleStyle.x,
      initialSubY: subtitleStyle.y,
      boundsRect: rect,
      stageAspect: rect.width / Math.max(1, rect.height),
    });
  };

  const startCropInteraction = (e: React.PointerEvent, handle: DragHandle) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = stageBoxRef.current?.getBoundingClientRect();
    if (!rect) return;

    setInteraction({
      target: 'crop',
      handle,
      startX: e.clientX,
      startY: e.clientY,
      initialCam: { ...cameraConfig },
      initialCrop: { ...cropRect },
      initialSubX: subtitleStyle.x,
      initialSubY: subtitleStyle.y,
      boundsRect: rect,
      stageAspect: rect.width / Math.max(1, rect.height),
    });
  };

  const stageAspect =
    previewFinalOutput
      ? outputSize.width / Math.max(1, outputSize.height)
      : screenDimensions.width / Math.max(1, screenDimensions.height);

  const isCustomCropEditing = captureMode === 'custom' && !previewFinalOutput;
  const clipPathCss = getCameraCssClipPath(cameraConfig);

  const renderCameraOverlay = () => {
    if (!cameraConfig.enabled) return null;

    return (
      <div
        onPointerDown={(e) => startCameraInteraction(e, 'move')}
        style={{
          left: `${cameraConfig.x * 100}%`,
          top: `${cameraConfig.y * 100}%`,
          width: `${cameraConfig.width * 100}%`,
          height: `${cameraConfig.height * 100}%`,
        }}
        className="group absolute z-20 cursor-grab active:cursor-grabbing select-none touch-none pointer-events-auto"
      >
        {/* Masked camera video preview */}
        <div
          style={{
            clipPath: clipPathCss,
            opacity: cameraConfig.opacity,
          }}
          className="relative w-full h-full bg-[#161B24] overflow-hidden"
        >
          {hasCameraStream ? (
            <video
              ref={cameraVideoElRef}
              muted
              playsInline
              autoPlay
              style={{
                transform: cameraConfig.mirror ? 'scaleX(-1)' : undefined,
              }}
              className="w-full h-full object-cover pointer-events-none"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-slate-400 bg-[#181C25] p-2 text-center">
              <Video className="w-5 h-5 text-slate-500" />
              <span className="text-[11px] font-medium">Sin cámara</span>
            </div>
          )}
        </div>

        {/* Crisp matching SVG border around mask */}
        {cameraConfig.borderWidth > 0 && (
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            style={{ opacity: cameraConfig.opacity }}
            className="absolute inset-0 w-full h-full pointer-events-none"
          >
            {cameraConfig.maskType === 'circle' && (
              <ellipse
                cx="50"
                cy="50"
                rx="49"
                ry="49"
                fill="none"
                stroke={cameraConfig.borderColor}
                strokeWidth={Math.max(0.8, cameraConfig.borderWidth * 0.45)}
              />
            )}
            {cameraConfig.maskType === 'rounded' && (
              <rect
                x="1"
                y="1"
                width="98"
                height="98"
                rx={cameraConfig.borderRadius}
                ry={cameraConfig.borderRadius}
                fill="none"
                stroke={cameraConfig.borderColor}
                strokeWidth={Math.max(0.8, cameraConfig.borderWidth * 0.45)}
              />
            )}
            {cameraConfig.maskType === 'polygon' && (
              <polygon
                points={getPolygonSvgPoints(cameraConfig)}
                fill="none"
                stroke={cameraConfig.borderColor}
                strokeWidth={Math.max(0.8, cameraConfig.borderWidth * 0.45)}
                strokeLinejoin="round"
              />
            )}
          </svg>
        )}

        {/* Interactive selection bounding box & resize handles on hover/drag */}
        <div
          className={`absolute inset-0 border border-blue-400/80 transition-opacity pointer-events-none ${
            interaction?.target === 'camera'
              ? 'opacity-100'
              : 'opacity-0 group-hover:opacity-100'
          }`}
        />

        {/* Drag indicator chip on top when interacting */}
        <div
          className={`absolute -top-7 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded bg-[#0C0E12]/90 border border-white/15 text-[11px] font-mono text-slate-200 whitespace-nowrap pointer-events-none transition-opacity ${
            interaction?.target === 'camera'
              ? 'opacity-100'
              : 'opacity-0 group-hover:opacity-100'
          }`}
        >
          {Math.round(cameraConfig.x * 100)}%, {Math.round(cameraConfig.y * 100)}% ·{' '}
          {Math.round(cameraConfig.width * outputSize.width)}×{Math.round(cameraConfig.height * outputSize.height)}
        </div>

        {/* 4 Corner + 4 Edge Resize Handles */}
        {(
          [
            { id: 'nw', cls: '-top-1.5 -left-1.5 cursor-nwse-resize' },
            { id: 'ne', cls: '-top-1.5 -right-1.5 cursor-nesw-resize' },
            { id: 'sw', cls: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
            { id: 'se', cls: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
            { id: 'n', cls: '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
            { id: 's', cls: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
            { id: 'w', cls: 'top-1/2 -translate-y-1/2 -left-1.5 cursor-ew-resize' },
            { id: 'e', cls: 'top-1/2 -translate-y-1/2 -right-1.5 cursor-ew-resize' },
          ] as { id: DragHandle; cls: string }[]
        ).map((handle) => (
          <div
            key={handle.id}
            onPointerDown={(e) => startCameraInteraction(e, handle.id)}
            className={`absolute w-3 h-3 rounded-sm bg-white border-2 border-blue-500 shadow-sm transition-opacity ${
              handle.cls
            } ${
              interaction?.target === 'camera'
                ? 'opacity-100'
                : 'opacity-0 group-hover:opacity-100'
            }`}
          />
        ))}
      </div>
    );
  };

  const renderSubtitleOverlay = () => {
    const showPreview =
      (status === 'recording' && subtitleStyle.enabled && liveSubtitleText.trim().length > 0) ||
      (status !== 'recording' && subtitleStyle.showPreviewOnStage);

    return (
      <div className="absolute inset-0 z-20 pointer-events-none">
        <canvas
          ref={subtitlePreviewCanvasRef}
          className="w-full h-full object-contain pointer-events-none"
        />
        {showPreview && status !== 'recording' && (
          <button
            type="button"
            onPointerDown={startSubtitleInteraction}
            title="Arrastrar posición de subtítulos"
            style={{
              left: `${subtitleStyle.x * 100}%`,
              top: `${subtitleStyle.y * 100}%`,
            }}
            className="absolute -translate-x-1/2 -translate-y-1/2 px-3 py-1 rounded border border-dashed border-blue-400/45 bg-transparent hover:border-blue-400 text-[10px] font-mono text-blue-300/0 hover:text-blue-200 hover:bg-black/45 cursor-grab active:cursor-grabbing pointer-events-auto transition-colors whitespace-nowrap"
          >
            Mover subtítulo
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col flex-1 min-w-0 min-h-0 bg-[#0C0E12]">
      {/* Stage Top Utility Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 border-b border-white/[0.07] bg-[#101319]">
        <div className="flex items-center gap-3 text-xs text-slate-400">
          <span className="font-medium text-slate-200">
            {captureMode === 'fullscreen' && 'Modo: Pantalla completa'}
            {captureMode === 'window' && 'Modo: Ventana'}
            {captureMode === 'custom' && 'Modo: Área personalizada'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono text-slate-300">
            Salida {outputSize.width} × {outputSize.height} px
          </span>
          {cameraConfig.enabled && (
            <>
              <span aria-hidden="true">·</span>
              <span>Arrastra o redimensiona la cámara directamente en el visor</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {captureMode === 'custom' && (
            <div className="flex items-center gap-1 bg-white/[0.04] p-0.5 rounded-md border border-white/[0.07]">
              {(['free', '16:9', '4:3', '9:16', '1:1'] as const).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => applyCropPreset(preset)}
                  className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                    cropAspectPreset === preset
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {preset === 'free' ? 'Libre' : preset}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setPreviewFinalOutput((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
              previewFinalOutput
                ? 'bg-blue-600/20 border-blue-500/40 text-blue-300'
                : 'bg-white/[0.04] border-white/[0.08] text-slate-300 hover:bg-white/[0.08]'
            }`}
          >
            {previewFinalOutput ? (
              <>
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Modo interactivo
              </>
            ) : (
              <>
                <Eye className="w-3.5 h-3.5" />
                Vista previa final
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Centered Stage Canvas Area */}
      <div className="relative flex-1 min-h-0 flex items-center justify-center p-5 studio-stage-grid overflow-hidden">
        <div
          ref={stageBoxRef}
          style={{
            aspectRatio: `${stageAspect}`,
          }}
          className="relative w-full max-w-full max-h-full rounded-lg border border-white/[0.1] bg-[#0B0D11] shadow-2xl overflow-hidden flex items-center justify-center"
        >
          {previewFinalOutput ? (
            <canvas
              ref={mirrorCanvasRef}
              className="w-full h-full object-contain bg-[#090B0E]"
            />
          ) : (
            <>
              {/* Background Screen Stream or Standby Canvas */}
              {hasScreenStream ? (
                <video
                  ref={screenVideoElRef}
                  muted
                  playsInline
                  autoPlay
                  className="w-full h-full object-contain pointer-events-none select-none"
                />
              ) : (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-5 p-6 text-center bg-[#0D1016]">
                  <div className="w-14 h-14 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-slate-300">
                    <Monitor className="w-7 h-7" />
                  </div>
                  <div className="space-y-1.5 max-w-md">
                    <h2 className="text-base font-semibold text-slate-100">
                      Selecciona una fuente de pantalla para comenzar
                    </h2>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Elige pantalla completa, una ventana específica o delimita un área personalizada.
                      Puedes colocar y configurar la máscara de tu cámara desde ahora.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 relative z-30">
                    <button
                      type="button"
                      onClick={() => {
                        onChangeCaptureMode('fullscreen');
                        onSelectScreenSource('fullscreen');
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Monitor className="w-4 h-4" />
                      Compartir pantalla
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onChangeCaptureMode('window');
                        onSelectScreenSource('window');
                      }}
                      className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-200 bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] rounded-lg transition-colors whitespace-nowrap"
                    >
                      Elegir ventana
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onChangeCaptureMode('custom');
                        onSelectScreenSource('custom');
                      }}
                      className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-200 bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Crop className="w-3.5 h-3.5" />
                      Área personalizada
                    </button>
                  </div>
                </div>
              )}

              {/* Output Frame Container: Full Stage OR Custom Crop Area */}
              {isCustomCropEditing ? (
                <>
                  {/* Darkened regions outside custom crop rectangle */}
                  <div
                    className="absolute inset-x-0 top-0 bg-black/60 pointer-events-none z-10"
                    style={{ height: `${cropRect.y * 100}%` }}
                  />
                  <div
                    className="absolute inset-x-0 bottom-0 bg-black/60 pointer-events-none z-10"
                    style={{ height: `${Math.max(0, 1 - cropRect.y - cropRect.height) * 100}%` }}
                  />
                  <div
                    className="absolute left-0 bg-black/60 pointer-events-none z-10"
                    style={{
                      top: `${cropRect.y * 100}%`,
                      height: `${cropRect.height * 100}%`,
                      width: `${cropRect.x * 100}%`,
                    }}
                  />
                  <div
                    className="absolute right-0 bg-black/60 pointer-events-none z-10"
                    style={{
                      top: `${cropRect.y * 100}%`,
                      height: `${cropRect.height * 100}%`,
                      width: `${Math.max(0, 1 - cropRect.x - cropRect.width) * 100}%`,
                    }}
                  />

                  {/* Active Crop Box + Camera inside it */}
                  <div
                    data-output-frame="true"
                    style={{
                      left: `${cropRect.x * 100}%`,
                      top: `${cropRect.y * 100}%`,
                      width: `${cropRect.width * 100}%`,
                      height: `${cropRect.height * 100}%`,
                    }}
                    className="absolute z-20 border-2 border-blue-500 shadow-[0_0_0_1px_rgba(0,0,0,0.6)] pointer-events-none"
                  >
                    {/* Crop drag handle bar */}
                    <button
                      type="button"
                      onPointerDown={(e) => startCropInteraction(e, 'move')}
                      title="Arrastrar área personalizada"
                      className="absolute -top-7 left-0 inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-blue-600 text-white text-[11px] font-medium cursor-move whitespace-nowrap shadow pointer-events-auto"
                    >
                      <Move className="w-3 h-3" />
                      Área · {outputSize.width}×{outputSize.height}
                    </button>

                    {/* 8 Crop Resize Handles */}
                    {(
                      [
                        { id: 'nw', cls: '-top-1.5 -left-1.5 cursor-nwse-resize' },
                        { id: 'ne', cls: '-top-1.5 -right-1.5 cursor-nesw-resize' },
                        { id: 'sw', cls: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
                        { id: 'se', cls: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
                        { id: 'n', cls: '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                        { id: 's', cls: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                        { id: 'w', cls: 'top-1/2 -translate-y-1/2 -left-1.5 cursor-ew-resize' },
                        { id: 'e', cls: 'top-1/2 -translate-y-1/2 -right-1.5 cursor-ew-resize' },
                      ] as { id: DragHandle; cls: string }[]
                    ).map((handle) => (
                      <div
                        key={handle.id}
                        onPointerDown={(e) => startCropInteraction(e, handle.id)}
                        className={`absolute w-3 h-3 bg-blue-500 border-2 border-white rounded-sm z-30 pointer-events-auto ${handle.cls}`}
                      />
                    ))}

                    {renderCameraOverlay()}
                    {renderSubtitleOverlay()}
                  </div>
                </>
              ) : (
                <div data-output-frame="true" className="absolute inset-0 z-20 pointer-events-none">
                  {renderCameraOverlay()}
                  {renderSubtitleOverlay()}
                </div>
              )}
            </>
          )}

          {/* Countdown overlay */}
          {status === 'countdown' && countdownValue > 0 && (
            <div className="absolute inset-0 z-40 bg-black/65 backdrop-blur-xs flex flex-col items-center justify-center gap-2">
              <span className="font-mono text-7xl font-bold text-white tabular-nums">
                {countdownValue}
              </span>
              <span className="text-sm font-medium text-slate-300">
                Preparando grabación...
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
