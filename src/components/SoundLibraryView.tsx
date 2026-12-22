import React, { useRef, useState } from 'react';
import { Download, Play, Plus, Square, Upload } from 'lucide-react';
import { SfxDefinition } from '../types/studio';
import { generateSfxBlob, generateSfxBuffer, SFX_DEFINITIONS } from '../lib/sfxLibrary';
import { decodeBlobToAudioBuffer, getAudioContext, triggerDownload } from '../lib/audioEngine';

interface SoundLibraryViewProps {
  onAddToMixer: (audioId: string, blob: Blob, name: string, buffer: AudioBuffer, trackType: 'sfx' | 'music') => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'error' | 'success') => void;
}

const CATEGORIES: Array<'All' | SfxDefinition['category']> = ['All', 'Impact', 'Bass', 'Transition', 'Atmosphere', 'Intro/Outro'];

export const SoundLibraryView: React.FC<SoundLibraryViewProps> = ({ onAddToMixer, onNotify }) => {
  const [category, setCategory] = useState<'All' | SfxDefinition['category']>('All');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [customItems, setCustomItems] = useState<Array<{ id: string; name: string; duration: number; blob: Blob; buffer: AudioBuffer }>>([]);

  const srcRef = useRef<AudioBufferSourceNode | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const filtered = category === 'All' ? SFX_DEFINITIONS : SFX_DEFINITIONS.filter((s) => s.category === category);

  const stop = () => {
    if (srcRef.current) {
      try {
        srcRef.current.stop();
      } catch {
        // ignore
      }
      srcRef.current = null;
    }
    setPlayingId(null);
  };

  const previewBuffer = (id: string, buf: AudioBuffer) => {
    stop();
    const ctx = getAudioContext();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    srcRef.current = src;
    setPlayingId(id);
    src.start(0);
    src.onended = () => {
      if (srcRef.current === src) setPlayingId(null);
    };
  };

  const handlePreview = async (id: string) => {
    if (playingId === id) {
      stop();
      return;
    }
    setBusyId(id);
    try {
      const buf = await generateSfxBuffer(id);
      previewBuffer(id, buf);
    } finally {
      setBusyId(null);
    }
  };

  const handleAdd = async (id: string) => {
    setBusyId(id);
    try {
      const { blob, buffer, def } = await generateSfxBlob(id);
      await onAddToMixer(`sfx_${id}_${Date.now()}`, blob, `${def.name}.wav`, buffer, 'sfx');
    } finally {
      setBusyId(null);
    }
  };

  const handleDownload = async (id: string) => {
    setBusyId(id);
    try {
      const { blob, def } = await generateSfxBlob(id);
      triggerDownload(blob, `${def.id}.wav`);
    } finally {
      setBusyId(null);
    }
  };

  const handleImportCustom = async (file: File) => {
    try {
      const buffer = await decodeBlobToAudioBuffer(file);
      const id = `custom_sfx_${Date.now()}`;
      setCustomItems((prev) => [{ id, name: file.name, duration: buffer.duration, blob: file, buffer }, ...prev]);
      onNotify(`Imported custom sound "${file.name}". Ready to preview or add to the mixer.`, 'success');
    } catch {
      onNotify(`Unsupported audio format: "${file.name}".`, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">Cinematic Sound Effects</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Royalty-free procedural studio effects synthesized locally offline in Web Audio — zero external downloads required.
          </p>
        </div>
        <div>
          <input
            ref={fileRef}
            type="file"
            accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleImportCustom(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg bg-[#7C3AED] px-4 py-2 text-xs font-medium text-white hover:bg-[#6D28D9] whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Import Custom SFX</span>
          </button>
        </div>
      </div>

      {/* Category Filter Bar */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-white/[0.05] p-1 w-fit">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCategory(c)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition whitespace-nowrap ${
              category === c
                ? 'bg-white dark:bg-[#1C1C29] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {/* Built-in Effects Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {filtered.map((sfx) => {
          const isPlaying = playingId === sfx.id;
          return (
            <div
              key={sfx.id}
              className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-4"
            >
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => handlePreview(sfx.id)}
                  disabled={busyId === sfx.id}
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg transition ${
                    isPlaying
                      ? 'bg-[#3B82F6] text-white'
                      : 'bg-slate-100 dark:bg-white/[0.08] text-slate-800 dark:text-white hover:bg-[#7C3AED] hover:text-white'
                  }`}
                  aria-label={isPlaying ? `Stop ${sfx.name}` : `Play ${sfx.name}`}
                >
                  {isPlaying ? <Square className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                </button>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">{sfx.name}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {sfx.category} · <span className="font-mono tabular-nums">{sfx.duration.toFixed(1)}s</span> · {sfx.description}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDownload(sfx.id)}
                  className="rounded-lg border border-slate-200 dark:border-white/10 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                  title="Download WAV"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleAdd(sfx.id)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#7C3AED]/15 border border-[#7C3AED]/35 px-3 py-2 text-xs font-medium text-[#7C3AED] dark:text-[#C4B5FD] hover:bg-[#7C3AED] hover:text-white transition whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Custom Imported SFX */}
      {customItems.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Imported Custom Audio Assets</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {customItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-4"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => (playingId === item.id ? stop() : previewBuffer(item.id, item.buffer))}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-white/[0.08] text-slate-800 dark:text-white hover:bg-[#7C3AED] hover:text-white"
                  >
                    {playingId === item.id ? <Square className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                  </button>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-white truncate">{item.name}</div>
                    <div className="font-mono tabular-nums text-xs text-slate-500">{item.duration.toFixed(1)}s</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onAddToMixer(item.id, item.blob, item.name, item.buffer, 'sfx')}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#7C3AED] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#6D28D9] whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add to Mix</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
