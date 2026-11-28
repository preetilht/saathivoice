import { useEffect, useState, type FormEvent } from 'react';
import { api, type SaathiSocket } from '../hooks/useSaathiSocket';
import { useAlarm } from '../hooks/useAlarm';
import { FAMILY_PRESETS, LANG_LABEL } from '../i18n';
import { getRecognitionCtor } from '../lib/speechTypes';
import { useA11y } from '../a11y';
import type { AppState, CaregiverPage, CareTask, Contact, ElderPhoneStatus, NluTrace, UiLang } from '../types';


// ---------------------------------------------------------------------------
// Sub-panels
// ---------------------------------------------------------------------------

const PHONE_COPY: Record<ElderPhoneStatus, string> = {
  SILENT: 'Silent mode detected',
  UNREACHABLE: 'Unreachable / not picking up',
  NORMAL: 'Ringer on',
};

function PhoneStatus({ status, elderName }: { status: ElderPhoneStatus; elderName: string }) {
  const next: ElderPhoneStatus = status === 'NORMAL' ? 'SILENT' : status === 'SILENT' ? 'UNREACHABLE' : 'NORMAL';
  return (
    <div className="phone-status" data-status={status} role="status">
      <span>📵 {elderName}'s mobile: <b>{PHONE_COPY[status]}</b></span>
      {status !== 'NORMAL' && <span className="route-arrow">→ Routing via SaathiVoice Bedside Speaker 🔊</span>}
      <button className="btn btn-ghost small" style={{ marginLeft: 'auto', minHeight: 44 }} onClick={() => void api.setElderPhone(next)}>
        Simulate: {PHONE_COPY[next]}
      </button>
    </div>
  );
}

function PageStatusPill({ page }: { page: CaregiverPage }) {
  const cls = page.status === 'ACKNOWLEDGED' ? 'pill-success' : page.status === 'DELIVERED' ? 'pill-brand' : 'pill-caution';
  const label = page.status === 'ACKNOWLEDGED' ? '✓ Acknowledged' : page.status === 'DELIVERED' ? '🔊 Spoken, awaiting reply' : '⏳ Queued (elder busy)';
  return <span className={`pill ${cls}`}>{label}</span>;
}

