// Elder-screen language packs: Hindi, Marathi, Kannada, English.
//
// The server sends language-neutral speech ({ key, params }). Each elder device renders it here
// in its own language and script, so the TTS voice reads native script, not Romanised Hinglish.
// To add a language (Tamil, Bengali…), add one pack below and a BCP-47 code to LANGS.

import type { AppState, CareTask, Contact, Phase, Speech, SpeechKey, UiLang } from './types';

export type VoiceLang = 'hi-IN' | 'mr-IN' | 'kn-IN' | 'en-IN';

export const LANGS: Array<{ code: VoiceLang; ui: UiLang; label: string; english: string }> = [
  { code: 'hi-IN', ui: 'hi', label: 'हिन्दी', english: 'Hindi' },
  { code: 'mr-IN', ui: 'mr', label: 'मराठी', english: 'Marathi' },
  { code: 'kn-IN', ui: 'kn', label: 'ಕನ್ನಡ', english: 'Kannada' },
  { code: 'en-IN', ui: 'en', label: 'English', english: 'English' },
];

export const uiLangOf = (code: VoiceLang): UiLang => LANGS.find((l) => l.code === code)?.ui ?? 'hi';

type Names = (ids: string[]) => string[];
type SpeechFn = (p: { name: string; names: string[]; who: string; text: string }) => string;

export interface Pack {
  phase: Record<Phase, { title: string; sub: string }>;
  speech: Record<SpeechKey, SpeechFn>;
  or: string;
  ui: {
    handsFreeOn: string;
    handsFreePaused: string;
    handsFreeReconnecting: string;
    handsFreeSetup: string;
    orbSetup: string;
    orbSpeaking: string;
    orbListening: string;
    orbReady: string;
    captionLabel: string;
    captionReady: string;
    captionWelcome: string;
    youSaid: string;
    calling: (name: string) => string;
    seconds: string;
    listenFirst: string;
    cancel: string;
    first: string;
    second: string;
    endCall: string;
    sosTitle: string;
    sosSeen: (who: string) => string;
    sosNotifying: (caretaker: string) => string;
    messageFrom: (who: string) => string;
    ack: string;
    sos: string;
    chips: string;
    language: string;
    searchLanguage: string;
    wisprIdle: string;
    wisprRecording: string;
    wisprBusy: string;
    tooShort: string;
    nothingHeard: string;
  };
  /** Sample utterances for the no-mic demo chips, in this language. */
  samples: Array<{ text: string; hint: string }>;
}

