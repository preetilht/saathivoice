import { api, type SaathiSocket } from '../hooks/useSaathiSocket';
import type { ElderPhoneStatus } from '../types';
import { ContactsPanel } from './family/ContactsPanel';
import { ActivityLog, CareProgress, DemoControls, EnginePanel, HouseholdSettings } from './family/InfoPanels';
import { MessagePanel } from './family/MessagePanel';
import { ElderStatusCard } from './shared/ElderStatusCard';
import { SosAlarm } from './shared/SosAlarm';
import { Notice, PanelSkeleton, hhmm } from './ui/primitives';

const PHONE: Record<ElderPhoneStatus, string> = { SILENT: 'On silent', UNREACHABLE: 'Not picking up', NORMAL: 'Ringer on' };

/**
 * Family caregiver, away from home. Leads with the one answer a family needs ("is Dadaji okay?"),
 * then the ways to reach her, then the detail. Demo-only controls live in their own panel.
 */
export function CaregiverConsole({ socket }: { socket: SaathiSocket }) {
  const { state, health } = socket;
  if (!state) return <PanelSkeleton rows={5} />;

  const { elderName, caretakerName, presence } = state;
  const primary = state.contacts[0]?.name ?? 'Family';
  const done = state.careTasks.filter((t) => t.doneAt).length;
  const lastSos = state.sos?.acknowledgedAt && state.phase !== 'SOS_ACTIVE' ? state.sos : undefined;
  const silent = state.elderPhone !== 'NORMAL';

  return (
    <div className="dash">
      <SosAlarm
        state={state}
        actionLabel="Acknowledge and call back"
        onRespond={() => void api.ackSos('caregiver', primary)}
        note={`${caretakerName} (caretaker at home) has been alerted too.`}
      />

      <ElderStatusCard
        state={state}
        subtitle={<>Bedside Saathi · {presence.elder + presence.judge > 0 ? 'online' : 'offline'} · caretaker {caretakerName}</>}
        stats={[
          ['Care today', `${done}/${state.careTasks.length}`],
          [`${elderName}'s phone`, PHONE[state.elderPhone]],
        ]}
      >
        {silent && (
          <Notice tone="brand" icon="volume">
            {elderName}'s phone is {PHONE[state.elderPhone].toLowerCase()}. Messages you send below are spoken on the bedside speaker instead.
          </Notice>
        )}
        {lastSos && (
          <Notice tone="success" icon="checkCircle">
            SOS at {hhmm(lastSos.triggeredAt)} answered by {lastSos.acknowledgedBy}
            {lastSos.acknowledgedRole === 'caretaker' ? ' (caretaker, at home)' : ''}.
          </Notice>
        )}
      </ElderStatusCard>

      <div className="dash-cols">
        <div className="dash">
          <MessagePanel pages={state.pages} from={primary} elderName={elderName} elderLang={state.elderLang} />
          <CareProgress tasks={state.careTasks} caretakerName={caretakerName} />
          <ActivityLog events={state.events} />
        </div>
        <div className="dash">
          <ContactsPanel contacts={state.contacts} elderName={elderName} />
          <HouseholdSettings elderName={elderName} caretakerName={caretakerName} />
          <EnginePanel trace={state.lastTrace} health={health} />
          <DemoControls elderName={elderName} phone={state.elderPhone} />
        </div>
      </div>
    </div>
  );
}
