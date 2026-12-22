import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Shared Gemini client for text/assistant tasks
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta Gemini client for TTS and audio transcription
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const app = express();
app.use(express.json({ limit: '25mb' }));

function getGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 503,
      message: 'AI features are not configured on this server. Offline studio tools remain fully available.',
    };
  }
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      message: 'AI quota reached for the moment. Wait a few seconds and retry, or check your key quota in Settings > Secrets.',
    };
  }
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      message: 'The configured API key was rejected. Check Settings > Secrets to verify it.',
    };
  }
  if (lower.includes('404') || lower.includes('not_found')) {
    return {
      status: 404,
      message: `The requested AI model endpoint was not found: ${raw}`,
    };
  }
  return {
    status: 500,
    message: raw || 'An unexpected AI server error occurred.',
  };
}

const LANGUAGE_MAP: Record<string, string> = {
  urdu: 'ur-PK',
  'roman-urdu': 'ur-PK',
  english: 'en-US',
  hindi: 'hi-IN',
};

const STYLE_DIRECTIVES: Record<string, string> = {
  attitude: 'Confident, bold, commanding attitude with punchy pauses and swagger',
  emotional: 'Deeply heartfelt, tender, expressive, slightly trembling emotional delivery',
  motivational: 'Inspiring, energetic, resolute motivational speaker with rising conviction',
  cinematic: 'Epic movie-trailer narrator, deep deliberate cadence, dramatic weight and gravity',
  royal: 'Regal, dignified, composed, noble tone with measured authority',
  dark: 'Brooding, mysterious, shadowed villain-like intensity, slow and gripping',
  storytelling: 'Warm, immersive, captivating storyteller with natural pacing and color',
  professional: 'Crisp, clear, articulate broadcast-grade studio narration',
};

const VALID_VOICES = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    aiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0),
    rvcBackendUrl: process.env.RVC_BACKEND_URL?.trim() || null,
    timestamp: new Date().toISOString(),
  });
});

// Real AI Text-to-Speech Dialogue Generator (Gemini 3.8 TTS)
app.post('/api/ai/tts', async (req, res) => {
  try {
    const body = req.body ?? {};
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    const language = typeof body.language === 'string' ? body.language : 'english';
    const style = typeof body.style === 'string' ? body.style : 'cinematic';
    const voice = typeof body.voice === 'string' && VALID_VOICES.has(body.voice) ? body.voice : 'Charon';
    const mode = body.mode === 'dialogue' ? 'dialogue' : 'single';
    const lines = Array.isArray(body.lines) ? body.lines : [];

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server. Switch to Online Mode with a valid server key or record/import your own audio offline.',
      });
      return;
    }

    const langCode = LANGUAGE_MAP[language] || 'en-US';
    const styleDirection = STYLE_DIRECTIVES[style] || STYLE_DIRECTIVES.cinematic;

    if (mode === 'dialogue' && lines.length >= 2) {
      const cleanedLines = lines
        .slice(0, 12)
        .map((line: { speaker?: string; text?: string; voice?: string; style?: string }) => ({
          speaker: (line.speaker || 'Speaker 1').trim().slice(0, 30),
          text: (line.text || '').trim().slice(0, 600),
          voice: line.voice && VALID_VOICES.has(line.voice) ? line.voice : 'Charon',
          style: line.style && STYLE_DIRECTIVES[line.style] ? STYLE_DIRECTIVES[line.style] : styleDirection,
        }))
        .filter((l: { text: string }) => l.text.length > 0);

      if (cleanedLines.length < 2) {
        res.status(400).json({ error: 'Dialogue mode requires at least two non-empty speaker lines.' });
        return;
      }

      const uniqueSpeakers = new Map<string, string>();
      for (const l of cleanedLines) {
        if (!uniqueSpeakers.has(l.speaker)) {
          uniqueSpeakers.set(l.speaker, l.voice);
        }
      }

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-tts',
        input: cleanedLines.map((l: { speaker: string; text: string; style: string }) => ({
          type: 'text',
          text: `${l.speaker}: ${l.text}`,
          annotations: [
            {
              type: 'speech_metadata',
              speaker: l.speaker,
              style: l.style,
            },
          ],
        })),
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: {
            speakers: Array.from(uniqueSpeakers.entries()).map(([speaker, spVoice]) => ({
              speaker,
              voice: spVoice,
            })),
          },
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: 'The TTS model did not return audio data. Try simplifying the dialogue lines.' });
        return;
      }

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
        model: 'gemini-3.8-flash-tts',
        language: langCode,
        style,
        disclosure: 'AI-generated speech synthesized with Gemini 3.8 TTS.',
      });
      return;
    }

    if (!text) {
      res.status(400).json({ error: 'Please enter dialogue text before generating speech.' });
      return;
    }
    if (text.length > 2500) {
      res.status(400).json({ error: 'Text exceeds the 2,500-character limit per generation.' });
      return;
    }

    const extraNote = language === 'roman-urdu'
      ? ' Pronounce naturally in Urdu/Pakistani Roman Urdu phonetics.'
      : '';

    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text,
          annotations: [
            {
              type: 'speech_metadata',
              style: `${styleDirection}.${extraNote}`,
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: langCode,
            voice,
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: 'The TTS model did not return audio data. Please try again.' });
      return;
    }

    res.json({
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
      model: 'gemini-3.8-flash-lite-tts',
      voice,
      language: langCode,
      style,
      disclosure: 'AI-generated speech synthesized with Gemini 3.8 TTS.',
    });
  } catch (err) {
    const { status, message } = getGeminiError(err);
    res.status(status).json({ error: message });
  }
});

