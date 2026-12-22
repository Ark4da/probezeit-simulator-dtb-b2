import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Headphones,
  PhoneCall,
  Play,
  RotateCcw,
  Square,
  Upload,
  Volume2,
  XCircle,
} from 'lucide-react';
import type { ExamQuestion, GraveyardItem } from '../types/dtb';
import { hoerenDB } from '../lib/db';

interface HoerenModuleProps {
  completedIds: string[];
  defaultRate: number;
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

type HoerenTab = 'teil1' | 'teil2' | 'teil3' | 'teil4' | 'telefonnotiz';

export const HoerenModule: React.FC<HoerenModuleProps> = ({
  completedIds,
  defaultRate,
  onRecordAnswer,
  onMarkCompleted,
}) => {
  const [tab, setTab] = useState<HoerenTab>('teil1');
  const [variantIdx, setVariantIdx] = useState(0);
  const [notizSubIdx, setNotizSubIdx] = useState(0);

  // Audio controls (TTS + optional local MP3)
  const [rate, setRate] = useState<number>(defaultRate || 1.0);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [showTranscript, setShowTranscript] = useState(false);
  const [localAudioUrl, setLocalAudioUrl] = useState<string | null>(null);
  const [localAudioName, setLocalAudioName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Answers state
  const [mcAnswers, setMcAnswers] = useState<Record<string, string>>({});
  const [t2Answers, setT2Answers] = useState<Record<number, string>>({});
  const [t2Checked, setT2Checked] = useState(false);
  const [combo, setCombo] = useState(0);

  // Telefonnotiz Form State
  const [notizCategory, setNotizCategory] = useState<string>('Beschwerde');
  const [notizName, setNotizName] = useState('');
  const [notizPhone, setNotizPhone] = useState('');
  const [notizInfo, setNotizInfo] = useState('');
  const [notizTodo, setNotizTodo] = useState('');
  const [notizChecked, setNotizChecked] = useState(false);

  const completedSet = new Set(completedIds);

  const stopSpeech = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingId(null);
  };

  useEffect(() => {
    return () => {
      stopSpeech();
      if (localAudioUrl) URL.revokeObjectURL(localAudioUrl);
    };
  }, [localAudioUrl]);

  const speakText = (id: string, text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speakingId === id) {
      stopSpeech();
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'de-DE';
    utter.rate = rate;
    const voices = window.speechSynthesis.getVoices();
    const deVoice =
      voices.find((v) => v.lang.toLowerCase().startsWith('de-de')) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('de'));
    if (deVoice) utter.voice = deVoice;
    utter.onend = () => setSpeakingId(null);
    utter.onerror = () => setSpeakingId(null);
    setSpeakingId(id);
    window.speechSynthesis.speak(utter);
  };

  const resetLocal = () => {
    stopSpeech();
    setMcAnswers({});
    setT2Answers({});
    setT2Checked(false);
    setNotizName('');
    setNotizPhone('');
    setNotizInfo('');
    setNotizTodo('');
    setNotizChecked(false);
  };

