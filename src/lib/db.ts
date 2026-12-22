import lesenRaw from '../data/lesen.json';
import beschwerdeRaw from '../data/beschwerde.json';
import sprachbausteineRaw from '../data/sprachbausteine.json';
import schreibenRaw from '../data/schreiben.json';
import hoerenRaw from '../data/hoeren.json';
import sprechenRaw from '../data/sprechen.json';
import redemittelRaw from '../data/redemittel.json';

import type {
  BeschwerdeTask,
  GraveyardItem,
  HoerenDatabase,
  LesenDatabase,
  QuickMixQuestion,
  RedemittelPhrase,
  SchreibenDatabase,
  SprachbausteineDatabase,
  SprechenDatabase,
} from '../types/dtb';

export const lesenDB = lesenRaw as unknown as LesenDatabase;
export const beschwerdeDB = (beschwerdeRaw as unknown as { tasks: BeschwerdeTask[] }).tasks;
export const sprachbausteineDB = sprachbausteineRaw as unknown as SprachbausteineDatabase;
export const schreibenDB = schreibenRaw as unknown as SchreibenDatabase;
export const hoerenDB = hoerenRaw as unknown as HoerenDatabase;
export const sprechenDB = sprechenRaw as unknown as SprechenDatabase;
export const redemittelDB = (redemittelRaw as unknown as { phrases: RedemittelPhrase[] }).phrases;

export interface DatabaseTotals {
  lesen: number;
  beschwerde: number;
  sprachbausteine: number;
  schreiben: number;
  hoeren: number;
  sprechen: number;
  allTrackable: number;
}

