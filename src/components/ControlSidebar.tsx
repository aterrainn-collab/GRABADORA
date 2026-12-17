import {
  AlertTriangle,
  AppWindow,
  Camera,
  Crop,
  FlipHorizontal,
  Lock,
  Mic,
  Monitor,
  RefreshCw,
  Unlock,
  Volume2,
} from 'lucide-react';
import type {
  AudioSourceState,
  CameraOverlayConfig,
  CaptureMode,
  CropRect,
  MaskType,
  MediaDeviceOption,
  PolygonPreset,
} from '../types/recorder';
import type { SubtitleStyleConfig } from '../types/subtitles';
import { PolygonVertexEditor } from './PolygonVertexEditor';
import { SubtitlePanel } from './SubtitlePanel';
import type { SidebarTab } from './TopBar';

interface ControlSidebarProps {
  activeTab: SidebarTab;
  onChangeTab: (tab: SidebarTab) => void;

  // Screen source
  captureMode: CaptureMode;
  onChangeCaptureMode: (mode: CaptureMode) => void;
  hasScreenStream: boolean;
  screenLabel: string;
  screenDimensions: { width: number; height: number };
  onSelectScreenSource: (mode?: CaptureMode) => void;
  cropRect: CropRect;
  onResetCropRect: () => void;

  // Devices
  cameras: MediaDeviceOption[];
  microphones: MediaDeviceOption[];
  selectedMicId: string;
  onSelectMicId: (id: string) => void;
  onRefreshDevices: () => void;

  // Camera
  cameraConfig: CameraOverlayConfig;
  onChangeCameraConfig: (updater: (prev: CameraOverlayConfig) => CameraOverlayConfig) => void;

  // Audio
  systemAudio: AudioSourceState;
  onChangeSystemAudio: (updater: (prev: AudioSourceState) => AudioSourceState) => void;
  screenHasAudioTrack: boolean;
  micAudio: AudioSourceState;
  onChangeMicAudio: (updater: (prev: AudioSourceState) => AudioSourceState) => void;

  // Subtitles
  subtitleStyle: SubtitleStyleConfig;
  onChangeSubtitleStyle: (updater: (prev: SubtitleStyleConfig) => SubtitleStyleConfig) => void;
  dictationSupported: boolean;
  isListeningTest: boolean;
  dictationError: string | null;
  onToggleTestDictation: () => void;
  onReplaySubtitleAnim: () => void;
}

const POLYGON_PRESETS: {
  id: PolygonPreset;
  label: string;
  sides: number;
  rotation: number;
  starDepth: number;
}[] = [
  { id: 'triangle', label: 'Triángulo', sides: 3, rotation: 0, starDepth: 0 },
  { id: 'diamond', label: 'Rombo', sides: 4, rotation: 0, starDepth: 0 },
  { id: 'pentagon', label: 'Pentágono', sides: 5, rotation: 0, starDepth: 0 },
  { id: 'hexagon', label: 'Hexágono', sides: 6, rotation: 0, starDepth: 0 },
  { id: 'octagon', label: 'Octágono', sides: 8, rotation: 22.5, starDepth: 0 },
  { id: 'star', label: 'Estrella', sides: 5, rotation: 0, starDepth: 0.5 },
  { id: 'custom', label: 'Personalizado', sides: 5, rotation: 0, starDepth: 0 },
];

const BORDER_COLORS = ['#F4F5F7', '#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#0C0E12'];

