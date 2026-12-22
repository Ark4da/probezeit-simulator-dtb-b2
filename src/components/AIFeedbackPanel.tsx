import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { AIEvaluationResult } from '../lib/gemini';

interface AIFeedbackPanelProps {
  hasApiKey: boolean;
  loading: boolean;
  error: string | null;
  result: AIEvaluationResult | null;
  onEvaluate: () => void;
  onOpenSettings: () => void;
  disabled?: boolean;
}

export const AIFeedbackPanel: React.FC<AIFeedbackPanelProps> = ({
  hasApiKey,
  loading,
  error,
  result,
  onEvaluate,
  onOpenSettings,
  disabled,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (!result?.correctedText) return;
    navigator.clipboard.writeText(result.correctedText).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {hasApiKey ? (
          <button
            type="button"
            onClick={onEvaluate}
            disabled={loading || disabled}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-fuchsia-500/20 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            {loading ? 'Проверяю по критериям DTB B2...' : 'Оценить по критериям DTB B2 (AI)'}
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-2 rounded-xl border border-violet-500/35 bg-violet-500/10 px-4 py-2 text-xs font-semibold text-violet-200 transition hover:bg-violet-500/20"
          >
            <KeyRound className="h-3.5 w-3.5" />
            Подключить Gemini API Key для AI-проверки по критериям DTB B2
          </button>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div className="os-card animate-pop space-y-4 rounded-2xl border-violet-500/30 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-violet-400" />
              <h4 className="text-sm font-bold text-slate-100">Разбор AI-экзаменатора DTB B2</h4>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-lg border border-amber-400/40 bg-amber-400/15 px-2.5 py-1 font-mono text-xs font-bold text-amber-300">
                {result.score} / 10
              </span>
              <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                {result.levelEstimate}
              </span>
            </div>
          </div>

          {result.summaryRu && (
            <p className="text-xs leading-relaxed text-slate-200">{result.summaryRu}</p>
          )}

          {result.leitpunkteStatus.length > 0 && (
            <div>
              <div className="mb-1.5 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                Выполнение Leitpunkte
              </div>
              <div className="space-y-1.5">
                {result.leitpunkteStatus.map((lp, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-2 rounded-lg bg-slate-900/70 px-3 py-2 text-xs"
                  >
                    {lp.status === 'ok' ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    ) : lp.status === 'partial' ? (
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    ) : (
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    )}
                    <div>
                      <span className="font-semibold text-slate-100">{lp.point}: </span>
                      <span className="text-slate-300">{lp.comment}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {result.registerFeedback && (
            <div className="rounded-xl border border-sky-500/20 bg-sky-500/10 p-3 text-xs text-sky-100">
              <span className="font-bold text-sky-300">Регистр и стиль: </span>
              {result.registerFeedback}
            </div>
          )}

          {result.grammarFeedback.length > 0 && (
            <div>
              <div className="mb-1.5 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                Грамматика и лексика
              </div>
              <ul className="list-disc space-y-1 pl-4 text-xs text-slate-300">
                {result.grammarFeedback.map((g, i) => (
                  <li key={i}>{g}</li>
                ))}
              </ul>
            </div>
          )}

          {result.correctedText && (
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-bold tracking-wider text-emerald-400 uppercase">
                  Исправленный вариант (B2)
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-[11px] text-slate-300 hover:text-white"
                >
                  <Copy className="h-3 w-3" />
                  {copied ? 'Скопировано!' : 'Копировать'}
                </button>
              </div>
              <div className="whitespace-pre-wrap rounded-xl border border-emerald-500/25 bg-slate-950/80 p-3 text-xs leading-relaxed text-emerald-100">
                {result.correctedText}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
