# Aryan AI Voice Studio

**Author:** Aryan Jan Baloch  
**Email:** balocharyanjan@gmail.com  
**Facebook:** Aryan Jan Baloch  
**TikTok:** pgl.03  

> *For more invention contact.*

An offline-first, PWA-ready AI voice recording, DSP enhancement, voice transformation, multilingual dialogue generation, multitrack audio mixing, and TikTok Original Sound creation workstation.

---

## Features

- **Voice Recording Studio:** Live microphone capture, pause/resume, input device selection, live waveform scope & level meter, drag-and-drop import (`WAV`, `MP3`, `M4A`, `OGG`, `WEBM`, `FLAC`), and visual trimming.
- **AI Voice Enhancer:** Real client-side `OfflineAudioContext` DSP chain — noise reduction gate, echo/room tightening, de-esser, breath reduction, silence removal, 5-band EQ + bass boost, compressor, reverb, echo, normalization, and Before/After A/B playback.
- **Voice Transformation:** Duration-preserving granular pitch shifting, formant resonator shaping, tone tilt, speed, stability, clarity, and intensity controls with 8 presets plus an optional external Python FastAPI/RVC adapter (`backend/`).
- **AI Dialogue Generator:** Single-speaker and multi-speaker TTS in **Urdu**, **Roman Urdu**, **English**, and **Hindi** with 8 expressive styles (`Attitude`, `Emotional`, `Motivational`, `Cinematic`, `Royal`, `Dark`, `Storytelling`, `Professional`).
- **Smart Audio Mixer:** Multitrack drag-and-drop timeline for voice, music, and SFX with trim, split at playhead, fade in/out, volume, pan, mute/solo, track reordering, live sync playback, and WAV/MP3 export.
- **Cinematic Sound Library:** 10 royalty-free procedural Web Audio SFX synthesized locally offline plus custom SFX import.
- **TikTok Original Sound Creator:** 15s / 30s / 60s / custom duration composer, 9:16 canvas preview with photo/video backdrops, audio-reactive waveform, timed captions + auto-transcription, MP3/WAV audio export, 9:16 WebM video export, and publishing guide.
- **Smart AI Audio Assistant:** Natural-language audio mastering commands parsed into real executable DSP updates and logged transparently.
- **Local-First Persistence & PWA:** All projects, audio blobs, and exports persist locally in IndexedDB with zero mandatory login. Installable on Windows, Android, and iOS.

---

## Quick Start

### 1. Prerequisites
- **Node.js** 22+
- **npm** 10+

### 2. Install & Configure
```bash
npm install
cp .env.example .env
```

Set your environment variables in `.env` (never commit `.env`):
```env
GEMINI_API_KEY="your-gemini-api-key"
APP_URL="http://localhost:3000"
# Optional: self-hosted Python FastAPI RVC backend
RVC_BACKEND_URL=""
```

> Core recording, trimming, DSP enhancement, granular voice transformation, procedural SFX, multitrack mixing, IndexedDB storage, and WAV/MP3/9:16 WebM export work **offline without any API key**.

### 3. Run in Development
```bash
npm run dev
```
Open `http://localhost:3000`.

### 4. Production Build
```bash
npm run lint
npm run build
npm start
```

---

## Documentation & Packaging

- **Setup, Windows (Tauri), Android/PWA & Testing Guide:** [`docs/SETUP_GUIDE.md`](docs/SETUP_GUIDE.md)
- **Optional Local Python RVC Server:** [`backend/`](backend/)

---

## Privacy & Responsible Use

- Recordings stay locally inside your browser (IndexedDB) unless you explicitly trigger an online AI feature.
- Never clone another person's voice without consent.
- Clearly disclose AI-generated audio and avoid impersonation or deceptive use.

---

## License

Apache-2.0 — Built by **Aryan Jan Baloch**.
