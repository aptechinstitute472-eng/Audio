import { SfxDefinition } from '../types/studio';
import { createReverbImpulse, encodeWav, getAudioContext } from './audioEngine';

export const SFX_DEFINITIONS: SfxDefinition[] = [
  { id: 'cinematic-impact', name: 'Cinematic Impact', category: 'Impact', duration: 3.0, description: 'Heavy sub hit with darkened hall tail' },
  { id: 'bass-drop', name: 'Sub Bass Drop', category: 'Bass', duration: 2.6, description: 'Pitch-swept 808 drop for bold entrances' },
  { id: 'whoosh', name: 'Fast Whoosh', category: 'Transition', duration: 1.4, description: 'Filtered stereo sweep transition' },
  { id: 'dramatic-transition', name: 'Dramatic Transition', category: 'Transition', duration: 2.2, description: 'Rising sweep into punchy transient cut' },
  { id: 'dark-atmosphere', name: 'Dark Atmosphere', category: 'Atmosphere', duration: 8.0, description: 'Eerie harmonic drone bed for reels' },
  { id: 'deep-boom', name: 'Deep Boom', category: 'Impact', duration: 2.8, description: 'Low resonant movie-trailer boom' },
  { id: 'sub-intro', name: 'Sub Intro Hit', category: 'Intro/Outro', duration: 2.4, description: 'Clean opening sub pulse with shimmer' },
  { id: 'outro-hit', name: 'Outro Fade Hit', category: 'Intro/Outro', duration: 3.2, description: 'Sustained chord tail fading to silence' },
  { id: 'tension-riser', name: 'Tension Riser', category: 'Transition', duration: 4.0, description: 'Building cinematic pitch & filter riser' },
  { id: 'cinematic-braam', name: 'Cinematic Braam', category: 'Bass', duration: 3.6, description: 'Brassy sawtooth sub-horn for villain edits' },
];

const sfxCache = new Map<string, AudioBuffer>();

export async function generateSfxBuffer(id: string): Promise<AudioBuffer> {
  const existing = sfxCache.get(id);
  if (existing) return existing;

  const def = SFX_DEFINITIONS.find((d) => d.id === id) ?? SFX_DEFINITIONS[0];
  const sr = 44100;
  const offline = new OfflineAudioContext(2, Math.ceil(def.duration * sr), sr);

  const noiseBuf = offline.createBuffer(2, Math.ceil(def.duration * sr), sr);
  for (let c = 0; c < 2; c++) {
    const d = noiseBuf.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  const reverb = offline.createConvolver();
  reverb.buffer = createReverbImpulse(offline, 2.4, 2.6);
  const revGain = offline.createGain();
  revGain.gain.value = 0.35;
  reverb.connect(revGain);
  revGain.connect(offline.destination);

  if (id === 'cinematic-impact' || id === 'deep-boom') {
    const osc = offline.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(id === 'deep-boom' ? 110 : 145, 0);
    osc.frequency.exponentialRampToValueAtTime(28, 0.9);
    const og = offline.createGain();
    og.gain.setValueAtTime(0.95, 0);
    og.gain.exponentialRampToValueAtTime(0.001, def.duration);
    osc.connect(og);
    og.connect(offline.destination);
    og.connect(reverb);
    osc.start(0);
    osc.stop(def.duration);

    const n = offline.createBufferSource();
    n.buffer = noiseBuf;
    const lp = offline.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1600, 0);
    lp.frequency.exponentialRampToValueAtTime(160, 1.2);
    const ng = offline.createGain();
    ng.gain.setValueAtTime(0.45, 0);
    ng.gain.exponentialRampToValueAtTime(0.001, 1.4);
    n.connect(lp);
    lp.connect(ng);
    ng.connect(reverb);
    ng.connect(offline.destination);
    n.start(0);
  } else if (id === 'bass-drop') {
    const osc = offline.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, 0);
    osc.frequency.exponentialRampToValueAtTime(34, 1.6);
    const lp = offline.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    const g = offline.createGain();
    g.gain.setValueAtTime(0.001, 0);
    g.gain.linearRampToValueAtTime(0.95, 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, def.duration);
    osc.connect(lp);
    lp.connect(g);
    g.connect(offline.destination);
    osc.start(0);
    osc.stop(def.duration);
  } else if (id === 'whoosh') {
    const n = offline.createBufferSource();
    n.buffer = noiseBuf;
    const bp = offline.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2.4;
    bp.frequency.setValueAtTime(180, 0);
    bp.frequency.exponentialRampToValueAtTime(3200, 0.65);
    bp.frequency.exponentialRampToValueAtTime(220, def.duration);
    const g = offline.createGain();
    g.gain.setValueAtTime(0.001, 0);
    g.gain.linearRampToValueAtTime(0.85, 0.6);
    g.gain.exponentialRampToValueAtTime(0.001, def.duration);
    n.connect(bp);
    bp.connect(g);
    g.connect(offline.destination);
    g.connect(reverb);
    n.start(0);
  } else if (id === 'dramatic-transition') {
    const n = offline.createBufferSource();
    n.buffer = noiseBuf;
    const bp = offline.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 3;
    bp.frequency.setValueAtTime(160, 0);
    bp.frequency.exponentialRampToValueAtTime(4200, 1.3);
    const g = offline.createGain();
    g.gain.setValueAtTime(0.001, 0);
    g.gain.linearRampToValueAtTime(0.65, 1.28);
    g.gain.exponentialRampToValueAtTime(0.001, 1.4);
    n.connect(bp);
    bp.connect(g);
    g.connect(offline.destination);
    n.start(0);

    const osc = offline.createOscillator();
    osc.frequency.setValueAtTime(130, 1.28);
    osc.frequency.exponentialRampToValueAtTime(36, 2.0);
    const og = offline.createGain();
    og.gain.setValueAtTime(0.0001, 0);
    og.gain.setValueAtTime(0.9, 1.28);
    og.gain.exponentialRampToValueAtTime(0.001, def.duration);
    osc.connect(og);
    og.connect(offline.destination);
    og.connect(reverb);
    osc.start(0);
    osc.stop(def.duration);
  } else if (id === 'dark-atmosphere') {
    const freqs = [55, 82.41, 110, 130.81];
    freqs.forEach((f, idx) => {
      const osc = offline.createOscillator();
      osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.value = f + (idx - 1.5) * 0.6;
      const lp = offline.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 340 + idx * 80;
      const g = offline.createGain();
      g.gain.setValueAtTime(0.001, 0);
      g.gain.linearRampToValueAtTime(0.14 / (idx + 1) + 0.04, 1.2);
      g.gain.setValueAtTime(0.14 / (idx + 1) + 0.04, def.duration - 1.8);
      g.gain.exponentialRampToValueAtTime(0.001, def.duration);
      osc.connect(lp);
      lp.connect(g);
      g.connect(offline.destination);
      g.connect(reverb);
      osc.start(0);
      osc.stop(def.duration);
    });
  } else if (id === 'sub-intro' || id === 'outro-hit') {
    const freqs = id === 'sub-intro' ? [65.41, 130.81] : [55, 110, 164.81];
    freqs.forEach((f, idx) => {
      const osc = offline.createOscillator();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.value = f;
      const g = offline.createGain();
      g.gain.setValueAtTime(0.001, 0);
      g.gain.linearRampToValueAtTime(0.35 / (idx + 1) + 0.12, 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, def.duration);
      osc.connect(g);
      g.connect(offline.destination);
      g.connect(reverb);
      osc.start(0);
      osc.stop(def.duration);
    });
  } else if (id === 'tension-riser') {
    const osc = offline.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(65, 0);
    osc.frequency.exponentialRampToValueAtTime(520, def.duration - 0.12);
    const lp = offline.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(220, 0);
    lp.frequency.exponentialRampToValueAtTime(3800, def.duration - 0.12);
    const g = offline.createGain();
    g.gain.setValueAtTime(0.001, 0);
    g.gain.linearRampToValueAtTime(0.38, def.duration - 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, def.duration);
    osc.connect(lp);
    lp.connect(g);
    g.connect(offline.destination);
    g.connect(reverb);
    osc.start(0);
    osc.stop(def.duration);
  } else if (id === 'cinematic-braam') {
    [41.2, 41.6, 82.4, 123.47].forEach((f, idx) => {
      const osc = offline.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * 1.03, 0);
      osc.frequency.exponentialRampToValueAtTime(f, 0.25);
      const lp = offline.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1400, 0);
      lp.frequency.exponentialRampToValueAtTime(280, def.duration);
      const g = offline.createGain();
      g.gain.setValueAtTime(0.001, 0);
      g.gain.linearRampToValueAtTime(0.24 / (idx * 0.4 + 1), 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, def.duration);
      osc.connect(lp);
      lp.connect(g);
      g.connect(offline.destination);
      g.connect(reverb);
      osc.start(0);
      osc.stop(def.duration);
    });
  }

  const rendered = await offline.startRendering();
  sfxCache.set(id, rendered);
  return rendered;
}