// Real AI Audio Transcription (for TikTok Auto-Captions)
app.post('/api/ai/transcribe', async (req, res) => {
  try {
    const body = req.body ?? {};
    const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64 : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType : 'audio/wav';

    if (!audioBase64) {
      res.status(400).json({ error: 'Audio data is required for transcription.' });
      return;
    }

    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        {
          type: 'audio',
          data: audioBase64,
          mime_type: mimeType,
        },
        {
          type: 'text',
          text: 'Transcribe this spoken audio accurately in its original language (Urdu, Roman Urdu, English, or Hindi). Return only the spoken transcript.',
        },
      ],
      store: false,
    });

    res.json({
      text: (interaction.output_text || '').trim(),
      model: 'gemini-3.5-transcribe',
    });
  } catch (err) {
    const { status, message } = getGeminiError(err);
    res.status(status).json({ error: message });
  }
});

// Smart AI Dialogue Script Writer
app.post('/api/ai/script', async (req, res) => {
  try {
    const body = req.body ?? {};
    const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
    const language = typeof body.language === 'string' ? body.language : 'roman-urdu';
    const style = typeof body.style === 'string' ? body.style : 'cinematic';
    const durationSec = Number(body.durationSec || 15);

    if (!topic) {
      res.status(400).json({ error: 'Please provide a brief topic or mood for the script.' });
      return;
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You write punchy, original, dramatic short-form voiceover scripts tailored for TikTok Original Sounds. Return ONLY the spoken dialogue lines without stage directions, markdown, or titles.',
      input: `Write a ${durationSec}-second voiceover script in ${language} with a "${style}" tone about: ${topic}. Keep it impactful, natural, and original.`,
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    });

    res.json({ script: (interaction.output_text || '').trim() });
  } catch (err) {
    const { status, message } = getGeminiError(err);
    res.status(status).json({ error: message });
  }
});

