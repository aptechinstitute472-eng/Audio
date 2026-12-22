import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  Square,
  Upload,
} from 'lucide-react';
import { AudioAnalysisResult } from '../types/studio';
import {
  decodeBlobToAudioBuffer,
  encodeWav,
  extractWaveformPeaks,
  formatTime,
  getAudioContext,
  trimAudioBuffer,
} from '../lib/audioEngine';
import { WaveformCanvas } from './WaveformCanvas';
import { StudioSlider } from './AudioControls';

interface RecordStudioViewProps {
  currentAudioBuffer: AudioBuffer | null;
  currentAudioName: string | null;
  analysis: AudioAnalysisResult | null;
  onSaveAudio: (blob: Blob, name: string, addToMixer: boolean) => Promise<void>;
  onProceedToEnhancer: () => void;
  onNotify: (msg: string, tone?: 'info' | 'error' | 'success') => void;
}

export const RecordStudioView: React.FC<RecordStudioViewProps> = ({
  currentAudioBuffer,
  currentAudioName,
  analysis,
  onSaveAudio,
  onProceedToEnhancer,
  onNotify,
}) => {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [recState, setRecState] = useState<'idle' | 'recording' | 'paused'>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [inputLevel, setInputLevel] = useState(0);
  const [draftBuffer, setDraftBuffer] = useState<AudioBuffer | null>(null);
  const [draftName, setDraftName] = useState<string>('');
  const [draftPeaks, setDraftPeaks] = useState<number[]>([]);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playProgress, setPlayProgress] = useState(0);
  const [saving, setSaving] = useState(false);
  const [draggingFile, setDraggingFile] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const pausedTotalRef = useRef<number>(0);
  const pauseStartedRef = useRef<number>(0);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const playRafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeBuf = draftBuffer || currentAudioBuffer;
  const activeName = draftBuffer ? draftName : currentAudioName || 'Untitled Recording';

  useEffect(() => {
    if (activeBuf) {
      setDraftPeaks(extractWaveformPeaks(activeBuf, 140));
    } else {
      setDraftPeaks([]);
    }
  }, [activeBuf]);

  useEffect(() => {
    const loadDevices = async () => {
      try {
        if (!navigator.mediaDevices?.enumerateDevices) return;
        const list = await navigator.mediaDevices.enumerateDevices();
        const inputs = list.filter((d) => d.kind === 'audioinput');
        setDevices(inputs);
        if (inputs.length > 0 && !selectedDeviceId) {
          setSelectedDeviceId(inputs[0].deviceId);
        }
      } catch {
        // Permission not yet granted; device list refreshes after mic access.
      }
    };
    loadDevices();
    return () => {
      stopStreams();
      stopPlayback();
    };
  }, []);

  const stopStreams = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (timerRef.current) window.clearInterval(timerRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setInputLevel(0);
  };

  const stopPlayback = () => {
    if (playRafRef.current) cancelAnimationFrame(playRafRef.current);
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.stop();
      } catch {
        // already stopped
      }
      sourceNodeRef.current = null;
    }
    setIsPlaying(false);
    setPlayProgress(0);
  };

  const drawLiveScope = () => {
    const analyser = analyserRef.current;
    const canvas = liveCanvasRef.current;
    if (!analyser || !canvas) return;

    const bufferLength = analyser.fftSize;
    const data = new Uint8Array(bufferLength);

    const loop = () => {
      analyser.getByteTimeDomainData(data);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      let sumSq = 0;
      for (let i = 0; i < data.length; i++) {
        const v = (data[i] - 128) / 128;
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / data.length);
      setInputLevel(Math.min(100, Math.round(rms * 240)));

      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = '#0E0E15';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(148,163,184,0.16)';
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, '#8B5CF6');
      grad.addColorStop(1, '#3B82F6');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2;
      ctx.beginPath();

      const slice = w / data.length;
      for (let i = 0; i < data.length; i++) {
        const y = (data[i] / 255) * h;
        if (i === 0) ctx.moveTo(0, y);
        else ctx.lineTo(i * slice, y);
      }
      ctx.stroke();
      rafRef.current = requestAnimationFrame(loop);
    };
    loop();
  };

  const startRecording = async () => {
    stopPlayback();
    if (!navigator.mediaDevices?.getUserMedia) {
      onNotify('Microphone recording is not supported in this browser. Try uploading an audio file.', 'error');
      return;
    }

    try {
      const constraints: MediaStreamConstraints = {
        audio: selectedDeviceId
          ? { deviceId: { exact: selectedDeviceId }, echoCancellation: true, noiseSuppression: false, autoGainControl: false }
          : { echoCancellation: true, noiseSuppression: false, autoGainControl: false },
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;

      // Refresh labeled device list after permission granted
      const list = await navigator.mediaDevices.enumerateDevices();
      setDevices(list.filter((d) => d.kind === 'audioinput'));

      const ctx = getAudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      src.connect(analyser);
      analyserRef.current = analyser;

      const mimeOptions = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
      const chosenMime = mimeOptions.find((m) => MediaRecorder.isTypeSupported(m));
      const recorder = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        stopStreams();
        try {
          const decoded = await decodeBlobToAudioBuffer(blob);
          const stamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }).replace(':', '');
          setDraftBuffer(decoded);
          setDraftName(`Voice Take ${stamp}.wav`);
          setTrimStart(0);
          setTrimEnd(1);
          onNotify(`Captured ${formatTime(decoded.duration)} of audio. Preview, trim, and save to your project.`, 'success');
        } catch {
          onNotify('Could not decode the recorded audio format. Please try another browser or upload a WAV/MP3.', 'error');
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(200);
      setRecState('recording');
      startTimeRef.current = Date.now();
      pausedTotalRef.current = 0;
      setElapsedSec(0);

      timerRef.current = window.setInterval(() => {
        if (mediaRecorderRef.current?.state === 'recording') {
          setElapsedSec((Date.now() - startTimeRef.current - pausedTotalRef.current) / 1000);
        }
      }, 100);

      drawLiveScope();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Microphone permission denied.';
      onNotify(`Microphone access failed: ${msg}`, 'error');
    }
  };

  const togglePause = () => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      rec.pause();
      pauseStartedRef.current = Date.now();
      setRecState('paused');
    } else if (rec.state === 'paused') {
      pausedTotalRef.current += Date.now() - pauseStartedRef.current;
      rec.resume();
      setRecState('recording');
    }
  };

  const stopRecording = () => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    }
    setRecState('idle');
  };

  const handleFile = async (file: File) => {
    stopPlayback();
    try {
      const decoded = await decodeBlobToAudioBuffer(file);
      setDraftBuffer(decoded);
      setDraftName(file.name);
      setTrimStart(0);
      setTrimEnd(1);
      onNotify(`Loaded "${file.name}" (${formatTime(decoded.duration)}). Click Save to Project to persist locally.`, 'success');
    } catch {
      onNotify(`Unsupported or corrupted audio file: "${file.name}". Try WAV, MP3, M4A, OGG, or WEBM.`, 'error');
    }
  };

  const playActive = (fromRatio = trimStart) => {
    if (!activeBuf) return;
    stopPlayback();
    const ctx = getAudioContext();
    const startSec = Math.max(0, fromRatio * activeBuf.duration);
    const endSec = Math.max(startSec + 0.05, trimEnd * activeBuf.duration);
    const src = ctx.createBufferSource();
    src.buffer = activeBuf;
    src.connect(ctx.destination);
    sourceNodeRef.current = src;

    const startedAt = ctx.currentTime;
    const playDur = endSec - startSec;
    src.start(0, startSec, playDur);
    setIsPlaying(true);

    const tick = () => {
      const elapsed = ctx.currentTime - startedAt;
      const prog = Math.min(trimEnd, fromRatio + elapsed / activeBuf.duration);
      setPlayProgress(prog);
      if (elapsed < playDur && sourceNodeRef.current === src) {
        playRafRef.current = requestAnimationFrame(tick);
      } else {
        setIsPlaying(false);
        setPlayProgress(0);
      }
    };
    tick();
    src.onended = () => {
      if (sourceNodeRef.current === src) {
        setIsPlaying(false);
        setPlayProgress(0);
      }
    };
  };

  const handleApplyTrim = () => {
    if (!activeBuf) return;
    const s = trimStart * activeBuf.duration;
    const e = trimEnd * activeBuf.duration;
    if (e - s < 0.25) {
      onNotify('Trimmed selection must be at least 0.25 seconds long.', 'error');
      return;
    }
    const trimmed = trimAudioBuffer(activeBuf, s, e);
    setDraftBuffer(trimmed);
    setDraftName(activeName.replace(/\.[^.]+$/, '') + '-trimmed.wav');
    setTrimStart(0);
    setTrimEnd(1);
    onNotify(`Trimmed audio to ${formatTime(trimmed.duration)}. Click Save to Project to keep changes.`, 'success');
  };

  const handleSave = async () => {
    if (!activeBuf) return;
    setSaving(true);
    try {
      const wavBlob = encodeWav(activeBuf, 16);
      const outName = activeName.endsWith('.wav') ? activeName : `${activeName.replace(/\.[^.]+$/, '')}.wav`;
      await onSaveAudio(wavBlob, outName, true);
      setDraftBuffer(null);
      setTrimStart(0);
      setTrimEnd(1);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">Voice Recording Studio</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Capture clean microphone takes or upload audio files. Everything stays private inside your browser until you choose to use an AI feature.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm,.flac"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFile(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#161620] px-4 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Upload Audio</span>
          </button>
        </div>
      </div>

      {/* Live Recording Deck */}
      <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1 min-w-[220px] flex-1 max-w-sm">
            <label htmlFor="mic-select" className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Microphone Input
            </label>
            <select
              id="mic-select"
              value={selectedDeviceId}
              onChange={(e) => setSelectedDeviceId(e.target.value)}
              disabled={recState !== 'idle'}
              className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-[#7C3AED]"
            >
              {devices.length === 0 ? (
                <option value="">Default Microphone</option>
              ) : (
                devices.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Microphone ${i + 1}`}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="flex items-center gap-6">
            <div className="text-right">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Timer</div>
              <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-white">
                {formatTime(elapsedSec)}
              </div>
            </div>
            <div className="w-28">
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>Input Level</span>
                <span className="font-mono tabular-nums">{inputLevel}%</span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                <div
                  className={`h-full transition-all duration-75 ${
                    inputLevel > 85 ? 'bg-red-500' : inputLevel > 65 ? 'bg-amber-500' : 'bg-[#7C3AED]'
                  }`}
                  style={{ width: `${inputLevel}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Live Scope */}
        <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-white/[0.08] bg-[#0E0E15]">
          <canvas ref={liveCanvasRef} width={960} height={116} className="block w-full h-[116px]" />
        </div>

        {/* Transport Buttons */}
        <div className="flex flex-wrap items-center justify-center gap-3">
          {recState === 'idle' ? (
            <button
              type="button"
              onClick={startRecording}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#7C3AED] px-6 py-2.5 text-sm font-medium text-white hover:bg-[#6D28D9] transition whitespace-nowrap"
            >
              <Mic className="h-4 w-4" />
              <span>Start Recording</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={togglePause}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-white/15 bg-white/[0.08] px-5 py-2.5 text-sm font-medium text-slate-900 dark:text-white hover:bg-white/15 whitespace-nowrap"
              >
                {recState === 'paused' ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                <span>{recState === 'paused' ? 'Resume' : 'Pause'}</span>
              </button>
              <button
                type="button"
                onClick={stopRecording}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-red-600 px-6 py-2.5 text-sm font-medium text-white hover:bg-red-700 whitespace-nowrap"
              >
                <Square className="h-4 w-4" />
                <span>Stop Recording</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Dropzone & Trimmer */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDraggingFile(true);
        }}
        onDragLeave={() => setDraggingFile(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDraggingFile(false);
          const f = e.dataTransfer.files?.[0];
          if (f) handleFile(f);
        }}
        className={`rounded-xl border transition p-6 space-y-5 ${
          draggingFile
            ? 'border-[#7C3AED] bg-[#7C3AED]/10'
            : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {activeBuf ? activeName : 'Review & Trim Take'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {activeBuf
                ? `${formatTime(activeBuf.duration)} · ${activeBuf.sampleRate} Hz · ${activeBuf.numberOfChannels} channel${activeBuf.numberOfChannels > 1 ? 's' : ''}`
                : 'Record a take above or drop a WAV, MP3, M4A, OGG, or WEBM file here.'}
            </p>
          </div>
          {draftBuffer && (
            <button
              type="button"
              onClick={() => {
                setDraftBuffer(null);
                setTrimStart(0);
                setTrimEnd(1);
              }}
              className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Discard Draft</span>
            </button>
          )}
        </div>

        {activeBuf ? (
          <>
            <WaveformCanvas
              peaks={draftPeaks}
              height={120}
              progress={playProgress}
              trimStart={trimStart}
              trimEnd={trimEnd}
              onSeek={(ratio) => {
                if (ratio >= trimStart && ratio <= trimEnd) playActive(ratio);
              }}
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <StudioSlider
                label="Trim In Point"
                min={0}
                max={Math.max(0.05, trimEnd - 0.02)}
                step={0.005}
                value={trimStart}
                displayValue={formatTime(trimStart * activeBuf.duration)}
                onChange={setTrimStart}
              />
              <StudioSlider
                label="Trim Out Point"
                min={Math.min(0.95, trimStart + 0.02)}
                max={1}
                step={0.005}
                value={trimEnd}
                displayValue={formatTime(trimEnd * activeBuf.duration)}
                onChange={setTrimEnd}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => (isPlaying ? stopPlayback() : playActive(trimStart))}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2 text-xs font-medium text-white hover:bg-[#2563EB] whitespace-nowrap"
                >
                  {isPlaying ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  <span>{isPlaying ? 'Stop' : 'Play Selection'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleApplyTrim}
                  disabled={trimStart <= 0.001 && trimEnd >= 0.999}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-white/15 px-4 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-40 whitespace-nowrap"
                >
                  <Scissors className="h-3.5 w-3.5" />
                  <span>Apply Trim</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#7C3AED] px-4 py-2 text-xs font-medium text-white hover:bg-[#6D28D9] disabled:opacity-60 whitespace-nowrap"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>{saving ? 'Saving...' : 'Save to Project'}</span>
                </button>
                {currentAudioBuffer && !draftBuffer && (
                  <button
                    type="button"
                    onClick={onProceedToEnhancer}
                    className="rounded-lg border border-slate-300 dark:border-white/15 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
                  >
                    Open Enhancer
                  </button>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 dark:border-white/15 py-12 text-center">
            <Upload className="h-6 w-6 text-slate-400" />
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Drag and drop an audio file here</p>
            <p className="mt-1 text-xs text-slate-500">Supports WAV, MP3, M4A, OGG, WEBM, and FLAC</p>
          </div>
        )}
      </div>

      {analysis && (
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Quick Signal Inspection</h3>
          <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div>
              <div className="text-slate-500">Peak Level</div>
              <div className="mt-0.5 font-mono tabular-nums font-medium text-slate-900 dark:text-white">{analysis.peakDb} dBFS</div>
            </div>
            <div>
              <div className="text-slate-500">RMS Loudness</div>
              <div className="mt-0.5 font-mono tabular-nums font-medium text-slate-900 dark:text-white">{analysis.rmsDb} dBFS</div>
            </div>
            <div>
              <div className="text-slate-500">Noise Floor Est.</div>
              <div className="mt-0.5 font-mono tabular-nums font-medium text-slate-900 dark:text-white">{analysis.noiseFloorDb} dBFS</div>
            </div>
            <div>
              <div className="text-slate-500">Silence Regions</div>
              <div className="mt-0.5 font-mono tabular-nums font-medium text-slate-900 dark:text-white">{analysis.silenceRegions.length}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
