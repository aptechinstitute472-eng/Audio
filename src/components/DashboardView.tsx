import React from 'react';
import {
  ArrowRight,
  AudioLines,
  FolderPlus,
  Layers,
  Mic,
  MessageSquareText,
  Radio,
  SlidersHorizontal,
  Upload,
  Video,
  Wand2,
} from 'lucide-react';
import { AudioAnalysisResult, NavRoute, StudioSettings, VoiceProject } from '../types/studio';
import { formatTime } from '../lib/audioEngine';

interface DashboardViewProps {
  settings: StudioSettings;
  projects: VoiceProject[];
  activeProject: VoiceProject;
  analysis: AudioAnalysisResult | null;
  isOnline: boolean;
  aiConfigured: boolean;
  onNavigate: (route: NavRoute) => void;
  onCreateProject: () => void;
  onSelectProject: (id: string) => void;
  onLoadDemoSample: () => void;
  onTriggerUpload: () => void;
}

const STUDIO_HERO_URL = '/src/assets/images/studio_hero_backdrop_1797938443105.jpg';

export const DashboardView: React.FC<DashboardViewProps> = ({
  settings,
  projects,
  activeProject,
  analysis,
  isOnline,
  aiConfigured,
  onNavigate,
  onCreateProject,
  onSelectProject,
  onLoadDemoSample,
  onTriggerUpload,
}) => {
  const effectiveOnline = isOnline && !settings.preferOfflineMode;

  const quickActions: Array<{
    id: string;
    label: string;
    desc: string;
    icon: React.FC<{ className?: string }>;
    action: () => void;
  }> = [
    { id: 'new', label: 'New Voice Project', desc: 'Start a clean session saved locally', icon: FolderPlus, action: onCreateProject },
    { id: 'record', label: 'Record Voice', desc: 'Live mic capture with waveform & trim', icon: Mic, action: () => onNavigate('record') },
    { id: 'upload', label: 'Upload Audio', desc: 'Import WAV, MP3, M4A, WEBM, or OGG', icon: Upload, action: onTriggerUpload },
    { id: 'enhancer', label: 'Voice Enhancer', desc: 'Noise gate, EQ, de-ess & normalization', icon: SlidersHorizontal, action: () => onNavigate('enhancer') },
    { id: 'changer', label: 'Voice Changer', desc: 'Pitch, formant, tone & vocal presets', icon: Radio, action: () => onNavigate('changer') },
    { id: 'dialogue', label: 'Dialogue Generator', desc: 'Urdu, Roman Urdu, English & Hindi TTS', icon: MessageSquareText, action: () => onNavigate('dialogue') },
    { id: 'mixer', label: 'Audio Mixer', desc: 'Multitrack voice, music & SFX timeline', icon: Layers, action: () => onNavigate('mixer') },
    { id: 'tiktok', label: 'TikTok Studio', desc: '15s / 30s / 60s audio & 9:16 video export', icon: Video, action: () => onNavigate('tiktok') },
  ];

  return (
    <div className="space-y-8">
      {/* Studio Hero Banner */}
      <section className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-white/[0.08] bg-[#111118]">
        <div className="relative min-h-[260px] flex flex-col justify-end p-6 sm:p-8">
          <img
            src={STUDIO_HERO_URL}
            alt="Minimalist dark audio mastering booth with condenser microphone"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover object-center opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#09090D]/95 via-[#09090D]/80 to-[#09090D]/40" />
          <div className="relative z-10 max-w-2xl space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
              <span>{settings.authorName}</span>
              <span aria-hidden="true">·</span>
              <span>{effectiveOnline ? (aiConfigured ? 'Online & AI Ready' : 'Local DSP Mode') : 'Offline Workstation Mode'}</span>
              <span aria-hidden="true">·</span>
              <span>Local IndexedDB Storage</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-white">
              {settings.appName}
            </h1>
            <p className="text-sm sm:text-[15px] leading-relaxed text-slate-300 max-w-xl">
              Record your voice, remove background noise, sculpt cinematic tone, generate expressive multilingual dialogue, mix sound effects, and export TikTok-ready audio and 9:16 video.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('record')}
                className="inline-flex items-center gap-2 rounded-lg bg-[#7C3AED] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#6D28D9] transition whitespace-nowrap"
              >
                <Mic className="h-4 w-4" />
                <span>Start Recording</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('dialogue')}
                className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-medium text-white hover:bg-white/15 transition whitespace-nowrap"
              >
                <MessageSquareText className="h-4 w-4" />
                <span>AI Dialogue</span>
              </button>
              {!activeProject.primaryAudioId && (
                <button
                  type="button"
                  onClick={onLoadDemoSample}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white underline underline-offset-4 whitespace-nowrap"
                >
                  <AudioLines className="h-3.5 w-3.5" />
                  <span>Load Sample Audio (Demo)</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Active Session Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-200 dark:bg-white/[0.08]">
        <div className="bg-white dark:bg-[#111118] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Active Project</div>
          <div className="mt-1 truncate text-sm font-semibold text-slate-900 dark:text-white">{activeProject.name}</div>
          <div className="mt-0.5 text-[11px] text-slate-500">{activeProject.isSample ? 'Demonstration sample' : 'Saved locally'}</div>
        </div>
        <div className="bg-white dark:bg-[#111118] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Source Duration</div>
          <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-white">
            {analysis ? formatTime(analysis.duration) : '00:00.0'}
          </div>
          <div className="mt-0.5 font-mono tabular-nums text-[11px] text-slate-500">
            {analysis ? `${analysis.sampleRate} Hz · ${analysis.channels} ch` : 'No audio loaded'}
          </div>
        </div>
        <div className="bg-white dark:bg-[#111118] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Signal Peak / RMS</div>
          <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-white">
            {analysis ? `${analysis.peakDb} / ${analysis.rmsDb} dBFS` : '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {analysis ? (analysis.clippingSamples > 10 ? `${analysis.clippingSamples} clipped samples` : 'Headroom clean') : 'Record or upload to analyze'}
          </div>
        </div>
        <div className="bg-white dark:bg-[#111118] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Mixer Tracks</div>
          <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-white">
            {activeProject.clips.length} clips
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {projects.length} total project{projects.length === 1 ? '' : 's'}
          </div>
        </div>
      </section>

      {/* Studio Modules Grid */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Studio Modules</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Every control executes real audio DSP, local rendering, or server-side AI inference.</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('assistant')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#7C3AED] dark:text-[#A78BFA] hover:underline whitespace-nowrap shrink-0"
          >
            <Wand2 className="h-3.5 w-3.5" />
            <span>Smart AI Assistant</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {quickActions.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.action}
                className="group flex flex-col items-start rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-4 text-left hover:border-[#7C3AED]/50 dark:hover:border-[#8B5CF6]/50 transition"
              >
                <div className="flex w-full items-center justify-between">
                  <Icon className="h-4.5 w-4.5 text-[#7C3AED] dark:text-[#A78BFA]" />
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition" />
                </div>
                <div className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">{item.label}</div>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{item.desc}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Recent Projects Table */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Recent Projects</h2>
          <button
            type="button"
            onClick={() => onNavigate('projects')}
            className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
          >
            Manage all
          </button>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-white/[0.06] text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Project</th>
                <th className="px-4 py-3 font-medium">Source Audio</th>
                <th className="px-4 py-3 font-medium text-right">Duration</th>
                <th className="px-4 py-3 font-medium text-right">Updated</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
              {projects.slice(0, 5).map((p) => {
                const isActive = p.id === activeProject.id;
                return (
                  <tr
                    key={p.id}
                    className={`hover:bg-slate-50 dark:hover:bg-white/[0.03] transition ${
                      isActive ? 'bg-[#7C3AED]/[0.05]' : ''
                    }`}
                  >
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                      {p.name}
                      {p.isSample && (
                        <span className="ml-2 text-[11px] font-normal text-slate-500">Demo</span>
                      )}
                      {isActive && (
                        <span className="ml-2 text-[11px] font-normal text-[#7C3AED] dark:text-[#A78BFA]">Active</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400 truncate max-w-[200px]">
                      {p.primaryAudioName || 'Empty session'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {formatTime(p.primaryAudioDuration)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                      {new Date(p.updatedAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectProject(p.id);
                          onNavigate('enhancer');
                        }}
                        className="text-xs font-medium text-[#7C3AED] dark:text-[#A78BFA] hover:underline whitespace-nowrap"
                      >
                        Open
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
