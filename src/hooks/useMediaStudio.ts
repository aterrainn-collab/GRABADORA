import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AudioSourceState,
  CameraOverlayConfig,
  CaptureMode,
  CropRect,
  MediaDeviceOption,
  QualityPreset,
  RecordedClip,
  RecordingStatus,
} from '../types/recorder';
import type { SubtitleCue, SubtitleStyleConfig } from '../types/subtitles';
import { INITIAL_SUBTITLE_STYLE } from '../types/subtitles';
import { detectNativeRecorderFormat } from '../utils/formatEstimation';
import { traceCameraMaskPath } from '../utils/maskDrawing';
import { useSpeechDictation } from './useSpeechDictation';

const DEFAULT_CUSTOM_POINTS = [
  { x: 0.5, y: 0.04 },
  { x: 0.96, y: 0.35 },
  { x: 0.82, y: 0.94 },
  { x: 0.18, y: 0.94 },
  { x: 0.04, y: 0.35 },
];

export const INITIAL_CAMERA_CONFIG: CameraOverlayConfig = {
  enabled: true,
  deviceId: '',
  x: 0.74,
  y: 0.68,
  width: 0.22,
  height: 0.28,
  lockAspect: true,
  opacity: 1,
  mirror: true,
  maskType: 'circle',
  borderRadius: 18,
  polygonPreset: 'hexagon',
  polygonSides: 6,
  polygonRotation: 0,
  starDepth: 0,
  customPoints: DEFAULT_CUSTOM_POINTS,
  borderWidth: 3,
  borderColor: '#F4F5F7',
};

export const INITIAL_CROP_RECT: CropRect = {
  x: 0.12,
  y: 0.1,
  width: 0.76,
  height: 0.78,
};

function makeEven(n: number): number {
  const rounded = Math.max(2, Math.round(n));
  return rounded % 2 === 0 ? rounded : rounded - 1;
}

function createWorkerTicker(fps: number, onTick: () => void): () => void {
  const intervalMs = Math.max(10, Math.round(1000 / fps));
  const code = `
    let timer = null;
    self.onmessage = (e) => {
      if (e.data.type === 'start') {
        if (timer) clearInterval(timer);
        timer = setInterval(() => self.postMessage('tick'), e.data.intervalMs);
      } else if (e.data.type === 'stop') {
        if (timer) clearInterval(timer);
        timer = null;
      }
    };
  `;
  const blobUrl = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
  const worker = new Worker(blobUrl);
  worker.onmessage = () => onTick();
  worker.postMessage({ type: 'start', intervalMs });

  return () => {
    worker.postMessage({ type: 'stop' });
    worker.terminate();
    URL.revokeObjectURL(blobUrl);
  };
}

export function triggerNativeDownload(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
  }, 200);
}

