import { Mp3Encoder } from '@breezystack/lamejs';
import {
  AudioAnalysisResult,
  EnhancerSettings,
  MixerClip,
  VoiceChangerSettings,
} from '../types/studio';

let sharedAudioCtx: AudioContext | null = null;

export function getAudioContext(): AudioContext {
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export async function decodeBlobToAudioBuffer(blob: Blob): Promise<AudioBuffer> {
  const ctx = getAudioContext();
  const arrayBuffer = await blob.arrayBuffer();
  return ctx.decodeAudioData(arrayBuffer.slice(0));
}

export function extractWaveformPeaks(buffer: AudioBuffer, bars = 160): number[] {
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const blockSize = Math.max(1, Math.floor(ch0.length / bars));
  const peaks: number[] = [];
  let maxVal = 0.001;

  for (let i = 0; i < bars; i++) {
    const start = i * blockSize;
    const end = Math.min(ch0.length, start + blockSize);
    let peak = 0;
    const step = Math.max(1, Math.floor((end - start) / 64));
    for (let j = start; j < end; j += step) {
      const s = ch1 ? Math.max(Math.abs(ch0[j]), Math.abs(ch1[j])) : Math.abs(ch0[j]);
      if (s > peak) peak = s;
    }
    peaks.push(peak);
    if (peak > maxVal) maxVal = peak;
  }
  return peaks.map((p) => p / maxVal);
}

export function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

export function linearToDb(linear: number): number {
  if (linear <= 1e-6) return -96;
  return 20 * Math.log10(linear);
}

export function formatTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function analyzeAudioBuffer(buffer: AudioBuffer): AudioAnalysisResult {
  const sr = buffer.sampleRate;
  const channels = buffer.numberOfChannels;
  const length = buffer.length;
  const duration = buffer.duration;

  let peakLinear = 0;
  let sumSq = 0;
  let clippingSamples = 0;

  const frameSize = Math.max(256, Math.floor(sr * 0.05)); // 50ms analysis frames
  const frameRmsList: number[] = [];
  const silenceRegions: Array<{ start: number; end: number; duration: number }> = [];
  const silenceThreshold = dbToLinear(-42);
  let silenceStart: number | null = null;

  for (let start = 0; start < length; start += frameSize) {
    const end = Math.min(length, start + frameSize);
    let fSq = 0;
    let fPeak = 0;
    for (let i = start; i < end; i++) {
      let s = 0;
      for (let c = 0; c < channels; c++) {
        const val = buffer.getChannelData(c)[i];
        const abs = Math.abs(val);
        if (abs > peakLinear) peakLinear = abs;
        if (abs > fPeak) fPeak = abs;
        if (abs >= 0.995) clippingSamples++;
        s += val * val;
      }
      const meanS = s / channels;
      sumSq += meanS;
      fSq += meanS;
    }
    const fRms = Math.sqrt(fSq / Math.max(1, end - start));
    frameRmsList.push(fRms);

    const frameTime = start / sr;
    if (fRms < silenceThreshold && fPeak < silenceThreshold * 2.2) {
      if (silenceStart === null) silenceStart = frameTime;
    } else if (silenceStart !== null) {
      const sDur = frameTime - silenceStart;
      if (sDur >= 0.35) {
        silenceRegions.push({
          start: Number(silenceStart.toFixed(2)),
          end: Number(frameTime.toFixed(2)),
          duration: Number(sDur.toFixed(2)),
        });
      }
      silenceStart = null;
    }
  }
  if (silenceStart !== null && duration - silenceStart >= 0.35) {
    silenceRegions.push({
      start: Number(silenceStart.toFixed(2)),
      end: Number(duration.toFixed(2)),
      duration: Number((duration - silenceStart).toFixed(2)),
    });
  }

  const rmsLinear = Math.sqrt(sumSq / Math.max(1, length));
  const peakDb = linearToDb(peakLinear);
  const rmsDb = linearToDb(rmsLinear);

  const sortedFrames = [...frameRmsList].sort((a, b) => a - b);
  const noiseFloorLinear = sortedFrames[Math.floor(sortedFrames.length * 0.12)] ?? 0.0001;
  const noiseFloorDb = linearToDb(noiseFloorLinear);
  const dynamicRangeDb = Math.max(0, peakDb - rmsDb);

  const suggestions: string[] = [];
  if (clippingSamples > 12) {
    suggestions.push(`Detected ${clippingSamples} clipped samples. Enable Normalization (-1.0 dBFS) and soften input gain.`);
  }
  if (peakDb < -9) {
    suggestions.push(`Signal peak is quiet (${peakDb.toFixed(1)} dBFS). Enable Normalization to reach TikTok-ready loudness.`);
  }
  if (noiseFloorDb > -48 && rmsDb - noiseFloorDb < 28) {
    suggestions.push(`Background floor is noticeable (${noiseFloorDb.toFixed(1)} dBFS). Increase Noise Reduction to 45–65%.`);
  }
  if (dynamicRangeDb > 18) {
    suggestions.push(`Wide dynamic range (${dynamicRangeDb.toFixed(1)} dB). Use Compression (Ratio 4:1, Threshold -22 dB) for consistent vocal punch.`);
  }
  if (silenceRegions.length >= 2) {
    suggestions.push(`Found ${silenceRegions.length} quiet pause regions. Toggle Silence Removal to tighten pacing for short-form clips.`);
  }
  if (suggestions.length === 0) {
    suggestions.push('Balanced vocal capture. Subtle Presence EQ (+2 dB) and gentle compression will polish it for publishing.');
  }

  return {
    duration,
    sampleRate: sr,
    channels,
    peakLinear,
    peakDb: Number(peakDb.toFixed(1)),
    rmsDb: Number(rmsDb.toFixed(1)),
    clippingSamples,
    noiseFloorDb: Number(noiseFloorDb.toFixed(1)),
    dynamicRangeDb: Number(dynamicRangeDb.toFixed(1)),
    silenceRegions,
    suggestions,
  };
}

export function trimAudioBuffer(buffer: AudioBuffer, startSec: number, endSec: number): AudioBuffer {
  const sr = buffer.sampleRate;
  const s = Math.max(0, Math.min(buffer.length - 1, Math.floor(startSec * sr)));
  const e = Math.max(s + 1, Math.min(buffer.length, Math.floor(endSec * sr)));
  const newLen = e - s;
  const ctx = getAudioContext();
  const out = ctx.createBuffer(buffer.numberOfChannels, newLen, sr);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const srcData = buffer.getChannelData(c);
    const dstData = out.getChannelData(c);
    dstData.set(srcData.subarray(s, e));
    // Gentle 8ms click-free fade at edges
    const fadeSamples = Math.min(Math.floor(sr * 0.008), Math.floor(newLen / 4));
    for (let i = 0; i < fadeSamples; i++) {
      const g = i / fadeSamples;
      dstData[i] *= g;
      dstData[newLen - 1 - i] *= g;
    }
  }
  return out;
}

