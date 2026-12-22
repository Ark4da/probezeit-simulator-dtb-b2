import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Flame,
  RefreshCw,
  Skull,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import type { GraveyardItem, QuickMixQuestion } from '../types/dtb';
import { buildDailyMix } from '../lib/db';

interface DailyMixViewProps {
  graveyard: Record<string, GraveyardItem>;
  onAnswer: (params: {
    correct: boolean;
    combo: number;
    graveyardItem: Omit<
      GraveyardItem,
      'wrongCount' | 'redeemStreak' | 'lastWrongAt' | 'nextReviewAt'
    >;
    isFromGraveyard?: boolean;
  }) => void;
  onShiftComplete: (bonusXp: number) => void;
  onExit: () => void;
}

export const DailyMixView: React.FC<DailyMixViewProps> = ({
  graveyard,
  onAnswer,
  onShiftComplete,
  onExit,
}) => {
  const [questions, setQuestions] = useState<QuickMixQuestion[]>(() => buildDailyMix(graveyard));
  const [index, setIndex] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [combo, setCombo] = useState(0);
  const [score, setScore] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(300); // 5-minute shift
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    if (finished) return;
    const t = setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [finished]);

  const current = questions[index];

  const handleSelect = (optId: string) => {
    if (selectedId || !current) return;
    setSelectedId(optId);
    const chosen = current.options.find((o) => o.id === optId);
    const isCorrect = Boolean(chosen?.isCorrect);
    const nextCombo = isCorrect ? combo + 1 : 0;
    setCombo(nextCombo);
    if (isCorrect) setScore((s) => s + 1);

    onAnswer({
      correct: isCorrect,
      combo: nextCombo,
      isFromGraveyard: current.isFromGraveyard,
      graveyardItem: {
        key: current.key,
        module: current.module,
        sourceLabel: current.sourceLabel,
        question: current.question,
        contextSnippet: current.contextSnippet.slice(0, 700),
        options: current.options,
      },
    });
  };

  const handleNext = () => {
    if (index + 1 >= questions.length) {
      setFinished(true);
      onShiftComplete(score === questions.length ? 40 : 20);
    } else {
      setIndex((i) => i + 1);
      setSelectedId(null);
    }
  };

  const handleRestart = () => {
    setQuestions(buildDailyMix(graveyard));
    setIndex(0);
    setSelectedId(null);
    setCombo(0);
    setScore(0);
    setSecondsLeft(300);
    setFinished(false);
  };

  const mins = Math.floor(secondsLeft / 60);
  const secs = String(secondsLeft % 60).padStart(2, '0');

  if (finished) {
    return (
      <div className="os-window animate-pop mx-auto max-w-2xl rounded-3xl p-8 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-300">
          <Trophy className="h-8 w-8" />
        </div>
        <h2 className="mt-4 text-2xl font-extrabold text-white">Смена на 5 минут закрыта!</h2>
        <p className="mt-2 text-sm text-slate-300">
          Результат: <span className="font-mono font-bold text-amber-300">{score}</span> из{' '}
          <span className="font-mono font-bold">{questions.length}</span> верных ответов.
          {score === questions.length
            ? ' Идеальная смена — шеф доволен! (+40 бонус XP)'
            : ' Ошибки автоматически отправлены на «Кладбище ошибок» для пересдачи. (+20 бонус XP)'}
        </p>

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            onClick={handleRestart}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-5 py-3 text-sm font-bold text-slate-950 transition hover:brightness-110"
          >
            <RefreshCw className="h-4 w-4" />
            Ещё одна смена (4 новых задания)
          </button>
          <button
            onClick={onExit}
            className="rounded-xl border border-slate-700 bg-slate-900 px-5 py-3 text-sm font-semibold text-slate-200 hover:border-slate-500"
          >
            На рабочий стол Firma-OS
          </button>
        </div>
      </div>
    );
  }

  if (!current) return null;

  return (
    <div className="animate-pop mx-auto max-w-4xl space-y-4">
      {/* Header Strip */}
      <div className="os-window flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3.5">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400/15 px-2.5 py-1 text-xs font-bold text-amber-300">
            <Sparkles className="h-3.5 w-3.5" />
            Смена на 5 минут
          </span>
          <span className="font-mono text-xs text-slate-300">
            Задание {index + 1} / {questions.length}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {combo >= 2 && (
            <span className="animate-combo inline-flex items-center gap-1 rounded-lg bg-orange-500/20 px-2.5 py-1 font-mono text-xs font-bold text-orange-300">
              <Flame className="h-3.5 w-3.5 fill-orange-400" />
              COMBO x{combo}
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-xs text-slate-200">
            <Clock className="h-3.5 w-3.5 text-sky-400" />
            {mins}:{secs}
          </span>
        </div>
      </div>

      {/* Progress Pills */}
      <div className="grid grid-cols-4 gap-2">
        {questions.map((q, i) => (
          <div
            key={q.key}
            className={`h-1.5 rounded-full transition-all ${
              i < index
                ? 'bg-emerald-400'
                : i === index
                  ? 'bg-amber-400'
                  : 'bg-slate-800'
            }`}
          />
        ))}
      </div>

      {/* Main Card */}
      <div className="os-window space-y-5 rounded-3xl p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-xs font-semibold text-sky-300">
            {current.sourceLabel}
          </span>
          {current.isFromGraveyard && (
            <span className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-xs font-bold text-rose-200">
              <Skull className="h-3.5 w-3.5" />
              Пересдача из Кладбища
            </span>
          )}
          {current.isNewVariant && (
            <span className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-300">
              {current.variantLabel || 'Новый вариант'}
            </span>
          )}
        </div>

        {/* Context Text */}
        <div className="max-h-64 overflow-y-auto rounded-2xl border border-slate-800 bg-slate-950/75 p-4 text-sm leading-relaxed text-slate-200 whitespace-pre-wrap">
          <div className="mb-2 text-xs font-bold tracking-wider text-amber-300/90 uppercase">
            {current.contextTitle}
          </div>
          {current.contextSnippet}
        </div>

        {/* Question + Options */}
        <div className="space-y-3">
          <h3 className="text-base font-bold text-white">{current.question}</h3>

          <div className="space-y-2.5">
            {current.options.map((opt) => {
              const isSelected = selectedId === opt.id;
              let style =
                'border-slate-700/80 bg-slate-900/70 text-slate-200 hover:border-amber-400/50 hover:bg-slate-800/80';
              if (selectedId) {
                if (opt.isCorrect) {
                  style = 'border-emerald-500 bg-emerald-500/15 text-emerald-100';
                } else if (isSelected && !opt.isCorrect) {
                  style = 'border-rose-500 bg-rose-500/15 text-rose-100';
                } else {
                  style = 'border-slate-800 bg-slate-950/40 text-slate-500';
                }
              }

              return (
                <button
                  key={opt.id}
                  onClick={() => handleSelect(opt.id)}
                  disabled={Boolean(selectedId)}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${style}`}
                >
                  <span>
                    <span className="mr-2 font-mono font-bold uppercase text-amber-300">
                      {opt.id})
                    </span>
                    {opt.text}
                  </span>
                  {selectedId && opt.isCorrect && (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                  )}
                  {selectedId && isSelected && !opt.isCorrect && (
                    <XCircle className="h-5 w-5 shrink-0 text-rose-400" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {selectedId && (
          <div className="flex justify-end pt-2">
            <button
              onClick={handleNext}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-5 py-2.5 text-sm font-bold text-slate-950 transition hover:brightness-110"
            >
              {index + 1 >= questions.length ? 'Завершить смену' : 'Следующее задание'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
