import express, { type Request, type Response, type NextFunction } from 'express';
import compression from 'compression';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const MODEL_NAME = 'gemini-4-hydrogen';

const VALID_REGISTERS = new Set([
  'нейтральне',
  'розмовне',
  'офіційне',
  'сленг',
  'грубе',
  'застаріле',
]);

const VALID_FREQ = new Set(['Дуже часто', 'Часто', 'Інколи', 'Рідко']);
const VALID_SPOKEN = new Set(['дуже часто', 'часто', 'інколи', 'рідко']);
const VALID_CAT_TYPES = new Set(['тема', 'тип', 'рівень', 'ситуація']);

// Shared server-side Gemini client (created lazily so env updates take effect cleanly)
let cachedClient: { key: string; ai: GoogleGenAI } | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  if (cachedClient && cachedClient.key === apiKey) return cachedClient.ai;
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  cachedClient = { key: apiKey, ai };
  return ai;
}

// Simple per-IP sliding-window rate limiter for AI endpoints
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 40;
const ipHits = new Map<string, number[]>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const prev = ipHits.get(ip) || [];
  const recent = prev.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_REQUESTS) {
    ipHits.set(ip, recent);
    return false;
  }
  recent.push(now);
  ipHits.set(ip, recent);
  if (ipHits.size > 500) {
    for (const [k, list] of ipHits.entries()) {
      if (list.every((ts) => now - ts >= RATE_WINDOW_MS)) ipHits.delete(k);
    }
  }
  return true;
}

// Fast in-memory LRU response cache for identical lookups
interface CachedAiEntry {
  data: Record<string, unknown>;
  storedAt: number;
}
const CACHE_MAX = 200;
const CACHE_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const wordAnalysisCache = new Map<string, CachedAiEntry>();

function readCache(key: string): Record<string, unknown> | null {
  const hit = wordAnalysisCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.storedAt > CACHE_TTL_MS) {
    wordAnalysisCache.delete(key);
    return null;
  }
  // Refresh LRU order
  wordAnalysisCache.delete(key);
  wordAnalysisCache.set(key, hit);
  return hit.data;
}

function writeCache(key: string, data: Record<string, unknown>) {
  if (wordAnalysisCache.size >= CACHE_MAX) {
    const oldestKey = wordAnalysisCache.keys().next().value;
    if (oldestKey) wordAnalysisCache.delete(oldestKey);
  }
  wordAnalysisCache.set(key, { data, storedAt: Date.now() });
}