function applyDynamicGateAndCleanup(
  input: AudioBuffer,
  noiseReduction: number,
  echoReduction: number,
  breathReduction: number
): AudioBuffer {
  const ctx = getAudioContext();
  const sr = input.sampleRate;
  const len = input.length;
  const out = ctx.createBuffer(input.numberOfChannels, len, sr);

  if (noiseReduction <= 0 && echoReduction <= 0 && breathReduction <= 0) {
    for (let c = 0; c < input.numberOfChannels; c++) {
      out.getChannelData(c).set(input.getChannelData(c));
    }
    return out;
  }

  // Estimate noise floor from quietest 12% of 20ms blocks
  const blockSize = Math.max(128, Math.floor(sr * 0.02));
  const energies: number[] = [];
  const ch0 = input.getChannelData(0);
  for (let i = 0; i < len; i += blockSize) {
    const end = Math.min(len, i + blockSize);
    let sq = 0;
    for (let j = i; j < end; j++) sq += ch0[j] * ch0[j];
    energies.push(Math.sqrt(sq / Math.max(1, end - i)));
  }
  const sorted = [...energies].sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.14)] ?? 0.001;

  const nrNorm = noiseReduction / 100;
  const echoNorm = echoReduction / 100;
  const breathNorm = breathReduction / 100;

  const gateThresh = Math.max(0.002, floor * (1.8 + nrNorm * 3.8 + echoNorm * 1.6));
  const floorGain = Math.max(0.06, 1 - nrNorm * 0.85);
  const breathThresh = gateThresh * (1.5 + breathNorm * 1.8);
  const attackCoeff = Math.exp(-1 / (sr * 0.004));
  const releaseCoeff = Math.exp(-1 / (sr * (0.045 + (1 - echoNorm) * 0.09)));

  const gains = new Float32Array(len);
  let env = 0;
  let currentGain = 1;

  for (let i = 0; i < len; i++) {
    let absMax = 0;
    for (let c = 0; c < input.numberOfChannels; c++) {
      const a = Math.abs(input.getChannelData(c)[i]);
      if (a > absMax) absMax = a;
    }
    env = absMax > env ? absMax : env * 0.996 + absMax * 0.004;

    let targetGain = 1;
    if (env < gateThresh) {
      targetGain = floorGain;
    } else if (breathNorm > 0 && env < breathThresh) {
      const t = (env - gateThresh) / Math.max(1e-5, breathThresh - gateThresh);
      targetGain = 1 - breathNorm * 0.45 * (1 - t);
    }

    const coeff = targetGain > currentGain ? attackCoeff : releaseCoeff;
    currentGain = currentGain * coeff + targetGain * (1 - coeff);
    gains[i] = currentGain;
  }

  for (let c = 0; c < input.numberOfChannels; c++) {
    const src = input.getChannelData(c);
    const dst = out.getChannelData(c);
    for (let i = 0; i < len; i++) dst[i] = src[i] * gains[i];
  }
  return out;
}

