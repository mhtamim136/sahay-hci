# সহায় (Sahay): Bangla Single-Switch Scanning Keyboard

**Type, speak and call for help in Bangla with one button.**

**Live app:** https://sahay-bangla.vercel.app

Sahay is a web-based communication aid for people who have very limited use of their hands or feet, for example after a stroke or paralysis. The keyboard highlights one row at a time, then one key at a time. The user presses a single switch when the highlight reaches what they want.

Built as a Human-Computer Interaction course project (Group 11, Section D) at American International University-Bangladesh (AIUB).

> **Important:** Sahay is a student project. It is not a certified medical device or an emergency alarm system. Always keep another way to call for help, such as a bell, within the patient's reach.

![Write screen with quick replies, word suggestions, Smart Kar row and the Bangla keyboard](docs/screenshots/write.png)

## Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [How to use](#how-to-use)
- [Hardware switch prototype (Arduino)](#hardware-switch-prototype-arduino)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Configuration and deployment](#configuration-and-deployment)
- [Privacy and data](#privacy-and-data)
- [Project structure](#project-structure)
- [Testing](#testing)
- [Known limitations](#known-limitations)

## Features

### Writing and speaking
- Row-column scanning Bangla keyboard with a contextual 2-page Smart Kar row (vowel signs, folas, hasanta and post-marks) and conjunct forms
- Frequency-based or alphabetical layout
- Offline word prediction (unigram + bigram) that learns from the user's own word pairs
- Text-to-speech using Bangla voices available on the device or browser
- Phrase board with categories for needs, health, family and feelings
- Export composed notes to PDF and Word (`.docx`)

### Urgent communication
- Quick replies on Write and Phrases: `হ্যাঁ`, `না`, `পানি`, `ব্যথা` and `ডাকুন`
- Full-screen pain body map with connected front and back silhouettes (row scanning lights up all body parts in the active row)
- Breathing distress (`শ্বাস নিতে কষ্ট`) and `ডাকুন` placed in Row 0 of the pain screen (2 switch presses from opening it)
- Configurable cancel countdown (default 4 seconds) before mild and moderate pain alerts are spoken, logged or sent; `খুব বেশি` and breathing distress send immediately
- Scanning pauses while large quick-reply messages are on screen so blind presses cannot trigger hidden keys
- Caregiver mouse clicks never send real Telegram alerts (`পরীক্ষা: পাঠানো হয়নি`); a separate test-call button sends real tests
- Optional phone alerts to a caregiver through Telegram

### Comfort and personalisation
- Separate patient settings (operated by the switch) and caregiver settings (mouse or touch, organised into tabs)
- Adjustable scanning speed (with caregiver-defined min/max limits for the patient), font family, text size, theme and highlight colour
- Day, Cream, Dark Slate and High Contrast themes
- Presets for comfort, low vision and faster users
- Time-of-day ordering for starter words and phrases, stored locally on the device
- Adaptive scanning speed, off by default until a 10-selection baseline has been measured

### Practice and research
- Practice mode with 20 target sentences aligned with the Write keyboard
- Layout comparison (`A`: alphabetical, `B`: frequency only, `C`: frequency + prediction)
- Typing metrics and UTF-8 CSV log export for evaluation

### Platform
- Installable Progressive Web App (PWA) that works offline after the first visit
- Optional Google sign-in to sync settings, phrases, learned counts and Telegram pairing code across devices
- Optional Gemini word suggestions, off by default and strictly opt-in

## Screenshots

### Core screens

| Phrase board | Practice |
|---|---|
| ![Phrase board with quick replies and categories](docs/screenshots/phrases.png) | ![Practice screen with target sentence and scanning keyboard](docs/screenshots/practice.png) |

| Help (3-step guide) | Patient settings |
|---|---|
| ![Three-step patient help guide](docs/screenshots/help.png) | ![Four-row switch-operated patient settings](docs/screenshots/settings.png) |

### Pain body map and safety flow

| Step 1/2 — Body map (row scan lights all parts in the row) | Step 2/2 — Severity with faces and 1–3 bars |
|---|---|
| ![Full-screen pain body map with front and back views](docs/screenshots/pain.png) | ![Mild, moderate and severe pain cards](docs/screenshots/pain-level.png) |

| Step 3 — Cancel countdown (mild & moderate) | Caregiver settings |
|---|---|
| ![Cancel countdown screen before sending mild or moderate pain alert](docs/screenshots/pain-cancel.png) | ![Tabbed caregiver settings sheet](docs/screenshots/settings-caregiver.png) |

### Dark theme

| Write screen (Dark) | Pain severity (Dark) |
|---|---|
| ![Write screen in Dark Slate theme](docs/screenshots/write-dark.png) | ![Pain severity cards in Dark Slate theme](docs/screenshots/pain-level-dark.png) |

## How to use

### Patient
1. A highlight moves down the rows.
2. Press the switch (**Space**) when the row you want is highlighted.
3. The highlight moves across that row. Press again on the key or phrase you want.
4. On mild or moderate pain alerts, pressing **Space** again during the countdown cancels before anything is spoken, logged or sent.

### Caregiver
1. Select **পরিচর্যাকারী** in the sidebar. Scanning stops and the mouse and touch screen work normally.
2. Configure speed, safe speed limits, text size, theme, voice, cancel window and keyboard layout under **সেটিংস**.
3. Optionally, pair a phone for Telegram alerts and sign in with Google to sync across devices.
4. Return to patient mode before handing over the device.

## Hardware switch prototype (Arduino)

Any device that sends a **Space** keypress can drive Sahay. The prototype sketch lives in [`arduino/sahay_phase1_FinalCode.ino`](arduino/sahay_phase1_FinalCode.ino).

- **Board:** Pro Micro 5V/16MHz (`ATmega32U4`) — select `"SparkFun Pro Micro" (5V, 16MHz)` or `"Arduino Leonardo"` in the Arduino IDE
- **Library:** built-in `<Keyboard.h>`

### Wiring

| Component | Pin | Notes |
|---|---|---|
| Hand switch | `D4` → `GND` | Uses `INPUT_PULLUP` (press connects to ground) |
| Foot switch / pedal | `D5` → `GND` | Uses `INPUT_PULLUP`; optional (can stay unplugged) |
| Status LED | `D8` | Via `220 Ω` resistor |
| Buzzer | `D9` | Via `1 kΩ` resistor + `2N2222` transistor driver |

### Firmware behaviour
- Pressing **either** the hand or foot switch sends one `Space` key (`Keyboard.write(' ')`).
- `30 ms` debounce (`DEBOUNCE_MS`) filters contact bounce; pulses shorter than 30 ms are ignored silently.
- `300 ms` repeat guard (`MIN_GAP_MS`) rejects accidental rapid double-presses with a low beep (`400 Hz`, `120 ms`), while accepted presses light the LED and play a crisp confirmation beep (`2000 Hz`, `60 ms`).
- Power-on self-test flashes the LED with two rising beeps (`1500 Hz` → `2500 Hz`).
- A switch already held down at power-up must be released before it can send a keypress.

## Tech stack

| Area | Technology |
|---|---|
| Front end | HTML, CSS and JavaScript (ES modules), no framework |
| Offline | Service Worker (`sw.js`) and Web App Manifest (`manifest.webmanifest`) |
| Sign-in and sync | Firebase Authentication and Cloud Firestore |
| Server | Vercel serverless functions (`.mjs`, zero npm dependencies) |
| Integrations | Telegram Bot API, Google Gemini API |
| Hardware | Arduino Pro Micro (`ATmega32U4`) USB HID sketch |

## Getting started

### Requirements
- A modern browser
- Node.js, to run the tests
- Python 3, to serve locally or rebuild word prediction data

### Run locally

```bash
git clone https://github.com/mhtamim136/sahay-hci.git
cd sahay-hci
python3 -m http.server 8000
```

Open http://localhost:8000.

A static server runs the keyboard, prediction, phrases, practice mode, body map and exports. It does not execute the serverless functions in `api/`, so Telegram alerts and Gemini suggestions require a Vercel deployment (or `vercel dev`). Google sign-in also requires a configured Firebase project and authorised domain.

## Configuration and deployment

Import the repository into [Vercel](https://vercel.com). No build step is needed (`vercel.json` handles `/__/auth/*` and `/__/firebase/*` proxy rewrites for same-origin Firebase OAuth).

### Environment variables

All variables are optional. Each integration stays unavailable until its variables are set. Never commit these values.

| Variable | Used for |
|---|---|
| `TELEGRAM_BOT_TOKEN` | Sending alerts through your Telegram bot |
| `PAIR_SECRET` | Signing phone pairing codes (use a long random string) |
| `TELEGRAM_WEBHOOK_SECRET` | Verifying that webhook requests come from Telegram |
| `GEMINI_API_KEY` | Optional AI word suggestions |
| `GEMINI_MODEL` | Overrides the default Gemini model (`gemini-3.5-flash-lite`) |

### Telegram alerts

1. Create a bot with [@BotFather](https://t.me/BotFather).
2. Add the three Telegram environment variables in Vercel, then redeploy.
3. Register the webhook from your own terminal with the values set:

   ```bash
   curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
     -d "url=https://YOUR-DOMAIN/api/telegram" \
     -d "secret_token=$TELEGRAM_WEBHOOK_SECRET"
   ```

4. On the caregiver's phone, open the bot (`@sahay_call_bot` in the default deployment), press **Start** and copy the pairing code.
5. In Sahay: caregiver mode → **সেটিংস** → **অ্যাকাউন্ট ও ডেটা** → save the code, then click **পরীক্ষামূলক ডাক**.

To change the bot username shown inside the app, search for `sahay_call_bot` in `index.html` and `js/app.js`.

### Firebase (when using your own project)

1. Create a Firebase project and enable **Google** sign-in and **Cloud Firestore**.
2. Replace `FIREBASE_CONFIG` in `js/firebase_sync.js`.
3. Replace the Firebase target domain in `vercel.json`.
4. Add your deployment domain to Firebase authorised domains (and `https://YOUR-DOMAIN/__/auth/handler` to Google Cloud OAuth authorised redirect URIs when using same-origin auth).
5. Restrict Firestore access so each user can read and write only their own documents:

   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /users/{userId}/data/{docId} {
         allow read, write: if request.auth != null
           && request.auth.uid == userId
           && docId in ['settings', 'phrases', 'ngrams', 'telegram'];
       }
       match /{document=**} {
         allow read, write: if false;
       }
     }
   }
   ```

### Releasing updates
Increase `CACHE_NAME` in `sw.js` whenever application files change, and add any new static file to `CORE_PRECACHE`.

## Privacy and data

| Data | Where it goes |
|---|---|
| Time-of-day usage counts & pain log | Stays on the device (`localStorage`, pain log capped at 200 entries) |
| Settings, saved phrases, learned word and word-pair counts, pairing code | Device; synced to Firestore only when signed in (never full typed sentences) |
| AI suggestions (opt-in, default off) | Last up to 3 Bangla words are sent to Google Gemini via `/api/gemini` |
| Phone alerts (opt-in) | Alert type, pain part and severity level are sent through Telegram via `/api/call`; messages come from a fixed allowlist and accept no free text |

The pairing code lets its holder send alerts to that Telegram chat — keep it private. Clearing account history (`আমার ডেটা ও হিস্ট্রি মুছুন`) leaves the Telegram pairing intact; only **সংযোগ মুছুন** removes it.

## Project structure

```
api/          Serverless functions: Telegram webhook, phone alerts, AI suggestions
arduino/      Arduino Pro Micro USB HID switch firmware
assets/       App icons (SVG and PNG)
css/          Design tokens, layout, keyboard, pages and themes
data/         Word list, bigram table and default phrases
docs/         Project plan PDF and README screenshots
fonts/        Bundled Bangla and Latin fonts
js/           Application logic (scanner, predictor, speech, sync, body map, exports)
js/ui/        Rendering helpers, phrase board and settings views
tests/        Node test suites (11 suites, zero external deps)
tools/        Corpus text and data build script
index.html    App entry point
sw.js         Service worker (offline / PWA)
vercel.json   Same-origin Firebase auth proxy rewrites
```

## Testing

Run all 11 Node test suites:

```bash
for test in tests/*.test.mjs; do node "$test" || break; done
```

On Windows PowerShell:

```powershell
Get-ChildItem tests\*.test.mjs | ForEach-Object { node $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }
```

To rebuild the word and bigram prediction data from `tools/bn_corpus.txt`:

```bash
python3 tools/build_data.py
```

## Known limitations

- Phone alerts require internet on both devices and can be silenced by phone settings. A sent message does not guarantee it was seen.
- The 30-second alert cooldown and IP rate limits live in serverless function memory, so they are best effort on Vercel.
- Speech quality and available Bangla voices vary across browsers and operating systems.
- The bundled word list is small, so predictions improve as the user writes.
- Sahay does not diagnose conditions or give medical advice.
