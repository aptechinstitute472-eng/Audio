import React, { useRef, useState } from 'react';
import { Download, MessageSquareText, Play, Plus, Send, Square, Trash2, Wand2 } from 'lucide-react';
import { DialogueLanguage, DialogueStyle } from '../types/studio';
import { generateDialogueScript, generateDialogueTTS } from '../lib/api';
import { base64ToBlob, triggerDownload } from '../lib/audioEngine';

interface DialogueGeneratorViewProps {
  isOnline: boolean;
  aiConfigured: boolean;
  onUseAudio: (blob: Blob, name: string, isAiGenerated: boolean, addToMixer: boolean) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'error' | 'success') => void;
}

const VOICES = [
  { id: 'Charon', label: 'Charon (Deep & Cinematic)' },
  { id: 'Fenrir', label: 'Fenrir (Bold & Intense)' },
  { id: 'Puck', label: 'Puck (Energetic & Clear)' },
  { id: 'Kore', label: 'Kore (Expressive & Warm)' },
  { id: 'Zephyr', label: 'Zephyr (Soft & Natural)' },
];

const LANGUAGES: Array<{ id: DialogueLanguage; label: string }> = [
  { id: 'roman-urdu', label: 'Roman Urdu' },
  { id: 'urdu', label: 'Urdu (اردو)' },
  { id: 'english', label: 'English' },
  { id: 'hindi', label: 'Hindi (हिन्दी)' },
];

const STYLES: Array<{ id: DialogueStyle; label: string }> = [
  { id: 'attitude', label: 'Attitude' },
  { id: 'emotional', label: 'Emotional' },
  { id: 'motivational', label: 'Motivational' },
  { id: 'cinematic', label: 'Cinematic' },
  { id: 'royal', label: 'Royal' },
  { id: 'dark', label: 'Dark' },
  { id: 'storytelling', label: 'Storytelling' },
  { id: 'professional', label: 'Professional' },
];

