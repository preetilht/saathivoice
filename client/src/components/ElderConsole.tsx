import { useCallback, useEffect, useRef, useState } from 'react';
import { useA11y } from '../a11y';
import { api, type SaathiSocket } from '../hooks/useSaathiSocket';
import { useVoiceLoop } from '../hooks/useVoiceLoop';
import { startWavRecording, type Recording } from '../lib/wavRecorder';
import type { AppState, NluTrace, SttEngine } from '../types';

const SAMPLE_COMMANDS: Array<{ text: string; hint: string }> = [
  { text: 'Rahul beta ko phone lagao', hint: 'Starts the 5 s confirmation' },
  { text: 'Ruko', hint: 'Cancels the countdown' },
  { text: 'Preeti didi la call kar', hint: 'Marathi / Hinglish call' },
  { text: 'Chakkar aa raha hai, madad', hint: 'Instant SOS' },
  { text: 'Thik hai, dawai kha lungi', hint: 'Acknowledges caregiver page' },
  { text: 'Phone rakho', hint: 'Hangs up a call' },
];

const PHASE_COPY: Record<AppState['phase'], { title: string; sub: string }> = {
  IDLE: { title: 'Namaste 🙏', sub: 'Boliye: "Didi ko call karo"' },
  CONFIRMING_CALL: { title: 'Call laga rahi hoon…', sub: "Rokne ke liye 'Ruko' bolein" },
  AWAITING_DISAMBIGUATION: { title: 'Kise call karun?', sub: 'Pehla ya doosra?' },
  IN_CALL: { title: 'Baat ho rahi hai', sub: "Band karne ke liye 'Phone rakho'" },
  SOS_ACTIVE: { title: 'Madad aa rahi hai', sub: 'Ghabraiye mat. Parivaar ko alert bhej diya hai' },
};

function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [active]);
  return now;
}

const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

function TracePill({ trace, contacts }: { trace: NluTrace; contacts: AppState['contacts'] }) {
  const who = trace.match ? contacts.find((c) => c.id === trace.match!.contactId)?.name : undefined;
  return (
    <div className="trace" aria-label="Language understanding trace">
      <span className="pill pill-brand">intent: {trace.intent}</span>
      {who && <span className="pill">contact: {who} ← “{trace.match!.alias}”</span>}
      <span className="pill">conf {Math.round(trace.confidence * 100)}%</span>
      <span className="pill">NLU {trace.nluMs < 1 ? '<1' : trace.nluMs.toFixed(1)}ms offline</span>
      {trace.sttMs !== undefined && <span className="pill pill-success">Wispr STT {trace.sttMs}ms</span>}
    </div>
  );
}

const MicIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
  </svg>
);

