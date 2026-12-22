export interface AIEvaluationResult {
  score: number; // 0..10
  levelEstimate: string;
  leitpunkteStatus: { point: string; status: 'ok' | 'partial' | 'missing'; comment: string }[];
  registerFeedback: string;
  grammarFeedback: string[];
  correctedText: string;
  summaryRu: string;
}

export interface EvaluateRequest {
  apiKey: string;
  model?: string;
  mode: 'beschwerde' | 'forumsbeitrag' | 'sprechen';
  taskPrompt: string;
  requiredPoints?: string[];
  userText: string;
  sampleSolution?: string;
}

function buildPrompt(req: EvaluateRequest): string {
  const modeDescriptions: Record<EvaluateRequest['mode'], string> = {
    beschwerde:
      'DTB B2 (telc Deutsch-Test für den Beruf B2) — Lesen und Schreiben Teil 2: Antwort auf eine Kundenbeschwerde. Prüfe streng: offizielles Siezen, alle Leitpunkte aus der E-Mail des Vorgesetzten (WICHTIG: kein Rabatt erfinden, wenn nicht verlangt!), Höflichkeit, Entschuldigung, Erklärung, Lösung, Grammatik & B2-Wortschatz.',
    forumsbeitrag:
      'DTB B2 — Schreiben Teil 3: Forumsbeitrag im Firmen-Intranet. Prüfe: einheitlicher Stil (entweder konsequent Siezen ODER konsequent Duzen — Mischen ist ein schwerer Fehler!), eigene Meinung, Pro & Contra, eigenes Beispiel, konkreter Vorschlag/Kompromiss, B2-Konnektoren, Grammatik.',
    sprechen:
      'DTB B2 — Mündliche Prüfung (Sprechen). Prüfe den transkribierten Redebeitrag auf Aufgabenbewältigung, B2-Redemittel (Einerseits... andererseits, Meiner Meinung nach, Ich schlage vor...), Struktur, Natürlichkeit und Grammatik.',
  };

  const pointsText =
    req.requiredPoints && req.requiredPoints.length > 0
      ? `Pflichtpunkte / Leitpunkte:\n${req.requiredPoints.map((p, i) => `${i + 1}. ${p}`).join('\n')}`
      : 'Pflichtpunkte: Vollständige Aufgabenbewältigung nach DTB B2 Kriterien.';

  return `Du bist ein strenger, aber hilfsbereiter telc DTB B2 Prüfer.
Aufgabentyp: ${modeDescriptions[req.mode]}

Aufgabenstellung:
${req.taskPrompt}

${pointsText}

${req.sampleSolution ? `Musterlösung zur Orientierung:\n${req.sampleSolution}\n` : ''}
Text des Prüflings:
"""
${req.userText}
"""

Antworte AUSSCHLIESSLICH mit gültigem JSON (ohne Markdown-Codeblock) in exakt dieser Struktur:
{
  "score": 8,
  "levelEstimate": "B2 (bestanden)",
  "leitpunkteStatus": [
    { "point": "Punktname", "status": "ok", "comment": "Kurzes Feedback auf Russisch" }
  ],
  "registerFeedback": "Оценка делового регистра и стиля (Siezen/Duzen) на русском языке",
  "grammarFeedback": [
    "Конкретная ошибка -> правильный вариант (краткое пояснение на русском)"
  ],
  "correctedText": "Полный исправленный и улучшенный текст на уровне B2 на немецком языке",
  "summaryRu": "Краткое резюме экзаменатора на русском языке (2–3 предложения, что хорошо и что улучшить до 4 марта)"
}
status darf nur "ok", "partial" oder "missing" sein. score ist eine Zahl von 0 bis 10.`;
}

async function callModel(apiKey: string, model: string, prompt: string): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.25,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`HTTP ${res.status}: ${errText.slice(0, 240)}`);
  }

  const data = await res.json();
  const text: string | undefined = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error('Пустой ответ от Gemini API.');
  }
  return text;
}

export async function evaluateWithGemini(req: EvaluateRequest): Promise<AIEvaluationResult> {
  const apiKey = req.apiKey.trim();
  if (!apiKey) {
    throw new Error('Введите Gemini API Key в настройках (значок шестерёнки справа сверху).');
  }
  if (!req.userText.trim() || req.userText.trim().length < 15) {
    throw new Error('Напишите хотя бы пару предложений перед отправкой на проверку.');
  }

  const prompt = buildPrompt(req);
  const candidates = Array.from(
    new Set([req.model || 'gemini-2.5-flash', 'gemini-2.5-flash', 'gemini-2.0-flash'])
  );

  let lastErr: Error | null = null;
  for (const model of candidates) {
    try {
      const raw = await callModel(apiKey, model, prompt);
      const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned) as AIEvaluationResult;
      return {
        score: typeof parsed.score === 'number' ? parsed.score : 0,
        levelEstimate: parsed.levelEstimate || 'B2',
        leitpunkteStatus: Array.isArray(parsed.leitpunkteStatus) ? parsed.leitpunkteStatus : [],
        registerFeedback: parsed.registerFeedback || '',
        grammarFeedback: Array.isArray(parsed.grammarFeedback) ? parsed.grammarFeedback : [],
        correctedText: parsed.correctedText || '',
        summaryRu: parsed.summaryRu || '',
      };
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      // Only retry with fallback model on 404 / model-not-found
      if (!lastErr.message.includes('404')) {
        break;
      }
    }
  }

  throw lastErr || new Error('Не удалось связаться с Gemini API.');
}
