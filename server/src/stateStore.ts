// In-memory, server-authoritative state machine for a single SaathiVoice household.
//
//   IDLE ──call intent──▶ CONFIRMING_CALL ──5s countdown──▶ IN_CALL ──hang-up──▶ IDLE
//     │                       │  └──"ruko"──▶ IDLE
//     │                       └──tie──▶ AWAITING_DISAMBIGUATION
//     └──(any phase) SOS ──▶ SOS_ACTIVE ──caregiver ack──▶ IDLE
//
// The countdown starts only after the elder device has finished speaking the
// confirmation prompt (TTS_END). With a slow 0.75x voice the prompt alone can take
// longer than 5 seconds. If the countdown ran during it, the echo gate would keep the
// mic closed for the whole window and "Ruko" could never be heard. A fallback timer
// starts the countdown anyway when no elder device reports back.

import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { parseUtterance } from './intentEngine.js';
import type {
  AppState,
  CaregiverPage,
  Contact,
  ElderPhoneStatus,
  EventLevel,
  EventLog,
  NluTrace,
  Presence,
  SosState,
  Speech,
  SpeechKind,
  SttEngine,
} from './types.js';

export const COUNTDOWN_SECONDS = 5;
const TTS_FALLBACK_MS = 9_000;
const MAX_EVENTS = 60;
const MAX_PAGES = 30;

export const SEED_CONTACTS: Contact[] = [
  {
    id: 'preeti',
    name: 'Preeti Didi',
    relation: 'Daughter',
    phone: '+91 98201 11223',
    aliases: ['didi', 'badi beti', 'preeti', 'preeti didi', 'दीदी', 'बड़ी बेटी', 'प्रीति'],
  },
  {
    id: 'rahul',
    name: 'Rahul Beta',
    relation: 'Son',
    phone: '+91 98112 33445',
    aliases: ['beta', 'rahul', 'rahul beta', 'बेटा', 'राहुल'],
  },
  {
    id: 'sharma',
    name: 'Dr. Sharma',
    relation: 'Family Doctor',
    phone: '+91 98330 55667',
    aliases: ['doctor', 'dr sharma', 'dawai', 'डॉक्टर', 'शर्मा'],
  },
  {
    id: 'sunita',
    name: 'Sunita Padosi',
    relation: 'Next-Door Neighbor',
    phone: '+91 98204 77889',
    aliases: ['padosi', 'neighbor', 'sunita', 'पड़ोसी', 'सुनीता'],
  },
];

export interface StoreEvents {
  state: [AppState];
  speak: [Speech];
  event: [EventLog];
  sos: [SosState];
}

export class SaathiStore extends EventEmitter<StoreEvents> {
  private state: AppState;
  private countdownTimer?: NodeJS.Timeout;
  private ttsFallbackTimer?: NodeJS.Timeout;
  private pendingPromptId?: string;

  constructor(seed: Contact[] = SEED_CONTACTS) {
    super();
    this.state = SaathiStore.initialState(seed);
  }

  private static initialState(seed: Contact[]): AppState {
    return {
      phase: 'IDLE',
      contacts: structuredClone(seed),
      pages: [],
      elderPhone: 'SILENT',
      events: [],
      presence: { elder: 0, caregiver: 0, judge: 0, esp32: 0 },
    };
  }

  snapshot(): AppState {
    return this.state;
  }

  contact(id: string): Contact | undefined {
    return this.state.contacts.find((c) => c.id === id);
  }

  /** Every alias and name, sent to Wispr as dictionary_context. */
  vocabulary(): string[] {
    return this.state.contacts.flatMap((c) => [c.name, ...c.aliases]);
  }

  // -------------------------------------------------------------------------
  // Utterances
  // -------------------------------------------------------------------------

