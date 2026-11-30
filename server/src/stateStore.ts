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
  CareTask,
  ElderPhoneStatus,
  EventLevel,
  EventLog,
  NluTrace,
  Presence,
  ResponderRole,
  SosState,
  Speech,
  SpeechKey,
  SpeechKind,
  SpeechParams,
  SttEngine,
  UiLang,
} from './types.js';

export const COUNTDOWN_SECONDS = 5;
const TTS_FALLBACK_MS = 9_000;
const MAX_EVENTS = 60;
const MAX_PAGES = 30;

// Named the way an elder actually speaks: their children are "beta"/"beti" or just a name,
// grandchildren are "poti"/"natin"/"naat". `spoken` is what Saathi says aloud (Devanagari, natural TTS).
export const SEED_CONTACTS: Contact[] = [
  {
    id: 'preeti',
    name: 'Preeti Beti',
    spoken: 'प्रीति बेटी',
    spokenBy: { mr: 'प्रीती', kn: 'ಪ್ರೀತಿ', en: 'Preeti' },
    relation: 'Daughter / Granddaughter',
    phone: '+91 98201 11223',
    aliases: [
      'preeti', 'preeti beti', 'beti', 'badi beti', 'प्रीति', 'बेटी', 'बड़ी बेटी',
      // Grandparent → granddaughter: poti (son's daughter), natin (Hindi) / naat (Marathi) (daughter's daughter).
      'poti', 'natin', 'naat', 'granddaughter', 'पोती', 'नातिन', 'नात',
      // Marathi: mulgi / lek (daughter). Kannada: magalu (daughter), mommagalu (granddaughter). English.
      'mulgi', 'lek', 'प्रीती', 'मुलगी', 'लेक', 'magalu', 'mommagalu', 'ಪ್ರೀತಿ', 'ಮಗಳು', 'ಮೊಮ್ಮಗಳು', 'daughter',
    ],
  },
  {
    id: 'rahul',
    name: 'Rahul Beta',
    spoken: 'राहुल बेटा',
    spokenBy: { mr: 'राहुल', kn: 'ರಾಹುಲ್', en: 'Rahul' },
    relation: 'Son',
    phone: '+91 98112 33445',
    aliases: [
      'rahul', 'rahul beta', 'beta', 'chhota beta', 'राहुल', 'बेटा', 'छोटा बेटा',
      'mulga', 'मुलगा', 'maga', 'ರಾಹುಲ್', 'ಮಗ', 'son',
    ],
  },
  {
    id: 'sharma',
    name: 'Dr. Sharma',
    spoken: 'डॉक्टर शर्मा',
    spokenBy: { mr: 'डॉक्टर शर्मा', kn: 'ಡಾಕ್ಟರ್ ಶರ್ಮಾ', en: 'Doctor Sharma' },
    relation: 'Family Doctor',
    phone: '+91 98330 55667',
    aliases: ['doctor', 'dr sharma', 'doctor sahab', 'dawai', 'डॉक्टर', 'शर्मा', 'ಡಾಕ್ಟರ್', 'ಶರ್ಮಾ'],
  },
  {
    id: 'sunita',
    name: 'Sunita (Padosan)',
    spoken: 'सुनीता',
    spokenBy: { mr: 'सुनीता', kn: 'ಸುನೀತಾ', en: 'Sunita' },
    relation: 'Next-Door Neighbour',
    phone: '+91 98204 77889',
    aliases: [
      'sunita', 'padosan', 'padosi', 'neighbour', 'neighbor', 'सुनीता', 'पड़ोसन', 'पड़ोसी',
      'shejari', 'शेजारी', 'ಸುನೀತಾ', 'ಪಕ್ಕದಮನೆ', 'pakkadmane',
    ],
  },
];

