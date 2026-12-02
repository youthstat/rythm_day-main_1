import type { SynonymItem, WordItem } from '../types/app.ts';
import {
  cleanAndValidateCandidateTerm,
  cleanSpaces,
  findWordEquivalent,
  hasDigits,
  isValidIpaFormat,
  normalizePartOfSpeechStrict,
  STANDARD_WORD_FORMAT,
  stripListAndNumberNoise,
  validateUkrainianTranslation,
  type RejectedImportEntry,
} from './wordMatcherFormula.ts';

export interface ParsedWordEntry {
  term: string;
  translation: string;
  ipa: string;
  partOfSpeech: string;
  synonyms: string[];
  antonyms: string[];
  usage: string;
  formatIssues?: string[];
  rawLine?: string;
}

export interface BatchParseResult {
  entries: ParsedWordEntry[];
  rejected: RejectedImportEntry[];
  ignoredCount: number;
}

/** Нормалізує текст: прибирає зайві пробіли та уніфікує розділювач «—». */
export function normalizeSpaces(text: string): string {
  return cleanSpaces(text);
}

export function normalizeIpa(raw: string | null | undefined): string {
  const cleaned = normalizeSpaces(String(raw || ''));
  if (!cleaned) return '';
  const inner = cleaned.replace(/^\[|\]$/g, '').replace(/^\/|\/$/g, '').trim();
  if (!inner) return '';
  return `/${inner}/`;
}

export function stripToTermKey(term: string): string {
  return normalizeSpaces(term).toLowerCase();
}

export function stripToPosKey(pos: string | null | undefined): string {
  return normalizePartOfSpeechStrict(pos) || normalizeSpaces(pos || '').toLowerCase();
}

export function wordDuplicateKey(term: string, partOfSpeech?: string | null): string {
  return `${stripToTermKey(term)}::${stripToPosKey(partOfSpeech)}`;
}