function Pager({ pages, from, elderName, elderLang }: { pages: CaregiverPage[]; from: string; elderName: string; elderLang: UiLang }) {
  const [text, setText] = useState('');
  const [dictating, setDictating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { settings } = useA11y();
  const Rec = getRecognitionCtor();

  const send = async (msg: string) => {
    const t = msg.trim();
    if (!t) return;
    setError(null);
    try {
      await api.page(t, from);
      setText('');
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const dictate = () => {
    if (!Rec) return;
    const r = new Rec();
    r.lang = settings.lang;
    r.interimResults = false;
    r.continuous = false;
    r.maxAlternatives = 1;
    r.onresult = (ev) => setText((prev) => `${prev} ${ev.results[0]?.[0]?.transcript ?? ''}`.trim());
    r.onend = () => setDictating(false);
    r.onerror = () => setDictating(false);
    setDictating(true);
    r.start();
  };

  return (
    <div className="card">
      <h2>📣 Page the bedside speaker</h2>
      <p className="small muted" style={{ marginTop: -6 }}>Spoken aloud the moment Saathi is idle. Works even when {elderName}'s phone is on silent. {elderName}'s device speaks <b>{LANG_LABEL[elderLang]}</b>, so write in that language for the most natural voice.</p>
      <div className="chip-row" style={{ marginBottom: 12 }}>
        {FAMILY_PRESETS[elderLang].map((p) => (
          <button key={p} className="chip" onClick={() => void send(p)}>{p}</button>
        ))}
      </div>
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void send(text);
        }}
        className="stack"
      >
        <label className="sr-only" htmlFor="page-text">Custom message</label>
        <textarea id="page-text" className="field" maxLength={240} placeholder="अपना संदेश लिखिए… (e.g. बीपी की गोली ले लीजिए)" value={text} onChange={(e) => setText(e.target.value)} />
        <div className="row">
          <button type="submit" className="btn btn-primary" disabled={!text.trim()}>Send page</button>
          {Rec && (
            <button type="button" className="btn" onClick={dictate} disabled={dictating}>
              {dictating ? '🎙️ Listening…' : '🎙️ Dictate'}
            </button>
          )}
          {error && <span className="small" style={{ color: 'var(--sos)' }}>{error}</span>}
        </div>
      </form>
      {pages.length > 0 && (
        <ul className="list" style={{ marginTop: 12 }}>
          {pages.slice(0, 5).map((p) => (
            <li key={p.id} className="row spread">
              <span style={{ flex: 1, minWidth: 180 }}>
                “{p.text}”
                {p.ackText && <span className="small muted" style={{ display: 'block' }}>Reply: “{p.ackText}”</span>}
              </span>
              <PageStatusPill page={p} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ContactRow({ contact }: { contact: Contact }) {
  const [alias, setAlias] = useState('');
  const save = (aliases: string[]) => void api.updateContact(contact.id, { aliases });
  return (
    <li className="contact">
      <div className="row spread">
        <div>
          <b>{contact.name}</b> {contact.spoken && <span className="deva muted">({contact.spoken})</span>} <span className="small muted">· {contact.relation} · {contact.phone}</span>
        </div>
        <button className="btn btn-ghost small" style={{ minHeight: 44 }} onClick={() => confirm(`Remove ${contact.name}?`) && void api.removeContact(contact.id)} aria-label={`Remove ${contact.name}`}>
          Remove
        </button>
      </div>
      <div className="chip-row" style={{ gap: 6 }}>
        {contact.aliases.map((a) => (
          <span key={a} className="alias-chip">
            {a}
            <button onClick={() => save(contact.aliases.filter((x) => x !== a))} aria-label={`Remove alias ${a}`}>×</button>
          </span>
        ))}
      </div>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (alias.trim()) save([...contact.aliases, alias.trim()]);
          setAlias('');
        }}
      >
        <label className="sr-only" htmlFor={`alias-${contact.id}`}>New alias for {contact.name}</label>
        <input id={`alias-${contact.id}`} className="field" style={{ flex: 1, minHeight: 44 }} placeholder="Add nickname (e.g. chhotu, बिट्टू)" value={alias} onChange={(e) => setAlias(e.target.value)} />
        <button className="btn" style={{ minHeight: 44 }} type="submit">Add</button>
      </form>
    </li>
  );
}

function Contacts({ contacts }: { contacts: Contact[] }) {
  const [form, setForm] = useState({ name: '', spoken: '', relation: '', phone: '', aliases: '' });
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.addContact({
        name: form.name,
        relation: form.relation || 'Family',
        phone: form.phone || '—',
        aliases: form.aliases.split(',').map((a) => a.trim()).filter(Boolean),
        spoken: form.spoken.trim() || undefined,
      });
      setForm({ name: '', spoken: '', relation: '', phone: '', aliases: '' });
    } catch (err) {
      setError((err as Error).message);
    }
  };
  return (
    <div className="card">
      <h2>👨‍👩‍👧 Family contacts & voice aliases</h2>
      <ul className="list">{contacts.map((c) => <ContactRow key={c.id} contact={c} />)}</ul>
      <details style={{ marginTop: 10 }}>
        <summary style={{ cursor: 'pointer', fontWeight: 600, minHeight: 44, display: 'flex', alignItems: 'center' }}>+ Add contact</summary>
        <form onSubmit={submit} className="stack" style={{ marginTop: 8 }}>
          <input className="field" required placeholder="Name (e.g. Neha Beti)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input className="field deva" placeholder="How Saathi should say it (Devanagari, e.g. नेहा बेटी)" value={form.spoken} onChange={(e) => setForm({ ...form, spoken: e.target.value })} />
          <div className="row">
            <input className="field" style={{ flex: 1 }} placeholder="Relation" value={form.relation} onChange={(e) => setForm({ ...form, relation: e.target.value })} />
            <input className="field" style={{ flex: 1 }} placeholder="+91 …" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          <input className="field" placeholder="What the elder calls them, comma separated (beti, chhoti, नेहा)" value={form.aliases} onChange={(e) => setForm({ ...form, aliases: e.target.value })} />
          <div className="row">
            <button className="btn btn-primary" type="submit">Save contact</button>
            {error && <span className="small" style={{ color: 'var(--sos)' }}>{error}</span>}
          </div>
        </form>
      </details>
    </div>
  );
}

function EnginePanel({ trace, health }: { trace?: NluTrace; health: SaathiSocket['health'] }) {
  const wispr = health?.wispr.enabled;
  const content = new Set(trace?.contentTokens ?? []);
  return (
    <div className="card">
      <h2>⚙️ Live engine status</h2>
      <div className="engine">
        <div className="metric"><span>STT</span><b>{wispr ? 'Wispr Flow API' : 'Browser Web Speech'}</b></div>
        <div className="metric"><span>NLU</span><b>Offline deterministic</b></div>
        <div className="metric"><span>NLU latency</span><b>{trace ? `${trace.nluMs < 1 ? '<1' : trace.nluMs.toFixed(1)} ms` : '—'}</b></div>
        <div className="metric"><span>STT latency</span><b>{trace?.sttMs !== undefined ? `${trace.sttMs} ms` : wispr ? '—' : 'on-device'}</b></div>
        <div className="metric"><span>Intent</span><b>{trace?.intent ?? '—'}</b></div>
        <div className="metric"><span>Confidence</span><b>{trace ? `${Math.round(trace.confidence * 100)}%` : '—'}</b></div>
      </div>
      {trace && (
        <p className="tokens" style={{ marginBottom: 0 }}>
          <span className="muted">source={trace.sttEngine} · tokens: </span>
          {trace.tokens.map((t, i) => (content.has(t) ? <b key={i}>{t} </b> : <s key={i}>{t} </s>))}
          {trace.match && <span className="muted"> → alias “{trace.match.alias}” ({trace.match.score})</span>}
        </p>
      )}
      <p className="small muted" style={{ marginBottom: 0 }}>{health?.wispr.message}</p>
    </div>
  );
}

function EventLogPanel({ events }: { events: AppState['events'] }) {
  return (
    <div className="card">
      <h2>🧾 Event log</h2>
      <ul className="list log" aria-live="polite">
        {events.length === 0 && <li className="muted">No events yet. Try a sample command.</li>}
        {events.map((e) => (
          <li key={e.id}>
            <time>{new Date(e.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</time>
            <span data-level={e.level}>
              <b>{e.type}</b> {e.message}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CareSummary({ tasks, caretakerName }: { tasks: CareTask[]; caretakerName: string }) {
  const done = tasks.filter((t) => t.doneAt).length;
  return (
    <div className="card">
      <div className="row spread">
        <h2 style={{ margin: 0 }}>🗓️ Today's care at home</h2>
        <span className={`pill ${done === tasks.length ? 'pill-success' : 'pill-brand'}`}>{done}/{tasks.length} done</span>
      </div>
      <p className="small muted" style={{ margin: '4px 0 8px' }}>Updated live by {caretakerName} (caretaker).</p>
      <div className="chip-row" style={{ gap: 6 }}>
        {tasks.map((t) => (
          <span key={t.id} className={`pill ${t.doneAt ? 'pill-success' : ''}`} title={t.doneAt ? `Done by ${t.doneBy}` : 'Pending'}>
            {t.doneAt ? '✓' : '○'} {t.time} {t.label}
          </span>
        ))}
      </div>
    </div>
  );
}

function NamesSettings({ elderName, caretakerName }: { elderName: string; caretakerName: string }) {
  const [elder, setElder] = useState(elderName);
  const [caretaker, setCaretaker] = useState(caretakerName);
  useEffect(() => setElder(elderName), [elderName]);
  useEffect(() => setCaretaker(caretakerName), [caretakerName]);
  return (
    <details className="card">
      <summary style={{ cursor: 'pointer', fontWeight: 700, minHeight: 44, display: 'flex', alignItems: 'center' }}>⚙️ Household: who is who</summary>
      <form
        className="stack"
        style={{ marginTop: 8 }}
        onSubmit={(e) => {
          e.preventDefault();
          void api.setNames({ elderName: elder, caretakerName: caretaker });
        }}
      >
        <label className="small">
          What the family calls the elder (Maa, Papa, Dadaji, Nani…)
          <input className="field" value={elder} onChange={(e) => setElder(e.target.value)} maxLength={40} />
        </label>
        <label className="small">
          Caretaker at home
          <input className="field" value={caretaker} onChange={(e) => setCaretaker(e.target.value)} maxLength={40} />
        </label>
        <button className="btn btn-primary" type="submit">Save</button>
      </form>
    </details>
  );
}

// ---------------------------------------------------------------------------

export function CaregiverConsole({ socket }: { socket: SaathiSocket }) {
  const { state, health } = socket;
  const sosActive = state?.phase === 'SOS_ACTIVE' && !state.sos?.acknowledgedAt;
  const needsGesture = useAlarm(!!sosActive);

  if (!state) return <div className="card">Connecting…</div>;
  const primary = state.contacts[0]?.name ?? 'Family';
  const { elderName, caretakerName } = state;
  const presence = state.presence;
  const lastSos = state.sos?.acknowledgedAt && state.phase !== 'SOS_ACTIVE' ? state.sos : undefined;

  return (
    <div className="caregiver">
      {sosActive && state.sos && (
        <div className="alarm" role="alert">
          <div>
            <h2>🚨 SOS from {elderName} · {new Date(state.sos.triggeredAt).toLocaleTimeString()}</h2>
            <div>“{state.sos.utterance}”</div>
            <div className="small">{caretakerName} (caretaker) has been alerted too.</div>
            {needsGesture && <div className="small">Tap anywhere to enable the alarm sound</div>}
          </div>
          <button className="btn btn-lg" onClick={() => void api.ackSos('caregiver', primary)}>Acknowledge & call back</button>
        </div>
      )}
      {lastSos && (
        <div className="phone-status" data-status="NORMAL" role="status">
          ✅ SOS at {new Date(lastSos.triggeredAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} answered by {lastSos.acknowledgedBy}
          {lastSos.acknowledgedRole === 'caretaker' ? ' (caretaker, at home)' : ''}
        </div>
      )}

      <PhoneStatus status={state.elderPhone} elderName={elderName} />

      <div className="card">
        <div className="row spread">
          <div>
            <h2 style={{ marginBottom: 4 }}>{elderName}'s Saathi · {state.phase.replace(/_/g, ' ')}</h2>
            <span className="small muted">
              Online: bedside {presence.elder + presence.judge} · caretaker {presence.caretaker + presence.judge} · family {presence.caregiver + presence.judge} · ESP32 {presence.esp32}
            </span>
          </div>
          <div className="row">
            <button className="btn btn-primary" onClick={() => void api.eveningCheckIn()}>🌆 Simulate evening check-in</button>
            <button className="btn btn-ghost" onClick={() => void api.reset()}>Reset demo</button>
          </div>
        </div>
      </div>

      <Pager pages={state.pages} from={primary} elderName={elderName} elderLang={state.elderLang} />
      <CareSummary tasks={state.careTasks} caretakerName={caretakerName} />
      <EnginePanel trace={state.lastTrace} health={health} />
      <Contacts contacts={state.contacts} />
      <NamesSettings elderName={elderName} caretakerName={caretakerName} />
      <EventLogPanel events={state.events} />
    </div>
  );
}
