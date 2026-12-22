import React, { useState } from 'react';
import { Copy, Download, FolderPlus, History, Trash2 } from 'lucide-react';
import { ExportHistoryEntry, VoiceProject } from '../types/studio';
import { formatBytes, getAudioBlob } from '../lib/storage';
import { formatTime, triggerDownload } from '../lib/audioEngine';
import { ConfirmModal } from './AudioControls';

interface ProjectsViewProps {
  projects: VoiceProject[];
  activeProjectId: string;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onRename: (id: string, name: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onRestoreHistory: (projectId: string, historyId: string) => void;
}

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  projects,
  activeProjectId,
  onSelect,
  onCreate,
  onRename,
  onDuplicate,
  onDelete,
  onRestoreHistory,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const active = projects.find((p) => p.id === activeProjectId);
  const pendingDelete = projects.find((p) => p.id === confirmDeleteId);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">My Projects</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Stored privately in local IndexedDB — no account required and fully accessible offline.
          </p>
        </div>
        <button
          type="button"
          onClick={onCreate}
          className="inline-flex items-center gap-2 rounded-lg bg-[#7C3AED] px-4 py-2 text-xs font-medium text-white hover:bg-[#6D28D9] whitespace-nowrap"
        >
          <FolderPlus className="h-3.5 w-3.5" />
          <span>New Project</span>
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 dark:border-white/[0.06] text-slate-500 dark:text-slate-400">
            <tr>
              <th className="px-4 py-3 font-medium">Project Name</th>
              <th className="px-4 py-3 font-medium">Audio Source</th>
              <th className="px-4 py-3 font-medium text-right">Duration</th>
              <th className="px-4 py-3 font-medium text-right">Clips</th>
              <th className="px-4 py-3 font-medium text-right">Updated</th>
              <th className="px-4 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
            {projects.map((p) => {
              const isActive = p.id === activeProjectId;
              return (
                <tr key={p.id} className={isActive ? 'bg-[#7C3AED]/[0.06]' : 'hover:bg-slate-50 dark:hover:bg-white/[0.02]'}>
                  <td className="px-4 py-3">
                    {editingId === p.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (draftName.trim()) onRename(p.id, draftName.trim());
                          setEditingId(null);
                        }}
                        className="flex items-center gap-2"
                      >
                        <input
                          autoFocus
                          value={draftName}
                          onChange={(e) => setDraftName(e.target.value)}
                          onBlur={() => {
                            if (draftName.trim()) onRename(p.id, draftName.trim());
                            setEditingId(null);
                          }}
                          className="rounded border border-[#7C3AED] bg-slate-50 dark:bg-[#0D0D14] px-2 py-1 text-xs text-slate-900 dark:text-white outline-none"
                        />
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelect(p.id)}
                        className="text-left font-semibold text-slate-900 dark:text-white hover:text-[#7C3AED] dark:hover:text-[#A78BFA]"
                      >
                        {p.name}
                        {p.isSample && <span className="ml-2 font-normal text-[11px] text-slate-500">Demo</span>}
                        {isActive && <span className="ml-2 font-normal text-[11px] text-[#7C3AED] dark:text-[#A78BFA]">Active</span>}
                      </button>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-500 truncate max-w-[180px]">{p.primaryAudioName || 'None'}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">{formatTime(p.primaryAudioDuration)}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">{p.clips.length}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">{new Date(p.updatedAt).toLocaleDateString()}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(p.id);
                          setDraftName(p.name);
                        }}
                        className="text-slate-500 hover:text-slate-900 dark:hover:text-white"
                      >
                        Rename
                      </button>
                      <button
                        type="button"
                        onClick={() => onDuplicate(p.id)}
                        className="text-slate-500 hover:text-slate-900 dark:hover:text-white"
                        title="Duplicate project"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(p.id)}
                        className="text-slate-500 hover:text-red-400"
                        title="Delete project"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Active Project Snapshot History */}
      {active && active.history.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <History className="h-4 w-4 text-[#7C3AED]" />
            <span>Project History — {active.name}</span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-white/[0.05]">
            {active.history.map((h) => (
              <div key={h.id} className="flex items-center justify-between py-2 text-xs">
                <div>
                  <span className="font-medium text-slate-800 dark:text-slate-200">{h.label}</span>
                  <span className="ml-2 font-mono tabular-nums text-slate-500">
                    {new Date(h.timestamp).toLocaleString()}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onRestoreHistory(active.id, h.id)}
                  className="text-[#7C3AED] dark:text-[#A78BFA] hover:underline"
                >
                  Restore
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmDeleteId)}
        title="Delete Project"
        message={`Permanently delete "${pendingDelete?.name || 'this project'}" from local storage? This cannot be undone.`}
        onConfirm={() => {
          if (confirmDeleteId) onDelete(confirmDeleteId);
          setConfirmDeleteId(null);
        }}
        onCancel={() => setConfirmDeleteId(null)}
      />
    </div>
  );
};

