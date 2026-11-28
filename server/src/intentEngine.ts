// Deterministic vernacular NLU for SaathiVoice.
//
// Accepts Hindi, Marathi and Hinglish in Latin or Devanagari script at the same time.
// No network, no model, no key. A typical parse takes well under 1 ms, which is what lets
// SOS pre-empt everything else with no added latency.

import { performance } from 'node:perf_hooks';
import { randomUUID } from 'node:crypto';
import type { Contact, ContactMatch, Intent, NluTrace, Phase, SttEngine } from './types.js';

// ---------------------------------------------------------------------------
// Lexicons
// ---------------------------------------------------------------------------

// Each list mixes Hindi, Marathi, Kannada and English. *_TOKENS match whole words (any script);
// *_INDIC are stems matched as substrings inside Devanagari/Kannada text, so inflections still hit.

/** Whole words. Long Latin ones (>= 6 chars) also match at edit distance 1 ("bachaao", "chakar"). */
const SOS_TOKENS = [
  'madad', 'bachao', 'bachaao', 'chakkar', 'sos', 'emergency', 'hospital', 'ambulance', 'dard', 'help',
  'madat', 'vachva', 'vachava', 'padlo', 'padle', 'padli', // Marathi
  'sahaya', 'sahaaya', 'kapadi', 'kaapaadi', 'bidde', 'novu', 'aspatre', // Kannada
  'dizzy', 'fell', 'fallen', 'pain', // English
];
const SOS_PHRASES = ['gir gaya', 'gir gayi', 'gir gaye', 'gir gai', 'gir padi', 'gir pada', 'gir gelo', 'gir geli', 'saans nahi', 'tale suttu', 'tale suttuttide'];
const SOS_INDIC = [
  'मदद', 'बचाओ', 'बचाव', 'चक्कर', 'गिर', 'दर्द', 'एम्बुलेंस', 'अस्पताल', 'इमरजेंसी',
  'मदत', 'वाचवा', 'पडलो', 'पडले', 'पडली', 'दुखत', // Marathi
  'ಸಹಾಯ', 'ಕಾಪಾಡಿ', 'ತಲೆ ಸುತ್ತು', 'ತಲೆಸುತ್ತು', 'ಬಿದ್ದ', 'ನೋವು', 'ಆಸ್ಪತ್ರೆ', 'ಆಂಬುಲೆನ್ಸ್', // Kannada
];

const CANCEL_TOKENS = [
  'ruko', 'ruk', 'rukiye', 'rukho', 'nahi', 'nahin', 'nai', 'cancel', 'band', 'mat',
  'thamba', 'thamb', 'naka', 'nako', // Marathi
  'beda', 'bedi', 'nillisi', 'nilsi', // Kannada
  'stop', 'no', 'wait', // English
];
const CANCEL_INDIC = ['नको', 'रुको', 'रुकिए', 'रुक', 'नहीं', 'नही', 'रद्द', 'बंद', 'थांब', 'ಬೇಡ', 'ನಿಲ್ಲಿಸಿ'];

const HANGUP_TOKENS = ['rakho', 'rakh', 'rakhdo', 'kaat', 'kato', 'katdo', 'cut', 'end', 'bye', 'band', 'hang', 'thevto', 'theva', 'thev', 'idu', 'ಇಡು', 'ಇಡಿ', 'ಕಟ್'];
const HANGUP_INDIC = ['रखो', 'रख', 'काटो', 'काट', 'बंद', 'ठेव'];

const ACK_TOKENS = [
  'thik', 'theek', 'thick', 'tik', 'haan', 'han', 'haa', 'ha', 'ok', 'okay', 'accha', 'achha', 'acha', 'samajh', 'samjhi', 'samjha', 'ji',
  'hoy', 'ho', 'bara', 'हो', // Marathi
  'sari', 'houdu', 'aaytu', 'ayitu', 'ಸರಿ', 'ಹೌದು', 'ಆಯ್ತು', 'ಆಯಿತು', // Kannada
  'yes', 'fine', 'sure', // English
];
const ACK_INDIC = ['ठीक', 'हां', 'अच्छा', 'होय', 'बरं', 'समझ'];

const CALL_VERBS = [
  'call', 'phone', 'fone', 'lagao', 'laga', 'lagaa', 'lagado', 'kar', 'karo', 'karna', 'karde', 'kardo', 'baat', 'milao', 'mila', 'dial', 'jodo',
  'lav', 'lava', 'lavaa', // Marathi
  'kare', 'maadi', 'madi', 'maadu', 'hachi', // Kannada
  'ring', // English
];
const CALL_VERBS_INDIC = ['फोन', 'कॉल', 'काल', 'लगाओ', 'लगा', 'लगादो', 'बात', 'मिलाओ', 'करो', 'कर', 'लाव', 'लावा', 'ಕರೆ', 'ಮಾಡಿ', 'ಮಾಡು', 'ಫೋನ್', 'ಕಾಲ್', 'ಹಚ್ಚಿ'];