const hi: Pack = {
  phase: {
    IDLE: { title: 'नमस्ते', sub: 'बोलिए: "बेटी को फ़ोन लगाओ"' },
    CONFIRMING_CALL: { title: 'फ़ोन लगा रही हूँ…', sub: 'रोकना हो तो "रुको" बोलिए' },
    AWAITING_DISAMBIGUATION: { title: 'किसे फ़ोन लगाऊँ?', sub: 'पहला या दूसरा?' },
    IN_CALL: { title: 'बात हो रही है', sub: 'फ़ोन रखना हो तो "फ़ोन रखो" बोलिए' },
    SOS_ACTIVE: { title: 'मदद आ रही है', sub: 'घबराइए मत, घर वालों को खबर कर दी है' },
  },
  or: 'या',
  speech: {
    CALL_CONFIRM: ({ name }) => `${name} को फ़ोन लगा रही हूँ। रोकना हो तो "रुको" बोलिए।`,
    CALL_CONNECTED: ({ name }) => `${name} से बात हो रही है। फ़ोन रखना हो तो "फ़ोन रखो" बोलिए।`,
    CALL_CANCELLED: () => 'ठीक है, फ़ोन नहीं लगाया।',
    CALL_ENDED: () => 'ठीक है, फ़ोन रख दिया।',
    DISAMBIGUATE: ({ names: [a, b] }) => `किसे फ़ोन लगाऊँ? पहला, ${a}। या दूसरा, ${b}?`,
    DISAMBIG_RETRY: () => 'पहला या दूसरा? या रोकने के लिए "रुको" बोलिए।',
    NO_MATCH: ({ name }) => `माफ़ कीजिए, यह नाम नहीं मिला। आप ${name} को फ़ोन लगा सकते हैं।`,
    UNKNOWN: ({ name }) => `माफ़ कीजिए, समझ नहीं आया। ऐसे बोलिए: ${name} को फ़ोन लगाओ।`,
    SMALLTALK: () => 'जी, मैं यहीं हूँ।',
    SOS: ({ who, name }) => `घबराइए मत। मैं अभी ${who} और ${name} को खबर कर रही हूँ। मदद आ रही है।`,
    SOS_ACK_CARETAKER: ({ who }) => `${who} आपके पास आ रही हैं। घबराइए मत, आप अकेले नहीं हैं।`,
    SOS_ACK_CAREGIVER: ({ name }) => `${name} ने आपका संदेश देख लिया है। वो अभी आपको फ़ोन कर रहे हैं। आप अकेले नहीं हैं।`,
    PAGE: ({ name, text }) => `${name} का संदेश: ${text}। जवाब देने के लिए "ठीक है" बोलिए।`,
    PAGE_ACK: () => 'ठीक है, मैंने बता दिया।',
  },
  ui: {
    handsFreeOn: 'हमेशा सुन रही हूँ',
    handsFreePaused: 'बोलते समय सुनना रुका है',
    handsFreeReconnecting: 'माइक फिर से जुड़ रहा है…',
    handsFreeSetup: 'एक बार दबाने पर साथी हमेशा सुनती रहेगी',
    orbSetup: 'एक बार दबाइए',
    orbSpeaking: 'बोल रही हूँ…',
    orbListening: 'सुन रही हूँ…',
    orbReady: 'तैयार',
    captionLabel: 'साथी बोल रही है',
    captionReady: 'नमस्ते! मैं सुन रही हूँ। बस बोलिए, जैसे "बेटी को फ़ोन लगाओ"।',
    captionWelcome: 'नमस्ते! मैं आपकी साथी हूँ।',
    youSaid: 'आपने कहा',
    calling: (n) => `${n} को फ़ोन`,
    seconds: 'सेकंड',
    listenFirst: 'पहले पूरी बात सुन लीजिए',
    cancel: 'रुको',
    first: 'पहला',
    second: 'दूसरा',
    endCall: 'फ़ोन रखो',
    sosTitle: 'मदद के लिए खबर भेज दी है',
    sosSeen: (w) => `${w} ने देख लिया है`,
    sosNotifying: (c) => `${c} और घर वालों को बताया जा रहा है…`,
    messageFrom: (w) => `${w} का संदेश`,
    ack: 'ठीक है',
    sos: 'मदद (SOS)',
    chips: 'बोलकर देखिए (बिना माइक के टैप करें) · Sample commands',
    language: 'भाषा',
    searchLanguage: 'भाषा खोजें…',
    wisprIdle: 'दबाइए और बोलिए (Wispr Flow)',
    wisprRecording: 'बोलिए… फिर छोड़िए',
    wisprBusy: 'समझ रही हूँ…',
    tooShort: 'बहुत छोटा था। बटन दबाए रखिए और बोलिए।',
    nothingHeard: '(कुछ सुनाई नहीं दिया)',
  },
  samples: [
    { text: 'Rahul beta ko phone lagao', hint: 'Starts the 5 s confirmation' },
    { text: 'Ruko', hint: 'Cancels the countdown' },
    { text: 'बेटी को फ़ोन लगाओ', hint: 'Devanagari (what Chrome hi-IN returns)' },
    { text: 'Poti ko phone lagao', hint: 'Grandparent → granddaughter' },
    { text: 'Chakkar aa raha hai, madad', hint: 'Instant SOS' },
    { text: 'Thik hai, dawai kha lunga', hint: 'Acknowledges a family message' },
    { text: 'Phone rakho', hint: 'Hangs up a call' },
  ],
};

