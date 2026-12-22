import React from 'react';
import {
  ArrowRight,
  BookOpen,
  BookmarkCheck,
  FileSpreadsheet,
  Headphones,
  Mail,
  Mic,
  Play,
  Skull,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { ModuleId, UserProgress } from '../types/dtb';
import {
  beschwerdeDB,
  getDatabaseTotals,
  hoerenDB,
  lesenDB,
  redemittelDB,
  schreibenDB,
  sprachbausteineDB,
  sprechenDB,
} from '../lib/db';
import { getDaysUntilExam, getRankForXp } from '../lib/storage';

interface DashboardViewProps {
  progress: UserProgress;
  onNavigate: (module: ModuleId) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ progress, onNavigate }) => {
  const totals = getDatabaseTotals();
  const graveyardCount = Object.keys(progress.graveyard).length;
  const countdown = getDaysUntilExam();
  const rank = getRankForXp(progress.xp);
  const completedSet = new Set(progress.completedIds);

  const countDone = (prefix: string) =>
    progress.completedIds.filter((id) => id.startsWith(prefix)).length;

  const accuracy =
    progress.totalAnswered > 0
      ? Math.round((progress.totalCorrect / progress.totalAnswered) * 100)
      : 0;

  const dbPercent = Math.min(
    100,
    Math.round((progress.completedIds.length / Math.max(1, totals.allTrackable)) * 100)
  );

  const modules: {
    id: ModuleId;
    title: string;
    subtitle: string;
    badge: string;
    done: number;
    total: number;
    accent: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'lesen',
      title: 'Lesen (Teile 1–4)',
      subtitle: 'Zuordnung, Willkommensmappe, Forum, Protokolle',
      badge: `${totals.lesen} вариантов`,
      done: countDone('lesen_'),
      total: totals.lesen,
      accent: 'from-sky-500/20 to-cyan-500/5 border-sky-500/30 text-sky-300',
      icon: <BookOpen className="h-5 w-5 text-sky-400" />,
    },
    {
      id: 'beschwerde',
      title: 'Beschwerde — Почта от шефа',
      subtitle: '2-фазный квест: MC 19–20 → Ответ клиенту + Musterlösung',
      badge: `${beschwerdeDB.length} кейсов`,
      done: countDone('beschwerde_'),
      total: beschwerdeDB.length,
      accent: 'from-amber-500/20 to-orange-500/5 border-amber-500/30 text-amber-300',
      icon: <Mail className="h-5 w-5 text-amber-400" />,
    },
    {
      id: 'sprachbausteine',
      title: 'Sprachbausteine & Forum',
      subtitle: 'Пропуски в письмах (T1–T2) + 90 тем Forumsbeitrag',
      badge: `${sprachbausteineDB.teil1.length + sprachbausteineDB.teil2.length} писем · ${schreibenDB.forumsbeitrag.length} тем`,
      done: countDone('sb_') + countDone('forum_'),
      total: sprachbausteineDB.teil1.length + sprachbausteineDB.teil2.length + 25,
      accent: 'from-emerald-500/20 to-teal-500/5 border-emerald-500/30 text-emerald-300',
      icon: <FileSpreadsheet className="h-5 w-5 text-emerald-400" />,
    },
    {
      id: 'hoeren',
      title: 'Hören & Telefonnotiz',
      subtitle: 'TTS de-DE / локальные MP3 + бланки Telefonnotiz',
      badge: `${hoerenDB.teil1.length + hoerenDB.teil2.length + hoerenDB.teil3.length + hoerenDB.teil4.length} аудио · ${hoerenDB.telefonnotiz.length} Notizen`,
      done: countDone('hoeren_') + countDone('notiz_'),
      total: totals.hoeren,
      accent: 'from-violet-500/20 to-purple-500/5 border-violet-500/30 text-violet-300',
      icon: <Headphones className="h-5 w-5 text-violet-400" />,
    },
    {
      id: 'sprechen',
      title: 'Sprechen (Teile 1–3)',
      subtitle: 'Без подготовки! Таймер экзамена + запись речи de-DE',
      badge: `${sprechenDB.teil1.topics.length} + ${sprechenDB.teil2.topics.length} + ${sprechenDB.teil3.situations.length} тем`,
      done: countDone('sprechen_'),
      total: 20,
      accent: 'from-rose-500/20 to-pink-500/5 border-rose-500/30 text-rose-300',
      icon: <Mic className="h-5 w-5 text-rose-400" />,
    },
    {
      id: 'redemittel',
      title: 'Справочник Redemittel',
      subtitle: 'Быстрый поиск B2-связок для жалоб, форума и дискуссий',
      badge: `${redemittelDB.length} фраз DE/RU`,
      done: completedSet.has('redemittel_visited') ? 1 : 0,
      total: 1,
      accent: 'from-indigo-500/20 to-blue-500/5 border-indigo-500/30 text-indigo-300',
      icon: <BookmarkCheck className="h-5 w-5 text-indigo-400" />,
    },
  ];

  return (
    <div className="animate-pop space-y-6">
      {/* Hero Banner: Probezeit Mission + 5-Minute Shift CTA */}
      <section className="os-window relative overflow-hidden rounded-3xl p-6 sm:p-8">
        <div className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-amber-500/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-emerald-500/10 blur-3xl" />

        <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-xs font-semibold text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              Испытательный срок · Осталось {countdown.days} дней до 4 марта
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              Добро пожаловать на смену, <span className="text-amber-300">{rank.title}</span>!
            </h1>
            <p className="text-sm leading-relaxed text-slate-300">
              Все 210 страниц реальных заданий <strong>DTB B2</strong> загружены в рабочую станцию{' '}
              <span className="font-mono text-amber-200">Firma-OS</span>. Не хочется думать, с чего
              начать? Запускай быструю смену на 5 минут — система сама смешает 4 разных задания и
              подтянет твои старые ошибки.
            </p>

            {/* Primary Anti-Laziness CTA + Graveyard Shortcut */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                onClick={() => onNavigate('daily-mix')}
                className="group inline-flex items-center gap-2.5 rounded-2xl bg-gradient-to-r from-amber-400 via-orange-400 to-amber-500 px-6 py-3.5 text-sm font-extrabold text-slate-950 shadow-xl shadow-amber-500/25 transition hover:scale-[1.02] hover:brightness-110 active:scale-[0.99]"
              >
                <Play className="h-4 w-4 fill-slate-950" />
                Смена на 5 минут (Daily Mix)
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </button>

              <button
                onClick={() => onNavigate('graveyard')}
                className={`inline-flex items-center gap-2 rounded-2xl border px-4 py-3.5 text-sm font-bold transition ${
                  graveyardCount > 0
                    ? 'border-rose-500/45 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                    : 'border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-600'
                }`}
              >
                <Skull className="h-4 w-4 text-rose-400" />
                Кладбище ошибок
                <span
                  className={`rounded-md px-2 py-0.5 font-mono text-xs ${
                    graveyardCount > 0 ? 'bg-rose-500 text-white' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {graveyardCount}
                </span>
              </button>
            </div>
          </div>

          {/* Right: 210-page DB Mastery Card */}
          <div className="w-full shrink-0 rounded-2xl border border-slate-700/70 bg-slate-950/70 p-5 lg:w-80">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold tracking-wider text-slate-400 uppercase">
                Закрыто «сливов» (210 стр.)
              </span>
              <TrendingUp className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono text-4xl font-extrabold text-white">{dbPercent}%</span>
              <span className="font-mono text-xs text-slate-400">
                ({progress.completedIds.length} / {totals.allTrackable} модулей)
              </span>
            </div>
            <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-400 via-emerald-400 to-amber-400 transition-all duration-700"
                style={{ width: `${Math.max(dbPercent, 2)}%` }}
              />
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-800 pt-3 text-center">
              <div>
                <div className="font-mono text-sm font-bold text-emerald-300">{accuracy}%</div>
                <div className="text-[10px] text-slate-400">Точность</div>
              </div>
              <div>
                <div className="font-mono text-sm font-bold text-amber-300">
                  x{progress.bestCombo}
                </div>
                <div className="text-[10px] text-slate-400">Макс. комбо</div>
              </div>
              <div>
                <div className="font-mono text-sm font-bold text-sky-300">
                  {progress.totalAnswered}
                </div>
                <div className="text-[10px] text-slate-400">Ответов</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6 Exam Modules Grid */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold tracking-wider text-slate-300 uppercase">
            Рабочие приложения Firma-OS · Формат DTB B2
          </h2>
          <span className="font-mono text-xs text-slate-500">
            6 модулей · 100% оффлайн-база из PDF
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {modules.map((m) => {
            const pct = Math.min(100, Math.round((m.done / Math.max(1, m.total)) * 100));
            return (
              <button
                key={m.id}
                onClick={() => onNavigate(m.id)}
                className="os-card group flex flex-col justify-between rounded-2xl p-5 text-left"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className={`flex h-11 w-11 items-center justify-center rounded-xl border bg-gradient-to-br ${m.accent}`}
                    >
                      {m.icon}
                    </div>
                    <span className="rounded-lg border border-slate-700/70 bg-slate-900/80 px-2.5 py-1 font-mono text-[11px] text-slate-300">
                      {m.badge}
                    </span>
                  </div>
                  <h3 className="mt-4 text-base font-bold text-slate-100 group-hover:text-amber-300">
                    {m.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">{m.subtitle}</p>
                </div>

                <div className="mt-4 border-t border-slate-800/80 pt-3">
                  <div className="mb-1.5 flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">
                      Прогресс: {m.done} / {m.total}
                    </span>
                    <span className="font-mono font-semibold text-slate-300">{pct}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