export const DialogueGeneratorView: React.FC<DialogueGeneratorViewProps> = ({
  isOnline,
  aiConfigured,
  onUseAudio,
  onNotify,
}) => {
  const [mode, setMode] = useState<'single' | 'dialogue'>('single');
  const [language, setLanguage] = useState<DialogueLanguage>('roman-urdu');
  const [style, setStyle] = useState<DialogueStyle>('cinematic');
  const [voice, setVoice] = useState('Charon');
  const [text, setText] = useState(
    'Khamoshi kamzori nahi hoti... jab sahi waqt aata hai, to lafz nahi, misaal bolti hai.'
  );
  const [scriptTopic, setScriptTopic] = useState('');
  const [lines, setLines] = useState<Array<{ id: string; speaker: string; text: string; voice: string; style: DialogueStyle }>>([
    { id: 'l1', speaker: 'Aryan', text: 'Log tumhare khwab par hanste hain, kyunki unka hausla chhota hota hai.', voice: 'Charon', style: 'attitude' },
    { id: 'l2', speaker: 'Narrator', text: 'Lekin asli badshah shor nahi machata — woh apni mehnat se jawab deta hai.', voice: 'Fenrir', style: 'cinematic' },
  ]);

  const [generating, setGenerating] = useState(false);
  const [writingScript, setWritingScript] = useState(false);
  const [generatedBlob, setGeneratedBlob] = useState<Blob | null>(null);
  const [generatedUrl, setGeneratedUrl] = useState<string | null>(null);
  const [disclosure, setDisclosure] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  const handleWriteScript = async () => {
    if (!scriptTopic.trim()) {
      onNotify('Enter a short topic or mood first (e.g., "silent success", "loyalty").', 'info');
      return;
    }
    setWritingScript(true);
    setError(null);
    try {
      const res = await generateDialogueScript({
        topic: scriptTopic.trim(),
        language,
        style,
        durationSec: 15,
      });
      if (mode === 'single') setText(res);
      else {
        setLines((prev) => [
          ...prev,
          { id: `l_${Date.now()}`, speaker: 'Speaker', text: res, voice, style },
        ]);
      }
      onNotify('Script drafted! Review or edit it before generating speech.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Script writer unavailable.');
    } finally {
      setWritingScript(false);
    }
  };

  const handleGenerate = async () => {
    if (!isOnline) {
      setError('You are offline. AI Text-to-Speech requires Online Mode; offline recording and DSP editing remain active.');
      return;
    }
    setGenerating(true);
    setError(null);
    try {
      const res = await generateDialogueTTS({
        mode,
        text: mode === 'single' ? text : undefined,
        language,
        style,
        voice,
        lines: mode === 'dialogue' ? lines : undefined,
      });
      const blob = base64ToBlob(res.audioBase64, res.mimeType || 'audio/wav');
      if (generatedUrl) URL.revokeObjectURL(generatedUrl);
      const url = URL.createObjectURL(blob);
      setGeneratedBlob(blob);
      setGeneratedUrl(url);
      setDisclosure(res.disclosure);
      onNotify('AI dialogue audio generated cleanly!', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate speech.');
    } finally {
      setGenerating(false);
    }
  };

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el || !generatedUrl) return;
    if (isPlaying) {
      el.pause();
      el.currentTime = 0;
      setIsPlaying(false);
    } else {
      el.play().catch(() => {});
      setIsPlaying(true);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">AI Dialogue Generator</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Generate expressive single-voice narration or dual-speaker cinematic dialogue in Urdu, Roman Urdu, English, and Hindi.
          </p>
        </div>

        <div className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-white/[0.06] p-1">
          <button
            type="button"
            onClick={() => setMode('single')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition whitespace-nowrap ${
              mode === 'single' ? 'bg-white dark:bg-[#1C1C29] text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Single Voice
          </button>
          <button
            type="button"
            onClick={() => setMode('dialogue')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition whitespace-nowrap ${
              mode === 'dialogue' ? 'bg-white dark:bg-[#1C1C29] text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Multi-Speaker
          </button>
        </div>
      </div>

      {!isOnline && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
          Offline Mode is active. Connect to the internet to synthesize AI speech via Gemini 3.8 TTS.
        </div>
      )}

      {isOnline && !aiConfigured && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
          Server AI TTS key is not configured. Check your server environment or use Record Studio offline.
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-400">{error}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Main Composer */}
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-6 space-y-5">
          {/* Quick Script Assistant */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={scriptTopic}
              onChange={(e) => setScriptTopic(e.target.value)}
              placeholder="Optional: draft a script idea (e.g. silent hard work, royal attitude)..."
              className="flex-1 min-w-[200px] rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-3 py-2 text-xs text-slate-900 dark:text-white outline-none focus:border-[#7C3AED]"
            />
            <button
              type="button"
              onClick={handleWriteScript}
              disabled={writingScript || !isOnline}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/15 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-50 whitespace-nowrap"
            >
              <Wand2 className="h-3.5 w-3.5" />
              <span>{writingScript ? 'Writing...' : 'Draft Script'}</span>
            </button>
          </div>

          {mode === 'single' ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="dialogue-text" className="font-medium text-slate-700 dark:text-slate-300">
                  Dialogue Script
                </label>
                <span className="font-mono tabular-nums text-slate-500">{text.length} / 2500</span>
              </div>
              <textarea
                id="dialogue-text"
                dir={language === 'urdu' ? 'rtl' : 'ltr'}
                rows={6}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Write your dialogue in Urdu, Roman Urdu, English, or Hindi..."
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] p-4 text-sm leading-relaxed text-slate-900 dark:text-white outline-none focus:border-[#7C3AED]"
              />
            </div>
          ) : (
            <div className="space-y-3">
              {lines.map((line, idx) => (
                <div key={line.id} className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0D0D14] p-3 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      value={line.speaker}
                      onChange={(e) => {
                        const val = e.target.value;
                        setLines((prev) => prev.map((l) => (l.id === line.id ? { ...l, speaker: val } : l)));
                      }}
                      className="w-28 rounded-md border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161620] px-2.5 py-1 text-xs font-medium text-slate-900 dark:text-white"
                      placeholder="Speaker"
                    />
                    <select
                      value={line.voice}
                      onChange={(e) => {
                        const val = e.target.value;
                        setLines((prev) => prev.map((l) => (l.id === line.id ? { ...l, voice: val } : l)));
                      }}
                      className="rounded-md border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161620] px-2 py-1 text-xs text-slate-900 dark:text-white"
                    >
                      {VOICES.map((v) => <option key={v.id} value={v.id}>{v.id}</option>)}
                    </select>
                    <select
                      value={line.style}
                      onChange={(e) => {
                        const val = e.target.value as DialogueStyle;
                        setLines((prev) => prev.map((l) => (l.id === line.id ? { ...l, style: val } : l)));
                      }}
                      className="rounded-md border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161620] px-2 py-1 text-xs text-slate-900 dark:text-white"
                    >
                      {STYLES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                    </select>
                    {lines.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                        className="ml-auto text-slate-400 hover:text-red-400"
                        aria-label="Remove line"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={2}
                    value={line.text}
                    onChange={(e) => {
                      const val = e.target.value;
                      setLines((prev) => prev.map((l) => (l.id === line.id ? { ...l, text: val } : l)));
                    }}
                    className="w-full rounded-md border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161620] p-2.5 text-xs text-slate-900 dark:text-white outline-none"
                    placeholder="Enter spoken dialogue line..."
                  />
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setLines((prev) => [
                    ...prev,
                    { id: `l_${Date.now()}`, speaker: `Speaker ${prev.length + 1}`, text: '', voice: 'Kore', style },
                  ])
                }
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#7C3AED] dark:text-[#A78BFA] hover:underline"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Speaker Line</span>
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <span className="text-[11px] text-slate-500">
              AI-generated speech is disclosed cleanly for ethical publishing.
            </span>
            <button
              type="button"
              onClick={handleGenerate}
              disabled={generating || !isOnline}
              className="inline-flex items-center gap-2 rounded-lg bg-[#7C3AED] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#6D28D9] disabled:opacity-50 whitespace-nowrap"
            >
              <MessageSquareText className="h-4 w-4" />
              <span>{generating ? 'Synthesizing Audio...' : 'Generate Speech'}</span>
            </button>
          </div>
        </div>

        {/* Voice & Style Settings */}
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Voice Direction</h2>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400">Language</label>
              <div className="grid grid-cols-2 gap-2">
                {LANGUAGES.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => setLanguage(l.id)}
                    className={`rounded-lg border px-3 py-2 text-xs font-medium transition whitespace-nowrap ${
                      language === l.id
                        ? 'border-[#7C3AED] bg-[#7C3AED]/15 text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="tts-voice" className="text-xs font-medium text-slate-500 dark:text-slate-400">Narrator Voice</label>
              <select
                id="tts-voice"
                value={voice}
                onChange={(e) => setVoice(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-3 py-2 text-xs text-slate-900 dark:text-white"
              >
                {VOICES.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400">Delivery Style</label>
              <div className="grid grid-cols-2 gap-1.5">
                {STYLES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setStyle(s.id)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition whitespace-nowrap ${
                      style === s.id
                        ? 'border-[#3B82F6] bg-[#3B82F6]/15 text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {generatedBlob && generatedUrl && (
            <div className="rounded-xl border border-[#7C3AED]/40 bg-white dark:bg-[#111118] p-5 space-y-3">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">Generated Output</div>
              {disclosure && <p className="text-[11px] text-slate-500 dark:text-slate-400">{disclosure}</p>}
              <audio
                ref={audioRef}
                src={generatedUrl}
                onEnded={() => setIsPlaying(false)}
                className="w-full"
                controls
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={togglePlay}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B82F6] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#2563EB] whitespace-nowrap"
                >
                  {isPlaying ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  <span>{isPlaying ? 'Stop' : 'Preview'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => triggerDownload(generatedBlob, `aryan-dialogue-${style}.wav`)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/15 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>WAV</span>
                </button>
                <button
                  type="button"
                  onClick={() => onUseAudio(generatedBlob, `AI Dialogue (${style}).wav`, true, true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#7C3AED] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#6D28D9] whitespace-nowrap"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Send to Studio</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