const mr: Pack = {
  phase: {
    IDLE: { title: 'नमस्कार', sub: 'म्हणा: "मुलीला फोन लाव"' },
    CONFIRMING_CALL: { title: 'फोन लावते आहे…', sub: 'थांबवायचे असेल तर "थांबा" म्हणा' },
    AWAITING_DISAMBIGUATION: { title: 'कोणाला फोन लावू?', sub: 'पहिला की दुसरा?' },
    IN_CALL: { title: 'बोलणं सुरू आहे', sub: 'फोन ठेवायचा असेल तर "फोन ठेवा" म्हणा' },
    SOS_ACTIVE: { title: 'मदत येत आहे', sub: 'घाबरू नका, घरच्यांना कळवलं आहे' },
  },
  or: 'किंवा',
  speech: {
    CALL_CONFIRM: ({ name }) => `${name} ला फोन लावते आहे. थांबवायचे असेल तर "थांबा" म्हणा.`,
    CALL_CONNECTED: ({ name }) => `${name} शी बोलणं सुरू आहे. फोन ठेवायचा असेल तर "फोन ठेवा" म्हणा.`,
    CALL_CANCELLED: () => 'ठीक आहे, फोन लावला नाही.',
    CALL_ENDED: () => 'ठीक आहे, फोन ठेवला.',
    DISAMBIGUATE: ({ names: [a, b] }) => `कोणाला फोन लावू? पहिला, ${a}. की दुसरा, ${b}?`,
    DISAMBIG_RETRY: () => 'पहिला की दुसरा? किंवा थांबवण्यासाठी "थांबा" म्हणा.',
    NO_MATCH: ({ name }) => `माफ करा, हे नाव सापडलं नाही. तुम्ही ${name} यांना फोन लावू शकता.`,
    UNKNOWN: () => 'माफ करा, समजलं नाही. असं म्हणा: "मुलीला फोन लाव".',
    SMALLTALK: () => 'हो, मी इथेच आहे.',
    SOS: ({ who, name }) => `घाबरू नका. मी आत्ता ${who} आणि ${name} यांना कळवते आहे. मदत येत आहे.`,
    SOS_ACK_CARETAKER: ({ who }) => `${who} तुमच्याकडे येत आहेत. घाबरू नका, तुम्ही एकटे नाही.`,
    SOS_ACK_CAREGIVER: ({ name }) => `${name} यांनी तुमचा संदेश पाहिला आहे. ते आत्ता तुम्हाला फोन करत आहेत. तुम्ही एकटे नाही.`,
    PAGE: ({ name, text }) => `${name} यांचा संदेश: ${text}. उत्तर देण्यासाठी "ठीक आहे" म्हणा.`,
    PAGE_ACK: () => 'ठीक आहे, मी कळवलं.',
  },
  ui: {
    handsFreeOn: 'सतत ऐकते आहे',
    handsFreePaused: 'बोलताना ऐकणं थांबलं आहे',
    handsFreeReconnecting: 'माइक पुन्हा जोडत आहे…',
    handsFreeSetup: 'एकदा दाबल्यावर साथी सतत ऐकत राहील',
    orbSetup: 'एकदा दाबा',
    orbSpeaking: 'बोलते आहे…',
    orbListening: 'ऐकते आहे…',
    orbReady: 'तयार',
    captionLabel: 'साथी बोलते आहे',
    captionReady: 'नमस्कार! मी ऐकते आहे. फक्त म्हणा, जसं "मुलीला फोन लाव".',
    captionWelcome: 'नमस्कार! मी तुमची साथी आहे.',
    youSaid: 'तुम्ही म्हणालात',
    calling: (n) => `${n} ला फोन`,
    seconds: 'सेकंद',
    listenFirst: 'आधी पूर्ण ऐकून घ्या',
    cancel: 'थांबा',
    first: 'पहिला',
    second: 'दुसरा',
    endCall: 'फोन ठेवा',
    sosTitle: 'मदतीसाठी कळवलं आहे',
    sosSeen: (w) => `${w} यांनी पाहिलं आहे`,
    sosNotifying: (c) => `${c} आणि घरच्यांना कळवत आहे…`,
    messageFrom: (w) => `${w} यांचा संदेश`,
    ack: 'ठीक आहे',
    sos: 'मदत (SOS)',
    chips: 'बोलून पाहा (माइकशिवाय टॅप करा) · Sample commands',
    language: 'भाषा',
    searchLanguage: 'भाषा शोधा…',
    wisprIdle: 'दाबा आणि बोला (Wispr Flow)',
    wisprRecording: 'बोला… मग सोडा',
    wisprBusy: 'समजून घेते आहे…',
    tooShort: 'खूप लहान होतं. बटण दाबून ठेवा आणि बोला.',
    nothingHeard: '(काही ऐकू आलं नाही)',
  },
  samples: [
    { text: 'मुलीला फोन लाव', hint: 'Call daughter (fused "ला")' },
    { text: 'Rahul la phone lav', hint: 'Starts the 5 s confirmation' },
    { text: 'थांबा', hint: 'Cancels the countdown' },
    { text: 'चक्कर येतंय, मदत करा', hint: 'Instant SOS' },
    { text: 'ठीक आहे, औषध घेतो', hint: 'Acknowledges a family message' },
    { text: 'फोन ठेवा', hint: 'Hangs up a call' },
  ],
};

