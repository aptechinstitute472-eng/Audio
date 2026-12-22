# Aryan AI Voice Studio — Installation, Packaging & Testing Guide

**Author:** Aryan Jan Baloch  
**Email:** balocharyanjan@gmail.com  
**Facebook:** Aryan Jan Baloch  
**TikTok:** pgl.03  

---

## 1. Project Architecture

```text
/
├── server.ts                         # Express + Vite full-stack server (Gemini TTS, Transcribe, Assistant, RVC proxy)
├── vite.config.ts                    # Vite + Tailwind v4 + VitePWA offline service worker
├── public/                           # Brand SVG + PNG PWA icons (180, 192, 512, maskable 512)
├── src/
│   ├── App.tsx                       # Responsive workstation shell, sidebar, mobile bottom nav, IndexedDB autosave
│   ├── types/studio.ts               # Core TypeScript types, defaults & 8 voice transformation presets
│   ├── lib/
│   │   ├── audioEngine.ts            # Real Web Audio DSP engine (gate, silence trimmer, granular pitch shift, EQ, comp, reverb, echo, mixdown, WAV/MP3 encoders)
│   │   ├── sfxLibrary.ts             # Procedural Web Audio synthesizer for 10 royalty-free cinematic SFX
│   │   ├── storage.ts                # Local IndexedDB persistence (projects, audio Blobs, exports, settings)
│   │   ├── api.ts                    # Typed client API wrapper for /api/* routes
│   │   └── pwa.ts                    # PWA install prompt & online/offline status hooks
│   └── components/                   # Modular views for all 12 studio modules
├── backend/                          # Optional self-hosted Python FastAPI + RVC/PyTorch inference adapter
│   ├── main.py
│   ├── rvc_engine.py
│   └── requirements.txt
└── docs/SETUP_GUIDE.md               # This guide
```

---

## 2. Running Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. Configure `GEMINI_API_KEY` in `.env` (or AI Studio Secrets) to enable:
- **AI Dialogue Generator** (`gemini-3.8-flash-lite-tts` & `gemini-3.8-flash-tts`)
- **Auto-Transcribe Captions** (`gemini-3.5-transcribe`)
- **Smart AI Audio Assistant** (`gemini-helium`)

All core recording, trimming, DSP voice enhancement, granular pitch/formant voice transformation, procedural SFX, multitrack mixing, IndexedDB saving, and WAV/MP3/9:16 WebM export **work fully offline without any API key**.

---

## 3. Android & Desktop PWA Installation

1. Build & serve over HTTPS (required for Service Worker + microphone):
   ```bash
   npm run build
   npm start
   ```
2. **Android (Chrome/Edge):** Open the URL, tap **Install App** in the top bar (or Settings), or browser menu → *Add to Home screen*.
3. **iOS Safari:** Tap **Share** → *Add to Home Screen*.
4. **Windows (Chrome/Edge):** Click **Install App** in the top bar for a standalone desktop window with offline support.

---

## 4. Packaging as a Native Windows Desktop App (Tauri)

1. Install Rust & Tauri CLI (`npm i -D @tauri-apps/cli`).
2. Run `npx tauri init` pointing `frontendDist` to `../dist` and `devUrl` to `http://localhost:3000`.
3. Enable WebView2 microphone permission in `tauri.conf.json`.
4. Build Windows installer: `npx tauri build`.

---

## 5. Optional Local Python RVC Neural Voice Conversion

The built-in Voice Transformation engine runs real duration-preserving granular pitch shift + formant shaping directly in the browser. For neural RVC voice-to-voice conversion:

**Hardware Requirements:**
- **GPU:** NVIDIA CUDA GPU with **6 GB+ VRAM** (CPU fallback is very slow)
- **RAM:** **16 GB+** system memory
- **Storage:** **4–8 GB** for PyTorch, HuBERT, RMVPE pitch extractor, and licensed `.pth` weights

```bash
cd backend
pip install -r requirements.txt
# Install CUDA PyTorch matching your GPU driver, plus licensed RVC weights in ./models/
uvicorn main:app --host 127.0.0.1 --port 8000
```

Then set `RVC_BACKEND_URL="http://127.0.0.1:8000"` in your environment.

---

## 6. Testing Checklist

- [ ] Microphone recording: Start, Pause, Resume, Stop, Live Scope, Trim, Save to IndexedDB
- [ ] Audio upload: WAV / MP3 / M4A / OGG / WEBM drag-and-drop & decode
- [ ] Voice Enhancer: Noise reduction, De-esser, 5-band EQ, Compressor, Silence Removal, Before vs After A/B playback
- [ ] Voice Changer: All 8 presets, Pitch/Formant/Tone/Speed/Stability/Clarity/Intensity controls
- [ ] Dialogue Generator: Urdu, Roman Urdu, English, Hindi single & multi-speaker TTS + WAV download
- [ ] Smart Audio Mixer: Drag clip placement, trim, split at playhead, fade in/out, mute/solo, reorder, WAV/MP3 export
- [ ] Sound Library: Preview & insert all 10 procedural SFX + custom SFX import
- [ ] TikTok Studio: 15s / 30s / 60s / Custom durations, backdrop upload, captions, MP3/WAV & 9:16 WebM video export
- [ ] Smart AI Assistant: Natural-language DSP command execution & applied operations log
- [ ] Offline Mode: Reload offline, record/enhance/mix/export & IndexedDB persistence
- [ ] Mobile Responsiveness: Check collapsible drawer, bottom nav bar, and touch targets