/** Postpositions and filler stripped before contact lookup (ko/la/se/ki/ka, ge, my…). */
const STOP_WORDS = new Set([
  'ko', 'la', 'se', 'ki', 'ka', 'ke', 'na', 'ne', 'zara', 'jara', 'please', 'plz', 'mujhe', 'mera', 'meri', 'mere',
  'abhi', 'ek', 'toh', 'to', 'hai', 'he', 'do', 'dena', 'de', 'ji', 'aap', 'tum', 'saathi', 'sathi', 'jaldi', 're',
  'को', 'ला', 'से', 'की', 'का', 'के', 'ने', 'जरा', 'मुझे', 'मेरी', 'मेरा', 'मेरे', 'अभी', 'है', 'दो', 'जी', 'आप', 'साथी', 'जल्दी',
  'mala', 'aata', 'मला', 'आत्ता', 'माझ्या', // Marathi
  'ge', 'ige', 'ondu', 'swalpa', 'nanna', 'nanage', 'dayavittu', 'ಗೆ', 'ಒಂದು', 'ಸ್ವಲ್ಪ', 'ನನ್ನ', 'ದಯವಿಟ್ಟು', // Kannada
  'my', 'the', 'a', 'me', 'for', 'i', // English
  ...CALL_VERBS,
  ...CALL_VERBS_INDIC,
]);

const FIRST_WORDS = ['pehla', 'pehle', 'pahla', 'pahila', 'first', 'pehli', 'पहला', 'पहले', 'पहिला', 'modalu', 'modala', 'ಮೊದಲು', 'ಮೊದಲ', 'ಮೊದಲನೆಯವರು'];
const SECOND_WORDS = ['doosra', 'dusra', 'doosre', 'dusre', 'dusri', 'second', 'dusara', 'दूसरा', 'दूसरे', 'दुसरा', 'eradu', 'erado', 'ಎರಡು', 'ಎರಡನೇ', 'ಎರಡನೆಯವರು'];

/**
 * Case endings that fuse onto names: Kannada "ಪ್ರೀತಿಗೆ / Preetige" (to Preeti), Marathi "प्रीतीला / Preetila".
 * Longest first, so "ಮಗನಿಗೆ" (to son) loses "ನಿಗೆ" and does not turn into "ಮಗ" + leftovers.
 */
const FUSED_SUFFIXES = ['ನಿಗೆ', 'ಿಗೆ', 'ಗೆ', 'ला', 'ना', 'शी', 'nige', 'ige', 'ge', 'la', 'na'];

/** Generic kinship words never count as a distinctive name token on their own. */
const GENERIC_NAME_TOKENS = new Set(['dr', 'didi', 'beta', 'beti', 'bhaiya', 'ji', 'padosi', 'padosan', 'aunty', 'uncle', 'sahab']);

export const MATCH_THRESHOLD = 0.6;
const TIE_MARGIN = 0.05;

// ---------------------------------------------------------------------------
// Text normalisation
// ---------------------------------------------------------------------------

export function normalize(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/़/g, '') // drop nukta: फ़ → फ, ड़ → ड
    .replace(/ँ/g, 'ं') // chandrabindu → anusvara: हाँ → हां
    .replace(/[\u200B-\u200D\uFEFF]/g, '') // zero-width joiners (common in Kannada: ರಾಹುಲ್‌ಗೆ)
    .replace(/[.,!?;:'"`()\[\]{}\-–—_/\\|।॥]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(normalized: string): string[] {
  return normalized.length ? normalized.split(' ') : [];
}

/** Devanagari or Kannada script present. */
const INDIC = /[\u0900-\u097F\u0C80-\u0CFF]/;

/** Adds de-suffixed variants so fused case endings still find the contact. */
export function withSuffixVariants(tokens: string[]): string[] {
  const out = [...tokens];
  for (const t of tokens) {
    // Indic stems can be two code points (ಮಗ = "son"); Latin stems need three so "la"/"na" don't eat short words.
    const minStem = INDIC.test(t) ? 2 : 3;
    const suf = FUSED_SUFFIXES.find((x) => t.endsWith(x) && t.length - x.length >= minStem);
    if (!suf) continue;
    const stem = t.slice(0, -suf.length);
    out.push(stem);
    // Kannada nouns ending in ು swap it for ಿ before the dative: ಮಗಳು → ಮಗಳಿಗೆ, magalu → magalige.
    if (suf === 'ಿಗೆ') out.push(stem + 'ು');
    if (suf === 'ige') out.push(stem + 'u');
  }
  return out;
}

// ---------------------------------------------------------------------------
// Fuzzy matching
// ---------------------------------------------------------------------------

/** Classic two-row Levenshtein distance. O(n·m) time, O(min(n,m)) memory. */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  if (a.length < b.length) [a, b] = [b, a];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  let curr = new Array<number>(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[b.length];
}

/**
 * Similarity in [0,1], gated by an absolute edit budget so short words do not
 * fuzzy-match each other ("ka" vs "ma"). The budget grows with word length.
 */
export function tokenSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const len = Math.max(a.length, b.length);
  if (Math.min(a.length, b.length) < 3) return 0;
  const budget = len <= 4 ? 1 : len <= 7 ? 2 : 3;
  const d = levenshtein(a, b);
  if (d > budget) return 0;
  return 1 - d / len;
}

