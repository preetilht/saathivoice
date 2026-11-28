import { useEffect, useState } from 'react';
import { api } from '../../hooks/useSaathiSocket';
import type { HealthReport } from '../../types';
import type { AppState, CareTask, ElderPhoneStatus, NluTrace } from '../../types';
import { Icon } from '../ui/Icon';
import { Badge, CardDesc, CardHeader, EmptyState, Progress, hhmm } from '../ui/primitives';

export function CareProgress({ tasks, caretakerName }: { tasks: CareTask[]; caretakerName: string }) {
  const done = tasks.filter((t) => t.doneAt).length;
  return (
    <section className="card" aria-labelledby="care-progress">
      <CardHeader icon="pill" id="care-progress" title="Care at home today" action={<span className="small muted">{done} of {tasks.length}</span>} />
      <div className="card-body stack">
        <Progress value={done} max={tasks.length} label="Care tasks completed today" />
        <ul className="list">
          {tasks.map((t) => (
            <li key={t.id} className="row between">
              <span className="label-row">
                <span className={t.doneAt ? 'text-success' : 'subtle'}>
                  <Icon name={t.doneAt ? 'checkCircle' : 'clock'} />
                </span>
                <span className={t.doneAt ? '' : 'muted'}>{t.label}</span>
              </span>
              <span className="time">{t.doneAt ? `${hhmm(t.doneAt)} · ${t.doneBy}` : t.time}</span>
            </li>
          ))}
        </ul>
        <p className="xs subtle">Ticked off live by {caretakerName}, the caretaker at home.</p>
      </div>
    </section>
  );
}

export function ActivityLog({ events }: { events: AppState['events'] }) {
  return (
    <section className="card" aria-labelledby="activity-title">
      <CardHeader icon="activity" id="activity-title" title="Activity" />
      <div className="card-body">
        {events.length === 0 ? (
          <EmptyState icon="activity">Nothing yet today. Calls, messages and alerts will appear here.</EmptyState>
        ) : (
          <ul className="timeline scroll" aria-live="polite">
            {events.map((e) => (
              <li key={e.id} data-level={e.level}>
                <time>{hhmm(e.ts)}</time>
                <span className="tick" aria-hidden />
                <span>
                  <b>{e.type.replace(/_/g, ' ').toLowerCase()}</b> · <span className="muted">{e.message}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export function HouseholdSettings({ elderName, caretakerName }: { elderName: string; caretakerName: string }) {
  const [elder, setElder] = useState(elderName);
  const [caretaker, setCaretaker] = useState(caretakerName);
  const [saved, setSaved] = useState(false);
  useEffect(() => setElder(elderName), [elderName]);
  useEffect(() => setCaretaker(caretakerName), [caretakerName]);
  return (
    <section className="card" aria-labelledby="household-title">
      <CardHeader icon="home" id="household-title" title="Household" />
      <form
        className="card-body stack"
        onSubmit={async (e) => {
          e.preventDefault();
          await api.setNames({ elderName: elder, caretakerName: caretaker });
          setSaved(true);
          window.setTimeout(() => setSaved(false), 2000);
        }}
      >
        <label className="label">
          What the family calls the elder
          <input className="field" value={elder} onChange={(e) => setElder(e.target.value)} maxLength={40} placeholder="Maa, Papa, Dadaji, Nani…" />
        </label>
        <label className="label">
          Caretaker at home
          <input className="field" value={caretaker} onChange={(e) => setCaretaker(e.target.value)} maxLength={40} />
        </label>
        <div className="row">
          <button className="btn btn-primary" type="submit">
            Save
          </button>
          {saved && (
            <span className="small text-success" role="status">
              Saved
            </span>
          )}
        </div>
      </form>
    </section>
  );
}

export function EnginePanel({ trace, health }: { trace?: NluTrace; health: HealthReport | null }) {
  const wispr = health?.wispr.enabled;
  const content = new Set(trace?.contentTokens ?? []);
  return (
    <section className="card" aria-labelledby="engine-title">
      <CardHeader icon="cpu" id="engine-title" title="Voice engine" action={<Badge tone={wispr ? 'success' : 'brand'} dot>{wispr ? 'Wispr Flow' : 'Offline'}</Badge>} />
      <div className="card-body stack">
        <div className="metric-grid">
          <div className="metric"><span>Speech to text</span><b>{wispr ? 'Wispr Flow API' : 'Browser Web Speech'}</b></div>
          <div className="metric"><span>Understanding</span><b>On-server, deterministic</b></div>
          <div className="metric"><span>NLU time</span><b>{trace ? `${trace.nluMs < 1 ? '<1' : trace.nluMs.toFixed(1)} ms` : '—'}</b></div>
          <div className="metric"><span>STT time</span><b>{trace?.sttMs !== undefined ? `${trace.sttMs} ms` : 'on device'}</b></div>
          <div className="metric"><span>Intent</span><b>{trace?.intent ?? '—'}</b></div>
          <div className="metric"><span>Confidence</span><b>{trace ? `${Math.round(trace.confidence * 100)}%` : '—'}</b></div>
        </div>
        {trace && (
          <p className="tokens">
            {trace.tokens.map((t, i) => (content.has(t) ? <b key={i}>{t} </b> : <s key={i}>{t} </s>))}
            {trace.match && <span> → “{trace.match.alias}” ({trace.match.score})</span>}
          </p>
        )}
        <p className="xs subtle">{health?.wispr.message}</p>
      </div>
    </section>
  );
}

const PHONE_LABEL: Record<ElderPhoneStatus, string> = { SILENT: 'on silent', UNREACHABLE: 'not picking up', NORMAL: 'ringer on' };

/** Everything a judge needs to drive the story, kept visibly separate from the real product. */
export function DemoControls({ elderName, phone }: { elderName: string; phone: ElderPhoneStatus }) {
  const next: ElderPhoneStatus = phone === 'NORMAL' ? 'SILENT' : phone === 'SILENT' ? 'UNREACHABLE' : 'NORMAL';
  return (
    <section className="demo-panel" aria-labelledby="demo-title">
      <CardHeader icon="flask" id="demo-title" title="Demo controls" />
      <CardDesc>Simulations for reviewers. Not part of the product.</CardDesc>
      <div className="card-body stack">
        <button className="btn btn-block" onClick={() => void api.eveningCheckIn()}>
          <Icon name="bellRing" /> Evening check-in: {elderName}'s phone on silent
        </button>
        <button className="btn btn-block" onClick={() => void api.setElderPhone(next)}>
          <Icon name="phoneOff" /> {elderName}'s phone is {PHONE_LABEL[phone]} · switch to {PHONE_LABEL[next]}
        </button>
        <button className="btn btn-quiet btn-block" onClick={() => void api.reset()}>
          <Icon name="refresh" /> Reset demo
        </button>
      </div>
    </section>
  );
}
