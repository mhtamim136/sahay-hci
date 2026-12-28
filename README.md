# Sahay — Bangla Single-Switch Scanning Keyboard

**Live:** https://sahay-bangla.vercel.app

Sahay (সহায়) is a Bangla keyboard for people who can press only one button — for example, users with severe motor disabilities. Instead of tapping keys, the user watches the keyboard scan and presses a single switch when the row, then the letter, they want is highlighted.

Built as a Human-Computer Interaction course project (Group 11, Section D) at American International University-Bangladesh (AIUB).

## Features

- **Row-column scanning** Bangla keyboard with adjustable scanning speed
- **Word prediction** from Bangla word and bigram frequencies, learned from the user's own typing
- **Phrase board** for common sentences, plus an emergency call button
- **Text-to-speech** so composed text can be spoken aloud
- **Google sign-in** (Firebase Auth + Firestore) that syncs personal word/bigram counts, phrases and settings across devices — never the full typed text. Guest use works without an account.
- **Optional AI suggestions** (Gemini) behind an opt-in setting, off by default, with a local fallback when offline or disabled
- **Installable PWA** with offline support (service worker + web manifest)
- **Hardware switch prototype:** an Arduino Pro Micro acting as a USB HID keyboard that sends a Space keypress, so a physical button or foot pedal can drive the scanning

## Tech Stack

- JavaScript, HTML, CSS (no framework)
- Firebase Authentication and Cloud Firestore
- Vercel (hosting and the `/api/gemini` serverless endpoint)
- Arduino Pro Micro (USB HID switch prototype)

## Project Structure

```
api/       Serverless endpoint for optional AI suggestions
assets/    Icons and static assets
css/       Stylesheets
data/      Bangla corpus and prediction data
fonts/     Bundled fonts
js/        Application logic (scanning, prediction, sync, TTS)
tests/     Tests
tools/     Corpus build scripts
index.html Entry point
sw.js      Service worker (offline/PWA)
```

## Running Locally

Serve the folder with any static file server, for example:

```bash
npx serve .
```

Then open the printed local URL. Google sign-in and sync need the deployed Firebase configuration; the keyboard itself works as a guest.
