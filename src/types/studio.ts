export type NavRoute =
  | 'dashboard'
  | 'record'
  | 'enhancer'
  | 'changer'
  | 'dialogue'
  | 'mixer'
  | 'library'
  | 'tiktok'
  | 'assistant'
  | 'projects'
  | 'exports'
  | 'settings';

export type VoicePresetId =
  | 'natural'
  | 'deep-male'
  | 'cinematic'
  | 'powerful'
  | 'radio'
  | 'villain'
  | 'soft-emotional'
  | 'narration';

export type DialogueLanguage = 'urdu' | 'roman-urdu' | 'english' | 'hindi';

export type DialogueStyle =
  | 'attitude'
  | 'emotional'
  | 'motivational'
  | 'cinematic'
  | 'royal'
  | 'dark'
  | 'storytelling'
  | 'professional';

export type ExportFormat = 'wav' | 'mp3';

export type AccentTheme = 'violet-blue' | 'electric-blue' | 'royal-purple';

export interface EnhancerSettings {
  enabled: boolean;
  noiseReduction: number; // 0..100
  echoReduction: number; // 0..100
  deEsser: number; // 0..100
  breathReduction: number; // 0..100
  silenceRemoval: boolean;
  lowGain: number; // -12..12 dB
  lowMidGain: number; // -12..12 dB
  midGain: number; // -12..12 dB
  presenceGain: number; // -12..12 dB
  airGain: number; // -12..12 dB
  bassBoost: number; // 0..12 dB
  compressorThreshold: number; // -40..-4 dB
  compressorRatio: number; // 1..12
  normalize: boolean;
  targetPeakDb: number; // -6..-0.3
  reverbMix: number; // 0..70
  echoMix: number; // 0..60
}

export interface VoiceChangerSettings {
  preset: VoicePresetId;
  pitchSemitones: number; // -12..12
  tone: number; // -100..100 (warm/dark <-> bright)
  formant: number; // -100..100 (deep throat <-> light)
  speed: number; // 0.65..1.4
  stability: number; // 0..100 (dynamics smoothing)
  clarity: number; // 0..100
  intensity: number; // 0..100 (wet/dry blend)
}

export interface AudioAnalysisResult {
  duration: number;
  sampleRate: number;
  channels: number;
  peakLinear: number;
  peakDb: number;
  rmsDb: number;
  clippingSamples: number;
  noiseFloorDb: number;
  dynamicRangeDb: number;
  silenceRegions: Array<{ start: number; end: number; duration: number }>;
  suggestions: string[];
}

export interface MixerClip {
  id: string;
  name: string;
  trackType: 'voice' | 'music' | 'sfx';
  audioId: string; // references IndexedDB audio blob key
  duration: number;
  startTime: number; // timeline offset in seconds
  trimStart: number; // clip in-point in seconds
  trimEnd: number; // clip out-point in seconds
  volume: number; // 0..1.5
  pan: number; // -1..1
  fadeIn: number; // seconds
  fadeOut: number; // seconds
  muted: boolean;
  solo: boolean;
  color: string;
  isAiGenerated?: boolean;
}

export interface TikTokCaption {
  id: string;
  start: number;
  end: number;
  text: string;
}

export interface TikTokMetadata {
  soundTitle: string;
  creatorName: string;
  description: string;
  durationMode: '15' | '30' | '60' | 'custom';
  customDuration: number;
  backdropId: string; // built-in path or custom object URL id
  captionStyle: 'bold-center' | 'cinematic-lower' | 'minimal-sub';
  showWaveform: boolean;
  captions: TikTokCaption[];
}

export interface AssistantLogEntry {
  id: string;
  command: string;
  summary: string;
  operations: string[];
  timestamp: string;
}

export interface ProjectHistoryEntry {
  id: string;
  label: string;
  timestamp: string;
  enhancer: EnhancerSettings;
  changer: VoiceChangerSettings;
}

export interface ExportHistoryEntry {
  id: string;
  projectId: string;
  projectName: string;
  fileName: string;
  format: 'wav' | 'mp3' | 'webm';
  sampleRate: number;
  duration: number;
  sizeBytes: number;
  createdAt: string;
  audioId?: string;
}

export interface VoiceProject {
  id: string;
  name: string;
  description: string;
  isSample?: boolean;
  createdAt: string;
  updatedAt: string;
  primaryAudioId: string | null;
  primaryAudioName: string | null;
  primaryAudioDuration: number;
  isAiGenerated?: boolean;
  enhancer: EnhancerSettings;
  changer: VoiceChangerSettings;
  clips: MixerClip[];
  tiktok: TikTokMetadata;
  assistantLog: AssistantLogEntry[];
  history: ProjectHistoryEntry[];
}

export interface StudioSettings {
  appName: string;
  authorName: string;
  authorEmail: string;
  facebookHandle: string;
  tiktokHandle: string;
  contactNote: string;
  customLogoDataUrl: string | null;
  themeMode: 'dark' | 'light';
  accentTheme: AccentTheme;
  language: 'en' | 'ur' | 'roman-ur';
  defaultSampleRate: 44100 | 48000;
  defaultExportFormat: ExportFormat;
  preferOfflineMode: boolean;
}