function removeSilenceRegions(input: AudioBuffer, thresholdDb = -40, minSilenceSec = 0.28): AudioBuffer {
  const sr = input.sampleRate;
  const thresh = dbToLinear(thresholdDb);
  const frameSize = Math.max(256, Math.floor(sr * 0.025));
  const keepPad = Math.floor(sr * 0.06); // preserve natural word tails
  const activeMask = new Uint8Array(input.length);

  for (let i = 0; i < input.length; i += frameSize) {
    const end = Math.min(input.length, i + frameSize);
    let sq = 0;
    for (let j = i; j < end; j++) {
      const s = input.getChannelData(0)[j];
      sq += s * s;
    }
    const rms = Math.sqrt(sq / Math.max(1, end - i));
    if (rms >= thresh) {
      const s0 = Math.max(0, i - keepPad);
      const s1 = Math.min(input.length, end + keepPad);
      for (let k = s0; k < s1; k++) activeMask[k] = 1;
    }
  }

  // Keep short gaps smaller than minSilenceSec
  const minSamples = Math.floor(minSilenceSec * sr);
  let gapStart = -1;
  for (let i = 0; i < input.length; i++) {
    if (activeMask[i] === 0 && gapStart === -1) gapStart = i;
    else if (activeMask[i] === 1 && gapStart !== -1) {
      if (i - gapStart < minSamples) {
        for (let k = gapStart; k < i; k++) activeMask[k] = 1;
      }
      gapStart = -1;
    }
  }

  let keptCount = 0;
  for (let i = 0; i < input.length; i++) if (activeMask[i]) keptCount++;
  if (keptCount < sr * 0.2) return input; // safety fallback

  const ctx = getAudioContext();
  const out = ctx.createBuffer(input.numberOfChannels, keptCount, sr);
  for (let c = 0; c < input.numberOfChannels; c++) {
    const src = input.getChannelData(c);
    const dst = out.getChannelData(c);
    let idx = 0;
    for (let i = 0; i < input.length; i++) {
      if (activeMask[i]) dst[idx++] = src[i];
    }
  }
  return out;
}

