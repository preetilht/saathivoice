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
  const t = parseUtterance('Preeti didi la call kar', ctx());
  assert.equal(t.intent, 'CALL');
  assert.equal(t.match?.contactId, 'preeti');
});

test('Devanagari call', () => {
  const t = parseUtterance('दीदी को फ़ोन लगाओ', ctx());
  assert.equal(t.match?.contactId, 'preeti');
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
