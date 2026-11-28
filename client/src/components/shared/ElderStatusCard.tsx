import { useEffect, useState, type ReactNode } from 'react';
import type { AppState } from '../../types';
import type { IconName } from '../ui/Icon';
import { Badge, timeAgo, type Tone } from '../ui/primitives';

export interface ElderStatus {
  tone: Tone;
  icon: IconName;
  headline: string;
}

/** One plain sentence answering the question every caregiver has: is the elder okay right now? */
export function elderStatus(state: AppState): ElderStatus {
  const name = state.elderName;
  const callee = state.contacts.find((c) => c.id === (state.activeCall?.contactId ?? state.countdown?.contactId))?.name;
  const bedsideOnline = state.presence.elder + state.presence.judge > 0;
  switch (state.phase) {
    case 'SOS_ACTIVE':
      return { tone: 'sos', icon: 'siren', headline: `${name} needs help now` };
    case 'IN_CALL':
      return { tone: 'success', icon: 'phone', headline: `${name} is talking to ${callee}` };
    case 'CONFIRMING_CALL':
      return { tone: 'caution', icon: 'phone', headline: `${name} is calling ${callee}` };
    case 'AWAITING_DISAMBIGUATION':
      return { tone: 'caution', icon: 'phone', headline: `Saathi asked ${name} who to call` };
    default:
      return bedsideOnline
        ? { tone: 'success', icon: 'checkCircle', headline: `${name} is okay` }
        : { tone: 'caution', icon: 'wifiOff', headline: 'Bedside device is offline' };
  }
}

const PHASE_BADGE: Record<AppState['phase'], string> = {
  IDLE: 'Listening',
  CONFIRMING_CALL: 'Calling',
  AWAITING_DISAMBIGUATION: 'Choosing',
  IN_CALL: 'On a call',
  SOS_ACTIVE: 'SOS',
};

function useMinuteTick() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  return now;
}

/** Status hero shared by the Caretaker and Family screens; each passes its own extra stats and footer. */
export function ElderStatusCard({ state, subtitle, stats, children }: { state: AppState; subtitle: ReactNode; stats: Array<[string, ReactNode]>; children?: ReactNode }) {
  const now = useMinuteTick();
  const s = elderStatus(state);
  const lastActive = state.lastTrace?.ts;
  return (
    <section className="card hero" aria-label={`${state.elderName} status`}>
      <div className="hero-top">
        <div className="avatar" data-tone={s.tone} aria-hidden>
          {state.elderName.slice(0, 1).toUpperCase()}
        </div>
        <div className="grow">
          <div className="hero-title" role="status" aria-live="polite">
            {s.headline}
          </div>
          <div className="small muted">{subtitle}</div>
        </div>
        <Badge tone={s.tone} icon={s.icon}>
          {PHASE_BADGE[state.phase]}
        </Badge>
      </div>
      <dl className="stats">
        <div className="stat">
          <dt>Last spoke</dt>
          <dd>{lastActive ? timeAgo(lastActive, now) : '—'}</dd>
        </div>
        {stats.map(([k, v]) => (
          <div className="stat" key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {children}
    </section>
  );
}
