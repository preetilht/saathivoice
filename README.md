# SaathiVoice 🙏 — a voice-first companion for elders living alone

> **India Runs on Voice** hackathon · Theme: *Everyday access for all*

Many Indian seniors live alone. Their phones are often on silent, touchscreens are hard to use, and English UIs shut them out.
SaathiVoice is a bedside companion they talk to in **Hindi, Marathi or Hinglish** ("Rahul beta ko phone lagao", "Chakkar aa raha hai, madad").
It can call family with a 5-second spoken safety countdown, raise an **instant SOS**, and let caregivers **page the bedside speaker** when Maa's phone is on silent.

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
| `/` | **Judge Split View**: elder bedside (left) and caregiver console (right) in one tab, so one reviewer can test the whole two-way loop |
| `/elder` | Full-screen bedside app (installable PWA, Screen Wake Lock keeps a spare phone awake) |
| `/caregiver` | Full-screen caregiver companion |
| `http://localhost:4000/api/health` | Server health and engine mode |

With no `WISPR_API_KEY` the UI shows:
**"WISPR_API_KEY not set. Running in Offline Deterministic + Browser Voice Mode."** The full flow still works.

### 90-second judge script (no microphone needed)
On `/`, tap the sample chips on the elder pane:
1. **"Rahul beta ko phone lagao"** → Saathi speaks the confirmation, then counts down 5 → 0 → simulated call.
2. Repeat, then tap **"Ruko"** during the countdown → *"Thik hai, call cancel kar diya hai."*
3. **"Chakkar aa raha hai, madad"** → instant SOS. The caregiver pane turns red with an audible chime. Click **Acknowledge & call back**.
4. Caregiver: **🌆 Simulate evening check-in** → the page is spoken at the bedside. Tap **"Thik hai, dawai kha lungi"** → status flips to ✓ Acknowledged.

With a mic: tap the big teal orb once (browsers require one gesture for mic and audio) and speak.

---

## 🧠 Architecture

```
 Browser (Elder)                    Node.js server :4000                     Browser (Caregiver)
 ─────────────────                  ──────────────────────                   ───────────────────
 Web Speech STT (hi-IN/mr-IN) ──┐   intentEngine.ts  (deterministic NLU)     SOS alarm (Web Audio)
 Wispr push-to-talk (16k WAV) ──┼─▶ stateStore.ts    (state machine, timers) ◀── Page bedside speaker
 Indic TTS voice ranking  ◀─────┼── WebSocket /ws  push: STATE/SPEAK/EVENT ──▶ Event log, engine panel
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
               "dictionary_context": ["Preeti Didi", "didi", "दीदी", "Rahul Beta", ...] } }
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

## 🧑‍💻 Local dev without Docker
```bash
cd server && npm install && npm run dev      # :4000
cd client && npm install && npm run dev      # :5173 (proxies to localhost:4000)
```

## Scope and honest limitations
* Calls are **simulated**: there is no telephony integration. The next step is Exotel/Twilio click-to-call.
* State is in-memory for a single household. There is no authentication, so do not expose the server publicly.
* Firmware has been written against the documented APIs but not flashed as part of this build.