function hasToken(tokens: string[], lexicon: string[], fuzzyMinLen = Infinity): boolean {
  return tokens.some((t) =>
    lexicon.some((w) => t === w || (w.length >= fuzzyMinLen && t.length >= fuzzyMinLen - 1 && levenshtein(t, w) <= 1)),
  );
}

function hasIndic(normalized: string, stems: string[]): boolean {
  return INDIC.test(normalized) && stems.some((s) => normalized.includes(s));
}

function hasPhrase(normalized: string, phrases: string[]): boolean {
  const padded = ` ${normalized} `;
  return phrases.some((p) => padded.includes(` ${p} `));
}

// ---------------------------------------------------------------------------
// Contact lookup
// ---------------------------------------------------------------------------

interface MatchKey {
  contactId: string;
  alias: string;
  tokens: string[];
  weight: number;
}

/** Aliases, the display name, and each distinctive name token become match keys. */
function buildKeys(contacts: Contact[]): MatchKey[] {
  const keys: MatchKey[] = [];
  for (const c of contacts) {
    const seen = new Set<string>();
    const add = (raw: string, weight: number) => {
      const alias = normalize(raw);
      if (!alias || seen.has(alias)) return;
      seen.add(alias);
      keys.push({ contactId: c.id, alias, tokens: tokenize(alias), weight });
    };
    add(c.name, 1);
    c.aliases.forEach((a) => add(a, 1));
    tokenize(normalize(c.name))
      .filter((t) => t.length >= 4 && !GENERIC_NAME_TOKENS.has(t))
      .forEach((t) => add(t, 0.92));
  }
  return keys;
}