  handleUtterance(text: string, sttEngine: SttEngine, sttMs?: number): NluTrace {
    const s = this.state;
    const trace = parseUtterance(text, {
      phase: s.phase,
      contacts: s.contacts,
      candidateIds: s.disambiguation?.candidateIds,
      hasDeliveredPage: !!this.deliveredPage(),
      sttEngine,
      sttMs,
    });
    s.lastTrace = trace;
    this.log('UTTERANCE', `"${text}" → ${trace.intent} (${Math.round(trace.confidence * 100)}%, ${trace.nluMs}ms)`, 'info');

    switch (trace.intent) {
      case 'SOS':
        this.triggerSos(text);
        break;
      case 'CANCEL':
        this.cancelCall('voice');
        break;
      case 'CONFIRM':
        if (s.countdown) this.connectCall(s.countdown.contactId);
        break;
      case 'HANGUP':
        this.hangUp('voice');
        break;
      case 'CALL':
      case 'SELECT_CANDIDATE':
        this.beginConfirm(trace.match!.contactId);
        break;
      case 'AMBIGUOUS': {
        const ids = trace.candidates!.map((c) => c.contactId);
        s.phase = 'AWAITING_DISAMBIGUATION';
        s.disambiguation = { candidateIds: ids };
        const [a, b] = ids.map((id) => this.contact(id)!.name);
        this.speak(`Kise call karun? Pehla, ${a}. Ya doosra, ${b}?`, 'confirm');
        this.log('DISAMBIGUATE', `Asked: ${a} or ${b}`, 'warn');
        break;
      }
      case 'CALL_NO_MATCH':
        this.speak(`Maaf kijiye, yeh naam nahi mila. Aap ${this.nameList()} ko call kar sakte hain.`, 'info');
        break;
      case 'ACK_PAGE':
        this.acknowledgePage(this.deliveredPage()!.id, text);
        break;
      case 'SMALLTALK':
        this.speak('Ji, main yahin hoon.', 'info');
        break;
      case 'UNKNOWN':
        if (s.phase === 'IDLE') {
          this.speak(`Samajh nahi aaya. Boliye, jaise: ${this.state.contacts[0]?.name ?? 'didi'} ko call karo.`, 'info');
        } else if (s.phase === 'AWAITING_DISAMBIGUATION') {
          this.speak('Pehla ya doosra? Ya cancel ke liye ruko boliye.', 'confirm');
        }
        break;
    }
    this.emitState();
    return trace;
  }

  // -------------------------------------------------------------------------
  // Calling
  // -------------------------------------------------------------------------

  private beginConfirm(contactId: string) {
    const contact = this.contact(contactId);
    if (!contact) return;
    this.clearTimers();
    this.state.phase = 'CONFIRMING_CALL';
    this.state.disambiguation = undefined;
    this.state.countdown = { contactId, remaining: COUNTDOWN_SECONDS, started: false };
    const speech = this.speak(`${contact.name} ko call laga rahi hoon. Cancel karne ke liye 'Ruko' bolein.`, 'confirm', true);
    this.pendingPromptId = speech.id;
    this.ttsFallbackTimer = setTimeout(() => this.startCountdown(), TTS_FALLBACK_MS);
    this.log('CALL_CONFIRMING', `Confirming call to ${contact.name} (${contact.phone})`, 'warn');
  }

  /** Called when an elder device finishes speaking. Starts the countdown once the confirmation prompt has been heard. */
  ttsEnded(speechId: string) {
    if (speechId && speechId === this.pendingPromptId) this.startCountdown();
  }

  private startCountdown() {
    const cd = this.state.countdown;
    if (this.state.phase !== 'CONFIRMING_CALL' || !cd || cd.started) return;
    clearTimeout(this.ttsFallbackTimer);
    this.pendingPromptId = undefined;
    cd.started = true;
    this.emitState();
    this.countdownTimer = setInterval(() => {
      const c = this.state.countdown;
      if (!c) return this.clearTimers();
      c.remaining -= 1;
      if (c.remaining <= 0) this.connectCall(c.contactId);
      else this.emitState();
    }, 1000);
  }

  private connectCall(contactId: string) {
    const contact = this.contact(contactId);
    this.clearTimers();
    this.state.countdown = undefined;
    if (!contact) return this.toIdle();
    this.state.phase = 'IN_CALL';
    this.state.activeCall = { contactId, startedAt: Date.now() };
    this.speak(`${contact.name} se baat ho rahi hai. Call band karne ke liye 'Phone rakho' bolein.`, 'call');
    this.log('CALL_CONNECTED', `Simulated call connected to ${contact.name} ${contact.phone}`, 'success');
    this.emitState();
  }