const kn: Pack = {
  phase: {
    IDLE: { title: 'ನಮಸ್ಕಾರ', sub: 'ಹೇಳಿ: "ಮಗಳಿಗೆ ಕರೆ ಮಾಡಿ"' },
    CONFIRMING_CALL: { title: 'ಕರೆ ಮಾಡುತ್ತಿದ್ದೇನೆ…', sub: 'ನಿಲ್ಲಿಸಲು "ಬೇಡ" ಎನ್ನಿ' },
    AWAITING_DISAMBIGUATION: { title: 'ಯಾರಿಗೆ ಕರೆ ಮಾಡಲಿ?', sub: 'ಮೊದಲನೆಯವರೋ ಎರಡನೆಯವರೋ?' },
    IN_CALL: { title: 'ಮಾತನಾಡುತ್ತಿದ್ದೀರಿ', sub: 'ಕರೆ ಮುಗಿಸಲು "ಫೋನ್ ಇಡು" ಎನ್ನಿ' },
    SOS_ACTIVE: { title: 'ಸಹಾಯ ಬರುತ್ತಿದೆ', sub: 'ಗಾಬರಿ ಆಗಬೇಡಿ, ಮನೆಯವರಿಗೆ ತಿಳಿಸಲಾಗಿದೆ' },
  },
  or: 'ಅಥವಾ',
  speech: {
    // Names are kept outside case endings ("Preeti — calling") so any name reads naturally.
    CALL_CONFIRM: ({ name }) => `${name}, ಕರೆ ಮಾಡುತ್ತಿದ್ದೇನೆ. ನಿಲ್ಲಿಸಲು "ಬೇಡ" ಎನ್ನಿ.`,
    CALL_CONNECTED: ({ name }) => `${name} ಜೊತೆ ಮಾತನಾಡುತ್ತಿದ್ದೀರಿ. ಕರೆ ಮುಗಿಸಲು "ಫೋನ್ ಇಡು" ಎನ್ನಿ.`,
    CALL_CANCELLED: () => 'ಸರಿ, ಕರೆ ಮಾಡಲಿಲ್ಲ.',
    CALL_ENDED: () => 'ಸರಿ, ಕರೆ ಮುಗಿಯಿತು.',
    DISAMBIGUATE: ({ names: [a, b] }) => `ಯಾರಿಗೆ ಕರೆ ಮಾಡಲಿ? ಮೊದಲನೆಯವರು, ${a}. ಅಥವಾ ಎರಡನೆಯವರು, ${b}?`,
    DISAMBIG_RETRY: () => 'ಮೊದಲನೆಯವರೋ ಎರಡನೆಯವರೋ? ಅಥವಾ ನಿಲ್ಲಿಸಲು "ಬೇಡ" ಎನ್ನಿ.',
    NO_MATCH: ({ name }) => `ಕ್ಷಮಿಸಿ, ಈ ಹೆಸರು ಸಿಗಲಿಲ್ಲ. ನೀವು ಇವರಿಗೆ ಕರೆ ಮಾಡಬಹುದು: ${name}.`,
    UNKNOWN: () => 'ಕ್ಷಮಿಸಿ, ಅರ್ಥವಾಗಲಿಲ್ಲ. ಹೀಗೆ ಹೇಳಿ: "ಮಗಳಿಗೆ ಕರೆ ಮಾಡಿ".',
    SMALLTALK: () => 'ಹೌದು, ನಾನು ಇಲ್ಲೇ ಇದ್ದೇನೆ.',
    SOS: ({ who, name }) => `ಗಾಬರಿ ಆಗಬೇಡಿ. ನಾನು ಈಗಲೇ ${who} ಮತ್ತು ${name} ಅವರಿಗೆ ತಿಳಿಸುತ್ತಿದ್ದೇನೆ. ಸಹಾಯ ಬರುತ್ತಿದೆ.`,
    SOS_ACK_CARETAKER: ({ who }) => `${who} ನಿಮ್ಮ ಬಳಿ ಬರುತ್ತಿದ್ದಾರೆ. ಗಾಬರಿ ಆಗಬೇಡಿ, ನೀವು ಒಬ್ಬರೇ ಇಲ್ಲ.`,
    SOS_ACK_CAREGIVER: ({ name }) => `${name} ನಿಮ್ಮ ಸಂದೇಶ ನೋಡಿದ್ದಾರೆ. ಈಗಲೇ ನಿಮಗೆ ಕರೆ ಮಾಡುತ್ತಿದ್ದಾರೆ. ನೀವು ಒಬ್ಬರೇ ಇಲ್ಲ.`,
    PAGE: ({ name, text }) => `${name} ಅವರ ಸಂದೇಶ: ${text}. ಉತ್ತರಿಸಲು "ಸರಿ" ಎನ್ನಿ.`,
    PAGE_ACK: () => 'ಸರಿ, ನಾನು ತಿಳಿಸಿದೆ.',
  },
  ui: {
    handsFreeOn: 'ಯಾವಾಗಲೂ ಕೇಳುತ್ತಿದ್ದೇನೆ',
    handsFreePaused: 'ಮಾತನಾಡುವಾಗ ಕೇಳುವುದು ನಿಂತಿದೆ',
    handsFreeReconnecting: 'ಮೈಕ್ ಮತ್ತೆ ಸಂಪರ್ಕವಾಗುತ್ತಿದೆ…',
    handsFreeSetup: 'ಒಮ್ಮೆ ಒತ್ತಿದರೆ ಸಾಥಿ ಯಾವಾಗಲೂ ಕೇಳುತ್ತಿರುತ್ತಾಳೆ',
    orbSetup: 'ಒಮ್ಮೆ ಒತ್ತಿ',
    orbSpeaking: 'ಮಾತನಾಡುತ್ತಿದ್ದೇನೆ…',
    orbListening: 'ಕೇಳುತ್ತಿದ್ದೇನೆ…',
    orbReady: 'ಸಿದ್ಧ',
    captionLabel: 'ಸಾಥಿ ಹೇಳುತ್ತಿದ್ದಾಳೆ',
    captionReady: 'ನಮಸ್ಕಾರ! ನಾನು ಕೇಳುತ್ತಿದ್ದೇನೆ. ಸುಮ್ಮನೆ ಹೇಳಿ, ಉದಾ: "ಮಗಳಿಗೆ ಕರೆ ಮಾಡಿ".',
    captionWelcome: 'ನಮಸ್ಕಾರ! ನಾನು ನಿಮ್ಮ ಸಾಥಿ.',
    youSaid: 'ನೀವು ಹೇಳಿದ್ದು',
    calling: (n) => `${n} — ಕರೆ`,
    seconds: 'ಸೆಕೆಂಡು',
    listenFirst: 'ಮೊದಲು ಪೂರ್ತಿ ಕೇಳಿ',
    cancel: 'ಬೇಡ',
    first: 'ಮೊದಲನೆಯವರು',
    second: 'ಎರಡನೆಯವರು',
    endCall: 'ಫೋನ್ ಇಡು',
    sosTitle: 'ಸಹಾಯಕ್ಕಾಗಿ ತಿಳಿಸಲಾಗಿದೆ',
    sosSeen: (w) => `${w} ನೋಡಿದ್ದಾರೆ`,
    sosNotifying: (c) => `${c} ಮತ್ತು ಮನೆಯವರಿಗೆ ತಿಳಿಸಲಾಗುತ್ತಿದೆ…`,
    messageFrom: (w) => `${w} ಅವರ ಸಂದೇಶ`,
    ack: 'ಸರಿ',
    sos: 'ಸಹಾಯ (SOS)',
    chips: 'ಹೇಳಿ ನೋಡಿ (ಮೈಕ್ ಇಲ್ಲದೆ ಟ್ಯಾಪ್ ಮಾಡಿ) · Sample commands',
    language: 'ಭಾಷೆ',
    searchLanguage: 'ಭಾಷೆ ಹುಡುಕಿ…',
    wisprIdle: 'ಒತ್ತಿ ಹಿಡಿದು ಮಾತನಾಡಿ (Wispr Flow)',
    wisprRecording: 'ಮಾತನಾಡಿ… ನಂತರ ಬಿಡಿ',
    wisprBusy: 'ಅರ್ಥ ಮಾಡಿಕೊಳ್ಳುತ್ತಿದ್ದೇನೆ…',
    tooShort: 'ತುಂಬಾ ಚಿಕ್ಕದಾಗಿತ್ತು. ಬಟನ್ ಒತ್ತಿ ಹಿಡಿದು ಮಾತನಾಡಿ.',
    nothingHeard: '(ಏನೂ ಕೇಳಿಸಲಿಲ್ಲ)',
  },
  samples: [
    { text: 'ಮಗಳಿಗೆ ಕರೆ ಮಾಡಿ', hint: 'Call daughter (fused "-ಗೆ")' },
    { text: 'Rahulge phone maadi', hint: 'Starts the 5 s confirmation' },
    { text: 'ಬೇಡ', hint: 'Cancels the countdown' },
    { text: 'ತಲೆ ಸುತ್ತುತ್ತಿದೆ, ಸಹಾಯ ಮಾಡಿ', hint: 'Instant SOS (dizzy, help)' },
    { text: 'ಸರಿ, ಮಾತ್ರೆ ತೆಗೆದುಕೊಳ್ಳುತ್ತೇನೆ', hint: 'Acknowledges a family message' },
    { text: 'ಫೋನ್ ಇಡು', hint: 'Hangs up a call' },
  ],
};

