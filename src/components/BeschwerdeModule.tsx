import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  Mail,
  Send,
  Sparkles,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type { GraveyardItem } from '../types/dtb';
import { beschwerdeDB, redemittelDB } from '../lib/db';
import { evaluateWithGemini, type AIEvaluationResult } from '../lib/gemini';
import { AIFeedbackPanel } from './AIFeedbackPanel';

interface BeschwerdeModuleProps {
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
  onEmailSentSound: () => void;
  onOpenSettings: () => void;
}

export const BeschwerdeModule: React.FC<BeschwerdeModuleProps> = ({
  completedIds,
  geminiApiKey,
  geminiModel,
  onRecordAnswer,
  onMarkCompleted,
  onEmailSentSound,
  onOpenSettings,
}) => {
  const [taskIdx, setTaskIdx] = useState(0);
  const [phase, setPhase] = useState<1 | 2>(1);
  const [mcAnswers, setMcAnswers] = useState<Record<string, string>>({});
  const [combo, setCombo] = useState(0);

  // Phase 2 Mail Client State
  const [draft, setDraft] = useState('');
  const [checkedPoints, setCheckedPoints] = useState<Record<number, boolean>>({});
  const [showComplaintClues, setShowComplaintClues] = useState(true);
  const [sent, setSent] = useState(false);
  const [showSample, setShowSample] = useState(false);

  // AI State
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<AIEvaluationResult | null>(null);

  const task = beschwerdeDB[taskIdx];
  const completedSet = new Set(completedIds);
  const beschwerdePhrases = redemittelDB.filter((r) => r.category === 'Beschwerde');

  const selectTask = (idx: number) => {
    setTaskIdx(idx);
    setPhase(1);
    setMcAnswers({});
    setDraft('');
    setCheckedPoints({});
    setSent(false);
    setShowSample(false);
    setAiResult(null);
    setAiError(null);
  };

  const handleAnswerMC = (qKey: string, qIdx: number, optId: string) => {
    if (mcAnswers[qKey]) return;
    const q = task.questions[qIdx];
    const next = { ...mcAnswers, [qKey]: optId };
    setMcAnswers(next);
    const chosen = q.options.find((o) => o.id === optId);
    const hasKey = q.options.some((o) => o.isCorrect);
    if (!hasKey) return;
    const isCorrect = Boolean(chosen?.isCorrect);
    const nextCombo = isCorrect ? combo + 1 : 0;
    setCombo(nextCombo);

    onRecordAnswer({
      correct: isCorrect,
      combo: nextCombo,
      graveyardItem: {
        key: `${task.id}_${qKey}`,
        module: 'beschwerde',
        sourceLabel: `Beschwerde · S. ${task.page} (${task.topic})`,
        question: `${q.number}. ${q.question}`,
        contextSnippet: task.customerComplaint?.text || task.colleagueEmail?.text || '',
        options: q.options,
      },
    });
  };

  const insertPhrase = (de: string) => {
    setDraft((prev) => (prev.trim() ? `${prev.trim()} ${de}` : de));
  };

  const handleSendEmail = () => {
    if (!draft.trim()) return;
    setSent(true);
    onEmailSentSound();
    onMarkCompleted(task.id, 45);
  };

  const handleEvaluateAI = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await evaluateWithGemini({
        apiKey: geminiApiKey,
        model: geminiModel,
        mode: 'beschwerde',
        taskPrompt: `Thema: ${task.topic}\n\nE-Mail vom Vorgesetzten/Kollegen:\n${task.colleagueEmail?.text || ''}\n\nKundenbeschwerde:\n${task.customerComplaint?.text || ''}`,
        requiredPoints: task.colleagueEmail?.underlinedKeyPoints || [],
        userText: draft,
        sampleSolution: task.sampleSolution?.text,
      });
      setAiResult(res);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : String(err));
    } finally {
      setAiLoading(false);
    }
  };

  const wordCount = draft.trim() ? draft.trim().split(/\s+/).length : 0;

  return (
    <div className="animate-pop grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Left Inbox Sidebar */}
      <div className="os-window max-h-[760px] space-y-2 overflow-y-auto rounded-2xl p-3 lg:col-span-3">
        <div className="flex items-center justify-between px-2 pb-1">
          <span className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-amber-300 uppercase">
            <Mail className="h-4 w-4" />
            Входящие ({beschwerdeDB.length})
          </span>
        </div>

        {beschwerdeDB.map((item, idx) => {
          const active = idx === taskIdx;
          const done = completedSet.has(item.id);
          return (
            <button
              key={item.id}
              onClick={() => selectTask(idx)}
              className={`w-full rounded-xl border p-3 text-left transition ${
                active
                  ? 'border-amber-400/70 bg-amber-400/15'
                  : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-[10px] text-slate-400">
                  S. {item.page} · {item.variant || `№${idx + 1}`}
                </span>
                <div className="flex items-center gap-1">
                  {item.hasNewVariant && (
                    <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                      NEW
                    </span>
                  )}
                  {done && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
                </div>
              </div>
              <div className="mt-1 truncate text-xs font-bold text-slate-100">{item.topic}</div>
              <div className="mt-1 flex items-center gap-2 text-[10px] text-slate-400">
                <span>{item.questions.length} MC</span>
                {item.sampleSolution && (
                  <span className="text-sky-300">· Musterlösung ✓</span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Right 2-Phase Quest Area */}
      <div className="os-window space-y-5 rounded-2xl p-5 lg:col-span-9">
        {/* Quest Header + Phase Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-amber-400/15 px-2 py-0.5 font-mono text-xs font-bold text-amber-300">
                PDF S. {task.page}
              </span>
              {task.hasNewVariant && (
                <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-xs font-bold text-emerald-300">
                  Есть новый вариант
                </span>
              )}
            </div>
            <h2 className="mt-1.5 text-lg font-extrabold text-white">{task.topic}</h2>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950 p-1">
            <button
              onClick={() => setPhase(1)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                phase === 1
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Фаза 1: Вопросы 19–20
            </button>
            <button
              onClick={() => setPhase(2)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                phase === 2
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Фаза 2: Ответ клиенту (Mail)
            </button>
          </div>
        </div>

        {/* PHASE 1: Read Emails & Answer MC 19-20 */}
        {phase === 1 && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {task.colleagueEmail && (
                <div className="rounded-2xl border border-amber-500/25 bg-slate-950/75 p-4">
                  <div className="mb-2 flex items-center gap-2 text-xs font-bold text-amber-300">
                    <UserCheck className="h-4 w-4" />
                    Письмо от шефа / коллеги ({task.colleagueEmail.sender || 'Team'})
                  </div>
                  <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-200">
                    {task.colleagueEmail.text}
                  </p>
                </div>
              )}

              {task.customerComplaint && (
                <div className="rounded-2xl border border-rose-500/25 bg-slate-950/75 p-4">
                  <div className="mb-2 flex items-center gap-2 text-xs font-bold text-rose-300">
                    <Mail className="h-4 w-4" />
                    Жалоба клиента ({task.customerComplaint.sender || 'Kunde'})
                  </div>
                  <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-200">
                    {task.customerComplaint.text}
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-3.5">
              {task.questions.map((q, qIdx) => {
                const qKey = `bq_${q.number}_${qIdx}`;
                const chosen = mcAnswers[qKey];
                const hasCorrectKey = q.options.some((o) => o.isCorrect);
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
                        if (chosen && hasCorrectKey) {
                          if (opt.isCorrect)
                            cls = 'border-emerald-500 bg-emerald-500/15 text-emerald-100';
                          else if (isPicked)
                            cls = 'border-rose-500 bg-rose-500/15 text-rose-100';
                          else cls = 'border-slate-800 bg-slate-950/30 text-slate-500';
                        } else if (chosen && isPicked) {
                          cls = 'border-sky-500 bg-sky-500/15 text-sky-100';
                        }
                        return (
                          <button
                            key={opt.id}
                            disabled={Boolean(chosen)}
                            onClick={() => handleAnswerMC(qKey, qIdx, opt.id)}
                            className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${cls}`}
                          >
                            <span>
                              <span className="mr-2 font-mono font-bold text-amber-300">
                                {opt.id})
                              </span>
                              {opt.text || '(в PDF пусто)'}
                            </span>
                            {chosen && hasCorrectKey && opt.isCorrect && (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                            )}
                            {chosen && hasCorrectKey && isPicked && !opt.isCorrect && (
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

            <div className="flex justify-end">
              <button
                onClick={() => setPhase(2)}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:brightness-110"
              >
                Перейти к ответу клиенту (Фаза 2)
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* PHASE 2: Firma-OS Mail Client + Boss Key Points + Redemittel + Musterlösung + AI */}
        {phase === 2 && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
              {/* Left Reference Pane: Boss Key Points + Customer Complaint + Redemittel */}
              <div className="space-y-4 xl:col-span-5">
                {/* Boss Checklist from PDF Underlines */}
                <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-300 uppercase">
                      Требования шефа (подчёркнуто в PDF)
                    </span>
                  </div>
                  {task.colleagueEmail?.underlinedKeyPoints &&
                  task.colleagueEmail.underlinedKeyPoints.length > 0 ? (
                    <div className="space-y-1.5">
                      {task.colleagueEmail.underlinedKeyPoints.map((pt, i) => (
                        <label
                          key={i}
                          className="flex cursor-pointer items-start gap-2 rounded-lg bg-slate-950/70 px-2.5 py-2 text-xs text-slate-200"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(checkedPoints[i])}
                            onChange={() =>
                              setCheckedPoints((prev) => ({ ...prev, [i]: !prev[i] }))
                            }
                            className="mt-0.5 accent-amber-400"
                          />
                          <span className={checkedPoints[i] ? 'text-slate-500 line-through' : ''}>
                            {pt}
                          </span>
                        </label>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs leading-relaxed text-slate-300 whitespace-pre-wrap">
                      {task.colleagueEmail?.text}
                    </p>
                  )}
                </div>

                {/* Customer Complaint Reference */}
                {task.customerComplaint && (
                  <div className="rounded-2xl border border-slate-800 bg-slate-950/75 p-4">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-bold text-rose-300">
                        Жалоба: {task.customerComplaint.sender || 'Kunde'}
                      </span>
                      {task.customerComplaint.underlinedKeyPoints &&
                        task.customerComplaint.underlinedKeyPoints.length > 0 && (
                          <button
                            onClick={() => setShowComplaintClues((v) => !v)}
                            className="text-[11px] text-sky-300 hover:underline"
                          >
                            {showComplaintClues ? 'Скрыть ключи' : 'Показать ключи'}
                          </button>
                        )}
                    </div>
                    <p className="max-h-40 overflow-y-auto whitespace-pre-wrap text-xs leading-relaxed text-slate-300">
                      {task.customerComplaint.text}
                    </p>
                    {showComplaintClues &&
                      task.customerComplaint.underlinedKeyPoints &&
                      task.customerComplaint.underlinedKeyPoints.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-1 border-t border-slate-800 pt-2">
                          {task.customerComplaint.underlinedKeyPoints.map((pt, i) => (
                            <span
                              key={i}
                              className="rounded bg-rose-500/15 px-2 py-0.5 text-[10px] text-rose-200"
                            >
                              {pt}
                            </span>
                          ))}
                        </div>
                      )}
                  </div>
                )}

                {/* Clickable Redemittel Inserter */}
                <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-sky-300">
                    <Sparkles className="h-3.5 w-3.5" />
                    Кликабельные Redemittel (вставить в письмо)
                  </div>
                  <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                    {beschwerdePhrases.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => insertPhrase(p.de)}
                        className="w-full rounded-lg border border-slate-800 bg-slate-950/80 px-2.5 py-1.5 text-left text-[11px] text-slate-200 transition hover:border-sky-400/50 hover:text-sky-200"
                        title={p.ru}
                      >
                        <span className="font-semibold text-amber-300/90">[{p.subcategory}]</span>{' '}
                        {p.de}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right Mail Composer Pane */}
              <div className="flex flex-col space-y-3 rounded-2xl border border-slate-700/80 bg-slate-950/85 p-4 xl:col-span-7">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                    <span className="ml-2 font-mono text-xs text-slate-300">
                      Firma-Mail · Neue Antwort
                    </span>
                  </div>
                  <span
                    className={`font-mono text-xs font-bold ${
                      wordCount >= 80 ? 'text-emerald-400' : 'text-amber-300'
                    }`}
                  >
                    {wordCount} слов
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-1.5 border-b border-slate-800/80 pb-2.5 text-xs text-slate-400">
                  <div>
                    <span className="font-semibold text-slate-500">An: </span>
                    <span className="text-slate-200">
                      {task.customerComplaint?.sender || 'Kunde'}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-500">Betreff: </span>
                    <span className="text-slate-200">Re: Ihre Beschwerde — {task.topic}</span>
                  </div>
                </div>

                <textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  rows={13}
                  placeholder={`Sehr geehrte(r) ${task.customerComplaint?.sender || 'Frau/Herr ...'},\n\nvielen Dank für Ihre Nachricht...`}
                  className="w-full flex-1 resize-y rounded-xl border border-slate-800 bg-[#0b101b] p-3.5 text-sm leading-relaxed text-slate-100 placeholder-slate-600 focus:border-amber-400 focus:outline-none"
                />

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSendEmail}
                      disabled={!draft.trim()}
                      className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-500 px-4 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:brightness-110 disabled:opacity-40"
                    >
                      <Send className="h-4 w-4" />
                      {sent ? 'Отправлено (+45 XP)' : 'Отправить ответ клиенту'}
                    </button>

                    {task.sampleSolution && (
                      <button
                        type="button"
                        onClick={() => setShowSample((v) => !v)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3.5 py-2.5 text-xs font-bold text-sky-200 hover:bg-sky-500/20"
                      >
                        <Eye className="h-4 w-4" />
                        {showSample ? 'Скрыть Musterlösung' : 'Сравнить с Musterlösung'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Musterlösung Comparison */}
                {showSample && task.sampleSolution && (
                  <div className="animate-pop rounded-xl border border-sky-500/35 bg-sky-950/30 p-4">
                    <div className="mb-2 text-xs font-bold tracking-wider text-sky-300 uppercase">
                      Оригинальная Musterlösung из PDF (S. {task.page})
                    </div>
                    <p className="whitespace-pre-wrap text-xs leading-relaxed text-sky-100">
                      {task.sampleSolution.text}
                    </p>
                  </div>
                )}

                {/* Gemini AI Examiner */}
                <div className="border-t border-slate-800 pt-3">
                  <AIFeedbackPanel
                    hasApiKey={Boolean(geminiApiKey)}
                    loading={aiLoading}
                    error={aiError}
                    result={aiResult}
                    onEvaluate={handleEvaluateAI}
                    onOpenSettings={onOpenSettings}
                    disabled={!draft.trim()}
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
