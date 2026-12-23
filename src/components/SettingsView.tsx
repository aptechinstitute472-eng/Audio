import React, { useEffect, useRef, useState } from 'react';
import { HardDrive, RefreshCw, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { AccentTheme, ExportFormat, StudioSettings } from '../types/studio';
import { formatBytes, getStorageEstimate } from '../lib/storage';
import { fetchRvcStatus, RvcStatus } from '../lib/api';
import { ConfirmModal, PWAInstallButton, ToggleSwitch } from './AudioControls';

interface SettingsViewProps {
  settings: StudioSettings;
  isOnline: boolean;
  onUpdateSettings: (next: StudioSettings) => void;
  onClearAllData: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'error' | 'success') => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  isOnline,
  onUpdateSettings,
  onClearAllData,
  onNotify,
}) => {
  const [storage, setStorage] = useState<{ usageBytes: number; quotaBytes: number }>({ usageBytes: 0, quotaBytes: 0 });
  const [rvc, setRvc] = useState<RvcStatus | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const logoRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    getStorageEstimate().then(setStorage);
    fetchRvcStatus().then(setRvc);
  }, []);

  const update = <K extends keyof StudioSettings>(k: K, v: StudioSettings[K]) => {
    onUpdateSettings({ ...settings, [k]: v });
  };

  const handleLogoUpload = (file: File) => {
    if (!file.type.startsWith('image/')) {
      onNotify('Please select a PNG, JPG, SVG, or WebP logo image.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      update('customLogoDataUrl', typeof reader.result === 'string' ? reader.result : null);
      onNotify('Updated studio logo.', 'success');
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">Settings & About</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Customize branding, audio quality defaults, theme, offline preferences, and local storage.
          </p>
        </div>
        <PWAInstallButton />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Branding & Author Settings */}
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Application Branding</h2>
          <div className="flex items-center gap-4">
            <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-slate-200 dark:border-white/10 bg-[#09090D] flex items-center justify-center">
              {settings.customLogoDataUrl ? (
                <img src={settings.customLogoDataUrl} alt="Studio logo" className="h-full w-full object-cover" />
              ) : (
                <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="Default studio icon" className="h-full w-full object-cover" />
              )}
            </div>
            <div className="space-y-1.5">
              <input
                ref={logoRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleLogoUpload(f);
                  e.target.value = '';
                }}
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => logoRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/15 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Change Logo</span>
                </button>
                {settings.customLogoDataUrl && (
                  <button
                    type="button"
                    onClick={() => update('customLogoDataUrl', null)}
                    className="text-xs text-slate-500 hover:text-red-400"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="text-xs text-slate-500 block mb-1">Application Name</label>
              <input value={settings.appName} onChange={(e) => update('appName', e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-3 py-2 text-xs text-slate-900 dark:text-white" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-500 block mb-1">Author Name</label>
                <input value={settings.authorName} onChange={(e) => update('authorName', e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-3 py-2 text-xs text-slate-900 dark:text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-500 block mb-1">Author Email</label>
                <input value={settings.authorEmail} onChange={(e) => update('authorEmail', e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-3 py-2 text-xs text-slate-900 dark:text-white" />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-500 block mb-1">Facebook</label>
                <input value={settings.facebookHandle} onChange={(e) => update('facebookHandle', e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-3 py-2 text-xs text-slate-900 dark:text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-500 block mb-1">TikTok</label>
                <input value={settings.tiktokHandle} onChange={(e) => update('tiktokHandle', e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-3 py-2 text-xs text-slate-900 dark:text-white" />
              </div>
            </div>
          </div>
        </div>

        {/* Appearance, Audio & Offline Mode */}
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Preferences & Audio Defaults</h2>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-500 block mb-1">Theme</label>
              <select
                value={settings.themeMode}
                onChange={(e) => update('themeMode', e.target.value as 'dark' | 'light')}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-3 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="dark">Obsidian Dark (Default)</option>
                <option value="light">Studio Light</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-500 block mb-1">Accent Palette</label>
              <select
                value={settings.accentTheme}
                onChange={(e) => update('accentTheme', e.target.value as AccentTheme)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-3 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="violet-blue">Violet & Electric Blue</option>
                <option value="electric-blue">Electric Blue</option>
                <option value="royal-purple">Royal Purple</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-xs text-slate-500 block mb-1">Interface Lang</label>
              <select
                value={settings.language}
                onChange={(e) => update('language', e.target.value as StudioSettings['language'])}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-2.5 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="en">English</option>
                <option value="roman-ur">Roman Urdu</option>
                <option value="ur">Urdu (اردو)</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-500 block mb-1">Sample Rate</label>
              <select
                value={settings.defaultSampleRate}
                onChange={(e) => update('defaultSampleRate', Number(e.target.value) as 44100 | 48000)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-2.5 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value={48000}>48 kHz</option>
                <option value={44100}>44.1 kHz</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-500 block mb-1">Default Export</label>
              <select
                value={settings.defaultExportFormat}
                onChange={(e) => update('defaultExportFormat', e.target.value as ExportFormat)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-2.5 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="wav">WAV</option>
                <option value="mp3">MP3</option>
              </select>
            </div>
          </div>

          <div className="border-t border-slate-100 dark:border-white/[0.06] pt-2">
            <ToggleSwitch
              label="Force Offline Mode"
              description={`Network detected: ${isOnline ? 'Online' : 'Offline'}. Recording, DSP, mixer, SFX & export work fully offline.`}
              checked={settings.preferOfflineMode}
              onChange={(v) => update('preferOfflineMode', v)}
            />
          </div>
        </div>
      </div>

      {/* Storage & AI Model Status */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <HardDrive className="h-4 w-4 text-[#7C3AED]" />
              <span>Local Storage Management</span>
            </div>
            <button
              type="button"
              onClick={() => getStorageEstimate().then(setStorage)}
              className="text-slate-400 hover:text-white"
              title="Refresh storage usage"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300">
            Used: {formatBytes(storage.usageBytes)} {storage.quotaBytes > 0 ? `/ ${formatBytes(storage.quotaBytes)} available` : ''}
          </div>
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs font-medium text-red-400 hover:bg-red-500/20"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear All Local Projects & Audio</span>
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-5 space-y-2 text-xs">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <ShieldCheck className="h-4 w-4 text-[#3B82F6]" />
            <span>AI Model & Privacy Policy</span>
          </div>
          <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
            Optional RVC backend: {rvc?.connected ? `Connected (${rvc.url})` : 'Not connected (built-in DSP engine active)'}.
            Your recordings remain locally in IndexedDB and are only sent to the server when you explicitly invoke AI transcription, TTS, or the Smart Assistant.
          </p>
          <p className="text-slate-500 leading-relaxed">
            Never clone another person's voice without consent, disclose AI-generated audio, and avoid deceptive impersonation.
          </p>
        </div>
      </div>

      {/* Author & About Section */}
      <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-6 space-y-3">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">About {settings.appName}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div><span className="text-slate-500 block">Product</span><span className="font-semibold text-slate-900 dark:text-white">{settings.appName}</span></div>
          <div><span className="text-slate-500 block">Author</span><span className="font-semibold text-slate-900 dark:text-white">{settings.authorName}</span></div>
          <div><span className="text-slate-500 block">Email</span><span className="font-mono text-slate-800 dark:text-slate-200">{settings.authorEmail}</span></div>
          <div><span className="text-slate-500 block">Facebook</span><span className="text-slate-800 dark:text-slate-200">{settings.facebookHandle}</span></div>
          <div><span className="text-slate-500 block">TikTok</span><span className="font-mono text-slate-800 dark:text-slate-200">{settings.tiktokHandle}</span></div>
          <div><span className="text-slate-500 block">Contact</span><span className="text-slate-800 dark:text-slate-200">{settings.contactNote}</span></div>
        </div>
      </div>

      <ConfirmModal
        open={confirmClear}
        title="Clear All Studio Data"
        message="This permanently removes all locally stored projects, recordings, mixer audio blobs, and export history from IndexedDB."
        confirmLabel="Clear Everything"
        onConfirm={async () => {
          await onClearAllData();
          setConfirmClear(false);
          getStorageEstimate().then(setStorage);
        }}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
};