const WORD_ANALYSIS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    en: {
      type: Type.STRING,
      description:
        'Normalized English word, slang term, phrasal verb, or colloquial expression. If the user typed Ukrainian, provide the most natural English equivalent (preferring colloquial/slang if the Ukrainian phrase is informal).',
    },
    uk: {
      type: Type.STRING,
      description:
        'Natural, accurate Ukrainian translation matching the tone (if slang/colloquial, give a vivid natural Ukrainian equivalent, optionally separated by commas for 2-3 close shades).',
    },
    literalUk: {
      type: Type.STRING,
      description:
        'Short literal translation in Ukrainian if this is slang, an idiom, or a phrasal verb whose literal meaning differs; otherwise empty string.',
    },
    ipa: {
      type: Type.STRING,
      description: 'Accurate IPA transcription enclosed in slashes, e.g. /ˈloʊ.kiː/.',
    },
    partOfSpeech: {
      type: Type.STRING,
      description:
        'Part of speech or expression type in English, e.g. slang, phrasal verb, idiom, colloquial phrase, noun, verb, adjective, adverb, interjection.',
    },
    register: {
      type: Type.STRING,
      description:
        'One of exactly: нейтральне, розмовне, офіційне, сленг, грубе, застаріле.',
    },
    isSlangOrColloquial: {
      type: Type.BOOLEAN,
      description:
        'True if the word/expression is slang, internet slang, conversational, idiom, or informal spoken English.',
    },
    toneNoteUk: {
      type: Type.STRING,
      description:
        'Very concise vibe/tone label in Ukrainian (3-8 words), e.g. "живий сленг · друзі, TikTok, серіали" or "нейтральна розмовна мова · робота й побут".',
    },
    whenUsedUk: {
      type: Type.STRING,
      description:
        'Clear, practical explanation in Ukrainian (2-3 sentences max) of WHEN, WHERE, and with WHOM native speakers actually use this word/phrase (movies, texting, casual chats, sarcasm, workplace small talk, etc.) and what emotion/nuance it conveys.',
    },
    avoidWhenUk: {
      type: Type.STRING,
      description:
        'Short Ukrainian warning (1 sentence) about when NOT to use it or a common mistake Ukrainian learners make; empty string if none.',
    },
    formalAlternativeEn: {
      type: Type.STRING,
      description:
        'A more polite or formal English equivalent if the word is slang/informal/rude; otherwise empty string.',
    },
    casualAlternativeEn: {
      type: Type.STRING,
      description:
        'A more natural spoken/slang English equivalent if the input is formal or textbook; otherwise empty string.',
    },
    frequencyLabel: {
      type: Type.STRING,
      description: 'One of exactly: Дуже часто, Часто, Інколи, Рідко.',
    },
    spokenUsage: {
      type: Type.STRING,
      description: 'One of exactly: дуже часто, часто, інколи, рідко.',
    },
    examples: {
      type: Type.ARRAY,
      description: '2 to 3 natural, vivid real-life spoken or chat examples.',
      items: {
        type: Type.OBJECT,
        properties: {
          en: { type: Type.STRING },
          uk: { type: Type.STRING },
          situationUk: {
            type: Type.STRING,
            description: 'Tiny 2-5 word label in Ukrainian, e.g. "у переписці з другом", "на робочому дзвінку", "в кіно / діалозі".',
          },
        },
        required: ['en', 'uk', 'situationUk'],
      },
    },
    synonyms: {
      type: Type.ARRAY,
      description: 'Up to 4 useful synonyms or close expressions with Ukrainian translation and nuance.',
      items: {
        type: Type.OBJECT,
        properties: {
          synonymEn: { type: Type.STRING },
          translationUk: { type: Type.STRING },
          nuanceUk: { type: Type.STRING },
        },
        required: ['synonymEn', 'translationUk', 'nuanceUk'],
      },
    },
    antonyms: {
      type: Type.ARRAY,
      description: 'Up to 3 English antonyms (empty array if none apply).',
      items: { type: Type.STRING },
    },
    collocations: {
      type: Type.ARRAY,
      description: 'Up to 4 real English chunks/collocations using this word or phrase.',
      items: { type: Type.STRING },
    },
    categories: {
      type: Type.ARRAY,
      description: '1 to 3 compact tags matching app categories.',
      items: {
        type: Type.OBJECT,
        properties: {
          name: {
            type: Type.STRING,
            description:
              'Tag name in Ukrainian or CEFR level (e.g. "розмовна фраза", "ідіома", "фразове дієслово", "слово", "емоції", "стосунки", "робота", "кіно та сценарії", "B2", "C1").',
          },
          type: {
            type: Type.STRING,
            description: 'One of exactly: тема, тип, рівень, ситуація.',
          },
        },
        required: ['name', 'type'],
      },
    },
  },
  required: [
    'en',
    'uk',
    'literalUk',
    'ipa',
    'partOfSpeech',
    'register',
    'isSlangOrColloquial',
    'toneNoteUk',
    'whenUsedUk',
    'avoidWhenUk',
    'formalAlternativeEn',
    'casualAlternativeEn',
    'frequencyLabel',
    'spokenUsage',
    'examples',
    'synonyms',
    'antonyms',
    'collocations',
    'categories',
  ],
};

function sanitizeIpa(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.startsWith('/') && s.endsWith('/')) return s;
  const cleaned = s.replace(/^[\[\(\/]+|[\]\)\/]+$/g, '').trim();
  return cleaned ? `/${cleaned}/` : '';
}

