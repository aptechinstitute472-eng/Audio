import React, { useState } from 'react';
import { Send, Wand2 } from 'lucide-react';
import {
  AssistantLogEntry,
  AudioAnalysisResult,
  EnhancerSettings,
  VoiceChangerSettings,
} from '../types/studio';
import { AssistantActionPlan, runSmartAudioAssistant } from '../lib/api';

interface AssistantViewProps {
  analysis: AudioAnalysisResult | null;
  enhancer: EnhancerSettings;
  changer: VoiceChangerSettings;
  log: AssistantLogEntry[];
  isOnline: boolean;
  onApplyPlan: (command: string, plan: AssistantActionPlan) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'error' | 'success') => void;
}

const SUGGESTIONS = [
  'Make my voice deeper.',
  'Remove background noise.',
  'Make this dialogue cinematic.',
  'Add powerful bass.',
  'Make this audio suitable for TikTok.',
  'Create a dark villain-style sound.',
  'Keep my original voice but improve clarity.',
];

export const AssistantView: React.FC<AssistantViewProps> = ({
  analysis,
  enhancer,
  changer,
  log,
  isOnline,
  onApplyPlan,
  onNotify,
}) => {
  const [command, setCommand] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const execute = async (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    if (!isOnline) {
      setError('Smart AI Audio Assistant requires Online Mode. You can still adjust all DSP sliders manually offline.');
      return;
    }
    setRunning(true);
    setError(null);
    try {
      const { plan } = await runSmartAudioAssistant({
        command: clean,
        analysis,
        currentEnhancer: enhancer,
        currentChanger: changer,
      });
      await onApplyPlan(clean, plan);
      setCommand('');
      onNotify(plan.summary || 'Applied audio processing plan.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assistant command failed.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">Smart AI Audio Assistant</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Describe how you want your voice to sound in plain language. The assistant inspects your audio metrics and executes real DSP adjustments, presets, and sound effects directly on your project.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-400">{error}</div>
      )}

      {/* Command Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          execute(command);
        }}
        className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            placeholder="e.g. Make my voice deeper, remove room noise, and prepare it for a 15-second TikTok..."
            className="flex-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D14] px-4 py-3 text-sm text-slate-900 dark:text-white outline-none focus:border-[#7C3AED]"
          />
          <button
            type="submit"
            disabled={running || !command.trim() || !isOnline}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#7C3AED] px-5 py-3 text-sm font-medium text-white hover:bg-[#6D28D9] disabled:opacity-50 whitespace-nowrap"
          >
            <Send className="h-4 w-4" />
            <span>{running ? 'Applying...' : 'Run Command'}</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              disabled={running || !isOnline}
              onClick={() => execute(s)}
              className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:border-[#7C3AED]/60 hover:text-slate-900 dark:hover:text-white transition"
            >
              {s}
            </button>
          ))}
        </div>
      </form>

      {/* Applied Operations History */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Applied Processing Log</h2>
        {log.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-10 text-center space-y-2">
            <Wand2 className="mx-auto h-6 w-6 text-slate-400" />
            <div className="text-sm font-medium text-slate-700 dark:text-slate-300">No assistant commands executed yet</div>
            <p className="text-xs text-slate-500">Pick a prompt above or enter a custom instruction to automatically tune your project.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {log.map((entry) => (
              <div
                key={entry.id}
                className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-4 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">“{entry.command}”</div>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500">
                    {new Date(entry.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{entry.summary}</p>
                {entry.operations.length > 0 && (
                  <ul className="list-disc pl-4 text-xs text-slate-500 dark:text-slate-400 space-y-0.5 pt-1">
                    {entry.operations.map((op, i) => (
                      <li key={i}>{op}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
