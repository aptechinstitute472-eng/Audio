import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  FileAudio,
  Film,
  ImagePlus,
  Play,
  Plus,
  Square,
  Subtitles,
  Trash2,
} from 'lucide-react';
import { MixerClip, TikTokCaption, TikTokMetadata } from '../types/studio';
import {
  blobToBase64,
  encodeMp3,
  encodeWav,
  formatTime,
  getAudioContext,
  renderMixdown,
  triggerDownload,
} from '../lib/audioEngine';
import { transcribeAudioBase64 } from '../lib/api';

interface TikTokStudioViewProps {
  tiktok: TikTokMetadata;
  clips: MixerClip[];
  bufferMap: Map<string, AudioBuffer>;
  primaryBuffer: AudioBuffer | null;
  isOnline: boolean;
  defaultSampleRate: 44100 | 48000;
  onUpdateTikTok: (next: TikTokMetadata) => void;
  onRecordExport: (fileName: string, format: 'wav' | 'mp3' | 'webm', sampleRate: number, duration: number, sizeBytes: number, blob: Blob) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'error' | 'success') => void;
}

const BUILTIN_BACKDROPS = [
  { id: 'dark-atmosphere', label: 'Dark Mist', url: `${import.meta.env.BASE_URL}src/assets/images/tiktok_dark_atmosphere_1797938443318.jpg` },
  { id: 'studio-mic', label: 'Studio Mic', url: `${import.meta.env.BASE_URL}src/assets/images/tiktok_studio_mic_1797938441260.jpg` },
  { id: 'obsidian-grad', label: 'Obsidian Void', url: '' },
];