export function useMediaStudio() {
  // Devices
  const [cameras, setCameras] = useState<MediaDeviceOption[]>([]);
  const [microphones, setMicrophones] = useState<MediaDeviceOption[]>([]);
  const [selectedMicId, setSelectedMicId] = useState<string>('');

  // Capture setup
  const [captureMode, setCaptureMode] = useState<CaptureMode>('fullscreen');
  const [cropRect, setCropRect] = useState<CropRect>(INITIAL_CROP_RECT);
  const [qualityPreset, setQualityPreset] = useState<QualityPreset>('native');
  const [fps, setFps] = useState<30 | 60>(30);
  const [autoDownloadNative, setAutoDownloadNative] = useState<boolean>(true);
  const [useCountdown, setUseCountdown] = useState<boolean>(false);

  // Camera overlay
  const [cameraConfig, setCameraConfig] = useState<CameraOverlayConfig>(INITIAL_CAMERA_CONFIG);

  // Subtitles style & dictation
  const [subtitleStyle, setSubtitleStyle] = useState<SubtitleStyleConfig>(INITIAL_SUBTITLE_STYLE);

  // Audio states
  const [systemAudio, setSystemAudio] = useState<AudioSourceState>({
    enabled: true,
    gain: 1.0,
    level: 0,
  });
  const [micAudio, setMicAudio] = useState<AudioSourceState>({
    enabled: true,
    gain: 1.0,
    level: 0,
  });

  // Active streams metadata
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [hasScreenStream, setHasScreenStream] = useState(false);
  const [screenLabel, setScreenLabel] = useState<string>('');
  const [screenDimensions, setScreenDimensions] = useState<{ width: number; height: number }>({
    width: 1920,
    height: 1080,
  });
  const [screenHasAudioTrack, setScreenHasAudioTrack] = useState<boolean>(false);
  const [hasCameraStream, setHasCameraStream] = useState(false);
  const [hasMicStream, setHasMicStream] = useState(false);

  // Recording state
  const [status, setStatus] = useState<RecordingStatus>('idle');
  const [countdownValue, setCountdownValue] = useState<number>(0);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [recordedClips, setRecordedClips] = useState<RecordedClip[]>([]);
  const [activeClip, setActiveClip] = useState<RecordedClip | null>(null);

  // Refs for DOM video/canvas and live state inside worker loop
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const compositorCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const screenStreamRef = useRef<MediaStream | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);

  // AudioContext mixer refs
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mixedDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const systemSourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const micSourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const systemGainNodeRef = useRef<GainNode | null>(null);
  const micGainNodeRef = useRef<GainNode | null>(null);
  const systemAnalyserRef = useRef<AnalyserNode | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);

  // MediaRecorder refs
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordingStartTsRef = useRef<number>(0);
  const accumulatedPauseMsRef = useRef<number>(0);
  const pauseStartedAtRef = useRef<number>(0);

  // Latest config refs for zero-lag canvas rendering
  const cameraConfigRef = useRef(cameraConfig);
  cameraConfigRef.current = cameraConfig;
  const captureModeRef = useRef(captureMode);
  captureModeRef.current = captureMode;
  const cropRectRef = useRef(cropRect);
  cropRectRef.current = cropRect;
  const qualityPresetRef = useRef(qualityPreset);
  qualityPresetRef.current = qualityPreset;
  const autoDownloadRef = useRef(autoDownloadNative);
  autoDownloadRef.current = autoDownloadNative;
  const statusRef = useRef(status);
  statusRef.current = status;
  const subtitleStyleRef = useRef(subtitleStyle);
  subtitleStyleRef.current = subtitleStyle;

  const getExactElapsedSec = useCallback(() => {
    if (recordingStartTsRef.current <= 0) return 0;
    const pausedOffset =
      accumulatedPauseMsRef.current +
      (pauseStartedAtRef.current > 0 ? Date.now() - pauseStartedAtRef.current : 0);
    return Math.max(0, (Date.now() - recordingStartTsRef.current - pausedOffset) / 1000);
  }, []);

  const dictation = useSpeechDictation(getExactElapsedSec);

  const nativeFormat = detectNativeRecorderFormat();

  // Initialize hidden video elements & compositor canvas once
  useEffect(() => {
    const sv = document.createElement('video');
    sv.muted = true;
    sv.playsInline = true;
    sv.autoplay = true;
    screenVideoRef.current = sv;

    const cv = document.createElement('video');
    cv.muted = true;
    cv.playsInline = true;
    cv.autoplay = true;
    cameraVideoRef.current = cv;

    const canvas = document.createElement('canvas');
    canvas.width = 1920;
    canvas.height = 1080;
    compositorCanvasRef.current = canvas;

    return () => {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      audioCtxRef.current?.close().catch(() => {});
    };
  }, []);

  // Ensure AudioContext & Mixer exist
  const ensureAudioMixer = useCallback(() => {
    if (!audioCtxRef.current) {
      const ctx = new AudioContext();
      const dest = ctx.createMediaStreamDestination();
      const sysGain = ctx.createGain();
      const micGain = ctx.createGain();
      const sysAnalyser = ctx.createAnalyser();
      const micAnalyser = ctx.createAnalyser();
      sysAnalyser.fftSize = 256;
      micAnalyser.fftSize = 256;

      sysGain.connect(sysAnalyser);
      sysGain.connect(dest);

      micGain.connect(micAnalyser);
      micGain.connect(dest);

      audioCtxRef.current = ctx;
      mixedDestRef.current = dest;
      systemGainNodeRef.current = sysGain;
      micGainNodeRef.current = micGain;
      systemAnalyserRef.current = sysAnalyser;
      micAnalyserRef.current = micAnalyser;
    }
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
    return audioCtxRef.current;
  }, []);

  // Sync audio gains dynamically
  useEffect(() => {
    if (systemGainNodeRef.current) {
      systemGainNodeRef.current.gain.value = systemAudio.enabled ? systemAudio.gain : 0;
    }
  }, [systemAudio.enabled, systemAudio.gain]);

  useEffect(() => {
    if (micGainNodeRef.current) {
      micGainNodeRef.current.gain.value = micAudio.enabled ? micAudio.gain : 0;
    }
  }, [micAudio.enabled, micAudio.gain]);

  // Live audio VU meter polling
  useEffect(() => {
    const sysBuf = new Uint8Array(128);
    const micBuf = new Uint8Array(128);

    const readRms = (analyser: AnalyserNode | null, buf: Uint8Array<ArrayBuffer>): number => {
      if (!analyser) return 0;
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) {
        const v = (buf[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / buf.length);
      return Math.min(1, rms * 3.2);
    };

    const timer = window.setInterval(() => {
      const sysLvl =
        hasScreenStream && screenHasAudioTrack && systemAudio.enabled
          ? readRms(systemAnalyserRef.current, sysBuf)
          : 0;
      const micLvl =
        hasMicStream && micAudio.enabled ? readRms(micAnalyserRef.current, micBuf) : 0;

      setSystemAudio((prev) => (Math.abs(prev.level - sysLvl) > 0.01 ? { ...prev, level: sysLvl } : prev));
      setMicAudio((prev) => (Math.abs(prev.level - micLvl) > 0.01 ? { ...prev, level: micLvl } : prev));
    }, 65);

    return () => window.clearInterval(timer);
  }, [hasScreenStream, screenHasAudioTrack, systemAudio.enabled, hasMicStream, micAudio.enabled]);

  // Enumerate cameras & microphones
  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const videoInputs: MediaDeviceOption[] = list
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Cámara ${idx + 1}`,
        }));
      const audioInputs: MediaDeviceOption[] = list
        .filter((d) => d.kind === 'audioinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Micrófono ${idx + 1}`,
        }));

      setCameras(videoInputs);
      setMicrophones(audioInputs);

      if (videoInputs.length > 0) {
        setCameraConfig((prev) =>
          prev.deviceId && videoInputs.some((c) => c.deviceId === prev.deviceId)
            ? prev
            : { ...prev, deviceId: videoInputs[0].deviceId },
        );
      }
      if (audioInputs.length > 0) {
        setSelectedMicId((prev) =>
          prev && audioInputs.some((m) => m.deviceId === prev) ? prev : audioInputs[0].deviceId,
        );
      }
    } catch {
      // Permission not yet granted or unsupported
    }
  }, []);

  useEffect(() => {
    refreshDevices();
    const handler = () => refreshDevices();
    navigator.mediaDevices?.addEventListener?.('devicechange', handler);
    return () => navigator.mediaDevices?.removeEventListener?.('devicechange', handler);
  }, [refreshDevices]);

  // Acquire or stop Camera stream
  const startCameraStream = useCallback(
    async (deviceId?: string) => {
      try {
        cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
        const constraints: MediaStreamConstraints = {
          video: deviceId
            ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
            : { width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        };
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        cameraStreamRef.current = stream;
        setCameraStream(stream);
        if (cameraVideoRef.current) {
          cameraVideoRef.current.srcObject = stream;
          await cameraVideoRef.current.play().catch(() => {});
        }
        setHasCameraStream(true);
        setErrorMsg(null);
        await refreshDevices();
      } catch (err) {
        setHasCameraStream(false);
        const msg = err instanceof Error ? err.message : 'No se pudo acceder a la cámara.';
        setErrorMsg(`Error de cámara: ${msg}`);
      }
    },
    [refreshDevices],
  );

  const stopCameraStream = useCallback(() => {
    cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
    cameraStreamRef.current = null;
    setCameraStream(null);
    if (cameraVideoRef.current) {
      cameraVideoRef.current.srcObject = null;
    }
    setHasCameraStream(false);
  }, []);

  useEffect(() => {
    if (cameraConfig.enabled) {
      startCameraStream(cameraConfig.deviceId || undefined);
    } else {
      stopCameraStream();
    }
  }, [cameraConfig.enabled, cameraConfig.deviceId, startCameraStream, stopCameraStream]);

  // Acquire or stop Microphone stream
  const startMicStream = useCallback(
    async (deviceId?: string) => {
      try {
        micSourceNodeRef.current?.disconnect();
        micSourceNodeRef.current = null;
        micStreamRef.current?.getTracks().forEach((t) => t.stop());

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: deviceId
            ? { deviceId: { exact: deviceId }, echoCancellation: true, noiseSuppression: true }
            : { echoCancellation: true, noiseSuppression: true },
          video: false,
        });
        micStreamRef.current = stream;

        const ctx = ensureAudioMixer();
        if (micGainNodeRef.current) {
          const src = ctx.createMediaStreamSource(stream);
          src.connect(micGainNodeRef.current);
          micSourceNodeRef.current = src;
          micGainNodeRef.current.gain.value = micAudio.enabled ? micAudio.gain : 0;
        }

        setHasMicStream(true);
        await refreshDevices();
      } catch (err) {
        setHasMicStream(false);
        const msg = err instanceof Error ? err.message : 'No se pudo acceder al micrófono.';
        setErrorMsg(`Error de micrófono: ${msg}`);
      }
    },
    [ensureAudioMixer, micAudio.enabled, micAudio.gain, refreshDevices],
  );

  const stopMicStream = useCallback(() => {
    micSourceNodeRef.current?.disconnect();
    micSourceNodeRef.current = null;
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    setHasMicStream(false);
  }, []);

  useEffect(() => {
    if (micAudio.enabled) {
      startMicStream(selectedMicId || undefined);
    } else {
      stopMicStream();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [micAudio.enabled, selectedMicId]);

  // Compute target output resolution based on screen video, cropRect, and qualityPreset
  const getTargetOutputSize = useCallback(() => {
    const sv = screenVideoRef.current;
    const rawW = sv && sv.videoWidth > 0 ? sv.videoWidth : screenDimensions.width;
    const rawH = sv && sv.videoHeight > 0 ? sv.videoHeight : screenDimensions.height;

    let outW = captureModeRef.current === 'custom' ? rawW * cropRectRef.current.width : rawW;
    let outH = captureModeRef.current === 'custom' ? rawH * cropRectRef.current.height : rawH;

    const preset = qualityPresetRef.current;
    const maxHeight = preset === '720p' ? 720 : preset === '1080p' ? 1080 : Infinity;
    if (outH > maxHeight) {
      const scale = maxHeight / outH;
      outW *= scale;
      outH *= scale;
    }

    return {
      width: makeEven(Math.max(320, outW)),
      height: makeEven(Math.max(240, outH)),
      srcW: rawW,
      srcH: rawH,
    };
  }, [screenDimensions.height, screenDimensions.width]);

  // Stop recording (declared before selectScreenSource so onended can stop safely)
  const stopRecording = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    }
    setStatus('idle');
  }, []);

  // Select Screen / Window / Area source
  const selectScreenSource = useCallback(
    async (modeOverride?: CaptureMode): Promise<boolean> => {
      const activeMode = modeOverride ?? captureModeRef.current;

      if (!window.isSecureContext) {
        setErrorMsg(
          'No se puede capturar pantalla en un contexto no seguro. Abre el sitio mediante HTTPS o localhost.',
        );
        return false;
      }

      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
        setErrorMsg(
          'Tu navegador no admite navigator.mediaDevices.getDisplayMedia en este entorno.',
        );
        return false;
      }

      try {
        setErrorMsg(null);
        const displaySurfaceHint = activeMode === 'window' ? 'window' : 'monitor';

        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getDisplayMedia({
            video: {
              displaySurface: displaySurfaceHint,
              frameRate: { ideal: fps, max: 60 },
            } as MediaTrackConstraints,
            audio: {
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: false,
            },
          });
        } catch (constraintErr) {
          // Only fallback if the browser rejected constraints, never on permission/cancel errors
          const errName = constraintErr instanceof Error ? constraintErr.name : '';
          if (errName === 'OverconstrainedError' || errName === 'TypeError') {
            stream = await navigator.mediaDevices.getDisplayMedia({
              video: true,
              audio: true,
            });
          } else {
            throw constraintErr;
          }
        }

        // Cleanup previous stream
        systemSourceNodeRef.current?.disconnect();
        systemSourceNodeRef.current = null;
        screenStreamRef.current?.getTracks().forEach((t) => t.stop());

        screenStreamRef.current = stream;
        setScreenStream(stream);
        const videoTrack = stream.getVideoTracks()[0];
        const audioTracks = stream.getAudioTracks();

        if (screenVideoRef.current) {
          screenVideoRef.current.srcObject = stream;
          await screenVideoRef.current.play().catch(() => {});
        }

        const settings = videoTrack?.getSettings?.();
        const w = settings?.width || screenVideoRef.current?.videoWidth || 1920;
        const h = settings?.height || screenVideoRef.current?.videoHeight || 1080;
        setScreenDimensions({ width: w, height: h });
        setScreenLabel(videoTrack?.label || 'Fuente compartida');
        setHasScreenStream(true);
        setScreenHasAudioTrack(audioTracks.length > 0);

        if (audioTracks.length > 0) {
          const ctx = ensureAudioMixer();
          if (systemGainNodeRef.current) {
            const audioOnlyStream = new MediaStream(audioTracks);
            const src = ctx.createMediaStreamSource(audioOnlyStream);
            src.connect(systemGainNodeRef.current);
            systemSourceNodeRef.current = src;
            systemGainNodeRef.current.gain.value = systemAudio.enabled ? systemAudio.gain : 0;
          }
        }

        videoTrack.onended = () => {
          if (statusRef.current === 'recording' || statusRef.current === 'paused') {
            stopRecording();
          }
          systemSourceNodeRef.current?.disconnect();
          systemSourceNodeRef.current = null;
          screenStreamRef.current = null;
          setScreenStream(null);
          setHasScreenStream(false);
          setScreenHasAudioTrack(false);
          setScreenLabel('');
        };

        return true;
      } catch (err) {
        if (err instanceof Error) {
          const detail = err.message ? `${err.name}: ${err.message}` : err.name;
          setErrorMsg(`Error al compartir pantalla — ${detail}`);
        } else {
          setErrorMsg(`Error al compartir pantalla — ${String(err)}`);
        }
        return false;
      }
    },
    [ensureAudioMixer, fps, stopRecording, systemAudio.enabled, systemAudio.gain],
  );

  // Canvas Compositor Frame Renderer
  const drawCompositorFrame = useCallback(() => {
    const canvas = compositorCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const sv = screenVideoRef.current;
    const cv = cameraVideoRef.current;
    const cam = cameraConfigRef.current;
    const mode = captureModeRef.current;
    const crop = cropRectRef.current;

    const hasScreenReady = Boolean(sv && sv.srcObject && sv.readyState >= 2 && sv.videoWidth > 0);

    // Resize canvas only when idle (MediaRecorder requires fixed dimensions during recording)
    if (statusRef.current === 'idle' || statusRef.current === 'countdown') {
      const target = getTargetOutputSize();
      if (canvas.width !== target.width || canvas.height !== target.height) {
        canvas.width = target.width;
        canvas.height = target.height;
      }
    }

    const cw = canvas.width;
    const ch = canvas.height;

    ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = '#090B0E';
    ctx.fillRect(0, 0, cw, ch);

    if (hasScreenReady && sv) {
      const sw = sv.videoWidth;
      const sh = sv.videoHeight;

      if (mode === 'custom') {
        const sx = Math.max(0, Math.min(sw - 2, crop.x * sw));
        const sy = Math.max(0, Math.min(sh - 2, crop.y * sh));
        const sWidth = Math.max(2, Math.min(sw - sx, crop.width * sw));
        const sHeight = Math.max(2, Math.min(sh - sy, crop.height * sh));
        ctx.drawImage(sv, sx, sy, sWidth, sHeight, 0, 0, cw, ch);
      } else {
        ctx.drawImage(sv, 0, 0, sw, sh, 0, 0, cw, ch);
      }
    }

    // Draw Camera Overlay with mask, opacity, mirror, and exact placed position
    const hasCamReady = Boolean(
      cam.enabled && cv && cv.srcObject && cv.readyState >= 2 && cv.videoWidth > 0,
    );

    if (hasCamReady && cv) {
      const boxX = cam.x * cw;
      const boxY = cam.y * ch;
      const boxW = Math.max(24, cam.width * cw);
      const boxH = Math.max(24, cam.height * ch);

      ctx.save();
      ctx.globalAlpha = Math.max(0.1, Math.min(1, cam.opacity));

      traceCameraMaskPath(ctx, boxX, boxY, boxW, boxH, cam);
      ctx.clip();

      // Center-crop ("cover") camera video inside box without stretching
      const vw = cv.videoWidth;
      const vh = cv.videoHeight;
      const videoAspect = vw / vh;
      const boxAspect = boxW / boxH;

      let sx = 0;
      let sy = 0;
      let sWidth = vw;
      let sHeight = vh;

      if (videoAspect > boxAspect) {
        sWidth = vh * boxAspect;
        sx = (vw - sWidth) / 2;
      } else {
        sHeight = vw / boxAspect;
        sy = (vh - sHeight) / 2;
      }

      if (cam.mirror) {
        ctx.translate(boxX + boxW, boxY);
        ctx.scale(-1, 1);
        ctx.drawImage(cv, sx, sy, sWidth, sHeight, 0, 0, boxW, boxH);
      } else {
        ctx.drawImage(cv, sx, sy, sWidth, sHeight, boxX, boxY, boxW, boxH);
      }

      ctx.restore();

      // Draw border stroke around mask if configured
      if (cam.borderWidth > 0) {
        ctx.save();
        ctx.globalAlpha = Math.max(0.1, Math.min(1, cam.opacity));
        traceCameraMaskPath(ctx, boxX, boxY, boxW, boxH, cam);
        ctx.lineWidth = cam.borderWidth * (cw / 1280);
        ctx.strokeStyle = cam.borderColor;
        ctx.stroke();
        ctx.restore();
      }
    }
  }, [getTargetOutputSize]);

  // Run compositor loop via Web Worker (background-safe!)
  useEffect(() => {
    const stopWorker = createWorkerTicker(fps, () => {
      drawCompositorFrame();
    });
    return () => stopWorker();
  }, [fps, drawCompositorFrame]);

  // Recording elapsed timer
  useEffect(() => {
    if (status !== 'recording') return;
    const id = window.setInterval(() => {
      const now = Date.now();
      const elapsedMs = now - recordingStartTsRef.current - accumulatedPauseMsRef.current;
      setElapsedSec(Math.max(0, Math.floor(elapsedMs / 1000)));
    }, 250);
    return () => window.clearInterval(id);
  }, [status]);

  const beginMediaRecorder = useCallback(() => {
    const canvas = compositorCanvasRef.current;
    if (!canvas) return;

    // Lock exact canvas output resolution before starting MediaRecorder
    const target = getTargetOutputSize();
    canvas.width = target.width;
    canvas.height = target.height;
    drawCompositorFrame();

    const ctx = ensureAudioMixer();
    const canvasStream = canvas.captureStream(fps);
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    // Attach mixed audio destination track
    if (mixedDestRef.current && ctx) {
      const mixedAudioTracks = mixedDestRef.current.stream.getAudioTracks();
      if (mixedAudioTracks.length > 0) {
        tracks.push(mixedAudioTracks[0]);
      }
    }

    const combinedStream = new MediaStream(tracks);
    const mimeType = nativeFormat.mimeType;
    const videoBitsPerSecond = qualityPresetRef.current === '720p' ? 5_000_000 : 8_000_000;

    let recorder: MediaRecorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(combinedStream, { mimeType, videoBitsPerSecond })
        : new MediaRecorder(combinedStream);
    } catch {
      recorder = new MediaRecorder(combinedStream);
    }

    chunksRef.current = [];
    const actualMime = recorder.mimeType || mimeType || 'video/webm';
    const ext = actualMime.includes('mp4') ? 'mp4' : 'webm';
    const outWidth = canvas.width;
    const outHeight = canvas.height;

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunksRef.current.push(ev.data);
      }
    };

    recorder.onstop = () => {
      const totalMs =
        Date.now() -
        recordingStartTsRef.current -
        accumulatedPauseMsRef.current -
        (pauseStartedAtRef.current > 0 ? Date.now() - pauseStartedAtRef.current : 0);
      const duration = Math.max(1, Math.round(totalMs / 1000));

      const capturedCues = dictation.stopRecordingDictation();

      const blob = new Blob(chunksRef.current, { type: actualMime });
      const url = URL.createObjectURL(blob);
      const stamp = new Date()
        .toISOString()
        .replace(/[:.]/g, '-')
        .slice(0, 19);
      const filename = `kapture_${stamp}.${ext}`;
      const shouldAutoDownload = autoDownloadRef.current && !subtitleStyleRef.current.enabled;

      if (shouldAutoDownload) {
        triggerNativeDownload(url, filename);
      }

      const clip: RecordedClip = {
        id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
        blob,
        url,
        mimeType: actualMime,
        extension: ext,
        filename,
        durationSec: duration,
        sizeBytes: blob.size,
        width: outWidth,
        height: outHeight,
        createdAt: Date.now(),
        autoDownloaded: shouldAutoDownload,
        subtitles: capturedCues,
      };

      setRecordedClips((prev) => [clip, ...prev]);
      setActiveClip(clip);
      setStatus('idle');
      setElapsedSec(0);
      canvasStream.getTracks().forEach((t) => t.stop());
    };

    recordingStartTsRef.current = Date.now();
    accumulatedPauseMsRef.current = 0;
    pauseStartedAtRef.current = 0;
    mediaRecorderRef.current = recorder;

    if (subtitleStyleRef.current.enabled && dictation.isSupported) {
      dictation.startRecordingDictation(true);
    }

    recorder.start(500);
    setElapsedSec(0);
    setStatus('recording');
  }, [dictation, drawCompositorFrame, ensureAudioMixer, fps, getTargetOutputSize, nativeFormat.mimeType]);

  const startRecording = useCallback(async () => {
    setErrorMsg(null);
    if (!hasScreenStream) {
      const ok = await selectScreenSource();
      if (!ok) return;
      // Wait briefly for video metadata to populate
      await new Promise((r) => setTimeout(r, 250));
    }

    ensureAudioMixer();

    if (useCountdown) {
      setStatus('countdown');
      for (let i = 3; i >= 1; i--) {
        setCountdownValue(i);
        await new Promise((r) => setTimeout(r, 900));
      }
      setCountdownValue(0);
    }

    beginMediaRecorder();
  }, [beginMediaRecorder, ensureAudioMixer, hasScreenStream, selectScreenSource, useCountdown]);

  const pauseRecording = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state === 'recording') {
      rec.pause();
      pauseStartedAtRef.current = Date.now();
      dictation.pauseRecordingDictation();
      setStatus('paused');
    }
  }, [dictation]);

  const resumeRecording = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state === 'paused') {
      if (pauseStartedAtRef.current > 0) {
        accumulatedPauseMsRef.current += Date.now() - pauseStartedAtRef.current;
        pauseStartedAtRef.current = 0;
      }
      rec.resume();
      if (subtitleStyleRef.current.enabled && dictation.isSupported) {
        dictation.resumeRecordingDictation();
      }
      setStatus('recording');
    }
  }, [dictation]);

  const updateClipSubtitles = useCallback((clipId: string, subtitles: SubtitleCue[]) => {
    setRecordedClips((prev) =>
      prev.map((c) => (c.id === clipId ? { ...c, subtitles } : c)),
    );
    setActiveClip((prev) => (prev && prev.id === clipId ? { ...prev, subtitles } : prev));
  }, []);

  return {
    // Devices
    cameras,
    microphones,
    selectedMicId,
    setSelectedMicId,
    refreshDevices,

    // Streams & metadata
    screenStream,
    cameraStream: cameraStream as MediaStream | null,
    screenVideoRef,
    cameraVideoRef,
    compositorCanvasRef,
    hasScreenStream,
    screenLabel,
    screenDimensions,
    screenHasAudioTrack,
    hasCameraStream,
    hasMicStream,
    selectScreenSource,

    // Capture configuration
    captureMode,
    setCaptureMode,
    cropRect,
    setCropRect,
    qualityPreset,
    setQualityPreset,
    fps,
    setFps,
    autoDownloadNative,
    setAutoDownloadNative,
    useCountdown,
    setUseCountdown,

    // Camera overlay
    cameraConfig,
    setCameraConfig,

    // Audio mixer
    systemAudio,
    setSystemAudio,
    micAudio,
    setMicAudio,

    // Recording lifecycle
    status,
    countdownValue,
    elapsedSec,
    errorMsg,
    setErrorMsg,
    nativeFormat,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopRecording,

    // Subtitles & dictation
    subtitleStyle,
    setSubtitleStyle,
    dictation,
    updateClipSubtitles,

    // Clips & export
    recordedClips,
    activeClip,
    setActiveClip,
    getTargetOutputSize,
  };
}
