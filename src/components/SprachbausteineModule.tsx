import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  MessageSquareText,
  RotateCcw,
  Search,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import type { GraveyardItem } from '../types/dtb';
import { redemittelDB, schreibenDB, sprachbausteineDB } from '../lib/db';
import { evaluateWithGemini, type AIEvaluationResult } from '../lib/gemini';
import { AIFeedbackPanel } from './AIFeedbackPanel';

interface SprachbausteineModuleProps {
  completedIds: string[];
  geminiApiKey: string;
  geminiModel: string;
  onRecordAnswer: (params: {
    correct: boolean;
    combo: number;
    graveyardItem: Omit<
      GraveyardItem,
      'wrongCount' | 'redeemStreak' | 'lastWrongAt' | 'nextReviewAt'
    >;
  }) => void;
  onMarkCompleted: (id: string, xpBonus?: number) => void;
  onOpenSettings: () => void;
}

type SBTab = 'teil1' | 'teil2' | 'forum';

export const SprachbausteineModule: React.FC<SprachbausteineModuleProps> = ({
  completedIds,
  geminiApiKey,
  geminiModel,
  onRecordAnswer,
  onMarkCompleted,
  onOpenSettings,
}) => {
  const [tab, setTab] = useState<SBTab>('teil1');
  const [variantIdx, setVariantIdx] = useState(0);
  const [combo, setCombo] = useState(0);

  // Teil 1 state: gapNumber -> chosen optionId
  const [t1SelectedGap, setT1SelectedGap] = useState<number | null>(46);
  const [t1Answers, setT1Answers] = useState<Record<number, string>>({});
  const [t1Checked, setT1Checked] = useState(false);

  // Teil 2 state: gapNumber -> chosen optionId
  const [t2Answers, setT2Answers] = useState<Record<number, string>>({});
  const [t2Checked, setT2Checked] = useState(false);

  // Forumsbeitrag state
  const [forumSearch, setForumSearch] = useState('');
  const [forumIdx, setForumIdx] = useState(0);
  const [forumDraft, setForumDraft] = useState('');
  const [forumChecks, setForumChecks] = useState<Record<string, boolean>>({});
  const [showSampleForum, setShowSampleForum] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<AIEvaluationResult | null>(null);

  const completedSet = new Set(completedIds);
  const forumPhrases = redemittelDB.filter((r) => r.category === 'Forumsbeitrag');

  const filteredForums = useMemo(() => {
    const q = forumSearch.trim().toLowerCase();
    if (!q) return schreibenDB.forumsbeitrag;
    return schreibenDB.forumsbeitrag.filter(
      (f) => f.title.toLowerCase().includes(q) || f.prompt.toLowerCase().includes(q)
    );
  }, [forumSearch]);

  const activeT1 = sprachbausteineDB.teil1[Math.min(variantIdx, sprachbausteineDB.teil1.length - 1)];
  const activeT2 = sprachbausteineDB.teil2[Math.min(variantIdx, sprachbausteineDB.teil2.length - 1)];
  const activeForum = filteredForums[Math.min(forumIdx, Math.max(0, filteredForums.length - 1))];

  const resetSB = () => {
    setT1Answers({});
    setT1Checked(false);
    setT1SelectedGap(46);
    setT2Answers({});
    setT2Checked(false);
  };

  const handlePickT1Option = (optId: string) => {
    if (t1Checked || !activeT1) return;
    let targetGap = t1SelectedGap;
    if (!targetGap || !activeT1.gaps.some((g) => g.number === targetGap)) {
      targetGap = activeT1.gaps.find((g) => !t1Answers[g.number])?.number || activeT1.gaps[0]?.number;
    }
    if (!targetGap) return;
    const next = { ...t1Answers, [targetGap]: optId };
    setT1Answers(next);
    const nextOpen = activeT1.gaps.find((g) => !next[g.number])?.number || null;
    setT1SelectedGap(nextOpen);
  };

  const handleCheckT1 = () => {
    if (!activeT1) return;
    setT1Checked(true);
    let localCombo = combo;
    activeT1.gaps.forEach((g) => {
      const chosen = t1Answers[g.number];
      const isCorrect = chosen === g.correctOption;
      localCombo = isCorrect ? localCombo + 1 : 0;
      onRecordAnswer({
        correct: isCorrect,
        combo: localCombo,
        graveyardItem: {
          key: `${activeT1.id}_g${g.number}`,
          module: 'sprachbausteine',
          sourceLabel: `Sprachbausteine T1 · S. ${activeT1.page} (${activeT1.title || ''})`,
          question: `Пропуск № ${g.number} в письме «${activeT1.title || activeT1.header}»`,
          contextSnippet: activeT1.textWithGaps
            .replace(`{{${g.number}}}`, ` [ ___ ${g.number} ___ ] `)
            .replace(/\{\{\d+\}\}/g, ' [...] '),
          options: activeT1.options.map((o) => ({
            id: o.id,
            text: o.word,
            isCorrect: o.id === g.correctOption,
          })),
        },
      });
    });
    setCombo(localCombo);
    onMarkCompleted(activeT1.id, 30);
  };

  const handleCheckT2 = () => {
    if (!activeT2) return;
    setT2Checked(true);
    let localCombo = combo;
    activeT2.gaps.forEach((g) => {
      const chosen = t2Answers[g.number];
      const correctOpt = g.options.find((o) => o.isCorrect);
      const isCorrect = Boolean(chosen && correctOpt && chosen === correctOpt.id);
      localCombo = isCorrect ? localCombo + 1 : 0;
      onRecordAnswer({
        correct: isCorrect,
        combo: localCombo,
        graveyardItem: {
          key: `${activeT2.id}_g${g.number}`,
          module: 'sprachbausteine',
          sourceLabel: `Sprachbausteine T2 · S. ${activeT2.page} (${activeT2.title || ''})`,
          question: `Пропуск № ${g.number} в письме «${activeT2.title || activeT2.header}»`,
          contextSnippet: activeT2.textWithGaps
            .replace(`{{${g.number}}}`, ` [ ___ ${g.number} ___ ] `)
            .replace(/\{\{\d+\}\}/g, ' [...] '),
          options: g.options,
        },
      });
    });
    setCombo(localCombo);
    onMarkCompleted(activeT2.id, 30);
  };

  const renderTextWithInteractiveGaps = (
    template: string,
    mode: 't1' | 't2'
  ) => {
    const parts = template.split(/(\{\{\d+\}\})/g);
    return parts.map((part, idx) => {
      const m = part.match(/^\{\{(\d+)\}\}$/);
      if (!m) return <React.Fragment key={idx}>{part}</React.Fragment>;
      const gnum = Number(m[1]);

      if (mode === 't1' && activeT1) {
        const gapObj = activeT1.gaps.find((g) => g.number === gnum);
        const chosenId = t1Answers[gnum];
        const chosenWord = activeT1.options.find((o) => o.id === chosenId)?.word;
        const isSelected = t1SelectedGap === gnum;
        let cls = isSelected
          ? 'border-amber-400 bg-amber-400/20 text-amber-200 ring-2 ring-amber-400/40'
          : chosenWord
            ? 'border-sky-400/60 bg-sky-500/15 text-sky-200'
            : 'border-slate-600 bg-slate-800 text-slate-300 hover:border-amber-400/60';
        if (t1Checked && gapObj) {
          cls =
            chosenId === gapObj.correctOption
              ? 'border-emerald-500 bg-emerald-500/20 text-emerald-200'
              : 'border-rose-500 bg-rose-500/20 text-rose-200';
        }
        return (
          <button
            key={idx}
            type="button"
            onClick={() => !t1Checked && setT1SelectedGap(gnum)}
            className={`mx-1 inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-mono text-xs font-bold transition ${cls}`}
          >
            <span>{gnum}:</span>
            <span>{chosenWord || '___'}</span>
            {t1Checked && gapObj && chosenId !== gapObj.correctOption && (
              <span className="ml-1 text-emerald-300">({gapObj.correctWord})</span>
            )}
          </button>
        );
      }

      if (mode === 't2' && activeT2) {
        const gapObj = activeT2.gaps.find((g) => g.number === gnum);
        const chosenId = t2Answers[gnum];
        const chosenOpt = gapObj?.options.find((o) => o.id === chosenId);
        const correctOpt = gapObj?.options.find((o) => o.isCorrect);
        let cls = chosenOpt
          ? 'border-sky-400/60 bg-sky-500/15 text-sky-200'
          : 'border-amber-400/40 bg-amber-400/10 text-amber-200';
        if (t2Checked && correctOpt) {
          cls =
            chosenId === correctOpt.id
              ? 'border-emerald-500 bg-emerald-500/20 text-emerald-200'
              : 'border-rose-500 bg-rose-500/20 text-rose-200';
        }
        return (
          <span
            key={idx}
            className={`mx-1 inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-mono text-xs font-bold ${cls}`}
          >
            {gnum}: {chosenOpt ? chosenOpt.text : '___'}
            {t2Checked && correctOpt && chosenId !== correctOpt.id && (
              <span className="ml-1 text-emerald-300">({correctOpt.text})</span>
            )}
          </span>
        );
      }

      return null;
    });
  };

  const handleEvaluateForum = async () => {
    if (!activeForum) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await evaluateWithGemini({
        apiKey: geminiApiKey,
        model: geminiModel,
        mode: 'forumsbeitrag',
        taskPrompt: `Thema: ${activeForum.title}\n${activeForum.prompt}`,
        requiredPoints: schreibenDB.checklist.map((c) => c.label),
        userText: forumDraft,
        sampleSolution: schreibenDB.sampleForumsbeitrag,
      });
      setAiResult(res);
      onMarkCompleted(activeForum.id, 35);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : String(err));
    } finally {
      setAiLoading(false);
    }
  };

  const forumWordCount = forumDraft.trim() ? forumDraft.trim().split(/\s+/).length : 0;

  return (
    <div className="animate-pop space-y-4">
      {/* Top Tabs */}
      <div className="os-window flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-2">
          <FileSpreadsheet className="h-5 w-5 text-emerald-400" />
          <h2 className="mr-2 text-base font-bold text-white">Sprachbausteine & Forumsbeitrag</h2>

          {(
            [
              ['teil1', `Sprachbausteine Teil 1 (${sprachbausteineDB.teil1.length})`],
              ['teil2', `Sprachbausteine Teil 2 (${sprachbausteineDB.teil2.length})`],
              ['forum', `Forumsbeitrag (${schreibenDB.forumsbeitrag.length} тем)`],
            ] as [SBTab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => {
                setTab(id);
                setVariantIdx(0);
                resetSB();
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                tab === id
                  ? 'bg-emerald-400 text-slate-950 shadow-md shadow-emerald-500/20'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* SPRACHBAUSTEINE TEIL 1 & 2 */}
      {(tab === 'teil1' || tab === 'teil2') && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Variant list */}
          <div className="os-window max-h-[680px] space-y-2 overflow-y-auto rounded-2xl p-3 lg:col-span-3">
            {(tab === 'teil1' ? sprachbausteineDB.teil1 : sprachbausteineDB.teil2).map(
              (item, idx) => (
                <button
                  key={item.id}
                  onClick={() => {
                    setVariantIdx(idx);
                    resetSB();
                  }}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    idx === variantIdx
                      ? 'border-emerald-400/70 bg-emerald-500/15'
                      : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-mono text-slate-400">
                      S. {item.page} · {item.variant || `№${idx + 1}`}
                    </span>
                    <div className="flex items-center gap-1">
                      {item.isNewVariant && (
                        <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-bold text-emerald-300">
                          NEW
                        </span>
                      )}
                      {completedSet.has(item.id) && (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      )}
                    </div>
                  </div>
                  <div className="mt-1 truncate text-xs font-bold text-slate-100">
                    {item.title || item.header}
                  </div>
                </button>
              )
            )}
          </div>

          {/* Interactive Letter */}
          <div className="os-window space-y-5 rounded-2xl p-5 lg:col-span-9">
            {tab === 'teil1' && activeT1 && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                  <div>
                    <div className="font-mono text-xs text-emerald-300">
                      PDF S. {activeT1.page} · {activeT1.header}
                    </div>
                    <h3 className="mt-1 text-lg font-bold text-white">
                      {activeT1.title || 'Bewerbung / Geschäftsbrief'}
                    </h3>
                  </div>
                  <button
                    onClick={resetSB}
                    className="rounded-xl border border-slate-700 bg-slate-900 p-2 text-slate-300 hover:border-slate-500"
                    title="Сбросить"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-950/80 p-5 text-sm leading-8 text-slate-200 whitespace-pre-wrap">
                  {renderTextWithInteractiveGaps(activeT1.textWithGaps, 't1')}
                </div>

                {/* Word Bank */}
                <div>
                  <div className="mb-2 text-xs font-bold text-slate-400 uppercase">
                    Кликните по слову, чтобы вставить в пропуск{' '}
                    {t1SelectedGap ? `№ ${t1SelectedGap}` : '(все заполнены)'}:
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {activeT1.options.map((opt) => {
                      const usedInGap = Object.entries(t1Answers).find(
                        ([, oid]) => oid === opt.id
                      )?.[0];
                      return (
                        <button
                          key={opt.id}
                          disabled={t1Checked}
                          onClick={() => handlePickT1Option(opt.id)}
                          className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                            usedInGap
                              ? 'border-sky-500/50 bg-sky-500/15 text-sky-200'
                              : 'border-slate-700 bg-slate-900 text-slate-100 hover:border-amber-400/60 hover:text-amber-200'
                          }`}
                        >
                          <span className="mr-1.5 font-mono text-amber-300">{opt.id})</span>
                          {opt.word}
                          {usedInGap && (
                            <span className="ml-1.5 rounded bg-sky-500/30 px-1 font-mono text-[10px]">
                              #{usedInGap}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  {!t1Checked ? (
                    <button
                      onClick={handleCheckT1}
                      className="rounded-xl bg-gradient-to-r from-emerald-400 to-teal-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:brightness-110"
                    >
                      Проверить пропуски (6 баллов!)
                    </button>
                  ) : (
                    <button
                      onClick={resetSB}
                      className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-200"
                    >
                      Пройти заново
                    </button>
                  )}
                </div>
              </>
            )}

            {tab === 'teil2' && activeT2 && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                  <div>
                    <div className="font-mono text-xs text-emerald-300">
                      PDF S. {activeT2.page} · {activeT2.header}
                    </div>
                    <h3 className="mt-1 text-lg font-bold text-white">
                      {activeT2.title || 'Geschäftsbrief'}
                    </h3>
                  </div>
                  <button
                    onClick={resetSB}
                    className="rounded-xl border border-slate-700 bg-slate-900 p-2 text-slate-300"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-950/80 p-5 text-sm leading-8 text-slate-200 whitespace-pre-wrap">
                  {renderTextWithInteractiveGaps(activeT2.textWithGaps, 't2')}
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {activeT2.gaps.map((g) => (
                    <div
                      key={g.number}
                      className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5"
                    >
                      <div className="mb-2 font-mono text-xs font-bold text-amber-300">
                        Пропуск {g.number}
                      </div>
                      <div className="space-y-1.5">
                        {g.options.map((opt) => {
                          const picked = t2Answers[g.number] === opt.id;
                          let cls = picked
                            ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                            : 'border-slate-700/80 bg-slate-950/70 text-slate-200 hover:border-amber-400/50';
                          if (t2Checked) {
                            if (opt.isCorrect)
                              cls = 'border-emerald-500 bg-emerald-500/20 text-emerald-100';
                            else if (picked)
                              cls = 'border-rose-500 bg-rose-500/20 text-rose-100';
                            else cls = 'border-slate-800 bg-slate-950/40 text-slate-500';
                          }
                          return (
                            <button
                              key={opt.id}
                              disabled={t2Checked}
                              onClick={() =>
                                setT2Answers((prev) => ({ ...prev, [g.number]: opt.id }))
                              }
                              className={`flex w-full items-center gap-2 rounded-lg border px-3 py-1.5 text-left text-xs transition ${cls}`}
                            >
                              <span className="font-mono font-bold text-amber-300">{opt.id})</span>
                              <span>{opt.text}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>

                <div>
                  {!t2Checked ? (
                    <button
                      onClick={handleCheckT2}
                      className="rounded-xl bg-gradient-to-r from-emerald-400 to-teal-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:brightness-110"
                    >
                      Проверить пропуски Teil 2
                    </button>
                  ) : (
                    <button
                      onClick={resetSB}
                      className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-200"
                    >
                      Пройти заново
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* FORUMSBEITRAG EDITOR */}
      {tab === 'forum' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Topic Picker */}
          <div className="os-window flex max-h-[720px] flex-col space-y-3 rounded-2xl p-3 lg:col-span-4">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-500" />
                <input
                  type="text"
                  value={forumSearch}
                  onChange={(e) => {
                    setForumSearch(e.target.value);
                    setForumIdx(0);
                  }}
                  placeholder="Поиск из 90 тем форума..."
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2 pr-3 pl-8 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
                />
              </div>
              <button
                onClick={() => {
                  const rnd = Math.floor(Math.random() * filteredForums.length);
                  setForumIdx(rnd);
                  setAiResult(null);
                }}
                className="rounded-xl border border-amber-400/40 bg-amber-400/15 p-2 text-amber-300 hover:bg-amber-400/25"
                title="Случайная тема"
              >
                <Shuffle className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
              {filteredForums.map((topic, idx) => (
                <button
                  key={topic.id}
                  onClick={() => {
                    setForumIdx(idx);
                    setAiResult(null);
                    setAiError(null);
                  }}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    idx === forumIdx
                      ? 'border-emerald-400/70 bg-emerald-500/15'
                      : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] text-slate-400">
                    <span className="font-mono">S. {topic.page}</span>
                    {completedSet.has(topic.id) && (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    )}
                  </div>
                  <div className="mt-0.5 text-xs font-bold text-slate-100">{topic.title}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Editor + Checklist */}
          <div className="os-window space-y-4 rounded-2xl p-5 lg:col-span-8">
            {activeForum && (
              <>
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                      <MessageSquareText className="h-4 w-4" />
                      Thema: {activeForum.title}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      PDF S. {activeForum.page}
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-slate-200">{activeForum.prompt}</p>
                </div>

                {/* Checklist of Arguments */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {schreibenDB.checklist.map((c) => (
                    <label
                      key={c.id}
                      className="flex cursor-pointer items-start gap-2 rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 text-xs"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(forumChecks[c.id])}
                        onChange={() =>
                          setForumChecks((prev) => ({ ...prev, [c.id]: !prev[c.id] }))
                        }
                        className="mt-0.5 accent-emerald-400"
                      />
                      <div>
                        <div className="font-semibold text-slate-100">{c.label}</div>
                        <div className="text-[10px] text-slate-400">{c.hint}</div>
                      </div>
                    </label>
                  ))}
                </div>

                {/* Quick Redemittel Pills */}
                <div className="flex flex-wrap gap-1.5">
                  {forumPhrases.slice(0, 8).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        setForumDraft((prev) => (prev.trim() ? `${prev.trim()} ${p.de}` : p.de))
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300 hover:border-emerald-400/50 hover:text-emerald-200"
                      title={p.ru}
                    >
                      <Sparkles className="h-3 w-3 text-emerald-400" />
                      {p.subcategory}
                    </button>
                  ))}
                </div>

                {/* Composer */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="text-slate-400">
                      Ваш пост на корпоративном форуме (выберите ОДИН стиль: только Sie или только ihr!)
                    </span>
                    <span
                      className={`font-mono font-bold ${
                        forumWordCount >= 120 ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      {forumWordCount} / 120+ слов
                    </span>
                  </div>
                  <textarea
                    value={forumDraft}
                    onChange={(e) => setForumDraft(e.target.value)}
                    rows={10}
                    placeholder="Liebe Kolleginnen und Kollegen,&#10;ich habe mitbekommen, dass unsere Firma plant..."
                    className="w-full rounded-2xl border border-slate-700 bg-slate-950/90 p-4 text-sm leading-relaxed text-slate-100 placeholder-slate-600 focus:border-emerald-400 focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onMarkCompleted(activeForum.id, 35)}
                    disabled={forumWordCount < 30}
                    className="rounded-xl bg-emerald-400 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-300 disabled:opacity-40"
                  >
                    Отметить тему пройденной (+35 XP)
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSampleForum((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3.5 py-2.5 text-xs font-bold text-sky-200"
                  >
                    <Eye className="h-4 w-4" />
                    {showSampleForum ? 'Скрыть шаблон' : 'Показать образец из PDF'}
                  </button>
                </div>

                {showSampleForum && schreibenDB.sampleForumsbeitrag && (
                  <div className="rounded-xl border border-sky-500/30 bg-sky-950/30 p-4 text-xs leading-relaxed text-sky-100 whitespace-pre-wrap">
                    <div className="mb-1 font-bold text-sky-300 uppercase">Образец (PDF S. 4):</div>
                    {schreibenDB.sampleForumsbeitrag}
                  </div>
                )}

                <AIFeedbackPanel
                  hasApiKey={Boolean(geminiApiKey)}
                  loading={aiLoading}
                  error={aiError}
                  result={aiResult}
                  onEvaluate={handleEvaluateForum}
                  onOpenSettings={onOpenSettings}
                  disabled={!forumDraft.trim()}
                />
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
