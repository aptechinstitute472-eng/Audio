import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Layers,
  Play,
  Plus,
  Scissors,
  Square,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { MixerClip } from '../types/studio';
import {
  decodeBlobToAudioBuffer,
  encodeMp3,
  encodeWav,
  formatTime,
  getAudioContext,
  renderMixdown,
  triggerDownload,
} from '../lib/audioEngine';
import { generateSfxBlob, SFX_DEFINITIONS } from '../lib/sfxLibrary';
import { StudioSlider } from './AudioControls';

interface AudioMixerViewProps {
  clips: MixerClip[];
  bufferMap: Map<string, AudioBuffer>;
  defaultSampleRate: 44100 | 48000;
  onUpdateClips: (clips: MixerClip[]) => void;
  onRegisterAudio: (audioId: string, blob: Blob, name: string, buffer: AudioBuffer) => Promise<void>;
  onRecordExport: (fileName: string, format: 'wav' | 'mp3', sampleRate: number, duration: number, sizeBytes: number, blob: Blob) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'error' | 'success') => void;
}

export const AudioMixerView: React.FC<AudioMixerViewProps> = ({
  clips,
  bufferMap,
  defaultSampleRate,
  onUpdateClips,
  onRegisterAudio,
  onRecordExport,
  onNotify,
}) => {
  const [selectedClipId, setSelectedClipId] = useState<string | null>(clips[0]?.id ?? null);
  const [zoomPxPerSec, setZoomPxPerSec] = useState(44);
  const [playhead, setPlayhead] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [exportFormat, setExportFormat] = useState<'wav' | 'mp3'>('wav');
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const dragStartRef = useRef<{ x: number; startTime: number }>({ x: 0, startTime: 0 });
  const activeNodesRef = useRef<AudioBufferSourceNode[]>([]);
  const rafRef = useRef<number | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const uploadTypeRef = useRef<'voice' | 'music' | 'sfx'>('music');

  const selected = clips.find((c) => c.id === selectedClipId) ?? null;

  const totalDuration = Math.max(
    15,
    ...clips.map((c) => c.startTime + Math.max(0.1, c.trimEnd - c.trimStart) + 2)
  );

  useEffect(() => {
    return () => stopMixPlayback();
  }, []);

  const stopMixPlayback = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    activeNodesRef.current.forEach((n) => {
      try {
        n.stop();
      } catch {
        // ignore
      }
    });
    activeNodesRef.current = [];
    setIsPlaying(false);
  };

  const playMix = () => {
    stopMixPlayback();
    const ctx = getAudioContext();
    const anySolo = clips.some((c) => c.solo);
    const playable = clips.filter((c) => (anySolo ? c.solo : !c.muted) && bufferMap.has(c.audioId));
    if (playable.length === 0) {
      onNotify('Add or unmute at least one clip with loaded audio to play the mix.', 'info');
      return;
    }

    const baseCtxTime = ctx.currentTime + 0.04;
    const fromTime = playhead >= totalDuration - 0.5 ? 0 : playhead;
    const nodes: AudioBufferSourceNode[] = [];

    for (const clip of playable) {
      const buf = bufferMap.get(clip.audioId);
      if (!buf) continue;
      const clipDur = Math.max(0.05, Math.min(buf.duration - clip.trimStart, clip.trimEnd - clip.trimStart));
      const clipEnd = clip.startTime + clipDur;
      if (clipEnd <= fromTime) continue;

      const src = ctx.createBufferSource();
      src.buffer = buf;
      const gain = ctx.createGain();
      gain.gain.value = clip.volume;
      const pan = ctx.createStereoPanner();
      pan.pan.value = clip.pan;

      src.connect(gain);
      gain.connect(pan);
      pan.connect(ctx.destination);

      const delay = Math.max(0, clip.startTime - fromTime);
      const offsetIntoClip = Math.max(0, fromTime - clip.startTime);
      const remDur = Math.max(0.01, clipDur - offsetIntoClip);
      const startAt = baseCtxTime + delay;

      if (clip.fadeIn > 0 && offsetIntoClip < clip.fadeIn) {
        const startVol = Math.max(0.0001, clip.volume * (offsetIntoClip / clip.fadeIn));
        gain.gain.setValueAtTime(startVol, startAt);
        gain.gain.linearRampToValueAtTime(clip.volume, startAt + (clip.fadeIn - offsetIntoClip));
      }
      if (clip.fadeOut > 0 && remDur > 0.05) {
        const foStart = startAt + Math.max(0, remDur - clip.fadeOut);
        gain.gain.setValueAtTime(clip.volume, foStart);
        gain.gain.linearRampToValueAtTime(0.0001, startAt + remDur);
      }

      src.start(startAt, clip.trimStart + offsetIntoClip, remDur);
      nodes.push(src);
    }

    activeNodesRef.current = nodes;
    setIsPlaying(true);

    const tick = () => {
      const pos = fromTime + Math.max(0, ctx.currentTime - baseCtxTime);
      if (pos >= totalDuration) {
        stopMixPlayback();
        setPlayhead(0);
        return;
      }
      setPlayhead(pos);
      rafRef.current = requestAnimationFrame(tick);
    };
    tick();
  };

  const handleSplit = () => {
    if (!selected) return;
    const dur = selected.trimEnd - selected.trimStart;
    if (playhead <= selected.startTime + 0.1 || playhead >= selected.startTime + dur - 0.1) {
      onNotify('Place the playhead inside the selected clip to split it.', 'info');
      return;
    }
    const splitRel = playhead - selected.startTime;
    const first: MixerClip = { ...selected, trimEnd: selected.trimStart + splitRel };
    const second: MixerClip = {
      ...selected,
      id: `clip_${Date.now()}`,
      name: `${selected.name} (Part 2)`,
      startTime: playhead,
      trimStart: selected.trimStart + splitRel,
    };
    const next = clips.flatMap((c) => (c.id === selected.id ? [first, second] : [c]));
    onUpdateClips(next);
    setSelectedClipId(second.id);
    onNotify('Split clip at playhead.', 'success');
  };

  const moveClipOrder = (id: string, dir: -1 | 1) => {
    const idx = clips.findIndex((c) => c.id === id);
    if (idx < 0) return;
    const target = idx + dir;
    if (target < 0 || target >= clips.length) return;
    const next = [...clips];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    onUpdateClips(next);
  };

  const handleImportTrack = async (file: File) => {
    try {
      const buf = await decodeBlobToAudioBuffer(file);
      const id = `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await onRegisterAudio(id, file, file.name, buf);
      const trackType = uploadTypeRef.current;
      const newClip: MixerClip = {
        id: `clip_${Date.now()}`,
        name: file.name,
        trackType,
        audioId: id,
        duration: buf.duration,
        startTime: trackType === 'music' ? 0 : playhead,
        trimStart: 0,
        trimEnd: buf.duration,
        volume: trackType === 'music' ? 0.35 : 0.95,
        pan: 0,
        fadeIn: trackType === 'music' ? 0.8 : 0,
        fadeOut: trackType === 'music' ? 1.5 : 0,
        muted: false,
        solo: false,
        color: trackType === 'voice' ? '#7C3AED' : trackType === 'music' ? '#3B82F6' : '#0EA5E9',
      };
      onUpdateClips([...clips, newClip]);
      setSelectedClipId(newClip.id);
      onNotify(`Added "${file.name}" to ${trackType} track.`, 'success');
    } catch {
      onNotify(`Could not decode "${file.name}".`, 'error');
    }
  };

  const handleAddQuickSfx = async (sfxId: string) => {
    const { blob, buffer, def } = await generateSfxBlob(sfxId);
    const audioId = `sfx_${sfxId}_${Date.now()}`;
    await onRegisterAudio(audioId, blob, `${def.name}.wav`, buffer);
    const clip: MixerClip = {
      id: `clip_${Date.now()}`,
      name: def.name,
      trackType: 'sfx',
      audioId,
      duration: buffer.duration,
      startTime: playhead,
      trimStart: 0,
      trimEnd: buffer.duration,
      volume: 0.72,
      pan: 0,
      fadeIn: 0,
      fadeOut: 0.25,
      muted: false,
      solo: false,
      color: '#14B8A6',
    };
    onUpdateClips([...clips, clip]);
    setSelectedClipId(clip.id);
    onNotify(`Inserted "${def.name}" at ${formatTime(playhead)}.`, 'success');
  };

  const handleExportMix = async () => {
    if (clips.length === 0) {
      onNotify('Add at least one track clip before exporting a mix.', 'info');
      return;
    }
    setRendering(true);
    try {
      const rendered = await renderMixdown(clips, bufferMap, undefined, defaultSampleRate);
      const blob = exportFormat === 'mp3' ? encodeMp3(rendered, 192) : encodeWav(rendered, 16);
      const fileName = `aryan-studio-mix.${exportFormat}`;
      triggerDownload(blob, fileName);
      await onRecordExport(fileName, exportFormat, defaultSampleRate, rendered.duration, blob.size, blob);
      onNotify(`Exported mixed audio (${formatTime(rendered.duration)}) as ${exportFormat.toUpperCase()}.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Mixdown export failed.', 'error');
    } finally {
      setRendering(false);
    }
  };

  const updateSelected = (patch: Partial<MixerClip>) => {
    if (!selected) return;
    onUpdateClips(clips.map((c) => (c.id === selected.id ? { ...c, ...patch } : c)));
  };

  // Dragging horizontal timeline clip placement
  useEffect(() => {
    if (!draggingId) return;
    const onMove = (e: PointerEvent) => {
      const dx = e.clientX - dragStartRef.current.x;
      const nextStart = Math.max(0, Math.round((dragStartRef.current.startTime + dx / zoomPxPerSec) * 10) / 10);
      onUpdateClips(clips.map((c) => (c.id === draggingId ? { ...c, startTime: nextStart } : c)));
    };
    const onUp = () => setDraggingId(null);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [draggingId, zoomPxPerSec, clips, onUpdateClips]);

  const timelineWidth = Math.max(680, Math.ceil(totalDuration * zoomPxPerSec));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">Smart Audio Mixer</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Arrange voice, background music, and cinematic SFX on a drag-and-drop timeline with real OfflineAudioContext rendering.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleImportTrack(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => {
              uploadTypeRef.current = 'music';
              fileRef.current?.click();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/15 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Add Music</span>
          </button>
          <select
            value={exportFormat}
            onChange={(e) => setExportFormat(e.target.value as 'wav' | 'mp3')}
            className="rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#161620] px-2.5 py-2 text-xs text-slate-900 dark:text-white"
          >
            <option value="wav">WAV (PCM)</option>
            <option value="mp3">MP3 (192k)</option>
          </select>
          <button
            type="button"
            onClick={handleExportMix}
            disabled={rendering || clips.length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-[#7C3AED] px-4 py-2 text-xs font-medium text-white hover:bg-[#6D28D9] disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{rendering ? 'Rendering Mix...' : 'Export Mix'}</span>
          </button>
        </div>
      </div>

      {/* Transport Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => (isPlaying ? stopMixPlayback() : playMix())}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B82F6] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#2563EB] whitespace-nowrap"
          >
            {isPlaying ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{isPlaying ? 'Stop' : 'Play Mix'}</span>
          </button>
          <button
            type="button"
            onClick={handleSplit}
            disabled={!selected}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/15 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-40 whitespace-nowrap"
          >
            <Scissors className="h-3.5 w-3.5" />
            <span>Split at Playhead</span>
          </button>
          <span className="ml-2 font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300">
            {formatTime(playhead)} / {formatTime(totalDuration)}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <select
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) {
                handleAddQuickSfx(e.target.value);
                e.target.value = '';
              }
            }}
            className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
          >
            <option value="">+ Insert Cinematic SFX</option>
            {SFX_DEFINITIONS.map((s) => (
              <option key={s.id} value={s.id}>{s.name} ({s.duration}s)</option>
            ))}
          </select>
          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500">
            <span>Zoom</span>
            <input
              type="range"
              className="studio-slider w-20"
              min={20}
              max={100}
              value={zoomPxPerSec}
              onChange={(e) => setZoomPxPerSec(Number(e.target.value))}
            />
          </div>
        </div>
      </div>

      {/* Multitrack Timeline */}
      <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] overflow-hidden">
        {clips.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Layers className="mx-auto h-7 w-7 text-slate-400" />
            <div className="text-sm font-semibold text-slate-900 dark:text-white">Your timeline is empty</div>
            <p className="text-xs text-slate-500">Record a voice take, add background music, or insert a cinematic SFX to start mixing.</p>
            <button
              type="button"
              onClick={() => handleAddQuickSfx('cinematic-impact')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#7C3AED] px-4 py-2 text-xs font-medium text-white hover:bg-[#6D28D9]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Insert Cinematic Impact</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[820px]">
              {/* Ruler Row */}
              <div className="flex border-b border-slate-200 dark:border-white/[0.06] bg-slate-50 dark:bg-[#0D0D14]">
                <div className="w-52 shrink-0 px-3 py-2 text-[11px] font-medium text-slate-500 border-r border-slate-200 dark:border-white/[0.06]">
                  Track / Layer
                </div>
                <div
                  className="relative h-8 cursor-pointer"
                  style={{ width: timelineWidth }}
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const t = Math.max(0, (e.clientX - rect.left) / zoomPxPerSec);
                    setPlayhead(t);
                  }}
                >
                  {Array.from({ length: Math.ceil(totalDuration) + 1 }).map((_, sec) =>
                    sec % 2 === 0 ? (
                      <div
                        key={sec}
                        className="absolute top-0 bottom-0 border-l border-slate-200 dark:border-white/[0.07] pl-1 pt-1 font-mono tabular-nums text-[10px] text-slate-400"
                        style={{ left: sec * zoomPxPerSec }}
                      >
                        {sec}s
                      </div>
                    ) : null
                  )}
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-white z-20 pointer-events-none"
                    style={{ left: playhead * zoomPxPerSec }}
                  />
                </div>
              </div>

              {/* Track Rows */}
              {clips.map((clip, idx) => {
                const dur = Math.max(0.2, clip.trimEnd - clip.trimStart);
                const isSelected = clip.id === selectedClipId;
                return (
                  <div
                    key={clip.id}
                    className={`flex border-b border-slate-100 dark:border-white/[0.05] ${
                      isSelected ? 'bg-[#7C3AED]/[0.05]' : ''
                    }`}
                  >
                    {/* Track Header */}
                    <div className="w-52 shrink-0 px-3 py-2.5 border-r border-slate-200 dark:border-white/[0.06] flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-xs font-medium text-slate-900 dark:text-white">{clip.name}</span>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button type="button" onClick={() => moveClipOrder(clip.id, -1)} disabled={idx === 0} className="p-0.5 text-slate-400 hover:text-white disabled:opacity-30" title="Move up">
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button type="button" onClick={() => moveClipOrder(clip.id, 1)} disabled={idx === clips.length - 1} className="p-0.5 text-slate-400 hover:text-white disabled:opacity-30" title="Move down">
                            <ArrowDown className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 text-[10px]">
                        <span className="text-slate-500 capitalize">{clip.trackType}</span>
                        <button
                          type="button"
                          onClick={() => onUpdateClips(clips.map((c) => (c.id === clip.id ? { ...c, muted: !c.muted } : c)))}
                          className={`rounded px-1.5 py-0.5 font-medium ${clip.muted ? 'bg-amber-500 text-black' : 'bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300'}`}
                        >
                          M
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateClips(clips.map((c) => (c.id === clip.id ? { ...c, solo: !c.solo } : c)))}
                          className={`rounded px-1.5 py-0.5 font-medium ${clip.solo ? 'bg-[#3B82F6] text-white' : 'bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300'}`}
                        >
                          S
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateClips(clips.filter((c) => c.id !== clip.id))}
                          className="ml-auto text-slate-400 hover:text-red-400"
                          title="Delete clip"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    {/* Track Lane */}
                    <div
                      className="relative h-16 cursor-pointer"
                      style={{ width: timelineWidth }}
                      onClick={(e) => {
                        if (e.target === e.currentTarget) {
                          const rect = e.currentTarget.getBoundingClientRect();
                          setPlayhead(Math.max(0, (e.clientX - rect.left) / zoomPxPerSec));
                        }
                      }}
                    >
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setSelectedClipId(clip.id);
                          setDraggingId(clip.id);
                          dragStartRef.current = { x: e.clientX, startTime: clip.startTime };
                        }}
                        className={`absolute top-2 bottom-2 rounded-md border px-2.5 flex items-center gap-2 cursor-grab active:cursor-grabbing select-none overflow-hidden transition-shadow ${
                          isSelected ? 'border-white ring-1 ring-white/40' : 'border-white/15'
                        } ${clip.muted ? 'opacity-40' : ''}`}
                        style={{
                          left: clip.startTime * zoomPxPerSec,
                          width: Math.max(40, dur * zoomPxPerSec),
                          backgroundColor: `${clip.color}38`,
                        }}
                      >
                        {clip.muted ? <VolumeX className="h-3 w-3 shrink-0 text-white/70" /> : <Volume2 className="h-3 w-3 shrink-0 text-white/70" />}
                        <span className="truncate text-[11px] font-medium text-white">{clip.name}</span>
                        <span className="ml-auto font-mono tabular-nums text-[10px] text-white/70 shrink-0">
                          {dur.toFixed(1)}s
                        </span>
                      </div>

                      {/* Playhead */}
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-white/80 z-20 pointer-events-none"
                        style={{ left: playhead * zoomPxPerSec }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Selected Clip Inspector */}
      {selected && (
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Clip Inspector — {selected.name}</h2>
              <p className="text-xs text-slate-500">Drag clips horizontally on the timeline above to sync with precision.</p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-4">
            <StudioSlider label="Start Offset" value={selected.startTime} min={0} max={Math.max(30, totalDuration)} step={0.1} unit="s" onChange={(v) => updateSelected({ startTime: v })} />
            <StudioSlider label="Trim In" value={selected.trimStart} min={0} max={Math.max(0.1, selected.trimEnd - 0.1)} step={0.05} unit="s" onChange={(v) => updateSelected({ trimStart: v })} />
            <StudioSlider label="Trim Out" value={selected.trimEnd} min={Math.min(selected.duration, selected.trimStart + 0.1)} max={Math.max(0.2, selected.duration)} step={0.05} unit="s" onChange={(v) => updateSelected({ trimEnd: v })} />
            <StudioSlider label="Volume" value={selected.volume} min={0} max={1.5} step={0.05} displayValue={`${Math.round(selected.volume * 100)}%`} onChange={(v) => updateSelected({ volume: v })} />
            <StudioSlider label="Fade In" value={selected.fadeIn} min={0} max={4} step={0.1} unit="s" onChange={(v) => updateSelected({ fadeIn: v })} />
            <StudioSlider label="Fade Out" value={selected.fadeOut} min={0} max={4} step={0.1} unit="s" onChange={(v) => updateSelected({ fadeOut: v })} />
            <StudioSlider label="Stereo Pan" value={selected.pan} min={-1} max={1} step={0.05} displayValue={selected.pan === 0 ? 'Center' : selected.pan < 0 ? `${Math.round(-selected.pan * 100)}% L` : `${Math.round(selected.pan * 100)}% R`} onChange={(v) => updateSelected({ pan: v })} />
          </div>
        </div>
      )}
    </div>
  );
};