function containsSequence(haystack: string[], needle: string[]): boolean {
  outer: for (let i = 0; i + needle.length <= haystack.length; i++) {
    for (let j = 0; j < needle.length; j++) if (haystack[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

function scoreKey(key: MatchKey, content: string[]): number {
  if (!content.length) return 0;
  if (containsSequence(content, key.tokens)) {
    // Exact phrase. Multi-word aliases ("preeti didi") beat single words ("didi").
    return key.weight * (key.tokens.length > 1 ? 1 : 0.97);
  }
  // Fuzzy: every alias token is matched against its best content token.
  let total = 0;
  for (const at of key.tokens) {
    let best = 0;
    for (const ct of content) best = Math.max(best, tokenSimilarity(at, ct));
    total += best;
  }
  return key.weight * (total / key.tokens.length) * 0.9;
}

export function rankContacts(content: string[], contacts: Contact[]): ContactMatch[] {
  const bestByContact = new Map<string, ContactMatch>();
  for (const key of buildKeys(contacts)) {
    const score = scoreKey(key, content);
    const prev = bestByContact.get(key.contactId);
    if (score > 0 && (!prev || score > prev.score)) {
      bestByContact.set(key.contactId, { contactId: key.contactId, alias: key.alias, score: round(score) });
    }
  }
  return [...bestByContact.values()].sort((a, b) => b.score - a.score);
}

const round = (n: number) => Math.round(n * 1000) / 1000;

// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------

export interface ParseContext {
  phase: Phase;
  contacts: Contact[];
  candidateIds?: string[];
  hasDeliveredPage: boolean;
  sttEngine: SttEngine;
  sttMs?: number;
}

/**
 * Turns one utterance into an intent. The checks run in priority order:
 * SOS > hang-up (in a call) > cancel (while confirming) > disambiguation pick >
 * page acknowledgement > call intent > small talk.
 */
export function parseUtterance(utterance: string, ctx: ParseContext): NluTrace {
  const t0 = performance.now();
  const normalized = normalize(utterance);
  const tokens = tokenize(normalized);
  const contentTokens = tokens.filter((t) => !STOP_WORDS.has(t));
  const matchTokens = withSuffixVariants(contentTokens);

  const done = (intent: Intent, confidence: number, extra: Partial<NluTrace> = {}): NluTrace => ({
    id: randomUUID(),
    utterance,
    normalized,
    tokens,
    contentTokens,
    intent,
    confidence: round(confidence),
    sttEngine: ctx.sttEngine,
    sttMs: ctx.sttMs,
    nluEngine: 'offline-deterministic',
    nluMs: round(performance.now() - t0),
    phaseAtParse: ctx.phase,
    ts: Date.now(),
    ...extra,
  });

  // 1. SOS always wins, in every phase.
  const sosExact = tokens.some((t) => SOS_TOKENS.includes(t)) || hasPhrase(normalized, SOS_PHRASES) || hasIndic(normalized, SOS_INDIC);
  if (sosExact) return done('SOS', 0.99);
  if (hasToken(tokens, SOS_TOKENS, 6)) return done('SOS', 0.9);

  // 2. In a call, the only thing that matters is hanging up.
  if (ctx.phase === 'IN_CALL') {
    if (hasToken(tokens, HANGUP_TOKENS) || hasIndic(normalized, HANGUP_INDIC) || hasPhrase(normalized, ['end call'])) {
      return done('HANGUP', 0.95);
    }
    return done('UNKNOWN', 0);
  }

  // 3. Cancel guardrail while a call is pending.
  const pending = ctx.phase === 'CONFIRMING_CALL' || ctx.phase === 'AWAITING_DISAMBIGUATION';
  if (pending && (hasToken(tokens, CANCEL_TOKENS) || hasIndic(normalized, CANCEL_INDIC))) {
    return done('CANCEL', 0.97);
  }

  // 4. Disambiguation: "pehla" / "doosra", or a name among the candidates.
  if (ctx.phase === 'AWAITING_DISAMBIGUATION' && ctx.candidateIds?.length) {
    const ids = ctx.candidateIds;
    const pick = hasToken(tokens, FIRST_WORDS) ? ids[0] : hasToken(tokens, SECOND_WORDS) ? ids[1] : undefined;
    if (pick) return done('SELECT_CANDIDATE', 0.9, { match: { contactId: pick, alias: 'ordinal', score: 0.9 } });
    const ranked = rankContacts(matchTokens, ctx.contacts.filter((c) => ids.includes(c.id)));
    if (ranked[0] && ranked[0].score >= MATCH_THRESHOLD && (!ranked[1] || ranked[0].score - ranked[1].score >= TIE_MARGIN)) {
      return done('SELECT_CANDIDATE', ranked[0].score, { match: ranked[0], candidates: ranked });
    }
    return done('UNKNOWN', 0, { candidates: ranked });
  }

  const isAck = hasToken(tokens, ACK_TOKENS) || hasIndic(normalized, ACK_INDIC);

  // 5. "Haan" during the countdown means "connect now".
  if (ctx.phase === 'CONFIRMING_CALL') {
    return isAck ? done('CONFIRM', 0.9) : done('UNKNOWN', 0);
  }

  // 6. Acknowledging a caregiver page beats contact lookup ("thik hai, dawai kha lungi").
  if (ctx.hasDeliveredPage && isAck) return done('ACK_PAGE', 0.95);

  // 7. Call intent.
  const hasVerb = hasToken(tokens, CALL_VERBS) || hasIndic(normalized, CALL_VERBS_INDIC);
  const ranked = rankContacts(matchTokens, ctx.contacts);
  const top = ranked[0];
  // A bare name with no verb ("Rahul beta") is also a call, but only when the utterance is short.
  const directMention = !hasVerb && contentTokens.length <= 3 && !!top && top.score >= 0.9;

  if (hasVerb || directMention) {
    if (!top || top.score < MATCH_THRESHOLD) return done('CALL_NO_MATCH', 0.5, { candidates: ranked.slice(0, 3) });
    const runnerUp = ranked[1];
    if (runnerUp && runnerUp.score >= MATCH_THRESHOLD && top.score - runnerUp.score < TIE_MARGIN) {
      return done('AMBIGUOUS', top.score, { candidates: ranked.slice(0, 2) });
    }
    return done('CALL', top.score, { match: top, candidates: ranked.slice(0, 3) });
  }

  if (isAck) return done('SMALLTALK', 0.6);
  return done('UNKNOWN', 0, { candidates: ranked.slice(0, 3) });
}