export const SEED_TASKS: CareTask[] = [
  { id: 'morning-meds', label: 'Subah ki dawai (BP + sugar)', spoken: 'सुबह की दवाई', spokenBy: { mr: 'सकाळच्या औषधा', kn: 'ಬೆಳಗಿನ ಮಾತ್ರೆ', en: 'your morning medicine' }, time: '08:00' },
  { id: 'breakfast', label: 'Nashta', spoken: 'नाश्ते', spokenBy: { mr: 'नाश्त्या', kn: 'ತಿಂಡಿ', en: 'breakfast' }, time: '09:00' },
  { id: 'walk', label: '10 min walk / stretching', spoken: 'थोड़ा टहलने', spokenBy: { mr: 'थोडं फिरण्या', kn: 'ಸ್ವಲ್ಪ ನಡಿಗೆ', en: 'a short walk' }, time: '11:00' },
  { id: 'lunch', label: 'Dopahar ka khana', spoken: 'दोपहर के खाने', spokenBy: { mr: 'दुपारच्या जेवणा', kn: 'ಮಧ್ಯಾಹ್ನದ ಊಟ', en: 'lunch' }, time: '13:30' },
  { id: 'evening-meds', label: 'Shaam ki dawai', spoken: 'शाम की दवाई', spokenBy: { mr: 'संध्याकाळच्या औषधा', kn: 'ಸಂಜೆಯ ಮಾತ್ರೆ', en: 'your evening medicine' }, time: '19:00' },
  { id: 'bp-check', label: 'BP check', spoken: 'बीपी चेक करने', spokenBy: { mr: 'बीपी तपासण्या', kn: 'ಬಿಪಿ ಪರೀಕ್ಷೆ', en: 'your BP check' }, time: '20:00' },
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
      careTasks: structuredClone(SEED_TASKS),
      elderName: 'Dadaji',
      caretakerName: 'Kamla',
      elderLang: 'hi',
      elderPhone: 'SILENT',
      events: [],
      presence: { elder: 0, caretaker: 0, caregiver: 0, judge: 0, esp32: 0 },
    };
  }

  snapshot(): AppState {
    return this.state;
  }

  contact(id: string): Contact | undefined {
    return this.state.contacts.find((c) => c.id === id);
  }

  /** The name Saathi says aloud. */
  private spoken(c: Contact): string {
    return c.spoken?.trim() || c.name;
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
        const [a, b] = ids.map((id) => this.spoken(this.contact(id)!));
        this.speak('DISAMBIGUATE', { contactIds: ids }, `किसे फ़ोन लगाऊँ? पहला, ${a}। या दूसरा, ${b}?`, 'confirm');
        this.log('DISAMBIGUATE', `Asked: ${a} or ${b}`, 'warn');
        break;
      }
      case 'CALL_NO_MATCH':
        this.speak('NO_MATCH', { contactIds: s.contacts.map((c) => c.id) }, `माफ़ कीजिए, यह नाम नहीं मिला। आप ${this.nameList()} को फ़ोन लगा सकते हैं।`, 'info');
        break;
      case 'ACK_PAGE':
        this.acknowledgePage(this.deliveredPage()!.id, text);
        break;
      case 'SMALLTALK':
        this.speak('SMALLTALK', {}, 'जी, मैं यहीं हूँ।', 'info');
        break;
      case 'UNKNOWN':
        if (s.phase === 'IDLE') {
          const example = this.state.contacts[0] ? this.spoken(this.state.contacts[0]) : 'बेटी';
          this.speak('UNKNOWN', { contactId: this.state.contacts[0]?.id }, `माफ़ कीजिए, समझ नहीं आया। ऐसे बोलिए: ${example} को फ़ोन लगाओ।`, 'info');
        } else if (s.phase === 'AWAITING_DISAMBIGUATION') {
          this.speak('DISAMBIG_RETRY', {}, 'पहला या दूसरा? या रोकने के लिए "रुको" बोलिए।', 'confirm');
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
    const speech = this.speak('CALL_CONFIRM', { contactId }, `${this.spoken(contact)} को फ़ोन लगा रही हूँ। रोकना हो तो "रुको" बोलिए।`, 'confirm', true);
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
    this.speak('CALL_CONNECTED', { contactId }, `${this.spoken(contact)} से बात हो रही है। फ़ोन रखना हो तो "फ़ोन रखो" बोलिए।`, 'call');
    this.log('CALL_CONNECTED', `Simulated call connected to ${contact.name} ${contact.phone}`, 'success');
    this.emitState();
  }

  cancelCall(by: 'voice' | 'tap') {
    if (this.state.phase !== 'CONFIRMING_CALL' && this.state.phase !== 'AWAITING_DISAMBIGUATION') return;
    const name = this.state.countdown ? this.contact(this.state.countdown.contactId)?.name : undefined;
    this.speak('CALL_CANCELLED', {}, 'ठीक है, फ़ोन नहीं लगाया।', 'info', true);
    this.log('CALL_CANCELLED', `Call${name ? ` to ${name}` : ''} cancelled by ${by}`, 'info');
    this.toIdle();
  }

  hangUp(by: 'voice' | 'tap') {
    if (this.state.phase !== 'IN_CALL' || !this.state.activeCall) return;
    const { contactId, startedAt } = this.state.activeCall;
    const secs = Math.round((Date.now() - startedAt) / 1000);
    this.speak('CALL_ENDED', {}, 'ठीक है, फ़ोन रख दिया।', 'info', true);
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
    const primary = this.state.contacts[0] ? this.spoken(this.state.contacts[0]) : 'परिवार';
    this.speak(
      'SOS',
      { who: this.state.caretakerName, contactId: this.state.contacts[0]?.id },
      `घबराइए मत। मैं अभी ${this.state.caretakerName} और ${primary} को खबर कर रही हूँ। मदद आ रही है।`,
      'sos',
      true,
    );
    this.log('SOS_ALERT', `${repeat ? 'Repeat ' : ''}SOS: "${utterance}". Alert sent to caretaker and family`, 'alert');
    this.emit('sos', this.state.sos);
    this.emitState();
  }

  /**
   * Caretaker (in the house) says "I'm coming"; caregiver (family, away) says "calling you now".
   * Either one closes the alert for everyone and the elder hears who is responding.
   */
  acknowledgeSos(role: ResponderRole, by?: string) {
    if (this.state.phase !== 'SOS_ACTIVE' || !this.state.sos) return;
    const who = by?.trim() || (role === 'caretaker' ? this.state.caretakerName : this.state.contacts[0]?.name ?? 'Family');
    this.state.sos = { ...this.state.sos, acknowledgedAt: Date.now(), acknowledgedBy: who, acknowledgedRole: role };
    const spokenWho = role === 'caregiver' && this.state.contacts[0] && who === this.state.contacts[0].name ? this.spoken(this.state.contacts[0]) : who;
    const fromContact = role === 'caregiver' ? this.state.contacts.find((c) => c.name === who) : undefined;
    this.speak(
      role === 'caretaker' ? 'SOS_ACK_CARETAKER' : 'SOS_ACK_CAREGIVER',
      { who, contactId: fromContact?.id },
      role === 'caretaker'
        ? `${spokenWho} आपके पास आ रही हैं। घबराइए मत, आप अकेले नहीं हैं।`
        : `${spokenWho} ने आपका संदेश देख लिया है। वो अभी आपको फ़ोन कर रहे हैं। आप अकेले नहीं हैं।`,
      'sos',
      true,
    );
    this.log('SOS_ACKNOWLEDGED', role === 'caretaker' ? `${who} (caretaker) is attending to ${this.state.elderName} now` : `${who} acknowledged the SOS and is calling back`, 'success');
    this.toIdle();
  }

  // -------------------------------------------------------------------------
  // Caregiver paging (works around "Mom's phone is on silent")
  // -------------------------------------------------------------------------

  queuePage(text: string, fromRaw: string): CaregiverPage {
    // Speak the sender the way the elder knows them ("प्रीति बेटी", not "Preeti Beti" read by a Hindi voice).
    const sender = this.state.contacts.find((c) => c.name === fromRaw || c.spoken === fromRaw);
    const from = sender ? this.spoken(sender) : fromRaw;
    const page: CaregiverPage = { id: randomUUID(), text, from, fromContactId: sender?.id, status: 'QUEUED', createdAt: Date.now() };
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
    this.speak('PAGE', { contactId: next.fromContactId, who: next.from, text: next.text }, `${next.from} का संदेश: ${next.text}। जवाब देने के लिए "ठीक है" बोलिए।`, 'page');
    this.log('PAGE_DELIVERED', `Spoken on bedside speaker: "${next.text}"`, 'info');
  }

  acknowledgePage(id: string, ackText = 'Tapped acknowledge') {
    const page = this.state.pages.find((p) => p.id === id);
    if (!page || page.status === 'ACKNOWLEDGED') return;
    page.status = 'ACKNOWLEDGED';
    page.ackAt = Date.now();
    page.ackText = ackText;
    this.speak('PAGE_ACK', {}, 'ठीक है, मैंने बता दिया।', 'info');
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

  /** Caretaker ticks a daily care task; family sees it immediately. Tapping again un-ticks it. */
  toggleTask(id: string, by: string): CareTask | undefined {
    const task = this.state.careTasks.find((t) => t.id === id);
    if (!task) return undefined;
    if (task.doneAt) {
      task.doneAt = undefined;
      task.doneBy = undefined;
      this.log('CARE_TASK', `${by} un-marked "${task.label}"`, 'info');
    } else {
      task.doneAt = Date.now();
      task.doneBy = by;
      this.log('CARE_TASK', `${by} marked done: "${task.label}"`, 'success');
    }
    this.emitState();
    return task;
  }

  setNames(names: { elderName?: string; caretakerName?: string; elderLang?: UiLang }) {
    if (names.elderName?.trim()) this.state.elderName = names.elderName.trim();
    if (names.caretakerName?.trim()) this.state.caretakerName = names.caretakerName.trim();
    if (names.elderLang && names.elderLang !== this.state.elderLang) {
      this.state.elderLang = names.elderLang;
      this.log('SETTINGS', `Elder device language: ${names.elderLang}`, 'info');
      return this.emitState();
    }
    this.log('SETTINGS', `Elder: ${this.state.elderName} · Caretaker: ${this.state.caretakerName}`, 'info');
    this.emitState();
  }

  setPresence(presence: Presence) {
    this.state.presence = presence;
    this.emitState();
  }

  /** The "Senior Living Alone: Evening Check-In" demo. Phone on silent, so the caregiver pages the bedside speaker. */
  simulateEveningCheckIn() {
    this.setElderPhone('SILENT');
    this.log('SIMULATION', `Evening check-in: ${this.state.elderName} is not picking up. Routing via bedside speaker`, 'warn');
    const from = this.state.contacts[0] ? this.spoken(this.state.contacts[0]) : 'परिवार';
    return this.queuePage('शाम की दवाई ले ली? खाना खा लिया? मैं आठ बजे फ़ोन करूँगी।', from);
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
    const names = this.state.contacts.map((c) => this.spoken(c));
    return names.length > 1 ? `${names.slice(0, -1).join(', ')} या ${names.at(-1)}` : names[0] ?? 'परिवार';
  }

  private speak(key: SpeechKey, params: SpeechParams, text: string, kind: SpeechKind, interrupt = false): Speech {
    const speech: Speech = { id: randomUUID(), key, params, text, kind, interrupt, ts: Date.now() };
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
