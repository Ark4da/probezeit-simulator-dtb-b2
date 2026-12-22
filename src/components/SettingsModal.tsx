import React, { useState } from 'react';
import { Check, KeyRound, RotateCcw, Sparkles, X } from 'lucide-react';
import type { UserSettings } from '../types/dtb';

interface SettingsModalProps {
  settings: UserSettings;
  onSave: (next: UserSettings) => void;
  onResetProgress: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onSave,
  onResetProgress,
  onClose,
}) => {
  const [apiKey, setApiKey] = useState(settings.geminiApiKey);
  const [model, setModel] = useState(settings.geminiModel || 'gemini-2.5-flash');
  const [ttsRate, setTtsRate] = useState(settings.ttsRate || 1.0);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      ...settings,
      geminiApiKey: apiKey.trim(),
      geminiModel: model,
      ttsRate,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="os-window animate-pop w-full max-w-lg rounded-2xl p-6">
        <div className="mb-5 flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-100">Настройки Firma-OS</h2>
              <p className="text-xs text-slate-400">
                Gemini AI-экзаменатор (опционально) и параметры тренажёра
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <Sparkles className="h-3.5 w-3.5 text-amber-400" />
              Gemini API Key (хранится только в вашем localStorage)
            </label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="AIzaSy..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 font-mono text-sm text-slate-100 placeholder-slate-600 focus:border-amber-400 focus:outline-none"
            />
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
              Если ключ введён, в режимах <strong>Beschwerde</strong>, <strong>Forumsbeitrag</strong> и{' '}
              <strong>Sprechen</strong> активируется кнопка «Оценить по критериям DTB B2». Без ключа всё
              работает 100% оффлайн с эталонными Musterlösung.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Модель Gemini
              </label>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
              >
                <option value="gemini-2.5-flash">gemini-2.5-flash (Рекомендуется)</option>
                <option value="gemini-2.0-flash">gemini-2.0-flash</option>
                <option value="gemini-3.8-flash">gemini-3.8-flash</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Скорость озвучки (Hören TTS)
              </label>
              <select
                value={ttsRate}
                onChange={(e) => setTtsRate(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
              >
                <option value={0.85}>0.85x (Медленно)</option>
                <option value={1.0}>1.0x (Стандарт)</option>
                <option value={1.15}>1.15x (Экзамен-хард)</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-slate-800 pt-4">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Сбросить прогресс
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onResetProgress();
                    setConfirmReset(false);
                    onClose();
                  }}
                  className="rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white hover:bg-rose-500"
                >
                  Точно сбросить!
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="text-xs text-slate-400 hover:text-slate-200"
                >
                  Отмена
                </button>
              </div>
            )}

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-4 py-2 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:brightness-110"
            >
              <Check className="h-4 w-4" />
              Сохранить
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