// Granular overlap-add pitch shifter preserving duration independently of pitch
function pitchShiftGranular(input: AudioBuffer, semitones: number, speed = 1): AudioBuffer {
  const safeSpeed = Math.max(0.65, Math.min(1.4, speed));
  if (Math.abs(semitones) < 0.08 && Math.abs(safeSpeed - 1) < 0.02) {
    return input;
  }

  const sr = input.sampleRate;
  const pitchRatio = Math.pow(2, semitones / 12);
  const outLen = Math.max(1, Math.floor(input.length / safeSpeed));
  const ctx = getAudioContext();
  const out = ctx.createBuffer(input.numberOfChannels, outLen, sr);

  const grainSize = 2048;
  const hopOut = grainSize / 4; // 75% overlap for smooth vocal quality
  const window = new Float32Array(grainSize);
  for (let i = 0; i < grainSize; i++) {
    window[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (grainSize - 1)));
  }

  for (let c = 0; c < input.numberOfChannels; c++) {
    const src = input.getChannelData(c);
    const dst = out.getChannelData(c);
    const norm = new Float32Array(outLen);

    for (let outPos = 0; outPos < outLen; outPos += hopOut) {
      const srcCenter = outPos * safeSpeed;
      for (let i = 0; i < grainSize; i++) {
        const writeIdx = outPos + i;
        if (writeIdx >= outLen) break;
        const readPos = srcCenter + (i - grainSize / 2) * pitchRatio;
        if (readPos >= 0 && readPos < src.length - 1) {
          const i0 = Math.floor(readPos);
          const frac = readPos - i0;
          const sample = src[i0] * (1 - frac) + src[i0 + 1] * frac;
          const w = window[i];
          dst[writeIdx] += sample * w;
          norm[writeIdx] += w;
        }
      }
    }

    for (let i = 0; i < outLen; i++) {
      if (norm[i] > 0.001) dst[i] /= norm[i];
    }
  }
  return out;
}

export function createReverbImpulse(ctx: BaseAudioContext, durationSec = 2.0, decay = 2.8): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, decay);
      const white = Math.random() * 2 - 1;
      // Gentle low-pass darkening for natural studio plate/hall feel
      last = last * 0.42 + white * 0.58;
      data[i] = last * env;
    }
  }
  return impulse;
}

function normalizeBuffer(buffer: AudioBuffer, targetPeakDb: number): AudioBuffer {
  let maxAbs = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < d.length; i++) {
      const a = Math.abs(d[i]);
      if (a > maxAbs) maxAbs = a;
    }
  }
  if (maxAbs < 1e-5) return buffer;
  const targetLinear = dbToLinear(Math.min(-0.1, Math.max(-12, targetPeakDb)));
  const gain = targetLinear / maxAbs;
  // Soft tanh limiter safeguard
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < d.length; i++) {
      d[i] = Math.max(-0.99, Math.min(0.99, d[i] * gain));
    }
  }
  return buffer;
}

