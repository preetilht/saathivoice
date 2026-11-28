import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../../hooks/useSaathiSocket';
import type { Contact } from '../../types';
import { Icon } from '../ui/Icon';
import { CardDesc, CardHeader, EmptyState } from '../ui/primitives';

/** Two-step delete inside the row: no browser confirm() pop-up, and it resets itself after a few seconds. */
function RemoveButton({ name, onConfirm }: { name: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(t);
  }, [armed]);
  if (!armed) {
    return (
      <button className="btn btn-quiet btn-icon" onClick={() => setArmed(true)} aria-label={`Remove ${name}`}>
        <Icon name="x" />
      </button>
    );
  }
  return (
    <span className="inline-confirm" role="group" aria-label={`Confirm removing ${name}`}>
      <button className="btn btn-quiet" onClick={() => setArmed(false)} autoFocus>
        Keep
      </button>
      <button className="btn btn-sos-outline" onClick={onConfirm}>
        Remove
      </button>
    </span>
  );
}

const ALIAS_PREVIEW = 6;

function ContactRow({ contact }: { contact: Contact }) {
  const [alias, setAlias] = useState('');
  const [showAll, setShowAll] = useState(false);
  const hidden = contact.aliases.length - ALIAS_PREVIEW;
  const shown = showAll || hidden <= 0 ? contact.aliases : contact.aliases.slice(0, ALIAS_PREVIEW);
  const save = (aliases: string[]) => void api.updateContact(contact.id, { aliases });
  return (
    <li className="contact">
      <div className="row between contact-head">
        <div className="grow">
          <b>{contact.name}</b> {contact.spoken && <span className="muted indic">({contact.spoken})</span>}
          <div className="small subtle">
            {contact.relation} · {contact.phone}
          </div>
        </div>
        <RemoveButton name={contact.name} onConfirm={() => void api.removeContact(contact.id)} />
      </div>
      <div className="chip-row" aria-label={`What ${contact.name} is called`}>
        {shown.map((a) => (
          <span key={a} className="alias">
            {a}
            <button onClick={() => save(contact.aliases.filter((x) => x !== a))} aria-label={`Remove nickname ${a}`}>
              <Icon name="x" />
            </button>
          </span>
        ))}
        {hidden > 0 && (
          <button type="button" className="alias alias-more" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
            {showAll ? 'Show less' : `+${hidden} more`}
          </button>
        )}
      </div>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (alias.trim()) save([...contact.aliases, alias.trim()]);
          setAlias('');
        }}
      >
        <label className="sr-only" htmlFor={`alias-${contact.id}`}>
          New nickname for {contact.name}
        </label>
        <input id={`alias-${contact.id}`} className="field grow" placeholder="Add nickname" value={alias} onChange={(e) => setAlias(e.target.value)} />
        <button className="btn" type="submit" aria-label={`Add nickname for ${contact.name}`}>
          <Icon name="plus" />
        </button>
      </form>
    </li>
  );
}

const EMPTY = { name: '', spoken: '', relation: '', phone: '', aliases: '' };

export function ContactsPanel({ contacts, elderName }: { contacts: Contact[]; elderName: string }) {
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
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
      setForm(EMPTY);
      setAdding(false);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <section className="card" aria-labelledby="contacts-title">
      <CardHeader icon="users" id="contacts-title" title="People Saathi can call" />
      <CardDesc>Add the names {elderName} actually uses: beta, beti, poti, a nickname. Saathi matches any of them.</CardDesc>
      <div className="card-body stack">
        {contacts.length === 0 ? <EmptyState icon="users">No contacts yet. Add the first person below.</EmptyState> : <ul className="list">{contacts.map((c) => <ContactRow key={c.id} contact={c} />)}</ul>}
        <div>
          <button type="button" className="btn tile-btn" aria-expanded={adding} aria-controls="add-person" onClick={() => setAdding((a) => !a)}>
            <Icon name={adding ? 'x' : 'plus'} /> {adding ? 'Cancel' : 'Add a person'}
          </button>
          {adding && (
          <form id="add-person" onSubmit={submit} className="stack disclosure-body">
            <label className="label">
              Name
              <input className="field" required placeholder="Neha Beti" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
            <label className="label">
              How Saathi says it (Devanagari, optional)
              <input className="field indic" placeholder="नेहा बेटी" value={form.spoken} onChange={(e) => setForm({ ...form, spoken: e.target.value })} />
            </label>
            <div className="row">
              <label className="label grow">
                Relation
                <input className="field" placeholder="Daughter" value={form.relation} onChange={(e) => setForm({ ...form, relation: e.target.value })} />
              </label>
              <label className="label grow">
                Phone
                <input className="field" inputMode="tel" placeholder="+91 …" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </label>
            </div>
            <label className="label">
              Nicknames, comma separated
              <input className="field" placeholder="beti, chhoti, नेहा" value={form.aliases} onChange={(e) => setForm({ ...form, aliases: e.target.value })} />
            </label>
            <div className="row">
              <button className="btn btn-primary" type="submit">
                Save person
              </button>
              {error && (
                <span className="small text-sos" role="alert">
                  {error}
                </span>
              )}
            </div>
          </form>
          )}
        </div>
      </div>
    </section>
  );
}
