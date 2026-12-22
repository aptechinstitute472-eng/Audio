import React, { useEffect, useRef, useState } from 'react';
import { Cpu, Play, Radio, RefreshCw, Square } from 'lucide-react';
import {
  DEFAULT_CHANGER,
  EnhancerSettings,
  VOICE_PRESETS,
  VoiceChangerSettings,
  VoicePresetId,
} from '../types/studio';
import { fetchRvcStatus, RvcStatus } from '../lib/api';
import { extractWaveformPeaks, getAudioContext, renderEnhancedVoice } from '../lib/audioEngine';
import { WaveformCanvas } from './WaveformCanvas';
import { StudioSlider } from './AudioControls';

interface VoiceChangerViewProps {
  rawBuffer: AudioBuffer | null;
  processedBuffer: AudioBuffer | null;
  enhancer: EnhancerSettings;
  changer: VoiceChangerSettings;
  onChangeChanger: (next: VoiceChangerSettings) => void;
  onChangeEnhancer: (next: EnhancerSettings) => void;
  onRenderComplete: (buf: AudioBuffer, showToast?: boolean) => void;
  onNavigateRecord: () => void;
}

export const VoiceChangerView: React.FC<VoiceChangerViewProps> = ({
  rawBuffer,
  processedBuffer,
  enhancer,
  changer,
  onChangeChanger,
  onChangeEnhancer,
  onRenderComplete,
  onNavigateRecord,
}) => {
  const [rendering, setRendering] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [rvcStatus, setRvcStatus] = useState<RvcStatus | null>(null);
  const [checkingRvc, setCheckingRvc] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const srcRef = useRef<AudioBufferSourceNode | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const active = processedBuffer || rawBuffer;
    setPeaks(active ? extractWaveformPeaks(active, 140) : []);
  }, [processedBuffer, rawBuffer]);

  useEffect(() => {
    checkRvc();
    return () => stopPlayback();
  }, []);

  const checkRvc = async () => {
    setCheckingRvc(true);
    const st = await fetchRvcStatus();
    setRvcStatus(st);
    setCheckingRvc(false);
  };

  const stopPlayback = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (srcRef.current) {
      try {
        srcRef.current.stop();
      } catch {
        // ignore
      }
      srcRef.current = null;
    }
    setIsPlaying(false);
    setProgress(0);
  };

  const applyPreset = (id: VoicePresetId) => {
    const preset = VOICE_PRESETS[id];
    onChangeChanger({
      preset: id,
      ...preset.settings,
    });
    if (typeof preset.reverbMix === 'number' || typeof preset.bassBoost === 'number') {
      onChangeEnhancer({
        ...enhancer,
        reverbMix: typeof preset.reverbMix === 'number' ? preset.reverbMix : enhancer.reverbMix,
        bassBoost: typeof preset.bassBoost === 'number' ? preset.bassBoost : enhancer.bassBoost,
      });
    }
  };

  const renderPreview = async () => {
    if (!rawBuffer) return;
    stopPlayback();
    setRendering(true);
    setError(null);
    try {
      const rendered = await renderEnhancedVoice(rawBuffer, enhancer, changer, rawBuffer.sampleRate);
      onRenderComplete(rendered, true);
      playBuffer(rendered);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transformation failed.');
    } finally {
      setRendering(false);
    }
  };

  const playBuffer = (buf: AudioBuffer) => {
    stopPlayback();
    const ctx = getAudioContext();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    srcRef.current = src;
    const startAt = ctx.currentTime;
    src.start(0);
    setIsPlaying(true);

    const tick = () => {
      const prog = Math.min(1, (ctx.currentTime - startAt) / buf.duration);
      setProgress(prog);
      if (ctx.currentTime - startAt < buf.duration && srcRef.current === src) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        setIsPlaying(false);
        setProgress(0);
      }
    };
    tick();
    src.onended = () => {
      if (srcRef.current === src) {
        setIsPlaying(false);
        setProgress(0);
      }
    };
  };

  const update = <K extends keyof VoiceChangerSettings>(k: K, v: VoiceChangerSettings[K]) => {
    onChangeChanger({ ...changer, [k]: v });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">AI Voice Transformation</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Real granular pitch shifting (duration-preserving), formant resonator shaping, tone tilt, and dynamics stability — preserving your own voice without silent replacement.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeChanger(DEFAULT_CHANGER)}
            className="rounded-lg border border-slate-300 dark:border-white/15 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={renderPreview}
            disabled={!rawBuffer || rendering}
            className="inline-flex items-center gap-2 rounded-lg bg-[#7C3AED] px-4 py-2 text-xs font-medium text-white hover:bg-[#6D28D9] disabled:opacity-50 whitespace-nowrap"
          >
            <span>{rendering ? 'Transforming...' : 'Transform & Preview'}</span>
          </button>
        </div>
      </div>

      {!rawBuffer && (
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Radio className="h-5 w-5 text-[#7C3AED]" />
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white">No source audio loaded</div>
              <div className="text-xs text-slate-500">Record or upload your voice to transform its pitch, formant, and style.</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onNavigateRecord}
            className="rounded-lg bg-[#7C3AED] px-4 py-2 text-xs font-medium text-white hover:bg-[#6D28D9] whitespace-nowrap"
          >
            Record Voice
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-400">{error}</div>
      )}

      {/* Voice Presets */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {(Object.keys(VOICE_PRESETS) as VoicePresetId[]).map((id) => {
          const p = VOICE_PRESETS[id];
          const active = changer.preset === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => applyPreset(id)}
              className={`rounded-xl border p-4 text-left transition ${
                active
                  ? 'border-[#7C3AED] bg-[#7C3AED]/12'
                  : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] hover:border-slate-400 dark:hover:border-white/20'
              }`}
            >
              <div className="text-sm font-semibold text-slate-900 dark:text-white">{p.name}</div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{p.subtitle}</div>
              <div className="mt-2 font-mono tabular-nums text-[11px] text-slate-500">
                Pitch {p.settings.pitchSemitones > 0 ? `+${p.settings.pitchSemitones}` : p.settings.pitchSemitones} st · Formant {p.settings.formant}
              </div>
            </button>
          );
        })}
      </div>

      {/* Controls & Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Transformation Parameters</h2>
            {rawBuffer && (
              <button
                type="button"
                onClick={() => (isPlaying ? stopPlayback() : playBuffer(processedBuffer || rawBuffer))}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B82F6] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#2563EB] whitespace-nowrap"
              >
                {isPlaying ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{isPlaying ? 'Stop' : 'Play'}</span>
              </button>
            )}
          </div>

          <WaveformCanvas peaks={peaks} height={92} progress={progress} />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
            <StudioSlider label="Pitch Shift" value={changer.pitchSemitones} min={-12} max={12} step={0.2} unit=" st" onChange={(v) => update('pitchSemitones', v)} />
            <StudioSlider label="Formant Resonance" value={changer.formant} min={-100} max={100} unit="" onChange={(v) => update('formant', v)} />
            <StudioSlider label="Tone (Warm ↔ Bright)" value={changer.tone} min={-100} max={100} unit="" onChange={(v) => update('tone', v)} />
            <StudioSlider label="Speed (Tempo)" value={changer.speed} min={0.65} max={1.4} step={0.01} unit="×" onChange={(v) => update('speed', v)} />
            <StudioSlider label="Stability (Leveling)" value={changer.stability} min={0} max={100} unit="%" onChange={(v) => update('stability', v)} />
            <StudioSlider label="Clarity (Articulation)" value={changer.clarity} min={0} max={100} unit="%" onChange={(v) => update('clarity', v)} />
            <StudioSlider label="Intensity (Wet Blend)" value={changer.intensity} min={0} max={100} unit="%" onChange={(v) => update('intensity', v)} />
          </div>
        </div>

        {/* Interchangeable RVC / PyTorch Model Backend */}
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-[#3B82F6]" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Neural RVC Backend</h2>
            </div>
            <button
              type="button"
              onClick={checkRvc}
              disabled={checkingRvc}
              className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
              title="Recheck local RVC backend"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingRvc ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            <div className="font-medium text-slate-800 dark:text-slate-200">
              {rvcStatus?.connected ? 'Connected to external RVC server' : 'Built-in Real DSP Engine Active'}
            </div>
            <p className="mt-1">
              {rvcStatus?.message ||
                'Connect an optional self-hosted Python FastAPI + RVC/PyTorch server for neural voice-to-voice conversion models.'}
            </p>
          </div>

          <div className="border-t border-slate-100 dark:border-white/[0.06] pt-3 space-y-2 text-xs text-slate-500 dark:text-slate-400">
            <div className="font-medium text-slate-700 dark:text-slate-300">Hardware Requirements (Local RVC)</div>
            <ul className="list-disc pl-4 space-y-1">
              <li>GPU: NVIDIA CUDA 6GB+ VRAM recommended (CPU fallback is slow)</li>
              <li>RAM: 16 GB minimum for PyTorch + model checkpoints</li>
              <li>Disk: 4–8 GB for HuBERT, RMVPE pitch extractor & weights</li>
              <li>Consent rule: Only convert your own voice or authorized models</li>
            </ul>
          </div>

          <div className="rounded-lg bg-slate-100 dark:bg-[#0B0B11] p-3 font-mono text-[11px] text-slate-700 dark:text-slate-300 overflow-x-auto">
            <div># Launch optional backend</div>
            <div>cd backend</div>
            <div>pip install -r requirements.txt</div>
            <div>uvicorn main:app --port 8000</div>
          </div>
        </div>
      </div>
    </div>
  );
};
