import { useEffect, useState } from 'react';
import { api } from '../../hooks/useSaathiSocket';
import { spokenName, type Pack } from '../../i18n';
import type { AppState, UiLang } from '../../types';
import { Icon } from '../ui/Icon';

// Each live state of the bedside device gets one full-width panel: big type, one colour,
// one action. Only one of them is ever visible.

interface Props {
  state: AppState;
  lang: UiLang;
  t: Pack;
  onPick: (ordinal: 'pehla' | 'doosra') => void;
}

const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

function useTick(on: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!on) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [on]);
  return now;
}

export function StatePanels({ state, lang, t, onPick }: Props) {
  const byId = (id?: string) => state.contacts.find((c) => c.id === id);
  const now = useTick(state.phase === 'IN_CALL');

  if (state.phase === 'CONFIRMING_CALL' && state.countdown) {
    const c = byId(state.countdown.contactId);
    return (
      <div className="state-panel" data-tone="caution" role="alert">
        <div className="meta">
          {t.ui.calling(spokenName(c, lang))} · {c?.phone}
        </div>
        <div className="big-num" aria-live="assertive">
          {state.countdown.started ? state.countdown.remaining : '…'}
        </div>
        <div className="meta">{state.countdown.started ? t.ui.seconds : t.ui.listenFirst}</div>
        <button className="btn btn-caution btn-xl btn-block" onClick={() => void api.cancelCall()}>
          <Icon name="hand" /> {t.ui.cancel}
        </button>
      </div>
    );
  }

  if (state.phase === 'AWAITING_DISAMBIGUATION' && state.disambiguation) {
    return (
      <div className="state-panel" data-tone="caution">
        <div className="stack">
          {state.disambiguation.candidateIds.map((id, i) => (
            <button key={id} className="btn btn-xl btn-block" onClick={() => onPick(i === 0 ? 'pehla' : 'doosra')}>
              {i === 0 ? t.ui.first : t.ui.second}: {spokenName(byId(id), lang)}
            </button>
          ))}
          <button className="btn btn-lg btn-block btn-quiet" onClick={() => void api.cancelCall()}>
            {t.ui.cancel}
          </button>
        </div>
      </div>
    );
  }

  if (state.phase === 'IN_CALL' && state.activeCall) {
    const c = byId(state.activeCall.contactId);
    return (
      <div className="state-panel" data-tone="success" role="status">
        <div className="meta">Simulated call · {c?.phone}</div>
        <h2 className="row">
          <Icon name="phone" /> {spokenName(c, lang)}
        </h2>
        <div className="big-num big-num-md">
          {mmss(now - state.activeCall.startedAt)}
        </div>
        <button className="btn btn-sos btn-xl btn-block" onClick={() => void api.hangUp()}>
          <Icon name="phoneOff" /> {t.ui.endCall}
        </button>
      </div>
    );
  }

  if (state.phase === 'SOS_ACTIVE' && state.sos) {
    return (
      <div className="state-panel" data-tone="sos" role="alert">
        <h2 className="row">
          <Icon name="siren" /> {t.ui.sosTitle}
        </h2>
        <p className="lead">
          {state.sos.acknowledgedAt ? t.ui.sosSeen(state.sos.acknowledgedBy ?? '') : t.ui.sosNotifying(state.caretakerName)}
        </p>
        <p className="meta">“{state.sos.utterance}”</p>
      </div>
    );
  }

  const page = state.phase === 'IDLE' ? state.pages.find((p) => p.status === 'DELIVERED') : undefined;
  if (page) {
    const from = page.fromContactId ? spokenName(byId(page.fromContactId), lang) : page.from;
    return (
      <div className="message-card" role="status">
        <span className="caption-label text-success">
          <Icon name="message" /> {t.ui.messageFrom(from)}
        </span>
        <p>{page.text}</p>
        <button className="btn btn-primary btn-xl btn-block" onClick={() => void api.ackPage(page.id)}>
          <Icon name="check" /> {t.ui.ack}
        </button>
      </div>
    );
  }

  return null;
}
