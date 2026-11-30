# SaathiVoice: one-take demo video (target 2:45, hard limit 3:00)

One continuous screen recording with live narration and **no editing**.
Three Chrome tabs: **title card → live app → end card**.

---

## 1. Set up (10 min, do it once)

**Chrome: one window, three tabs, in this order**
1. `file:///Users/preetisingh/Documents/Projects/saathivoice/docs/video/title-card.html`
2. `http://localhost:5273/` (the **Demo** view: all three screens together)
3. `file:///Users/preetisingh/Documents/Projects/saathivoice/docs/video/end-card.html`

**In the app tab (tab 2)**
- [ ] **Close every other tab or window that has SaathiVoice open**, including Safari. Otherwise two devices speak at once.
- [ ] Click ⚙ settings → **Voice speed: Balanced** (saves about 10 s of video). Text size: **A**. Close the settings panel.
- [ ] Family pane → Demo controls → **Reset demo**.
- [ ] Click the **mic circle once** and choose **Allow** for the microphone. Then click it **again to turn it off**. (This grants permission now, so no prompt appears on camera.)
- [ ] Open the elder pane's **Demo** panel and check the footer says `Voice: Google हिन्दी (hi-IN)`. If it shows Lekha, that's fine too.
- [ ] Press **Cmd + -** until all three panes fit, about **80–90%**. You should see the elder's SOS button and the family's message box without scrolling much.
- [ ] Hide the bookmarks bar (**Cmd + Shift + B**) and go full screen (**Ctrl + Cmd + F**).

**Mac**
- [ ] Turn on **Do Not Disturb** (Control Centre → Focus).
- [ ] **Use the speakers, not headphones**, at about 70% volume. The Mac mic picks up Saathi's voice from the speakers; that's how it gets into the recording.
- [ ] Quiet room, with fans and TV off.
- [ ] **Cmd + Shift + 5** → Options → **Microphone: MacBook Microphone** and **Show Mouse Clicks: on** → **Record Entire Screen**.

> **Golden rule:** when the mic circle is **green (listening)**, only say **commands**. Narrate only when it's **off**. Everywhere else, use the **Demo** tap-commands, which look the same and are 100% reliable.

---

## 2. The script

| Time | Screen / action | Say |
|---|---|---|
| **0:00–0:25** | **Tab 1: title card.** Stay still. Speak slowly. | "My grandfather passed away last year. In his last years, nerve problems took the movement in his fingers, so he couldn't call us or even pick up when we called. He kept asking me: *'Why can't I just press the buttons and call when I want? I miss everyone.'* I couldn't talk to him in his last days. His question stayed with me, so I built **SaathiVoice**: calling family by voice alone." |
| **0:25–0:32** | **Tab 2.** Move the mouse across the three panes. | "Three screens, one household: Dadaji's **bedside device**, **Kamla** the caretaker at home, and the **family** in another city. It runs with one docker command and **no API keys**." |
| **0:32–0:58** | Elder pane: **click the mic circle (it turns green). Stop talking.** Then say the command. | 🎙 **"Rahul beta ko phone lagao"** · wait for Saathi: *"राहुल बेटा को फ़ोन लगा रही हूँ…"* · countdown appears · 🎙 **"Ruko"** · Saathi: *"ठीक है, फ़ोन नहीं लगाया।"* |
| **0:58–1:10** | **Click the mic circle off.** Point at the countdown area or the trace badges in Demo. | "Every call is confirmed out loud, and the countdown only starts *after* Saathi finishes speaking, so one word stops it. The parser I wrote understood that in **under five milliseconds**: no LLM, nothing to rate-limit." |
| **1:10–1:35** | Demo panel → tap **"Chakkar aa raha hai, madad"**. Everything turns red and the alarm chimes. Then click **"I'm coming"** on the caretaker pane. | "An SOS skips everything. The caretaker at home and the family both get one clear action…" *(click)* "…and Dadaji hears who's coming." Saathi: *"Kamla आपके पास आ रही हैं…"* |
| **1:35–2:00** | Family pane → scroll to **Demo controls** → **Evening check-in**. Saathi speaks the message. Then tap Demo → **"Thik hai, dawai kha lunga"**. Then caretaker → tick **Shaam ki dawai**. | "Dadaji's phone is on silent, so the family speaks *through* the bedside speaker." *(Saathi speaks)* "He just answers out loud… and the family sees it acknowledged, along with what the caretaker has ticked off today." |
| **2:00–2:22** | Elder pane → language button → type **kan** → Enter. The whole screen switches to Kannada. Tap Demo → **"ಮಗಳಿಗೆ ಕರೆ ಮಾಡಿ"**, let Saathi speak, then tap **ಬೇಡ**. | "Hindi, Marathi, Kannada and English. The parser understands all of them at once, even endings fused onto names like *Preeti-ge*. And Saathi replies in native script, so it sounds Indian, not robotic." |
| **2:22–2:35** | Point at the **"Offline mode · no keys needed"** chip, then the Family **Voice engine** card. | "With a **Wispr Flow** key, hold-to-talk goes through Wispr's API, and we send the family's nicknames as dictionary context. Without a key, everything you just saw still works." |
| **2:35–2:50** | **Tab 3: end card.** | "Next: a native Android app with real auto-dial, WhatsApp SOS, and a low-cost bedside unit that bridges to the keypad phones grandparents already trust. My grandfather only wanted to call the people he missed. For every grandparent still asking that question, it should only take a voice. Thank you." |

