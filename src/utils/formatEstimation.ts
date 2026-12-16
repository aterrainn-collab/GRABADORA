import type { ExportFormat } from '../types/recorder';

export interface NativeRecorderFormat {
  mimeType: string;
  extension: string;
  label: string;
}

const CANDIDATE_MIME_TYPES: NativeRecorderFormat[] = [
  { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm', label: 'WebM (VP9 + Opus)' },
  { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm', label: 'WebM (VP8 + Opus)' },
  { mimeType: 'video/webm;codecs=h264,opus', extension: 'webm', label: 'WebM (H.264 + Opus)' },
  { mimeType: 'video/webm', extension: 'webm', label: 'WebM' },
  { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', extension: 'mp4', label: 'MP4 (H.264 + AAC)' },
  { mimeType: 'video/mp4', extension: 'mp4', label: 'MP4' },
];

export function detectNativeRecorderFormat(): NativeRecorderFormat {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: 'video/webm', extension: 'webm', label: 'WebM' };
  }
  for (const candidate of CANDIDATE_MIME_TYPES) {
    if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
      return candidate;
    }
  }
  return { mimeType: '', extension: 'webm', label: 'WebM (nativo)' };
}

export interface FormatMeta {
  format: ExportFormat;
  name: string;
  description: string;
  ext: string;
  speedMultiplier: number; // CPU seconds per video second at 1080p baseline
}

export const OPTIONAL_EXPORT_FORMATS: FormatMeta[] = [
  {
    format: 'mp4',
    name: 'MP4 (H.264 + AAC)',
    description: 'Máxima compatibilidad en móviles, macOS, Windows y redes sociales.',
    ext: 'mp4',
    speedMultiplier: 1.25,
  },
  {
    format: 'mov',
    name: 'MOV (QuickTime)',
    description: 'Ideal para edición en Final Cut, Premiere Pro o dispositivos Apple.',
    ext: 'mov',
    speedMultiplier: 1.3,
  },
  {
    format: 'mkv',
    name: 'MKV (Matroska)',
    description: 'Contenedor flexible de alta fidelidad para archivo y postproducción.',
    ext: 'mkv',
    speedMultiplier: 1.1,
  },
  {
    format: 'gif',
    name: 'GIF animado',
    description: 'Animación sin audio optimizada con paleta de colores a 12 fps.',
    ext: 'gif',
    speedMultiplier: 1.5,
  },
  {
    format: 'mp3',
    name: 'MP3 (Solo audio)',
    description: 'Extrae únicamente la pista mezclada de equipo y micrófono.',
    ext: 'mp3',
    speedMultiplier: 0.25,
  },
];

export function estimateConversionSeconds(
  durationSec: number,
  width: number,
  height: number,
  format: ExportFormat,
): { minSec: number; maxSec: number; label: string } {
  const meta = OPTIONAL_EXPORT_FORMATS.find((f) => f.format === format) ?? OPTIONAL_EXPORT_FORMATS[0];
  const pixels = Math.max(640 * 360, width * height);
  const resFactor = format === 'mp3' ? 1 : Math.max(0.65, pixels / (1920 * 1080));
  const wasmStartupOverhead = 3;
  const base = Math.max(3, durationSec * meta.speedMultiplier * resFactor + wasmStartupOverhead);
  const minSec = Math.max(3, Math.round(base * 0.75));
  const maxSec = Math.max(minSec + 3, Math.round(base * 1.4));

  return {
    minSec,
    maxSec,
    label: formatApproxRange(minSec, maxSec),
  };
}

function formatApproxRange(minSec: number, maxSec: number): string {
  if (maxSec < 60) {
    return `~${minSec} a ${maxSec} segundos`;
  }
  const minM = Math.floor(minSec / 60);
  const minS = minSec % 60;
  const maxM = Math.floor(maxSec / 60);
  const maxS = maxSec % 60;
  const fmt = (m: number, s: number) => (m > 0 ? `${m} min ${s > 0 ? `${s} s` : ''}`.trim() : `${s} s`);
  return `~${fmt(minM, minS)} a ${fmt(maxM, maxS)}`;
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
