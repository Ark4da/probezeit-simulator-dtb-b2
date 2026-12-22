import React, { useState } from 'react';
import { CheckCircle2, RotateCcw, ShieldCheck, Skull, Trash2, XCircle } from 'lucide-react';
import type { GraveyardItem } from '../types/dtb';

interface GraveyardViewProps {
  graveyard: Record<string, GraveyardItem>;
  onPracticeResult: (key: string, correct: boolean) => void;
  onRemoveItem: (key: string) => void;
}

export const GraveyardView: React.FC<GraveyardViewProps> = ({
  graveyard,
  onPracticeResult,
  onRemoveItem,
}) => {
  const items = Object.values(graveyard).sort((a, b) => a.nextReviewAt - b.nextReviewAt);
  const [activeKey, setActiveKey] = useState<string | null>(items[0]?.key || null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const activeItem = items.find((i) => i.key === activeKey) || items[0] || null;

  const handleChoose = (optId: string) => {
    if (!activeItem || selectedId) return;
    setSelectedId(optId);
    const chosen = activeItem.options.find((o) => o.id === optId);
    onPracticeResult(activeItem.key, Boolean(chosen?.isCorrect));
  };

  const handleNext = () => {
    setSelectedId(null);
    if (!activeItem) return;
    const remaining = items.filter((i) => i.key !== activeItem.key);
    setActiveKey(remaining[0]?.key || items[0]?.key || null);
  };

  if (items.length === 0) {
    return (
      <div className="os-window animate-pop mx-auto max-w-2xl rounded-3xl p-10 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
          <ShieldCheck className="h-8 w-8" />
        </div>
        <h2 className="mt-4 text-xl font-extrabold text-white">Кладбище ошибок пусто!</h2>
        <p className="mt-2 text-sm text-slate-400">
          Все проваленные вопросы из <strong>Lesen</strong>, <strong>Beschwerde</strong>,{' '}
          <strong>Sprachbausteine</strong> и <strong>Hören</strong> автоматически попадают сюда на
          интервальную пересдачу (SRS). Ответь дважды правильно — и ошибка будет искуплена!
        </p>
      </div>
    );
  }

  return (
    <div className="animate-pop grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left list of Graveyard items */}
      <div className="os-window space-y-3 rounded-2xl p-4 lg:col-span-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Skull className="h-5 w-5 text-rose-400" />
            <h2 className="text-sm font-bold text-white">Кладбище ошибок ({items.length})</h2>
          </div>
          <span className="font-mono text-[11px] text-slate-400">SRS · 2 верных = выход</span>
        </div>

        <div className="max-h-[540px] space-y-2 overflow-y-auto pr-1">
          {items.map((item) => {
            const isActive = activeItem?.key === item.key;
            return (
              <div
                key={item.key}
                onClick={() => {
                  setActiveKey(item.key);
                  setSelectedId(null);
                }}
                className={`cursor-pointer rounded-xl border p-3 transition ${
                  isActive
                    ? 'border-rose-400/60 bg-rose-500/15'
                    : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-[10px] font-bold text-rose-300 uppercase">
                    {item.sourceLabel}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveItem(item.key);
                    }}
                    className="text-slate-500 hover:text-rose-400"
                    title="Убрать из кладбища"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="mt-1 line-clamp-2 text-xs text-slate-200">{item.question}</p>
                <div className="mt-2 flex items-center justify-between text-[10px] text-slate-400">
                  <span>Ошибок: {item.wrongCount}</span>
                  <span className="font-mono text-emerald-300">
                    Искупление: {item.redeemStreak} / 2
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right retest arena */}
      <div className="os-window space-y-5 rounded-2xl p-6 lg:col-span-8">
        {activeItem && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <div className="font-mono text-xs text-rose-300">{activeItem.sourceLabel}</div>
                <h3 className="mt-1 text-base font-bold text-white">{activeItem.question}</h3>
              </div>
              <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono text-xs text-emerald-300">
                Прогресс: {activeItem.redeemStreak} / 2
              </span>
            </div>

            {activeItem.contextSnippet && (
              <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/75 p-4 text-xs leading-relaxed text-slate-300 whitespace-pre-wrap">
                {activeItem.contextSnippet}
              </div>
            )}

            <div className="space-y-2.5">
              {activeItem.options.map((opt) => {
                const isSelected = selectedId === opt.id;
                let style =
                  'border-slate-700/80 bg-slate-900/70 text-slate-200 hover:border-amber-400/50';
                if (selectedId) {
                  if (opt.isCorrect) style = 'border-emerald-500 bg-emerald-500/15 text-emerald-100';
                  else if (isSelected) style = 'border-rose-500 bg-rose-500/15 text-rose-100';
                  else style = 'border-slate-800 bg-slate-950/40 text-slate-500';
                }

                return (
                  <button
                    key={opt.id}
                    onClick={() => handleChoose(opt.id)}
                    disabled={Boolean(selectedId)}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${style}`}
                  >
                    <span>
                      <span className="mr-2 font-mono font-bold uppercase text-amber-300">
                        {opt.id})
                      </span>
                      {opt.text}
                    </span>
                    {selectedId && opt.isCorrect && (
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                    )}
                    {selectedId && isSelected && !opt.isCorrect && (
                      <XCircle className="h-5 w-5 shrink-0 text-rose-400" />
                    )}
                  </button>
                );
              })}
            </div>

            {selectedId && (
              <div className="flex justify-end">
                <button
                  onClick={handleNext}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-amber-300"
                >
                  <RotateCcw className="h-4 w-4" />
                  Следующая ошибка
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