  const handleLocalMp3 = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (localAudioUrl) URL.revokeObjectURL(localAudioUrl);
    setLocalAudioUrl(URL.createObjectURL(file));
    setLocalAudioName(file.name);
  };

  const handleAnswerMC = (
    variantId: string,
    sourceLabel: string,
    transcript: string,
    q: ExamQuestion,
    qKey: string,
    optId: string,
    totalQs: number
  ) => {
    if (mcAnswers[qKey]) return;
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
        key: `${variantId}_${qKey}`,
        module: 'hoeren',
        sourceLabel,
        question: `${q.number}. ${q.question}`,
        contextSnippet: transcript.slice(0, 750),
        options: q.options,
      },
    });

    if (Object.keys(next).length >= totalQs) {
      onMarkCompleted(variantId, 30);
    }
  };

  const list =
    tab === 'teil1'
      ? hoerenDB.teil1
      : tab === 'teil2'
        ? hoerenDB.teil2
        : tab === 'teil3'
          ? hoerenDB.teil3
          : tab === 'teil4'
            ? hoerenDB.teil4
            : hoerenDB.telefonnotiz;

  const safeIdx = Math.min(variantIdx, Math.max(0, list.length - 1));
  const activeT1 = tab === 'teil1' ? hoerenDB.teil1[safeIdx] : null;
  const activeT2 = tab === 'teil2' ? hoerenDB.teil2[safeIdx] : null;
  const activeT3 = tab === 'teil3' ? hoerenDB.teil3[safeIdx] : null;
  const activeT4 = tab === 'teil4' ? hoerenDB.teil4[safeIdx] : null;
  const activeNotiz = tab === 'telefonnotiz' ? hoerenDB.telefonnotiz[safeIdx] : null;
  const activeNotizVar = activeNotiz
    ? activeNotiz.variants[Math.min(notizSubIdx, activeNotiz.variants.length - 1)]
    : null;

  const handleCheckT2 = () => {
    if (!activeT2) return;
    setT2Checked(true);
    let localCombo = combo;
    activeT2.dialogues.forEach((d) => {
      const chosen = t2Answers[d.number];
      const isCorrect = Boolean(chosen && chosen === d.correctOption);
      localCombo = isCorrect ? localCombo + 1 : 0;
      onRecordAnswer({
        correct: isCorrect,
        combo: localCombo,
        graveyardItem: {
          key: `${activeT2.id}_d${d.number}`,
          module: 'hoeren',
          sourceLabel: `Hören Teil 2 · S. ${activeT2.pages[0]} (Nr. ${d.number})`,
          question: `Какое утверждение подходит к диалогу Nummer ${d.number}?`,
          contextSnippet: d.transcript.slice(0, 750),
          options: activeT2.options.map((o) => ({
            id: o.id,
            text: o.text,
            isCorrect: o.id === d.correctOption,
          })),
        },
      });
    });
    setCombo(localCombo);
    onMarkCompleted(activeT2.id, 30);
  };

  return (
    <div className="animate-pop space-y-4">
      {/* Top Bar: Tabs + Speed + Local MP3 + Transcript Toggle */}
      <div className="os-window flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Headphones className="h-5 w-5 text-violet-400" />
          <h2 className="mr-2 text-base font-bold text-white">Hören & Telefonnotiz</h2>
          {(
            [
              ['teil1', `Teil 1 (${hoerenDB.teil1.length})`],
              ['teil2', `Teil 2 (${hoerenDB.teil2.length})`],
              ['teil3', `Teil 3 (${hoerenDB.teil3.length})`],
              ['teil4', `Teil 4 (${hoerenDB.teil4.length})`],
              ['telefonnotiz', `Telefonnotiz (${hoerenDB.telefonnotiz.length})`],
            ] as [HoerenTab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => {
                setTab(id);
                setVariantIdx(0);
                setNotizSubIdx(0);
                resetLocal();
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                tab === id
                  ? 'bg-violet-500 text-white shadow-md shadow-violet-500/25'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Speed selector */}
          <div className="flex items-center rounded-xl border border-slate-700 bg-slate-950 p-0.5 text-xs">
            {[0.85, 1.0, 1.15].map((r) => (
              <button
                key={r}
                onClick={() => setRate(r)}
                className={`rounded-lg px-2 py-1 font-mono font-bold transition ${
                  rate === r ? 'bg-violet-500 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {r}x
              </button>
            ))}
          </div>

          <button
            onClick={() => setShowTranscript((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              showTranscript
                ? 'border-sky-400 bg-sky-500/15 text-sky-200'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-sky-400/50'
            }`}
          >
            {showTranscript ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {showTranscript ? 'Скрыть текст' : 'Транскрипт'}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            onChange={handleLocalMp3}
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:border-amber-400/50"
            title="Загрузить локальный MP3 файл экзамена"
          >
            <Upload className="h-3.5 w-3.5 text-amber-300" />
            Свой MP3
          </button>
        </div>
      </div>

      {localAudioUrl && (
        <div className="os-window flex flex-wrap items-center justify-between gap-3 rounded-2xl border-amber-500/30 px-4 py-2.5">
          <span className="font-mono text-xs text-amber-200">
            Локальный MP3: {localAudioName}
          </span>
          <audio controls src={localAudioUrl} className="h-8 max-w-md flex-1" />
        </div>
      )}

      {/* Main Layout */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left Sidebar: Variants */}
        <div className="os-window max-h-[680px] space-y-2 overflow-y-auto rounded-2xl p-3 lg:col-span-3">
          {list.map((item, idx) => {
            const done = completedSet.has(item.id);
            const hasNew = 'hasNewVariant' in item ? item.hasNewVariant : item.isNewVariant;
            const pageLabel =
              'pages' in item ? `S. ${item.pages[0]}–${item.pages[1]}` : `S. ${item.page}`;
            const label =
              'topic' in item && item.topic
                ? item.topic
                : 'variant' in item && item.variant
                  ? item.variant
                  : item.header;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setVariantIdx(idx);
                  setNotizSubIdx(0);
                  resetLocal();
                }}
                className={`w-full rounded-xl border p-3 text-left transition ${
                  idx === safeIdx
                    ? 'border-violet-400/70 bg-violet-500/15'
                    : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-mono text-slate-400">{pageLabel}</span>
                  <div className="flex items-center gap-1">
                    {hasNew && (
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-bold text-emerald-300">
                        NEW
                      </span>
                    )}
                    {done && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
                  </div>
                </div>
                <div className="mt-1 truncate text-xs font-bold text-slate-100">{label}</div>
              </button>
            );
          })}
        </div>

        {/* Right Canvas */}
        <div className="os-window space-y-5 rounded-2xl p-5 lg:col-span-9">
          {/* TEIL 1 */}
          {activeT1 && (
            <div className="space-y-5">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div>
                  <span className="font-mono text-xs text-violet-300">
                    PDF S. {activeT1.pages[0]}–{activeT1.pages[1]}
                  </span>
                  <h3 className="text-lg font-bold text-white">{activeT1.header}</h3>
                </div>
                <button
                  onClick={resetLocal}
                  className="rounded-xl border border-slate-700 bg-slate-900 p-2 text-slate-300"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              </div>

              {activeT1.dialogues.map((dlg, dIdx) => {
                const spId = `${activeT1.id}_d${dIdx}`;
                const totalQs = activeT1.dialogues.reduce((a, b) => a + b.questions.length, 0);
                return (
                  <div
                    key={spId}
                    className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/50 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-amber-300">
                        {dlg.label}
                      </span>
                      <button
                        onClick={() => speakText(spId, dlg.transcript)}
                        className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                          speakingId === spId
                            ? 'bg-rose-500 text-white'
                            : 'bg-violet-500 text-white hover:bg-violet-400'
                        }`}
                      >
                        {speakingId === spId ? (
                          <>
                            <Square className="h-3.5 w-3.5 fill-white" /> Стоп
                          </>
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5 fill-white" /> Слушать (de-DE · {rate}x)
                          </>
                        )}
                      </button>
                    </div>

                    {showTranscript && (
                      <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 text-xs leading-relaxed text-slate-300 whitespace-pre-wrap">
                        {dlg.transcript}
                      </div>
                    )}

                    <div className="space-y-3">
                      {dlg.questions.map((q, qIdx) => {
                        const qKey = `d${dIdx}_q${q.number}_${qIdx}`;
                        const chosen = mcAnswers[qKey];
                        return (
                          <div key={qKey} className="rounded-xl bg-slate-950/60 p-3.5">
                            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm font-bold text-white">
                              <span>
                                <span className="mr-1.5 font-mono text-amber-300">{q.number}.</span>
                                {q.question}
                              </span>
                              {q.variantLabel && (
                                <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] text-emerald-300">
                                  {q.variantLabel}
                                </span>
                              )}
                            </div>
                            <div
                              className={
                                q.type === 'richtig_falsch'
                                  ? 'grid grid-cols-2 gap-2'
                                  : 'space-y-1.5'
                              }
                            >
                              {q.options.map((opt) => {
                                const isPicked = chosen === opt.id;
                                let cls =
                                  'border-slate-700 bg-slate-900 text-slate-200 hover:border-violet-400/60';
                                if (chosen) {
                                  if (opt.isCorrect)
                                    cls = 'border-emerald-500 bg-emerald-500/15 text-emerald-100';
                                  else if (isPicked)
                                    cls = 'border-rose-500 bg-rose-500/15 text-rose-100';
                                  else cls = 'border-slate-800 bg-slate-950/40 text-slate-500';
                                }
                                return (
                                  <button
                                    key={opt.id}
                                    disabled={Boolean(chosen)}
                                    onClick={() =>
                                      handleAnswerMC(
                                        activeT1.id,
                                        `Hören Teil 1 · S. ${activeT1.pages[0]} (${dlg.label})`,
                                        dlg.transcript,
                                        q,
                                        qKey,
                                        opt.id,
                                        totalQs
                                      )
                                    }
                                    className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition ${cls}`}
                                  >
                                    <span>
                                      {q.type === 'multiple_choice' && (
                                        <span className="mr-1.5 font-mono font-bold text-amber-300">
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
                );
              })}
            </div>
          )}

          {/* TEIL 2 */}
          {activeT2 && (
            <div className="space-y-5">
              <div className="border-b border-slate-800 pb-3">
                <span className="font-mono text-xs text-violet-300">
                  PDF S. {activeT2.pages[0]}–{activeT2.pages[1]}
                </span>
                <h3 className="text-lg font-bold text-white">{activeT2.header}</h3>
              </div>

              {/* Statements a-f */}
              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {activeT2.options.map((opt) => (
                  <div
                    key={opt.id}
                    className="rounded-xl border border-slate-800 bg-slate-950/75 p-3 text-xs text-slate-200"
                  >
                    <span className="mr-1.5 rounded bg-violet-500/20 px-1.5 py-0.5 font-mono font-bold text-violet-300 uppercase">
                      {opt.id}
                    </span>
                    {opt.text}
                  </div>
                ))}
              </div>

              {/* 4 Dialogues */}
              <div className="space-y-3">
                {activeT2.dialogues.map((d) => {
                  const spId = `${activeT2.id}_d${d.number}`;
                  const val = t2Answers[d.number] || '';
                  const isCorrect = t2Checked && val === d.correctOption;
                  const isWrong = t2Checked && val !== d.correctOption;
                  return (
                    <div
                      key={spId}
                      className={`space-y-2.5 rounded-2xl border p-4 ${
                        isCorrect
                          ? 'border-emerald-500/60 bg-emerald-500/10'
                          : isWrong
                            ? 'border-rose-500/60 bg-rose-500/10'
                            : 'border-slate-800 bg-slate-900/60'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono text-sm font-bold text-amber-300">
                            Nummer {d.number}
                          </span>
                          <button
                            onClick={() => speakText(spId, d.transcript)}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-bold ${
                              speakingId === spId
                                ? 'bg-rose-500 text-white'
                                : 'bg-violet-500 text-white hover:bg-violet-400'
                            }`}
                          >
                            {speakingId === spId ? (
                              <Square className="h-3 w-3 fill-white" />
                            ) : (
                              <Play className="h-3 w-3 fill-white" />
                            )}
                            {speakingId === spId ? 'Стоп' : 'Слушать'}
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <select
                            value={val}
                            disabled={t2Checked}
                            onChange={(e) =>
                              setT2Answers((prev) => ({ ...prev, [d.number]: e.target.value }))
                            }
                            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1 font-mono text-xs font-bold text-amber-300"
                          >
                            <option value="">—</option>
                            {activeT2.options.map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.id.toUpperCase()}
                              </option>
                            ))}
                          </select>
                          {t2Checked && (
                            <span
                              className={`font-mono text-xs font-bold ${
                                isCorrect ? 'text-emerald-400' : 'text-rose-300'
                              }`}
                            >
                              {isCorrect ? '✓' : `→ ${d.correctOption?.toUpperCase()}`}
                            </span>
                          )}
                        </div>
                      </div>

                      {showTranscript && (
                        <div className="max-h-44 overflow-y-auto rounded-xl bg-slate-950/80 p-3 text-xs leading-relaxed text-slate-300 whitespace-pre-wrap">
                          {d.transcript}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div>
                {!t2Checked ? (
                  <button
                    onClick={handleCheckT2}
                    className="rounded-xl bg-violet-500 px-5 py-2.5 text-sm font-bold text-white hover:bg-violet-400"
                  >
                    Проверить Teil 2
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
            </div>
          )}

          {/* TEIL 3 */}
          {activeT3 && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
                <div>
                  <span className="font-mono text-xs text-violet-300">
                    PDF S. {activeT3.pages[0]}–{activeT3.pages[1]}
                  </span>
                  <h3 className="text-lg font-bold text-white">{activeT3.topic}</h3>
                </div>
                <button
                  onClick={() => speakText(activeT3.id, activeT3.transcript)}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold ${
                    speakingId === activeT3.id
                      ? 'bg-rose-500 text-white'
                      : 'bg-violet-500 text-white hover:bg-violet-400'
                  }`}
                >
                  {speakingId === activeT3.id ? (
                    <>
                      <Square className="h-3.5 w-3.5 fill-white" /> Стоп
                    </>
                  ) : (
                    <>
                      <Volume2 className="h-4 w-4" /> Воспроизвести встречу (de-DE · {rate}x)
                    </>
                  )}
                </button>
              </div>

              {showTranscript && (
                <div className="max-h-72 overflow-y-auto rounded-2xl border border-slate-800 bg-slate-950/80 p-4 text-xs leading-relaxed text-slate-300 whitespace-pre-wrap">
                  {activeT3.transcript}
                </div>
              )}

              <div className="space-y-3">
                {activeT3.questions.map((q, qIdx) => {
                  const qKey = `t3_q${q.number}_${qIdx}`;
                  const chosen = mcAnswers[qKey];
                  const hasKey = q.options.some((o) => o.isCorrect);
                  return (
                    <div
                      key={qKey}
                      className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4"
                    >
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-sm font-bold text-white">
                        <span>
                          <span className="mr-1.5 font-mono text-amber-300">{q.number}.</span>
                          {q.question}
                        </span>
                        {q.variantLabel && (
                          <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] text-emerald-300">
                            {q.variantLabel}
                          </span>
                        )}
                      </div>
                      <div className="space-y-1.5">
                        {q.options.map((opt) => {
                          const isPicked = chosen === opt.id;
                          let cls =
                            'border-slate-700 bg-slate-950/70 text-slate-200 hover:border-violet-400/60';
                          if (chosen && hasKey) {
                            if (opt.isCorrect)
                              cls = 'border-emerald-500 bg-emerald-500/15 text-emerald-100';
                            else if (isPicked)
                              cls = 'border-rose-500 bg-rose-500/15 text-rose-100';
                            else cls = 'border-slate-800 bg-slate-950/40 text-slate-500';
                          }
                          return (
                            <button
                              key={opt.id}
                              disabled={Boolean(chosen)}
                              onClick={() =>
                                handleAnswerMC(
                                  activeT3.id,
                                  `Hören Teil 3 · S. ${activeT3.pages[0]} (${activeT3.topic})`,
                                  activeT3.transcript,
                                  q,
                                  qKey,
                                  opt.id,
                                  activeT3.questions.length
                                )
                              }
                              className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-left text-xs transition ${cls}`}
                            >
                              <span>
                                <span className="mr-1.5 font-mono font-bold text-amber-300">
                                  {opt.id})
                                </span>
                                {opt.text}
                              </span>
                              {chosen && hasKey && opt.isCorrect && (
                                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                              )}
                              {chosen && hasKey && isPicked && !opt.isCorrect && (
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

          {/* TEIL 4 */}
          {activeT4 && (
            <div className="space-y-4">
              <div className="border-b border-slate-800 pb-3">
                <span className="font-mono text-xs text-violet-300">
                  PDF S. {activeT4.pages[0]}–{activeT4.pages[1]}
                </span>
                <h3 className="text-lg font-bold text-white">{activeT4.header}</h3>
              </div>

              {activeT4.messages.map((m, mIdx) => {
                const spId = `${activeT4.id}_m${mIdx}`;
                const totalQs = activeT4.messages.reduce((a, b) => a + b.questions.length, 0);
                return (
                  <div
                    key={spId}
                    className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-amber-300">{m.label}</span>
                      {m.transcript && (
                        <button
                          onClick={() => speakText(spId, m.transcript)}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
                            speakingId === spId
                              ? 'bg-rose-500 text-white'
                              : 'bg-violet-500 text-white hover:bg-violet-400'
                          }`}
                        >
                          {speakingId === spId ? (
                            <Square className="h-3 w-3 fill-white" />
                          ) : (
                            <Play className="h-3 w-3 fill-white" />
                          )}
                          {speakingId === spId ? 'Стоп' : `Автоответчик (${rate}x)`}
                        </button>
                      )}
                    </div>

                    {showTranscript && m.transcript && (
                      <div className="rounded-xl bg-slate-950/80 p-3 text-xs leading-relaxed text-slate-300">
                        {m.transcript}
                      </div>
                    )}

                    {m.questions.map((q, qIdx) => {
                      const qKey = `m${mIdx}_q${q.number}_${qIdx}`;
                      const chosen = mcAnswers[qKey];
                      return (
                        <div key={qKey} className="space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-bold text-white">
                            <span>
                              <span className="mr-1.5 font-mono text-amber-300">{q.number}.</span>
                              {q.question}
                            </span>
                            {q.variantLabel && (
                              <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] text-emerald-300">
                                {q.variantLabel}
                              </span>
                            )}
                          </div>
                          {q.options.map((opt) => {
                            const isPicked = chosen === opt.id;
                            let cls =
                              'border-slate-700 bg-slate-950/70 text-slate-200 hover:border-violet-400/60';
                            if (chosen) {
                              if (opt.isCorrect)
                                cls = 'border-emerald-500 bg-emerald-500/15 text-emerald-100';
                              else if (isPicked)
                                cls = 'border-rose-500 bg-rose-500/15 text-rose-100';
                              else cls = 'border-slate-800 bg-slate-950/40 text-slate-500';
                            }
                            return (
                              <button
                                key={opt.id}
                                disabled={Boolean(chosen)}
                                onClick={() =>
                                  handleAnswerMC(
                                    activeT4.id,
                                    `Hören Teil 4 · S. ${activeT4.pages[0]} (${m.label})`,
                                    m.transcript,
                                    q,
                                    qKey,
                                    opt.id,
                                    totalQs
                                  )
                                }
                                className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${cls}`}
                              >
                                <span>
                                  <span className="mr-1.5 font-mono font-bold text-amber-300">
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
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}

          {/* TELEFONNOTIZ (Hören und Schreiben) */}
          {activeNotiz && activeNotizVar && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <PhoneCall className="h-4 w-4 text-cyan-400" />
                    <span className="font-mono text-xs text-cyan-300">
                      Hören und Schreiben · PDF S. {activeNotiz.page}
                    </span>
                  </div>
                  <h3 className="mt-1 text-lg font-bold text-white">{activeNotiz.topic}</h3>
                </div>

                {/* Sub-variant switcher */}
                {activeNotiz.variants.length > 1 && (
                  <div className="flex flex-wrap gap-1.5">
                    {activeNotiz.variants.map((v, vIdx) => (
                      <button
                        key={vIdx}
                        onClick={() => {
                          setNotizSubIdx(vIdx);
                          resetLocal();
                        }}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                          vIdx === notizSubIdx
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                            : 'border-slate-700 bg-slate-900 text-slate-300'
                        }`}
                      >
                        {v.variantLabel || `Вариант ${vIdx + 1}`}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Audio Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-500/25 bg-cyan-500/5 p-4">
                <div className="text-xs text-slate-300">
                  Прослушайте сообщение на автоответчике (на экзамене проигрывается 1 раз!) и
                  заполните бланк <strong>Telefonnotiz</strong>:
                </div>
                <button
                  onClick={() => speakText(`${activeNotiz.id}_${notizSubIdx}`, activeNotizVar.transcript)}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold ${
                    speakingId === `${activeNotiz.id}_${notizSubIdx}`
                      ? 'bg-rose-500 text-white'
                      : 'bg-cyan-400 text-slate-950 hover:bg-cyan-300'
                  }`}
                >
                  {speakingId === `${activeNotiz.id}_${notizSubIdx}` ? (
                    <>
                      <Square className="h-3.5 w-3.5 fill-white" /> Стоп
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5 fill-slate-950" /> Прослушать звонок ({rate}x)
                    </>
                  )}
                </button>
              </div>

              {showTranscript && (
                <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-4 text-xs leading-relaxed text-slate-300">
                  {activeNotizVar.transcript}
                </div>
              )}

              {/* Interactive Telefonnotiz Form */}
              <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-700/80 bg-slate-950/80 p-5 md:grid-cols-2">
                <div className="md:col-span-2">
                  <label className="mb-1.5 block text-xs font-bold text-slate-400 uppercase">
                    1. Grund / Kategorie (Teil 1 MC):
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {['Angebot', 'Beschwerde', 'Buchung', 'Anfrage'].map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setNotizCategory(cat)}
                        className={`rounded-xl border px-3.5 py-1.5 text-xs font-bold transition ${
                          notizCategory === cat
                            ? 'border-cyan-400 bg-cyan-400/20 text-cyan-200'
                            : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-400">Name</label>
                  <input
                    value={notizName}
                    onChange={(e) => setNotizName(e.target.value)}
                    placeholder="z. B. Schmitt / Meyer..."
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-400">
                    Telefonnummer
                  </label>
                  <input
                    value={notizPhone}
                    onChange={(e) => setNotizPhone(e.target.value)}
                    placeholder="0171 ..."
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-400">
                    Weitere Informationen (Stichpunkte)
                  </label>
                  <textarea
                    value={notizInfo}
                    onChange={(e) => setNotizInfo(e.target.value)}
                    rows={4}
                    placeholder="• Preis / Mengen / Farben / Termin..."
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 p-3 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-400">
                    Zu erledigen
                  </label>
                  <input
                    value={notizTodo}
                    onChange={(e) => setNotizTodo(e.target.value)}
                    placeholder="Zurückrufen und ..."
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3 md:col-span-2">
                  <button
                    type="button"
                    onClick={() => {
                      setNotizChecked(true);
                      onMarkCompleted(activeNotiz.id, 30);
                    }}
                    className="rounded-xl bg-gradient-to-r from-cyan-400 to-sky-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:brightness-110"
                  >
                    Сверить с эталоном из PDF (+30 XP)
                  </button>
                  <button
                    type="button"
                    onClick={resetLocal}
                    className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs text-slate-300"
                  >
                    Очистить бланк
                  </button>
                </div>
              </div>

              {/* Solution Comparison */}
              {notizChecked && (
                <div className="animate-pop space-y-2 rounded-2xl border border-emerald-500/35 bg-emerald-950/25 p-5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold tracking-wider text-emerald-300 uppercase">
                      Эталонная Telefonnotiz из PDF
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 font-bold ${
                        notizCategory.toLowerCase() ===
                        activeNotizVar.solution.category.toLowerCase()
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      Категория: {activeNotizVar.solution.category}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 pt-2 text-slate-200 sm:grid-cols-2">
                    <div>
                      <span className="text-slate-400">Name: </span>
                      <strong className="text-white">{activeNotizVar.solution.name || '—'}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400">Telefon: </span>
                      <strong className="font-mono text-white">
                        {activeNotizVar.solution.phone || '—'}
                      </strong>
                    </div>
                  </div>
                  <div className="pt-1">
                    <span className="text-slate-400">Weitere Informationen:</span>
                    <ul className="mt-1 list-disc space-y-1 pl-4 text-emerald-100">
                      {activeNotizVar.solution.weitereInformationen.map((b, i) => (
                        <li key={i}>{b}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="pt-1">
                    <span className="text-slate-400">Zu erledigen: </span>
                    <strong className="text-amber-200">
                      {activeNotizVar.solution.zuErledigen || '—'}
                    </strong>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
