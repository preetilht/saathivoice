import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppState, CareTask, ClientRole, Contact, ResponderRole, UiLang, ElderPhoneStatus, EventLog, HealthReport, NluTrace, ServerMessage, SosState, Speech, SttEngine } from '../types';

/**
 * By default the socket goes to the page's own origin, so it works the same on
 * localhost, a LAN IP or an HTTPS preview (where it becomes wss://). Vite proxies /ws
 * to the backend. VITE_WS_URL overrides this for split deployments.
 */
export function resolveWsUrl(role: ClientRole): string {
  const override = import.meta.env.VITE_WS_URL as string | undefined;
  const base = override?.trim() || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
  return `${base}${base.includes('?') ? '&' : '?'}role=${role}`;
}

const API_BASE = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(err.error ?? res.statusText, res.status);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export interface TranscribeResult {
  stt: { text: string; latencyMs: number; providerMs?: number; detectedLanguage?: string };
  trace: NluTrace | null;
}

export const api = {
  health: () => request<HealthReport>('/api/health'),
  utterance: (text: string, source: SttEngine) => request<{ trace: NluTrace }>('/api/utterance', 'POST', { text, source }),
  transcribe: (audio: string, lang: string) => request<TranscribeResult>('/api/transcribe', 'POST', { audio, lang }),
  ttsEnd: (speechId: string) => request<{ ok: true }>('/api/tts-end', 'POST', { speechId }),
  cancelCall: () => request('/api/call/cancel', 'POST', {}),
  hangUp: () => request('/api/call/hangup', 'POST', {}),
  sos: (reason: string) => request('/api/sos', 'POST', { reason }),
  ackSos: (role: ResponderRole, by?: string) => request('/api/sos/ack', 'POST', { role, by }),
  toggleTask: (id: string, by?: string) => request<CareTask>(`/api/tasks/${encodeURIComponent(id)}/toggle`, 'POST', { by }),
  setNames: (names: { elderName?: string; caretakerName?: string; elderLang?: UiLang }) => request('/api/settings', 'POST', names),
  page: (text: string, from: string) => request('/api/pages', 'POST', { text, from }),
  ackPage: (id: string) => request(`/api/pages/${encodeURIComponent(id)}/ack`, 'POST', {}),
  addContact: (c: Omit<Contact, 'id'>) => request<Contact>('/api/contacts', 'POST', c),
  updateContact: (id: string, patch: Partial<Omit<Contact, 'id'>>) => request<Contact>(`/api/contacts/${encodeURIComponent(id)}`, 'PATCH', patch),
  removeContact: (id: string) => request(`/api/contacts/${encodeURIComponent(id)}`, 'DELETE'),
  setElderPhone: (status: ElderPhoneStatus) => request('/api/elder-phone', 'POST', { status }),
  eveningCheckIn: () => request('/api/simulate/evening-checkin', 'POST', {}),
  reset: () => request<AppState>('/api/reset', 'POST', {}),
};

export type SocketStatus = 'connecting' | 'open' | 'closed';

type Listener<T> = (payload: T) => void;
interface Channels {
  speak: Speech;
  sos: SosState;
  event: EventLog;
}

export interface SaathiSocket {
  status: SocketStatus;
  state: AppState | null;
  health: HealthReport | null;
  /** Subscribe to pushed events. Speech arrives as a stream: two messages in one tick must both be spoken, so speech is not kept in React state. */
  on: <K extends keyof Channels>(channel: K, fn: Listener<Channels[K]>) => () => void;
}

/** One auto-reconnecting socket per app, with exponential backoff capped at 8 s. */
export function useSaathiSocket(role: ClientRole): SaathiSocket {
  const [status, setStatus] = useState<SocketStatus>('connecting');
  const [state, setState] = useState<AppState | null>(null);
  const [health, setHealth] = useState<HealthReport | null>(null);
  const listeners = useRef<{ [K in keyof Channels]: Set<Listener<Channels[K]>> }>({ speak: new Set(), sos: new Set(), event: new Set() });

  const emit = useCallback(<K extends keyof Channels>(channel: K, payload: Channels[K]) => {
    listeners.current[channel].forEach((fn) => fn(payload));
  }, []);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let retry = 0;
    let timer: number | undefined;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      setStatus('connecting');
      ws = new WebSocket(resolveWsUrl(role));
      ws.onopen = () => {
        retry = 0;
        setStatus('open');
      };
      ws.onmessage = (ev) => {
        let msg: ServerMessage;
        try {
          msg = JSON.parse(ev.data as string) as ServerMessage;
        } catch {
          return;
        }
        switch (msg.type) {
          case 'HELLO':
            setState(msg.state);
            setHealth(msg.health);
            break;
          case 'STATE':
            setState(msg.state);
            break;
          case 'SPEAK':
            emit('speak', msg.speech);
            break;
          case 'SOS_ALERT':
            emit('sos', msg.sos);
            break;
          case 'EVENT':
            emit('event', msg.event);
            break;
        }
      };
      ws.onclose = () => {
        setStatus('closed');
        if (disposed) return;
        const delay = Math.min(8000, 500 * 2 ** retry++);
        timer = window.setTimeout(connect, delay);
      };
      ws.onerror = () => ws?.close();
    };

    connect();
    // Phones suspend sockets in the background. Reconnect at once when the page is visible again.
    const onVisible = () => {
      if (document.visibilityState === 'visible' && ws && ws.readyState === WebSocket.CLOSED) {
        window.clearTimeout(timer);
        connect();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      ws?.close();
    };
  }, [role, emit]);

  const on = useCallback<SaathiSocket['on']>((channel, fn) => {
    const set = listeners.current[channel] as Set<typeof fn>;
    set.add(fn);
    return () => void set.delete(fn);
  }, []);

  return useMemo(() => ({ status, state, health, on }), [status, state, health, on]);
}
