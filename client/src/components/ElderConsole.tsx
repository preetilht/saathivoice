import { useCallback, useEffect, useRef, useState } from 'react';
import { useA11y } from '../a11y';
import { api, type SaathiSocket } from '../hooks/useSaathiSocket';
import { useVoiceLoop } from '../hooks/useVoiceLoop';
import { PACKS, renderSpeech, uiLangOf } from '../i18n';
import type { SttEngine } from '../types';
import { DemoPanel } from './elder/DemoPanel';
import { ElderTop } from './elder/ElderTop';
import { StatePanels } from './elder/StatePanels';
import { WisprTalkButton } from './elder/WisprTalkButton';
import { Icon } from './ui/Icon';
import { Badge } from './ui/primitives';

/** The bedside device. Hands-free by design: after a one-time caregiver tap, nothing needs pressing. */
export function ElderConsole({ socket, fullScreen = false }: { socket: SaathiSocket; fullScreen?: boolean }) {
  const { state, health, on } = socket;
  const { settings, update } = useA11y();
  const lang = uiLangOf(settings.lang);
  const t = PACKS[lang];
  const [heard, setHeard] = useState('');

  // Speech arrives as a stream; each one is rendered in this device's language at the moment it is spoken.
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

  // Report this device's language only when it changes here; reacting to the server's value would let
  // two elder devices with different languages overwrite each other forever.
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

  if (!state) {
    return (
      <div className={`elder ${fullScreen ? 'elder-full' : ''}`} role="status" aria-busy="true" aria-label="Connecting">
        <div className="skeleton skeleton-clock" />
        <div className="skeleton skeleton-orb" />
        <div className="skeleton skeleton-caption" />
      </div>
    );
  }

  const phase = state.phase;
  const orbState = phase === 'SOS_ACTIVE' ? 'sos' : voice.speaking ? 'speaking' : voice.armed ? 'listening' : 'off';
  const orbLabel = !voice.armed ? t.ui.orbSetup : voice.speaking ? t.ui.orbSpeaking : voice.listening ? t.ui.orbListening : t.ui.orbReady;

  return (
    <div className={`elder ${fullScreen ? 'elder-full' : ''}`} data-phase={phase} lang={lang}>
      <ElderTop lang={settings.lang} onLang={(l) => update({ lang: l })} label={t.ui.language} searchPlaceholder={t.ui.searchLanguage} />

      <div className="elder-hero">
        <h1 aria-live="polite">{t.phase[phase].title}</h1>
        <p>{t.phase[phase].sub}</p>
      </div>

      <div className="orb-wrap">
        <button
          className="orb"
          data-state={orbState}
          onClick={voice.armed ? voice.disarm : voice.arm}
          aria-pressed={voice.armed}
          aria-label={voice.armed ? 'Stop hands-free listening' : 'Start hands-free listening'}
        >
          <Icon name="mic" />
        </button>
        <span className="orb-label">{orbLabel}</span>
        <div role="status" aria-live="polite">
          {voice.handsFree ? (
            <Badge tone={voice.speaking ? 'caution' : 'success'} dot wrap>
              {voice.speaking ? t.ui.handsFreePaused : voice.listening ? t.ui.handsFreeOn : t.ui.handsFreeReconnecting}
            </Badge>
          ) : (
            // One-time setup hint for the caregiver: quiet helper text, not a warning colour.
            <p className="orb-help">{t.ui.handsFreeSetup}</p>
          )}
        </div>
      </div>

      <StatePanels state={state} lang={lang} t={t} onPick={(o) => void sendUtterance(o, 'tap-simulated')} />

      <div className="caption" data-kind={voice.caption?.kind} aria-live="polite">
        <span className="caption-label">
          <Icon name="volume" /> {t.ui.captionLabel}
        </span>
        {voice.caption?.text ?? (voice.handsFree ? t.ui.captionReady : t.ui.captionWelcome)}
      </div>

      {(voice.interim || heard) && (
        <div className="heard" aria-live="polite">
          {voice.interim ? `… ${voice.interim}` : `${t.ui.youSaid}: “${heard}”`}
        </div>
      )}

      {voice.error && (
        <div className="notice" data-tone="caution" role="alert">
          <Icon name="alert" />
          <div>{voice.error}</div>
        </div>
      )}

      {health?.wispr.enabled && <WisprTalkButton t={t} lang={settings.lang} onHeard={setHeard} suspendListening={voice.setSuspended} />}

      {phase !== 'SOS_ACTIVE' && (
        <button className="btn btn-sos btn-xl btn-block" onClick={() => void api.sos('SOS button tapped on bedside screen')}>
          <Icon name="siren" /> {t.ui.sos}
        </button>
      )}

      <DemoPanel
        t={t}
        state={state}
        open={!fullScreen}
        onSay={(text) => void sendUtterance(text, 'tap-simulated')}
        techLine={`Voice: ${voice.voiceLabel} · Listening: ${voice.sttSupported ? `Web Speech ${settings.lang}` : 'not supported here'}${voice.wakeLockActive ? ' · screen kept awake' : ''}`}
      />
    </div>
  );
}
