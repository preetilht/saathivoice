import type { AppState } from '../../types';
import { useAlarm } from '../../hooks/useAlarm';
import { Icon } from '../ui/Icon';
import { hhmm } from '../ui/primitives';

/** Full-width alarm shown on caretaker and family screens until someone responds. Rings once per page. */
export function SosAlarm({ state, actionLabel, onRespond, note }: { state: AppState; actionLabel: string; onRespond: () => void; note?: string }) {
  const open = state.phase === 'SOS_ACTIVE' && !state.sos?.acknowledgedAt;
  const needsGesture = useAlarm(open);
  if (!open || !state.sos) return null;
  return (
    <div className="alarm" role="alert">
      <h2>
        <Icon name="siren" /> {state.elderName} needs help · {hhmm(state.sos.triggeredAt)}
      </h2>
      <div>“{state.sos.utterance}”</div>
      {note && <div className="small">{note}</div>}
      {needsGesture && <div className="small">Tap anywhere to enable the alarm sound.</div>}
      <button className="btn btn-xl btn-block" onClick={onRespond}>
        {actionLabel}
      </button>
    </div>
  );
}
