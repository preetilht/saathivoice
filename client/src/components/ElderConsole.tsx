import { useCallback, useEffect, useRef, useState } from 'react';
import { useA11y } from '../a11y';
import { api, type SaathiSocket } from '../hooks/useSaathiSocket';
import { useVoiceLoop } from '../hooks/useVoiceLoop';
import { startWavRecording, type Recording } from '../lib/wavRecorder';
import { LANGS, PACKS, renderSpeech, spokenName, uiLangOf } from '../i18n';
import type { AppState, NluTrace, SttEngine } from '../types';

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
  const { settings, update } = useA11y();
  const lang = uiLangOf(settings.lang);
  const t = PACKS[lang];
  const [heard, setHeard] = useState('');
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [wisprNote, setWisprNote] = useState<string | null>(null);
  const recRef = useRef<Recording | null>(null);

  // Speech arrives as a stream. Render each one in this device's language at the moment it is spoken.
  const ctxRef = useRef({ lang, contacts: state?.contacts ?? [] });
  ctxRef.current = { lang, contacts: state?.contacts ?? [] };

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
    onFinalTranscript: (txt) => void sendUtterance(txt, 'browser-web-speech'),
    onSpoken: (id) => void api.ttsEnd(id).catch(() => undefined),
  });

  // Tell the household which language this elder device speaks, so family presets and reminders match.
  // Reports only when *this* device's language changes (or on first connect). Reacting to the server's value
  // would make two elder devices with different languages overwrite each other forever.
  const connected = !!state;
  const reportedLang = useRef<string | null>(null);
  useEffect(() => {
    if (!connected || reportedLang.current === lang) return;
    reportedLang.current = lang;
    void api.setNames({ elderLang: lang }).catch(() => undefined);
  }, [lang, connected]);

  const { speak } = voice;
  useEffect(
    () =>
      on('speak', (s) => {
        const { lang: l, contacts } = ctxRef.current;
        speak({ ...s, text: renderSpeech(s, l, { contacts }) });
      }),
    [on, speak],
  );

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
      if (seconds < 0.3) return setWisprNote(t.ui.tooShort);
      const res = await api.transcribe(base64, settings.lang);
      setHeard(res.stt.text || t.ui.nothingHeard);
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
        <p className="phase-sub">…</p>
      </div>
    );
  }

  const phase = state.phase;
  const copy = t.phase[phase];
  const byId = (id?: string) => state.contacts.find((c) => c.id === id);
  const countdownContact = byId(state.countdown?.contactId);
  const callContact = byId(state.activeCall?.contactId);
  const deliveredPage = state.pages.find((p) => p.status === 'DELIVERED');
  const pageFrom = deliveredPage ? (deliveredPage.fromContactId ? spokenName(byId(deliveredPage.fromContactId), lang) : deliveredPage.from) : '';
  const orbState = phase === 'SOS_ACTIVE' ? 'sos' : voice.speaking ? 'speaking' : voice.armed ? 'listening' : 'off';
  const orbLabel = !voice.armed ? t.ui.orbSetup : voice.speaking ? t.ui.orbSpeaking : voice.listening ? t.ui.orbListening : t.ui.orbReady;

  return (
    <div className={`card elder deva ${fullScreen ? 'elder-full' : ''}`} data-phase={phase} lang={lang}>
      <div className="seg lang-switch" role="group" aria-label={t.ui.language}>
        {LANGS.map((l) => (
          <button key={l.code} type="button" aria-pressed={settings.lang === l.code} onClick={() => update({ lang: l.code })} title={l.english}>
            {l.label}
          </button>
        ))}
      </div>

      <div>
        <h1 className="phase-title" aria-live="polite">{copy.title}</h1>
        <p className="phase-sub">{copy.sub}</p>
      </div>

      <div className="row" style={{ justifyContent: 'center' }} role="status" aria-live="polite">
        {voice.handsFree ? (
          <span className={`pill pill-wrap ${voice.speaking ? 'pill-caution' : 'pill-success'}`}>
            <span className="dot" aria-hidden />
            {voice.speaking ? t.ui.handsFreePaused : voice.listening ? t.ui.handsFreeOn : t.ui.handsFreeReconnecting}
          </span>
        ) : (
          <span className="pill pill-wrap pill-caution">{t.ui.handsFreeSetup}</span>
        )}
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
          <div className="small">
            {t.ui.calling(spokenName(countdownContact, lang))} · {countdownContact?.phone}
          </div>
          <div className="countdown-num" aria-live="assertive">
            {state.countdown.started ? state.countdown.remaining : '…'}
          </div>
          <div className="small">{state.countdown.started ? t.ui.seconds : t.ui.listenFirst}</div>
          <button className="btn btn-caution btn-lg btn-block" onClick={() => void api.cancelCall()}>
            {t.ui.cancel}
          </button>
        </div>
      )}

      {phase === 'AWAITING_DISAMBIGUATION' && state.disambiguation && (
        <div className="countdown">
          <div className="row" style={{ justifyContent: 'center' }}>
            {state.disambiguation.candidateIds.map((id, i) => (
              <button key={id} className="btn btn-lg" onClick={() => void sendUtterance(i === 0 ? 'pehla' : 'doosra', 'tap-simulated')}>
                {i === 0 ? t.ui.first : t.ui.second}: {spokenName(byId(id), lang)}
              </button>
            ))}
          </div>
          <button className="btn btn-block" style={{ marginTop: 12 }} onClick={() => void api.cancelCall()}>
            {t.ui.cancel}
          </button>
        </div>
      )}

      {phase === 'IN_CALL' && state.activeCall && (
        <div className="incall" role="status">
          <div className="small">Simulated call · {callContact?.phone}</div>
          <div style={{ fontSize: '1.4rem', fontWeight: 800 }}>📞 {spokenName(callContact, lang)}</div>
          <div className="incall-timer">{mmss(now - state.activeCall.startedAt)}</div>
          <button className="btn btn-sos btn-lg btn-block" onClick={() => void api.hangUp()}>
            {t.ui.endCall}
          </button>
        </div>
      )}

      {phase === 'SOS_ACTIVE' && state.sos && (
        <div className="sos-screen" role="alert">
          <h2>{t.ui.sosTitle}</h2>
          <p>{state.sos.acknowledgedAt ? t.ui.sosSeen(state.sos.acknowledgedBy ?? '') : t.ui.sosNotifying(state.caretakerName)}</p>
          <p className="small">“{state.sos.utterance}”</p>
        </div>
      )}

      {deliveredPage && phase === 'IDLE' && (
        <div className="page-card" role="status">
          <span className="caption-label">{t.ui.messageFrom(pageFrom)}</span>
          <p>{deliveredPage.text}</p>
          <button className="btn btn-primary btn-lg btn-block" onClick={() => void api.ackPage(deliveredPage.id)}>
            {t.ui.ack}
          </button>
        </div>
      )}

      <div className="caption" data-kind={voice.caption?.kind} aria-live="polite">
        <span className="caption-label">{t.ui.captionLabel}</span>
        {voice.caption?.text ?? (voice.handsFree ? t.ui.captionReady : t.ui.captionWelcome)}
      </div>

      <div className="heard" aria-live="polite">
        {voice.interim ? `… ${voice.interim}` : heard ? `${t.ui.youSaid}: “${heard}”` : ''}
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
            {busy ? t.ui.wisprBusy : recording ? t.ui.wisprRecording : t.ui.wisprIdle}
          </button>
          {wisprNote && <p className="small muted" style={{ textAlign: 'center', margin: 0 }}>{wisprNote}</p>}
        </div>
      )}

      {phase !== 'SOS_ACTIVE' && (
        <button className="btn btn-sos btn-lg sos-fab" onClick={() => void api.sos('SOS button tapped on bedside screen')}>
          {t.ui.sos}
        </button>
      )}

      <div>
        <p className="pane-label">{t.ui.chips}</p>
        <div className="chip-row">
          {t.samples.map((c) => (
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
