import { useCallback, useEffect, useRef, useState } from 'react';
import type { SubtitleCue } from '../types/subtitles';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function splitLongPhraseIntoCues(
  text: string,
  startSec: number,
  endSec: number,
  maxWordsPerCue = 12,
): SubtitleCue[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length === 0) return [];

  const totalDur = Math.max(0.8, endSec - startSec);
  if (words.length <= maxWordsPerCue) {
    return [
      {
        id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}_${Math.random()}`,
        startSec: Number(startSec.toFixed(2)),
        endSec: Number((startSec + totalDur).toFixed(2)),
        text: words.join(' '),
      },
    ];
  }

  const chunks: string[][] = [];
  for (let i = 0; i < words.length; i += maxWordsPerCue) {
    chunks.push(words.slice(i, i + maxWordsPerCue));
  }

  const cues: SubtitleCue[] = [];
  let cursor = startSec;
  for (let i = 0; i < chunks.length; i++) {
    const proportion = chunks[i].length / words.length;
    const chunkDur = Math.max(0.7, totalDur * proportion);
    const cueEnd = i === chunks.length - 1 ? Math.max(cursor + 0.6, endSec) : cursor + chunkDur;
    cues.push({
      id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}_${i}_${Math.random()}`,
      startSec: Number(cursor.toFixed(2)),
      endSec: Number(cueEnd.toFixed(2)),
      text: chunks[i].join(' '),
    });
    cursor = cueEnd;
  }
  return cues;
}

