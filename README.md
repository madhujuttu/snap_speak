# SnapSpeak AI

**SnapSpeak AI** (`snapspeak-ai`) is a full-stack web application for **Picture-to-Text (OCR)**, **Voice-to-Text dictation**, **multilingual script translation**, and **neural Text-to-Speech (TTS)** synthesis with MP3 and WAV export. It runs on a **Node.js + Express** backend paired with a vanilla HTML/CSS/JavaScript frontend.

---

## 1. Core Capabilities

### Picture to Text (OCR) with Automatic Language Prediction
- **Flexible Input**: Upload an image file or paste an image directly from the clipboard (`Ctrl+V` inside the Main Script editor), with a thumbnail preview and **Re-extract** / **Clear** controls.
- **Client-Side Image Preprocessing**: Before sending an image to the backend, `preprocessImageForOcr` draws it to an HTML5 `<canvas>`, upscales small images (up to `2600px` max width/height), converts to grayscale, automatically inverts dark-background images (average luma `< 120`), and boosts contrast (`1.35x`).
- **Automatic Script & Language Detection**: Defaults to **Auto-detect Language** (`auto`), using Tesseract.js Orientation & Script Detection (`osd`) plus multi-script fallback (`tel`, `hin`, `kor`, `jpn`, `chi_sim`, `tam`, `ara`), text-level Unicode/translation language detection (`detectTextLanguage`), and Latin language refinement (`es`, `fr`, `de`, `it`, `pt`). Also supports **22 explicit OCR language presets** (English, Telugu, Hindi, Tamil, Kannada, Malayalam, Marathi, Bengali, Gujarati, Punjabi, Urdu, Spanish, French, German, Italian, Portuguese, Japanese, Korean, Chinese Simplified, Arabic, Russian).
- **Smart Workflow Options**: Supports **Append** mode (to add extracted text to the existing script) and **Match voice** to automatically select a matching neural voice for the detected language.

### Voice to Text (Live Microphone Dictation)
- Uses the browser's Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) in continuous + interim mode to dictate straight into the **Main Script** box across **22 selectable recognition languages**.

### Script Editor & Presets
- Supports up to **5,000 characters** (`MAX_TEXT_LENGTH = 5000`) with a live character counter, quick sample presets (**Telugu Story**, **Podcast Intro**, **Product Demo**, **Storytelling**, **Clear**), and `Ctrl+Enter` / `Cmd+Enter` shortcut to synthesize speech immediately.

### Expandable Translate Script Module
- Clicking **Translate** toggles the Translate Script module, keeping **Main Script** untouched while placing the translation into a separate **Translated Script** editor (up to 5,000 characters).
- Translates into **21 target languages** with automatic source-language detection, paragraph line unwrapping (`unwrapParagraphLines`), chunking (`splitTextForTranslation`, `1400` chars per chunk), **Copy** / **Clear** buttons, optional **Auto-match voice language**, and a dedicated **Generate Translated Voice** button.

### Neural Voice Library, Tuning & Audio Export
- **Voice Filtering**: Loads neural voices from Microsoft Edge TTS (`msedge-tts`), cached server-side for 1 hour (`VOICE_CACHE_TTL_MS`), with real-time search, language/locale filter, and gender filter.
- **Voice Controls**:
  - **Speaking Speed**: `0.50x` to `2.00x` (step `0.05`)
  - **Pitch**: `-50 Hz` to `+50 Hz` (step `2`)
  - **Volume**: `20%` to `100%` (step `5`)
  - One-click **Reset Tuning** button
- **Indic Auto-Fallback**: If the currently chosen voice returns 0 audio bytes on an Indic script, `detectIndicFallbackVoice` automatically retries with a matching Indic neural voice (`te-IN-MohanNeural`, `hi-IN-MadhurNeural`, `ta-IN-ValluvarNeural`, `kn-IN-GaganNeural`, `ml-IN-MidhunNeural`, `bn-IN-BashkarNeural`, `gu-IN-NiranjanNeural`) and reports it via the `X-Voice-Used` response header.
- **MP3 & WAV Export + Session History**: Synthesizes `24 kHz 96 kbps mono MP3` on the server, optionally decodes and encodes to `16-bit PCM WAV` in the browser via `AudioContext` (`encodeWavFromAudioBuffer`), plays audio inline, and stores up to the **10 most recent clips** in **Recent Clips** for instant replay or re-download.

---

## 2. Tech Stack & Architecture

| Layer | Technology | Role |
|---|---|---|
| **Runtime & Server** | Node.js (ESM), `express` `^5.1.0` | Static UI hosting & REST API (`server.js`, JSON limit `15mb`) |
| **Neural TTS** | `msedge-tts` `^2.1.1` | Voice catalog lookup and MP3 audio stream synthesis |
| **OCR Engine** | `tesseract.js` `^7.0.0` | Local `.tessdata-cache` training data, OSD script detection & text extraction |
| **Translation** | Google Translate `translate_a/single` HTTP endpoint | Multilingual script translation & text language identification |
| **Frontend** | Vanilla HTML5, CSS3, JavaScript | Canvas OCR preprocessing, Web Speech dictation, Web Audio WAV conversion, UI controls |

---

## 3. Backend API Endpoints

Defined in [`server.js`](server.js):
- `GET /api/health` — Returns `{ ok: true, engine: "msedge-tts" }`.
- `GET /api/voices` — Fetches, normalizes, caches (1 hr TTL), and returns the sorted list of neural voices.
- `POST /api/extract-text` — Accepts `{ imageBase64, lang }`, runs script detection/OCR + language detection, and returns `{ text, confidence, lang, requestedLang, detectedScript, detectedLang, detectedLangName }`.
- `POST /api/translate` — Accepts `{ text, sourceLang, targetLang }` (up to 5,000 chars), unwraps line breaks, chunks long inputs, and returns `{ translatedText, detectedSourceLang, targetLang }`.
- `POST /api/synthesize` — Accepts `{ text, voice, rate, pitch, volume }`, generates MP3 audio (with Indic script auto-fallback if needed), and streams `audio/mpeg` back with `X-Voice-Used`.

---

## 4. Project File Structure

- [`package.json`](package.json) — Project metadata (`snapspeak-ai`), dependencies (`express`, `msedge-tts`, `tesseract.js`), and `npm start` script.
- [`README.md`](README.md) — Project documentation and local setup instructions.
- [`server.js`](server.js) — Express server, TTS synthesis, OCR extraction/auto-detection, and translation APIs.
- [`public/index.html`](public/index.html) — Studio layout (Main Script, Picture to Text, Voice to Text, Translate Module, Voice & Controls, Recent Clips).
- [`public/app.js`](public/app.js) — Client-side logic for presets, OCR preprocessing, Web Speech dictation, translation UI, voice filtering, WAV encoding, and clip history.
- [`public/style.css`](public/style.css) — Studio UI styling.

---

## 5. Run Locally

```bash
npm install
npm start
```

Then open **http://localhost:3000** (or set `PORT` via environment variable) in your browser.