export function ElderConsole({ socket, fullScreen = false }: { socket: SaathiSocket; fullScreen?: boolean }) {
  const { state, health, on } = socket;
  const { settings } = useA11y();
  const [heard, setHeard] = useState('');
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [wisprNote, setWisprNote] = useState<string | null>(null);
  const recRef = useRef<Recording | null>(null);

  const sendUtterance = useCallback(async (text: string, source: SttEngine) => {
    setHeard(text);
    try {
      await api.utterance(text, source);
    } catch (e) {
      setHeard(`${text} (not sent: ${(e as Error).message})`);
    }
  }, []);

  const voice = useVoiceLoop({
    lang: settings.lang,
    rate: settings.rate,
    onFinalTranscript: (t) => void sendUtterance(t, 'browser-web-speech'),
    onSpoken: (id) => void api.ttsEnd(id).catch(() => undefined),
  });

  const { speak } = voice;
  useEffect(() => on('speak', speak), [on, speak]);

  // ---- Wispr Flow push-to-talk (only when the server has a key) ----------
  const wisprEnabled = health?.wispr.enabled ?? false;
  const startPtt = async () => {
    if (recRef.current) return;
    setWisprNote(null);
    voice.setSuspended(true); // one consumer of the mic at a time
    try {
      recRef.current = await startWavRecording();
      setRecording(true);
    } catch (e) {
      voice.setSuspended(false);
      setWisprNote(`Mic unavailable: ${(e as Error).message}`);
    }
  };
  const stopPtt = async () => {
    const rec = recRef.current;
    recRef.current = null;
    setRecording(false);
    if (!rec) return;
    setBusy(true);
    try {
      const { base64, seconds } = await rec.stop();
      if (seconds < 0.3) return setWisprNote('Bahut chhota tha. Button dabaye rakhiye aur boliye.');
      const res = await api.transcribe(base64, settings.lang);
      setHeard(res.stt.text || '(kuch sunai nahi diya)');
      setWisprNote(`Wispr Flow: ${res.stt.latencyMs}ms round trip${res.stt.providerMs ? `, ${res.stt.providerMs}ms server` : ''}`);
    } catch (e) {
      setWisprNote(`Wispr Flow unavailable (${(e as Error).message}). Browser voice still works.`);
    } finally {
      setBusy(false);
      voice.setSuspended(false);
    }
  };

  const now = useNow(state?.phase === 'IN_CALL');

  if (!state) {
    return (
      <div className="card elder" aria-busy>
        <p className="phase-sub">Saathi se jud rahe hain…</p>
      </div>
    );
  }

  const phase = state.phase;
  const copy = PHASE_COPY[phase];
  const countdownContact = state.countdown && state.contacts.find((c) => c.id === state.countdown!.contactId);
  const callContact = state.activeCall && state.contacts.find((c) => c.id === state.activeCall!.contactId);
  const deliveredPage = state.pages.find((p) => p.status === 'DELIVERED');
  const orbState = phase === 'SOS_ACTIVE' ? 'sos' : voice.speaking ? 'speaking' : voice.armed ? 'listening' : 'off';
  const orbLabel = !voice.armed ? 'Saathi shuru karein' : voice.speaking ? 'Bol rahi hoon…' : voice.listening ? 'Sun rahi hoon…' : 'Taiyaar';

  return (
    <div className={`card elder ${fullScreen ? 'elder-full' : ''}`} data-phase={phase}>
      <div>
        <h1 className="phase-title" aria-live="polite">{copy.title}</h1>
        <p className="phase-sub">{copy.sub}</p>
      </div>

      <div className="orb-wrap">
        <button
          className="orb"
          data-state={orbState}
          onClick={voice.armed ? voice.disarm : voice.arm}
          aria-pressed={voice.armed}
          aria-label={voice.armed ? 'Stop listening' : 'Start Saathi voice listening'}
        >
          <span style={{ display: 'grid', placeItems: 'center', gap: 6 }}>
            <MicIcon />
            <span style={{ fontSize: '0.85rem' }}>{orbLabel}</span>
          </span>
        </button>
      </div>

      {phase === 'CONFIRMING_CALL' && state.countdown && (
        <div className="countdown" role="alert">
          <div className="small">{countdownContact?.name} ko call · {countdownContact?.phone}</div>
          <div className="countdown-num" aria-live="assertive">
            {state.countdown.started ? state.countdown.remaining : '…'}
          </div>
          <div className="small">{state.countdown.started ? 'seconds' : 'Pehle sandesh sun lijiye'}</div>
          <button className="btn btn-caution btn-lg btn-block" onClick={() => void api.cancelCall()}>
            ✋ Ruko (Cancel)
          </button>
        </div>
      )}

      {phase === 'AWAITING_DISAMBIGUATION' && state.disambiguation && (
        <div className="countdown">
          <div className="row" style={{ justifyContent: 'center' }}>
            {state.disambiguation.candidateIds.map((id, i) => {
              const c = state.contacts.find((x) => x.id === id);
              return (
                <button key={id} className="btn btn-lg" onClick={() => void sendUtterance(i === 0 ? 'pehla' : 'doosra', 'tap-simulated')}>
                  {i === 0 ? 'Pehla' : 'Doosra'}: {c?.name}
                </button>
              );
            })}
          </div>
          <button className="btn btn-block" style={{ marginTop: 12 }} onClick={() => void api.cancelCall()}>
            Ruko (Cancel)
          </button>
        </div>
      )}

      {phase === 'IN_CALL' && state.activeCall && (
        <div className="incall" role="status">
          <div className="small">Simulated call · {callContact?.phone}</div>
          <div style={{ fontSize: '1.4rem', fontWeight: 800 }}>📞 {callContact?.name}</div>
          <div className="incall-timer">{mmss(now - state.activeCall.startedAt)}</div>
          <button className="btn btn-sos btn-lg btn-block" onClick={() => void api.hangUp()}>
            Phone rakho (End call)
          </button>
        </div>
      )}

      {phase === 'SOS_ACTIVE' && state.sos && (
        <div className="sos-screen" role="alert">
          <h2>🚨 Emergency alert bheja gaya</h2>
          <p>
            {state.sos.acknowledgedAt ? `${state.sos.acknowledgedBy} ne dekh liya hai` : 'Parivaar ko abhi suchit kiya ja raha hai…'}
          </p>
          <p className="small">Triggered by: “{state.sos.utterance}”</p>
        </div>
      )}

      {deliveredPage && phase === 'IDLE' && (
        <div className="page-card" role="status">
          <span className="caption-label">💌 {deliveredPage.from} ka sandesh</span>
          <p>{deliveredPage.text}</p>
          <button className="btn btn-primary btn-lg btn-block" onClick={() => void api.ackPage(deliveredPage.id)}>
            👍 Thik hai / Haan beta
          </button>
        </div>
      )}

      <div className="caption" data-kind={voice.caption?.kind} aria-live="polite">
        <span className="caption-label">Saathi bol rahi hai</span>
        {voice.caption?.text ?? 'Namaste! Main aapki Saathi hoon. Shuru karne ke liye upar gola dabaiye.'}
      </div>

      <div className="heard" aria-live="polite">
        {voice.interim ? `… ${voice.interim}` : heard ? `Aapne kaha: “${heard}”` : ''}
      </div>

      {state.lastTrace && <TracePill trace={state.lastTrace} contacts={state.contacts} />}

      {voice.error && <p className="small" style={{ color: 'var(--caution)', textAlign: 'center', margin: 0 }}>{voice.error}</p>}

      {wisprEnabled && (
        <div className="stack">
          <button
            className={`btn btn-lg btn-block ${recording ? 'btn-caution' : 'btn-primary'}`}
            onPointerDown={() => void startPtt()}
            onPointerUp={() => void stopPtt()}
            onPointerLeave={() => recording && void stopPtt()}
            disabled={busy}
          >
            {busy ? 'Wispr Flow samajh raha hai…' : recording ? '🔴 Bol rahe hain… chhodiye' : '🎙️ Dabaiye aur boliye (Wispr Flow)'}
          </button>
          {wisprNote && <p className="small muted" style={{ textAlign: 'center', margin: 0 }}>{wisprNote}</p>}
        </div>
      )}

      {phase !== 'SOS_ACTIVE' && (
        <button className="btn btn-sos btn-lg sos-fab" onClick={() => void api.sos('SOS button tapped on bedside screen')}>
          🚨 Madad (SOS)
        </button>
      )}

      <div>
        <p className="pane-label">Sample voice commands (tap to simulate speech)</p>
        <div className="chip-row">
          {SAMPLE_COMMANDS.map((c) => (
            <button key={c.text} className="chip" title={c.hint} onClick={() => void sendUtterance(c.text, 'tap-simulated')}>
              “{c.text}”
              <span className="small muted" style={{ display: 'block' }}>{c.hint}</span>
            </button>
          ))}
        </div>
      </div>

      <p className="small muted" style={{ margin: 0 }}>
        Voice: {voice.voiceLabel} · STT: {voice.sttSupported ? `Web Speech (${settings.lang})` : 'not supported in this browser, use chips'}
        {voice.wakeLockActive && ' · Screen kept awake'}
      </p>
    </div>
  );
}
