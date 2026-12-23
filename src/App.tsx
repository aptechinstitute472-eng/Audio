import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  Download,
  FolderKanban,
  Home,
  Layers,
  Menu,
  MessageSquareText,
  Mic,
  Radio,
  Settings,
  SlidersHorizontal,
  Video,
  Wand2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  AudioAnalysisResult,
  DEFAULT_CHANGER,
  DEFAULT_ENHANCER,
  DEFAULT_SETTINGS,
  DEFAULT_TIKTOK,
  EnhancerSettings,
  ExportHistoryEntry,
  MixerClip,
  NavRoute,
  StudioSettings,
  TikTokMetadata,
  VoiceChangerSettings,
  VoiceProject,
} from './types/studio';
import {
  clearAllStudioData,
  deleteExportHistoryItem,
  deleteProjectById,
  getAllExportHistory,
  getAllProjects,
  getAudioBlob,
  loadSettings,
  saveAudioBlob,
  saveExportHistory,
  saveProject,
  saveSettings,
} from './lib/storage';
import {
  analyzeAudioBuffer,
  decodeBlobToAudioBuffer,
  encodeMp3,
  encodeWav,
  formatTime,
  renderEnhancedVoice,
  renderMixdown,
  triggerDownload,
} from './lib/audioEngine';
import { generateDemoVoiceSample, generateSfxBlob } from './lib/sfxLibrary';
import { AssistantActionPlan, fetchServerHealth } from './lib/api';
import { useOnlineStatus } from './lib/pwa';
import { DashboardView } from './components/DashboardView';
import { RecordStudioView } from './components/RecordStudioView';
import { EnhancerView } from './components/EnhancerView';
import { VoiceChangerView } from './components/VoiceChangerView';
import { DialogueGeneratorView } from './components/DialogueGeneratorView';
import { AudioMixerView } from './components/AudioMixerView';
import { SoundLibraryView } from './components/SoundLibraryView';
import { TikTokStudioView } from './components/TikTokStudioView';
import { AssistantView } from './components/AssistantView';
import { ExportCenterView, ProjectsView } from './components/ProjectsAndExportsView';
import { SettingsView } from './components/SettingsView';
import { PWAInstallButton } from './components/AudioControls';

