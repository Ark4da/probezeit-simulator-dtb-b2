import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  BookmarkCheck,
  FileSpreadsheet,
  Headphones,
  LayoutDashboard,
  Mail,
  Mic,
  Play,
  Skull,
} from 'lucide-react';
import type { GraveyardItem, ModuleId, UserProgress, UserSettings } from './types/dtb';
import {
  addToGraveyard,
  getDefaultProgress,
  getRankForXp,
  loadProgress,
  recordGraveyardPass,
  saveProgress,
} from './lib/storage';
import {
  playClick,
  playCorrect,
  playLevelUp,
  playSend,
  playTick,
  playWrong,
  setSoundMuted,
} from './lib/sound';
import { TopBar } from './components/TopBar';
import { SettingsModal } from './components/SettingsModal';
import { PinLockScreen, isDeviceUnlocked, lockDevice } from './components/PinLockScreen';
import { DashboardView } from './components/DashboardView';
import { DailyMixView } from './components/DailyMixView';
import { GraveyardView } from './components/GraveyardView';
import { LesenModule } from './components/LesenModule';
import { BeschwerdeModule } from './components/BeschwerdeModule';
import { SprachbausteineModule } from './components/SprachbausteineModule';
import { HoerenModule } from './components/HoerenModule';
import { SprechenModule } from './components/SprechenModule';
import { RedemittelModule } from './components/RedemittelModule';

interface Toast {
  id: number;
  text: string;
  tone: 'emerald' | 'amber' | 'rose';
}

