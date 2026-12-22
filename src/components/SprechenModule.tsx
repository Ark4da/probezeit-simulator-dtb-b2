import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  Mic,
  MicOff,
  RotateCcw,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import { redemittelDB, sprechenDB } from '../lib/db';
import { evaluateWithGemini, type AIEvaluationResult } from '../lib/gemini';
import { AIFeedbackPanel } from './AIFeedbackPanel';

interface SprechenModuleProps {
  geminiApiKey: string;
  geminiModel: string;
  onMarkCompleted: (id: string, xpBonus?: number) => void;
  onTickSound: () => void;
  onOpenSettings: () => void;
}

type SprechenPart = 'teil1' | 'teil2' | 'teil3';

interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: { transcript: string };
    };
  };
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}

export const SprechenModule: React.FC<SprechenModuleProps> = ({
  geminiApiKey,
  geminiModel,
  onMarkCompleted,
  onTickSound,
  onOpenSettings,
}) => {
  const [part, setPart] = useState<SprechenPart>('teil1');
  const [idx, setIdx] = useState(0);
  const [showRuHint, setShowRuHint] = useState(false);

  // Instant exam countdown timer (NO prep time!)
  const [secondsLeft, setSecondsLeft] = useState<number>(sprechenDB.teil1.durationSeconds);
  const [timerRunning, setTimerRunning] = useState(false);

  // Speech-to-Text (Web Speech API de-DE)
  const [transcript, setTranscript] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  // Self-evaluation + AI
  const [selfChecks, setSelfChecks] = useState<Record<string, boolean>>({});
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<AIEvaluationResult | null>(null);

  const sprechenPhrases = redemittelDB.filter(
    (p) => p.category === 'Sprechen' || p.subcategory.includes('Pro') || p.subcategory.includes('Contra')
  );

  const durationForPart = (p: SprechenPart) =>
    p === 'teil1'
      ? sprechenDB.teil1.durationSeconds
      : p === 'teil2'
        ? sprechenDB.teil2.durationSeconds
        : sprechenDB.teil3.durationSeconds;

  useEffect(() => {
    if (!timerRunning) return;
    const t = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          setTimerRunning(false);
          return 0;
        }
        if (s <= 11) onTickSound();
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [timerRunning, onTickSound]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const stopRecording = () => {
    recognitionRef.current?.stop();
    setIsRecording(false);
  };

  const toggleRecording = () => {
    setSpeechError(null);
    if (isRecording) {
      stopRecording();
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) {
      setSpeechError(
        'Ваш браузер не поддерживает Web Speech API (попробуйте Chrome/Edge) — можно ввести ответ вручную.'
      );
      return;
    }

    const rec = new Ctor();
    rec.lang = 'de-DE';
    rec.continuous = true;
    rec.interimResults = true;
    const baseText = transcript.trim();

    rec.onresult = (event) => {
      let finalChunk = '';
      let interimChunk = '';
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) finalChunk += res[0].transcript + ' ';
        else interimChunk += res[0].transcript;
      }
      const combined = [baseText, (finalChunk + interimChunk).trim()].filter(Boolean).join(' ');
      setTranscript(combined);
    };

    rec.onerror = (e) => {
      setSpeechError(`Ошибка микрофона: ${e.error}`);
      setIsRecording(false);
    };

    rec.onend = () => {
      setIsRecording(false);
    };

    recognitionRef.current = rec;
    rec.start();
    setIsRecording(true);
    if (!timerRunning && secondsLeft > 0) {
      setTimerRunning(true);
    }
  };

  const switchPart = (nextPart: SprechenPart) => {
    stopRecording();
    setPart(nextPart);
    setIdx(0);
    setSecondsLeft(durationForPart(nextPart));
    setTimerRunning(false);
    setTranscript('');
    setSelfChecks({});
    setAiResult(null);
    setAiError(null);
  };

  const rollRandomNoPrep = () => {
    stopRecording();
    const maxLen =
      part === 'teil1'
        ? sprechenDB.teil1.topics.length
        : part === 'teil2'
          ? sprechenDB.teil2.topics.length
          : sprechenDB.teil3.situations.length;
    const nextIdx = Math.floor(Math.random() * maxLen);
    setIdx(nextIdx);
    setSecondsLeft(durationForPart(part));
    setTimerRunning(true); // IMMEDIATELY starts timer — no prep time like on DTB B2!
    setTranscript('');
    setSelfChecks({});
    setAiResult(null);
    setAiError(null);
  };

  const currentPromptText =
    part === 'teil1'
      ? sprechenDB.teil1.topics[idx % sprechenDB.teil1.topics.length]?.prompt || ''
      : part === 'teil2'
        ? sprechenDB.teil2.topics[idx % sprechenDB.teil2.topics.length]?.promptDe || ''
        : sprechenDB.teil3.situations[idx % sprechenDB.teil3.situations.length]?.description || '';

  const currentTeil2Ru =
    part === 'teil2' ? sprechenDB.teil2.topics[idx % sprechenDB.teil2.topics.length]?.hintRu : null;
  const currentTeil3Points =
    part === 'teil3'
      ? sprechenDB.teil3.situations[idx % sprechenDB.teil3.situations.length]?.stichpunkte || []
      : [];

  const handleEvaluateAI = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await evaluateWithGemini({
        apiKey: geminiApiKey,
        model: geminiModel,
        mode: 'sprechen',
        taskPrompt: `Sprechen ${part.toUpperCase()}:\n${currentPromptText}`,
        requiredPoints:
          part === 'teil3'
            ? currentTeil3Points
            : [
                'Klare Struktur (Einleitung, Hauptteil, Schluss)',
                'B2-Redemittel & Konnektoren (Einerseits... andererseits, Meiner Meinung nach)',
                'Konkretes Beispiel aus dem Berufsalltag',
              ],
        userText: transcript,
      });
      setAiResult(res);
      onMarkCompleted(`sprechen_${part}_${idx}`, 40);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : String(err));
    } finally {
      setAiLoading(false);
    }
  };

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="animate-pop space-y-4">
      {/* Top Control Bar */}
      <div className="os-window flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Mic className="h-5 w-5 text-rose-400" />
          <h2 className="mr-2 text-base font-bold text-white">
            Sprechen (Без подготовки!)
          </h2>
          {(
            [
              ['teil1', `Teil 1A · Тема (${sprechenDB.teil1.topics.length})`],
              ['teil2', `Teil 2 · Smalltalk (${sprechenDB.teil2.topics.length})`],
              ['teil3', `Teil 3 · Решение проблемы (${sprechenDB.teil3.situations.length})`],
            ] as [SprechenPart, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => switchPart(id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                part === id
                  ? 'bg-rose-500 text-white shadow-md shadow-rose-500/25'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          onClick={rollRandomNoPrep}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-rose-500 to-orange-500 px-4 py-2 text-xs font-extrabold text-white shadow-lg shadow-rose-500/25 transition hover:brightness-110"
        >
          <Shuffle className="h-4 w-4" />
          Случайная тема + Старт таймера!
        </button>
      </div>

      {/* Main Split: Prompt & Speech Recorder + B2 Redemittel Cheat Sheet */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="os-window space-y-5 rounded-2xl p-5 lg:col-span-8">
          {/* Exam Timer Banner */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950/80 px-4 py-3">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <AlertTriangle className="h-4 w-4 text-amber-400" />
              <span>На DTB B2 нет времени на подготовку — начинай говорить сразу!</span>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-base font-extrabold ${
                  secondsLeft <= 15 && timerRunning
                    ? 'border-rose-500 bg-rose-500/20 text-rose-300'
                    : 'border-slate-700 bg-slate-900 text-amber-300'
                }`}
              >
                <Clock className="h-4 w-4" />
                {mins}:{secs}
              </span>
              <button
                onClick={() => setTimerRunning((r) => !r)}
                className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-400/50"
              >
                {timerRunning ? 'Пауза' : 'Старт'}
              </button>
              <button
                onClick={() => {
                  setTimerRunning(false);
                  setSecondsLeft(durationForPart(part));
                }}
                className="rounded-xl border border-slate-700 bg-slate-900 p-2 text-slate-400 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Prompt Card */}
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-5">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-mono text-xs font-bold text-rose-300 uppercase">
                {part === 'teil1'
                  ? `Teil 1A · Thema #${idx + 1}`
                  : part === 'teil2'
                    ? `Teil 2 · Smalltalk #${idx + 1}`
                    : `Teil 3 · Situation #${sprechenDB.teil3.situations[idx]?.number || idx + 1}`}
              </span>
              {currentTeil2Ru && (
                <button
                  onClick={() => setShowRuHint((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs text-sky-300 hover:underline"
                >
                  <Eye className="h-3.5 w-3.5" />
                  {showRuHint ? 'Скрыть перевод' : 'Перевод RU'}
                </button>
              )}
            </div>

            <p className="text-base leading-relaxed font-semibold text-white">
              {currentPromptText}
            </p>

            {showRuHint && currentTeil2Ru && (
              <p className="mt-2 rounded-lg bg-slate-950/60 px-3 py-2 text-xs text-sky-200">
                {currentTeil2Ru}
              </p>
            )}

            {part === 'teil3' && currentTeil3Points.length > 0 && (
              <div className="mt-4 border-t border-rose-500/20 pt-3">
                <div className="mb-1.5 text-xs font-bold text-amber-300 uppercase">
                  Stichpunkte для обсуждения:
                </div>
                <ul className="list-disc space-y-1 pl-5 text-sm text-slate-200">
                  {currentTeil3Points.map((sp, i) => (
                    <li key={i}>{sp}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Speech-to-Text Recorder */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                onClick={toggleRecording}
                className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold transition ${
                  isRecording
                    ? 'animate-pulse bg-rose-600 text-white shadow-lg shadow-rose-600/30'
                    : 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 hover:brightness-110'
                }`}
              >
                {isRecording ? (
                  <>
                    <MicOff className="h-4 w-4" /> Остановить запись
                  </>
                ) : (
                  <>
                    <Mic className="h-4 w-4" /> Говорить (Web Speech API · de-DE)
                  </>
                )}
              </button>

              <button
                onClick={() => onMarkCompleted(`sprechen_${part}_${idx}`, 35)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20"
              >
                <CheckCircle2 className="h-4 w-4" />
                Засчитать тренировку (+35 XP)
              </button>
            </div>

            {speechError && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                {speechError}
              </div>
            )}

            <textarea
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              rows={7}
              placeholder="Здесь появится распознанная немецкая речь (de-DE) — или вы можете напечатать свой ответ вручную для AI-разбора..."
              className="w-full rounded-2xl border border-slate-700 bg-slate-950/90 p-4 text-sm leading-relaxed text-slate-100 placeholder-slate-600 focus:border-rose-400 focus:outline-none"
            />
          </div>

          {/* Self-Evaluation Checklist */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {[
              ['b2_conn', 'Использовал(а) B2-связки (Einerseits… andererseits, Außerdem…)'],
              ['structure', 'Чёткая структура: вводная фраза → аргументы → вывод'],
              ['example', 'Привёл(а) конкретный пример из опыта / ситуации на работе'],
              ['fluency', 'Говорил(а) без длинных пауз и без перехода на русский'],
            ].map(([cid, label]) => (
              <label
                key={cid}
                className="flex cursor-pointer items-start gap-2 rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 text-xs text-slate-200"
              >
                <input
                  type="checkbox"
                  checked={Boolean(selfChecks[cid])}
                  onChange={() => setSelfChecks((p) => ({ ...p, [cid]: !p[cid] }))}
                  className="mt-0.5 accent-rose-400"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>

          {/* AI Examiner */}
          <AIFeedbackPanel
            hasApiKey={Boolean(geminiApiKey)}
            loading={aiLoading}
            error={aiError}
            result={aiResult}
            onEvaluate={handleEvaluateAI}
            onOpenSettings={onOpenSettings}
            disabled={!transcript.trim()}
          />
        </div>

        {/* Right Sidebar: B2 Redemittel Cheat Sheet */}
        <div className="os-window max-h-[720px] space-y-3 overflow-y-auto rounded-2xl p-4 lg:col-span-4">
          <div className="flex items-center gap-2 border-b border-slate-800 pb-2.5">
            <Sparkles className="h-4 w-4 text-amber-400" />
            <h3 className="text-xs font-bold tracking-wider text-amber-300 uppercase">
              Шпаргалка B2-связок (во время речи)
            </h3>
          </div>

          <div className="space-y-2.5">
            {sprechenPhrases.map((p) => (
              <div
                key={p.id}
                className="rounded-xl border border-slate-800 bg-slate-950/75 p-3 transition hover:border-amber-400/40"
              >
                <div className="text-[10px] font-bold text-rose-300 uppercase">{p.subcategory}</div>
                <div className="mt-1 text-xs font-semibold leading-relaxed text-slate-100">
                  {p.de}
                </div>
                <div className="mt-1 text-[11px] text-slate-400">{p.ru}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
