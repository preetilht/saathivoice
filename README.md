# SaathiVoice 🙏 — a voice-first companion for elders living alone

> **▶ Run:** `docker compose up --build`, then open **http://localhost:5173**. No API keys needed.
>
> **India Runs on Voice** hackathon · Theme: *Everyday access for all*

## Why this exists

My grandfather passed away last year. In his last years, nerve problems took the movement in his fingers, and he
couldn't press the keys on his phone anymore, to call us or even to pick up when we called.
He kept asking me the same thing: *"Why can't I just press the buttons and call when I want? I miss everyone."*
I couldn't talk to him in his last days. His question has stayed with me ever since. SaathiVoice is my answer to it.

Millions of Indian seniors (75–90+) live with nerve degeneration, tremors, arthritis or stroke recovery.
Today, calling family is a *tapping* task. SaathiVoice turns it into a *speaking* task:

* **Zero dexterity:** nothing to press, swipe or find. "Poti ko phone lagao" is the whole interface.
* **Zero buttons:** a caregiver taps once during setup. After that, the bedside device listens hands-free, re-arms after every reply and survives reloads.
* **Zero screen required:** every step is spoken back in Hindi or Marathi, with a large caption for anyone who can read it.

It speaks **Hindi, Marathi and Hinglish** ("Rahul beta ko phone lagao", "Chakkar aa raha hai, madad").
It calls family with a 5-second spoken safety countdown, raises an **instant SOS**, and lets caregivers
**page the bedside speaker** when the elder's own phone is on silent.

---

## ⚡ One command, zero keys

```bash
docker compose up --build        # Compose v2
# or
docker-compose up --build        # Compose v1
```

Open **http://localhost:5173**. That's it. No `.env` and no API keys.

| URL | What it is |
|---|---|
| `/` | **Judge View**: all three screens side by side in one tab, so one reviewer can test the whole loop |
| `/elder` | ① **Elder bedside**: hands-free, speaks Devanagari Hindi, installable PWA, Screen Wake Lock |
| `/caretaker` | ② **Caretaker at home** (attendant/nurse): SOS "I'm coming", live status of the elder, today's care checklist with "Remind via Saathi" |
| `/caregiver` | ③ **Family caregiver, away**: SOS call-back, page the bedside speaker, contacts and nicknames, care progress, who-is-who settings, engine panel |
| `http://localhost:4000/api/health` | Server health and engine mode |

With no `WISPR_API_KEY` the UI shows:
**"WISPR_API_KEY not set. Running in Offline Deterministic + Browser Voice Mode."** The full flow still works.

### 90-second judge script (no microphone needed)
On `/`, tap the sample chips on the elder pane:
1. **"Rahul beta ko phone lagao"** → *"राहुल बेटा को फ़ोन लगा रही हूँ…"*, then a 5 → 0 countdown → simulated call.
2. Repeat, then tap **"Ruko"** during the countdown → *"ठीक है, फ़ोन नहीं लगाया।"*
3. **"Chakkar aa raha hai, madad"** → instant SOS. **Both** the caretaker and family panes turn red, and the alarm chime plays once.
   Caretaker taps **"I'm coming"** → the elder hears *"Kamla आपके पास आ रही हैं…"* and the family pane shows who answered.
4. Family: **🌆 Simulate evening check-in** → the message is spoken at the bedside. Tap **"Thik hai, dawai kha lungi"** → ✓ Acknowledged.
5. Caretaker: tick **Shaam ki dawai** → the family pane's "Today's care" updates live. **🔊 Remind** makes Saathi say it aloud.

With a mic: tap the big teal orb **once**. This is the caregiver setup step, because browsers need one gesture to grant the mic and unlock audio.
After that the elder screen shows **"Hands-Free · Always Listening"**. It re-arms after every reply and re-arms on reload with no touch.
The setup is remembered per device, and tapping the orb again turns hands-free off.
If the browser mutes speech after a reload, any touch by anyone unlocks it, while listening keeps working regardless.
For a dedicated bedside phone, install the PWA (below) or launch Chrome with `--autoplay-policy=no-user-gesture-required`.

**Contacts are named the way an elder speaks.** Parents say *beta/beti* or the name, and grandparents say *poti/natin/naat*. Nobody calls their own daughter "didi".
Seeds: **Preeti Beti** (preeti, beti, badi beti, poti, natin, naat, बेटी, पोती…), **Rahul Beta** (rahul, beta, chhota beta, बेटा…),
**Dr. Sharma** (doctor, doctor sahab…), **Sunita** (padosan, padosi…). The elder's name is editable ("Maa", "Papa", "Dadaji", "Nani"), so the same build fits a parent or a grandparent.