export interface SfxDefinition {
  id: string;
  name: string;
  category: 'Impact' | 'Transition' | 'Atmosphere' | 'Bass' | 'Intro/Outro';
  duration: number;
  description: string;
}

export const DEFAULT_ENHANCER: EnhancerSettings = {
  enabled: true,
  noiseReduction: 25,
  echoReduction: 15,
  deEsser: 20,
  breathReduction: 15,
  silenceRemoval: false,
  lowGain: 1.5,
  lowMidGain: -1,
  midGain: 0.5,
  presenceGain: 2.5,
  airGain: 1.5,
  bassBoost: 2,
  compressorThreshold: -20,
  compressorRatio: 3.5,
  normalize: true,
  targetPeakDb: -1,
  reverbMix: 0,
  echoMix: 0,
};

export const DEFAULT_CHANGER: VoiceChangerSettings = {
  preset: 'natural',
  pitchSemitones: 0,
  tone: 0,
  formant: 0,
  speed: 1,
  stability: 45,
  clarity: 40,
  intensity: 100,
};

export const VOICE_PRESETS: Record<
  VoicePresetId,
  { name: string; subtitle: string; settings: Omit<VoiceChangerSettings, 'preset'>; reverbMix?: number; bassBoost?: number }
> = {
  natural: {
    name: 'Natural Preserve',
    subtitle: 'Keeps your authentic timbre with clean polish',
    settings: { pitchSemitones: 0, tone: 0, formant: 0, speed: 1, stability: 45, clarity: 50, intensity: 85 },
  },
  'deep-male': {
    name: 'Deep Male',
    subtitle: 'Lower pitch & warm chest resonance',
    settings: { pitchSemitones: -3.2, tone: -35, formant: -32, speed: 0.96, stability: 65, clarity: 48, intensity: 100 },
    bassBoost: 5,
  },
  cinematic: {
    name: 'Cinematic Trailer',
    subtitle: 'Epic weight, wide presence & subtle hall depth',
    settings: { pitchSemitones: -2.5, tone: -20, formant: -26, speed: 0.93, stability: 72, clarity: 68, intensity: 100 },
    reverbMix: 22,
    bassBoost: 6,
  },
  powerful: {
    name: 'Powerful Voice',
    subtitle: 'Punchy midrange authority with tight dynamics',
    settings: { pitchSemitones: -1.4, tone: 12, formant: -18, speed: 1.0, stability: 82, clarity: 78, intensity: 100 },
    bassBoost: 4.5,
  },
  radio: {
    name: 'Broadcast Radio',
    subtitle: 'Classic FM proximity warmth & crisp top end',
    settings: { pitchSemitones: -0.5, tone: 25, formant: -10, speed: 1.02, stability: 90, clarity: 85, intensity: 100 },
    bassBoost: 3.5,
  },
  villain: {
    name: 'Dark Villain',
    subtitle: 'Deep brooding shadow tone with eerie resonance',
    settings: { pitchSemitones: -4.8, tone: -58, formant: -45, speed: 0.9, stability: 75, clarity: 55, intensity: 100 },
    reverbMix: 30,
    bassBoost: 7,
  },
  'soft-emotional': {
    name: 'Soft Emotional',
    subtitle: 'Intimate warm air & gentle dynamic flow',
    settings: { pitchSemitones: 0.4, tone: -18, formant: 8, speed: 0.95, stability: 35, clarity: 62, intensity: 90 },
    reverbMix: 18,
    bassBoost: 1.5,
  },
  narration: {
    name: 'Pro Narration',
    subtitle: 'Balanced storytelling clarity for reels & docs',
    settings: { pitchSemitones: -0.8, tone: 5, formant: -6, speed: 0.98, stability: 76, clarity: 74, intensity: 95 },
    reverbMix: 8,
    bassBoost: 2.5,
  },
};

export const DEFAULT_SETTINGS: StudioSettings = {
  appName: 'Aryan AI Voice Studio',
  authorName: 'Aryan Jan Baloch',
  authorEmail: 'balocharyanjan@gmail.com',
  facebookHandle: 'Aryan Jan Baloch',
  tiktokHandle: 'pgl.03',
  contactNote: 'For more invention contact.',
  customLogoDataUrl: null,
  themeMode: 'dark',
  accentTheme: 'violet-blue',
  language: 'en',
  defaultSampleRate: 48000,
  defaultExportFormat: 'wav',
  preferOfflineMode: false,
};

export const DEFAULT_TIKTOK: TikTokMetadata = {
  soundTitle: 'Original Sound - Aryan AI Voice Studio',
  creatorName: 'pgl.03',
  description: 'Created with Aryan AI Voice Studio by Aryan Jan Baloch',
  durationMode: '15',
  customDuration: 15,
  backdropId: 'dark-atmosphere',
  captionStyle: 'bold-center',
  showWaveform: true,
  captions: [],
};