const en: Pack = {
  phase: {
    IDLE: { title: 'Namaste', sub: 'Say: "Call my daughter"' },
    CONFIRMING_CALL: { title: 'Calling…', sub: 'Say "stop" to cancel' },
    AWAITING_DISAMBIGUATION: { title: 'Whom should I call?', sub: 'First or second?' },
    IN_CALL: { title: 'On a call', sub: 'Say "end call" to hang up' },
    SOS_ACTIVE: { title: 'Help is coming', sub: "Don't worry, your family has been told" },
  },
  or: 'or',
  speech: {
    CALL_CONFIRM: ({ name }) => `Calling ${name}. Say "stop" to cancel.`,
    CALL_CONNECTED: ({ name }) => `You are talking to ${name}. Say "end call" to hang up.`,
    CALL_CANCELLED: () => 'Okay, I did not call.',
    CALL_ENDED: () => 'Okay, the call has ended.',
    DISAMBIGUATE: ({ names: [a, b] }) => `Whom should I call? First, ${a}. Or second, ${b}?`,
    DISAMBIG_RETRY: () => 'First or second? Or say "stop".',
    NO_MATCH: ({ name }) => `Sorry, I couldn't find that name. You can call ${name}.`,
    UNKNOWN: ({ name }) => `Sorry, I didn't understand. You can say: call ${name}.`,
    SMALLTALK: () => 'Yes, I am right here.',
    SOS: ({ who, name }) => `Don't worry. I am alerting ${who} and ${name} right now. Help is coming.`,
    SOS_ACK_CARETAKER: ({ who }) => `${who} is coming to you. Don't worry, you are not alone.`,
    SOS_ACK_CAREGIVER: ({ name }) => `${name} has seen your alert and is calling you now. You are not alone.`,
    PAGE: ({ name, text }) => `Message from ${name}: ${text}. Say "okay" to reply.`,
    PAGE_ACK: () => 'Okay, I have told them.',
  },
  ui: {
    handsFreeOn: 'Hands-free · always listening',
    handsFreePaused: 'Listening paused while Saathi speaks',
    handsFreeReconnecting: 'Reconnecting mic…',
    handsFreeSetup: 'Tap once and Saathi keeps listening, hands-free',
    orbSetup: 'Tap once (setup)',
    orbSpeaking: 'Speaking…',
    orbListening: 'Listening…',
    orbReady: 'Ready',
    captionLabel: 'Saathi is saying',
    captionReady: 'Namaste! I am listening. Just say, for example, "Call my daughter".',
    captionWelcome: 'Namaste! I am your Saathi.',
    youSaid: 'You said',
    calling: (n) => `Calling ${n}`,
    seconds: 'seconds',
    listenFirst: 'Listen to the full message first',
    cancel: 'Stop',
    first: 'First',
    second: 'Second',
    endCall: 'End call',
    sosTitle: 'Help has been alerted',
    sosSeen: (w) => `${w} has seen it`,
    sosNotifying: (c) => `Alerting ${c} and your family…`,
    messageFrom: (w) => `Message from ${w}`,
    ack: 'Okay',
    sos: 'Help (SOS)',
    chips: 'Sample voice commands (tap to simulate speech)',
    language: 'Language',
    searchLanguage: 'Search languages…',
    wisprIdle: 'Hold and speak (Wispr Flow)',
    wisprRecording: 'Speak… then release',
    wisprBusy: 'Understanding…',
    tooShort: 'Too short. Hold the button while you speak.',
    nothingHeard: '(nothing heard)',
  },
  samples: [
    { text: 'Call my daughter', hint: 'Starts the 5 s confirmation' },
    { text: 'Stop', hint: 'Cancels the countdown' },
    { text: 'Call Rahul', hint: 'Call by name' },
    { text: 'I feel dizzy, help', hint: 'Instant SOS' },
    { text: 'Okay, I took my medicine', hint: 'Acknowledges a family message' },
    { text: 'End call', hint: 'Hangs up a call' },
  ],
};