function normalizeAnalysisPayload(parsed: Record<string, unknown>) {
  const registerRaw = String(parsed.register || 'нейтральне').trim().toLowerCase();
  const register = VALID_REGISTERS.has(registerRaw) ? registerRaw : 'розмовне';

  const freqRaw = String(parsed.frequencyLabel || 'Часто').trim();
  const frequencyLabel = VALID_FREQ.has(freqRaw) ? freqRaw : 'Часто';

  const spokenRaw = String(parsed.spokenUsage || 'часто').trim().toLowerCase();
  const spokenUsage = VALID_SPOKEN.has(spokenRaw) ? spokenRaw : 'часто';

  const rawExamples = Array.isArray(parsed.examples) ? parsed.examples : [];
  const examples = rawExamples
    .slice(0, 3)
    .map((item) => {
      const obj = (item || {}) as Record<string, unknown>;
      return {
        en: String(obj.en || '').trim(),
        uk: String(obj.uk || '').trim(),
        situationUk: String(obj.situationUk || '').trim(),
      };
    })
    .filter((ex) => ex.en.length > 0);

  const rawSynonyms = Array.isArray(parsed.synonyms) ? parsed.synonyms : [];
  const synonyms = rawSynonyms
    .slice(0, 4)
    .map((item) => {
      const obj = (item || {}) as Record<string, unknown>;
      return {
        synonymEn: String(obj.synonymEn || '').trim(),
        translationUk: String(obj.translationUk || '').trim(),
        nuanceUk: String(obj.nuanceUk || '').trim(),
      };
    })
    .filter((s) => s.synonymEn.length > 0);

  const antonyms = (Array.isArray(parsed.antonyms) ? parsed.antonyms : [])
    .map((x) => String(x || '').trim())
    .filter(Boolean)
    .slice(0, 3);

  const collocations = (Array.isArray(parsed.collocations) ? parsed.collocations : [])
    .map((x) => String(x || '').trim())
    .filter(Boolean)
    .slice(0, 4);

  const rawCats = Array.isArray(parsed.categories) ? parsed.categories : [];
  const categories = rawCats
    .slice(0, 3)
    .map((item) => {
      const obj = (item || {}) as Record<string, unknown>;
      const type = String(obj.type || 'тип').trim();
      return {
        name: String(obj.name || '').trim(),
        type: (VALID_CAT_TYPES.has(type) ? type : 'тип') as 'тема' | 'тип' | 'рівень' | 'ситуація',
      };
    })
    .filter((c) => c.name.length > 0);

  return {
    en: String(parsed.en || '').trim(),
    uk: String(parsed.uk || '').trim(),
    literalUk: String(parsed.literalUk || '').trim(),
    ipa: sanitizeIpa(parsed.ipa),
    partOfSpeech: String(parsed.partOfSpeech || '').trim(),
    register,
    isSlangOrColloquial:
      Boolean(parsed.isSlangOrColloquial) ||
      register === 'сленг' ||
      register === 'розмовне' ||
      register === 'грубе',
    toneNoteUk: String(parsed.toneNoteUk || '').trim(),
    whenUsedUk: String(parsed.whenUsedUk || '').trim(),
    avoidWhenUk: String(parsed.avoidWhenUk || '').trim(),
    formalAlternativeEn: String(parsed.formalAlternativeEn || '').trim(),
    casualAlternativeEn: String(parsed.casualAlternativeEn || '').trim(),
    frequencyLabel,
    spokenUsage,
    examples,
    synonyms,
    antonyms,
    collocations,
    categories,
  };
}

function classifyGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const statusMatch =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : NaN;

  if (
    statusMatch === 403 ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('API_KEY_INVALID') ||
    raw.includes('API key not valid')
  ) {
    return {
      status: 403,
      message:
        'Ключ Gemini API відхилено або недійсний. Перевір налаштування ключа в Settings > Secrets.',
    };
  }
  if (statusMatch === 429 || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        'Перевищено ліміт запитів AI (429). Зачекай хвилинку або підключи ключ із вищою квотою в Settings > Secrets.',
    };
  }
  if (statusMatch === 404 || raw.includes('NOT_FOUND')) {
    return {
      status: 404,
      message: 'Модель AI тимчасово недоступна (404). Спробуй ще раз пізніше.',
    };
  }
  if (statusMatch === 400) {
    return {
      status: 400,
      message: 'Не вдалося обробити запит. Спробуй сформулювати слово або фразу коротше.',
    };
  }
  return {
    status: 502,
    message: 'Тимчасова помилка з’єднання з AI. Спробуй ще раз за кілька секунд.',
  };
}