export async function generateSfxBlob(id: string): Promise<{ blob: Blob; buffer: AudioBuffer; def: SfxDefinition }> {
  const def = SFX_DEFINITIONS.find((d) => d.id === id) ?? SFX_DEFINITIONS[0];
  const buffer = await generateSfxBuffer(def.id);
  const blob = encodeWav(buffer, 16);
  return { blob, buffer, def };
}

export async function generateDemoVoiceSample(): Promise<Blob> {
  // Creates a subtle rhythmic vocal-style demo tone + ambience clearly labeled as a Demonstration Sample
  const sr = 44100;
  const dur = 5.2;
  const offline = new OfflineAudioContext(2, Math.ceil(dur * sr), sr);

  const bed = offline.createOscillator();
  bed.type = 'triangle';
  bed.frequency.value = 55;
  const bedGain = offline.createGain();
  bedGain.gain.setValueAtTime(0.001, 0);
  bedGain.gain.linearRampToValueAtTime(0.18, 0.6);
  bedGain.gain.setValueAtTime(0.18, 4.1);
  bedGain.gain.exponentialRampToValueAtTime(0.001, dur);
  const lp = offline.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 210;
  bed.connect(lp);
  lp.connect(bedGain);
  bedGain.connect(offline.destination);
  bed.start(0);
  bed.stop(dur);

  // Subtle melodic pulse simulating a voice reel rhythm for immediate EQ/mixer testing
  const notes = [110, 146.83, 130.81, 164.81, 110];
  notes.forEach((f, i) => {
    const start = 0.4 + i * 0.85;
    const osc = offline.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = f;
    const bp = offline.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 650;
    bp.Q.value = 1.6;
    const g = offline.createGain();
    g.gain.setValueAtTime(0.001, start);
    g.gain.linearRampToValueAtTime(0.22, start + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, start + 0.7);
    osc.connect(bp);
    bp.connect(g);
    g.connect(offline.destination);
    osc.start(start);
    osc.stop(start + 0.72);
  });

  const buf = await offline.startRendering();
  // Keep AudioContext warm on click
  void getAudioContext();
  return encodeWav(buf, 16);
}
