import React from 'react';
import {
  Award,
  Briefcase,
  CalendarClock,
  Flame,
  Lock,
  Settings,
  ShieldCheck,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { UserProgress } from '../types/dtb';
import { getDaysUntilExam, getRankForXp } from '../lib/storage';
import { getDatabaseTotals } from '../lib/db';

interface TopBarProps {
  progress: UserProgress;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onLock: () => void;
  onGoHome: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  progress,
  onToggleMute,
  onOpenSettings,
  onLock,
  onGoHome,
}) => {
  const rank = getRankForXp(progress.xp);
  const countdown = getDaysUntilExam();
  const totals = getDatabaseTotals();
  const dbPercent = Math.min(
    100,
    Math.round((progress.completedIds.length / Math.max(1, totals.allTrackable)) * 100)
  );
  const xpProgress = rank.nextXp
    ? Math.min(100, Math.round(((progress.xp - rank.minXp) / (rank.nextXp - rank.minXp)) * 100))
    : 100;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#0b0f18]/90 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1480px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        {/* Left: Firma-OS brand + Countdown */}
        <div className="flex items-center gap-3">
          <button
            onClick={onGoHome}
            className="group flex items-center gap-2.5 rounded-xl border border-slate-700/60 bg-slate-900/80 px-3 py-1.5 text-left transition hover:border-amber-400/50"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 shadow-lg shadow-amber-500/20">
              <Briefcase className="h-4 w-4 stroke-[2.5]" />
            </div>
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-slate-100 uppercase">
                Firma-OS
                <span className="rounded bg-amber-400/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                  DTB B2
                </span>
              </div>
              <div className="text-[11px] text-slate-400 group-hover:text-slate-300">
                Probezeit-Simulator
              </div>
            </div>
          </button>

          <div className="flex items-center gap-1.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-2.5 py-1.5 sm:gap-2 sm:px-3">
            <CalendarClock className="h-3.5 w-3.5 text-rose-400 sm:h-4 sm:w-4" />
            <div className="leading-tight">
              <div className="font-mono text-[11px] font-bold text-rose-200 sm:text-xs">
                {countdown.days} дн. <span className="hidden sm:inline">{countdown.hours} ч.</span>
              </div>
              <div className="text-[9px] text-rose-300/75 sm:text-[10px]">до {countdown.targetLabel}</div>
            </div>
          </div>
        </div>

        {/* Center/Right: Telemetry HUD */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {/* Rank & XP */}
          <div className="flex items-center gap-2.5 rounded-xl border border-slate-700/60 bg-slate-900/70 px-3 py-1.5">
            <span
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold ${rank.colorClass}`}
            >
              <Award className="h-3.5 w-3.5" />
              {rank.title}
            </span>
            <div className="flex flex-col">
              <div className="flex items-center gap-1 font-mono text-xs font-bold text-amber-300">
                <Zap className="h-3 w-3 fill-amber-400 text-amber-400" />
                {progress.xp} XP
                {rank.nextXp && (
                  <span className="font-normal text-slate-500">/ {rank.nextXp}</span>
                )}
              </div>
              <div className="mt-0.5 h-1.5 w-24 overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-400 transition-all duration-500"
                  style={{ width: `${xpProgress}%` }}
                />
              </div>
            </div>
          </div>

          {/* Streak */}
          <div
            className="flex items-center gap-1.5 rounded-xl border border-orange-500/25 bg-orange-500/10 px-2.5 py-1.5"
            title="Дневной стрик"
          >
            <Flame className="h-4 w-4 fill-orange-400 text-orange-400" />
            <span className="font-mono text-xs font-bold text-orange-200">{progress.streak}д</span>
          </div>

          {/* Reputation */}
          <div
            className="hidden items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1.5 md:flex"
            title="Репутация в фирме"
          >
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <div className="leading-tight">
              <div className="font-mono text-xs font-bold text-emerald-200">
                {progress.reputation}%
              </div>
              <div className="text-[10px] text-emerald-300/70">Репутация</div>
            </div>
          </div>

          {/* 210-page DB mastery bar */}
          <div
            className="hidden items-center gap-2 rounded-xl border border-slate-700/60 bg-slate-900/70 px-3 py-1.5 lg:flex"
            title="Прогресс закрытия 210-страничной базы сливов"
          >
            <div className="leading-tight">
              <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                <span>База 210 стр.</span>
                <span className="font-mono font-bold text-sky-300">{dbPercent}%</span>
              </div>
              <div className="mt-1 h-1.5 w-28 overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-500"
                  style={{ width: `${dbPercent}%` }}
                />
              </div>
            </div>
          </div>

          {/* Audio Mute */}
          <button
            onClick={onToggleMute}
            className={`rounded-xl border p-2 transition ${
              progress.settings.muted
                ? 'border-slate-700 bg-slate-900/60 text-slate-500 hover:text-slate-300'
                : 'border-slate-700/70 bg-slate-900/80 text-slate-200 hover:border-amber-400/50 hover:text-amber-300'
            }`}
            title={progress.settings.muted ? 'Включить звуки' : 'Выключить звуки (Mute)'}
            aria-label="Toggle Sound"
          >
            {progress.settings.muted ? (
              <VolumeX className="h-4 w-4" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )}
          </button>

          {/* Settings */}
          <button
            onClick={onOpenSettings}
            className="relative rounded-xl border border-slate-700/70 bg-slate-900/80 p-2 text-slate-200 transition hover:border-amber-400/50 hover:text-amber-300"
            title="Настройки и Gemini API Key"
            aria-label="Open Settings"
          >
            <Settings className="h-4 w-4" />
            {progress.settings.geminiApiKey && (
              <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0b0f18] bg-emerald-400" />
            )}
          </button>

          {/* Lock Screen */}
          <button
            onClick={onLock}
            className="rounded-xl border border-slate-700/70 bg-slate-900/80 p-2 text-slate-400 transition hover:border-rose-400/50 hover:text-rose-300"
            title="Заблокировать экран (PIN)"
            aria-label="Lock Screen"
          >
            <Lock className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
