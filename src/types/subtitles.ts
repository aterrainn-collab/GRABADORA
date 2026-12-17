export type SubtitleFontFamily =
  | 'Plus Jakarta Sans'
  | 'Montserrat'
  | 'Bebas Neue'
  | 'Lora'
  | 'JetBrains Mono'
  | 'Arial';

export type SubtitleAnimation = 'none' | 'fade' | 'pop' | 'slide-up' | 'karaoke';

export type SubtitlePositionPreset = 'bottom' | 'center' | 'top' | 'custom';

export interface SubtitleStyleConfig {
  enabled: boolean; // voice dictation enabled during recording
  showPreviewOnStage: boolean;
  previewText: string;
  positionPreset: SubtitlePositionPreset;
  x: number; // normalized 0..1 (default 0.5 center)
  y: number; // normalized 0..1 (default 0.86 bottom)
  maxWidthPct: number; // 40..95
  fontFamily: SubtitleFontFamily;
  fontSize: number; // px at 1080p baseline (18..80)
  fontWeight: 600 | 700 | 800;
  color: string;
  strokeWidth: number; // 0..12 px at 1080p baseline
  strokeColor: string;
  shadowEnabled: boolean;
  shadowColor: string;
  shadowBlur: number; // 0..24 px
  shadowOffsetY: number; // 0..10 px
  bgColor: string;
  bgOpacity: number; // 0..1 (default 0 = transparent)
  bgPadding: number; // px at 1080p baseline
  bgRadius: number; // px
  maxLines: number; // 1..4 (default 2)
  animation: SubtitleAnimation;
  karaokeColor: string;
}

export interface SubtitleCue {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
}

export const INITIAL_SUBTITLE_STYLE: SubtitleStyleConfig = {
  enabled: true,
  showPreviewOnStage: true,
  previewText: 'Hola, esta es una vista previa editable de tus subtítulos en vivo.',
  positionPreset: 'bottom',
  x: 0.5,
  y: 0.86,
  maxWidthPct: 84,
  fontFamily: 'Plus Jakarta Sans',
  fontSize: 40,
  fontWeight: 700,
  color: '#FFFFFF',
  strokeWidth: 4,
  strokeColor: '#000000',
  shadowEnabled: true,
  shadowColor: '#000000',
  shadowBlur: 10,
  shadowOffsetY: 3,
  bgColor: '#000000',
  bgOpacity: 0, // Transparent by default
  bgPadding: 14,
  bgRadius: 10,
  maxLines: 2, // Default 2 lines max
  animation: 'pop',
  karaokeColor: '#FDE047',
};