interface ExportCenterViewProps {
  projectName: string;
  hasAudio: boolean;
  hasMixClips: boolean;
  defaultFormat: 'wav' | 'mp3';
  defaultSampleRate: 44100 | 48000;
  history: ExportHistoryEntry[];
  onExportNow: (params: { source: 'voice' | 'mix'; format: 'wav' | 'mp3'; sampleRate: 44100 | 48000; bitDepth: 16 | 24 }) => Promise<void>;
  onDeleteExportItem: (id: string) => void;
  onNotify: (msg: string, tone?: 'info' | 'error' | 'success') => void;
}

export const ExportCenterView: React.FC<ExportCenterViewProps> = ({
  projectName,
  hasAudio,
  hasMixClips,
  defaultFormat,
  defaultSampleRate,
  history,
  onExportNow,
  onDeleteExportItem,
  onNotify,
}) => {
  const [source, setSource] = useState<'voice' | 'mix'>(hasMixClips ? 'mix' : 'voice');
  const [format, setFormat] = useState<'wav' | 'mp3'>(defaultFormat);
  const [sampleRate, setSampleRate] = useState<44100 | 48000>(defaultSampleRate);
  const [bitDepth, setBitDepth] = useState<16 | 24>(16);
  const [exporting, setExporting] = useState(false);

  const runExport = async () => {
    setExporting(true);
    try {
      await onExportNow({ source, format, sampleRate, bitDepth });
    } finally {
      setExporting(false);
    }
  };

  const reDownload = async (item: ExportHistoryEntry) => {
    if (!item.audioId) {
      onNotify('Re-render from the studio to download again (cached blob was cleared).', 'info');
      return;
    }
    const blob = await getAudioBlob(item.audioId);
    if (!blob) {
      onNotify('Export file is no longer cached in IndexedDB.', 'info');
      return;
    }
    triggerDownload(blob, item.fileName);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">Export Center</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Render mastering-grade WAV (16-bit / 24-bit PCM) or compact MP3 audio directly from your browser.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="text-xs text-slate-500 block mb-1">Render Source</label>
            <select
              value={source}
              onChange={(e) => setSource(e.target.value as 'voice' | 'mix')}
              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-3 py-2 text-xs text-slate-900 dark:text-white"
            >
              <option value="voice" disabled={!hasAudio}>Enhanced Voice Track</option>
              <option value="mix" disabled={!hasMixClips}>Full Multitrack Mix</option>
            </select>
          </div>
          <div>
            <label className="text-xs text-slate-500 block mb-1">Format</label>
            <select
              value={format}
              onChange={(e) => setFormat(e.target.value as 'wav' | 'mp3')}
              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-3 py-2 text-xs text-slate-900 dark:text-white"
            >
              <option value="wav">WAV (Lossless PCM)</option>
              <option value="mp3">MP3 (192 kbps)</option>
            </select>
          </div>
          <div>
            <label className="text-xs text-slate-500 block mb-1">Sample Rate</label>
            <select
              value={sampleRate}
              onChange={(e) => setSampleRate(Number(e.target.value) as 44100 | 48000)}
              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-3 py-2 text-xs text-slate-900 dark:text-white"
            >
              <option value={48000}>48,000 Hz (Video / TikTok)</option>
              <option value={44100}>44,100 Hz (Standard Audio)</option>
            </select>
          </div>
          <div>
            <label className="text-xs text-slate-500 block mb-1">Bit Depth (WAV)</label>
            <select
              value={bitDepth}
              disabled={format !== 'wav'}
              onChange={(e) => setBitDepth(Number(e.target.value) as 16 | 24)}
              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-3 py-2 text-xs text-slate-900 dark:text-white disabled:opacity-40"
            >
              <option value={16}>16-bit PCM</option>
              <option value={24}>24-bit Studio PCM</option>
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-slate-100 dark:border-white/[0.06] pt-4">
          <div className="text-xs text-slate-500">Project: <span className="text-slate-800 dark:text-slate-200 font-medium">{projectName}</span></div>
          <button
            type="button"
            onClick={runExport}
            disabled={exporting || (!hasAudio && !hasMixClips)}
            className="inline-flex items-center gap-2 rounded-lg bg-[#7C3AED] px-5 py-2.5 text-xs font-medium text-white hover:bg-[#6D28D9] disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{exporting ? 'Rendering & Encoding...' : `Export ${format.toUpperCase()}`}</span>
          </button>
        </div>
      </div>

      {/* Export History */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Export History</h2>
        {history.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-10 text-center text-xs text-slate-500">
            No exports rendered yet. Your exported WAV, MP3, and 9:16 WebM files will appear here.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-white/[0.06] text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">File</th>
                  <th className="px-4 py-3 font-medium">Format</th>
                  <th className="px-4 py-3 font-medium text-right">Duration</th>
                  <th className="px-4 py-3 font-medium text-right">Size</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                {history.map((item) => (
                  <tr key={item.id}>
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-white truncate max-w-[240px]">{item.fileName}</td>
                    <td className="px-4 py-3 uppercase font-mono text-slate-500">{item.format}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">{formatTime(item.duration)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">{formatBytes(item.sizeBytes)}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-3">
                        <button type="button" onClick={() => reDownload(item)} className="text-[#7C3AED] dark:text-[#A78BFA] hover:underline">
                          Download
                        </button>
                        <button type="button" onClick={() => onDeleteExportItem(item.id)} className="text-slate-400 hover:text-red-400">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
