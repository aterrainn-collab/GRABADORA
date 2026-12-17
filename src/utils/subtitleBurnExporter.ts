import { ArrayBufferTarget as Mp4ArrayBufferTarget, Muxer as Mp4Muxer } from 'mp4-muxer';
import { ArrayBufferTarget as WebmArrayBufferTarget, Muxer as WebmMuxer } from 'webm-muxer';
import type { RecordedClip } from '../types/recorder';
import type { SubtitleCue, SubtitleStyleConfig } from '../types/subtitles';
import { renderActiveSubtitleAtTime } from './subtitleRenderer';

export interface SubtitleBurnResult {
  blob: Blob;
  url: string;
  filename: string;
  extension: 'mp4' | 'webm';
  sizeBytes: number;
  elapsedSec: number;
}

function makeEven(n: number): number {
  const r = Math.max(2, Math.round(n));
  return r % 2 === 0 ? r : r - 1;
}

function formatSrtTimestamp(sec: number): string {
  const clamped = Math.max(0, sec);
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = Math.floor(clamped % 60);
  const ms = Math.round((clamped - Math.floor(clamped)) * 1000);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const pad3 = (n: number) => String(n).padStart(3, '0');
  return `${pad2(hrs)}:${pad2(mins)}:${pad2(secs)},${pad3(ms)}`;
}

export function buildSrtContent(cues: SubtitleCue[]): string {
  return cues
    .filter((c) => c.text.trim().length > 0)
    .map(
      (c, i) =>
        `${i + 1}\n${formatSrtTimestamp(c.startSec)} --> ${formatSrtTimestamp(c.endSec)}\n${c.text.trim()}`,
    )
    .join('\n\n');
}

async function decodeClipAudio(blob: Blob): Promise<AudioBuffer | null> {
  try {
    const arr = await blob.arrayBuffer();
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    try {
      const decoded = await ctx.decodeAudioData(arr);
      return decoded;
    } finally {
      await ctx.close().catch(() => {});
    }
  } catch {
    return null;
  }
}

const VALID_MP4_PRIMARIES = new Set(['bt709', 'bt470bg', 'smpte170m']);
const VALID_MP4_TRANSFERS = new Set(['bt709', 'smpte170m', 'iec61966-2-1']);
const VALID_MP4_MATRICES = new Set(['bt709', 'bt470bg', 'smpte170m', 'rgb']);

function sanitizeMp4VideoMeta(
  meta: EncodedVideoChunkMetadata | undefined,
): EncodedVideoChunkMetadata | undefined {
  if (!meta) return undefined;
  if (!meta.decoderConfig) {
    const rest = { ...meta };
    delete rest.decoderConfig;
    return rest;
  }

  const cleanDecoderConfig: VideoDecoderConfig = { ...meta.decoderConfig };
  const cs = cleanDecoderConfig.colorSpace;
  if (
    !cs ||
    !cs.primaries ||
    !cs.transfer ||
    !cs.matrix ||
    !VALID_MP4_PRIMARIES.has(cs.primaries) ||
    !VALID_MP4_TRANSFERS.has(cs.transfer) ||
    !VALID_MP4_MATRICES.has(cs.matrix)
  ) {
    delete cleanDecoderConfig.colorSpace;
  }

  return {
    ...meta,
    decoderConfig: cleanDecoderConfig,
  };
}

async function pickSupportedVideoCodec(
  target: 'mp4' | 'webm',
  width: number,
  height: number,
): Promise<{ webCodec: string; muxerCodec: string } | null> {
  if (typeof VideoEncoder === 'undefined') return null;

  const candidates =
    target === 'mp4'
      ? [
          { webCodec: 'avc1.420028', muxerCodec: 'avc' },
          { webCodec: 'avc1.42E01E', muxerCodec: 'avc' },
          { webCodec: 'avc1.4D4028', muxerCodec: 'avc' },
        ]
      : [
          { webCodec: 'vp09.00.10.08', muxerCodec: 'V_VP9' },
          { webCodec: 'vp8', muxerCodec: 'V_VP8' },
        ];

  for (const c of candidates) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec: c.webCodec,
        width,
        height,
        bitrate: 6_000_000,
        framerate: 30,
        ...(target === 'mp4' ? { avc: { format: 'avc' as const } } : {}),
      });
      if (support.supported) return c;
    } catch {
      // try next candidate
    }
  }
  return null;
}

