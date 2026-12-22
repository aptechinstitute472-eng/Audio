import React, { useEffect, useRef, useState } from 'react';
import { Play, RotateCcw, Save, SlidersHorizontal, Square } from 'lucide-react';
import {
  AudioAnalysisResult,
  DEFAULT_ENHANCER,
  EnhancerSettings,
  VoiceChangerSettings,
} from '../types/studio';
import {
  extractWaveformPeaks,
  formatTime,
  getAudioContext,
  renderEnhancedVoice,
} from '../lib/audioEngine';
import { WaveformCanvas } from './WaveformCanvas';
import { StudioSlider, ToggleSwitch } from './AudioControls';

interface EnhancerViewProps {
  rawBuffer: AudioBuffer | null;
  processedBuffer: AudioBuffer | null;
  audioName: string | null;
  analysis: AudioAnalysisResult | null;
  enhancer: EnhancerSettings;
  changer: VoiceChangerSettings;
  onChangeEnhancer: (next: EnhancerSettings) => void;
  onRenderComplete: (buf: AudioBuffer, showToast?: boolean) => void;
  onSaveSnapshot: (label: string) => void;
  onNavigateRecord: () => void;
}

export const EnhancerView: React.FC<EnhancerViewProps> = ({
  rawBuffer,
  processedBuffer,
  audioName,
  analysis,
  enhancer,
  changer,
  onChangeEnhancer,
  onRenderComplete,
  onSaveSnapshot,
  onNavigateRecord,
}) => {
  const [abMode, setAbMode] = useState<'after' | 'before'>('after');
  const [rendering, setRendering] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playProgress, setPlayProgress] = useState(0);
  const [beforePeaks, setBeforePeaks] = useState<number[]>([]);
  const [afterPeaks, setAfterPeaks] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);

  const srcRef = useRef<AudioBufferSourceNode | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    setBeforePeaks(rawBuffer ? extractWaveformPeaks(rawBuffer, 140) : []);
  }, [rawBuffer]);

  useEffect(() => {
    setAfterPeaks(processedBuffer ? extractWaveformPeaks(processedBuffer, 140) : []);
  }, [processedBuffer]);

  useEffect(() => {
    return () => stopPlayback();
  }, []);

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
    setPlayProgress(0);
  };

  const handleProcess = async () => {
    if (!rawBuffer) return;
    stopPlayback();
    setRendering(true);
    setError(null);
    try {
      const rendered = await renderEnhancedVoice(rawBuffer, enhancer, changer, rawBuffer.sampleRate);
      onRenderComplete(rendered, true);
      setAbMode('after');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process audio.');
    } finally {
      setRendering(false);
    }
  };

  const playTarget = async (mode: 'before' | 'after', fromRatio = 0) => {
    if (!rawBuffer) return;
    stopPlayback();
    let targetBuf = mode === 'before' ? rawBuffer : processedBuffer;
    if (mode === 'after' && !targetBuf) {
      setRendering(true);
      try {
        targetBuf = await renderEnhancedVoice(rawBuffer, enhancer, changer, rawBuffer.sampleRate);
        onRenderComplete(targetBuf, false);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Render failed.');
        setRendering(false);
        return;
      } finally {
        setRendering(false);
      }
    }
    if (!targetBuf) return;

    const ctx = getAudioContext();
    const src = ctx.createBufferSource();
    src.buffer = targetBuf;
    src.connect(ctx.destination);
    srcRef.current = src;

    const offset = fromRatio * targetBuf.duration;
    const startAt = ctx.currentTime;
    const dur = targetBuf.duration - offset;
    src.start(0, offset);
    setIsPlaying(true);

    const tick = () => {
      const prog = Math.min(1, fromRatio + (ctx.currentTime - startAt) / targetBuf!.duration);
      setPlayProgress(prog);
      if (ctx.currentTime - startAt < dur && srcRef.current === src) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        setIsPlaying(false);
        setPlayProgress(0);
      }
    };
    tick();
    src.onended = () => {
      if (srcRef.current === src) {
        setIsPlaying(false);
        setPlayProgress(0);
      }
    };
  };

  const update = <K extends keyof EnhancerSettings>(key: K, val: EnhancerSettings[K]) => {
    onChangeEnhancer({ ...enhancer, [key]: val });
  };

  if (!rawBuffer) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-12 text-center space-y-4">
        <SlidersHorizontal className="mx-auto h-8 w-8 text-slate-400" />
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">No Audio Loaded for Enhancement</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Record a voice take, upload an audio file, or generate AI dialogue first to run noise reduction, EQ, compression, and before/after comparison.
        </p>
        <button
          type="button"
          onClick={onNavigateRecord}
          className="rounded-lg bg-[#7C3AED] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#6D28D9]"
        >
          Go to Record Studio
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">AI Voice Enhancer</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Real Web Audio DSP chain running locally offline: noise gate, echo tightening, de-essing, 5-band EQ, compression, and peak normalization.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeEnhancer(DEFAULT_ENHANCER)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/15 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={() => onSaveSnapshot('Enhancer Preset Snapshot')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/15 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Save Snapshot</span>
          </button>
          <button
            type="button"
            onClick={handleProcess}
            disabled={rendering}
            className="inline-flex items-center gap-2 rounded-lg bg-[#7C3AED] px-4 py-2 text-xs font-medium text-white hover:bg-[#6D28D9] disabled:opacity-60 whitespace-nowrap"
          >
            <span>{rendering ? 'Rendering DSP...' : 'Render Enhanced Audio'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-400">
          {error}
        </div>
      )}

      {/* Before / After Comparison Player */}
      <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">{audioName || 'Active Voice Track'}</div>
            <div className="text-xs text-slate-500 font-mono tabular-nums">
              {formatTime(rawBuffer.duration)} · {rawBuffer.sampleRate} Hz
              {processedBuffer && ` → Rendered ${formatTime(processedBuffer.duration)}`}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-white/[0.06] p-1">
              <button
                type="button"
                onClick={() => {
                  setAbMode('before');
                  if (isPlaying) playTarget('before', playProgress);
                }}
                className={`rounded-md px-3 py-1 text-xs font-medium transition whitespace-nowrap ${
                  abMode === 'before'
                    ? 'bg-white dark:bg-[#1C1C29] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Before (Raw)
              </button>
              <button
                type="button"
                onClick={() => {
                  setAbMode('after');
                  if (isPlaying) playTarget('after', playProgress);
                }}
                className={`rounded-md px-3 py-1 text-xs font-medium transition whitespace-nowrap ${
                  abMode === 'after'
                    ? 'bg-white dark:bg-[#1C1C29] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                After (Enhanced)
              </button>
            </div>

            <button
              type="button"
              onClick={() => (isPlaying ? stopPlayback() : playTarget(abMode, 0))}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B82F6] px-4 py-2 text-xs font-medium text-white hover:bg-[#2563EB] whitespace-nowrap"
            >
              {isPlaying ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{isPlaying ? 'Stop' : `Play ${abMode === 'before' ? 'Raw' : 'Enhanced'}`}</span>
            </button>
          </div>
        </div>

        <WaveformCanvas
          peaks={abMode === 'after' && afterPeaks.length > 0 ? afterPeaks : beforePeaks}
          height={108}
          progress={playProgress}
          accentColor={abMode === 'before' ? '#64748B' : '#8B5CF6'}
          secondaryColor={abMode === 'before' ? '#94A3B8' : '#3B82F6'}
          onSeek={(ratio) => playTarget(abMode, ratio)}
        />
      </div>

      {/* DSP Rack Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Cleanup */}
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Cleanup & Restoration</h2>
          <ToggleSwitch
            label="Enhancer Master Bypass"
            description="Toggle full enhancement chain"
            checked={enhancer.enabled}
            onChange={(v) => update('enabled', v)}
          />
          <StudioSlider label="Noise Reduction" value={enhancer.noiseReduction} min={0} max={100} unit="%" onChange={(v) => update('noiseReduction', v)} />
          <StudioSlider label="Echo / Room Tightening" value={enhancer.echoReduction} min={0} max={100} unit="%" onChange={(v) => update('echoReduction', v)} />
          <StudioSlider label="De-esser (6.2 kHz)" value={enhancer.deEsser} min={0} max={100} unit="%" onChange={(v) => update('deEsser', v)} />
          <StudioSlider label="Breath Reduction" value={enhancer.breathReduction} min={0} max={100} unit="%" onChange={(v) => update('breathReduction', v)} />
          <ToggleSwitch
            label="Remove Long Silences"
            description="Trims quiet pauses below -40 dBFS"
            checked={enhancer.silenceRemoval}
            onChange={(v) => update('silenceRemoval', v)}
          />
        </div>

        {/* 5-Band EQ & Bass */}
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Vocal EQ & Presence</h2>
          <StudioSlider label="Low Shelf (110 Hz)" value={enhancer.lowGain} min={-12} max={12} step={0.5} unit=" dB" onChange={(v) => update('lowGain', v)} />
          <StudioSlider label="Low-Mid Clarity (320 Hz)" value={enhancer.lowMidGain} min={-12} max={12} step={0.5} unit=" dB" onChange={(v) => update('lowMidGain', v)} />
          <StudioSlider label="Mid Body (1.2 kHz)" value={enhancer.midGain} min={-12} max={12} step={0.5} unit=" dB" onChange={(v) => update('midGain', v)} />
          <StudioSlider label="Vocal Presence (3.4 kHz)" value={enhancer.presenceGain} min={-12} max={12} step={0.5} unit=" dB" onChange={(v) => update('presenceGain', v)} />
          <StudioSlider label="Air & Brilliance (9.5 kHz)" value={enhancer.airGain} min={-12} max={12} step={0.5} unit=" dB" onChange={(v) => update('airGain', v)} />
          <StudioSlider label="Bass Boost" value={enhancer.bassBoost} min={0} max={12} step={0.5} unit=" dB" onChange={(v) => update('bassBoost', v)} />
        </div>

        {/* Dynamics & Space */}
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Dynamics & Space</h2>
          <StudioSlider label="Compressor Threshold" value={enhancer.compressorThreshold} min={-40} max={-4} step={1} unit=" dB" onChange={(v) => update('compressorThreshold', v)} />
          <StudioSlider label="Compressor Ratio" value={enhancer.compressorRatio} min={1} max={12} step={0.5} displayValue={`${enhancer.compressorRatio.toFixed(1)}:1`} onChange={(v) => update('compressorRatio', v)} />
          <StudioSlider label="Studio Reverb Mix" value={enhancer.reverbMix} min={0} max={70} unit="%" onChange={(v) => update('reverbMix', v)} />
          <StudioSlider label="Tape Echo Mix" value={enhancer.echoMix} min={0} max={60} unit="%" onChange={(v) => update('echoMix', v)} />
          <ToggleSwitch
            label="Peak Normalization"
            description="Auto-levels output cleanly without clipping"
            checked={enhancer.normalize}
            onChange={(v) => update('normalize', v)}
          />
          {enhancer.normalize && (
            <StudioSlider label="Target Peak Ceiling" value={enhancer.targetPeakDb} min={-6} max={-0.3} step={0.1} unit=" dBFS" onChange={(v) => update('targetPeakDb', v)} />
          )}
        </div>
      </div>

      {/* Smart Audio Analysis Panel */}
      {analysis && (
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">Smart Audio Analysis</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-4 text-xs">
            <div><span className="text-slate-500 block">Duration</span><span className="font-mono tabular-nums font-medium text-slate-900 dark:text-white">{formatTime(analysis.duration)}</span></div>
            <div><span className="text-slate-500 block">Sample Rate</span><span className="font-mono tabular-nums font-medium text-slate-900 dark:text-white">{analysis.sampleRate} Hz</span></div>
            <div><span className="text-slate-500 block">Channels</span><span className="font-mono tabular-nums font-medium text-slate-900 dark:text-white">{analysis.channels}</span></div>
            <div><span className="text-slate-500 block">Peak</span><span className="font-mono tabular-nums font-medium text-slate-900 dark:text-white">{analysis.peakDb} dBFS</span></div>
            <div><span className="text-slate-500 block">RMS</span><span className="font-mono tabular-nums font-medium text-slate-900 dark:text-white">{analysis.rmsDb} dBFS</span></div>
            <div><span className="text-slate-500 block">Noise Floor</span><span className="font-mono tabular-nums font-medium text-slate-900 dark:text-white">{analysis.noiseFloorDb} dBFS</span></div>
            <div><span className="text-slate-500 block">Clipping</span><span className={`font-mono tabular-nums font-medium ${analysis.clippingSamples > 10 ? 'text-red-400' : 'text-emerald-400'}`}>{analysis.clippingSamples} smp</span></div>
          </div>

          <div className="border-t border-slate-100 dark:border-white/[0.06] pt-4 space-y-1.5">
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300">Actionable Suggestions</div>
            <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-400 list-disc pl-4">
              {analysis.suggestions.map((s, idx) => (
                <li key={idx}>{s}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};