**Elder's own language: हिन्दी · मराठी · ಕನ್ನಡ · English.** Pick it with the big switch at the top of the elder screen.
The screen text, Saathi's spoken replies, the listening language (`hi-IN` / `mr-IN` / `kn-IN` / `en-IN`) and the family presets and caretaker reminders all follow it.
The server sends language-neutral speech (`{ key: "CALL_CONFIRM", params: { contactId } }`), and each elder device renders it from `client/src/i18n.ts` in its own script.
Adding Tamil or Bengali means adding one language pack there. The parser understands every language at once, with no mode switch:
*"ಮಗಳಿಗೆ ಕರೆ ಮಾಡಿ"*, *"Rahulge phone maadi"*, *"मुलीला फोन लाव"*, *"Call my daughter"*. It also handles fused case endings (Kannada *-ಗೆ*, Marathi *-ला*).
Voices: Chrome desktop ships Google हिन्दी. Marathi and Kannada voices come from the OS (Android: Google Speech Services; macOS: Soumya for Kannada).
Where a language has no installed voice, the large caption still shows every reply.

**Why Saathi speaks native script.** A Hindi TTS voice reading Roman-script Hinglish ("Ghabraiye mat") falls back to English letter rules and sounds foreign.
Every spoken line, contact name (`spoken: "प्रीति बेटी"`) and reminder is written in Devanagari, so the voice pronounces it like a person.
The large captions use Devanagari too, which most Hindi-reading seniors find easier than Romanised text. For the most natural voice, use Chrome (**Google हिन्दी**).

---

## 🧠 Architecture

```
 Browser (Elder)                    Node.js server :4000                     Caretaker (home) · Family (away)
 ─────────────────                  ──────────────────────                   ────────────────────────────────
 Web Speech STT (hi-IN/mr-IN) ──┐   intentEngine.ts  (deterministic NLU)     SOS alarm, "I'm coming" / call back
 Wispr push-to-talk (16k WAV) ──┼─▶ stateStore.ts    (state machine, timers) ◀── Care checklist, page bedside
 Devanagari TTS, voice ranking ◀┼── WebSocket /ws  push: STATE/SPEAK/EVENT ──▶ Event log, engine panel
 Echo gate + Wake Lock          │   wisprAdapter.ts  (Wispr Flow REST)
                                │          ▲
 ESP32 node (I2S mic+amp) ──────┘   binary PCM frames → WAV → Wispr → NLU
```

* **Server-authoritative state machine.** `IDLE → CONFIRMING_CALL → IN_CALL`, plus `AWAITING_DISAMBIGUATION` and `SOS_ACTIVE`. Every screen and device reflects one source of truth over WebSocket.
* **SOS pre-emption.** SOS is checked *first* on every utterance in every phase. It clears the countdown, interrupts TTS (`interrupt: true` flushes the client queue) and alerts all caregivers.
* **Countdown starts after the prompt is heard.** At 0.75x speed, *"Rahul Beta ko call laga rahi hoon. Cancel karne ke liye 'Ruko' bolein"* takes about 5 s. If the countdown ran during the prompt, the echo gate would keep the mic closed for the whole cancel window. So the elder device reports `tts-end`, and only then does the 5 s countdown start. A 9 s fallback covers headless devices.
* **Echo gate.** Recognition is aborted while Saathi speaks, and any results that arrive are dropped. The mic reopens 250 ms after `utterance.onend`.
* **Zero-CORS networking.** The browser only talks to its own origin. Vite (`dev` and `preview`) proxies `/api` and `/ws` to `http://server:4000`. The WebSocket URL comes from `window.location` (`ws:`/`wss:`), so the same build works on localhost, a LAN IP (a phone on the same Wi-Fi) or an HTTPS preview. `VITE_WS_URL` / `VITE_API_URL` override this when needed.

### Deterministic vernacular NLU (`server/src/intentEngine.ts`)
* Normalises Latin + Devanagari (nukta removal फ़→फ, chandrabindu → anusvara, danda/punctuation stripping).
* Strips postpositions and fillers (`ko, la, se, ki, ka, …`, `को, ला, से…`) and call verbs.
* Ranks contacts by exact multi-word alias, then a **length-budgeted Levenshtein** fuzzy match (so "sunitha" → Sunita, but "ka" never matches "ma").
* Close ties trigger one disambiguation question ("Pehla … ya doosra …?"). An unknown name gets a polite list of family names.
* Priority order: **SOS > hang-up > cancel > disambiguation > page-ack > call > small-talk**. This is why *"Thik hai, dawai kha lungi"* acknowledges a page and does not dial Dr. Sharma (whose alias is "dawai").
* Typical parse **< 1 ms**, shown live in the NLU trace pill and the engine panel.

```bash
cd server && npm install && npm test     # 11 NLU tests
```

### Wispr Flow integration (`server/src/wisprAdapter.ts`)
Built against the documented Flow Voice API (`api-docs.wisprflow.ai`):

```http
POST https://platform-api.wisprflow.ai/api/v1/dash/api
Authorization: Bearer $WISPR_API_KEY
{ "audio": "<base64 16 kHz mono WAV>",
  "language": ["hi", "en"],
  "context": { "app": { "name": "SaathiVoice", "type": "other" },
               "dictionary_context": ["Preeti Beti", "beti", "बेटी", "poti", "पोती", "Rahul Beta", ...] } }
→ { "id", "text", "detected_language", "total_time", "generated_tokens" }
```