export function App() {
  const [unlocked, setUnlocked] = useState<boolean>(() => isDeviceUnlocked());
  const [progress, setProgress] = useState<UserProgress>(() => loadProgress());
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [showSettings, setShowSettings] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);

  useEffect(() => {
    setSoundMuted(progress.settings.muted);
    saveProgress(progress);
  }, [progress]);

  const notify = useCallback((text: string, tone: Toast['tone'] = 'amber') => {
    const id = Date.now();
    setToast({ id, text, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 2600);
  }, []);

  const navigate = (mod: ModuleId) => {
    playClick();
    setActiveModule(mod);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAnswer = useCallback(
    (params: {
      correct: boolean;
      combo: number;
      graveyardItem: Omit<
        GraveyardItem,
        'wrongCount' | 'redeemStreak' | 'lastWrongAt' | 'nextReviewAt'
      >;
      isFromGraveyard?: boolean;
    }) => {
      const { correct, combo, graveyardItem, isFromGraveyard } = params;
      if (correct) playCorrect(combo);
      else playWrong();

      setProgress((prev) => {
        const prevRank = getRankForXp(prev.xp);
        let next: UserProgress = {
          ...prev,
          totalAnswered: prev.totalAnswered + 1,
          totalCorrect: prev.totalCorrect + (correct ? 1 : 0),
          bestCombo: Math.max(prev.bestCombo, combo),
        };

        if (correct) {
          const xpGain = 10 + Math.min(combo, 5) * 2;
          next.xp += xpGain;
          next.reputation = Math.min(100, next.reputation + 1);
          if (isFromGraveyard && next.graveyard[graveyardItem.key]) {
            const res = recordGraveyardPass(next, graveyardItem.key);
            next = res.next;
            if (res.redeemed) {
              notify('Ошибка искуплена из Кладбища! +25 XP', 'emerald');
            }
          }
        } else {
          next.reputation = Math.max(10, next.reputation - 2);
          next = addToGraveyard(next, graveyardItem);
          notify('Отправлено в «Кладбище ошибок» на пересдачу', 'rose');
        }

        const newRank = getRankForXp(next.xp);
        if (newRank.id !== prevRank.id) {
          playLevelUp();
          notify(`Повышение! Новый ранг: ${newRank.title}`, 'amber');
        }

        return next;
      });
    },
    [notify]
  );

  const handleMarkCompleted = useCallback(
    (id: string, xpBonus = 25) => {
      setProgress((prev) => {
        const already = prev.completedIds.includes(id);
        const prevRank = getRankForXp(prev.xp);
        const next: UserProgress = {
          ...prev,
          completedIds: already ? prev.completedIds : [...prev.completedIds, id],
          xp: prev.xp + (already ? 5 : xpBonus),
          reputation: Math.min(100, prev.reputation + (already ? 0 : 2)),
        };
        if (!already) {
          notify(`Задание закрыто! +${xpBonus} XP`, 'emerald');
        }
        const newRank = getRankForXp(next.xp);
        if (newRank.id !== prevRank.id) {
          playLevelUp();
          notify(`Повышение! Новый ранг: ${newRank.title}`, 'amber');
        }
        return next;
      });
    },
    [notify]
  );

  const handleToggleFlagNew = useCallback((id: string) => {
    playClick();
    setProgress((prev) => {
      const exists = prev.flaggedNewIds.includes(id);
      return {
        ...prev,
        flaggedNewIds: exists
          ? prev.flaggedNewIds.filter((x) => x !== id)
          : [...prev.flaggedNewIds, id],
      };
    });
  }, []);

  const handleGraveyardPractice = useCallback(
    (key: string, correct: boolean) => {
      if (correct) playCorrect(2);
      else playWrong();

      setProgress((prev) => {
        if (!prev.graveyard[key]) return prev;
        if (correct) {
          const { next, redeemed } = recordGraveyardPass(prev, key);
          notify(
            redeemed
              ? 'Ошибка полностью искуплена! +25 XP'
              : 'Верно! Ещё 1 успешная пересдача — и ошибка исчезнет (+12 XP)',
            'emerald'
          );
          return next;
        }
        const item = prev.graveyard[key];
        return {
          ...prev,
          reputation: Math.max(10, prev.reputation - 1),
          graveyard: {
            ...prev.graveyard,
            [key]: {
              ...item,
              wrongCount: item.wrongCount + 1,
              redeemStreak: 0,
              lastWrongAt: Date.now(),
              nextReviewAt: Date.now(),
            },
          },
        };
      });
    },
    [notify]
  );

  const handleRemoveGraveyard = useCallback((key: string) => {
    playClick();
    setProgress((prev) => {
      const copy = { ...prev.graveyard };
      delete copy[key];
      return { ...prev, graveyard: copy };
    });
  }, []);

  const handleShiftComplete = useCallback(
    (bonusXp: number) => {
      playLevelUp();
      setProgress((prev) => ({
        ...prev,
        xp: prev.xp + bonusXp,
        reputation: Math.min(100, prev.reputation + 3),
      }));
      notify(`Смена на 5 минут завершена! +${bonusXp} XP`, 'amber');
    },
    [notify]
  );

  const handleSaveSettings = (nextSettings: UserSettings) => {
    setProgress((prev) => ({ ...prev, settings: nextSettings }));
    notify('Настройки сохранены', 'emerald');
  };

  const handleToggleMute = () => {
    setProgress((prev) => ({
      ...prev,
      settings: { ...prev.settings, muted: !prev.settings.muted },
    }));
  };

  const handleRedemittelVisited = useCallback(() => {
    setProgress((prev) => {
      if (prev.completedIds.includes('redemittel_visited')) return prev;
      return { ...prev, completedIds: [...prev.completedIds, 'redemittel_visited'] };
    });
  }, []);

  const graveyardCount = Object.keys(progress.graveyard).length;

  const navItems: { id: ModuleId; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'dashboard', label: 'Рабочий стол', icon: <LayoutDashboard className="h-4 w-4" /> },
    { id: 'daily-mix', label: 'Смена 5 мин', icon: <Play className="h-4 w-4" /> },
    {
      id: 'graveyard',
      label: 'Кладбище',
      icon: <Skull className="h-4 w-4" />,
      badge: graveyardCount,
    },
    { id: 'lesen', label: 'Lesen', icon: <BookOpen className="h-4 w-4" /> },
    { id: 'beschwerde', label: 'Beschwerde', icon: <Mail className="h-4 w-4" /> },
    { id: 'sprachbausteine', label: 'SB & Forum', icon: <FileSpreadsheet className="h-4 w-4" /> },
    { id: 'hoeren', label: 'Hören & Notiz', icon: <Headphones className="h-4 w-4" /> },
    { id: 'sprechen', label: 'Sprechen', icon: <Mic className="h-4 w-4" /> },
    { id: 'redemittel', label: 'Redemittel', icon: <BookmarkCheck className="h-4 w-4" /> },
  ];

  if (!unlocked) {
    return <PinLockScreen onUnlock={() => setUnlocked(true)} />;
  }

  return (
    <div className="os-grid-bg flex min-h-screen flex-col">
      <TopBar
        progress={progress}
        onToggleMute={handleToggleMute}
        onOpenSettings={() => setShowSettings(true)}
        onLock={() => {
          lockDevice();
          setUnlocked(false);
        }}
        onGoHome={() => navigate('dashboard')}
      />

      {/* Firma-OS App Dock Bar */}
      <nav className="border-b border-slate-800/70 bg-[#0d121d]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1480px] items-center gap-1.5 overflow-x-auto px-4 py-2">
          {navItems.map((item) => {
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                onClick={() => navigate(item.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-amber-400 text-slate-950 shadow-md shadow-amber-500/20'
                    : item.id === 'daily-mix'
                      ? 'border border-amber-400/35 bg-amber-400/10 text-amber-300 hover:bg-amber-400/20'
                      : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                      active ? 'bg-slate-950 text-amber-300' : 'bg-rose-500 text-white'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Active App Workspace */}
      <main className="mx-auto w-full max-w-[1480px] flex-1 px-4 py-6">
        {activeModule === 'dashboard' && (
          <DashboardView progress={progress} onNavigate={navigate} />
        )}

        {activeModule === 'daily-mix' && (
          <DailyMixView
            graveyard={progress.graveyard}
            onAnswer={handleAnswer}
            onShiftComplete={handleShiftComplete}
            onExit={() => navigate('dashboard')}
          />
        )}

        {activeModule === 'graveyard' && (
          <GraveyardView
            graveyard={progress.graveyard}
            onPracticeResult={handleGraveyardPractice}
            onRemoveItem={handleRemoveGraveyard}
          />
        )}

        {activeModule === 'lesen' && (
          <LesenModule
            completedIds={progress.completedIds}
            flaggedNewIds={progress.flaggedNewIds}
            onToggleFlagNew={handleToggleFlagNew}
            onRecordAnswer={handleAnswer}
            onMarkCompleted={handleMarkCompleted}
          />
        )}

        {activeModule === 'beschwerde' && (
          <BeschwerdeModule
            completedIds={progress.completedIds}
            geminiApiKey={progress.settings.geminiApiKey}
            geminiModel={progress.settings.geminiModel}
            onRecordAnswer={handleAnswer}
            onMarkCompleted={handleMarkCompleted}
            onEmailSentSound={playSend}
            onOpenSettings={() => setShowSettings(true)}
          />
        )}

        {activeModule === 'sprachbausteine' && (
          <SprachbausteineModule
            completedIds={progress.completedIds}
            geminiApiKey={progress.settings.geminiApiKey}
            geminiModel={progress.settings.geminiModel}
            onRecordAnswer={handleAnswer}
            onMarkCompleted={handleMarkCompleted}
            onOpenSettings={() => setShowSettings(true)}
          />
        )}

        {activeModule === 'hoeren' && (
          <HoerenModule
            completedIds={progress.completedIds}
            defaultRate={progress.settings.ttsRate}
            onRecordAnswer={handleAnswer}
            onMarkCompleted={handleMarkCompleted}
          />
        )}

        {activeModule === 'sprechen' && (
          <SprechenModule
            geminiApiKey={progress.settings.geminiApiKey}
            geminiModel={progress.settings.geminiModel}
            onMarkCompleted={handleMarkCompleted}
            onTickSound={playTick}
            onOpenSettings={() => setShowSettings(true)}
          />
        )}

        {activeModule === 'redemittel' && (
          <RedemittelModule onVisited={handleRedemittelVisited} />
        )}
      </main>

      {/* Settings Modal */}
      {showSettings && (
        <SettingsModal
          settings={progress.settings}
          onSave={handleSaveSettings}
          onResetProgress={() => {
            setProgress(getDefaultProgress());
            notify('Прогресс сброшен', 'rose');
          }}
          onClose={() => setShowSettings(false)}
        />
      )}

      {/* Floating Toast Notification */}
      {toast && (
        <div
          className={`animate-pop fixed right-5 bottom-5 z-50 rounded-2xl border px-4 py-3 text-xs font-bold shadow-2xl backdrop-blur-md ${
            toast.tone === 'emerald'
              ? 'border-emerald-400/50 bg-emerald-950/90 text-emerald-100'
              : toast.tone === 'rose'
                ? 'border-rose-400/50 bg-rose-950/90 text-rose-100'
                : 'border-amber-400/50 bg-amber-950/90 text-amber-100'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}

export default App;
