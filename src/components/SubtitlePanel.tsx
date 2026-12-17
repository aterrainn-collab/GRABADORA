import { AlertTriangle, Mic, MicOff, Play, RotateCcw, Subtitles } from 'lucide-react';
import type {
  SubtitleAnimation,
  SubtitleFontFamily,
  SubtitlePositionPreset,
  SubtitleStyleConfig,
} from '../types/subtitles';

interface SubtitlePanelProps {
  style: SubtitleStyleConfig;
  onChangeStyle: (updater: (prev: SubtitleStyleConfig) => SubtitleStyleConfig) => void;
  dictationSupported: boolean;
  isListeningTest: boolean;
  dictationError: string | null;
  onToggleTestDictation: () => void;
  onReplayPreviewAnim: () => void;
}

const FONT_OPTIONS: { value: SubtitleFontFamily; label: string }[] = [
  { value: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans' },
  { value: 'Montserrat', label: 'Montserrat' },
  { value: 'Bebas Neue', label: 'Bebas Neue (Impacto)' },
  { value: 'Lora', label: 'Lora (Editorial)' },
  { value: 'JetBrains Mono', label: 'JetBrains Mono' },
  { value: 'Arial', label: 'Arial (Sistema)' },
];

const TEXT_COLORS = ['#FFFFFF', '#FDE047', '#38BDF8', '#4ADE80', '#FB7185', '#F97316'];

const ANIMATIONS: { id: SubtitleAnimation; label: string }[] = [
  { id: 'none', label: 'Sin animación' },
  { id: 'fade', label: 'Desvanecer' },
  { id: 'pop', label: 'Pop / Escala' },
  { id: 'slide-up', label: 'Deslizar arriba' },
  { id: 'karaoke', label: 'Karaoke' },
];

export function SubtitlePanel({
  style,
  onChangeStyle,
  dictationSupported,
  isListeningTest,
  dictationError,
  onToggleTestDictation,
  onReplayPreviewAnim,
}: SubtitlePanelProps) {
  const applyPositionPreset = (preset: SubtitlePositionPreset) => {
    const y = preset === 'top' ? 0.12 : preset === 'center' ? 0.5 : 0.86;
    onChangeStyle((prev) => ({
      ...prev,
      positionPreset: preset,
      x: 0.5,
      y,
    }));
  };

  return (
    <div className="divide-y divide-white/[0.07]">
      {/* 1. Voice Dictation (es-MX) */}
      <section className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Subtitles className="w-4 h-4 text-slate-400" />
            <h3 className="text-xs font-semibold text-slate-200">Dictado por voz (es-MX)</h3>
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={style.enabled}
              onChange={(e) =>
                onChangeStyle((prev) => ({ ...prev, enabled: e.target.checked }))
              }
              className="sr-only peer"
            />
            <div className="w-9 h-5 bg-white/10 rounded-full peer peer-checked:bg-blue-600 relative transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-4 after:h-4 after:bg-white after:rounded-full after:transition-transform peer-checked:after:translate-x-4" />
          </label>
        </div>

        <p className="text-[11px] text-slate-400 leading-relaxed">
          Transcribe tu voz automáticamente en español de México durante la grabación. Los
          subtítulos se editan al terminar y solo se incrustan si los exportas.
        </p>

        {!dictationSupported && (
          <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-200 leading-relaxed">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
            <span>
              Este navegador no admite Web Speech API. Usa Google Chrome para dictado en vivo;
              igualmente podrás crear y editar subtítulos manualmente al finalizar.
            </span>
          </div>
        )}

        {dictationError && (
          <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/25 text-[11px] text-red-300 leading-relaxed">
            {dictationError}
          </div>
        )}

        {dictationSupported && (
          <button
            type="button"
            onClick={onToggleTestDictation}
            className={`w-full py-2 px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-2 transition-colors ${
              isListeningTest
                ? 'bg-red-600/20 border-red-500/50 text-red-200 hover:bg-red-600/30'
                : 'bg-white/[0.06] border-white/[0.08] text-slate-200 hover:bg-white/[0.11]'
            }`}
          >
            {isListeningTest ? (
              <>
                <MicOff className="w-3.5 h-3.5" />
                Detener prueba de dictado
              </>
            ) : (
              <>
                <Mic className="w-3.5 h-3.5" />
                Probar dictado (es-MX) en vista previa
              </>
            )}
          </button>
        )}
      </section>

      {/* 2. Live Preview Control */}
      <section className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-200">Vista previa en el visor</h3>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={style.showPreviewOnStage}
              onChange={(e) =>
                onChangeStyle((prev) => ({ ...prev, showPreviewOnStage: e.target.checked }))
              }
              className="sr-only peer"
            />
            <div className="w-9 h-5 bg-white/10 rounded-full peer peer-checked:bg-blue-600 relative transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-4 after:h-4 after:bg-white after:rounded-full after:transition-transform peer-checked:after:translate-x-4" />
          </label>
        </div>

        <textarea
          rows={2}
          value={style.previewText}
          onChange={(e) =>
            onChangeStyle((prev) => ({ ...prev, previewText: e.target.value }))
          }
          placeholder="Escribe aquí un texto para probar el estilo..."
          className="w-full bg-[#0C0E12] border border-white/[0.1] rounded-lg px-2.5 py-2 text-xs text-slate-200 focus:outline-none focus:border-blue-500 resize-none"
        />

        <button
          type="button"
          onClick={onReplayPreviewAnim}
          className="w-full py-1.5 px-3 rounded-lg bg-[#171B24] hover:bg-white/[0.08] border border-white/[0.07] text-xs text-slate-300 flex items-center justify-center gap-1.5 transition-colors"
        >
          <Play className="w-3 h-3 fill-current" />
          Reproducir animación en visor
        </button>
      </section>

      {/* 3. Position & Max Lines */}
      <section className="p-4 space-y-3.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-200">Posición y filas</h3>
          <span className="font-mono text-[11px] text-slate-400">
            {Math.round(style.x * 100)}%, {Math.round(style.y * 100)}%
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { id: 'top', label: 'Arriba' },
              { id: 'center', label: 'Centro' },
              { id: 'bottom', label: 'Abajo' },
            ] as { id: SubtitlePositionPreset; label: string }[]
          ).map((pos) => (
            <button
              key={pos.id}
              type="button"
              onClick={() => applyPositionPreset(pos.id)}
              className={`py-1.5 px-2 rounded-md border text-xs font-medium transition-colors ${
                style.positionPreset === pos.id
                  ? 'bg-blue-600/15 border-blue-500/50 text-blue-300'
                  : 'bg-[#171B24] border-white/[0.07] text-slate-400 hover:text-slate-200'
              }`}
            >
              {pos.label}
            </button>
          ))}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Posición vertical (o arrastra en el visor)</span>
            <span className="font-mono text-slate-200">{Math.round(style.y * 100)}%</span>
          </div>
          <input
            type="range"
            min={8}
            max={94}
            value={Math.round(style.y * 100)}
            onChange={(e) =>
              onChangeStyle((prev) => ({
                ...prev,
                positionPreset: 'custom',
                y: Number(e.target.value) / 100,
              }))
            }
            className="w-full studio-slider"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Ancho máximo del bloque</span>
            <span className="font-mono text-slate-200">{style.maxWidthPct}%</span>
          </div>
          <input
            type="range"
            min={45}
            max={95}
            value={style.maxWidthPct}
            onChange={(e) =>
              onChangeStyle((prev) => ({ ...prev, maxWidthPct: Number(e.target.value) }))
            }
            className="w-full studio-slider"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Máximo de filas</span>
            <span className="font-mono text-slate-200">{style.maxLines}</span>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {[1, 2, 3, 4].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => onChangeStyle((prev) => ({ ...prev, maxLines: n }))}
                className={`py-1.5 rounded-md border text-xs font-mono font-medium transition-colors ${
                  style.maxLines === n
                    ? 'bg-blue-600/15 border-blue-500/50 text-blue-300'
                    : 'bg-[#171B24] border-white/[0.07] text-slate-400 hover:text-slate-200'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Font, Size & Text Color */}
      <section className="p-4 space-y-3.5">
        <h3 className="text-xs font-semibold text-slate-200">Fuente, tamaño y color</h3>

        <select
          value={style.fontFamily}
          onChange={(e) =>
            onChangeStyle((prev) => ({
              ...prev,
              fontFamily: e.target.value as SubtitleFontFamily,
            }))
          }
          className="w-full bg-[#0C0E12] border border-white/[0.1] rounded-lg px-2.5 py-2 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
        >
          {FONT_OPTIONS.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Tamaño</span>
            <span className="font-mono text-slate-200">{style.fontSize} px</span>
          </div>
          <input
            type="range"
            min={18}
            max={80}
            value={style.fontSize}
            onChange={(e) =>
              onChangeStyle((prev) => ({ ...prev, fontSize: Number(e.target.value) }))
            }
            className="w-full studio-slider"
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-400">Color de texto</span>
          <div className="flex items-center gap-1.5">
            {TEXT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => onChangeStyle((prev) => ({ ...prev, color: c }))}
                style={{ backgroundColor: c }}
                aria-label={`Color de texto ${c}`}
                className={`w-5 h-5 rounded-full border-2 transition-transform ${
                  style.color.toUpperCase() === c
                    ? 'border-blue-500 scale-110'
                    : 'border-white/25 hover:scale-105'
                }`}
              />
            ))}
            <input
              type="color"
              value={style.color}
              onChange={(e) =>
                onChangeStyle((prev) => ({ ...prev, color: e.target.value }))
              }
              title="Color personalizado"
              className="w-6 h-6 rounded bg-transparent border border-white/20 p-0"
            />
          </div>
        </div>
      </section>

      {/* 5. Outline & Shadow */}
      <section className="p-4 space-y-3.5">
        <h3 className="text-xs font-semibold text-slate-200">Contorno y sombra</h3>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Contorno (borde del texto)</span>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={style.strokeColor}
                onChange={(e) =>
                  onChangeStyle((prev) => ({ ...prev, strokeColor: e.target.value }))
                }
                title="Color del contorno"
                className="w-5 h-5 rounded bg-transparent border border-white/20 p-0"
              />
              <span className="font-mono text-slate-200">{style.strokeWidth} px</span>
            </div>
          </div>
          <input
            type="range"
            min={0}
            max={12}
            value={style.strokeWidth}
            onChange={(e) =>
              onChangeStyle((prev) => ({ ...prev, strokeWidth: Number(e.target.value) }))
            }
            className="w-full studio-slider"
          />
        </div>

        <div className="flex items-center justify-between pt-1">
          <span className="text-[11px] text-slate-300">Sombra paralela</span>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={style.shadowColor}
              disabled={!style.shadowEnabled}
              onChange={(e) =>
                onChangeStyle((prev) => ({ ...prev, shadowColor: e.target.value }))
              }
              title="Color de sombra"
              className="w-5 h-5 rounded bg-transparent border border-white/20 p-0 disabled:opacity-40"
            />
            <label className="inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={style.shadowEnabled}
                onChange={(e) =>
                  onChangeStyle((prev) => ({ ...prev, shadowEnabled: e.target.checked }))
                }
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-white/10 rounded-full peer peer-checked:bg-blue-600 relative transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-4 after:h-4 after:bg-white after:rounded-full after:transition-transform peer-checked:after:translate-x-4" />
            </label>
          </div>
        </div>

        {style.shadowEnabled && (
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Desenfoque</span>
                <span className="font-mono text-slate-200">{style.shadowBlur}</span>
              </div>
              <input
                type="range"
                min={0}
                max={24}
                value={style.shadowBlur}
                onChange={(e) =>
                  onChangeStyle((prev) => ({ ...prev, shadowBlur: Number(e.target.value) }))
                }
                className="w-full studio-slider"
              />
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Distancia Y</span>
                <span className="font-mono text-slate-200">{style.shadowOffsetY}</span>
              </div>
              <input
                type="range"
                min={0}
                max={10}
                value={style.shadowOffsetY}
                onChange={(e) =>
                  onChangeStyle((prev) => ({ ...prev, shadowOffsetY: Number(e.target.value) }))
                }
                className="w-full studio-slider"
              />
            </div>
          </div>
        )}
      </section>

      {/* 6. Background (Transparent by default) */}
      <section className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-200">Fondo del subtítulo</h3>
          {style.bgOpacity > 0 && (
            <button
              type="button"
              onClick={() => onChangeStyle((prev) => ({ ...prev, bgOpacity: 0 }))}
              className="inline-flex items-center gap-1 text-[11px] text-blue-400 hover:text-blue-300"
            >
              <RotateCcw className="w-3 h-3" />
              Hacer transparente
            </button>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Opacidad del fondo</span>
            <span className="font-mono text-slate-200">
              {style.bgOpacity === 0 ? 'Transparente (0%)' : `${Math.round(style.bgOpacity * 100)}%`}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(style.bgOpacity * 100)}
            onChange={(e) =>
              onChangeStyle((prev) => ({ ...prev, bgOpacity: Number(e.target.value) / 100 }))
            }
            className="w-full studio-slider"
          />
        </div>

        {style.bgOpacity > 0 && (
          <div className="flex items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2 text-[11px] text-slate-400">
              <span>Color de fondo</span>
              <input
                type="color"
                value={style.bgColor}
                onChange={(e) =>
                  onChangeStyle((prev) => ({ ...prev, bgColor: e.target.value }))
                }
                className="w-6 h-6 rounded bg-transparent border border-white/20 p-0"
              />
            </label>
            <label className="flex items-center gap-2 text-[11px] text-slate-400">
              <span>Redondeo</span>
              <input
                type="range"
                min={0}
                max={24}
                value={style.bgRadius}
                onChange={(e) =>
                  onChangeStyle((prev) => ({ ...prev, bgRadius: Number(e.target.value) }))
                }
                className="w-20 studio-slider"
              />
            </label>
          </div>
        )}
      </section>

      {/* 7. Animations */}
      <section className="p-4 space-y-3">
        <h3 className="text-xs font-semibold text-slate-200">Animación de entrada</h3>

        <div className="grid grid-cols-2 gap-1.5">
          {ANIMATIONS.map((anim) => (
            <button
              key={anim.id}
              type="button"
              onClick={() => {
                onChangeStyle((prev) => ({ ...prev, animation: anim.id }));
                onReplayPreviewAnim();
              }}
              className={`px-2.5 py-2 rounded-md border text-xs font-medium text-left transition-colors ${
                style.animation === anim.id
                  ? 'bg-blue-600/15 border-blue-500/50 text-blue-300'
                  : 'bg-[#171B24] border-white/[0.07] text-slate-400 hover:text-slate-200'
              }`}
            >
              {anim.label}
            </button>
          ))}
        </div>

        {style.animation === 'karaoke' && (
          <div className="flex items-center justify-between pt-1">
            <span className="text-[11px] text-slate-400">Color de palabra activa</span>
            <input
              type="color"
              value={style.karaokeColor}
              onChange={(e) =>
                onChangeStyle((prev) => ({ ...prev, karaokeColor: e.target.value }))
              }
              className="w-6 h-6 rounded bg-transparent border border-white/20 p-0"
            />
          </div>
        )}
      </section>
    </div>
  );
}
