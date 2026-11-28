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
  /** How Saathi says the name aloud, in Devanagari ("प्रीति बेटी"). Falls back to `name`. */
  spoken?: string;
  /** Per-language spoken names for Marathi / Kannada / English elder devices. */
  spokenBy?: Partial<Record<UiLang, string>>;
}

/** Elder-device languages. Each device renders and speaks Saathi's replies in its own language. */
export type UiLang = 'hi' | 'mr' | 'kn' | 'en';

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

/** Language-neutral message ids. The elder device renders these in hi/mr/kn/en. */
export type SpeechKey =
  | 'CALL_CONFIRM'
  | 'CALL_CONNECTED'
  | 'CALL_CANCELLED'
  | 'CALL_ENDED'
  | 'DISAMBIGUATE'
  | 'DISAMBIG_RETRY'
  | 'NO_MATCH'
  | 'UNKNOWN'
  | 'SMALLTALK'
  | 'SOS'
  | 'SOS_ACK_CARETAKER'
  | 'SOS_ACK_CAREGIVER'
  | 'PAGE'
  | 'PAGE_ACK';

/** Names travel as contact ids so each device can say them in its own language. */
export interface SpeechParams {
  contactId?: string;
  contactIds?: string[];
  /** Free-text person (caretaker name, or a page sender who is not a contact). */
  who?: string;
  /** Free text typed by family or caretaker; spoken as written. */
  text?: string;
}

export interface Speech {
  id: string;
  key: SpeechKey;
  params: SpeechParams;
  /** Hindi rendering, for the ESP32 serial log, the caretaker screen and the event log. */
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
  /** Set when the sender is a known contact, so devices can say their name in the elder's language. */
  fromContactId?: string;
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

export type ResponderRole = 'caretaker' | 'caregiver';

export interface SosState {
  triggeredAt: number;
  utterance: string;
  acknowledgedAt?: number;
  acknowledgedBy?: string;
  acknowledgedRole?: ResponderRole;
}

/** Daily care checklist the in-home caretaker ticks off; family sees it live. */
export interface CareTask {
  id: string;
  label: string;
  /** What Saathi says for a reminder, in Devanagari (Hindi). */
  spoken: string;
  spokenBy?: Partial<Record<UiLang, string>>;
  time: string;
  doneAt?: number;
  doneBy?: string;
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
  caretaker: number;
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
  careTasks: CareTask[];
  /** How the family refers to the elder on caretaker/caregiver screens: "Maa", "Dadaji", "Nani"… */
  elderName: string;
  caretakerName: string;
  /** Language the elder's device is set to; family presets and caretaker reminders follow it. */
  elderLang: UiLang;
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

export type ClientRole = 'elder' | 'caretaker' | 'caregiver' | 'judge' | 'esp32';

/** Messages pushed from server to browser clients. */
export type ServerMessage =
  | { type: 'HELLO'; state: AppState; health: HealthReport }
  | { type: 'STATE'; state: AppState }
  | { type: 'SPEAK'; speech: Speech }
  | { type: 'EVENT'; event: EventLog }
  | { type: 'SOS_ALERT'; sos: SosState };