* The family's **contact aliases go in as `dictionary_context`**, which biases recognition toward the names that matter most.
* Wispr returns a transcript and no intent. **Intent stays in our deterministic engine** whether a key is set or not, so the demo behaves the same online and offline.
* Browser path: push-to-talk records raw PCM via Web Audio, resamples to 16 kHz and WAV-encodes it in `client/src/lib/wavRecorder.ts`. Wispr does not accept MediaRecorder webm.
* ESP32 path: binary PCM frames → `pcm16ToWav` → Wispr → NLU.
* Errors and timeouts (10 s) fall back with a clear message, and browser voice keeps working.

```bash
WISPR_API_KEY=sk-... docker compose up --build
```

---

## ♿ Senior accessibility
* Warm alabaster canvas `#FBF9F5` (no white glare), sage teal `#1F6E68` brand, charcoal text `#1E242B` (≥10:1).
* Amber is reserved for the countdown and crimson **only** for SOS, so normal states stay calm.
* One-tap settings drawer (persisted in `localStorage`): text size 18/22/26 px, Max-contrast mode (white, 2px black borders, black text), voice speed **0.75x default**/0.9x/1.0x, Hindi/Marathi voice.
* All touch targets ≥ 56 px. The breathing orb respects `prefers-reduced-motion`. Every spoken line also appears in a large caption bubble.
* **Indian voice selection:** voices are ranked exact locale > same language > hi-IN > en-IN, with a boost for known Indic voices (Google हिन्दी, Lekha, Neel, Kiyara…). This stops en-US voices from mangling Hinglish.

## 📱 Install as a mobile app (PWA)
1. Run the stack and find your laptop's LAN IP (`ipconfig getifaddr en0` / `hostname -I`).
2. On the phone (same Wi-Fi), open `http://<LAN-IP>:5173/elder`.
3. Android Chrome: ⋮ → **Add to Home screen**. iOS Safari: Share → **Add to Home Screen**.

> Browsers only allow the microphone, Wake Lock and service workers on **secure origins** (HTTPS or `localhost`).
> On a plain LAN IP the UI, chips, TTS and paging all work, but for the mic use `localhost`, an HTTPS tunnel
> (e.g. `cloudflared tunnel --url http://localhost:5173`), or Chrome's `chrome://flags/#unsafely-treat-insecure-origin-as-secure`.

## 🔌 Hardware bedside node (`firmware/saathivoice_node.ino`)

| Part | Signal | ESP32-WROOM-32 GPIO |
|---|---|---|
| INMP441 mic (I2S_NUM_0, RX) | SCK / WS / SD | 26 / 25 / 33 (L/R → GND) |
| MAX98357A amp (I2S_NUM_1, TX) | BCLK / LRC / DIN | 14 / 12 / 27 |
| Speaker | 2" 4 Ω 5 W | amp +/− |
| Push-to-talk | BOOT button | 0 |
| SOS button | to GND | 4 |

* Streams 16 kHz / 16-bit mono PCM over `ws://<server>:4000/ws?role=esp32` and sends `{"type":"commit"}` on release.
* Plays server PCM (SOS / page / confirm chimes are synthesised server-side in `audio.ts`).
* ⚠️ GPIO12 is a strapping pin. If a board won't boot with the amp attached, move LRC to GPIO13.
* Libraries: Arduino-ESP32 core 2.0.x, *WebSockets* by Markus Sattler. Set Wi-Fi and server IP at the top of the sketch.
* Offline mode cannot transcribe bedside audio (there is no on-device STT on the ESP32), so the server logs the received audio length. The hardware SOS button works with no key.

## 🛟 Fallback strategy
| Layer | Primary | Fallback |
|---|---|---|
| STT | Wispr Flow (key set) | Browser Web Speech `hi-IN`/`mr-IN` → tap chips (no mic) |
| NLU | Offline deterministic | always on, no fallback needed |
| TTS | Best-ranked Indic voice | en-IN → default voice; caption bubble always shown |
| Countdown | starts on `tts-end` | 9 s server fallback |
| Transport | WebSocket push | auto-reconnect with exponential backoff (≤ 8 s) and reconnect on tab focus |
| Offline shell | Service worker (network-first) | cached app shell |

Note: Chrome's Web Speech recognition uses Google's servers, so it needs internet but no key. The NLU, state machine and TTS run locally.

## 🌐 Live deploy (single container, HTTPS)
`Dockerfile.render` builds one container that serves the app, `/api` and `/ws` from one origin (`STATIC_DIR` mode),
so the microphone works on phones over HTTPS. `render.yaml` is a one-click Render Blueprint:
**Render → New → Blueprint → this repo → Apply.** Free-tier instances sleep when idle, so the first visit may take ~50 s to wake.
Local judging still uses `docker compose up`, which is unchanged.

## 🧑‍💻 Local dev without Docker
```bash
cd server && npm install && npm run dev      # :4000
cd client && npm install && npm run dev      # :5173 (proxies to localhost:4000)
```

## Scope and honest limitations
* Calls are **simulated**: there is no telephony integration. The next step is Exotel/Twilio click-to-call.
* State is in-memory for a single household. There is no authentication, so do not expose the server publicly.
* Firmware has been written against the documented APIs but not flashed as part of this build.