async function pickSupportedAudioCodec(
  target: 'mp4' | 'webm',
  numberOfChannels: number,
  sampleRate: number,
): Promise<{ webCodec: string; muxerCodec: string } | null> {
  if (typeof AudioEncoder === 'undefined') return null;

  const candidate =
    target === 'mp4'
      ? { webCodec: 'mp4a.40.2', muxerCodec: 'aac' }
      : { webCodec: 'opus', muxerCodec: 'A_OPUS' };

  try {
    const support = await AudioEncoder.isConfigSupported({
      codec: candidate.webCodec,
      numberOfChannels,
      sampleRate,
      bitrate: 128_000,
    });
    if (support.supported) return candidate;
  } catch {
    // unsupported
  }
  return null;
}

async function encodeAudioBuffer(
  audioBuffer: AudioBuffer,
  audioEncoder: AudioEncoder,
): Promise<void> {
  const channels = Math.min(2, audioBuffer.numberOfChannels);
  const sampleRate = audioBuffer.sampleRate;
  const totalFrames = audioBuffer.length;
  const chunkFrames = 2048;

  for (let offset = 0; offset < totalFrames; offset += chunkFrames) {
    const frames = Math.min(chunkFrames, totalFrames - offset);
    const planarData = new Float32Array(frames * channels);
    for (let ch = 0; ch < channels; ch++) {
      const chData = audioBuffer.getChannelData(ch).subarray(offset, offset + frames);
      planarData.set(chData, ch * frames);
    }

    const audioData = new AudioData({
      format: 'f32-planar',
      sampleRate,
      numberOfFrames: frames,
      numberOfChannels: channels,
      timestamp: Math.round((offset / sampleRate) * 1_000_000),
      data: planarData,
    });
    audioEncoder.encode(audioData);
    audioData.close();
  }
}

async function burnWithMediaRecorderFallback(
  clip: RecordedClip,
  cues: SubtitleCue[],
  style: SubtitleStyleConfig,
  onProgress?: (percent: number) => void,
): Promise<SubtitleBurnResult> {
  const startedAt = Date.now();
  const width = makeEven(clip.width);
  const height = makeEven(clip.height);

  const video = document.createElement('video');
  video.src = clip.url;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';

  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error('No se pudo cargar el video para exportar subtítulos.'));
  });

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo inicializar el lienzo de exportación.');

  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  const dest = audioCtx.createMediaStreamDestination();
  try {
    const srcNode = audioCtx.createMediaElementSource(video);
    srcNode.connect(dest);
  } catch {
    // video may have no audio
  }

  const canvasStream = canvas.captureStream(30);
  const tracks = [...canvasStream.getVideoTracks(), ...dest.stream.getAudioTracks()];
  const stream = new MediaStream(tracks);
  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
    ? 'video/webm;codecs=vp9,opus'
    : 'video/webm';

  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 7_000_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const donePromise = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
  });

  let rafId = 0;
  const drawLoop = () => {
    ctx.drawImage(video, 0, 0, width, height);
    renderActiveSubtitleAtTime(ctx, width, height, cues, video.currentTime, style);
    onProgress?.(Math.min(95, Math.round((video.currentTime / Math.max(1, clip.durationSec)) * 95)));
    if (!video.ended && !video.paused) {
      rafId = requestAnimationFrame(drawLoop);
    }
  };

  recorder.start(400);
  await audioCtx.resume().catch(() => {});
  await video.play();
  rafId = requestAnimationFrame(drawLoop);

  await new Promise<void>((resolve) => {
    video.onended = () => resolve();
  });

  cancelAnimationFrame(rafId);
  recorder.stop();
  const outBlob = await donePromise;
  canvasStream.getTracks().forEach((t) => t.stop());
  await audioCtx.close().catch(() => {});

  const base = clip.filename.replace(/\.[^.]+$/, '');
  const filename = `${base}_subtitulos.webm`;
  onProgress?.(100);

  return {
    blob: outBlob,
    url: URL.createObjectURL(outBlob),
    filename,
    extension: 'webm',
    sizeBytes: outBlob.size,
    elapsedSec: (Date.now() - startedAt) / 1000,
  };
}