export function useSpeechDictation(getElapsedSec: () => number) {
  const isSupported = Boolean(getSpeechRecognitionCtor());
  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [dictationError, setDictationError] = useState<string | null>(null);
  const [liveCues, setLiveCues] = useState<SubtitleCue[]>([]);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const shouldListenRef = useRef(false);
  const modeRef = useRef<'recording' | 'test'>('recording');
  const segmentStartSecRef = useRef<number | null>(null);
  const latestInterimRef = useRef<string>('');
  const liveCuesRef = useRef<SubtitleCue[]>([]);
  const onTestTranscriptRef = useRef<((text: string) => void) | null>(null);

  const flushPendingInterim = useCallback(() => {
    const pending = latestInterimRef.current.trim();
    if (!pending) return;
    const endSec = Math.max(0.8, getElapsedSec());
    const startSec =
      segmentStartSecRef.current !== null
        ? Math.min(segmentStartSecRef.current, Math.max(0, endSec - 0.8))
        : Math.max(0, endSec - 2);
    const newCues = splitLongPhraseIntoCues(pending, startSec, endSec);
    if (newCues.length > 0) {
      liveCuesRef.current = [...liveCuesRef.current, ...newCues];
      setLiveCues(liveCuesRef.current);
    }
    latestInterimRef.current = '';
    segmentStartSecRef.current = null;
    setInterimText('');
  }, [getElapsedSec]);

  const spawnRecognizer = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setDictationError(
        'El dictado por voz del navegador requiere Google Chrome o Edge compatible con Web Speech API.',
      );
      return;
    }

    try {
      recognitionRef.current?.abort();
    } catch {
      // ignore
    }

    const rec = new Ctor();
    rec.lang = 'es-MX';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onresult = (event: SpeechRecognitionEventLike) => {
      let interimAccum = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const transcript = (res[0]?.transcript || '').trim();
        if (!transcript) continue;

        if (res.isFinal) {
          if (modeRef.current === 'test') {
            onTestTranscriptRef.current?.(transcript);
            setInterimText('');
            latestInterimRef.current = '';
          } else {
            const endSec = Math.max(0.8, getElapsedSec());
            const startSec =
              segmentStartSecRef.current !== null
                ? Math.min(segmentStartSecRef.current, Math.max(0, endSec - 0.6))
                : Math.max(0, endSec - Math.max(1.2, transcript.split(' ').length * 0.35));

            const newCues = splitLongPhraseIntoCues(transcript, startSec, endSec);
            if (newCues.length > 0) {
              liveCuesRef.current = [...liveCuesRef.current, ...newCues];
              setLiveCues(liveCuesRef.current);
            }
            segmentStartSecRef.current = null;
            latestInterimRef.current = '';
            setInterimText('');
          }
        } else {
          if (segmentStartSecRef.current === null && modeRef.current === 'recording') {
            segmentStartSecRef.current = Math.max(0, getElapsedSec());
          }
          interimAccum += `${transcript} `;
        }
      }

      const trimmedInterim = interimAccum.trim();
      if (trimmedInterim) {
        latestInterimRef.current = trimmedInterim;
        setInterimText(trimmedInterim);
        if (modeRef.current === 'test') {
          onTestTranscriptRef.current?.(trimmedInterim);
        }
      }
    };

    rec.onerror = (ev: SpeechRecognitionErrorEventLike) => {
      if (ev.error === 'no-speech' || ev.error === 'aborted') {
        return;
      }
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        shouldListenRef.current = false;
        setIsListening(false);
        setDictationError(
          `Permiso de dictado denegado (${ev.error}). Verifica el permiso de micrófono en Chrome.`,
        );
        return;
      }
      if (ev.error === 'network') {
        setDictationError(
          'El dictado de voz de Chrome requiere conexión a Internet para procesar español (es-MX).',
        );
      } else {
        setDictationError(`Error en dictado de voz: ${ev.error}`);
      }
    };

    rec.onend = () => {
      if (shouldListenRef.current) {
        window.setTimeout(() => {
          if (shouldListenRef.current) {
            spawnRecognizer();
          }
        }, 180);
      } else {
        setIsListening(false);
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
      setIsListening(true);
      setDictationError(null);
    } catch (err) {
      setIsListening(false);
      setDictationError(
        err instanceof Error ? `No se pudo iniciar el dictado: ${err.message}` : 'Error de dictado.',
      );
    }
  }, [getElapsedSec]);

  const startRecordingDictation = useCallback(
    (resetCues = true) => {
      if (resetCues) {
        liveCuesRef.current = [];
        setLiveCues([]);
      }
      segmentStartSecRef.current = null;
      latestInterimRef.current = '';
      setInterimText('');
      modeRef.current = 'recording';
      shouldListenRef.current = true;
      spawnRecognizer();
    },
    [spawnRecognizer],
  );

  const pauseRecordingDictation = useCallback(() => {
    shouldListenRef.current = false;
    flushPendingInterim();
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    setIsListening(false);
  }, [flushPendingInterim]);

  const resumeRecordingDictation = useCallback(() => {
    modeRef.current = 'recording';
    shouldListenRef.current = true;
    spawnRecognizer();
  }, [spawnRecognizer]);

  const stopRecordingDictation = useCallback((): SubtitleCue[] => {
    shouldListenRef.current = false;
    flushPendingInterim();
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    setIsListening(false);
    return [...liveCuesRef.current];
  }, [flushPendingInterim]);

  const startTestDictation = useCallback(
    (onTranscript: (text: string) => void) => {
      onTestTranscriptRef.current = onTranscript;
      modeRef.current = 'test';
      shouldListenRef.current = true;
      spawnRecognizer();
    },
    [spawnRecognizer],
  );

  const stopTestDictation = useCallback(() => {
    shouldListenRef.current = false;
    onTestTranscriptRef.current = null;
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    setIsListening(false);
    setInterimText('');
  }, []);

  useEffect(() => {
    return () => {
      shouldListenRef.current = false;
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
    };
  }, []);

  return {
    isSupported,
    isListening,
    interimText,
    dictationError,
    setDictationError,
    liveCues,
    startRecordingDictation,
    pauseRecordingDictation,
    resumeRecordingDictation,
    stopRecordingDictation,
    startTestDictation,
    stopTestDictation,
  };
}