export const TikTokStudioView: React.FC<TikTokStudioViewProps> = ({
  tiktok,
  clips,
  bufferMap,
  primaryBuffer,
  isOnline,
  defaultSampleRate,
  onUpdateTikTok,
  onRecordExport,
  onNotify,
}) => {
  const [customMediaUrl, setCustomMediaUrl] = useState<string | null>(null);
  const [customMediaIsVideo, setCustomMediaIsVideo] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [exportingAudio, setExportingAudio] = useState(false);
  const [exportingVideo, setExportingVideo] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [transcribing, setTranscribing] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgImageRef = useRef<HTMLImageElement | null>(null);
  const bgVideoRef = useRef<HTMLVideoElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const previewSrcRef = useRef<AudioBufferSourceNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);

  const targetDuration =
    tiktok.durationMode === 'custom'
      ? Math.max(3, Math.min(180, tiktok.customDuration || 15))
      : Number(tiktok.durationMode);

  // Load selected backdrop image into ref for canvas drawing
  useEffect(() => {
    const builtin = BUILTIN_BACKDROPS.find((b) => b.id === tiktok.backdropId);
    if (customMediaUrl && tiktok.backdropId === 'custom' && !customMediaIsVideo) {
      const img = new Image();
      img.onload = () => {
        bgImageRef.current = img;
        drawFrame(0, null);
      };
      img.src = customMediaUrl;
    } else if (builtin?.url) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        bgImageRef.current = img;
        drawFrame(0, null);
      };
      img.src = builtin.url;
    } else {
      bgImageRef.current = null;
      drawFrame(0, null);
    }
  }, [tiktok.backdropId, customMediaUrl, customMediaIsVideo, tiktok.soundTitle, tiktok.creatorName, tiktok.captionStyle, tiktok.showWaveform, tiktok.captions]);

  useEffect(() => {
    return () => stopPreview();
  }, []);

  const drawFrame = (timeSec: number, freqData: Uint8Array | null) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;

    // Background
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, '#0D0B18');
    bgGrad.addColorStop(0.5, '#09090D');
    bgGrad.addColorStop(1, '#081221');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    const drawCover = (el: HTMLImageElement | HTMLVideoElement, natW: number, natH: number) => {
      if (!natW || !natH) return;
      const scale = Math.max(W / natW, H / natH);
      const dw = natW * scale;
      const dh = natH * scale;
      ctx.drawImage(el, (W - dw) / 2, (H - dh) / 2, dw, dh);
    };

    if (tiktok.backdropId === 'custom' && customMediaIsVideo && bgVideoRef.current && bgVideoRef.current.readyState >= 2) {
      drawCover(bgVideoRef.current, bgVideoRef.current.videoWidth, bgVideoRef.current.videoHeight);
    } else if (bgImageRef.current && bgImageRef.current.complete) {
      drawCover(bgImageRef.current, bgImageRef.current.naturalWidth, bgImageRef.current.naturalHeight);
    }

    // Scrim for guaranteed caption contrast
    const scrim = ctx.createLinearGradient(0, 0, 0, H);
    scrim.addColorStop(0, 'rgba(9,9,13,0.65)');
    scrim.addColorStop(0.45, 'rgba(9,9,13,0.38)');
    scrim.addColorStop(1, 'rgba(9,9,13,0.82)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, W, H);

    // Subtle creator attribution top
    ctx.fillStyle = 'rgba(241,241,246,0.78)';
    ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(tiktok.soundTitle || 'Original Sound', W / 2, 92);

    ctx.fillStyle = 'rgba(167,139,250,0.92)';
    ctx.font = '500 16px "DM Sans", sans-serif';
    ctx.fillText(`@${(tiktok.creatorName || 'creator').replace(/^@/, '')}`, W / 2, 122);

    // Audio-reactive waveform visualizer
    if (tiktok.showWaveform) {
      const bars = 42;
      const totalW = W * 0.72;
      const startX = (W - totalW) / 2;
      const barW = Math.floor(totalW / bars) - 4;
      const centerY = H * 0.66;

      for (let i = 0; i < bars; i++) {
        let amp = 0.16 + 0.1 * Math.sin(timeSec * 3.5 + i * 0.45);
        if (freqData && freqData.length > 0) {
          const bin = Math.floor((i / bars) * (freqData.length * 0.55));
          amp = Math.max(0.08, freqData[bin] / 255);
        }
        const h = Math.max(10, amp * 170);
        const t = i / bars;
        const r = Math.round(139 * (1 - t) + 59 * t);
        const g = Math.round(92 * (1 - t) + 130 * t);
        const b = 246;
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.beginPath();
        ctx.roundRect(startX + i * (barW + 4), centerY - h / 2, barW, h, 4);
        ctx.fill();
      }
    }

    // Active caption text
    const activeCap = tiktok.captions.find((c) => timeSec >= c.start && timeSec <= c.end)
      || (timeSec === 0 ? tiktok.captions[0] : undefined);

    if (activeCap && activeCap.text.trim()) {
      ctx.textAlign = 'center';
      const yPos = tiktok.captionStyle === 'cinematic-lower' ? H * 0.8 : tiktok.captionStyle === 'minimal-sub' ? H * 0.84 : H * 0.44;
      ctx.font =
        tiktok.captionStyle === 'bold-center'
          ? '700 34px "Plus Jakarta Sans", sans-serif'
          : tiktok.captionStyle === 'cinematic-lower'
          ? '600 28px "Plus Jakarta Sans", sans-serif'
          : '500 24px "DM Sans", sans-serif';

      // Simple word wrap
      const words = activeCap.text.trim().split(/\s+/);
      const maxWidth = W - 76;
      const lines: string[] = [];
      let cur = '';
      for (const w of words) {
        const test = cur ? `${cur} ${w}` : w;
        if (ctx.measureText(test).width > maxWidth && cur) {
          lines.push(cur);
          cur = w;
        } else {
          cur = test;
        }
      }
      if (cur) lines.push(cur);

      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 12;
      ctx.fillStyle = '#FFFFFF';
      const lineH = tiktok.captionStyle === 'bold-center' ? 44 : 36;
      const startY = yPos - ((lines.length - 1) * lineH) / 2;
      lines.forEach((line, i) => ctx.fillText(line, W / 2, startY + i * lineH));
      ctx.shadowBlur = 0;
    }

    // Subtle duration indicator bottom
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = '500 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${formatTime(timeSec)} / ${formatTime(targetDuration)}`, W / 2, H - 36);
  };

  const buildTikTokAudioBuffer = async (): Promise<AudioBuffer> => {
    if (clips.length > 0) {
      return renderMixdown(clips, bufferMap, targetDuration, defaultSampleRate);
    }
    if (primaryBuffer) {
      return renderMixdown(
        [
          {
            id: 'tmp_voice',
            name: 'Voice',
            trackType: 'voice',
            audioId: 'tmp',
            duration: primaryBuffer.duration,
            startTime: 0,
            trimStart: 0,
            trimEnd: Math.min(primaryBuffer.duration, targetDuration),
            volume: 1,
            pan: 0,
            fadeIn: 0,
            fadeOut: 0.4,
            muted: false,
            solo: false,
            color: '#7C3AED',
          },
        ],
        new Map([['tmp', primaryBuffer]]),
        targetDuration,
        defaultSampleRate
      );
    }
    throw new Error('Record voice, generate AI dialogue, or add tracks in the Mixer first.');
  };

  const stopPreview = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (previewSrcRef.current) {
      try {
        previewSrcRef.current.stop();
      } catch {
        // ignore
      }
      previewSrcRef.current = null;
    }
    if (bgVideoRef.current) {
      bgVideoRef.current.pause();
    }
    setIsPreviewing(false);
    drawFrame(0, null);
  };

  const startPreview = async () => {
    try {
      stopPreview();
      const buf = await buildTikTokAudioBuffer();
      const ctx = getAudioContext();
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      analyser.connect(ctx.destination);
      previewSrcRef.current = src;
      analyserRef.current = analyser;
      const freqData = new Uint8Array(analyser.frequencyBinCount);

      if (bgVideoRef.current && tiktok.backdropId === 'custom' && customMediaIsVideo) {
        bgVideoRef.current.currentTime = 0;
        bgVideoRef.current.play().catch(() => {});
      }

      const startAt = ctx.currentTime;
      src.start(0);
      setIsPreviewing(true);

      const tick = () => {
        const elapsed = ctx.currentTime - startAt;
        if (elapsed >= targetDuration || previewSrcRef.current !== src) {
          stopPreview();
          return;
        }
        analyser.getByteFrequencyData(freqData);
        drawFrame(elapsed, freqData);
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Preview failed.', 'error');
    }
  };

  const handleExportAudio = async (fmt: 'wav' | 'mp3') => {
    setExportingAudio(true);
    try {
      const buf = await buildTikTokAudioBuffer();
      const blob = fmt === 'mp3' ? encodeMp3(buf, 192) : encodeWav(buf, 16);
      const safeTitle = (tiktok.soundTitle || 'tiktok-original-sound').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
      const fileName = `${safeTitle}-${targetDuration}s.${fmt}`;
      triggerDownload(blob, fileName);
      await onRecordExport(fileName, fmt, defaultSampleRate, buf.duration, blob.size, blob);
      onNotify(`Exported ${targetDuration}s TikTok Original Sound (${fmt.toUpperCase()}).`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Export failed.', 'error');
    } finally {
      setExportingAudio(false);
    }
  };

  const handleExportVideo = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    stopPreview();
    setExportingVideo(true);
    setVideoProgress(0);

    try {
      const buf = await buildTikTokAudioBuffer();
      const ctx = getAudioContext();
      const dest = ctx.createMediaStreamDestination();
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      analyser.connect(dest);
      analyser.connect(ctx.destination);

      const canvasStream = canvas.captureStream(30);
      const combined = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...dest.stream.getAudioTracks(),
      ]);

      const mimeOptions = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
      const mimeType = mimeOptions.find((m) => MediaRecorder.isTypeSupported(m));
      const recorder = mimeType ? new MediaRecorder(combined, { mimeType, videoBitsPerSecond: 3_500_000 }) : new MediaRecorder(combined);

      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      const donePromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || 'video/webm' }));
      });

      if (bgVideoRef.current && tiktok.backdropId === 'custom' && customMediaIsVideo) {
        bgVideoRef.current.currentTime = 0;
        bgVideoRef.current.play().catch(() => {});
      }

      const freqData = new Uint8Array(analyser.frequencyBinCount);
      const startAt = ctx.currentTime;
      recorder.start(200);
      src.start(0);

      await new Promise<void>((resolve) => {
        const tick = () => {
          const elapsed = ctx.currentTime - startAt;
          setVideoProgress(Math.min(100, Math.round((elapsed / targetDuration) * 100)));
          analyser.getByteFrequencyData(freqData);
          drawFrame(elapsed, freqData);
          if (elapsed >= targetDuration) {
            try {
              src.stop();
            } catch {
              // ignore
            }
            recorder.stop();
            if (bgVideoRef.current) bgVideoRef.current.pause();
            resolve();
            return;
          }
          requestAnimationFrame(tick);
        };
        tick();
      });

      const videoBlob = await donePromise;
      const safeTitle = (tiktok.soundTitle || 'tiktok-reel').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
      const fileName = `${safeTitle}-9x16.webm`;
      triggerDownload(videoBlob, fileName);
      await onRecordExport(fileName, 'webm', defaultSampleRate, targetDuration, videoBlob.size, videoBlob);
      onNotify('Exported 9:16 vertical video! Ready to upload to TikTok.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '9:16 video export failed.', 'error');
    } finally {
      setExportingVideo(false);
      setVideoProgress(0);
      drawFrame(0, null);
    }
  };

  const handleAutoCaptions = async () => {
    if (!isOnline) {
      onNotify('Auto-transcription requires Online Mode. You can still type captions manually offline.', 'info');
      return;
    }
    setTranscribing(true);
    try {
      const buf = await buildTikTokAudioBuffer();
      const wav = encodeWav(buf, 16);
      const b64 = await blobToBase64(wav);
      const text = await transcribeAudioBase64(b64, 'audio/wav');
      if (!text) {
        onNotify('No clear speech detected in the audio.', 'info');
        return;
      }
      // Split transcript into evenly timed caption chunks
      const words = text.split(/\s+/);
      const chunkSize = Math.max(4, Math.ceil(words.length / Math.max(1, Math.ceil(targetDuration / 3.5))));
      const nextCaps: TikTokCaption[] = [];
      let cursor = 0;
      const segDur = targetDuration / Math.max(1, Math.ceil(words.length / chunkSize));
      for (let i = 0; i < words.length; i += chunkSize) {
        nextCaps.push({
          id: `cap_${Date.now()}_${i}`,
          start: Number(cursor.toFixed(1)),
          end: Number(Math.min(targetDuration, cursor + segDur).toFixed(1)),
          text: words.slice(i, i + chunkSize).join(' '),
        });
        cursor += segDur;
      }
      onUpdateTikTok({ ...tiktok, captions: nextCaps });
      onNotify(`Generated ${nextCaps.length} timed caption lines from your audio.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Auto-captioning failed.', 'error');
    } finally {
      setTranscribing(false);
    }
  };

  const handleUploadMedia = (file: File) => {
    if (customMediaUrl) URL.revokeObjectURL(customMediaUrl);
    const url = URL.createObjectURL(file);
    const isVid = file.type.startsWith('video/');
    setCustomMediaUrl(url);
    setCustomMediaIsVideo(isVid);
    onUpdateTikTok({ ...tiktok, backdropId: 'custom' });
    onNotify(`Loaded custom ${isVid ? 'video' : 'photo'} backdrop.`, 'success');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">TikTok Original Sound Creator</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Produce 15s, 30s, 60s, or custom-duration Original Sounds and export 9:16 vertical videos with animated waveforms and timed captions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleExportAudio('mp3')}
            disabled={exportingAudio || exportingVideo}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/15 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-50 whitespace-nowrap"
          >
            <FileAudio className="h-3.5 w-3.5" />
            <span>{exportingAudio ? 'Rendering...' : 'Download MP3'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleExportAudio('wav')}
            disabled={exportingAudio || exportingVideo}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/15 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>WAV</span>
          </button>
          <button
            type="button"
            onClick={handleExportVideo}
            disabled={exportingVideo || exportingAudio}
            className="inline-flex items-center gap-2 rounded-lg bg-[#7C3AED] px-4 py-2 text-xs font-medium text-white hover:bg-[#6D28D9] disabled:opacity-50 whitespace-nowrap"
          >
            <Film className="h-3.5 w-3.5" />
            <span>{exportingVideo ? `Exporting ${videoProgress}%...` : 'Export 9:16 Video'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Live 9:16 Vertical Preview */}
        <div className="lg:col-span-5 flex flex-col items-center rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-5 space-y-4">
          <div className="relative w-full max-w-[290px] aspect-[9/16] overflow-hidden rounded-xl border border-white/15 bg-black shadow-2xl">
            <canvas ref={canvasRef} width={540} height={960} className="block h-full w-full" />
            {customMediaUrl && customMediaIsVideo && (
              <video ref={bgVideoRef} src={customMediaUrl} muted loop playsInline className="hidden" />
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => (isPreviewing ? stopPreview() : startPreview())}
              disabled={exportingVideo}
              className="inline-flex items-center gap-2 rounded-lg bg-[#3B82F6] px-5 py-2 text-xs font-medium text-white hover:bg-[#2563EB] disabled:opacity-50 whitespace-nowrap"
            >
              {isPreviewing ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{isPreviewing ? 'Stop Preview' : `Preview ${targetDuration}s Reel`}</span>
            </button>
          </div>
        </div>

        {/* Right: Metadata, Backdrop, Captions, Publishing Guide */}
        <div className="lg:col-span-7 space-y-5">
          {/* Duration & Metadata */}
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Sound Metadata & Duration</h2>

            <div className="flex flex-wrap items-center gap-2">
              {(['15', '30', '60', 'custom'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onUpdateTikTok({ ...tiktok, durationMode: m })}
                  className={`rounded-lg border px-3.5 py-1.5 text-xs font-medium transition whitespace-nowrap ${
                    tiktok.durationMode === m
                      ? 'border-[#7C3AED] bg-[#7C3AED]/15 text-slate-900 dark:text-white'
                      : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {m === 'custom' ? 'Custom' : `${m}s`}
                </button>
              ))}
              {tiktok.durationMode === 'custom' && (
                <input
                  type="number"
                  min={3}
                  max={180}
                  value={tiktok.customDuration}
                  onChange={(e) => onUpdateTikTok({ ...tiktok, customDuration: Number(e.target.value) })}
                  className="w-20 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-white"
                />
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-500 block mb-1">Original Sound Title</label>
                <input
                  value={tiktok.soundTitle}
                  onChange={(e) => onUpdateTikTok({ ...tiktok, soundTitle: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="text-xs text-slate-500 block mb-1">Creator Handle</label>
                <input
                  value={tiktok.creatorName}
                  onChange={(e) => onUpdateTikTok({ ...tiktok, creatorName: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-500 block mb-1">Description / Hashtags</label>
              <textarea
                rows={2}
                value={tiktok.description}
                onChange={(e) => onUpdateTikTok({ ...tiktok, description: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] p-2.5 text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {/* Visual Backdrop */}
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">9:16 Video Backdrop</h2>
              <div>
                <input
                  ref={mediaInputRef}
                  type="file"
                  accept="image/*,video/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadMedia(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => mediaInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#7C3AED] dark:text-[#A78BFA] hover:underline"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>Upload Photo / Video</span>
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {BUILTIN_BACKDROPS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onUpdateTikTok({ ...tiktok, backdropId: b.id })}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                    tiktok.backdropId === b.id
                      ? 'border-[#3B82F6] bg-[#3B82F6]/15 text-slate-900 dark:text-white'
                      : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {b.label}
                </button>
              ))}
              {customMediaUrl && (
                <button
                  type="button"
                  onClick={() => onUpdateTikTok({ ...tiktok, backdropId: 'custom' })}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                    tiktok.backdropId === 'custom'
                      ? 'border-[#3B82F6] bg-[#3B82F6]/15 text-slate-900 dark:text-white'
                      : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Uploaded {customMediaIsVideo ? 'Video' : 'Photo'}
                </button>
              )}
              <button
                type="button"
                onClick={() => onUpdateTikTok({ ...tiktok, showWaveform: !tiktok.showWaveform })}
                className="ml-auto text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                Waveform: {tiktok.showWaveform ? 'On' : 'Off'}
              </button>
            </div>
          </div>

          {/* Captions Editor */}
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Timed Captions</h2>
              <div className="flex items-center gap-2">
                <select
                  value={tiktok.captionStyle}
                  onChange={(e) => onUpdateTikTok({ ...tiktok, captionStyle: e.target.value as TikTokMetadata['captionStyle'] })}
                  className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-2 py-1 text-xs text-slate-900 dark:text-white"
                >
                  <option value="bold-center">Bold Center</option>
                  <option value="cinematic-lower">Cinematic Lower</option>
                  <option value="minimal-sub">Minimal Subtitle</option>
                </select>
                <button
                  type="button"
                  onClick={handleAutoCaptions}
                  disabled={transcribing}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/15 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
                >
                  <Subtitles className="h-3.5 w-3.5" />
                  <span>{transcribing ? 'Transcribing...' : 'Auto-Transcribe'}</span>
                </button>
              </div>
            </div>

            <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
              {tiktok.captions.map((c, idx) => (
                <div key={c.id} className="flex items-center gap-2">
                  <input
                    type="number"
                    step={0.5}
                    value={c.start}
                    onChange={(e) =>
                      onUpdateTikTok({
                        ...tiktok,
                        captions: tiktok.captions.map((x) => (x.id === c.id ? { ...x, start: Number(e.target.value) } : x)),
                      })
                    }
                    className="w-14 rounded-md border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-1.5 py-1.5 font-mono text-[11px] text-slate-900 dark:text-white"
                    title="Start seconds"
                  />
                  <input
                    type="number"
                    step={0.5}
                    value={c.end}
                    onChange={(e) =>
                      onUpdateTikTok({
                        ...tiktok,
                        captions: tiktok.captions.map((x) => (x.id === c.id ? { ...x, end: Number(e.target.value) } : x)),
                      })
                    }
                    className="w-14 rounded-md border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-1.5 py-1.5 font-mono text-[11px] text-slate-900 dark:text-white"
                    title="End seconds"
                  />
                  <input
                    value={c.text}
                    onChange={(e) =>
                      onUpdateTikTok({
                        ...tiktok,
                        captions: tiktok.captions.map((x) => (x.id === c.id ? { ...x, text: e.target.value } : x)),
                      })
                    }
                    placeholder="Caption line..."
                    className="flex-1 rounded-md border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => onUpdateTikTok({ ...tiktok, captions: tiktok.captions.filter((_, i) => i !== idx) })}
                    className="text-slate-400 hover:text-red-400 p-1"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                const lastEnd = tiktok.captions[tiktok.captions.length - 1]?.end ?? 0;
                onUpdateTikTok({
                  ...tiktok,
                  captions: [
                    ...tiktok.captions,
                    { id: `cap_${Date.now()}`, start: lastEnd, end: Math.min(targetDuration, lastEnd + 3), text: 'New caption line' },
                  ],
                });
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#7C3AED] dark:text-[#A78BFA] hover:underline"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Caption Line</span>
            </button>
          </div>

          {/* Honest TikTok Publishing Guide */}
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-5 space-y-2 text-xs text-slate-600 dark:text-slate-400">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">How to Publish as a TikTok Original Sound</h3>
            <p className="leading-relaxed">
              This studio exports your finished 9:16 video and audio locally — it does not connect directly to TikTok's API or register sounds automatically.
            </p>
            <ol className="list-decimal pl-4 space-y-1 pt-1">
              <li>Click <strong>Export 9:16 Video</strong> (or download your MP3/WAV and add it inside CapCut or TikTok).</li>
              <li>Open TikTok, tap <strong>+</strong>, and upload your exported video.</li>
              <li>Keep the original audio volume at 100%, add your title/hashtags, and post.</li>
              <li>TikTok automatically attributes the audio as <strong>Original Sound — @{tiktok.creatorName || 'yourhandle'}</strong>. Tap the spinning disc icon to rename it inside TikTok.</li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
};
