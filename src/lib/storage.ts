import type { GraveyardItem, UserProgress } from '../types/dtb';

const STORAGE_KEY = 'firma_os_dtb_b2_progress_v1';

export interface RankInfo {
  id: 'praktikant' | 'azubi' | 'junior' | 'profi';
  title: string;
  subtitle: string;
  minXp: number;
  nextXp: number | null;
  colorClass: string;
}

export const RANKS: RankInfo[] = [
  {
    id: 'praktikant',
    title: 'Praktikant',
    subtitle: 'Woche 1 im Büro',
    minXp: 0,
    nextXp: 250,
    colorClass: 'text-sky-300 border-sky-500/40 bg-sky-500/10',
  },
  {
    id: 'azubi',
    title: 'Azubi',
    subtitle: 'Berichtsheft läuft!',
    minXp: 250,
    nextXp: 700,
    colorClass: 'text-emerald-300 border-emerald-500/40 bg-emerald-500/10',
  },
  {
    id: 'junior',
    title: 'Junior',
    subtitle: 'Fest im Team',
    minXp: 700,
    nextXp: 1500,
    colorClass: 'text-amber-300 border-amber-500/40 bg-amber-500/10',
  },
  {
    id: 'profi',
    title: 'B2-Profi',
    subtitle: 'Probezeit bestanden!',
    minXp: 1500,
    nextXp: null,
    colorClass: 'text-fuchsia-300 border-fuchsia-500/40 bg-fuchsia-500/10',
  },
];

export function getRankForXp(xp: number): RankInfo {
  for (let i = RANKS.length - 1; i >= 0; i--) {
    if (xp >= RANKS[i].minXp) return RANKS[i];
  }
  return RANKS[0];
}

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDaysUntilExam(): { days: number; hours: number; targetLabel: string } {
  const now = new Date();
  // Target: March 4, 2027 (or March 4 of next occurrence if past)
  let target = new Date(2027, 2, 4, 9, 0, 0);
  if (target.getTime() < now.getTime()) {
    target = new Date(now.getFullYear() + 1, 2, 4, 9, 0, 0);
  }
  const diffMs = Math.max(0, target.getTime() - now.getTime());
  const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  return {
    days,
    hours,
    targetLabel: `04.03.${target.getFullYear()}`,
  };
}

export function getDefaultProgress(): UserProgress {
  return {
    xp: 0,
    reputation: 65,
    streak: 1,
    lastActiveDate: getTodayIso(),
    completedIds: [],
    flaggedNewIds: [],
    graveyard: {},
    totalAnswered: 0,
    totalCorrect: 0,
    bestCombo: 0,
    settings: {
      geminiApiKey: '',
      geminiModel: 'gemini-2.5-flash',
      muted: false,
      ttsRate: 1.0,
    },
  };
}

export function loadProgress(): UserProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultProgress();
    const parsed = JSON.parse(raw) as Partial<UserProgress>;
    const def = getDefaultProgress();
    const merged: UserProgress = {
      ...def,
      ...parsed,
      settings: {
        ...def.settings,
        ...(parsed.settings || {}),
      },
      graveyard: parsed.graveyard || {},
      completedIds: Array.isArray(parsed.completedIds) ? parsed.completedIds : [],
      flaggedNewIds: Array.isArray(parsed.flaggedNewIds) ? parsed.flaggedNewIds : [],
    };
    return updateDailyStreak(merged);
  } catch {
    return getDefaultProgress();
  }
}

export function saveProgress(progress: UserProgress): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore quota errors
  }
}

export function updateDailyStreak(progress: UserProgress): UserProgress {
  const today = getTodayIso();
  if (progress.lastActiveDate === today) return progress;
  if (!progress.lastActiveDate) {
    return { ...progress, streak: 1, lastActiveDate: today };
  }
  const prev = new Date(`${progress.lastActiveDate}T00:00:00`);
  const curr = new Date(`${today}T00:00:00`);
  const diffDays = Math.round((curr.getTime() - prev.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays === 1) {
    return { ...progress, streak: progress.streak + 1, lastActiveDate: today };
  }
  if (diffDays > 1) {
    return { ...progress, streak: 1, lastActiveDate: today };
  }
  return progress;
}

export function addToGraveyard(
  progress: UserProgress,
  item: Omit<GraveyardItem, 'wrongCount' | 'redeemStreak' | 'lastWrongAt' | 'nextReviewAt'>
): UserProgress {
  const now = Date.now();
  const existing = progress.graveyard[item.key];
  const updated: GraveyardItem = {
    ...item,
    wrongCount: (existing?.wrongCount || 0) + 1,
    redeemStreak: 0,
    lastWrongAt: now,
    nextReviewAt: now, // Immediately eligible for retest
  };
  return {
    ...progress,
    graveyard: {
      ...progress.graveyard,
      [item.key]: updated,
    },
  };
}

export function recordGraveyardPass(progress: UserProgress, key: string): {
  next: UserProgress;
  redeemed: boolean;
} {
  const existing = progress.graveyard[key];
  if (!existing) return { next: progress, redeemed: false };
  const newStreak = existing.redeemStreak + 1;
  const copy = { ...progress.graveyard };
  if (newStreak >= 2) {
    delete copy[key];
    return {
      next: {
        ...progress,
        graveyard: copy,
        xp: progress.xp + 25,
        reputation: Math.min(100, progress.reputation + 2),
      },
      redeemed: true,
    };
  }
  // SRS interval: 4 hours until final redemption pass
  copy[key] = {
    ...existing,
    redeemStreak: newStreak,
    nextReviewAt: Date.now() + 4 * 60 * 60 * 1000,
  };
  return {
    next: {
      ...progress,
      graveyard: copy,
      xp: progress.xp + 12,
    },
    redeemed: false,
  };
}
