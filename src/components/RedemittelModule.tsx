import React, { useMemo, useState } from 'react';
import { BookmarkCheck, Check, Copy, Search } from 'lucide-react';
import { redemittelDB } from '../lib/db';

interface RedemittelModuleProps {
  onVisited: () => void;
}

export const RedemittelModule: React.FC<RedemittelModuleProps> = ({ onVisited }) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('Все');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  React.useEffect(() => {
    onVisited();
  }, [onVisited]);

  const categories = useMemo(
    () => ['Все', ...Array.from(new Set(redemittelDB.map((p) => p.category)))],
    []
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return redemittelDB.filter((p) => {
      if (category !== 'Все' && p.category !== category) return false;
      if (!q) return true;
      return (
        p.de.toLowerCase().includes(q) ||
        p.ru.toLowerCase().includes(q) ||
        p.subcategory.toLowerCase().includes(q)
      );
    });
  }, [query, category]);

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  return (
    <div className="animate-pop space-y-4">
      <div className="os-window flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex items-center gap-2">
          <BookmarkCheck className="h-5 w-5 text-indigo-400" />
          <h2 className="text-base font-bold text-white">Справочник Redemittel (DTB B2)</h2>
          <span className="rounded-md bg-indigo-500/15 px-2 py-0.5 font-mono text-xs text-indigo-300">
            {filtered.length} фраз
          </span>
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск по DE / RU (напр. Rabatt, Einerseits)..."
            className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2 pr-3 pl-9 text-xs text-slate-100 placeholder-slate-500 focus:border-indigo-400 focus:outline-none"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {categories.map((cat) => (
          <button
            key={cat}
            onClick={() => setCategory(cat)}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
              category === cat
                ? 'bg-indigo-500 text-white shadow-md shadow-indigo-500/25'
                : 'border border-slate-800 bg-slate-900 text-slate-300 hover:border-indigo-400/50'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {filtered.map((p) => (
          <div
            key={p.id}
            className="os-card flex flex-col justify-between rounded-2xl p-4"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-indigo-500/20 px-2 py-0.5 text-[10px] font-bold text-indigo-300 uppercase">
                    {p.category}
                  </span>
                  <span className="text-[11px] font-semibold text-amber-300">{p.subcategory}</span>
                </div>
                <span className="font-mono text-[10px] text-slate-500">PDF S. {p.sourcePage}</span>
              </div>
              <p className="mt-2.5 text-sm font-semibold leading-relaxed text-slate-100">{p.de}</p>
              <p className="mt-1.5 text-xs text-slate-400">{p.ru}</p>
            </div>

            <div className="mt-3 flex justify-end border-t border-slate-800/70 pt-2.5">
              <button
                onClick={() => handleCopy(p.id, p.de)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:border-indigo-400/50 hover:text-white"
              >
                {copiedId === p.id ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" /> Скопировано
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" /> Копировать DE
                  </>
                )}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
