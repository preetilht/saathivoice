import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseUtterance, normalize, levenshtein, type ParseContext } from './intentEngine.js';
import { SEED_CONTACTS } from './stateStore.js';
import type { Phase } from './types.js';

const ctx = (phase: Phase = 'IDLE', extra: Partial<ParseContext> = {}): ParseContext => ({
  phase,
  contacts: SEED_CONTACTS,
  hasDeliveredPage: false,
  sttEngine: 'tap-simulated',
  ...extra,
});

test('normalises Devanagari nukta and chandrabindu', () => {
  assert.equal(normalize('फ़ोन, हाँ!'), 'फोन हां');
  assert.equal(levenshtein('rahul', 'rahool'), 2);
});

test('Hinglish call → Rahul', () => {
  const t = parseUtterance('Rahul beta ko phone lagao', ctx());
  assert.equal(t.intent, 'CALL');
  assert.equal(t.match?.contactId, 'rahul');
  assert.ok(t.confidence >= 0.97);
});

test('Marathi postposition "la" → Preeti', () => {
  const t = parseUtterance('Preeti la phone kar', ctx());
  assert.equal(t.intent, 'CALL');
  assert.equal(t.match?.contactId, 'preeti');
});

test('Devanagari call', () => {
  const t = parseUtterance('बेटी को फ़ोन लगाओ', ctx());
  assert.equal(t.match?.contactId, 'preeti');
});

test('grandparent → granddaughter aliases', () => {
  for (const u of ['Poti ko phone lagao', 'पोती को फ़ोन लगाओ', 'natin ko call karo', 'naat la call kar', 'call my granddaughter', 'nati ko call karo']) {
    const t = parseUtterance(u, ctx());
    assert.equal(t.intent, 'CALL', u);
    assert.equal(t.match?.contactId, 'preeti', u);
  }
});

test('elder says beta / beti, not didi', () => {
  assert.equal(parseUtterance('beti ko phone lagao', ctx()).match?.contactId, 'preeti');
  assert.equal(parseUtterance('beta ko call karo', ctx()).match?.contactId, 'rahul');
  assert.equal(parseUtterance('chhota beta ko phone karo', ctx()).match?.contactId, 'rahul');
  assert.equal(parseUtterance('padosan ko bulao phone karke', ctx()).match?.contactId, 'sunita');
  assert.equal(parseUtterance('doctor sahab ko phone lagao', ctx()).match?.contactId, 'sharma');
});

test('fuzzy misrecognition still matches', () => {
  const t = parseUtterance('sunitha ko call karo', ctx());
  assert.equal(t.intent, 'CALL');
  assert.equal(t.match?.contactId, 'sunita');
});

test('SOS pre-empts every phase', () => {
  for (const phase of ['IDLE', 'CONFIRMING_CALL', 'IN_CALL', 'AWAITING_DISAMBIGUATION'] as Phase[]) {
    assert.equal(parseUtterance('Chakkar aa raha hai, madad', ctx(phase)).intent, 'SOS');
  }
  assert.equal(parseUtterance('main gir gayi', ctx()).intent, 'SOS');
  assert.equal(parseUtterance('मुझे चक्कर आ रहा है', ctx()).intent, 'SOS');
});

test('cancel only while confirming', () => {
  assert.equal(parseUtterance('Ruko', ctx('CONFIRMING_CALL')).intent, 'CANCEL');
  assert.equal(parseUtterance('नको', ctx('CONFIRMING_CALL')).intent, 'CANCEL');
  assert.equal(parseUtterance('Ruko', ctx('IDLE')).intent, 'UNKNOWN');
});

test('"dawai" acknowledges a page rather than calling the doctor', () => {
  assert.equal(parseUtterance('Thik hai, dawai kha lungi', ctx('IDLE', { hasDeliveredPage: true })).intent, 'ACK_PAGE');
  assert.equal(parseUtterance('Thik hai, dawai kha lungi', ctx('IDLE')).intent, 'SMALLTALK');
});

test('hang-up in call', () => {
  assert.equal(parseUtterance('Phone rakho', ctx('IN_CALL')).intent, 'HANGUP');
});

test('ambiguity when two contacts tie', () => {
  const contacts = [...SEED_CONTACTS, { id: 'rahul2', name: 'Rahul Mama', relation: 'Uncle', phone: '-', aliases: ['rahul'] }];
  const t = parseUtterance('rahul ko call karo', ctx('IDLE', { contacts }));
  assert.equal(t.intent, 'AMBIGUOUS');
  const pick = parseUtterance('doosra', ctx('AWAITING_DISAMBIGUATION', { contacts, candidateIds: t.candidates!.map((c) => c.contactId) }));
  assert.equal(pick.intent, 'SELECT_CANDIDATE');
});