/**
 * Burns edited subtitles into the recorded clip in the browser as fast as possible
 * using hardware-accelerated WebCodecs (with MediaRecorder fallback if unsupported).
 */
export async function exportClipWithBurnedSubtitles(
  clip: RecordedClip,
  cues: SubtitleCue[],
  style: SubtitleStyleConfig,
  preferredTarget: 'mp4' | 'webm' = 'mp4',
  onProgress?: (percent: number) => void,
): Promise<SubtitleBurnResult> {
  const startedAt = Date.now();
  const width = makeEven(clip.width);
  const height = makeEven(clip.height);

  // Decode audio up front (~150 ms)
  const audioBuffer = await decodeClipAudio(clip.blob);
  const hasAudio = Boolean(audioBuffer && audioBuffer.length > 0 && audioBuffer.numberOfChannels > 0);
  const channels = audioBuffer ? Math.min(2, audioBuffer.numberOfChannels) : 1;
  const sampleRate = audioBuffer ? audioBuffer.sampleRate : 48000;

  let container: 'mp4' | 'webm' = preferredTarget;
  let videoCodec = await pickSupportedVideoCodec(container, width, height);
  let audioCodec = hasAudio ? await pickSupportedAudioCodec(container, channels, sampleRate) : null;

  // If MP4 AAC/H264 isn't supported in this Chrome build, try WebM WebCodecs before MediaRecorder fallback
  if (!videoCodec || (hasAudio && !audioCodec)) {
    const altContainer: 'mp4' | 'webm' = container === 'mp4' ? 'webm' : 'mp4';
    const altVideo = await pickSupportedVideoCodec(altContainer, width, height);
    const altAudio = hasAudio ? await pickSupportedAudioCodec(altContainer, channels, sampleRate) : null;
    if (altVideo && (!hasAudio || altAudio)) {
      container = altContainer;
      videoCodec = altVideo;
      audioCodec = altAudio;
    }
  }

  const hasRvf = typeof HTMLVideoElement !== 'undefined' && 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
  if (!videoCodec || (hasAudio && !audioCodec) || !hasRvf) {
    return burnWithMediaRecorderFallback(clip, cues, style, onProgress);
  }

  const video = document.createElement('video');
  video.src = clip.url;
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  await new Promise<void>((resolve, reject) => {
    video.onloadeddata = () => resolve();
    video.onerror = () => reject(new Error('No se pudo leer el video grabado.'));
  });

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo 2D.');
  }

  let muxer: Mp4Muxer<Mp4ArrayBufferTarget> | WebmMuxer<WebmArrayBufferTarget>;
  let targetBuffer: Mp4ArrayBufferTarget | WebmArrayBufferTarget;

  if (container === 'mp4') {
    targetBuffer = new Mp4ArrayBufferTarget();
    muxer = new Mp4Muxer({
      target: targetBuffer,
      video: {
        codec: videoCodec.muxerCodec as 'avc',
        width,
        height,
      },
      audio:
        hasAudio && audioCodec
          ? {
              codec: audioCodec.muxerCodec as 'aac',
              numberOfChannels: channels,
              sampleRate,
            }
          : undefined,
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });
  } else {
    targetBuffer = new WebmArrayBufferTarget();
    muxer = new WebmMuxer({
      target: targetBuffer,
      video: {
        codec: videoCodec.muxerCodec,
        width,
        height,
      },
      audio:
        hasAudio && audioCodec
          ? {
              codec: audioCodec.muxerCodec,
              numberOfChannels: channels,
              sampleRate,
            }
          : undefined,
      firstTimestampBehavior: 'offset',
    });
  }

  let encoderErr: Error | null = null;
  let receivedVideoDecoderConfig = false;
  let encodedVideoChunks = 0;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      encodedVideoChunks++;
      if (container === 'mp4') {
        const sanitized = sanitizeMp4VideoMeta(meta);
        if (sanitized?.decoderConfig) {
          receivedVideoDecoderConfig = true;
        }
        muxer.addVideoChunk(chunk, sanitized);
      } else {
        if (meta?.decoderConfig) {
          receivedVideoDecoderConfig = true;
        }
        muxer.addVideoChunk(chunk, meta);
      }
    },
    error: (err) => {
      encoderErr = err;
    },
  });

  videoEncoder.configure({
    codec: videoCodec.webCodec,
    width,
    height,
    bitrate: 6_500_000,
    framerate: 30,
    ...(container === 'mp4' ? { avc: { format: 'avc' as const } } : {}),
  });

  let audioEncoder: AudioEncoder | null = null;
  if (hasAudio && audioBuffer && audioCodec) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => {
        muxer.addAudioChunk(chunk, meta ?? undefined);
      },
      error: (err) => {
        encoderErr = err;
      },
    });
    audioEncoder.configure({
      codec: audioCodec.webCodec,
      numberOfChannels: channels,
      sampleRate,
      bitrate: 128_000,
    });
    await encodeAudioBuffer(audioBuffer, audioEncoder);
  }

  // Always encode frame 0 at t=0 immediately so at least one keyframe & decoderConfig are guaranteed
  let frameIndex = 0;
  let lastTimestampUs = -1;
  if (video.readyState >= 2) {
    ctx.drawImage(video, 0, 0, width, height);
    renderActiveSubtitleAtTime(ctx, width, height, cues, 0, style);
    const vf0 = new VideoFrame(canvas, { timestamp: 0 });
    videoEncoder.encode(vf0, { keyFrame: true });
    vf0.close();
    frameIndex = 1;
    lastTimestampUs = 0;
  }

  // Play at 2x speed (1.5x for ultra-short clips) while capturing every decoded frame via RVFC
  video.playbackRate = clip.durationSec > 4 ? 2.0 : 1.5;

  await new Promise<void>((resolve, reject) => {
    let finished = false;

    const finish = () => {
      if (finished) return;
      finished = true;
      resolve();
    };

    const onFrame = (_now: number, metadata: VideoFrameCallbackMetadata) => {
      if (finished) return;
      if (encoderErr) {
        finished = true;
        reject(encoderErr);
        return;
      }

      const mediaTime = metadata.mediaTime;
      const rawTsUs = Math.round(mediaTime * 1_000_000);
      // Skip duplicate t=0 frame if we already encoded frame 0 before play()
      if (lastTimestampUs >= 0 && rawTsUs <= 0) {
        if (!video.ended) {
          video.requestVideoFrameCallback(onFrame);
        } else {
          finish();
        }
        return;
      }

      ctx.drawImage(video, 0, 0, width, height);
      renderActiveSubtitleAtTime(ctx, width, height, cues, mediaTime, style);

      const tsUs = rawTsUs <= lastTimestampUs ? lastTimestampUs + 1000 : rawTsUs;
      lastTimestampUs = tsUs;

      const vf = new VideoFrame(canvas, { timestamp: tsUs });
      videoEncoder.encode(vf, { keyFrame: frameIndex % 60 === 0 });
      vf.close();
      frameIndex++;

      onProgress?.(Math.min(96, Math.round((mediaTime / Math.max(1, clip.durationSec)) * 96)));

      if (!video.ended) {
        video.requestVideoFrameCallback(onFrame);
      } else {
        finish();
      }
    };

    video.onended = () => finish();
    video.onerror = () => {
      finished = true;
      reject(new Error('Error reproduciendo el video durante la exportación.'));
    };

    video.requestVideoFrameCallback(onFrame);
    video.play().catch((err) => {
      finished = true;
      reject(err);
    });
  });

  if (encoderErr) throw encoderErr;

  onProgress?.(98);
  await videoEncoder.flush();
  videoEncoder.close();

  if (audioEncoder) {
    await audioEncoder.flush();
    audioEncoder.close();
  }

  if (container === 'mp4' && (!receivedVideoDecoderConfig || encodedVideoChunks === 0)) {
    throw new Error(
      'El codificador MP4 del navegador no generó la configuración del flujo de video (decoderConfig).',
    );
  }

  muxer.finalize();
  const outMime = container === 'mp4' ? 'video/mp4' : 'video/webm';
  const outBlob = new Blob([targetBuffer.buffer], { type: outMime });
  const base = clip.filename.replace(/\.[^.]+$/, '');
  const filename = `${base}_subtitulos.${container}`;
  onProgress?.(100);

  return {
    blob: outBlob,
    url: URL.createObjectURL(outBlob),
    filename,
    extension: container,
    sizeBytes: outBlob.size,
    elapsedSec: (Date.now() - startedAt) / 1000,
  };
}