// Smart AI Audio Assistant — converts natural language commands into real executable DSP parameters
app.post('/api/ai/assistant', async (req, res) => {
  try {
    const body = req.body ?? {};
    const command = typeof body.command === 'string' ? body.command.trim() : '';
    const analysis = body.analysis ?? null;
    const currentEnhancer = body.currentEnhancer ?? null;
    const currentChanger = body.currentChanger ?? null;

    if (!command) {
      res.status(400).json({ error: 'Enter a command for the Smart Audio Assistant.' });
      return;
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a senior mastering & DSP audio engineer inside Aryan AI Voice Studio. Given a user command and optional audio analysis metrics, return exact executable DSP parameters as JSON. Never invent fake operations; only set parameters within the allowed schema ranges. Explain honestly what DSP operations are being applied.',
      input: JSON.stringify({
        userCommand: command,
        audioAnalysis: analysis,
        currentEnhancer,
        currentChanger,
        availableSfxIds: [
          'cinematic-impact',
          'bass-drop',
          'whoosh',
          'dramatic-transition',
          'dark-atmosphere',
          'deep-boom',
          'sub-intro',
          'outro-hit',
          'tension-riser',
          'cinematic-braam',
        ],
        availableVoicePresets: [
          'natural',
          'deep-male',
          'cinematic',
          'powerful',
          'radio',
          'villain',
          'soft-emotional',
          'narration',
        ],
      }),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string', description: 'Short plain-English summary of changes applied.' },
            operationsApplied: {
              type: 'array',
              items: { type: 'string' },
              description: 'Concise list of exact audio operations applied.',
            },
            enhancer: {
              type: 'object',
              properties: {
                enabled: { type: 'boolean' },
                noiseReduction: { type: 'number', description: '0 to 100' },
                echoReduction: { type: 'number', description: '0 to 100' },
                deEsser: { type: 'number', description: '0 to 100' },
                breathReduction: { type: 'number', description: '0 to 100' },
                silenceRemoval: { type: 'boolean' },
                lowGain: { type: 'number', description: '-12 to 12 dB' },
                lowMidGain: { type: 'number', description: '-12 to 12 dB' },
                midGain: { type: 'number', description: '-12 to 12 dB' },
                presenceGain: { type: 'number', description: '-12 to 12 dB' },
                airGain: { type: 'number', description: '-12 to 12 dB' },
                bassBoost: { type: 'number', description: '0 to 12 dB' },
                compressorThreshold: { type: 'number', description: '-40 to -4 dB' },
                compressorRatio: { type: 'number', description: '1 to 12' },
                normalize: { type: 'boolean' },
                targetPeakDb: { type: 'number', description: '-6 to -0.3 dBFS' },
                reverbMix: { type: 'number', description: '0 to 70 percent' },
                echoMix: { type: 'number', description: '0 to 60 percent' },
              },
            },
            changer: {
              type: 'object',
              properties: {
                preset: {
                  type: 'string',
                  description: 'One of natural, deep-male, cinematic, powerful, radio, villain, soft-emotional, narration',
                },
                pitchSemitones: { type: 'number', description: '-12 to 12' },
                tone: { type: 'number', description: '-100 to 100' },
                formant: { type: 'number', description: '-100 to 100' },
                speed: { type: 'number', description: '0.65 to 1.4' },
                stability: { type: 'number', description: '0 to 100' },
                clarity: { type: 'number', description: '0 to 100' },
                intensity: { type: 'number', description: '0 to 100' },
              },
            },
            addSfxIds: {
              type: 'array',
              items: { type: 'string' },
              description: 'Optional SFX IDs to add to the mixer timeline.',
            },
            tiktokTargetDuration: {
              type: 'number',
              description: 'Optional target TikTok duration in seconds (15, 30, or 60).',
            },
          },
          required: ['summary', 'operationsApplied'],
        },
      },
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    });

    const jsonText = interaction.output_text?.trim() || '{}';
    const plan = JSON.parse(jsonText);
    res.json({ plan, model: 'gemini-helium' });
  } catch (err) {
    const { status, message } = getGeminiError(err);
    res.status(status).json({ error: message });
  }
});

// Optional external RVC / Python FastAPI inference status probe
app.get('/api/rvc/status', async (_req, res) => {
  const url = process.env.RVC_BACKEND_URL?.trim();
  if (!url) {
    res.json({
      connected: false,
      configured: false,
      message: 'No external RVC FastAPI backend URL is configured. Using real client-side Web Audio DSP transformation. Set RVC_BACKEND_URL to connect a local PyTorch/RVC server.',
    });
    return;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const resp = await fetch(`${url.replace(/\/$/, '')}/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!resp.ok) {
      res.json({
        connected: false,
        configured: true,
        url,
        message: `RVC backend at ${url} responded with HTTP ${resp.status}.`,
      });
      return;
    }
    const data = await resp.json();
    res.json({ connected: true, configured: true, url, info: data });
  } catch {
    res.json({
      connected: false,
      configured: true,
      url,
      message: `Cannot reach RVC backend at ${url}. Start the Python server in /backend/main.py.`,
    });
  }
});

// Proxy RVC conversion only when a real backend is configured
app.post('/api/rvc/convert', async (req, res) => {
  const url = process.env.RVC_BACKEND_URL?.trim();
  if (!url) {
    res.status(503).json({
      error: 'External RVC model server is not configured. Please install and launch the Python FastAPI backend in /backend/ or use the built-in real DSP Voice Transformation engine.',
    });
    return;
  }
  try {
    const resp = await fetch(`${url.replace(/\/$/, '')}/convert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body),
    });
    const text = await resp.text();
    res.status(resp.status).type('application/json').send(text);
  } catch (err) {
    res.status(502).json({
      error: `Failed to reach RVC backend at ${url}: ${err instanceof Error ? err.message : String(err)}`,
    });
  }
});

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (req, res) => {
        if (req.path.startsWith('/api/')) {
          res.status(404).json({ error: 'API route not found' });
          return;
        }
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Aryan AI Voice Studio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
