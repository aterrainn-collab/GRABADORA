import { FFmpeg } from '@ffmpeg/ffmpeg';
import type { ExportFormat } from '../types/recorder';

let ffmpegInstance: FFmpeg | null = null;
let ffmpegLoadPromise: Promise<FFmpeg> | null = null;

const OUTPUT_META: Record<ExportFormat, { ext: string; mime: string }> = {
  mp4: { ext: 'mp4', mime: 'video/mp4' },
  mov: { ext: 'mov', mime: 'video/quicktime' },
  mkv: { ext: 'mkv', mime: 'video/x-matroska' },
  gif: { ext: 'gif', mime: 'image/gif' },
  mp3: { ext: 'mp3', mime: 'audio/mpeg' },
};

async function getLoadedFfmpeg(): Promise<FFmpeg> {
  if (ffmpegInstance && ffmpegInstance.loaded) {
    return ffmpegInstance;
  }
  if (ffmpegLoadPromise) {
    return ffmpegLoadPromise;
  }

  ffmpegLoadPromise = (async () => {
    const ffmpeg = new FFmpeg();
    const base = import.meta.env.BASE_URL || '/';
    const normalizedBase = base.endsWith('/') ? base : `${base}/`;
    const coreURL = new URL(`${normalizedBase}ffmpeg/ffmpeg-core.js`, window.location.href).href;
    const wasmURL = new URL(`${normalizedBase}ffmpeg/ffmpeg-core.wasm`, window.location.href).href;

    await ffmpeg.load({ coreURL, wasmURL });
    ffmpegInstance = ffmpeg;
    return ffmpeg;
  })();

  try {
    return await ffmpegLoadPromise;
  } catch (err) {
    ffmpegLoadPromise = null;
    throw err;
  }
}

function buildFfmpegArgs(inputName: string, outputName: string, format: ExportFormat): string[] {
  switch (format) {
    case 'mp4':
      return [
        '-y',
        '-i',
        inputName,
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-crf',
        '23',
        '-pix_fmt',
        'yuv420p',
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        '-movflags',
        '+faststart',
        outputName,
      ];
    case 'mov':
      return [
        '-y',
        '-i',
        inputName,
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-crf',
        '22',
        '-pix_fmt',
        'yuv420p',
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        '-f',
        'mov',
        outputName,
      ];
    case 'mkv':
      return [
        '-y',
        '-i',
        inputName,
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-crf',
        '22',
        '-pix_fmt',
        'yuv420p',
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        outputName,
      ];
    case 'gif':
      return [
        '-y',
        '-i',
        inputName,
        '-vf',
        'fps=12,scale=min(800\\,iw):-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer',
        '-loop',
        '0',
        outputName,
      ];
    case 'mp3':
      return ['-y', '-i', inputName, '-vn', '-c:a', 'libmp3lame', '-b:a', '192k', outputName];
  }
}

export interface BrowserConversionCallbacks {
  onStage?: (stage: 'loading-engine' | 'processing') => void;
  onProgress?: (percent: number, elapsedSec: number, etaSec: number | null) => void;
}

export interface BrowserConversionResult {
  blob: Blob;
  url: string;
  filename: string;
  sizeBytes: number;
  elapsedSec: number;
}

export async function convertClipInBrowser(
  sourceBlob: Blob,
  sourceExt: string,
  baseName: string,
  format: ExportFormat,
  callbacks?: BrowserConversionCallbacks,
): Promise<BrowserConversionResult> {
  callbacks?.onStage?.('loading-engine');
  const ffmpeg = await getLoadedFfmpeg();

  callbacks?.onStage?.('processing');
  const startedAt = Date.now();
  const safeExt = sourceExt.replace(/[^a-z0-9]/gi, '') || 'webm';
  const inputName = `input_${Date.now()}.${safeExt}`;
  const outSpec = OUTPUT_META[format];
  const outputName = `output_${Date.now()}.${outSpec.ext}`;
  const cleanBase = baseName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'grabacion';
  const downloadFilename = `${cleanBase}.${outSpec.ext}`;

  let lastLogTail = '';
  const logHandler = ({ message }: { message: string }) => {
    lastLogTail = `${lastLogTail}\n${message}`.slice(-1200);
  };

  const progressHandler = ({ progress }: { progress: number }) => {
    const pct = Math.min(99, Math.max(1, Math.round((Number.isFinite(progress) ? progress : 0) * 100)));
    const elapsed = (Date.now() - startedAt) / 1000;
    let etaSec: number | null = null;
    if (pct > 4) {
      const estTotal = elapsed / (pct / 100);
      etaSec = Math.max(0, Math.round(estTotal - elapsed));
    }
    callbacks?.onProgress?.(pct, elapsed, etaSec);
  };

  ffmpeg.on('log', logHandler);
  ffmpeg.on('progress', progressHandler);

  try {
    const inputBytes = new Uint8Array(await sourceBlob.arrayBuffer());
    await ffmpeg.writeFile(inputName, inputBytes);

    const exitCode = await ffmpeg.exec(buildFfmpegArgs(inputName, outputName, format));
    if (exitCode !== 0) {
      if (format === 'mp3' && lastLogTail.includes('does not contain any stream')) {
        throw new Error('La grabación no contiene pistas de audio para extraer a MP3.');
      }
      throw new Error('No se pudo completar la conversión en el navegador.');
    }

    const data = await ffmpeg.readFile(outputName);
    const bytes = data instanceof Uint8Array ? new Uint8Array(data) : new TextEncoder().encode(String(data));
    const outBlob = new Blob([bytes.buffer], { type: outSpec.mime });
    const outUrl = URL.createObjectURL(outBlob);
    const elapsedSec = (Date.now() - startedAt) / 1000;

    callbacks?.onProgress?.(100, elapsedSec, 0);

    return {
      blob: outBlob,
      url: outUrl,
      filename: downloadFilename,
      sizeBytes: outBlob.size,
      elapsedSec,
    };
  } finally {
    ffmpeg.off('log', logHandler);
    ffmpeg.off('progress', progressHandler);
    try {
      await ffmpeg.deleteFile(inputName);
    } catch {
      // ignore virtual FS cleanup errors
    }
    try {
      await ffmpeg.deleteFile(outputName);
    } catch {
      // ignore virtual FS cleanup errors
    }
  }
}