export async function renderEnhancedVoice(
  rawSource: AudioBuffer,
  enhancer: EnhancerSettings,
  changer: VoiceChangerSettings,
  targetSampleRate?: number
): Promise<AudioBuffer> {
  // 1. Pre-processing: silence trimming, noise/echo gate, and granular pitch/speed shifting
  let stage = rawSource;

  if (enhancer.enabled && enhancer.silenceRemoval) {
    stage = removeSilenceRegions(stage, -40, 0.28);
  }

  if (enhancer.enabled && (enhancer.noiseReduction > 0 || enhancer.echoReduction > 0 || enhancer.breathReduction > 0)) {
    stage = applyDynamicGateAndCleanup(
      stage,
      enhancer.noiseReduction,
      enhancer.echoReduction,
      enhancer.breathReduction
    );
  }

  const effectivePitch = changer.pitchSemitones * (changer.intensity / 100);
  const effectiveSpeed = 1 + (changer.speed - 1) * (changer.intensity / 100);
  if (Math.abs(effectivePitch) >= 0.08 || Math.abs(effectiveSpeed - 1) >= 0.02) {
    stage = pitchShiftGranular(stage, effectivePitch, effectiveSpeed);
  }

  // 2. Real OfflineAudioContext DSP graph (EQ, De-esser, Formant filters, Compression, Reverb, Echo)
  const sr = targetSampleRate || stage.sampleRate || 48000;
  const reverbTail = enhancer.enabled && enhancer.reverbMix > 0 ? 1.4 : enhancer.echoMix > 0 ? 0.9 : 0.1;
  const outLength = Math.ceil((stage.duration + reverbTail) * sr);
  const offline = new OfflineAudioContext(2, Math.max(1, outLength), sr);

  const src = offline.createBufferSource();
  src.buffer = stage;

  let head: AudioNode = src;

  if (enhancer.enabled) {
    // Rumble high-pass filter scales with noiseReduction
    const hp = offline.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 65 + enhancer.noiseReduction * 0.65;
    hp.Q.value = 0.7;
    head.connect(hp);
    head = hp;

    // De-esser notch at sibilance band (~6.2 kHz)
    if (enhancer.deEsser > 0) {
      const ds = offline.createBiquadFilter();
      ds.type = 'peaking';
      ds.frequency.value = 6200;
      ds.Q.value = 3.2;
      ds.gain.value = -(enhancer.deEsser / 100) * 9;
      head.connect(ds);
      head = ds;
    }

    // 5-Band EQ + Bass Boost
    const low = offline.createBiquadFilter();
    low.type = 'lowshelf';
    low.frequency.value = 110;
    low.gain.value = enhancer.lowGain + enhancer.bassBoost * 0.8;

    const lowMid = offline.createBiquadFilter();
    lowMid.type = 'peaking';
    lowMid.frequency.value = 320;
    lowMid.Q.value = 1.1;
    lowMid.gain.value = enhancer.lowMidGain;

    const mid = offline.createBiquadFilter();
    mid.type = 'peaking';
    mid.frequency.value = 1200;
    mid.Q.value = 1.0;
    mid.gain.value = enhancer.midGain;

    const presence = offline.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = 3400;
    presence.Q.value = 1.2;
    presence.gain.value = enhancer.presenceGain + (changer.clarity - 40) * 0.06;

    const air = offline.createBiquadFilter();
    air.type = 'highshelf';
    air.frequency.value = 9500;
    air.gain.value = enhancer.airGain;

    head.connect(low);
    low.connect(lowMid);
    lowMid.connect(mid);
    mid.connect(presence);
    presence.connect(air);
    head = air;
  }

  // Voice Changer Tone Tilt & Formant Resonator Shaping
  const intensityScale = changer.intensity / 100;
  if (Math.abs(changer.tone) > 2 && intensityScale > 0) {
    const toneLow = offline.createBiquadFilter();
    toneLow.type = 'lowshelf';
    toneLow.frequency.value = 220;
    toneLow.gain.value = -(changer.tone / 100) * 7 * intensityScale;

    const toneHigh = offline.createBiquadFilter();
    toneHigh.type = 'highshelf';
    toneHigh.frequency.value = 3800;
    toneHigh.gain.value = (changer.tone / 100) * 7 * intensityScale;

    head.connect(toneLow);
    toneLow.connect(toneHigh);
    head = toneHigh;
  }

  if (Math.abs(changer.formant) > 2 && intensityScale > 0) {
    const shiftFactor = Math.pow(2, (changer.formant / 100) * 0.45 * intensityScale);
    const f1 = offline.createBiquadFilter();
    f1.type = 'peaking';
    f1.frequency.value = Math.min(2400, Math.max(220, 520 * shiftFactor));
    f1.Q.value = 2.1;
    f1.gain.value = (changer.formant < 0 ? 4.5 : -2.5) * intensityScale;

    const f2 = offline.createBiquadFilter();
    f2.type = 'peaking';
    f2.frequency.value = Math.min(5000, Math.max(700, 1750 * shiftFactor));
    f2.Q.value = 1.8;
    f2.gain.value = (changer.formant < 0 ? -2.0 : 3.5) * intensityScale;

    head.connect(f1);
    f1.connect(f2);
    head = f2;
  }

  // Dynamics Compressor + Stability leveling
  const comp = offline.createDynamicsCompressor();
  if (enhancer.enabled) {
    comp.threshold.value = enhancer.compressorThreshold - (changer.stability - 45) * 0.14;
    comp.ratio.value = Math.min(14, Math.max(1, enhancer.compressorRatio + (changer.stability - 45) * 0.06));
    comp.knee.value = 12;
    comp.attack.value = 0.008;
    comp.release.value = 0.18;
  } else {
    comp.threshold.value = -12;
    comp.ratio.value = 1.5;
  }
  head.connect(comp);
  head = comp;

  // Dry/Wet spatial mix (Reverb & Echo)
  const masterGain = offline.createGain();
  masterGain.gain.value = 1.0;

  const dryGain = offline.createGain();
  dryGain.gain.value = 1.0;
  head.connect(dryGain);
  dryGain.connect(masterGain);

  if (enhancer.enabled && enhancer.reverbMix > 0) {
    const convolver = offline.createConvolver();
    convolver.buffer = createReverbImpulse(offline, 2.2, 2.5);
    const revWet = offline.createGain();
    revWet.gain.value = (enhancer.reverbMix / 100) * 0.85;
    head.connect(convolver);
    convolver.connect(revWet);
    revWet.connect(masterGain);
  }

  if (enhancer.enabled && enhancer.echoMix > 0) {
    const delay = offline.createDelay(1.0);
    delay.delayTime.value = 0.28;
    const feedback = offline.createGain();
    feedback.gain.value = Math.min(0.55, 0.22 + (enhancer.echoMix / 100) * 0.35);
    const echoWet = offline.createGain();
    echoWet.gain.value = (enhancer.echoMix / 100) * 0.65;
    const echoFilter = offline.createBiquadFilter();
    echoFilter.type = 'lowpass';
    echoFilter.frequency.value = 3200;

    head.connect(delay);
    delay.connect(echoFilter);
    echoFilter.connect(feedback);
    feedback.connect(delay);
    echoFilter.connect(echoWet);
    echoWet.connect(masterGain);
  }

  masterGain.connect(offline.destination);
  src.start(0);

  let rendered = await offline.startRendering();
  if (enhancer.enabled && enhancer.normalize) {
    rendered = normalizeBuffer(rendered, enhancer.targetPeakDb);
  }
  return rendered;
}

