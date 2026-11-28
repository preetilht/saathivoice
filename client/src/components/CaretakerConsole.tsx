import { useEffect, useState } from 'react';
import { api, type SaathiSocket } from '../hooks/useSaathiSocket';
import { useAlarm } from '../hooks/useAlarm';
import { reminderText, LANG_LABEL } from '../i18n';
import type { AppState, CareTask, UiLang } from '../types';

// The caretaker is the attendant inside the home (often a paid helper or nurse).
// Their screen is about responding right now: SOS, what the elder is doing, today's care.
// Planning, contacts and paging belong to the family on the Caregiver screen.

const PHASE_PLAIN: Record<AppState['phase'], string> = {
  IDLE: 'Resting · Saathi is listening',
  CONFIRMING_CALL: 'Placing a call (5 s to cancel)',
  AWAITING_DISAMBIGUATION: 'Saathi asked who to call',
  IN_CALL: 'On a call',
  SOS_ACTIVE: 'SOS: needs help now',
};

const hhmm = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function useTicker(on: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!on) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [on]);
  return now;
}

function TaskRow({ task, by, elderName, lang }: { task: CareTask; by: string; elderName: string; lang: UiLang }) {
  const done = !!task.doneAt;
  return (
    <li className="task" data-done={done}>
      <button className="task-check" onClick={() => void api.toggleTask(task.id, by)} aria-pressed={done} aria-label={`${done ? 'Un-mark' : 'Mark done'}: ${task.label}`}>
        {done ? '✓' : ''}
      </button>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="task-label">{task.label}</div>
        <div className="small muted">
          {task.time}
          {done && ` · done ${hhmm(task.doneAt!)} by ${task.doneBy}`}
        </div>
      </div>
      {!done && (
        <button
          className="btn btn-ghost small"
          style={{ minHeight: 44 }}
          title={`Saathi will say aloud to ${elderName}: ${reminderText(task, lang)}`}
          onClick={() => void api.page(reminderText(task, lang), by)}
        >
          🔊 Remind
        </button>
      )}
    </li>
  );
}

export function CaretakerConsole({ socket }: { socket: SaathiSocket }) {
  const { state } = socket;
  const sosOpen = state?.phase === 'SOS_ACTIVE' && !state.sos?.acknowledgedAt;
  const needsGesture = useAlarm(!!sosOpen);
  const now = useTicker(state?.phase === 'IN_CALL');

  if (!state) return <div className="card">Connecting…</div>;
  const { elderName, caretakerName } = state;
  const callee = state.activeCall && state.contacts.find((c) => c.id === state.activeCall!.contactId);
  const pending = state.pages.find((p) => p.status !== 'ACKNOWLEDGED');
  const done = state.careTasks.filter((t) => t.doneAt).length;
  const lastAck = state.sos?.acknowledgedAt ? state.sos : undefined;

  return (
    <div className="caregiver">
      {sosOpen && state.sos && (
        <div className="alarm" role="alert">
          <div>
            <h2>🚨 {elderName} needs help · {hhmm(state.sos.triggeredAt)}</h2>
            <div>“{state.sos.utterance}”</div>
            {needsGesture && <div className="small">Tap anywhere to enable the alarm sound</div>}
          </div>
          <button className="btn btn-lg" onClick={() => void api.ackSos('caretaker', caretakerName)}>
            🏃 I'm coming / मैं आ रही हूँ
          </button>
        </div>
      )}

      <div className="card">
        <div className="row spread">
          <div>
            <h2 style={{ marginBottom: 2 }}>{elderName} right now</h2>
            <span className="small muted">Caretaker on duty: {caretakerName}</span>
          </div>
          <span className={`pill ${state.phase === 'SOS_ACTIVE' ? 'pill-sos' : state.phase === 'IDLE' ? 'pill-success' : 'pill-caution'}`}>
            <span className="dot" aria-hidden /> {PHASE_PLAIN[state.phase]}
          </span>
        </div>
        <ul className="list" style={{ marginTop: 8 }}>
          {callee && state.activeCall && (
            <li>
              📞 Talking to <b>{callee.name}</b> · {Math.max(0, Math.floor((now - state.activeCall.startedAt) / 1000))}s
            </li>
          )}
          {state.lastTrace && (
            <li>
              🗣️ Last said: <b>“{state.lastTrace.utterance}”</b> <span className="small muted">· {hhmm(state.lastTrace.ts)}</span>
            </li>
          )}
          {state.lastSpeech && (
            <li className="small">
              🔊 Saathi replied: <span lang="hi">{state.lastSpeech.text}</span>
            </li>
          )}
          {pending && (
            <li className="small">
              💌 Message from {pending.from}: “{pending.text}” · {pending.status === 'DELIVERED' ? 'spoken, waiting for reply' : 'queued'}
            </li>
          )}
          {lastAck && state.phase !== 'SOS_ACTIVE' && (
            <li className="small muted">
              Last SOS {hhmm(lastAck.triggeredAt)} answered by {lastAck.acknowledgedBy} ({lastAck.acknowledgedRole})
            </li>
          )}
        </ul>
      </div>

      <div className="card">
        <div className="row spread">
          <h2 style={{ margin: 0 }}>🗓️ Today's care</h2>
          <span className="pill pill-brand">
            {done}/{state.careTasks.length} done
          </span>
        </div>
        <p className="small muted" style={{ margin: '4px 0 8px' }}>
          Tap to mark done. {state.contacts[0]?.name ?? 'Family'} sees it instantly. "Remind" makes Saathi say it aloud in {LANG_LABEL[state.elderLang]}.
        </p>
        <ul className="list">
          {state.careTasks.map((t) => (
            <TaskRow key={t.id} task={t} by={caretakerName} elderName={elderName} lang={state.elderLang} />
          ))}
        </ul>
      </div>

      {state.phase !== 'SOS_ACTIVE' && (
        <button className="btn btn-sos btn-lg" onClick={() => void api.sos(`${caretakerName} (caretaker) raised an emergency`)}>
          🚨 Raise emergency for {elderName}
        </button>
      )}
    </div>
  );
}