export function getDatabaseTotals(): DatabaseTotals {
  const lesen =
    lesenDB.teil1.length +
    lesenDB.teil2.length +
    lesenDB.teil3.length +
    lesenDB.teil4.length;
  const beschwerde = beschwerdeDB.length;
  const sprachbausteine = sprachbausteineDB.teil1.length + sprachbausteineDB.teil2.length;
  const schreiben = schreibenDB.forumsbeitrag.length;
  const hoeren =
    hoerenDB.teil1.length +
    hoerenDB.teil2.length +
    hoerenDB.teil3.length +
    hoerenDB.teil4.length +
    hoerenDB.telefonnotiz.length;
  const sprechen =
    sprechenDB.teil1.topics.length +
    Math.min(20, sprechenDB.teil2.topics.length) +
    Math.min(20, sprechenDB.teil3.situations.length);

  return {
    lesen,
    beschwerde,
    sprachbausteine,
    schreiben,
    hoeren,
    sprechen,
    allTrackable: lesen + beschwerde + sprachbausteine + hoeren + Math.min(25, schreiben) + 20,
  };
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Assemble a 4-question "Смена на 5 минут" (Daily Mix):
 *   - Up to 2 due/recent items from the Error Graveyard
 *   - Remaining slots filled with diverse modules (Lesen T2/T4, Beschwerde MC, Sprachbausteine T2, Hören T1/T3/T4)
 */
export function buildDailyMix(graveyard: Record<string, GraveyardItem>): QuickMixQuestion[] {
  const mix: QuickMixQuestion[] = [];
  const usedKeys = new Set<string>();

  // 1. Pull up to 2 items from the Graveyard (prioritize earliest nextReviewAt)
  const graveyardItems = Object.values(graveyard).sort((a, b) => a.nextReviewAt - b.nextReviewAt);
  for (const g of graveyardItems.slice(0, 2)) {
    mix.push({
      key: g.key,
      module: g.module,
      sourceLabel: `Кладбище ошибок · ${g.sourceLabel}`,
      contextTitle: g.sourceLabel,
      contextSnippet: g.contextSnippet || 'Повторная проверка ошибки из архива Probezeit.',
      question: g.question,
      options: g.options,
      isFromGraveyard: true,
    });
    usedKeys.add(g.key);
  }

  // 2. Candidate pools from 4 distinct modules
  const pools: QuickMixQuestion[][] = [];

  // Pool A: Lesen Teil 2 & Teil 4
  const lesenPool: QuickMixQuestion[] = [];
  for (const v of lesenDB.teil2) {
    for (const q of v.questions) {
      if (!q.options.some((o) => o.isCorrect)) continue;
      lesenPool.push({
        key: `${v.id}_q${q.number}_${q.isNewVariant ? 'new' : 'orig'}`,
        module: 'lesen',
        sourceLabel: `Lesen Teil 2 · S. ${v.page} (${v.title || 'Text'})`,
        contextTitle: `${v.title || 'Willkommensmappe'} (${v.variant || 'Var.'})`,
        contextSnippet: v.text,
        question: `${q.number}. ${q.question}`,
        options: q.options,
        isNewVariant: q.isNewVariant,
        variantLabel: q.variantLabel,
      });
    }
  }
  for (const v of lesenDB.teil4) {
    for (const q of v.questions) {
      if (!q.options.some((o) => o.isCorrect)) continue;
      lesenPool.push({
        key: `${v.id}_q${q.number}_${q.isNewVariant ? 'new' : 'orig'}`,
        module: 'lesen',
        sourceLabel: `Lesen Teil 4 · S. ${v.pages[0]} (${v.topicHint || 'Protokoll'})`,
        contextTitle: v.topicHint || v.header,
        contextSnippet: v.protocolText,
        question: `${q.number}. ${q.question}`,
        options: q.options,
        isNewVariant: q.isNewVariant,
        variantLabel: q.variantLabel,
      });
    }
  }
  pools.push(shuffle(lesenPool));

  // Pool B: Beschwerde MC
  const beschwerdePool: QuickMixQuestion[] = [];
  for (const t of beschwerdeDB) {
    for (const q of t.questions) {
      if (!q.options.some((o) => o.isCorrect)) continue;
      beschwerdePool.push({
        key: `${t.id}_q${q.number}_${q.isNewVariant ? 'new' : 'orig'}`,
        module: 'beschwerde',
        sourceLabel: `Beschwerde · S. ${t.page} (${t.topic})`,
        contextTitle: `Beschwerde: ${t.topic}`,
        contextSnippet: t.customerComplaint?.text || t.colleagueEmail?.text || '',
        question: `${q.number}. ${q.question}`,
        options: q.options,
        isNewVariant: q.isNewVariant,
        variantLabel: q.variantLabel,
      });
    }
  }
  pools.push(shuffle(beschwerdePool));

  // Pool C: Sprachbausteine Teil 2 gaps
  const sbPool: QuickMixQuestion[] = [];
  for (const v of sprachbausteineDB.teil2) {
    for (const g of v.gaps) {
      if (!g.options.some((o) => o.isCorrect) || g.options.filter((o) => o.text !== '(—)').length < 2) {
        continue;
      }
      sbPool.push({
        key: `${v.id}_g${g.number}`,
        module: 'sprachbausteine',
        sourceLabel: `Sprachbausteine Teil 2 · S. ${v.page} (${v.title || 'Brief'})`,
        contextTitle: v.title || v.header,
        contextSnippet: v.textWithGaps.replace(`{{${g.number}}}`, ` [ ___ ${g.number} ___ ] `).replace(/\{\{\d+\}\}/g, ' [...] '),
        question: `Выберите правильное продолжение для пропуска № ${g.number}:`,
        options: g.options,
        isNewVariant: v.isNewVariant,
        variantLabel: v.greenNotes[0] || null,
      });
    }
  }
  pools.push(shuffle(sbPool));

  // Pool D: Hören Teil 4 voicemails
  const hoerenPool: QuickMixQuestion[] = [];
  for (const v of hoerenDB.teil4) {
    for (const m of v.messages) {
      if (!m.transcript) continue;
      for (const q of m.questions) {
        if (!q.options.some((o) => o.isCorrect)) continue;
        hoerenPool.push({
          key: `${v.id}_${m.label}_q${q.number}_${q.isNewVariant ? 'new' : 'orig'}`,
          module: 'hoeren',
          sourceLabel: `Hören Teil 4 · S. ${v.pages[0]} (${m.label})`,
          contextTitle: `Anrufbeantworter · ${m.label}`,
          contextSnippet: m.transcript,
          question: `${q.number}. ${q.question}`,
          options: q.options,
          isNewVariant: q.isNewVariant,
          variantLabel: q.variantLabel,
        });
      }
    }
  }
  pools.push(shuffle(hoerenPool));

  const targetCount = 4;
  for (const pool of shuffle(pools)) {
    if (mix.length >= targetCount) break;
    const pick = pool.find((item) => !usedKeys.has(item.key));
    if (pick) {
      mix.push(pick);
      usedKeys.add(pick.key);
    }
  }

  return mix;
}
