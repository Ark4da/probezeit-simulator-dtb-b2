import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Flag,
  Flame,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { ExamQuestion, GraveyardItem } from '../types/dtb';
import { lesenDB } from '../lib/db';

interface LesenModuleProps {
  completedIds: string[];
  flaggedNewIds: string[];
  onToggleFlagNew: (id: string) => void;
  onRecordAnswer: (params: {
    correct: boolean;
    combo: number;
    graveyardItem: Omit<
      GraveyardItem,
      'wrongCount' | 'redeemStreak' | 'lastWrongAt' | 'nextReviewAt'
    >;
  }) => void;
  onMarkCompleted: (id: string, xpBonus?: number) => void;
}

type LesenTab = 'teil1' | 'teil2' | 'teil3' | 'teil4';

export const LesenModule: React.FC<LesenModuleProps> = ({
  completedIds,
  flaggedNewIds,
  onToggleFlagNew,
  onRecordAnswer,
  onMarkCompleted,
}) => {
  const [tab, setTab] = useState<LesenTab>('teil2');
  const [variantIdx, setVariantIdx] = useState(0);
  const [onlyNew, setOnlyNew] = useState(false);

  // Exam timer & combo
  const [elapsedSec, setElapsedSec] = useState(0);
  const [combo, setCombo] = useState(0);

  // Answers state per variant
  const [mcAnswers, setMcAnswers] = useState<Record<string, string>>({});
  const [matchAnswers, setMatchAnswers] = useState<Record<number, string>>({});
  const [matchChecked, setMatchChecked] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const resetLocal = () => {
    setMcAnswers({});
    setMatchAnswers({});
    setMatchChecked(false);
  };

  const completedSet = new Set(completedIds);
  const flaggedSet = new Set(flaggedNewIds);

  // Build list of variants for current tab
  const rawList =
    tab === 'teil1'
      ? lesenDB.teil1
      : tab === 'teil2'
        ? lesenDB.teil2
        : tab === 'teil3'
          ? lesenDB.teil3
          : lesenDB.teil4;

  const isItemNew = (item: (typeof rawList)[number]) => {
    if ('hasNewVariant' in item) return item.hasNewVariant || flaggedSet.has(item.id);
    return item.isNewVariant || flaggedSet.has(item.id);
  };

  const filteredList = onlyNew ? rawList.filter(isItemNew) : rawList;
  const safeIdx = Math.min(variantIdx, Math.max(0, filteredList.length - 1));
  const activeItem = filteredList[safeIdx];

  const handleTabChange = (nextTab: LesenTab) => {
    setTab(nextTab);
    setVariantIdx(0);
    resetLocal();
  };

  const handleVariantChange = (idx: number) => {
    setVariantIdx(idx);
    resetLocal();
  };

  const formatTimer = (sec: number) => {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  const handleAnswerMC = (
    variantId: string,
    sourceLabel: string,
    contextSnippet: string,
    q: ExamQuestion,
    qKey: string,
    optId: string,
    totalQs: number
  ) => {
    if (mcAnswers[qKey]) return;
    const nextAnswers = { ...mcAnswers, [qKey]: optId };
    setMcAnswers(nextAnswers);
    const chosen = q.options.find((o) => o.id === optId);
    const isCorrect = Boolean(chosen?.isCorrect);
    const nextCombo = isCorrect ? combo + 1 : 0;
    setCombo(nextCombo);

    onRecordAnswer({
      correct: isCorrect,
      combo: nextCombo,
      graveyardItem: {
        key: `${variantId}_${qKey}`,
        module: 'lesen',
        sourceLabel,
        question: `${q.number}. ${q.question}`,
        contextSnippet: contextSnippet.slice(0, 750),
        options: q.options,
      },
    });

    if (Object.keys(nextAnswers).length >= totalQs) {
      onMarkCompleted(variantId, 25);
    }
  };

  const handleCheckTeil1 = () => {
    if (tab !== 'teil1' || !activeItem || activeItem.part !== 'teil1') return;
    setMatchChecked(true);
    let localCombo = combo;
    activeItem.items.forEach((person) => {
      const chosen = matchAnswers[person.number];
      const isCorrect = Boolean(chosen && chosen === person.correctOption);
      localCombo = isCorrect ? localCombo + 1 : 0;
      onRecordAnswer({
        correct: isCorrect,
        combo: localCombo,
        graveyardItem: {
          key: `${activeItem.id}_p${person.number}`,
          module: 'lesen',
          sourceLabel: `Lesen Teil 1 · S. ${activeItem.page}`,
          question: `${person.number}. ${person.statement}`,
          contextSnippet: activeItem.options.map((o) => `${o.id}) ${o.title}: ${o.body}`).join('\n'),
          options: activeItem.options.map((o) => ({
            id: o.id,
            text: o.title,
            isCorrect: o.id === person.correctOption,
          })),
        },
      });
    });
    setCombo(localCombo);
    onMarkCompleted(activeItem.id, 30);
  };

  const handleCheckTeil3 = () => {
    if (tab !== 'teil3' || !activeItem || activeItem.part !== 'teil3') return;
    setMatchChecked(true);
    let localCombo = combo;
    activeItem.posts.forEach((post) => {
      const chosen = matchAnswers[post.number];
      const isCorrect = Boolean(chosen && chosen === post.correctOption);
      localCombo = isCorrect ? localCombo + 1 : 0;
      const opts = [
        ...activeItem.replies.map((r) => ({
          id: r.id,
          text: `${r.authorHeader} — ${r.text.slice(0, 95)}...`,
          isCorrect: r.id === post.correctOption,
        })),
        { id: 'X', text: 'X — Keine passende Antwort', isCorrect: post.correctOption === 'X' },
      ];
      onRecordAnswer({
        correct: isCorrect,
        combo: localCombo,
        graveyardItem: {
          key: `${activeItem.id}_p${post.number}`,
          module: 'lesen',
          sourceLabel: `Lesen Teil 3 · S. ${activeItem.page}`,
          question: `${post.number}. ${post.author}: ${post.text}`,
          contextSnippet: activeItem.replies.map((r) => `${r.id}) ${r.authorHeader}: ${r.text}`).join('\n\n'),
          options: opts,
        },
      });
    });
    setCombo(localCombo);
    onMarkCompleted(activeItem.id, 30);
  };

  return (
    <div className="animate-pop space-y-4">
      {/* Module Top Control Bar */}
      <div className="os-window flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="mr-2 flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-sky-400" />
            <h2 className="text-base font-bold text-white">Lesen (Teile 1–4)</h2>
          </div>

          {(
            [
              ['teil1', `Teil 1 · Zuordnung (${lesenDB.teil1.length})`],
              ['teil2', `Teil 2 · Mappe (${lesenDB.teil2.length})`],
              ['teil3', `Teil 3 · Forum (${lesenDB.teil3.length})`],
              ['teil4', `Teil 4 · Protokoll (${lesenDB.teil4.length})`],
            ] as [LesenTab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => handleTabChange(id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                tab === id
                  ? 'bg-sky-500 text-slate-950 shadow-md shadow-sky-500/20'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => {
              setOnlyNew((v) => !v);
              setVariantIdx(0);
              resetLocal();
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              onlyNew
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-emerald-500/40'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
            Только «Новые варианты»
          </button>

          {combo >= 2 && (
            <span className="animate-combo inline-flex items-center gap-1 rounded-xl bg-orange-500/20 px-2.5 py-1.5 font-mono text-xs font-bold text-orange-300">
              <Flame className="h-3.5 w-3.5 fill-orange-400" />
              x{combo}
            </span>
          )}

          <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-200">
            <Clock className="h-3.5 w-3.5 text-sky-400" />
            {formatTimer(elapsedSec)}
          </span>
        </div>
      </div>

      {/* Main Split: Variant Selector + Interactive Task */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left Sidebar: Variants */}
        <div className="os-window max-h-[680px] space-y-2 overflow-y-auto rounded-2xl p-3 lg:col-span-3">
          <div className="px-2 pb-1 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
            Варианты ({filteredList.length})
          </div>
          {filteredList.map((item, idx) => {
            const isSelected = idx === safeIdx;
            const done = completedSet.has(item.id);
            const hasNew = isItemNew(item);
            const pageLabel =
              'pages' in item ? `S. ${item.pages[0]}–${item.pages[1]}` : `S. ${item.page}`;
            const titleLabel =
              item.part === 'teil2'
                ? item.title || item.variant || 'Text'
                : item.part === 'teil4'
                  ? item.topicHint || item.variant || 'Protokoll'
                  : item.variant || `Вариант ${idx + 1}`;

            return (
              <button
                key={item.id}
                onClick={() => handleVariantChange(idx)}
                className={`w-full rounded-xl border p-3 text-left transition ${
                  isSelected
                    ? 'border-sky-400/70 bg-sky-500/15'
                    : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] text-slate-400">{pageLabel}</span>
                  <div className="flex items-center gap-1">
                    {hasNew && (
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                        NEW
                      </span>
                    )}
                    {done && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
                  </div>
                </div>
                <div className="mt-1 truncate text-xs font-semibold text-slate-100">
                  {titleLabel}
                </div>
                {item.greenNotes.length > 0 && (
                  <div className="mt-1 truncate text-[10px] text-emerald-300/80">
                    {item.greenNotes[0]}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Right Interactive Canvas */}
        <div className="os-window space-y-5 rounded-2xl p-5 lg:col-span-9">
          {!activeItem ? (
            <div className="py-16 text-center text-sm text-slate-400">
              Нет вариантов по выбранному фильтру.
            </div>
          ) : (
            <>
              {/* Active Item Header + Flag "Новый вариант" */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-amber-400/15 px-2 py-0.5 font-mono text-xs font-bold text-amber-300">
                      {'pages' in activeItem
                        ? `PDF стр. ${activeItem.pages[0]}–${activeItem.pages[1]}`
                        : `PDF стр. ${activeItem.page}`}
                    </span>
                    {activeItem.confidence && (
                      <span className="rounded-md bg-sky-500/15 px-2 py-0.5 font-mono text-xs font-bold text-sky-300">
                        {activeItem.confidence}
                      </span>
                    )}
                    {isItemNew(activeItem) && (
                      <span className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-xs font-bold text-emerald-300">
                        Новый вариант
                      </span>
                    )}
                  </div>
                  <h3 className="mt-2 text-lg font-bold text-white">
                    {activeItem.part === 'teil2'
                      ? `${activeItem.textPart || ''} · ${activeItem.title || activeItem.variant}`
                      : activeItem.part === 'teil4'
                        ? activeItem.topicHint || activeItem.header
                        : activeItem.header}
                  </h3>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => onToggleFlagNew(activeItem.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                      flaggedSet.has(activeItem.id)
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-emerald-400/50'
                    }`}
                  >
                    <Flag className="h-3.5 w-3.5" />
                    {flaggedSet.has(activeItem.id) ? 'Помечен как Новый' : 'Отметить «Новый вариант»'}
                  </button>
                  <button
                    onClick={resetLocal}
                    className="rounded-xl border border-slate-700 bg-slate-900 p-2 text-slate-300 hover:border-slate-500"
                    title="Сбросить ответы"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* TEIL 1: Zuordnung 5 people -> 8 ads */}
              {activeItem.part === 'teil1' && (
                <div className="space-y-5">
                  <div className="space-y-2.5">
                    {activeItem.items.map((person) => {
                      const val = matchAnswers[person.number] || '';
                      const isCorrect = matchChecked && val === person.correctOption;
                      const isWrong = matchChecked && val !== person.correctOption;
                      return (
                        <div
                          key={person.number}
                          className={`flex flex-col justify-between gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center ${
                            isCorrect
                              ? 'border-emerald-500/60 bg-emerald-500/10'
                              : isWrong
                                ? 'border-rose-500/60 bg-rose-500/10'
                                : 'border-slate-800 bg-slate-900/70'
                          }`}
                        >
                          <div className="text-sm text-slate-100">
                            <span className="mr-2 font-mono font-bold text-amber-300">
                              {person.number}.
                            </span>
                            {person.statement}
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <select
                              value={val}
                              disabled={matchChecked}
                              onChange={(e) =>
                                setMatchAnswers((prev) => ({
                                  ...prev,
                                  [person.number]: e.target.value,
                                }))
                              }
                              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-sm font-bold text-amber-300 focus:border-amber-400 focus:outline-none"
                            >
                              <option value="">—</option>
                              {activeItem.options.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.id.toUpperCase()}
                                </option>
                              ))}
                            </select>
                            {matchChecked && (
                              <span
                                className={`font-mono text-xs font-bold ${
                                  isCorrect ? 'text-emerald-400' : 'text-rose-300'
                                }`}
                              >
                                {isCorrect
                                  ? '✓'
                                  : `→ ${person.correctOption?.toUpperCase()}`}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-3">
                    {!matchChecked ? (
                      <button
                        onClick={handleCheckTeil1}
                        className="rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-5 py-2.5 text-sm font-bold text-slate-950 transition hover:brightness-110"
                      >
                        Проверить ответы Teil 1
                      </button>
                    ) : (
                      <button
                        onClick={resetLocal}
                        className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-amber-400/50"
                      >
                        Пройти заново
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {activeItem.options.map((opt) => (
                      <div
                        key={opt.id}
                        className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5"
                      >
                        <div className="text-xs font-bold text-amber-300">
                          <span className="mr-1.5 rounded bg-amber-400/15 px-1.5 py-0.5 font-mono uppercase">
                            {opt.id}
                          </span>
                          {opt.title}
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{opt.body}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TEIL 2: Willkommensmappe + Richtig/Falsch & MC */}
              {activeItem.part === 'teil2' && (
                <div className="space-y-5">
                  <div className="rounded-2xl border border-slate-800 bg-slate-950/80 p-5">
                    {activeItem.subtitle && (
                      <div className="text-xs font-semibold text-slate-400">
                        {activeItem.subtitle}
                      </div>
                    )}
                    <h4 className="mt-1 text-base font-bold text-amber-200">{activeItem.title}</h4>
                    <div className="mt-3 space-y-3 text-sm leading-relaxed text-slate-200 whitespace-pre-wrap">
                      {activeItem.text}
                    </div>
                  </div>

                  <div className="space-y-4">
                    {activeItem.questions.map((q, qIdx) => {
                      const qKey = `q_${q.number}_${qIdx}`;
                      const chosen = mcAnswers[qKey];
                      return (
                        <div
                          key={qKey}
                          className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4"
                        >
                          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                            <div className="text-sm font-bold text-white">
                              <span className="mr-2 font-mono text-amber-300">{q.number}.</span>
                              {q.question}
                            </div>
                            {q.variantLabel && (
                              <span
                                className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                                  q.isNewVariant
                                    ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                                    : 'border border-slate-700 bg-slate-800 text-slate-300'
                                }`}
                              >
                                {q.variantLabel}
                              </span>
                            )}
                          </div>

                          <div
                            className={
                              q.type === 'richtig_falsch'
                                ? 'grid grid-cols-2 gap-2.5'
                                : 'space-y-2'
                            }
                          >
                            {q.options.map((opt) => {
                              const isPicked = chosen === opt.id;
                              let cls =
                                'border-slate-700/80 bg-slate-950/70 text-slate-200 hover:border-amber-400/50';
                              if (chosen) {
                                if (opt.isCorrect)
                                  cls = 'border-emerald-500 bg-emerald-500/15 text-emerald-100';
                                else if (isPicked)
                                  cls = 'border-rose-500 bg-rose-500/15 text-rose-100';
                                else cls = 'border-slate-800 bg-slate-950/30 text-slate-500';
                              }
                              return (
                                <button
                                  key={opt.id}
                                  disabled={Boolean(chosen)}
                                  onClick={() =>
                                    handleAnswerMC(
                                      activeItem.id,
                                      `Lesen Teil 2 · S. ${activeItem.page} (${activeItem.title})`,
                                      activeItem.text,
                                      q,
                                      qKey,
                                      opt.id,
                                      activeItem.questions.length
                                    )
                                  }
                                  className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${cls}`}
                                >
                                  <span>
                                    {q.type === 'multiple_choice' && (
                                      <span className="mr-2 font-mono font-bold text-amber-300">
                                        {opt.id})
                                      </span>
                                    )}
                                    {opt.text}
                                  </span>
                                  {chosen && opt.isCorrect && (
                                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                                  )}
                                  {chosen && isPicked && !opt.isCorrect && (
                                    <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TEIL 3: Forum posts 10-13 -> replies a-f or X */}
              {activeItem.part === 'teil3' && (
                <div className="space-y-5">
                  <div className="space-y-3">
                    {activeItem.posts.map((post) => {
                      const val = matchAnswers[post.number] || '';
                      const isCorrect = matchChecked && val === post.correctOption;
                      const isWrong = matchChecked && val !== post.correctOption;
                      return (
                        <div
                          key={post.number}
                          className={`rounded-xl border p-4 ${
                            isCorrect
                              ? 'border-emerald-500/60 bg-emerald-500/10'
                              : isWrong
                                ? 'border-rose-500/60 bg-rose-500/10'
                                : 'border-slate-800 bg-slate-900/70'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs font-bold text-amber-300">
                              {post.number}. {post.author}
                            </div>
                            <div className="flex items-center gap-2">
                              <select
                                value={val}
                                disabled={matchChecked}
                                onChange={(e) =>
                                  setMatchAnswers((prev) => ({
                                    ...prev,
                                    [post.number]: e.target.value,
                                  }))
                                }
                                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1 font-mono text-xs font-bold text-amber-300"
                              >
                                <option value="">—</option>
                                {activeItem.replies.map((r) => (
                                  <option key={r.id} value={r.id}>
                                    {r.id.toUpperCase()}
                                  </option>
                                ))}
                                <option value="X">X (нет ответа)</option>
                              </select>
                              {matchChecked && (
                                <span
                                  className={`font-mono text-xs font-bold ${
                                    isCorrect ? 'text-emerald-400' : 'text-rose-300'
                                  }`}
                                >
                                  {isCorrect ? '✓' : `→ ${post.correctOption?.toUpperCase()}`}
                                </span>
                              )}
                            </div>
                          </div>
                          <p className="mt-2 text-sm leading-relaxed text-slate-200">{post.text}</p>
                        </div>
                      );
                    })}
                  </div>

                  <div>
                    {!matchChecked ? (
                      <button
                        onClick={handleCheckTeil3}
                        className="rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-5 py-2.5 text-sm font-bold text-slate-950 transition hover:brightness-110"
                      >
                        Проверить ответы Teil 3
                      </button>
                    ) : (
                      <button
                        onClick={resetLocal}
                        className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-200"
                      >
                        Пройти заново
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {activeItem.replies.map((r) => (
                      <div
                        key={r.id}
                        className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5"
                      >
                        <div className="text-xs font-bold text-sky-300">
                          <span className="mr-1.5 rounded bg-sky-500/15 px-1.5 py-0.5 font-mono uppercase">
                            {r.id}
                          </span>
                          {r.authorHeader}
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{r.text}</p>
                        {r.alternativeNote && (
                          <div className="mt-2 rounded bg-emerald-500/15 px-2 py-1 text-[11px] text-emerald-300">
                            {r.alternativeNote}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TEIL 4: Protokoll + 5 MC Questions */}
              {activeItem.part === 'teil4' && (
                <div className="space-y-5">
                  <div className="max-h-96 overflow-y-auto rounded-2xl border border-slate-800 bg-slate-950/80 p-5 text-sm leading-relaxed text-slate-200 whitespace-pre-wrap">
                    {activeItem.protocolText}
                  </div>

                  <div className="space-y-3.5">
                    {activeItem.questions.map((q, qIdx) => {
                      const qKey = `q_${q.number}_${qIdx}`;
                      const chosen = mcAnswers[qKey];
                      return (
                        <div
                          key={qKey}
                          className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4"
                        >
                          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                            <div className="text-sm font-bold text-white">
                              <span className="mr-2 font-mono text-amber-300">{q.number}.</span>
                              {q.question}
                            </div>
                            {q.variantLabel && (
                              <span className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
                                {q.variantLabel}
                              </span>
                            )}
                          </div>
                          <div className="space-y-2">
                            {q.options.map((opt) => {
                              const isPicked = chosen === opt.id;
                              let cls =
                                'border-slate-700/80 bg-slate-950/70 text-slate-200 hover:border-amber-400/50';
                              if (chosen) {
                                if (opt.isCorrect)
                                  cls = 'border-emerald-500 bg-emerald-500/15 text-emerald-100';
                                else if (isPicked)
                                  cls = 'border-rose-500 bg-rose-500/15 text-rose-100';
                                else cls = 'border-slate-800 bg-slate-950/30 text-slate-500';
                              }
                              return (
                                <button
                                  key={opt.id}
                                  disabled={Boolean(chosen)}
                                  onClick={() =>
                                    handleAnswerMC(
                                      activeItem.id,
                                      `Lesen Teil 4 · S. ${activeItem.pages[0]} (${activeItem.topicHint || 'Protokoll'})`,
                                      activeItem.protocolText,
                                      q,
                                      qKey,
                                      opt.id,
                                      activeItem.questions.length
                                    )
                                  }
                                  className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${cls}`}
                                >
                                  <span>
                                    <span className="mr-2 font-mono font-bold text-amber-300">
                                      {opt.id})
                                    </span>
                                    {opt.text}
                                  </span>
                                  {chosen && opt.isCorrect && (
                                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                                  )}
                                  {chosen && isPicked && !opt.isCorrect && (
                                    <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