export const PACKS: Record<UiLang, Pack> = { hi, mr, kn, en };

/** How a contact's name is said in this language: per-language name, then the Devanagari name (hi/mr), then the display name. */
export function spokenName(c: Contact | undefined, lang: UiLang): string {
  if (!c) return '';
  return c.spokenBy?.[lang] ?? (lang === 'hi' || lang === 'mr' ? c.spoken : undefined) ?? c.name;
}

/** Renders a server speech in the device's language. Falls back to the server's Hindi text for unknown keys. */
export function renderSpeech(speech: Speech, lang: UiLang, state: Pick<AppState, 'contacts'>): string {
  const pack = PACKS[lang];
  const fn = speech.key ? pack.speech[speech.key] : undefined;
  if (!fn) return speech.text;
  const byId = (id?: string) => state.contacts.find((c) => c.id === id);
  const names: Names = (ids) => ids.map((id) => spokenName(byId(id), lang)).filter(Boolean);
  const p = speech.params ?? {};
  const list = names(p.contactIds ?? []);
  const joined = list.length > 1 ? `${list.slice(0, -1).join(', ')} ${pack.or} ${list.at(-1)}` : list[0] ?? '';
  const contactName = p.contactId ? spokenName(byId(p.contactId), lang) : '';
  const name = speech.key === 'NO_MATCH' ? joined : contactName || p.who || '';
  return fn({ name, names: list, who: p.who ?? '', text: p.text ?? '' });
}

