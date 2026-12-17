import type { SubtitleCue } from './subtitles';

export type CaptureMode = 'fullscreen' | 'window' | 'custom';

export type MaskType = 'circle' | 'rounded' | 'polygon';

export type PolygonPreset =
  | 'triangle'
  | 'diamond'
  | 'pentagon'
  | 'hexagon'
  | 'octagon'
  | 'star'
  | 'custom';

export interface PolygonPoint {
  x: number; // normalized 0..1 inside camera box
  y: number; // normalized 0..1 inside camera box
}

export interface CameraOverlayConfig {
  enabled: boolean;
  deviceId: string;
  x: number; // normalized 0..1 relative to recorded output width
  y: number; // normalized 0..1 relative to recorded output height
  width: number; // normalized 0..1 relative to recorded output width
  height: number; // normalized 0..1 relative to recorded output height
  lockAspect: boolean;
  opacity: number; // 0.1 .. 1.0
  mirror: boolean;
  maskType: MaskType;
  borderRadius: number; // 0 .. 50 (% of min side) for 'rounded'
  polygonPreset: PolygonPreset;
  polygonSides: number; // 3 .. 12
  polygonRotation: number; // 0 .. 360 degrees
  starDepth: number; // 0 .. 0.65 (0 = regular polygon, >0 = star)
  customPoints: PolygonPoint[];
  borderWidth: number; // 0 .. 10 px
  borderColor: string;
}

export interface CropRect {
  x: number; // normalized 0..1 relative to source screen
  y: number; // normalized 0..1 relative to source screen
  width: number; // normalized 0..1
  height: number; // normalized 0..1
}

export interface AudioSourceState {
  enabled: boolean;
  gain: number; // 0 .. 1.5
  level: number; // 0 .. 1 live RMS
}

export type RecordingStatus = 'idle' | 'countdown' | 'recording' | 'paused';

export type QualityPreset = 'native' | '1080p' | '720p';

export type ExportFormat = 'mp4' | 'mov' | 'mkv' | 'gif' | 'mp3';

export interface RecordedClip {
  id: string;
  blob: Blob;
  url: string;
  mimeType: string;
  extension: string;
  filename: string;
  durationSec: number;
  sizeBytes: number;
  width: number;
  height: number;
  createdAt: number;
  autoDownloaded: boolean;
  subtitles: SubtitleCue[];
}

export interface MediaDeviceOption {
  deviceId: string;
  label: string;
}
