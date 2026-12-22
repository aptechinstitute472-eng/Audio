import {
  AudioAnalysisResult,
  DialogueLanguage,
  DialogueStyle,
  EnhancerSettings,
  VoiceChangerSettings,
} from '../types/studio';

export interface ServerHealth {
  ok: boolean;
  aiConfigured: boolean;
  rvcBackendUrl: string | null;
}

export async function fetchServerHealth(): Promise<ServerHealth> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return { ok: false, aiConfigured: false, rvcBackendUrl: null };
    return await res.json();
  } catch {
    return { ok: false, aiConfigured: false, rvcBackendUrl: null };
  }
}

export interface TTSRequestPayload {
  mode: 'single' | 'dialogue';
  text?: string;
  language: DialogueLanguage;
  style: DialogueStyle;
  voice?: string;
  lines?: Array<{ speaker: string; text: string; voice: string; style: DialogueStyle }>;
}

export interface TTSResponsePayload {
  audioBase64: string;
  mimeType: string;
  model: string;
  voice?: string;
  language: string;
  style: string;
  disclosure: string;
}

export async function generateDialogueTTS(payload: TTSRequestPayload): Promise<TTSResponsePayload> {
  const res = await fetch('/api/ai/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `TTS request failed (HTTP ${res.status})`);
  return data;
}

export async function generateDialogueScript(params: {
  topic: string;
  language: DialogueLanguage;
  style: DialogueStyle;
  durationSec: number;
}): Promise<string> {
  const res = await fetch('/api/ai/script', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Script generation failed (HTTP ${res.status})`);
  return data.script || '';
}

export async function transcribeAudioBase64(audioBase64: string, mimeType: string): Promise<string> {
  const res = await fetch('/api/ai/transcribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ audioBase64, mimeType }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Transcription failed (HTTP ${res.status})`);
  return data.text || '';
}

export interface AssistantActionPlan {
  summary: string;
  operationsApplied: string[];
  enhancer?: Partial<EnhancerSettings>;
  changer?: Partial<VoiceChangerSettings>;
  addSfxIds?: string[];
  tiktokTargetDuration?: number;
}

export async function runSmartAudioAssistant(params: {
  command: string;
  analysis: AudioAnalysisResult | null;
  currentEnhancer: EnhancerSettings;
  currentChanger: VoiceChangerSettings;
}): Promise<{ plan: AssistantActionPlan; model: string }> {
  const res = await fetch('/api/ai/assistant', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Assistant failed (HTTP ${res.status})`);
  return data;
}

export interface RvcStatus {
  connected: boolean;
  configured: boolean;
  url?: string;
  message?: string;
  info?: Record<string, unknown>;
}

export async function fetchRvcStatus(): Promise<RvcStatus> {
  try {
    const res = await fetch('/api/rvc/status');
    return await res.json();
  } catch {
    return {
      connected: false,
      configured: false,
      message: 'Offline — cannot probe external RVC backend. Client-side DSP voice transformation remains active.',
    };
  }
}
