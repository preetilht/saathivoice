import { api, type SaathiSocket } from '../hooks/useSaathiSocket';
import { CareChecklist } from './caretaker/CareChecklist';
import { ElderStatusCard } from './shared/ElderStatusCard';
import { SosAlarm } from './shared/SosAlarm';
import { Icon } from './ui/Icon';
import { Notice, PanelSkeleton, hhmm } from './ui/primitives';

// The caretaker is the attendant inside the home (often a paid helper or nurse). This screen is
// about responding right now: SOS first, then what the elder is doing, then today's routine.
// Planning, contacts and messaging belong to the family on their own screen.

export function CaretakerConsole({ socket }: { socket: SaathiSocket }) {
  const { state } = socket;
  if (!state) return <PanelSkeleton rows={4} />;

  const { elderName, caretakerName } = state;
  const done = state.careTasks.filter((t) => t.doneAt).length;
  const pending = state.pages.find((p) => p.status !== 'ACKNOWLEDGED');
  const lastSos = state.sos?.acknowledgedAt && state.phase !== 'SOS_ACTIVE' ? state.sos : undefined;
  const family = state.contacts[0]?.name ?? 'Family';

  return (
    <div className="dash">
      <SosAlarm
        state={state}
        actionLabel="I'm coming · मैं आ रही हूँ"
        onRespond={() => void api.ackSos('caretaker', caretakerName)}
        note={`${family} has been alerted too.`}
      />

      <ElderStatusCard
        state={state}
        subtitle={<>Caretaker on duty: {caretakerName}</>}
        stats={[
          ['Care today', `${done}/${state.careTasks.length}`],
          ['Family', state.presence.caregiver + state.presence.judge > 0 ? 'Online' : 'Away'],
        ]}
      >
        {state.lastSpeech && (
          <p className="small muted" lang="hi">
            <Icon name="volume" /> Saathi: {state.lastSpeech.text}
          </p>
        )}
        {pending && (
          <Notice tone="brand" icon="message">
            Message from {pending.from}: “{pending.text}” · {pending.status === 'DELIVERED' ? 'spoken, waiting for a reply' : 'queued'}
          </Notice>
        )}
        {lastSos && (
          <Notice tone="success" icon="checkCircle">
            SOS at {hhmm(lastSos.triggeredAt)} answered by {lastSos.acknowledgedBy}
            {lastSos.acknowledgedRole === 'caretaker' ? ' (caretaker)' : ''}
          </Notice>
        )}
      </ElderStatusCard>

      <CareChecklist tasks={state.careTasks} by={caretakerName} lang={state.elderLang} familyName={family} />

      {state.phase !== 'SOS_ACTIVE' && (
        <button className="btn btn-lg btn-block btn-sos-outline" onClick={() => void api.sos(`${caretakerName} (caretaker) raised an emergency`)}>
          <Icon name="siren" /> Raise emergency for {elderName}
        </button>
      )}
    </div>
  );
}
