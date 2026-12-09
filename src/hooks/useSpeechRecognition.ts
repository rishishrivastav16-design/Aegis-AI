import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  readonly length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike extends Event {
  readonly error: string;
  readonly message?: string;
}

interface SpeechRecognitionInstanceLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onstart: ((this: SpeechRecognitionInstanceLike, ev: Event) => void) | null;
  onresult: ((this: SpeechRecognitionInstanceLike, ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((this: SpeechRecognitionInstanceLike, ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: ((this: SpeechRecognitionInstanceLike, ev: Event) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstanceLike;

interface WindowWithSpeech extends Window {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

export interface UseSpeechRecognitionOptions {
  initialLang?: string;
  onTranscriptChange: (combinedTranscript: string, meta: { isFinal: boolean; spokenText: string }) => void;
  onSessionComplete?: (spokenText: string) => void;
}

export interface UseSpeechRecognitionResult {
  isSupported: boolean;
  isListening: boolean;
  interimTranscript: string;
  error: string | null;
  lang: string;
  setLang: (lang: string) => void;
  clearError: () => void;
  startListening: () => void;
  stopListening: () => void;
  abortListening: () => void;
  toggleListening: () => void;
}

function getSpeechConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as WindowWithSpeech;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function mapSpeechError(code: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone permission denied. Enable mic access in browser site settings.';
    case 'no-speech':
      return 'No speech detected. Speak closer to the microphone and try again.';
    case 'audio-capture':
      return 'No microphone detected on this device.';
    case 'network':
      return 'Speech recognition network error. Check your internet connection.';
    case 'language-not-supported':
      return 'Selected speech language is not supported by this browser.';
    default:
      return 'Voice input stopped unexpectedly. Please try again.';
  }
}

export function useSpeechRecognition({
  initialLang,
  onTranscriptChange,
  onSessionComplete,
}: UseSpeechRecognitionOptions): UseSpeechRecognitionResult {
  const defaultLang =
    initialLang ||
    (typeof navigator !== 'undefined' && navigator.language?.startsWith('en')
      ? navigator.language
      : 'en-US');

  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [lang, setLang] = useState(defaultLang);

  const isSupported = Boolean(getSpeechConstructor());

  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const finalSpokenRef = useRef('');
  const hadErrorRef = useRef(false);
  const abortedByUserRef = useRef(false);

  const onTranscriptChangeRef = useRef(onTranscriptChange);
  const onSessionCompleteRef = useRef(onSessionComplete);

  useEffect(() => {
    onTranscriptChangeRef.current = onTranscriptChange;
  }, [onTranscriptChange]);

  useEffect(() => {
    onSessionCompleteRef.current = onSessionComplete;
  }, [onSessionComplete]);

  const clearError = useCallback(() => setError(null), []);

  const stopListening = useCallback(() => {
    const instance = recognitionRef.current;
    if (instance) {
      try {
        instance.stop();
      } catch {
        setIsListening(false);
      }
    } else {
      setIsListening(false);
    }
  }, []);

  const abortListening = useCallback(() => {
    abortedByUserRef.current = true;
    const instance = recognitionRef.current;
    if (instance) {
      try {
        instance.abort();
      } catch {
        setIsListening(false);
      }
    }
    setIsListening(false);
    setInterimTranscript('');
  }, []);

  const startListening = useCallback(() => {
    const SpeechRecognitionCtor = getSpeechConstructor();
    if (!SpeechRecognitionCtor) {
      setError('Voice input requires Chrome, Edge, or Safari with Web Speech API support.');
      return;
    }

    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      setError('Microphone access requires a secure HTTPS connection.');
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore stale instance cleanup errors
      }
      recognitionRef.current = null;
    }

    setError(null);
    setInterimTranscript('');
    finalSpokenRef.current = '';
    hadErrorRef.current = false;
    abortedByUserRef.current = false;

    try {
      const recognition = new SpeechRecognitionCtor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.lang = lang;

      recognition.onstart = () => {
        setIsListening(true);
        setError(null);
      };

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let finalParts = '';
        let interimParts = '';

        for (let i = 0; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result[0]?.transcript?.trim();
          if (!text) continue;
          if (result.isFinal) {
            finalParts += (finalParts ? ' ' : '') + text;
          } else {
            interimParts += (interimParts ? ' ' : '') + text;
          }
        }

        finalSpokenRef.current = finalParts;
        setInterimTranscript(interimParts);

        const combined = [finalParts, interimParts].filter(Boolean).join(' ').trim();
        onTranscriptChangeRef.current(combined, {
          isFinal: !interimParts && Boolean(finalParts),
          spokenText: combined,
        });
      };

      recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
        if (event.error === 'aborted' && abortedByUserRef.current) {
          return;
        }
        hadErrorRef.current = true;
        setError(mapSpeechError(event.error));
        setIsListening(false);
        setInterimTranscript('');
      };

      recognition.onend = () => {
        recognitionRef.current = null;
        setIsListening(false);
        setInterimTranscript('');

        const completedText = finalSpokenRef.current.trim();
        if (!hadErrorRef.current && !abortedByUserRef.current && completedText) {
          onSessionCompleteRef.current?.(completedText);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setIsListening(false);
      setError('Unable to start voice recognition. Please check microphone permissions.');
    }
  }, [lang]);

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  }, [isListening, startListening, stopListening]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          abortedByUserRef.current = true;
          recognitionRef.current.abort();
        } catch {
          // ignore unmount cleanup errors
        }
        recognitionRef.current = null;
      }
    };
  }, []);

  return {
    isSupported,
    isListening,
    interimTranscript,
    error,
    lang,
    setLang,
    clearError,
    startListening,
    stopListening,
    abortListening,
    toggleListening,
  };
}