export async function renderMixdown(
  clips: MixerClip[],
  bufferMap: Map<string, AudioBuffer>,
  targetDuration?: number,
  sampleRate = 48000
): Promise<AudioBuffer> {
  const anySolo = clips.some((c) => c.solo);
  const active = clips.filter((c) => (anySolo ? c.solo : !c.muted) && bufferMap.has(c.audioId));

  let maxEnd = targetDuration && targetDuration > 0 ? targetDuration : 0;
  for (const clip of active) {
    const playDur = Math.max(0.05, clip.trimEnd - clip.trimStart);
    if (clip.startTime + playDur > maxEnd) maxEnd = clip.startTime + playDur;
  }
  const finalDuration = Math.max(1, targetDuration && targetDuration > 0 ? targetDuration : maxEnd);

  const offline = new OfflineAudioContext(2, Math.ceil(finalDuration * sampleRate), sampleRate);
  const master = offline.createDynamicsCompressor();
  master.threshold.value = -3;
  master.ratio.value = 4;
  master.attack.value = 0.005;
  master.release.value = 0.12;
  master.connect(offline.destination);

  for (const clip of active) {
    const buf = bufferMap.get(clip.audioId);
    if (!buf) continue;
    const playDur = Math.max(0.05, Math.min(buf.duration - clip.trimStart, clip.trimEnd - clip.trimStart));
    const startAt = Math.max(0, clip.startTime);
    if (startAt >= finalDuration) continue;
    const clampedDur = Math.min(playDur, finalDuration - startAt);
    if (clampedDur <= 0.01) continue;

    const src = offline.createBufferSource();
    src.buffer = buf;

    const gain = offline.createGain();
    const vol = Math.max(0.0001, clip.volume);
    gain.gain.setValueAtTime(clip.fadeIn > 0 ? 0.0001 : vol, startAt);
    if (clip.fadeIn > 0) {
      gain.gain.linearRampToValueAtTime(vol, Math.min(startAt + clampedDur, startAt + clip.fadeIn));
    }
    if (clip.fadeOut > 0 && clampedDur > clip.fadeOut) {
      const fadeOutStart = startAt + clampedDur - clip.fadeOut;
      gain.gain.setValueAtTime(vol, fadeOutStart);
      gain.gain.linearRampToValueAtTime(0.0001, startAt + clampedDur);
    }

    const pan = offline.createStereoPanner();
    pan.pan.value = Math.max(-1, Math.min(1, clip.pan));

    src.connect(gain);
    gain.connect(pan);
    pan.connect(master);

    src.start(startAt, Math.max(0, clip.trimStart), clampedDur);
  }

  const rendered = await offline.startRendering();
  return normalizeBuffer(rendered, -0.8);
}