function createBlankProject(name = 'New Voice Project', creator = 'pgl.03'): VoiceProject {
  const now = new Date().toISOString();
  return {
    id: `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    description: '',
    createdAt: now,
    updatedAt: now,
    primaryAudioId: null,
    primaryAudioName: null,
    primaryAudioDuration: 0,
    enhancer: { ...DEFAULT_ENHANCER },
    changer: { ...DEFAULT_CHANGER },
    clips: [],
    tiktok: { ...DEFAULT_TIKTOK, creatorName: creator },
    assistantLog: [],
    history: [],
  };
}

const NAV_ITEMS: Array<{ id: NavRoute; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: Home },
  { id: 'record', label: 'Record Studio', icon: Mic },
  { id: 'enhancer', label: 'Voice Enhancer', icon: SlidersHorizontal },
  { id: 'changer', label: 'Voice Changer', icon: Radio },
  { id: 'dialogue', label: 'Dialogue AI', icon: MessageSquareText },
  { id: 'mixer', label: 'Audio Mixer', icon: Layers },
  { id: 'library', label: 'Sound Library', icon: AudioLines },
  { id: 'tiktok', label: 'TikTok Studio', icon: Video },
  { id: 'assistant', label: 'AI Assistant', icon: Wand2 },
  { id: 'projects', label: 'My Projects', icon: FolderKanban },
  { id: 'exports', label: 'Export Center', icon: Download },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [ready, setReady] = useState(false);
  const [route, setRoute] = useState<NavRoute>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settings, setSettings] = useState<StudioSettings>(DEFAULT_SETTINGS);
  const [projects, setProjects] = useState<VoiceProject[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [exportHistory, setExportHistory] = useState<ExportHistoryEntry[]>([]);
  const [bufferMap, setBufferMap] = useState<Map<string, AudioBuffer>>(new Map());
  const [processedBuffer, setProcessedBuffer] = useState<AudioBuffer | null>(null);
  const [aiConfigured, setAiConfigured] = useState(false);
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'error' | 'success' } | null>(null);

  const globalFileInputRef = useRef<HTMLInputElement | null>(null);
  const networkOnline = useOnlineStatus();
  const isOnline = networkOnline && !settings.preferOfflineMode;

  const notify = useCallback((msg: string, tone: 'info' | 'error' | 'success' = 'info') => {
    setToast({ msg, tone });
    window.setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 4200);
  }, []);

  // Boot: load IndexedDB state + check server health
  useEffect(() => {
    (async () => {
      const [loadedSettings, loadedProjects, loadedExports, health] = await Promise.all([
        loadSettings(),
        getAllProjects(),
        getAllExportHistory(),
        fetchServerHealth(),
      ]);

      setSettings(loadedSettings);
      setExportHistory(loadedExports);
      setAiConfigured(health.aiConfigured);

      let initialProjects = loadedProjects;
      if (initialProjects.length === 0) {
        const first = createBlankProject('First Original Sound', loadedSettings.tiktokHandle);
        await saveProject(first);
        initialProjects = [first];
      }
      setProjects(initialProjects);
      setActiveProjectId(initialProjects[0].id);
      setReady(true);
    })();
  }, []);

  // Apply theme & accent variables cleanly
  useEffect(() => {
    const html = document.documentElement;
    if (settings.themeMode === 'dark') html.classList.add('dark');
    else html.classList.remove('dark');

    const root = html.style;
    if (settings.accentTheme === 'electric-blue') {
      root.setProperty('--accent-primary', '#2563EB');
      root.setProperty('--accent-primary-hover', '#1D4ED8');
    } else if (settings.accentTheme === 'royal-purple') {
      root.setProperty('--accent-primary', '#6D28D9');
      root.setProperty('--accent-primary-hover', '#5B21B6');
    } else {
      root.setProperty('--accent-primary', '#7C3AED');
      root.setProperty('--accent-primary-hover', '#6D28D9');
    }
    document.title = settings.appName || 'Aryan AI Voice Studio';
  }, [settings.themeMode, settings.accentTheme, settings.appName]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? projects[0] ?? createBlankProject(),
    [projects, activeProjectId]
  );

  // Hydrate AudioBuffers from IndexedDB when switching projects
  useEffect(() => {
    if (!ready || !activeProject) return;
    let cancelled = false;
    const neededIds = new Set<string>();
    if (activeProject.primaryAudioId) neededIds.add(activeProject.primaryAudioId);
    activeProject.clips.forEach((c) => neededIds.add(c.audioId));

    (async () => {
      const additions: Array<[string, AudioBuffer]> = [];
      for (const id of neededIds) {
        if (bufferMap.has(id)) continue;
        const blob = await getAudioBlob(id);
        if (!blob || cancelled) continue;
        try {
          const decoded = await decodeBlobToAudioBuffer(blob);
          additions.push([id, decoded]);
        } catch {
          // ignore unreadable blob
        }
      }
      if (!cancelled && additions.length > 0) {
        setBufferMap((prev) => {
          const next = new Map(prev);
          additions.forEach(([k, v]) => next.set(k, v));
          return next;
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [ready, activeProject.id, activeProject.primaryAudioId, activeProject.clips.length]);

  const rawPrimaryBuffer = activeProject.primaryAudioId ? bufferMap.get(activeProject.primaryAudioId) ?? null : null;

  // Reset processed preview whenever switching active project or source audio
  useEffect(() => {
    setProcessedBuffer(null);
  }, [activeProject.id, activeProject.primaryAudioId]);

  const analysis: AudioAnalysisResult | null = useMemo(() => {
    if (!rawPrimaryBuffer) return null;
    try {
      return analyzeAudioBuffer(rawPrimaryBuffer);
    } catch {
      return null;
    }
  }, [rawPrimaryBuffer]);

  const mutateActiveProject = useCallback(
    (updater: (p: VoiceProject) => VoiceProject) => {
      setProjects((prev) =>
        prev.map((p) => {
          if (p.id !== activeProject.id) return p;
          const updated = { ...updater(p), updatedAt: new Date().toISOString() };
          void saveProject(updated);
          return updated;
        })
      );
    },
    [activeProject.id]
  );

  const registerAudio = useCallback(async (audioId: string, blob: Blob, name: string, buffer: AudioBuffer) => {
    await saveAudioBlob(audioId, blob, name);
    setBufferMap((prev) => {
      const next = new Map(prev);
      next.set(audioId, buffer);
      return next;
    });
  }, []);

  const handleSavePrimaryAudio = useCallback(
    async (blob: Blob, name: string, addToMixer = true, isAiGenerated = false) => {
      const buffer = await decodeBlobToAudioBuffer(blob);
      const audioId = `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await registerAudio(audioId, blob, name, buffer);

      mutateActiveProject((p) => {
        const nextClips = addToMixer
          ? [
              ...p.clips.filter((c) => c.trackType !== 'voice' || c.audioId !== p.primaryAudioId),
              {
                id: `clip_${Date.now()}`,
                name,
                trackType: 'voice' as const,
                audioId,
                duration: buffer.duration,
                startTime: 0,
                trimStart: 0,
                trimEnd: buffer.duration,
                volume: 1,
                pan: 0,
                fadeIn: 0,
                fadeOut: 0.1,
                muted: false,
                solo: false,
                color: '#7C3AED',
                isAiGenerated,
              },
            ]
          : p.clips;

        return {
          ...p,
          isSample: false,
          primaryAudioId: audioId,
          primaryAudioName: name,
          primaryAudioDuration: buffer.duration,
          isAiGenerated,
          clips: nextClips,
        };
      });

      setProcessedBuffer(null);
      notify(`Saved "${name}" (${formatTime(buffer.duration)}) to active project.`, 'success');
    },
    [mutateActiveProject, notify, registerAudio]
  );

  const handleLoadDemoSample = async () => {
    try {
      const wav = await generateDemoVoiceSample();
      await handleSavePrimaryAudio(wav, 'Demonstration Sample Audio.wav', true, false);
      mutateActiveProject((p) => ({ ...p, isSample: true }));
      notify('Loaded clearly labeled Demonstration Sample for testing EQ, pitch, and mixing.', 'info');
    } catch {
      notify('Could not generate demonstration sample.', 'error');
    }
  };

  const handleGlobalUpload = async (file: File) => {
    try {
      await handleSavePrimaryAudio(file, file.name, true, false);
      setRoute('enhancer');
    } catch {
      notify(`Unsupported audio format: "${file.name}".`, 'error');
    }
  };

  const handleCreateProject = async () => {
    const next = createBlankProject(`Voice Project ${projects.length + 1}`, settings.tiktokHandle);
    await saveProject(next);
    setProjects((prev) => [next, ...prev]);
    setActiveProjectId(next.id);
    setRoute('record');
    notify('Created new local voice project.', 'success');
  };

  const handleDuplicateProject = async (id: string) => {
    const src = projects.find((p) => p.id === id);
    if (!src) return;
    const now = new Date().toISOString();
    const copy: VoiceProject = {
      ...src,
      id: `proj_${Date.now()}`,
      name: `${src.name} (Copy)`,
      createdAt: now,
      updatedAt: now,
    };
    await saveProject(copy);
    setProjects((prev) => [copy, ...prev]);
    notify(`Duplicated "${src.name}".`, 'success');
  };

  const handleDeleteProject = async (id: string) => {
    await deleteProjectById(id);
    setProjects((prev) => {
      const remaining = prev.filter((p) => p.id !== id);
      if (remaining.length === 0) {
        const fresh = createBlankProject('New Voice Project', settings.tiktokHandle);
        void saveProject(fresh);
        setActiveProjectId(fresh.id);
        return [fresh];
      }
      if (activeProjectId === id) setActiveProjectId(remaining[0].id);
      return remaining;
    });
    notify('Deleted project from local storage.', 'info');
  };

  const handleAddLibraryToMixer = async (
    audioId: string,
    blob: Blob,
    name: string,
    buffer: AudioBuffer,
    trackType: 'sfx' | 'music'
  ) => {
    await registerAudio(audioId, blob, name, buffer);
    const clip: MixerClip = {
      id: `clip_${Date.now()}`,
      name: name.replace(/\.[^.]+$/, ''),
      trackType,
      audioId,
      duration: buffer.duration,
      startTime: trackType === 'music' ? 0 : 0.2,
      trimStart: 0,
      trimEnd: buffer.duration,
      volume: trackType === 'music' ? 0.35 : 0.72,
      pan: 0,
      fadeIn: trackType === 'music' ? 0.6 : 0,
      fadeOut: 0.3,
      muted: false,
      solo: false,
      color: trackType === 'music' ? '#3B82F6' : '#14B8A6',
    };
    mutateActiveProject((p) => ({ ...p, clips: [...p.clips, clip] }));
    notify(`Added "${clip.name}" to the Audio Mixer.`, 'success');
  };

  const handleRecordExport = async (
    fileName: string,
    format: 'wav' | 'mp3' | 'webm',
    sampleRate: number,
    duration: number,
    sizeBytes: number,
    blob: Blob
  ) => {
    const audioId = `exp_${Date.now()}`;
    await saveAudioBlob(audioId, blob, fileName);
    const entry: ExportHistoryEntry = {
      id: `exphist_${Date.now()}`,
      projectId: activeProject.id,
      projectName: activeProject.name,
      fileName,
      format,
      sampleRate,
      duration,
      sizeBytes,
      createdAt: new Date().toISOString(),
      audioId,
    };
    await saveExportHistory(entry);
    setExportHistory((prev) => [entry, ...prev]);
  };

  const handleExportFromCenter = async (params: {
    source: 'voice' | 'mix';
    format: 'wav' | 'mp3';
    sampleRate: 44100 | 48000;
    bitDepth: 16 | 24;
  }) => {
    try {
      let buf: AudioBuffer;
      if (params.source === 'mix' && activeProject.clips.length > 0) {
        buf = await renderMixdown(activeProject.clips, bufferMap, undefined, params.sampleRate);
      } else if (rawPrimaryBuffer) {
        buf = await renderEnhancedVoice(rawPrimaryBuffer, activeProject.enhancer, activeProject.changer, params.sampleRate);
        setProcessedBuffer(buf);
      } else {
        notify('Load or record audio before exporting.', 'error');
        return;
      }

      const blob = params.format === 'mp3' ? encodeMp3(buf, 192) : encodeWav(buf, params.bitDepth);
      const safeName = activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'aryan-voice';
      const fileName = `${safeName}.${params.format}`;
      triggerDownload(blob, fileName);
      await handleRecordExport(fileName, params.format, params.sampleRate, buf.duration, blob.size, blob);
      notify(`Exported ${fileName} (${formatTime(buf.duration)}).`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  };

  const handleApplyAssistantPlan = async (command: string, plan: AssistantActionPlan) => {
    const nextEnhancer: EnhancerSettings = { ...activeProject.enhancer, ...(plan.enhancer || {}) };
    const nextChanger: VoiceChangerSettings = { ...activeProject.changer, ...(plan.changer || {}) };

    // Optional SFX insertions requested by the assistant
    const newClips: MixerClip[] = [];
    if (Array.isArray(plan.addSfxIds)) {
      for (const sfxId of plan.addSfxIds.slice(0, 2)) {
        try {
          const { blob, buffer, def } = await generateSfxBlob(sfxId);
          const audioId = `sfx_${sfxId}_${Date.now()}`;
          await registerAudio(audioId, blob, `${def.name}.wav`, buffer);
          newClips.push({
            id: `clip_${Date.now()}_${sfxId}`,
            name: def.name,
            trackType: 'sfx',
            audioId,
            duration: buffer.duration,
            startTime: sfxId === 'dark-atmosphere' ? 0 : 0.1,
            trimStart: 0,
            trimEnd: buffer.duration,
            volume: sfxId === 'dark-atmosphere' ? 0.35 : 0.7,
            pan: 0,
            fadeIn: 0.1,
            fadeOut: 0.4,
            muted: false,
            solo: false,
            color: '#14B8A6',
          });
        } catch {
          // ignore unknown SFX id
        }
      }
    }

    mutateActiveProject((p) => {
      const nextTikTok: TikTokMetadata = plan.tiktokTargetDuration
        ? {
            ...p.tiktok,
            durationMode:
              plan.tiktokTargetDuration === 15 || plan.tiktokTargetDuration === 30 || plan.tiktokTargetDuration === 60
                ? (String(plan.tiktokTargetDuration) as '15' | '30' | '60')
                : 'custom',
            customDuration: plan.tiktokTargetDuration,
          }
        : p.tiktok;

      return {
        ...p,
        enhancer: nextEnhancer,
        changer: nextChanger,
        clips: newClips.length > 0 ? [...p.clips, ...newClips] : p.clips,
        tiktok: nextTikTok,
        assistantLog: [
          {
            id: `log_${Date.now()}`,
            command,
            summary: plan.summary,
            operations: plan.operationsApplied || [],
            timestamp: new Date().toISOString(),
          },
          ...p.assistantLog,
        ],
        history: [
          {
            id: `hist_${Date.now()}`,
            label: `AI Assistant: ${command.slice(0, 32)}`,
            timestamp: new Date().toISOString(),
            enhancer: p.enhancer,
            changer: p.changer,
          },
          ...p.history.slice(0, 14),
        ],
      };
    });

    // Re-render audio immediately if loaded
    if (rawPrimaryBuffer) {
      try {
        const rendered = await renderEnhancedVoice(rawPrimaryBuffer, nextEnhancer, nextChanger, rawPrimaryBuffer.sampleRate);
        setProcessedBuffer(rendered);
      } catch {
        // leave existing preview
      }
    }
  };

  const handleUpdateSettings = async (next: StudioSettings) => {
    setSettings(next);
    await saveSettings(next);
  };

  const handleClearAll = async () => {
    await clearAllStudioData();
    const fresh = createBlankProject('First Original Sound', settings.tiktokHandle);
    await saveProject(fresh);
    setProjects([fresh]);
    setActiveProjectId(fresh.id);
    setExportHistory([]);
    setBufferMap(new Map());
    setProcessedBuffer(null);
    notify('All local projects and cached audio cleared.', 'info');
  };

  if (!ready) {
    return (
      <div className="min-h-screen bg-[#09090D] flex items-center justify-center text-sm text-slate-400">
        Loading Aryan AI Voice Studio...
      </div>
    );
  }

  const currentNav = NAV_ITEMS.find((n) => n.id === route) ?? NAV_ITEMS[0];

  const SidebarContent = (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <div className="flex items-center gap-3 px-4 py-5 border-b border-slate-200 dark:border-white/[0.06]">
        <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-[#09090D] border border-white/10">
          <img
            src={settings.customLogoDataUrl || `${import.meta.env.BASE_URL}icon.svg`}
            alt={settings.appName}
            className="h-full w-full object-cover"
          />
        </div>
        <div className="min-w-0">
          <div className="truncate font-display text-sm font-semibold text-slate-900 dark:text-white">
            {settings.appName}
          </div>
          <div className="truncate text-[11px] text-slate-500">{settings.authorName}</div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = route === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setRoute(item.id);
                setMobileMenuOpen(false);
              }}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition whitespace-nowrap ${
                active
                  ? 'bg-[#7C3AED]/15 text-[#6D28D9] dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.05] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#7C3AED] dark:text-[#A78BFA]' : ''}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom Offline/Online Indicator */}
      <div className="border-t border-slate-200 dark:border-white/[0.06] px-4 py-3 text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5">
          {isOnline ? <Wifi className="h-3.5 w-3.5 text-emerald-500" /> : <WifiOff className="h-3.5 w-3.5 text-amber-500" />}
          <span>{isOnline ? 'Online Mode' : 'Offline Mode'}</span>
        </span>
        <span className="font-mono text-[10px] text-slate-500">Local DB</span>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F6F6FA] dark:bg-[#09090D] text-[#14141D] dark:text-[#F1F1F6] flex">
      {/* Hidden Global Audio Upload */}
      <input
        ref={globalFileInputRef}
        type="file"
        accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm,.flac"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleGlobalUpload(f);
          e.target.value = '';
        }}
      />

      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-60 shrink-0 flex-col border-r border-slate-200 dark:border-white/[0.06] bg-white dark:bg-[#0E0E14] sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-white dark:bg-[#0E0E14] border-r border-slate-200 dark:border-white/10 h-full shadow-2xl">
            <div className="flex justify-end p-2 border-b border-slate-200 dark:border-white/[0.06]">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-slate-500 hover:text-white"
                aria-label="Close navigation"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="h-[calc(100%-53px)]">{SidebarContent}</div>
          </div>
          <button
            type="button"
            aria-label="Close overlay"
            className="flex-1 bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (3 concise zones) */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-white/[0.06] bg-white/90 dark:bg-[#09090D]/90 px-4 sm:px-6 h-14 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-xs min-w-0">
              <span className="font-semibold text-slate-900 dark:text-white whitespace-nowrap">{currentNav.label}</span>
              <span className="text-slate-400" aria-hidden="true">/</span>
              <span className="truncate text-slate-500 dark:text-slate-400 max-w-[160px] sm:max-w-[260px]">
                {activeProject.name}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => setRoute('exports')}
              className="rounded-lg bg-[#7C3AED] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#6D28D9] transition whitespace-nowrap shrink-0"
            >
              Export Audio
            </button>
          </div>
        </header>

        {/* Viewport Content */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10 max-w-[1440px] w-full mx-auto">
          {route === 'dashboard' && (
            <DashboardView
              settings={settings}
              projects={projects}
              activeProject={activeProject}
              analysis={analysis}
              isOnline={isOnline}
              aiConfigured={aiConfigured}
              onNavigate={setRoute}
              onCreateProject={handleCreateProject}
              onSelectProject={setActiveProjectId}
              onLoadDemoSample={handleLoadDemoSample}
              onTriggerUpload={() => globalFileInputRef.current?.click()}
            />
          )}

          {route === 'record' && (
            <RecordStudioView
              currentAudioBuffer={rawPrimaryBuffer}
              currentAudioName={activeProject.primaryAudioName}
              analysis={analysis}
              onSaveAudio={(blob, name, add) => handleSavePrimaryAudio(blob, name, add, false)}
              onProceedToEnhancer={() => setRoute('enhancer')}
              onNotify={notify}
            />
          )}

          {route === 'enhancer' && (
            <EnhancerView
              rawBuffer={rawPrimaryBuffer}
              processedBuffer={processedBuffer}
              audioName={activeProject.primaryAudioName}
              analysis={analysis}
              enhancer={activeProject.enhancer}
              changer={activeProject.changer}
              onChangeEnhancer={(enhancer) => mutateActiveProject((p) => ({ ...p, enhancer }))}
              onRenderComplete={(buf, show) => {
                setProcessedBuffer(buf);
                if (show) notify('Enhanced audio rendered with real DSP chain.', 'success');
              }}
              onSaveSnapshot={(label) => {
                mutateActiveProject((p) => ({
                  ...p,
                  history: [
                    {
                      id: `hist_${Date.now()}`,
                      label,
                      timestamp: new Date().toISOString(),
                      enhancer: p.enhancer,
                      changer: p.changer,
                    },
                    ...p.history.slice(0, 14),
                  ],
                }));
                notify('Saved settings snapshot to project history.', 'success');
              }}
              onNavigateRecord={() => setRoute('record')}
            />
          )}

          {route === 'changer' && (
            <VoiceChangerView
              rawBuffer={rawPrimaryBuffer}
              processedBuffer={processedBuffer}
              enhancer={activeProject.enhancer}
              changer={activeProject.changer}
              onChangeChanger={(changer) => mutateActiveProject((p) => ({ ...p, changer }))}
              onChangeEnhancer={(enhancer) => mutateActiveProject((p) => ({ ...p, enhancer }))}
              onRenderComplete={(buf, show) => {
                setProcessedBuffer(buf);
                if (show) notify('Voice transformation rendered.', 'success');
              }}
              onNavigateRecord={() => setRoute('record')}
            />
          )}

          {route === 'dialogue' && (
            <DialogueGeneratorView
              isOnline={isOnline}
              aiConfigured={aiConfigured}
              onUseAudio={async (blob, name, isAi, add) => {
                await handleSavePrimaryAudio(blob, name, add, isAi);
                setRoute('enhancer');
              }}
              onNotify={notify}
            />
          )}

          {route === 'mixer' && (
            <AudioMixerView
              clips={activeProject.clips}
              bufferMap={bufferMap}
              defaultSampleRate={settings.defaultSampleRate}
              onUpdateClips={(clips) => mutateActiveProject((p) => ({ ...p, clips }))}
              onRegisterAudio={registerAudio}
              onRecordExport={handleRecordExport}
              onNotify={notify}
            />
          )}

          {route === 'library' && (
            <SoundLibraryView onAddToMixer={handleAddLibraryToMixer} onNotify={notify} />
          )}

          {route === 'tiktok' && (
            <TikTokStudioView
              tiktok={activeProject.tiktok}
              clips={activeProject.clips}
              bufferMap={bufferMap}
              primaryBuffer={processedBuffer || rawPrimaryBuffer}
              isOnline={isOnline}
              defaultSampleRate={settings.defaultSampleRate}
              onUpdateTikTok={(tiktok) => mutateActiveProject((p) => ({ ...p, tiktok }))}
              onRecordExport={handleRecordExport}
              onNotify={notify}
            />
          )}

          {route === 'assistant' && (
            <AssistantView
              analysis={analysis}
              enhancer={activeProject.enhancer}
              changer={activeProject.changer}
              log={activeProject.assistantLog}
              isOnline={isOnline}
              onApplyPlan={handleApplyAssistantPlan}
              onNotify={notify}
            />
          )}

          {route === 'projects' && (
            <ProjectsView
              projects={projects}
              activeProjectId={activeProject.id}
              onSelect={(id) => {
                setActiveProjectId(id);
                notify('Switched active project.', 'info');
              }}
              onCreate={handleCreateProject}
              onRename={(id, name) =>
                setProjects((prev) =>
                  prev.map((p) => {
                    if (p.id !== id) return p;
                    const upd = { ...p, name, updatedAt: new Date().toISOString() };
                    void saveProject(upd);
                    return upd;
                  })
                )
              }
              onDuplicate={handleDuplicateProject}
              onDelete={handleDeleteProject}
              onRestoreHistory={(projectId, historyId) => {
                const proj = projects.find((p) => p.id === projectId);
                const snap = proj?.history.find((h) => h.id === historyId);
                if (!snap) return;
                mutateActiveProject((p) => ({
                  ...p,
                  enhancer: snap.enhancer,
                  changer: snap.changer,
                }));
                notify(`Restored snapshot "${snap.label}".`, 'success');
              }}
            />
          )}

          {route === 'exports' && (
            <ExportCenterView
              projectName={activeProject.name}
              hasAudio={Boolean(rawPrimaryBuffer)}
              hasMixClips={activeProject.clips.length > 0}
              defaultFormat={settings.defaultExportFormat}
              defaultSampleRate={settings.defaultSampleRate}
              history={exportHistory}
              onExportNow={handleExportFromCenter}
              onDeleteExportItem={async (id) => {
                await deleteExportHistoryItem(id);
                setExportHistory((prev) => prev.filter((e) => e.id !== id));
              }}
              onNotify={notify}
            />
          )}

          {route === 'settings' && (
            <SettingsView
              settings={settings}
              isOnline={networkOnline}
              onUpdateSettings={handleUpdateSettings}
              onClearAllData={handleClearAll}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Mobile Compact Bottom Nav (within 15% mobile sticky cap) */}
      <nav className="fixed bottom-0 inset-x-0 z-30 lg:hidden flex items-center justify-around border-t border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0D0D14]/95 px-2 h-14 backdrop-blur-md">
        {(
          [
            { id: 'dashboard', label: 'Home', icon: Home },
            { id: 'record', label: 'Record', icon: Mic },
            { id: 'enhancer', label: 'Enhance', icon: SlidersHorizontal },
            { id: 'mixer', label: 'Mixer', icon: Layers },
            { id: 'tiktok', label: 'TikTok', icon: Video },
          ] as Array<{ id: NavRoute; label: string; icon: React.FC<{ className?: string }> }>
        ).map((item) => {
          const Icon = item.icon;
          const active = route === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setRoute(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 min-w-[52px] h-11 text-[10px] font-medium ${
                active ? 'text-[#7C3AED] dark:text-[#A78BFA]' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-16 lg:bottom-5 right-4 z-50 max-w-sm rounded-lg border px-4 py-2.5 text-xs font-medium shadow-xl backdrop-blur-md ${
            toast.tone === 'error'
              ? 'border-red-500/40 bg-red-950/90 text-red-100'
              : toast.tone === 'success'
              ? 'border-emerald-500/40 bg-emerald-950/90 text-emerald-100'
              : 'border-white/15 bg-[#161620]/95 text-slate-100'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}