Stop recording: **Cmd + Ctrl + Esc**, or the ⏹ in the menu bar.

**If something misfires:** keep going. Tap the matching Demo command and say "let me tap that." Judges forgive a retry; they don't forgive a 3:20 video. If it goes badly, Reset demo and re-take. A take is under 3 minutes.

---

## 3. Upload (5 min)

YouTube → **Create → Upload video**

**Title**
```
SaathiVoice: a hands-free voice companion for elders who can't press buttons | India Runs on Voice
```

**Description**
```
My grandfather passed away last year. In his last years his fingers stopped working on the phone keypad. He couldn't call us or pick up, and he kept asking me, "Why can't I just press the buttons and call when I want? I miss everyone." I couldn't talk to him in his last days. SaathiVoice is my answer to his question: calling family with nothing but a voice.

A voice-first eldercare companion in Hindi, Marathi, Kannada and English:
• Call family by relationship: "Rahul beta ko phone lagao", "Poti ko phone lagao", "ಮಗಳಿಗೆ ಕರೆ ಮಾಡಿ"
• 5-second spoken confirmation, cancelled with one word ("Ruko")
• Instant SOS to the caretaker at home and family away
• Family speak through the bedside speaker when the elder's phone is on silent
• Caretaker care checklist that family see live

Built for the Scaler × Wispr Flow "India Runs on Voice" hackathon (Theme: Everyday access for all).
Runs with one command (docker compose up) and zero API keys. Optional Wispr Flow Voice API for speech-to-text.
Round 2 note: calls are simulated; real dialing ships in the native Android build.

Code: https://github.com/preetilht/saathivoice

0:00 Why I built this
0:25 Three screens: elder, caretaker, family
0:32 Voice call + "Ruko" cancel
1:10 Instant SOS
1:35 Silent-phone messages + care checklist
2:00 Hindi · Marathi · Kannada · English
2:22 Wispr Flow + zero-key fallback
2:35 What's next
```
*(Adjust the chapter timestamps if your take runs differently. YouTube needs the first one at 0:00.)*

**Thumbnail:** upload `docs/video/thumbnail-1280x720.png`. Custom thumbnails need a phone-verified YouTube account; if the option is greyed out, skip it.

**Visibility:** **Unlisted** (allowed by the rules) or Public. Copy the link into the submission form.

---

## 4. Final submission order
1. Video uploaded, link copied
2. `gh repo edit preetilht/saathivoice --visibility public --accept-visibility-change-consequences`
3. Open the repo link in a private window to confirm it's public
4. Submit the GitHub link, the YouTube link and `~/Downloads/SaathiVoice Round 2 Pitch Deck v2.pdf`
