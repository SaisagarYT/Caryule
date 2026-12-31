import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAgentStore } from '../store/useAgentStore';

interface UseVoiceDictationOptions {
  onTranscript: (transcript: string) => void;
  fallbackText?: string;
}

/**
 * Reliable cross-platform voice dictation hook:
 * Uses MediaRecorder to capture microphone audio and sends it to the local
 * faster-whisper endpoint (POST /api/stt/transcribe) on Stop.
 * Zero API keys required; works identically in Electron and Chrome.
 */
export const useVoiceDictation = ({
  onTranscript,
}: UseVoiceDictationOptions) => {
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const previewTimerRef = useRef<number | null>(null);
  const previewInFlightRef = useRef(false);

  const isSupported = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return Boolean(typeof navigator.mediaDevices?.getUserMedia === 'function' && typeof MediaRecorder !== 'undefined');
  }, []);

  const clearPreviewTimer = () => {
    if (previewTimerRef.current !== null) {
      window.clearInterval(previewTimerRef.current);
      previewTimerRef.current = null;
    }
    previewInFlightRef.current = false;
  };

  const releaseStream = () => {
    clearPreviewTimer();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const stopListening = useCallback(() => {
    clearPreviewTimer();
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      setInterimTranscript((prev) => prev || 'Transcribing…');
      recorder.stop();
      return;
    }
    releaseStream();
    setIsListening(false);
    setInterimTranscript('');
  }, []);

  const dismissError = useCallback(() => setError(null), []);

  const toggleListening = useCallback(async () => {
    if (isListening) {
      stopListening();
      return;
    }

    setError(null);
    setInterimTranscript('');
    chunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) {
          chunksRef.current.push(evt.data);
        }
      };

      recorder.onstop = async () => {
        const blobType = mimeType || recorder.mimeType || 'audio/webm';
        const audioBlob = new Blob(chunksRef.current, { type: blobType });
        chunksRef.current = [];
        mediaRecorderRef.current = null;
        releaseStream();

        if (audioBlob.size < 500) {
          setIsListening(false);
          setInterimTranscript('');
          setError('No audio captured. Try speaking again.');
          return;
        }

        try {
          const backendUrl = useAgentStore.getState().backendUrl;
          const res = await fetch(`${backendUrl}/api/stt/transcribe`, {
            method: 'POST',
            headers: { 'Content-Type': blobType },
            body: audioBlob,
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            throw new Error(data?.error || `HTTP ${res.status}`);
          }
          const text = String(data?.text || '').trim();
          if (text) {
            onTranscript(text);
          } else {
            setError('No speech detected. Try again.');
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Transcription failed.';
          setError(msg);
        } finally {
          setIsListening(false);
          setInterimTranscript('');
        }
      };

      recorder.start(250);
      setIsListening(true);

      // Real-time live preview: periodically transcribe captured audio with local faster-whisper
      const previewMime = mimeType || recorder.mimeType || 'audio/webm';
      previewTimerRef.current = window.setInterval(async () => {
        if (previewInFlightRef.current) return;
        if (chunksRef.current.length === 0) return;
        const snapshot = new Blob(chunksRef.current, { type: previewMime });
        if (snapshot.size < 4000) return;
        previewInFlightRef.current = true;
        try {
          const backendUrl = useAgentStore.getState().backendUrl;
          const res = await fetch(`${backendUrl}/api/stt/transcribe`, {
            method: 'POST',
            headers: { 'Content-Type': previewMime },
            body: snapshot,
          });
          if (!res.ok) return;
          const data = await res.json().catch(() => ({}));
          const text = String(data?.text || '').trim();
          if (text && mediaRecorderRef.current) {
            setInterimTranscript(text);
          }
        } catch {
          // ignore transient preview failures; final Stop handles full transcription
        } finally {
          previewInFlightRef.current = false;
        }
      }, 1100);
    } catch (err) {
      releaseStream();
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone permission denied.'
          : 'Could not access microphone.';
      setError(msg);
      setIsListening(false);
    }
  }, [isListening, onTranscript, stopListening]);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore cleanup errors
        }
      }
      releaseStream();
    };
  }, []);

  return {
    isListening,
    isSupported,
    interimTranscript,
    error,
    toggleListening,
    stopListening,
    dismissError,
  };
};

export default useVoiceDictation;
