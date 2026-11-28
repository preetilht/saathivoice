import { useCallback, useEffect, useRef, useState } from 'react';
import type { Speech } from '../types';
import { getRecognitionCtor, type SpeechRecognitionLike } from '../lib/speechTypes';

export type VoiceLang = 'hi-IN' | 'mr-IN';

// ---------------------------------------------------------------------------
// Indian TTS voice selection
// ---------------------------------------------------------------------------

/** Known good Indic voices across Chrome, Edge, macOS/iOS and Android. */
const PREFERRED_NAMES = /google\s*(हिन्दी|hindi|मराठी|marathi)|lekha|neel|kiyara|kalpana|hemant|swara|madhur|aarohi|manohar|heera|ravi|hindi|marathi|हिन्दी|मराठी/i;

/**
 * Ranks the installed voices for a vernacular prompt. Without this, many desktop
 * browsers fall back to en-US and read "Preeti didi ko call laga rahi hoon" like
 * line noise. Order of preference: exact locale > same language > hi-IN (for Marathi)
 * > en-IN (Indian English reads Hinglish acceptably) > browser default.
 */
export function rankVoices(voices: SpeechSynthesisVoice[], lang: VoiceLang): SpeechSynthesisVoice[] {
  const primary = lang.slice(0, 2);
  const score = (v: SpeechSynthesisVoice) => {
    const vl = v.lang.replace('_', '-').toLowerCase();
    let s = 0;
    if (vl === lang.toLowerCase()) s = 100;
    else if (vl.startsWith(primary)) s = 90;
    else if (vl.startsWith('hi')) s = 80;
    else if (vl === 'en-in') s = 60;
    else return -1;
    if (PREFERRED_NAMES.test(v.name)) s += 8;
    if (/google|natural|neural|premium|enhanced/i.test(v.name)) s += 4;
    if (v.localService) s += 1; // works offline
    return s;
  };
  return voices
    .map((v) => ({ v, s: score(v) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.v);
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export interface VoiceLoopOptions {
  lang: VoiceLang;
  rate: number;
  onFinalTranscript: (text: string) => void;
  /** Fired when a server speech finishes (or is skipped). The server uses it to start the 5 s countdown. */
  onSpoken: (speechId: string) => void;
}

export interface VoiceLoop {
  sttSupported: boolean;
  ttsSupported: boolean;
  armed: boolean;
  listening: boolean;
  speaking: boolean;
  interim: string;
  caption: Speech | null;
  voiceLabel: string;
  error: string | null;
  wakeLockActive: boolean;
  arm: () => void;
  disarm: () => void;
  speak: (speech: Speech) => void;
  /** Hands the mic to something else, such as Wispr push-to-talk, without disarming. */
  setSuspended: (suspended: boolean) => void;
}

interface WakeLockSentinelLike {
  release: () => Promise<void>;
  addEventListener: (t: 'release', fn: () => void) => void;
}

export function useVoiceLoop({ lang, rate, onFinalTranscript, onSpoken }: VoiceLoopOptions): VoiceLoop {
  const RecognitionCtor = getRecognitionCtor();
  const sttSupported = !!RecognitionCtor;
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const [armed, setArmed] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [interim, setInterim] = useState('');
  const [caption, setCaption] = useState<Speech | null>(null);
  const [voiceLabel, setVoiceLabel] = useState('browser default');
  const [error, setError] = useState<string | null>(null);
  const [wakeLockActive, setWakeLockActive] = useState(false);

  // Recognition and TTS callbacks outlive renders, so all mutable flags live in refs.
  const armedRef = useRef(false);
  const speakingRef = useRef(false);
  const suspendedRef = useRef(false);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const queueRef = useRef<Speech[]>([]);
  const currentRef = useRef<{ speech: Speech; done: boolean; timer?: number } | null>(null);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const wakeRef = useRef<WakeLockSentinelLike | null>(null);
  const restartTimer = useRef<number>();
  const cbRef = useRef({ onFinalTranscript, onSpoken, lang, rate });
  cbRef.current = { onFinalTranscript, onSpoken, lang, rate };

  // ---- voices -------------------------------------------------------------
  useEffect(() => {
    if (!ttsSupported) return;
    const load = () => {
      voicesRef.current = rankVoices(speechSynthesis.getVoices(), lang);
      const best = voicesRef.current[0];
      setVoiceLabel(best ? `${best.name} (${best.lang})` : 'browser default. Install a Hindi voice for best results');
    };
    load();
    speechSynthesis.addEventListener('voiceschanged', load);
    return () => speechSynthesis.removeEventListener('voiceschanged', load);
  }, [lang, ttsSupported]);

  // ---- recognition --------------------------------------------------------
  const startRecognition = useCallback(() => {
    window.clearTimeout(restartTimer.current);
    const rec = recRef.current;
    if (!rec || !armedRef.current || speakingRef.current || suspendedRef.current) return;
    try {
      rec.start();
    } catch {
      /* InvalidStateError: already running */
    }
  }, []);

  const stopRecognition = useCallback(() => {
    window.clearTimeout(restartTimer.current);
    try {
      recRef.current?.abort();
    } catch {
      /* not running */
    }
  }, []);

  useEffect(() => {
    if (!RecognitionCtor) return;
    const rec = new RecognitionCtor();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onstart = () => setListening(true);
    rec.onresult = (ev) => {
      // Echo gate, second layer: drop anything that arrives while Saathi is talking.
      if (speakingRef.current) return;
      let partial = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const r = ev.results[i];
        const text = r[0]?.transcript?.trim() ?? '';
        if (r.isFinal) {
          if (text) cbRef.current.onFinalTranscript(text);
        } else partial += text + ' ';
      }
      setInterim(partial.trim());
    };
    rec.onerror = (ev) => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        setError('Microphone permission denied. Allow mic access, or use the sample command chips below.');
        armedRef.current = false;
        setArmed(false);
      } else if (ev.error === 'network') {
        setError('Browser speech service unreachable (Chrome needs internet for Web Speech). Sample chips still work.');
      } else if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
        setError(`Speech recognition: ${ev.error}`);
      }
    };
    rec.onend = () => {
      setListening(false);
      setInterim('');
      // Chrome ends continuous sessions after silence. Restart unless the echo gate is closed.
      if (armedRef.current && !speakingRef.current && !suspendedRef.current) {
        restartTimer.current = window.setTimeout(startRecognition, 300);
      }
    };
    recRef.current = rec;
    if (armedRef.current) startRecognition();
    return () => {
      rec.onend = null;
      rec.onresult = null;
      try {
        rec.abort();
      } catch {
        /* ignore */
      }
      recRef.current = null;
    };
  }, [RecognitionCtor, lang, startRecognition]);

  // ---- TTS queue with echo gating -----------------------------------------
  const finish = useCallback(
    (speech: Speech) => {
      const cur = currentRef.current;
      if (!cur || cur.speech.id !== speech.id || cur.done) return;
      cur.done = true;
      window.clearTimeout(cur.timer);
      currentRef.current = null;
      cbRef.current.onSpoken(speech.id);
      if (queueRef.current.length) {
        window.setTimeout(processQueue, 120);
      } else {
        speakingRef.current = false;
        setSpeaking(false);
        // Reopen the mic right away so "Ruko" lands inside the countdown.
        restartTimer.current = window.setTimeout(startRecognition, 250);
      }
    },
    // processQueue is a hoisted function declaration that only touches refs and stable setters.
    [startRecognition],
  );

  function processQueue() {
    if (currentRef.current) return;
    const speech = queueRef.current.shift();
    if (!speech) return;
    speakingRef.current = true;
    setSpeaking(true);
    setCaption(speech);
    stopRecognition(); // echo gate: the mic never transcribes our own voice
    currentRef.current = { speech, done: false };

    const { rate: r, lang: l } = cbRef.current;
    // Safety net: Chrome sometimes never fires onend for an utterance.
    const budgetMs = Math.max(3500, (speech.text.length * 95) / r + 1500);
    currentRef.current.timer = window.setTimeout(() => finish(speech), budgetMs);

    if (!ttsSupported) {
      window.setTimeout(() => finish(speech), Math.min(budgetMs, 1800));
      return;
    }
    const u = new SpeechSynthesisUtterance(speech.text);
    const voice = voicesRef.current[0];
    if (voice) u.voice = voice;
    u.lang = voice?.lang ?? l;
    u.rate = r;
    u.pitch = 1;
    u.onend = () => finish(speech);
    u.onerror = () => finish(speech);
    speechSynthesis.speak(u);
  }

  const speak = useCallback(
    (speech: Speech) => {
      if (speech.interrupt) {
        // Report every dropped item as spoken so server-side waits never hang.
        queueRef.current.forEach((s) => cbRef.current.onSpoken(s.id));
        queueRef.current = [speech];
        const cur = currentRef.current;
        if (cur) {
          if (ttsSupported) speechSynthesis.cancel();
          finish(cur.speech);
        } else processQueue();
        return;
      }
      queueRef.current.push(speech);
      processQueue();
    },
    [finish, ttsSupported],
  );

  // ---- wake lock (bedside phone stays on) ---------------------------------
  const acquireWakeLock = useCallback(async () => {
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<WakeLockSentinelLike> } };
    if (!nav.wakeLock || wakeRef.current) return;
    try {
      const lock = await nav.wakeLock.request('screen');
      wakeRef.current = lock;
      setWakeLockActive(true);
      lock.addEventListener('release', () => {
        wakeRef.current = null;
        setWakeLockActive(false);
      });
    } catch {
      setWakeLockActive(false);
    }
  }, []);

  useEffect(() => {
    // The OS drops the lock whenever the tab is hidden, so take it again on return.
    const onVis = () => {
      if (document.visibilityState === 'visible' && armedRef.current) void acquireWakeLock();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [acquireWakeLock]);

  // ---- public controls ----------------------------------------------------
  const arm = useCallback(() => {
    armedRef.current = true;
    setArmed(true);
    setError(null);
    // The first speak must happen inside a user gesture or iOS/Chrome keep TTS muted.
    if (ttsSupported) {
      const unlock = new SpeechSynthesisUtterance(' ');
      unlock.volume = 0;
      speechSynthesis.speak(unlock);
    }
    void acquireWakeLock();
    startRecognition();
  }, [acquireWakeLock, startRecognition, ttsSupported]);

  const disarm = useCallback(() => {
    armedRef.current = false;
    setArmed(false);
    stopRecognition();
    void wakeRef.current?.release();
  }, [stopRecognition]);

  const setSuspended = useCallback(
    (s: boolean) => {
      suspendedRef.current = s;
      if (s) stopRecognition();
      else startRecognition();
    },
    [startRecognition, stopRecognition],
  );

  useEffect(
    () => () => {
      armedRef.current = false;
      window.clearTimeout(restartTimer.current);
      if (ttsSupported) speechSynthesis.cancel();
      void wakeRef.current?.release();
    },
    [ttsSupported],
  );

  return { sttSupported, ttsSupported, armed, listening, speaking, interim, caption, voiceLabel, error, wakeLockActive, arm, disarm, speak, setSuspended };
}
