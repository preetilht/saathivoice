import { useState, type FormEvent } from 'react';
import { api } from '../../hooks/useSaathiSocket';
import { useA11y } from '../../a11y';
import { FAMILY_PRESETS, LANG_LABEL } from '../../i18n';
import { getRecognitionCtor } from '../../lib/speechTypes';
import type { CaregiverPage, UiLang } from '../../types';
import { Icon } from '../ui/Icon';
import { Badge, CardDesc, CardHeader } from '../ui/primitives';

function PageStatus({ page }: { page: CaregiverPage }) {
  if (page.status === 'ACKNOWLEDGED') return <Badge tone="success" icon="check">Acknowledged</Badge>;
  if (page.status === 'DELIVERED') return <Badge tone="brand" icon="volume">Spoken · awaiting reply</Badge>;
  return <Badge tone="caution" icon="clock">Queued · elder busy</Badge>;
}

/** Speaks a message on the bedside device: the fix for "Maa's phone is on silent". */
export function MessagePanel({ pages, from, elderName, elderLang }: { pages: CaregiverPage[]; from: string; elderName: string; elderLang: UiLang }) {
  const [text, setText] = useState('');
  const [dictating, setDictating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { settings } = useA11y();
  const Rec = getRecognitionCtor();

  const send = async (msg: string) => {
    const body = msg.trim();
    if (!body) return;
    setError(null);
    try {
      await api.page(body, from);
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
    <section className="card" aria-labelledby="msg-title">
      <CardHeader icon="message" id="msg-title" title={`Talk to ${elderName} through Saathi`} />
      <CardDesc>
        Spoken aloud at the bedside, even when {elderName}'s phone is on silent. Saathi speaks {LANG_LABEL[elderLang]}, so write in it.
      </CardDesc>
      <div className="card-body stack">
        <div className="chip-row" lang={elderLang}>
          {FAMILY_PRESETS[elderLang].map((p) => (
            <button key={p} className="chip" onClick={() => void send(p)}>
              {p}
            </button>
          ))}
        </div>
        <form
          className="stack"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void send(text);
          }}
        >
          <label className="sr-only" htmlFor="page-text">
            Your message
          </label>
          <textarea id="page-text" className="field" lang={elderLang} maxLength={240} placeholder="Write a message…" value={text} onChange={(e) => setText(e.target.value)} />
          <div className="row">
            <button type="submit" className="btn btn-primary" disabled={!text.trim()}>
              <Icon name="send" /> Send to bedside
            </button>
            {Rec && (
              <button type="button" className="btn" onClick={dictate} disabled={dictating}>
                <Icon name="mic" /> {dictating ? 'Listening…' : 'Dictate'}
              </button>
            )}
            {error && (
              <span className="small text-sos" role="alert">
                {error}
              </span>
            )}
          </div>
        </form>
        {pages.length > 0 && (
          <ul className="list" aria-label="Recent messages">
            {pages.slice(0, 4).map((p) => (
              <li key={p.id} className="row between">
                <div className="grow" lang={elderLang}>
                  {p.text}
                  {p.ackText && <div className="small muted">Reply: “{p.ackText}”</div>}
                </div>
                <PageStatus page={p} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