test('unknown name with a call verb', () => {
  assert.equal(parseUtterance('Ramesh ko call karo', ctx()).intent, 'CALL_NO_MATCH');
});

test('Marathi: fused "ला", mulgi/lek, SOS, cancel, hang-up', () => {
  assert.equal(parseUtterance('मुलीला फोन लाव', ctx()).match?.contactId, 'preeti');
  assert.equal(parseUtterance('प्रीतीला फोन लावा', ctx()).match?.contactId, 'preeti');
  assert.equal(parseUtterance('Rahul la phone lav', ctx()).match?.contactId, 'rahul');
  assert.equal(parseUtterance('शेजारी सुनीताला फोन लाव', ctx()).match?.contactId, 'sunita');
  assert.equal(parseUtterance('चक्कर येतंय, मदत करा', ctx()).intent, 'SOS');
  assert.equal(parseUtterance('मी पडले', ctx()).intent, 'SOS');
  assert.equal(parseUtterance('थांबा', ctx('CONFIRMING_CALL')).intent, 'CANCEL');
  assert.equal(parseUtterance('फोन ठेवा', ctx('IN_CALL')).intent, 'HANGUP');
  assert.equal(parseUtterance('ठीक आहे, औषध घेते', ctx('IDLE', { hasDeliveredPage: true })).intent, 'ACK_PAGE');
});

test('Kannada: script + Latin, fused -ge, SOS, cancel, ack', () => {
  const daughter = parseUtterance('ಮಗಳಿಗೆ ಕರೆ ಮಾಡಿ', ctx());
  assert.equal(daughter.match?.contactId, 'preeti');
  assert.ok(daughter.confidence >= 0.95, `exact after ು restore, got ${daughter.confidence}`);
  assert.equal(parseUtterance('ಮಗನಿಗೆ ಕರೆ ಮಾಡಿ', ctx()).match?.contactId, 'rahul');
  assert.equal(parseUtterance('ಪ್ರೀತಿಗೆ ಫೋನ್ ಮಾಡಿ', ctx()).match?.contactId, 'preeti');
  assert.equal(parseUtterance('ರಾಹುಲ್‌ಗೆ ಕರೆ ಮಾಡು', ctx()).match?.contactId, 'rahul');
  assert.equal(parseUtterance('Rahulge phone maadi', ctx()).match?.contactId, 'rahul');
  assert.equal(parseUtterance('mommagalige call maadi', ctx()).match?.contactId, 'preeti');
  assert.equal(parseUtterance('ತಲೆ ಸುತ್ತುತ್ತಿದೆ, ಸಹಾಯ ಮಾಡಿ', ctx()).intent, 'SOS');
  assert.equal(parseUtterance('ನಾನು ಬಿದ್ದೆ', ctx()).intent, 'SOS');
  assert.equal(parseUtterance('ಬೇಡ', ctx('CONFIRMING_CALL')).intent, 'CANCEL');
  assert.equal(parseUtterance('ಫೋನ್ ಇಡು', ctx('IN_CALL')).intent, 'HANGUP');
  assert.equal(parseUtterance('ಸರಿ, ಮಾತ್ರೆ ತೆಗೆದುಕೊಳ್ಳುತ್ತೇನೆ', ctx('IDLE', { hasDeliveredPage: true })).intent, 'ACK_PAGE');
  assert.equal(parseUtterance('ಎರಡನೆಯವರು', ctx('AWAITING_DISAMBIGUATION', { candidateIds: ['preeti', 'rahul'] })).match?.contactId, 'rahul');
});

test('English', () => {
  assert.equal(parseUtterance('Call my daughter', ctx()).match?.contactId, 'preeti');
  assert.equal(parseUtterance('call my son', ctx()).match?.contactId, 'rahul');
  assert.equal(parseUtterance('I feel dizzy, help', ctx()).intent, 'SOS');
  assert.equal(parseUtterance('stop', ctx('CONFIRMING_CALL')).intent, 'CANCEL');
  assert.equal(parseUtterance('End call', ctx('IN_CALL')).intent, 'HANGUP');
});

test('no false SOS from neighbour words (पड़ोसी vs पडले)', () => {
  assert.notEqual(parseUtterance('पड़ोसी को फ़ोन लगाओ', ctx()).intent, 'SOS');
  assert.equal(parseUtterance('पड़ोसन को फ़ोन लगाओ', ctx()).match?.contactId, 'sunita');
});