// ---------------------------------------------------------------------------
// Family presets and caretaker reminders follow the elder device's language,
// so a Kannada-speaking elder never hears a Hindi message read by a Kannada voice.
// ---------------------------------------------------------------------------

export const FAMILY_PRESETS: Record<UiLang, string[]> = {
  hi: [
    'अपना फ़ोन साइलेंट से हटा दीजिए, मैं पाँच मिनट में फ़ोन करती हूँ।',
    'सुबह की दवाई ले लीजिए।',
    'खाना खा लिया? मैं शाम को आऊँगी।',
    'पानी पीते रहिए, आज गर्मी बहुत है।',
  ],
  mr: [
    'तुमचा फोन सायलेंटवरून काढा, मी पाच मिनिटांत फोन करते.',
    'सकाळचं औषध घ्या.',
    'जेवण झालं का? मी संध्याकाळी येते.',
    'पाणी पीत राहा, आज खूप ऊन आहे.',
  ],
  kn: [
    'ದಯವಿಟ್ಟು ಫೋನ್ ಸೈಲೆಂಟ್‌ನಿಂದ ತೆಗೆಯಿರಿ, ನಾನು ಐದು ನಿಮಿಷದಲ್ಲಿ ಕರೆ ಮಾಡುತ್ತೇನೆ.',
    'ಬೆಳಗಿನ ಮಾತ್ರೆ ತೆಗೆದುಕೊಳ್ಳಿ.',
    'ಊಟ ಆಯ್ತಾ? ನಾನು ಸಂಜೆ ಬರುತ್ತೇನೆ.',
    'ನೀರು ಕುಡಿಯುತ್ತಿರಿ, ಇಂದು ತುಂಬಾ ಬಿಸಿಲು ಇದೆ.',
  ],
  en: [
    'Please take your phone off silent, I will call you in five minutes.',
    'Please take your morning medicine.',
    'Have you eaten? I will come in the evening.',
    'Keep drinking water, it is very hot today.',
  ],
};

