import { useRef, useState } from 'react';
import { api } from '../../hooks/useSaathiSocket';
import { startWavRecording, type Recording } from '../../lib/wavRecorder';
import type { Pack, VoiceLang } from '../../i18n';
import { Icon } from '../ui/Icon';

/**
 * Hold-to-talk through the Wispr Flow API. Records 16 kHz WAV with Web Audio (no browser
 * speech engine), so it also works on iPhone Safari, where Web Speech recognition is unreliable.
 */
export function WisprTalkButton({ t, lang, onHeard, suspendListening }: { t: Pack; lang: VoiceLang; onHeard: (text: string) => void; suspendListening: (s: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const recRef = useRef<Recording | null>(null);

  const start = async () => {
    if (recRef.current) return;
    setNote(null);
    suspendListening(true); // one consumer of the mic at a time
    try {
      recRef.current = await startWavRecording();
      setRecording(true);
    } catch (e) {
      suspendListening(false);
      setNote(`Mic unavailable: ${(e as Error).message}`);
    }
  };

  const stop = async () => {
    const rec = recRef.current;
    recRef.current = null;
    setRecording(false);
    if (!rec) return;
    setBusy(true);
    try {
      const { base64, seconds } = await rec.stop();
      if (seconds < 0.3) return setNote(t.ui.tooShort);
      const res = await api.transcribe(base64, lang);
      onHeard(res.stt.text || t.ui.nothingHeard);
      setNote(`Wispr Flow · ${res.stt.latencyMs} ms${res.stt.providerMs ? ` (${res.stt.providerMs} ms server)` : ''}`);
    } catch (e) {
      setNote(`Wispr Flow unavailable (${(e as Error).message}). Browser voice still works.`);
    } finally {
      setBusy(false);
      suspendListening(false);
    }
  };

  return (
    <div className="stack">
      <button
        className={`btn btn-xl btn-block ${recording ? 'btn-caution' : 'btn-primary'}`}
        onPointerDown={() => void start()}
        onPointerUp={() => void stop()}
        onPointerLeave={() => recording && void stop()}
        disabled={busy}
      >
        <Icon name="mic" /> {busy ? t.ui.wisprBusy : recording ? t.ui.wisprRecording : t.ui.wisprIdle}
      </button>
      {note && <p className="tech">{note}</p>}
    </div>
  );
}
