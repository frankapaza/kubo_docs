import { useEffect, useRef, useState } from 'react';

/**
 * Herramientas de levantamiento en campo: dictado por voz (reconocimiento del
 * navegador, español de Perú) y OCR de una foto de un documento en papel
 * (tesseract.js, en el propio navegador: la foto no sale del equipo).
 */

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

function recognitionCtor(): (new () => Recognition) | null {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const dictationSupported = (): boolean => recognitionCtor() !== null;

/** Dictado: llama a `onText` con cada frase reconocida (final). */
export function useDictation(onText: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const cb = useRef(onText);
  cb.current = onText;

  useEffect(() => () => rec.current?.stop(), []);

  const start = () => {
    const Ctor = recognitionCtor();
    if (!Ctor) {
      setError('Este navegador no permite dictado. En el iPad puedes usar el micrófono del teclado.');
      return;
    }
    const r = new Ctor();
    r.lang = 'es-PE';
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) {
          const t = res[0].transcript.trim();
          if (t) cb.current(t.charAt(0).toUpperCase() + t.slice(1));
        }
      }
    };
    r.onerror = (e) => setError(e.error === 'not-allowed' ? 'Permite el uso del micrófono para dictar.' : 'El dictado se detuvo. Inténtalo otra vez.');
    r.onend = () => setListening(false);
    rec.current = r;
    setError(null);
    setListening(true);
    r.start();
  };
  const stop = () => {
    rec.current?.stop();
    setListening(false);
  };
  return { listening, error, start, stop };
}

/** Texto de una foto de documento (español), con el avance de 0 a 1. */
export async function ocrImage(file: Blob, onProgress?: (p: number) => void): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('spa', 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') onProgress?.(m.progress);
    },
  });
  try {
    const { data } = await worker.recognize(file);
    return data.text
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  } finally {
    await worker.terminate();
  }
}
