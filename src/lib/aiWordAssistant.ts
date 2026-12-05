export interface AiWordExample {
  en: string;
  uk: string;
  situationUk: string;
}

export interface AiWordSynonym {
  synonymEn: string;
  translationUk: string;
  nuanceUk: string;
}

export interface AiWordCategory {
  name: string;
  type: 'тема' | 'тип' | 'рівень' | 'ситуація';
}

export interface AiWordAnalysis {
  en: string;
  uk: string;
  literalUk: string;
  ipa: string;
  partOfSpeech: string;
  register: 'нейтральне' | 'розмовне' | 'офіційне' | 'сленг' | 'грубе' | 'застаріле';
  isSlangOrColloquial: boolean;
  toneNoteUk: string;
  whenUsedUk: string;
  avoidWhenUk: string;
  formalAlternativeEn: string;
  casualAlternativeEn: string;
  frequencyLabel: 'Дуже часто' | 'Часто' | 'Інколи' | 'Рідко';
  spokenUsage: 'дуже часто' | 'часто' | 'інколи' | 'рідко';
  examples: AiWordExample[];
  synonyms: AiWordSynonym[];
  antonyms: string[];
  collocations: string[];
  categories: AiWordCategory[];
}

export interface AiServerStatus {
  reachable: boolean;
  available: boolean;
  model?: string;
}

const AI_ENABLED_STORAGE_KEY = 'rytm_dnya_ai_enabled_v1';
const clientAnalysisCache = new Map<string, AiWordAnalysis>();

export function getStoredAiEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(AI_ENABLED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setStoredAiEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AI_ENABLED_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage quota errors
  }
}

export function getAiApiBaseUrl(): string {
  const envUrl = String(import.meta.env.VITE_AI_API_URL || '').trim();
  if (!envUrl) return '';
  return envUrl.replace(/\/+$/, '');
}

export async function checkAiServerStatus(): Promise<AiServerStatus> {
  const base = getAiApiBaseUrl();
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(`${base}/api/ai/status`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) {
      return { reachable: false, available: false };
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return { reachable: false, available: false };
    }
    const data = (await res.json()) as { available?: boolean; model?: string };
    return {
      reachable: true,
      available: Boolean(data.available),
      model: data.model,
    };
  } catch {
    return { reachable: false, available: false };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function analyzeWordWithAi(params: {
  query: string;
  context?: string;
  accent?: 'US' | 'UK';
}): Promise<{ analysis: AiWordAnalysis; cached: boolean }> {
  const query = params.query.trim().replace(/\s+/g, ' ');
  const context = (params.context || '').trim().replace(/\s+/g, ' ');
  const accent = params.accent === 'UK' ? 'UK' : 'US';

  if (!query) {
    throw new Error('Введи слово, фразу або сленг для аналізу.');
  }

  const cacheKey = `${accent}::${query.toLowerCase()}::${context.toLowerCase()}`;
  const localHit = clientAnalysisCache.get(cacheKey);
  if (localHit) {
    return { analysis: localHit, cached: true };
  }

  const base = getAiApiBaseUrl();
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 25_000);

  try {
    const res = await fetch(`${base}/api/ai/explain-word`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, context, accent }),
      signal: controller.signal,
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error(
        'AI-сервер недоступний на статичному GitHub Pages. Відкрий застосунок через Google Cloud (швидкий хостинг) для роботи AI.'
      );
    }

    const payload = (await res.json()) as {
      analysis?: AiWordAnalysis;
      cached?: boolean;
      error?: string;
    };

    if (!res.ok || !payload.analysis) {
      throw new Error(
        payload.error || 'Не вдалося отримати відповідь від AI. Спробуй ще раз.'
      );
    }

    clientAnalysisCache.set(cacheKey, payload.analysis);
    return { analysis: payload.analysis, cached: Boolean(payload.cached) };
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('AI відповідає занадто довго. Перевір інтернет і спробуй ще раз.');
    }
    if (err instanceof TypeError) {
      throw new Error(
        'Немає зв’язку з AI-сервером. Перевір інтернет або відкрий версію на Google Cloud.'
      );
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

export function buildUsageNoteFromAi(analysis: AiWordAnalysis): string {
  const parts: string[] = [];
  if (analysis.whenUsedUk) parts.push(analysis.whenUsedUk);
  if (analysis.literalUk) parts.push(`Дослівно: «${analysis.literalUk}».`);
  if (analysis.formalAlternativeEn) {
    parts.push(`Офіційніше: ${analysis.formalAlternativeEn}.`);
  }
  if (analysis.casualAlternativeEn) {
    parts.push(`Розмовніше: ${analysis.casualAlternativeEn}.`);
  }
  return parts.join(' ').trim();
}

export function buildWordPayloadFromAiAnalysis(
  analysis: AiWordAnalysis,
  options?: {
    whereFound?: string;
    allowAppendMeaning?: boolean;
  }
) {
  const cats = [...(analysis.categories || [])];
  if (
    analysis.isSlangOrColloquial &&
    !cats.some((c) => c.type === 'тип')
  ) {
    cats.push({ name: 'розмовна фраза', type: 'тип' });
  }

  return {
    en: analysis.en,
    uk: analysis.uk,
    ipa: analysis.ipa,
    partOfSpeech: analysis.partOfSpeech,
    register: analysis.register || 'розмовне',
    usageUk: buildUsageNoteFromAi(analysis),
    examples: analysis.examples.map((ex) => ({
      en: ex.en,
      uk: ex.situationUk ? `${ex.uk} (${ex.situationUk})` : ex.uk,
    })),
    collocations: analysis.collocations,
    similarMistakes: analysis.avoidWhenUk ? [analysis.avoidWhenUk] : [],
    synonyms: analysis.synonyms,
    antonyms: analysis.antonyms,
    frequencyLabel: analysis.frequencyLabel || 'Часто',
    spokenUsage: analysis.spokenUsage || 'часто',
    whereFound: options?.whereFound?.trim() || (analysis.register === 'сленг' ? 'AI · сленг' : 'AI · розмовне'),
    dataSource: 'ai_verified',
    aiVerified: true,
    autoVerify: false,
    isAiEstimated: false,
    isIpaAiGenerated: false,
    categories: cats,
    allowAppendMeaning: Boolean(options?.allowAppendMeaning),
  };
}
