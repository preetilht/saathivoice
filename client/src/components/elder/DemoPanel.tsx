import { useState } from 'react';
import type { Pack } from '../../i18n';
import type { AppState, NluTrace } from '../../types';
import { Icon } from '../ui/Icon';
import { Badge } from '../ui/primitives';

function TraceRow({ trace, contacts }: { trace: NluTrace; contacts: AppState['contacts'] }) {
  const who = trace.match ? contacts.find((c) => c.id === trace.match!.contactId)?.name : undefined;
  return (
    <div className="trace" aria-label="Language understanding trace">
      <Badge tone="brand">{trace.intent}</Badge>
      {who && <Badge>{who} ← “{trace.match!.alias}”</Badge>}
      <Badge>{Math.round(trace.confidence * 100)}%</Badge>
      <Badge>NLU {trace.nluMs < 1 ? '<1' : trace.nluMs.toFixed(1)} ms</Badge>
      {trace.sttMs !== undefined && <Badge tone="success">Wispr {trace.sttMs} ms</Badge>}
    </div>
  );
}

/** Tap-to-simulate speech for reviewers without a mic, plus the live NLU trace. Collapsed on a real bedside device. */
export function DemoPanel({ t, state, open, onSay, techLine }: { t: Pack; state: AppState; open: boolean; onSay: (text: string) => void; techLine: string }) {
  const [expanded, setExpanded] = useState(open);
  return (
    <section className="demo">
      <button type="button" className="demo-toggle" aria-expanded={expanded} aria-controls="demo-body" onClick={() => setExpanded((v) => !v)}>
        <Icon name="flask" /> Demo · try without a microphone
        <Icon name="chevronDown" className="icon demo-chevron" />
      </button>
      {expanded && (
      <div className="stack demo-body" id="demo-body">
        <div className="chip-row">
          {t.samples.map((c) => (
            <button key={c.text} className="chip" onClick={() => onSay(c.text)}>
              “{c.text}”<small>{c.hint}</small>
            </button>
          ))}
        </div>
        {state.lastTrace && <TraceRow trace={state.lastTrace} contacts={state.contacts} />}
        <p className="tech">{techLine}</p>
      </div>
      )}
    </section>
  );
}
