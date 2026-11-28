// Shared domain model for SaathiVoice. The client keeps a mirror in client/src/types.ts.

export type Phase =
  | 'IDLE'
  | 'CONFIRMING_CALL'
  | 'AWAITING_DISAMBIGUATION'
  | 'IN_CALL'
  | 'SOS_ACTIVE';

export interface Contact {
  id: string;
  name: string;
  relation: string;
  phone: string;
  aliases: string[];
}

export type Intent =
  | 'SOS'
  | 'CANCEL'
  | 'CONFIRM'
  | 'HANGUP'
  | 'CALL'
  | 'CALL_NO_MATCH'
  | 'AMBIGUOUS'
  | 'SELECT_CANDIDATE'
  | 'ACK_PAGE'
  | 'SMALLTALK'
  | 'UNKNOWN';

export type SttEngine = 'browser-web-speech' | 'wispr-flow' | 'tap-simulated' | 'esp32';

export interface ContactMatch {
  contactId: string;
  alias: string;
  score: number;
}

export interface NluTrace {
  id: string;
  utterance: string;
  normalized: string;
  tokens: string[];
  contentTokens: string[];
  intent: Intent;
  confidence: number;
  match?: ContactMatch;
  candidates?: ContactMatch[];
  sttEngine: SttEngine;
  nluEngine: 'offline-deterministic';
  nluMs: number;
  sttMs?: number;
  phaseAtParse: Phase;
  ts: number;
}

export type SpeechKind = 'info' | 'confirm' | 'sos' | 'page' | 'call';

export interface Speech {
  id: string;
  text: string;
  kind: SpeechKind;
  /** When true the client cancels whatever it is saying and drops its queue first. */
  interrupt: boolean;
  ts: number;
}

export type PageStatus = 'QUEUED' | 'DELIVERED' | 'ACKNOWLEDGED';

export interface CaregiverPage {
  id: string;
  text: string;
  from: string;
  status: PageStatus;
  createdAt: number;
  deliveredAt?: number;
  ackAt?: number;
  ackText?: string;
}

export interface Countdown {
  contactId: string;
  remaining: number;
  /** false while the confirmation prompt is still being spoken (echo gate window). */
  started: boolean;
}

export interface ActiveCall {
  contactId: string;
  startedAt: number;
}

export interface SosState {
  triggeredAt: number;
  utterance: string;
  acknowledgedAt?: number;
  acknowledgedBy?: string;
}

export type ElderPhoneStatus = 'SILENT' | 'NORMAL' | 'UNREACHABLE';

export type EventLevel = 'info' | 'success' | 'warn' | 'alert';

export interface EventLog {
  id: string;
  ts: number;
  type: string;
  message: string;
  level: EventLevel;
}

export interface Presence {
  elder: number;
  caregiver: number;
  judge: number;
  esp32: number;
}

export interface AppState {
  phase: Phase;
  contacts: Contact[];
  countdown?: Countdown;
  activeCall?: ActiveCall;
  disambiguation?: { candidateIds: string[] };
  sos?: SosState;
  pages: CaregiverPage[];
  elderPhone: ElderPhoneStatus;
  lastTrace?: NluTrace;
  lastSpeech?: Speech;
  events: EventLog[];
  presence: Presence;
}

export interface HealthReport {
  ok: true;
  service: 'saathivoice-server';
  version: string;
  uptimeSec: number;
  mode: 'offline-deterministic' | 'wispr-flow';
  wispr: { enabled: boolean; endpoint: string; message: string };
  presence: Presence;
}

export type ClientRole = 'elder' | 'caregiver' | 'judge' | 'esp32';

/** Messages pushed from server to browser clients. */
export type ServerMessage =
  | { type: 'HELLO'; state: AppState; health: HealthReport }
  | { type: 'STATE'; state: AppState }
  | { type: 'SPEAK'; speech: Speech }
  | { type: 'EVENT'; event: EventLog }
  | { type: 'SOS_ALERT'; sos: SosState };