const REMINDER: Record<UiLang, (task: string) => string> = {
  hi: (x) => `${x} का समय हो गया है।`,
  mr: (x) => `${x}ची वेळ झाली आहे.`, // task names are stored in the oblique form: "सकाळच्या औषधा" + "ची"
  kn: (x) => `${x} ಸಮಯ ಆಯಿತು.`,
  en: (x) => `It's time for ${x}.`,
};

export function reminderText(task: Pick<CareTask, 'spoken' | 'spokenBy' | 'label'>, lang: UiLang): string {
  const name = task.spokenBy?.[lang] ?? (lang === 'hi' ? task.spoken : undefined) ?? task.label;
  return REMINDER[lang](name);
}

export const LANG_LABEL: Record<UiLang, string> = { hi: 'हिन्दी', mr: 'मराठी', kn: 'ಕನ್ನಡ', en: 'English' };

// ---------------------------------------------------------------------------
// Language picker options. Live languages first; the rest are visible roadmap.
// ---------------------------------------------------------------------------
export const LANGUAGE_OPTIONS: Array<{ value: VoiceLang | `soon-${string}`; label: string; hint: string; keywords: string[]; disabled?: boolean; badge?: string }> = [
  { value: 'hi-IN', label: 'हिन्दी', hint: 'Hindi', keywords: ['hi', 'hindi', 'hindustani'] },
  { value: 'mr-IN', label: 'मराठी', hint: 'Marathi', keywords: ['mr', 'marathi', 'maharashtra'] },
  { value: 'kn-IN', label: 'ಕನ್ನಡ', hint: 'Kannada', keywords: ['kn', 'kannada', 'karnataka'] },
  { value: 'en-IN', label: 'English', hint: 'English (India)', keywords: ['en', 'english', 'angrezi'] },
  ...(
    [
      ['ta', 'தமிழ்', 'Tamil'],
      ['te', 'తెలుగు', 'Telugu'],
      ['bn', 'বাংলা', 'Bengali'],
      ['gu', 'ગુજરાતી', 'Gujarati'],
      ['pa', 'ਪੰਜਾਬੀ', 'Punjabi'],
      ['ml', 'മലയാളം', 'Malayalam'],
      ['or', 'ଓଡ଼ିଆ', 'Odia'],
    ] as const
  ).map(([code, label, hint]) => ({ value: `soon-${code}` as const, label, hint, keywords: [code, hint.toLowerCase()], disabled: true, badge: 'Soon' })),
];