  cancelCall(by: 'voice' | 'tap') {
    if (this.state.phase !== 'CONFIRMING_CALL' && this.state.phase !== 'AWAITING_DISAMBIGUATION') return;
    const name = this.state.countdown ? this.contact(this.state.countdown.contactId)?.name : undefined;
    this.speak('Thik hai, call cancel kar diya hai.', 'info', true);
    this.log('CALL_CANCELLED', `Call${name ? ` to ${name}` : ''} cancelled by ${by}`, 'info');
    this.toIdle();
  }

  hangUp(by: 'voice' | 'tap') {
    if (this.state.phase !== 'IN_CALL' || !this.state.activeCall) return;
    const { contactId, startedAt } = this.state.activeCall;
    const secs = Math.round((Date.now() - startedAt) / 1000);
    this.speak('Call band ho gaya.', 'info', true);
    this.log('CALL_ENDED', `Call with ${this.contact(contactId)?.name} ended by ${by} after ${secs}s`, 'info');
    this.toIdle();
  }

  // -------------------------------------------------------------------------
  // SOS
  // -------------------------------------------------------------------------

  triggerSos(utterance: string) {
    const repeat = this.state.phase === 'SOS_ACTIVE';
    this.clearTimers();
    this.state.countdown = undefined;
    this.state.activeCall = undefined;
    this.state.disambiguation = undefined;
    this.state.phase = 'SOS_ACTIVE';
    if (!repeat || !this.state.sos) this.state.sos = { triggeredAt: Date.now(), utterance };
    const primary = this.state.contacts[0]?.name ?? 'parivaar';
    this.speak(`Ghabraiye mat, main abhi ${primary} aur sabhi ko emergency alert bhej rahi hoon.`, 'sos', true);
    this.log('SOS_ALERT', `${repeat ? 'Repeat ' : ''}SOS: "${utterance}". Alert sent to all caregivers`, 'alert');
    this.emit('sos', this.state.sos);
    this.emitState();
  }

  acknowledgeSos(by: string) {
    if (this.state.phase !== 'SOS_ACTIVE' || !this.state.sos) return;
    this.state.sos = { ...this.state.sos, acknowledgedAt: Date.now(), acknowledgedBy: by };
    this.speak(`${by} ne aapka alert dekh liya hai. Woh abhi aapko call kar rahi hain. Aap akele nahi hain.`, 'sos', true);
    this.log('SOS_ACKNOWLEDGED', `${by} acknowledged the SOS and is calling back`, 'success');
    this.toIdle();
  }

  // -------------------------------------------------------------------------
  // Caregiver paging (works around "Mom's phone is on silent")
  // -------------------------------------------------------------------------

  queuePage(text: string, from: string): CaregiverPage {
    const page: CaregiverPage = { id: randomUUID(), text, from, status: 'QUEUED', createdAt: Date.now() };
    this.state.pages = [page, ...this.state.pages].slice(0, MAX_PAGES);
    this.log('CAREGIVER_PAGE', `${from} paged the bedside speaker: "${text}"`, 'info');
    this.deliverNextPage();
    this.emitState();
    return page;
  }

  private deliveredPage(): CaregiverPage | undefined {
    return this.state.pages.find((p) => p.status === 'DELIVERED');
  }

  /** Delivers the oldest queued page, only when the elder is idle and nothing else is waiting for an ack. */
  private deliverNextPage() {
    if (this.state.phase !== 'IDLE' || this.deliveredPage()) return;
    const next = [...this.state.pages].reverse().find((p) => p.status === 'QUEUED');
    if (!next) return;
    next.status = 'DELIVERED';
    next.deliveredAt = Date.now();
    this.speak(`${next.from} ka sandesh: ${next.text}. Jawab ke liye 'Thik hai' bolein.`, 'page');
    this.log('PAGE_DELIVERED', `Spoken on bedside speaker: "${next.text}"`, 'info');
  }