export function encodeWav(buffer: AudioBuffer, bitDepth: 16 | 24 = 16): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const ab = new ArrayBuffer(44 + dataSize);
  const view = new DataView(ab);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, buffer.getChannelData(c)[i]));
      if (bitDepth === 16) {
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
        offset += 2;
      } else {
        const val = Math.round(sample < 0 ? sample * 0x800000 : sample * 0x7fffff);
        view.setUint8(offset, val & 0xff);
        view.setUint8(offset + 1, (val >> 8) & 0xff);
        view.setUint8(offset + 2, (val >> 16) & 0xff);
        offset += 3;
      }
    }
  }
  return new Blob([ab], { type: 'audio/wav' });
}

export function encodeMp3(buffer: AudioBuffer, kbps = 192): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const encoder = new Mp3Encoder(numChannels, sampleRate, kbps);

  const toInt16 = (f32: Float32Array): Int16Array => {
    const out = new Int16Array(f32.length);
    for (let i = 0; i < f32.length; i++) {
      const s = Math.max(-1, Math.min(1, f32[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  };

  const left = toInt16(buffer.getChannelData(0));
  const right = numChannels === 2 ? toInt16(buffer.getChannelData(1)) : left;

  const chunks: Uint8Array[] = [];
  const blockSize = 1152;

  for (let i = 0; i < left.length; i += blockSize) {
    const lChunk = left.subarray(i, i + blockSize);
    const mp3buf =
      numChannels === 2
        ? encoder.encodeBuffer(lChunk, right.subarray(i, i + blockSize))
        : encoder.encodeBuffer(lChunk);
    if (mp3buf.length > 0) chunks.push(new Uint8Array(mp3buf));
  }
  const endBuf = encoder.flush();
  if (endBuf.length > 0) chunks.push(new Uint8Array(endBuf));

  return new Blob(chunks as BlobPart[], { type: 'audio/mpeg' });
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export function base64ToBlob(base64: string, mimeType = 'audio/wav'): Blob {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mimeType });
}

export function triggerDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