async function generateWithRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: unknown }).status)
          : NaN;
      const isTransient = status === 503 || status === 504 || status === 500 || Number.isNaN(status);
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 450 * attempt));
    }
  }
  throw lastErr;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Fast gzip compression for assets and API JSON
  app.use(compression());
  app.use(express.json({ limit: '512kb' }));

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // CORS for /api/ai/* so a static GitHub Pages build can optionally point VITE_AI_API_URL to Cloud Run
  app.use('/api/ai', (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get('/api/ai/status', (_req: Request, res: Response) => {
    const available = Boolean((process.env.GEMINI_API_KEY || '').trim());
    res.json({ available, model: MODEL_NAME });
  });

  app.post('/api/ai/explain-word', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Забагато запитів за хвилину. Зачекай трохи й спробуй знову.',
      });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const rawQuery = String(body.query || '').trim().replace(/\s+/g, ' ');
    const rawContext = String(body.context || '').trim().replace(/\s+/g, ' ');
    const accent = body.accent === 'UK' ? 'UK' : 'US';

    if (!rawQuery) {
      res.status(400).json({ error: 'Введи слово, фразу або сленг для аналізу.' });
      return;
    }
    if (rawQuery.length > 180) {
      res.status(400).json({ error: 'Запит задовгий (максимум 180 символів).' });
      return;
    }
    if (rawContext.length > 300) {
      res.status(400).json({ error: 'Контекст задовгий (максимум 300 символів).' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'AI-ключ не налаштований на сервері. Додай GEMINI_API_KEY у Settings > Secrets (Google Cloud).',
      });
      return;
    }

    const cacheKey = `${accent}::${rawQuery.toLowerCase()}::${rawContext.toLowerCase()}`;
    const cached = readCache(cacheKey);
    if (cached) {
      res.json({ analysis: cached, cached: true });
      return;
    }

    try {
      const promptLines = [
        `Analyze this word, phrase, idiom, or slang expression for a Ukrainian English learner (level B2→C1): "${rawQuery}".`,
        rawContext ? `Optional context where the learner heard/saw it: "${rawContext}".` : '',
        `Preferred IPA accent: ${accent === 'UK' ? 'British (RP)' : 'American (General American)'}.`,
        'If the user typed English with a small typo, quietly normalize it to the correct English expression.',
        'If the user typed Ukrainian (e.g. a slang or conversational phrase), translate it to the most natural modern English equivalent (spoken/slang when appropriate).',
        'Pay special attention to real-world slang, Gen-Z / internet phrases, movie dialogue, phrasal verbs, and spoken nuances.',
        'Explain CLEARLY in lively, modern Ukrainian WHEN and WHERE native speakers actually say this (e.g. texting friends, TikTok, movies, sarcastic tone, workplace small talk, etc.).',
        'Return strictly valid JSON matching the schema.',
      ].filter(Boolean);

      const response = await generateWithRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: promptLines.join('\n'),
          config: {
            systemInstruction:
              'You are a sharp, modern bilingual English–Ukrainian linguist specializing in real spoken English, slang, idioms, phrasal verbs, and film/series dialogue. Be concise, accurate, natural, and practical. Never invent fake IPA.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: WORD_ANALYSIS_SCHEMA,
          },
        })
      );

      const text = (response.text ?? '').trim();
      if (!text) {
        res.status(502).json({ error: 'AI повернув порожню відповідь. Спробуй ще раз.' });
        return;
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        res.status(502).json({ error: 'Не вдалося розібрати відповідь AI. Спробуй ще раз.' });
        return;
      }

      const analysis = normalizeAnalysisPayload(parsed);
      if (!analysis.en && !analysis.uk) {
        res.status(502).json({ error: 'Не вдалося визначити слово. Спробуй уточнити запит.' });
        return;
      }

      writeCache(cacheKey, analysis);
      res.json({ analysis, cached: false });
    } catch (err) {
      console.error('[AI explain-word error]', err);
      const mapped = classifyGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const assetsDir = path.join(distDir, 'assets');
    if (fs.existsSync(assetsDir)) {
      app.use(
        '/assets',
        express.static(assetsDir, {
          immutable: true,
          maxAge: '1y',
        })
      );
    }
    app.use(
      express.static(distDir, {
        maxAge: '1h',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html') || filePath.endsWith('sw.js') || filePath.endsWith('sw-notifications.js')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Daily Rhythm server running on http://0.0.0.0:${PORT} (${IS_PROD ? 'prod' : 'dev'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