export function ControlSidebar({
  activeTab,
  onChangeTab,
  captureMode,
  onChangeCaptureMode,
  hasScreenStream,
  screenLabel,
  screenDimensions,
  onSelectScreenSource,
  cropRect,
  onResetCropRect,
  cameras,
  microphones,
  selectedMicId,
  onSelectMicId,
  onRefreshDevices,
  cameraConfig,
  onChangeCameraConfig,
  systemAudio,
  onChangeSystemAudio,
  screenHasAudioTrack,
  micAudio,
  onChangeMicAudio,
  subtitleStyle,
  onChangeSubtitleStyle,
  dictationSupported,
  isListeningTest,
  dictationError,
  onToggleTestDictation,
  onReplaySubtitleAnim,
}: ControlSidebarProps) {
  const applyPolygonPreset = (presetId: PolygonPreset) => {
    const preset = POLYGON_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    onChangeCameraConfig((prev) => ({
      ...prev,
      maskType: 'polygon',
      polygonPreset: preset.id,
      polygonSides: preset.sides,
      polygonRotation: preset.rotation,
      starDepth: preset.starDepth,
    }));
  };

  const snapCamera = (pos: 'tl' | 'tr' | 'bl' | 'br' | 'center') => {
    const margin = 0.03;
    onChangeCameraConfig((prev) => {
      switch (pos) {
        case 'tl':
          return { ...prev, x: margin, y: margin };
        case 'tr':
          return { ...prev, x: 1 - prev.width - margin, y: margin };
        case 'bl':
          return { ...prev, x: margin, y: 1 - prev.height - margin };
        case 'br':
          return { ...prev, x: 1 - prev.width - margin, y: 1 - prev.height - margin };
        case 'center':
          return { ...prev, x: (1 - prev.width) / 2, y: (1 - prev.height) / 2 };
      }
    });
  };

  const setCameraScale = (widthPct: number) => {
    const nextW = Math.max(0.1, Math.min(0.65, widthPct / 100));
    onChangeCameraConfig((prev) => {
      const ratio = prev.width > 0 ? prev.height / prev.width : 1;
      const nextH = prev.lockAspect ? Math.min(0.8, nextW * ratio) : prev.height;
      return {
        ...prev,
        width: nextW,
        height: nextH,
        x: Math.min(prev.x, 1 - nextW),
        y: Math.min(prev.y, 1 - nextH),
      };
    });
  };

  return (
    <aside className="w-full lg:w-[340px] shrink-0 border-t lg:border-t-0 lg:border-l border-white/[0.08] bg-[#12151C] flex flex-col min-h-0">
      {/* Sidebar Segmented Switch */}
      <div className="p-3 border-b border-white/[0.07]">
        <div className="grid grid-cols-3 gap-1 p-1 bg-[#0C0E12] rounded-lg border border-white/[0.06]">
          <button
            type="button"
            onClick={() => onChangeTab('sources')}
            className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'sources'
                ? 'bg-[#1D222D] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Fuentes
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('camera')}
            className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'camera'
                ? 'bg-[#1D222D] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Cámara
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('subtitles')}
            className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'subtitles'
                ? 'bg-[#1D222D] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Subtítulos
          </button>
        </div>
      </div>

      {/* Scrollable Inspector Content */}
      <div className="flex-1 overflow-y-auto studio-scroll divide-y divide-white/[0.07]">
        {activeTab === 'subtitles' ? (
          <SubtitlePanel
            style={subtitleStyle}
            onChangeStyle={onChangeSubtitleStyle}
            dictationSupported={dictationSupported}
            isListeningTest={isListeningTest}
            dictationError={dictationError}
            onToggleTestDictation={onToggleTestDictation}
            onReplayPreviewAnim={onReplaySubtitleAnim}
          />
        ) : activeTab === 'sources' ? (
          <>
            {/* 1. Screen / Window / Custom Area */}
            <section className="p-4 space-y-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-200 tracking-wide">
                  Captura de pantalla
                </h3>
                {hasScreenStream && (
                  <span className="font-mono text-[11px] text-emerald-400">
                    {screenDimensions.width}×{screenDimensions.height}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'fullscreen', label: 'Pantalla', Icon: Monitor },
                    { id: 'window', label: 'Ventana', Icon: AppWindow },
                    { id: 'custom', label: 'Área', Icon: Crop },
                  ] as const
                ).map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onChangeCaptureMode(id)}
                    className={`flex flex-col items-center justify-center gap-1.5 py-2.5 px-2 rounded-lg border text-xs font-medium transition-colors ${
                      captureMode === id
                        ? 'bg-blue-600/15 border-blue-500/50 text-blue-300'
                        : 'bg-[#171B24] border-white/[0.07] text-slate-400 hover:text-slate-200 hover:border-white/[0.14]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="whitespace-nowrap">{label}</span>
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => onSelectScreenSource(captureMode)}
                className="w-full py-2 px-3 rounded-lg text-xs font-medium bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.09] text-slate-100 transition-colors flex items-center justify-center gap-2"
              >
                <Monitor className="w-3.5 h-3.5" />
                {hasScreenStream ? 'Cambiar fuente de pantalla' : 'Seleccionar fuente de pantalla'}
              </button>

              {hasScreenStream && screenLabel && (
                <p className="text-[11px] text-slate-400 truncate" title={screenLabel}>
                  Origen activo: <span className="text-slate-200">{screenLabel}</span>
                </p>
              )}

              {captureMode === 'custom' && (
                <div className="pt-1 space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Recorte activo (arrastra en el visor)</span>
                    <button
                      type="button"
                      onClick={onResetCropRect}
                      className="text-blue-400 hover:text-blue-300 font-medium"
                    >
                      Restablecer
                    </button>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 font-mono text-[11px] text-slate-300 bg-[#0C0E12] p-2 rounded-md border border-white/[0.06]">
                    <div>X {Math.round(cropRect.x * 100)}%</div>
                    <div>Y {Math.round(cropRect.y * 100)}%</div>
                    <div>An {Math.round(cropRect.width * 100)}%</div>
                    <div>Al {Math.round(cropRect.height * 100)}%</div>
                  </div>
                </div>
              )}
            </section>

            {/* 2. Camera Source */}
            <section className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Camera className="w-4 h-4 text-slate-400" />
                  <h3 className="text-xs font-semibold text-slate-200">Cámara</h3>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cameraConfig.enabled}
                    onChange={(e) =>
                      onChangeCameraConfig((prev) => ({ ...prev, enabled: e.target.checked }))
                    }
                    className="sr-only peer"
                  />
                  <div className="w-9 h-5 bg-white/10 rounded-full peer peer-checked:bg-blue-600 relative transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-4 after:h-4 after:bg-white after:rounded-full after:transition-transform peer-checked:after:translate-x-4" />
                </label>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={cameraConfig.deviceId}
                  disabled={!cameraConfig.enabled}
                  onChange={(e) =>
                    onChangeCameraConfig((prev) => ({ ...prev, deviceId: e.target.value }))
                  }
                  className="flex-1 min-w-0 bg-[#0C0E12] border border-white/[0.1] rounded-lg px-2.5 py-2 text-xs text-slate-200 disabled:opacity-45 focus:outline-none focus:border-blue-500"
                >
                  {cameras.length === 0 ? (
                    <option value="">Sin cámaras detectadas</option>
                  ) : (
                    cameras.map((cam) => (
                      <option key={cam.deviceId} value={cam.deviceId}>
                        {cam.label}
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  onClick={onRefreshDevices}
                  title="Actualizar dispositivos"
                  className="p-2 rounded-lg bg-[#171B24] border border-white/[0.08] text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                disabled={!cameraConfig.enabled}
                onClick={() =>
                  onChangeCameraConfig((prev) => ({ ...prev, mirror: !prev.mirror }))
                }
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg border text-xs transition-colors disabled:opacity-45 ${
                  cameraConfig.mirror
                    ? 'bg-blue-600/10 border-blue-500/35 text-blue-200'
                    : 'bg-[#171B24] border-white/[0.07] text-slate-300'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <FlipHorizontal className="w-3.5 h-3.5" />
                  Reflejar cámara (espejo)
                </span>
                <span className="font-mono text-[11px]">{cameraConfig.mirror ? 'Sí' : 'No'}</span>
              </button>
            </section>

            {/* 3. System / Desktop Audio */}
            <section className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Volume2 className="w-4 h-4 text-slate-400" />
                  <h3 className="text-xs font-semibold text-slate-200">Audio del equipo</h3>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={systemAudio.enabled}
                    onChange={(e) =>
                      onChangeSystemAudio((prev) => ({ ...prev, enabled: e.target.checked }))
                    }
                    className="sr-only peer"
                  />
                  <div className="w-9 h-5 bg-white/10 rounded-full peer peer-checked:bg-blue-600 relative transition-colors after:content-[''] after:top-0.5 after:left-0.5 after:w-4 after:h-4 after:bg-white after:rounded-full after:transition-transform peer-checked:after:translate-x-4" />
                </label>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Volumen de salida del sistema</span>
                  <span className="font-mono text-slate-200">
                    {Math.round(systemAudio.gain * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(systemAudio.gain * 100)}
                  disabled={!systemAudio.enabled}
                  onChange={(e) =>
                    onChangeSystemAudio((prev) => ({
                      ...prev,
                      gain: Number(e.target.value) / 100,
                    }))
                  }
                  className="w-full studio-slider disabled:opacity-40"
                />
                {/* Live VU meter */}
                <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
                  <div
                    style={{ width: `${Math.round(systemAudio.level * 100)}%` }}
                    className="h-full bg-emerald-500 transition-[width] duration-75"
                  />
                </div>
              </div>

              {hasScreenStream && !screenHasAudioTrack && systemAudio.enabled && (
                <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-200 leading-relaxed">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
                  <span>
                    La fuente actual no envía audio del equipo. Al elegir pantalla o pestaña, marca la
                    casilla «Compartir audio».
                  </span>
                </div>
              )}
            </section>

            {/* 4. Microphone */}
            <section className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Mic className="w-4 h-4 text-slate-400" />
                  <h3 className="text-xs font-semibold text-slate-200">Micrófono</h3>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={micAudio.enabled}
                    onChange={(e) =>
                      onChangeMicAudio((prev) => ({ ...prev, enabled: e.target.checked }))
                    }
                    className="sr-only peer"
                  />
                  <div className="w-9 h-5 bg-white/10 rounded-full peer peer-checked:bg-blue-600 relative transition-colors after:content-[''] after:top-0.5 after:left-0.5 after:w-4 after:h-4 after:bg-white after:rounded-full after:transition-transform peer-checked:after:translate-x-4" />
                </label>
              </div>

              <select
                value={selectedMicId}
                disabled={!micAudio.enabled}
                onChange={(e) => onSelectMicId(e.target.value)}
                className="w-full bg-[#0C0E12] border border-white/[0.1] rounded-lg px-2.5 py-2 text-xs text-slate-200 disabled:opacity-45 focus:outline-none focus:border-blue-500"
              >
                {microphones.length === 0 ? (
                  <option value="">Sin micrófonos detectados</option>
                ) : (
                  microphones.map((mic) => (
                    <option key={mic.deviceId} value={mic.deviceId}>
                      {mic.label}
                    </option>
                  ))
                )}
              </select>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Ganancia del micrófono</span>
                  <span className="font-mono text-slate-200">
                    {Math.round(micAudio.gain * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={150}
                  value={Math.round(micAudio.gain * 100)}
                  disabled={!micAudio.enabled}
                  onChange={(e) =>
                    onChangeMicAudio((prev) => ({
                      ...prev,
                      gain: Number(e.target.value) / 100,
                    }))
                  }
                  className="w-full studio-slider disabled:opacity-40"
                />
                <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
                  <div
                    style={{ width: `${Math.round(micAudio.level * 100)}%` }}
                    className="h-full bg-blue-500 transition-[width] duration-75"
                  />
                </div>
              </div>
            </section>
          </>
        ) : (
          <>
            {/* Camera Mask Shape */}
            <section className="p-4 space-y-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-200">Máscara de la cámara</h3>
                {!cameraConfig.enabled && (
                  <button
                    type="button"
                    onClick={() => onChangeCameraConfig((prev) => ({ ...prev, enabled: true }))}
                    className="text-[11px] font-medium text-blue-400 hover:text-blue-300"
                  >
                    Activar cámara
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'circle', label: 'Circular' },
                    { id: 'rounded', label: 'Cuadrada' },
                    { id: 'polygon', label: 'Polígono' },
                  ] as { id: MaskType; label: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      onChangeCameraConfig((prev) => ({ ...prev, maskType: item.id }))
                    }
                    className={`py-2 px-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                      cameraConfig.maskType === item.id
                        ? 'bg-blue-600/15 border-blue-500/50 text-blue-300'
                        : 'bg-[#171B24] border-white/[0.07] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {cameraConfig.maskType === 'rounded' && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Redondeo de esquinas</span>
                    <span className="font-mono text-slate-200">{cameraConfig.borderRadius}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={50}
                    value={cameraConfig.borderRadius}
                    onChange={(e) =>
                      onChangeCameraConfig((prev) => ({
                        ...prev,
                        borderRadius: Number(e.target.value),
                      }))
                    }
                    className="w-full studio-slider"
                  />
                  <div className="flex items-center gap-1.5">
                    {[
                      { label: 'Recto', val: 0 },
                      { label: 'Suave', val: 16 },
                      { label: 'Cápsula', val: 38 },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          onChangeCameraConfig((prev) => ({ ...prev, borderRadius: preset.val }))
                        }
                        className="flex-1 py-1 text-[11px] rounded bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 transition-colors"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {cameraConfig.maskType === 'polygon' && (
                <div className="space-y-3 pt-1">
                  <div className="grid grid-cols-2 gap-1.5">
                    {POLYGON_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPolygonPreset(preset.id)}
                        className={`px-2.5 py-1.5 rounded-md border text-xs font-medium text-left transition-colors ${
                          cameraConfig.polygonPreset === preset.id
                            ? 'bg-blue-600/15 border-blue-500/50 text-blue-300'
                            : 'bg-[#171B24] border-white/[0.07] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  {cameraConfig.polygonPreset === 'custom' ? (
                    <PolygonVertexEditor
                      points={cameraConfig.customPoints}
                      onChange={(pts) =>
                        onChangeCameraConfig((prev) => ({ ...prev, customPoints: pts }))
                      }
                    />
                  ) : (
                    <div className="space-y-2.5 pt-1">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span>Número de lados</span>
                          <span className="font-mono text-slate-200">
                            {cameraConfig.polygonSides}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={3}
                          max={12}
                          value={cameraConfig.polygonSides}
                          onChange={(e) =>
                            onChangeCameraConfig((prev) => ({
                              ...prev,
                              polygonSides: Number(e.target.value),
                            }))
                          }
                          className="w-full studio-slider"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span>Rotación</span>
                          <span className="font-mono text-slate-200">
                            {Math.round(cameraConfig.polygonRotation)}°
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={360}
                          value={cameraConfig.polygonRotation}
                          onChange={(e) =>
                            onChangeCameraConfig((prev) => ({
                              ...prev,
                              polygonRotation: Number(e.target.value),
                            }))
                          }
                          className="w-full studio-slider"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span>Puntas de estrella</span>
                          <span className="font-mono text-slate-200">
                            {Math.round(cameraConfig.starDepth * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={65}
                          value={Math.round(cameraConfig.starDepth * 100)}
                          onChange={(e) =>
                            onChangeCameraConfig((prev) => ({
                              ...prev,
                              starDepth: Number(e.target.value) / 100,
                            }))
                          }
                          className="w-full studio-slider"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Opacity, Size & Border */}
            <section className="p-4 space-y-3.5">
              <h3 className="text-xs font-semibold text-slate-200">Opacidad, tamaño y borde</h3>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Opacidad de la cámara</span>
                  <span className="font-mono text-slate-200">
                    {Math.round(cameraConfig.opacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={Math.round(cameraConfig.opacity * 100)}
                  onChange={(e) =>
                    onChangeCameraConfig((prev) => ({
                      ...prev,
                      opacity: Number(e.target.value) / 100,
                    }))
                  }
                  className="w-full studio-slider"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Tamaño en pantalla</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onChangeCameraConfig((prev) => ({ ...prev, lockAspect: !prev.lockAspect }))
                      }
                      title="Bloquear proporción al redimensionar"
                      className="inline-flex items-center gap-1 text-[11px] text-slate-300 hover:text-white"
                    >
                      {cameraConfig.lockAspect ? (
                        <Lock className="w-3 h-3 text-blue-400" />
                      ) : (
                        <Unlock className="w-3 h-3 text-slate-500" />
                      )}
                      {cameraConfig.lockAspect ? 'Proporción fija' : 'Libre'}
                    </button>
                    <span className="font-mono text-slate-200">
                      {Math.round(cameraConfig.width * 100)}%
                    </span>
                  </div>
                </div>
                <input
                  type="range"
                  min={10}
                  max={65}
                  value={Math.round(cameraConfig.width * 100)}
                  onChange={(e) => setCameraScale(Number(e.target.value))}
                  className="w-full studio-slider"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Grosor de borde</span>
                  <span className="font-mono text-slate-200">{cameraConfig.borderWidth} px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={10}
                  value={cameraConfig.borderWidth}
                  onChange={(e) =>
                    onChangeCameraConfig((prev) => ({
                      ...prev,
                      borderWidth: Number(e.target.value),
                    }))
                  }
                  className="w-full studio-slider"
                />
                <div className="flex items-center gap-2 pt-1">
                  {BORDER_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() =>
                        onChangeCameraConfig((prev) => ({ ...prev, borderColor: color }))
                      }
                      style={{ backgroundColor: color }}
                      aria-label={`Color de borde ${color}`}
                      className={`w-6 h-6 rounded-full border-2 transition-transform ${
                        cameraConfig.borderColor === color
                          ? 'border-blue-500 scale-110'
                          : 'border-white/20 hover:scale-105'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </section>

            {/* Quick Position Snapping */}
            <section className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-200">Posición rápida</h3>
                <span className="font-mono text-[11px] text-slate-400">
                  {Math.round(cameraConfig.x * 100)}%, {Math.round(cameraConfig.y * 100)}%
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => snapCamera('tl')}
                  className="py-1.5 px-2 text-[11px] rounded bg-[#171B24] border border-white/[0.07] hover:border-white/[0.18] text-slate-300"
                >
                  Sup. Izq.
                </button>
                <button
                  type="button"
                  onClick={() => snapCamera('center')}
                  className="py-1.5 px-2 text-[11px] rounded bg-[#171B24] border border-white/[0.07] hover:border-white/[0.18] text-slate-300"
                >
                  Centro
                </button>
                <button
                  type="button"
                  onClick={() => snapCamera('tr')}
                  className="py-1.5 px-2 text-[11px] rounded bg-[#171B24] border border-white/[0.07] hover:border-white/[0.18] text-slate-300"
                >
                  Sup. Der.
                </button>
                <button
                  type="button"
                  onClick={() => snapCamera('bl')}
                  className="py-1.5 px-2 text-[11px] rounded bg-[#171B24] border border-white/[0.07] hover:border-white/[0.18] text-slate-300"
                >
                  Inf. Izq.
                </button>
                <div />
                <button
                  type="button"
                  onClick={() => snapCamera('br')}
                  className="py-1.5 px-2 text-[11px] rounded bg-[#171B24] border border-white/[0.07] hover:border-white/[0.18] text-slate-300"
                >
                  Inf. Der.
                </button>
              </div>
            </section>
          </>
        )}
      </div>
    </aside>
  );
}