  acknowledgePage(id: string, ackText = 'Tapped acknowledge') {
    const page = this.state.pages.find((p) => p.id === id);
    if (!page || page.status === 'ACKNOWLEDGED') return;
    page.status = 'ACKNOWLEDGED';
    page.ackAt = Date.now();
    page.ackText = ackText;
    this.speak('Thik hai, maine bata diya.', 'info');
    this.log('PAGE_ACKNOWLEDGED', `Elder acknowledged: "${ackText}"`, 'success');
    this.deliverNextPage();
    this.emitState();
  }

  // -------------------------------------------------------------------------
  // Contacts
  // -------------------------------------------------------------------------

  upsertContact(input: Omit<Contact, 'id'> & { id?: string }): Contact {
    const aliases = [...new Set(input.aliases.map((a) => a.trim()).filter(Boolean))];
    const existing = input.id ? this.contact(input.id) : undefined;
    if (existing) {
      Object.assign(existing, { ...input, aliases, id: existing.id });
      this.log('CONTACT_UPDATED', `Updated ${existing.name} (${aliases.length} aliases)`, 'info');
      this.emitState();
      return existing;
    }
    const contact: Contact = { ...input, aliases, id: randomUUID().slice(0, 8) };
    this.state.contacts.push(contact);
    this.log('CONTACT_ADDED', `Added ${contact.name} (${contact.relation})`, 'info');
    this.emitState();
    return contact;
  }

  removeContact(id: string): boolean {
    const before = this.state.contacts.length;
    this.state.contacts = this.state.contacts.filter((c) => c.id !== id);
    const removed = this.state.contacts.length < before;
    if (removed) {
      this.log('CONTACT_REMOVED', `Removed contact ${id}`, 'info');
      this.emitState();
    }
    return removed;
  }

  // -------------------------------------------------------------------------
  // Misc
  // -------------------------------------------------------------------------

  setElderPhone(status: ElderPhoneStatus) {
    this.state.elderPhone = status;
    this.log('PHONE_STATUS', `Elder mobile status: ${status}`, status === 'NORMAL' ? 'info' : 'warn');
    this.emitState();
  }

  setPresence(presence: Presence) {
    this.state.presence = presence;
    this.emitState();
  }

  /** The "Senior Living Alone: Evening Check-In" demo. Phone on silent, so the caregiver pages the bedside speaker. */
  simulateEveningCheckIn() {
    this.setElderPhone('SILENT');
    this.log('SIMULATION', 'Evening check-in: Maa is not picking up. Routing via bedside speaker', 'warn');
    return this.queuePage('Maa, shaam ki dawai le li? Khana kha liya? Main 8 baje call karungi.', this.state.contacts[0]?.name ?? 'Family');
  }

  reset() {
    this.clearTimers();
    const presence = this.state.presence;
    this.state = SaathiStore.initialState(SEED_CONTACTS);
    this.state.presence = presence;
    this.log('RESET', 'Demo state reset', 'info');
    this.emitState();
  }

  shutdown() {
    this.clearTimers();
    this.removeAllListeners();
  }

  private toIdle() {
    this.clearTimers();
    Object.assign(this.state, { phase: 'IDLE', countdown: undefined, activeCall: undefined, disambiguation: undefined });
    this.deliverNextPage(); // anything paged during a call or SOS is spoken now
    this.emitState();
  }

  private clearTimers() {
    clearInterval(this.countdownTimer);
    clearTimeout(this.ttsFallbackTimer);
    this.countdownTimer = undefined;
    this.ttsFallbackTimer = undefined;
    this.pendingPromptId = undefined;
  }

  private nameList(): string {
    const names = this.state.contacts.map((c) => c.name);
    return names.length > 1 ? `${names.slice(0, -1).join(', ')} ya ${names.at(-1)}` : names[0] ?? 'parivaar';
  }

  private speak(text: string, kind: SpeechKind, interrupt = false): Speech {
    const speech: Speech = { id: randomUUID(), text, kind, interrupt, ts: Date.now() };
    this.state.lastSpeech = speech;
    this.emit('speak', speech);
    return speech;
  }

  private log(type: string, message: string, level: EventLevel) {
    const event: EventLog = { id: randomUUID(), ts: Date.now(), type, message, level };
    this.state.events = [event, ...this.state.events].slice(0, MAX_EVENTS);
    this.emit('event', event);
  }

  private emitState() {
    this.emit('state', this.state);
  }
}