function parseListField(raw: string): string[] {
  const cleaned = raw
    .replace(/^(Синоніми|Synonyms|Антоніми|Antonyms)\s*:\s*/i, '')
    .replace(/^\[|\]$/g, '')
    .trim();
  if (!cleaned || cleaned === '—' || cleaned === '-' || /^немає$/i.test(cleaned)) {
    return [];
  }
  return cleaned
    .split(/[,;]/)
    .map((s) => normalizeSpaces(s.replace(/^["']|["']$/g, '')))
    .filter((s) => Boolean(s) && !hasDigits(s) && !/^\[.+\]$/.test(s));
}

function buildSuggestedLineTemplate(term: string, uk: string, ipa: string, pos: string): string {
  return `${term || '[вираз/слово]'} — ${uk || '[переклад українською]'} — ${
    ipa || '/.../'
  } — ${pos || '[частина мови]'} — Синоніми: [...] — Антоніми: [...] — Вживання: [...]`;
}

function parseFormattedWordLineDetailed(line: string): {
  kind: 'ok' | 'rejected' | 'ignored';
  entry?: ParsedWordEntry;
  rejected?: RejectedImportEntry;
} {
  const raw = line.trim();
  if (
    !raw ||
    raw.startsWith('#') ||
    raw.startsWith('//') ||
    /^-{3,}$/.test(raw) ||
    /^\*\*Примітка:\*\*/i.test(raw)
  ) {
    return { kind: 'ignored' };
  }

  // Прибираємо буліти та нумерацію списків (1., 2), (3), - , * , • )
  const stripped = stripListAndNumberNoise(raw);
  if (!stripped) {
    return { kind: 'ignored' };
  }

  // Якщо рядок складається лише з цифр, дати, часу або рахунку — ігноруємо/відхиляємо без додавання
  if (/^[\d\s.,:/\-–—()%]+$/.test(stripped)) {
    return {
      kind: 'rejected',
      rejected: {
        raw,
        termCandidate: stripped,
        reasons: ['рядок містить лише числа/символи, а не слово'],
        suggestedTemplate: STANDARD_WORD_FORMAT,
      },
    };
  }

  // Ігноруємо службові рядки з шаблоном або вступні пояснення
  if (
    stripped.includes('[вираз]') &&
    stripped.includes('[переклад]')
  ) {
    return { kind: 'ignored' };
  }

  // Розділяємо за «—», «–», «―» (з пробілами або без) чи « - » (тільки з пробілами, щоб не ламати слова через дефіс), «|» та табуляцію
  const parts = stripped
    .split(/\s*[—–―]\s*|\s+-\s+|\s*\|\s*|\t+/)
    .map((p) => normalizeSpaces(p))
    .filter(Boolean);

  if (parts.length < 2) {
    const termCheck = cleanAndValidateCandidateTerm(stripped);
    return {
      kind: 'rejected',
      rejected: {
        raw,
        termCandidate: termCheck.term || stripped.slice(0, 60),
        reasons: [
          termCheck.rejectedReason ||
            'невірний формат: бракує розділювача «—» та перекладу українською',
        ],
        suggestedTemplate: buildSuggestedLineTemplate(
          termCheck.rejectedReason ? '' : termCheck.term,
          '',
          '',
          ''
        ),
      },
    };
  }

  const termValidation = cleanAndValidateCandidateTerm(parts[0]);
  const ukValidation = validateUkrainianTranslation(parts[1]);

  if (termValidation.rejectedReason) {
    // Якщо у першій колонці змішано "english (переклад)" і далі йде IPA, сформуємо готовий виправлений шаблон
    const mixedParen = parts[0].match(/^([A-Za-z][^()]*?)\s*\(([А-ЯІЇЄҐа-яіїєґ][^)]+)\)\s*$/);
    const extractedTerm = mixedParen ? cleanSpaces(mixedParen[1]) : '';
    const extractedUk = mixedParen ? cleanSpaces(mixedParen[2]) : ukValidation.uk;
    let recoveredIpa = '';
    let recoveredPos = '';
    for (let i = 1; i < parts.length; i += 1) {
      const p = normalizeSpaces(parts[i].replace(/^(?:IPA|Транскрипція)\s*:\s*/i, ''));
      if (!recoveredIpa && isValidIpaFormat(p) && !/[а-яіїєґА-ЯІЇЄҐ]/.test(p)) {
        recoveredIpa = normalizeIpa(p);
      } else if (!recoveredPos) {
        recoveredPos = normalizePartOfSpeechStrict(parts[i]);
      }
    }
    return {
      kind: 'rejected',
      rejected: {
        raw,
        termCandidate: extractedTerm || termValidation.term || parts[0],
        reasons: [
          mixedParen
            ? 'український переклад у дужках біля англійського слова — виправте порядок колонок за шаблоном'
            : termValidation.rejectedReason,
        ],
        suggestedTemplate: buildSuggestedLineTemplate(
          extractedTerm,
          extractedUk,
          recoveredIpa,
          recoveredPos
        ),
      },
    };
  }

  let ipa = '';
  let partOfSpeech = '';
  let synonyms: string[] = [];
  let antonyms: string[] = [];
  let usage = '';
  const formatIssues: string[] = [];

  if (ukValidation.issue) {
    // Перевіримо, чи у 2-й колонці випадково не IPA замість перекладу
    const possibleCol2Ipa = normalizeSpaces(parts[1].replace(/^(?:IPA|Транскрипція)\s*:\s*/i, ''));
    if (
      (/^\[.*\]$/.test(possibleCol2Ipa) ||
        /^\/.*\/$/.test(possibleCol2Ipa) ||
        /[ɑɒæɛɜɪɔʊʌəʃʒθðŋˈˌː]/.test(possibleCol2Ipa)) &&
      isValidIpaFormat(possibleCol2Ipa)
    ) {
      ipa = normalizeIpa(possibleCol2Ipa);
      formatIssues.push('переплутані колонки: у 2-й колонці IPA замість українського перекладу');
    } else {
      formatIssues.push(ukValidation.issue);
    }
  }

  for (let i = 2; i < parts.length; i += 1) {
    const part = parts[i];
    const possibleIpaPart = normalizeSpaces(part.replace(/^(?:IPA|Транскрипція)\s*:\s*/i, ''));
    const looksLikeIpa =
      /^\[.*\]$/.test(possibleIpaPart) ||
      /^\/.*\/$/.test(possibleIpaPart) ||
      (!/[а-яіїєґА-ЯІЇЄҐ]/.test(possibleIpaPart) &&
        /[ɑɒæɛɜɪɔʊʌəʃʒθðŋˈˌː]/.test(possibleIpaPart) &&
        possibleIpaPart.split(/\s+/).length <= 8);

    if (/^(Синоніми|Synonyms)\s*:/i.test(part)) {
      synonyms = [...synonyms, ...parseListField(part)];
    } else if (/^(Антоніми|Antonyms)\s*:/i.test(part)) {
      antonyms = [...antonyms, ...parseListField(part)];
    } else if (/^(Вживання|Usage)\s*:/i.test(part)) {
      const u = normalizeSpaces(part.replace(/^(Вживання|Usage)\s*:\s*/i, ''));
      if (u) usage = usage ? `${usage}; ${u}` : u;
    } else if (!ipa && looksLikeIpa) {
      const candidateIpa = normalizeIpa(possibleIpaPart);
      if (isValidIpaFormat(candidateIpa)) {
        ipa = candidateIpa;
      } else {
        formatIssues.push(`некоректна IPA транскрипція (${part})`);
      }
    } else if (!partOfSpeech) {
      const normalizedPos = normalizePartOfSpeechStrict(part);
      if (normalizedPos) {
        partOfSpeech = normalizedPos;
      } else {
        usage = usage ? `${usage}; ${part}` : part;
      }
    } else {
      usage = usage ? `${usage}; ${part}` : part;
    }
  }

  if (!ipa) {
    formatIssues.push('бракує коректної IPA транскрипції (/.../)');
  }
  if (!partOfSpeech) {
    formatIssues.push('бракує коректної частини мови (noun, verb, adjective, phrase, idiom тощо)');
  }

  return {
    kind: 'ok',
    entry: {
      term: termValidation.term,
      translation: ukValidation.uk,
      ipa,
      partOfSpeech,
      synonyms: Array.from(new Set(synonyms)),
      antonyms: Array.from(new Set(antonyms)),
      usage,
      formatIssues,
      rawLine: raw,
    },
  };
}

/**
 * Парсить один рядок у форматі:
 * [вираз] — [переклад] — [транскрипція IPA] — [частина мови] — Синоніми: [...] — Антоніми: [...] — Вживання: [...]
 */
export function parseFormattedWordLine(line: string): ParsedWordEntry | null {
  const res = parseFormattedWordLineDetailed(line);
  return res.kind === 'ok' && res.entry ? res.entry : null;
}

export function parseWordBatchWithDiagnostics(rawInput: string): BatchParseResult {
  const trimmed = rawInput.trim();
  if (!trimmed) return { entries: [], rejected: [], ignoredCount: 0 };

  // 1) Спроба розпарсити як JSON масив або об'єкт
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const json = JSON.parse(trimmed) as unknown;
      const list = Array.isArray(json) ? json : [json];
      const entries: ParsedWordEntry[] = [];
      const rejected: RejectedImportEntry[] = [];
      let ignoredCount = 0;

      for (const item of list) {
        if (!item || typeof item !== 'object') {
          ignoredCount += 1;
          continue;
        }
        const obj = item as Record<string, unknown>;
        const rawTerm = String(obj.term ?? obj.en ?? '');
        const rawUk = String(obj.translation ?? obj.uk ?? '');
        const rawIpa = normalizeIpa(String(obj.ipa ?? ''));
        const rawPos = String(obj.part_of_speech ?? obj.partOfSpeech ?? '');

        const termCheck = cleanAndValidateCandidateTerm(rawTerm);
        const ukCheck = validateUkrainianTranslation(rawUk);
        const normPos = normalizePartOfSpeechStrict(rawPos);

        if (termCheck.rejectedReason) {
          rejected.push({
            raw: `${rawTerm} — ${rawUk}`.trim(),
            termCandidate: termCheck.term || rawTerm,
            reasons: [termCheck.rejectedReason],
            suggestedTemplate: buildSuggestedLineTemplate('', ukCheck.uk, rawIpa, normPos),
          });
          continue;
        }

        const formatIssues: string[] = [];
        if (ukCheck.issue) formatIssues.push(ukCheck.issue);
        if (!isValidIpaFormat(rawIpa)) formatIssues.push('бракує коректної IPA транскрипції (/.../)');
        if (!normPos) formatIssues.push('бракує коректної частини мови');

        entries.push({
          term: termCheck.term,
          translation: ukCheck.uk,
          ipa: isValidIpaFormat(rawIpa) ? rawIpa : '',
          partOfSpeech: normPos,
          synonyms: Array.isArray(obj.synonyms)
            ? obj.synonyms
                .map((s) => normalizeSpaces(String(s)))
                .filter((s) => Boolean(s) && !hasDigits(s))
            : [],
          antonyms: Array.isArray(obj.antonyms)
            ? obj.antonyms
                .map((s) => normalizeSpaces(String(s)))
                .filter((s) => Boolean(s) && !hasDigits(s))
            : [],
          usage: normalizeSpaces(String(obj.usage ?? obj.usageUk ?? '')),
          formatIssues,
          rawLine: `${rawTerm} — ${rawUk}`,
        });
      }

      if (entries.length > 0 || rejected.length > 0) {
        return { entries, rejected, ignoredCount };
      }
    } catch {
      // Fallback до рядкового парсера
    }
  }

  // 2) Рядковий формат
  const lines = trimmed.split(/\r?\n/);
  const entries: ParsedWordEntry[] = [];
  const rejected: RejectedImportEntry[] = [];
  let ignoredCount = 0;

  for (const line of lines) {
    const res = parseFormattedWordLineDetailed(line);
    if (res.kind === 'ok' && res.entry) {
      entries.push(res.entry);
    } else if (res.kind === 'rejected' && res.rejected) {
      rejected.push(res.rejected);
    } else {
      ignoredCount += 1;
    }
  }

  return { entries, rejected, ignoredCount };
}

export function parseWordBatchInput(rawInput: string): ParsedWordEntry[] {
  return parseWordBatchWithDiagnostics(rawInput).entries;
}

export function toSynonymItems(names: string[]): SynonymItem[] {
  const seen = new Set<string>();
  const out: SynonymItem[] = [];
  for (const raw of names) {
    const clean = normalizeSpaces(raw);
    const key = clean.toLowerCase();
    if (!clean || hasDigits(clean) || seen.has(key)) continue;
    seen.add(key);
    out.push({
      synonymEn: clean,
      translationUk: '',
      frequencyLabel: 'Часто',
      nuanceUk: 'Близький синонім за контекстом',
    });
  }
  return out;
}

export function findDuplicateByTermAndPos(
  words: WordItem[],
  term: string,
  partOfSpeech: string
): WordItem | undefined {
  const match = findWordEquivalent(term, partOfSpeech, words);
  return match?.word;
}

/**
 * Оновлює ЛИШЕ відсутні поля дубліката (не перезаписує наявні значення).
 * Повертає true, якщо було додано бодай одне відсутнє поле.
 */
export function mergeMissingFieldsIntoWord(existing: WordItem, entry: ParsedWordEntry): boolean {
  let changed = false;

  if (!existing.uk?.trim() && entry.translation) {
    existing.uk = entry.translation;
    changed = true;
  }
  if (!existing.ipa?.trim() && entry.ipa) {
    existing.ipa = entry.ipa;
    changed = true;
  }
  if (!existing.partOfSpeech?.trim() && entry.partOfSpeech) {
    existing.partOfSpeech = entry.partOfSpeech;
    changed = true;
  }
  if (!existing.usageUk?.trim() && entry.usage) {
    existing.usageUk = entry.usage;
    changed = true;
  }

  if (entry.synonyms.length > 0) {
    const currentSyns = existing.synonyms || [];
    const seen = new Set(currentSyns.map((s) => s.synonymEn.trim().toLowerCase()));
    const extras = entry.synonyms.filter((s) => !seen.has(s.toLowerCase()));
    if (extras.length > 0) {
      existing.synonyms = [...currentSyns, ...toSynonymItems(extras)];
      changed = true;
    }
  }

  if (entry.antonyms.length > 0) {
    const currentAnts = existing.antonymsJson || [];
    const seen = new Set(currentAnts.map((a) => a.trim().toLowerCase()));
    const extras = entry.antonyms.filter((a) => !seen.has(a.toLowerCase()));
    if (extras.length > 0) {
      existing.antonymsJson = [...currentAnts, ...extras];
      changed = true;
    }
  }

  if (existing.repetitionCount === undefined) {
    existing.repetitionCount = existing.card?.reps ?? 0;
    changed = true;
  }
  if (!existing.priority) {
    existing.priority =
      (existing.repetitionCount ?? 0) === 0
        ? 'high'
        : (existing.repetitionCount ?? 0) <= 2
          ? 'medium'
          : 'normal';
    changed = true;
  }

  return changed;
}

export function buildWordItemFromParsedEntry(
  entry: ParsedWordEntry,
  nextId: number,
  source = 'parsed_import'
): WordItem {
  const now = new Date().toISOString();
  const cleanPos = normalizePartOfSpeechStrict(entry.partOfSpeech) || entry.partOfSpeech;
  return {
    id: nextId,
    en: entry.term,
    uk: entry.translation,
    whereFound: 'Імпорт словника',
    ipa: entry.ipa || null,
    readingUk: '',
    audioUrl: null,
    partOfSpeech: cleanPos || null,
    usageUk: entry.usage || null,
    examplesJson: [],
    collocationsJson: [],
    antonymsJson: entry.antonyms,
    similarMistakesJson: [],
    zipfScore: null,
    frequencyLabel: 'Часто',
    isNgsl: false,
    spokenUsage: 'часто',
    isAiEstimated: false,
    isIpaAiGenerated: false,
    needsReview: false,
    register: 'нейтральне',
    dataSource: source,
    status: 'нове',
    repetitionCount: 0,
    priority: 'high',
    lastReviewedAt: null,
    aiVerified: false,
    aiCorrectedIpa: false,
    aiCheckedAt: null,
    correctDaysJson: [],
    recentErrorDatesJson: [],
    sentenceSuccessCount: 0,
    createdAt: now,
    synonyms: toSynonymItems(entry.synonyms),
    categories: [
      {
        id: nextId * 10 + 1,
        name: entry.term.includes(' ') ? 'сталий вираз' : cleanPos || 'слово',
        type: 'тип',
      },
    ],
    card: {
      due: now,
      scheduledDays: 0,
      reps: 0,
      lapses: 0,
      state: 0,
    },
  };
}
