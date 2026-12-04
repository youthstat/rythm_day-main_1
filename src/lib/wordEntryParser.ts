import type { SynonymItem, WordItem } from '../types/app.ts';
import {
  cleanAndValidateCandidateTerm,
  cleanSpaces,
  extractIpaCandidate,
  findWordEquivalent,
  hasCyrillicChars,
  hasDigits,
  hasLatinChars,
  isPlaceholderToken,
  isValidIpaFormat,
  normalizePartOfSpeechStrict,
  STANDARD_WORD_FORMAT,
  stripListAndNumberNoise,
  unwrapTemplateBrackets,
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
  exampleEn?: string;
  formatIssues?: string[];
  rawLine?: string;
}

export interface BatchParseResult {
  entries: ParsedWordEntry[];
  rejected: RejectedImportEntry[];
  ignoredCount: number;
}

/** Нормалізує текст: прибирає зайві пробіли. */
export function normalizeSpaces(text: string): string {
  return cleanSpaces(text);
}

export function normalizeIpa(raw: string | null | undefined): string {
  const extracted = extractIpaCandidate(String(raw || ''));
  if (extracted) return extracted;
  const cleaned = normalizeSpaces(String(raw || ''))
    .replace(/^(?:ipa|транскрипція(?:\s+ipa)?)\s*[:\-]?\s*/i, '')
    .trim();
  if (!cleaned) return '';
  const inner = cleaned.replace(/^\[+|\]+$/g, '').replace(/^\/+|\/+$/g, '').trim();
  if (!inner || /^\.{2,}$/.test(inner)) return '';
  if (hasCyrillicChars(inner) || hasDigits(inner)) return '';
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
    .replace(/^(?:Синоніми|Син\.?|Synonyms|Syn\.?|Антоніми|Ант\.?|Antonyms|Ant\.?)\s*[:\-]?\s*/i, '')
    .replace(/^\[+|\]+$/g, '')
    .trim();
  if (!cleaned || isPlaceholderToken(cleaned)) {
    return [];
  }
  return cleaned
    .split(/[,;·•\/]+/)
    .map((s) =>
      normalizeSpaces(
        unwrapTemplateBrackets(s)
          .replace(/^["'«“”]+|["'»“”]+$/g, '')
          .replace(/\.$/, '')
      )
    )
    .filter((s) => Boolean(s) && !hasDigits(s) && !isPlaceholderToken(s) && s.length <= 60);
}

function buildSuggestedLineTemplate(term: string, uk: string, ipa: string, pos: string): string {
  const parts = [term || 'слово', uk || 'переклад'];
  if (ipa) parts.push(ipa);
  if (pos) parts.push(pos);
  return parts.join(' — ');
}

const MD_TABLE_SEP_RE = /^\|?(?:\s*:?-{2,}:?\s*\|)+\s*(?::?-{2,}:?)?\s*\|?$/;

const IGNORABLE_LINE_PATTERNS = [
  /^```/,
  /^#{1,6}\s+/,
  /^\/\//,
  /^[-=_*~]{3,}$/,
  /^\*{0,2}(?:примітка|note|підказка|tip)\s*:\*{0,2}\s*/i,
  /^поверни\s+додаткову\s+інформацію\b/i,
  /^список\s+слів\s*:?$/i,
  /^формат(?:\s+списку|\s+повернення)?\s*:?$/i,
  /^ось\s+(?:список|доповнений|заповнений|переклад|відповідь|слова|твої|оновлений|готовий)/i,
  /^звичайно[,!.]?\s*ось\b/i,
  /^добре[,!.]?\s*ось\b/i,
  /^готово[,!.]?\s*$/i,
  /^якщо\s+(?:потрібно|хочеш|треба)\b/i,
  /^here(?:'s|\s+is|\s+are)\s+the\b/i,
  /^sure[,!.]?\s*(?:here\b|$)/i,
  /^of\s+course[,!.]?\s*(?:here\b|$)/i,
  /^let\s+me\s+know\b/i,
  /^feel\s+free\b/i,
  /^words\s+to\s+learn\s*:?$/i,
  /^new\s+words\s*:?$/i,
  /^vocabulary\s*:?$/i,
  /^нові\s+слова\s*:?$/i,
  /^слова\s+(?:для|на)\s+вивчення\s*:?$/i,
];

function isTemplateOrHeaderLine(stripped: string): boolean {
  const lower = stripped.toLowerCase();

  // Ігноруємо сам рядок-шаблон (і старий з [...], і новий без дужок)
  if (
    (lower.includes('[вираз') && lower.includes('[переклад')) ||
    (lower.includes('[слово') && lower.includes('[переклад')) ||
    (lower.includes('syn1, syn2') && lower.includes('ant1, ant2')) ||
    (lower.includes('слово — переклад') && lower.includes('/ipa/')) ||
    (lower.includes('вираз/слово') && lower.includes('переклад українською')) ||
    (lower.includes('en,uk,ipa') && lower.includes('partofspeech'))
  ) {
    return true;
  }

  // Ігноруємо заголовки таблиць (Word | Translation | IPA | POS)
  const flatCells = lower
    .replace(/^\|+|\|+$/g, '')
    .split(/\s*[|;\t,]\s*|\s*[—–]\s*/)
    .map((c) => c.trim())
    .filter(Boolean);
  if (flatCells.length >= 2) {
    const headerWords = new Set([
      'en',
      'uk',
      'ua',
      'english',
      'ukrainian',
      'word',
      'words',
      'term',
      'phrase',
      'expression',
      'translation',
      'meaning',
      'ipa',
      'transcription',
      'pronunciation',
      'pos',
      'part of speech',
      'partofspeech',
      'synonyms',
      'antonyms',
      'usage',
      'example',
      'examples',
      'context',
      'notes',
      'note',
      'слово',
      'вираз',
      'слово/вираз',
      'вираз/слово',
      'англійська',
      'англійською',
      'українська',
      'українською',
      'переклад',
      'значення',
      'транскрипція',
      'частина мови',
      'синоніми',
      'антоніми',
      'вживання',
      'приклад',
      'приклади',
      'контекст',
      'примітка',
      'частота',
      'frequencylabel',
      'register',
      'status',
      'wherefound',
      '#',
      '№',
    ]);
    const headerHits = flatCells.filter((c) => headerWords.has(c)).length;
    if (headerHits >= Math.min(2, flatCells.length) && headerHits >= Math.ceil(flatCells.length * 0.6)) {
      return true;
    }
  }

  return false;
}

/**
 * Витягує іменовані секції з кінця/середини рядка:
 * "Синоніми: ...", "Антоніми: ...", "Вживання: ...", "Приклад: ...",
 * зберігаючи тире «—» усередині тексту пояснень.
 */
function extractLabeledSections(line: string): {
  coreText: string;
  synonyms: string[];
  antonyms: string[];
  usage: string;
  exampleEn: string;
  ipa: string;
  partOfSpeech: string;
} {
  const synonyms: string[] = [];
  const antonyms: string[] = [];
  let usage = '';
  let exampleEn = '';
  let ipa = '';
  let partOfSpeech = '';

  const labelRe =
    /(?:^|[\s|;—–―]+|\s+-\s+)(Синоніми|Син\.?|Synonyms|Syn\.?|Антоніми|Ант\.?|Antonyms|Ant\.?|Вживання|Usage|Контекст|Context|Пояснення|Explanation|Примітка|Note|Приклад(?:и)?|Example(?:s)?|Частина\s+мови|Part\s+of\s+speech|POS|Транскрипція(?:\s+IPA)?|IPA)\s*:\s*/gi;

  const matches: Array<{ index: number; end: number; label: string; rawStart: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = labelRe.exec(line)) !== null) {
    matches.push({
      index: m.index,
      end: m.index + m[0].length,
      label: m[1].toLowerCase().replace(/\./g, ''),
      rawStart: m.index,
    });
  }

  if (matches.length === 0) {
    return { coreText: line, synonyms, antonyms, usage, exampleEn, ipa, partOfSpeech };
  }

  const coreText = line
    .slice(0, matches[0].rawStart)
    .replace(/[\s|;—–―\-]+$/, '')
    .trim();

  for (let i = 0; i < matches.length; i += 1) {
    const cur = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].rawStart : line.length;
    const rawVal = line
      .slice(cur.end, nextStart)
      .replace(/^[\s|;—–―]+|[\s|;—–―]+$/g, '')
      .trim();
    const val = unwrapTemplateBrackets(rawVal);
    if (!val) continue;

    if (/^(?:синоніми|син|synonyms|syn)$/.test(cur.label)) {
      synonyms.push(...parseListField(val));
    } else if (/^(?:антоніми|ант|antonyms|ant)$/.test(cur.label)) {
      antonyms.push(...parseListField(val));
    } else if (/^(?:приклад|приклади|example|examples)$/.test(cur.label)) {
      if (!exampleEn) exampleEn = val.replace(/^["'«“”]+|["'»“”]+$/g, '').trim();
    } else if (/^(?:частина\s+мови|part\s+of\s+speech|pos)$/.test(cur.label)) {
      const p = normalizePartOfSpeechStrict(val);
      if (p) partOfSpeech = p;
      else if (!partOfSpeech && val.length <= 30 && !hasDigits(val)) partOfSpeech = val;
    } else if (/^(?:ipa|транскрипція(?:\s+ipa)?)$/.test(cur.label)) {
      const candidate = extractIpaCandidate(val) || normalizeIpa(val);
      if (candidate && isValidIpaFormat(candidate)) ipa = candidate;
    } else {
      // Вживання / Контекст / Пояснення / Примітка
      if (!isPlaceholderToken(val)) {
        usage = usage ? `${usage}; ${val}` : val;
      }
    }
  }

  return { coreText, synonyms, antonyms, usage, exampleEn, ipa, partOfSpeech };
}

/**
 * Розбирає один рядок у будь-якому зручному форматі.
 * Ніколи не відхиляє валідне слово через відсутність IPA, частини мови, перекладу,
 * квадратні дужки шаблону або інший порядок колонок.
 */
function parseFormattedWordLineDetailed(line: string): {
  kind: 'ok' | 'rejected' | 'ignored';
  entry?: ParsedWordEntry;
  rejected?: RejectedImportEntry;
} {
  const raw = line.trim();
  if (!raw || MD_TABLE_SEP_RE.test(raw)) {
    return { kind: 'ignored' };
  }

  if (IGNORABLE_LINE_PATTERNS.some((re) => re.test(raw))) {
    return { kind: 'ignored' };
  }

  // Прибираємо зовнішні | для markdown-таблиць
  let working = raw;
  if (working.startsWith('|') && working.endsWith('|')) {
    working = working.slice(1, -1).trim();
  }

  const stripped = stripListAndNumberNoise(working);
  if (!stripped || IGNORABLE_LINE_PATTERNS.some((re) => re.test(stripped))) {
    return { kind: 'ignored' };
  }

  if (isTemplateOrHeaderLine(stripped)) {
    return { kind: 'ignored' };
  }

  // Якщо рядок містить лише цифри, дати, час, пунктуацію — пропускаємо тихо
  if (
    /^[\d\s.,:/\-–—()%№#]+$/.test(stripped) ||
    /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(stripped) ||
    /^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(stripped)
  ) {
    return { kind: 'ignored' };
  }

  // Зрізаємо хвіст "— бракує: ..." якщо користувач вставив рядок зі скопійованого промпту
  const withoutMissingHint = stripped.replace(/\s*[—–\-]\s*бракує\s*:.+$/i, '').trim();

  // Крок 1: витягуємо іменовані секції (Синоніми:, Антоніми:, Вживання:, Приклад:, IPA:, Частина мови:)
  const labeled = extractLabeledSections(withoutMissingHint);
  let core = labeled.coreText;
  let ipa = labeled.ipa;
  let partOfSpeech = labeled.partOfSpeech;
  const synonyms = [...labeled.synonyms];
  const antonyms = [...labeled.antonyms];
  let usage = labeled.usage;
  let exampleEn = labeled.exampleEn;

  if (!core) {
    return { kind: 'ignored' };
  }

  // Крок 2: вибираємо найкращий розділювач колонок
  let parts: string[] = [];
  if (core.includes('\t')) {
    parts = core.split(/\t+/);
  } else if (core.includes('|')) {
    parts = core.split(/\s*\|\s*/);
  } else if (/[—–―]|\s+-\s+/.test(core)) {
    parts = core.split(/\s*[—–―]\s*|\s+-\s+/);
  } else if (/\s*=\s*|\s*(?:→|->|=>)\s*/.test(core)) {
    parts = core.split(/\s*=\s*|\s*(?:→|->|=>)\s*/);
  } else if (/;/.test(core)) {
    parts = core.split(/\s*;\s*/);
  } else if (/^[^:]{1,80}:\s+.+$/.test(core) && !/^https?:/i.test(core)) {
    const colonIdx = core.indexOf(':');
    parts = [core.slice(0, colonIdx), core.slice(colonIdx + 1)];
  } else if (/,/.test(core)) {
    // CSV-подібний рядок: "abolish, скасувати, /əˈbɒlɪʃ/, verb" — ділимо тільки якщо по різні боки різні типи полів
    const csvCols = core
      .split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/)
      .map((c) => c.replace(/^"|"$/g, '').replace(/""/g, '"').trim())
      .filter(Boolean);
    if (
      csvCols.length >= 2 &&
      ((hasLatinChars(csvCols[0]) && !hasCyrillicChars(csvCols[0]) && hasCyrillicChars(csvCols[1])) ||
        (hasCyrillicChars(csvCols[0]) && !hasLatinChars(csvCols[0]) && hasLatinChars(csvCols[1])) ||
        csvCols.length >= 3)
    ) {
      parts = csvCols;
    } else {
      parts = [core];
    }
  } else {
    parts = [core];
  }

  parts = parts
    .map((p) => normalizeSpaces(unwrapTemplateBrackets(p) || p))
    .map((p) => normalizeSpaces(p))
    .filter((p) => Boolean(p) && !isPlaceholderToken(p));

  if (parts.length === 0) {
    return { kind: 'ignored' };
  }

  // Якщо вийшла 1 частина — перевіряємо вбудовані формати:
  // "abolish /əˈbɒlɪʃ/ (verb) скасувати", "abolish (скасувати)", "abolish  скасувати", "скасувати (abolish)"
  let enTerm = '';
  let ukTrans = '';
  const extraParts: string[] = [];

  const stripInlineIpaAndPos = (chunk: string): string => {
    let s = chunk;
    // Витягуємо вбудоване /ipa/ якщо воно всередині рядка поруч зі словом
    if (!ipa) {
      const inlineSlashIpa = s.match(/\s+(?:IPA\s*[:\-]?\s*)?(\/[^/\n]{2,60}\/)(?=\s|$|[,;()])/i);
      if (inlineSlashIpa && isValidIpaFormat(inlineSlashIpa[1])) {
        const extracted = extractIpaCandidate(inlineSlashIpa[1]);
        if (extracted) {
          ipa = extracted;
          s = normalizeSpaces(s.replace(inlineSlashIpa[0], ' '));
        }
      }
    }
    if (!ipa) {
      const inlineBracketIpa = s.match(/\s+(\[[^\]]*[ɑɒæɛɜɪɔʊʌəʃʒθðŋˈˌː][^\]]*\])(?=\s|$|[,;()])/);
      if (inlineBracketIpa && isValidIpaFormat(inlineBracketIpa[1])) {
        const extracted = extractIpaCandidate(inlineBracketIpa[1]);
        if (extracted) {
          ipa = extracted;
          s = normalizeSpaces(s.replace(inlineBracketIpa[0], ' '));
        }
      }
    }
    // Витягуємо частину мови у дужках, напр. "abolish (verb)" або "abolish (v.)"
    if (!partOfSpeech) {
      const inlinePos = s.match(/\s*\(([^()]{1,28})\)\s*$/);
      if (inlinePos) {
        const maybePos = normalizePartOfSpeechStrict(inlinePos[1]);
        if (maybePos) {
          partOfSpeech = maybePos;
          s = normalizeSpaces(s.slice(0, inlinePos.index));
        }
      }
    }
    return s;
  };

  for (let i = 0; i < parts.length; i += 1) {
    const rawPart = parts[i];
    if (!rawPart || isPlaceholderToken(rawPart)) continue;

    // 1. Чиста IPA-колонка ("/əˈbɒlɪʃ/", "[əˈbɒlɪʃ]", "IPA /əˈbɒlɪʃ/", "[IPA: /.../]")
    if (!ipa) {
      const ipaCand = extractIpaCandidate(rawPart);
      if (ipaCand) {
        // Переконуємось, що це справді IPA-колонка, а не англійське слово типу "survey / poll"
        const strippedPrefix = rawPart.replace(/^\[+|\]+$/g, '').trim();
        const isPureIpa =
          /^(?:ipa|транскрипція|pronunciation)\b/i.test(strippedPrefix) ||
          /^\/.+\/$/.test(strippedPrefix) ||
          /^\[.+\]$/.test(rawPart) ||
          /[ɑɒæɛɜɪɔʊʌəʃʒθðŋˈˌːɹɾɫʔ]/.test(strippedPrefix);
        if (isPureIpa) {
          ipa = ipaCand;
          continue;
        }
      }
    }

    // 2. Чиста колонка частини мови ("verb", "noun / verb", "phrasal verb", "дієслово", "(adj.)")
    if (!partOfSpeech && (enTerm || ukTrans)) {
      const maybePos = normalizePartOfSpeechStrict(rawPart);
      if (maybePos) {
        partOfSpeech = maybePos;
        continue;
      }
    }

    // 3. Змішана колонка "english (український переклад)" або "український (english)"
    const cleanedInline = stripInlineIpaAndPos(rawPart);
    const mixedEnUkParen = cleanedInline.match(
      /^([A-Za-z][^()]*?)\s*\(([А-ЯІЇЄҐа-яіїєґ][^)]+)\)\s*$/
    );
    if (mixedEnUkParen && !enTerm) {
      const cEn = cleanAndValidateCandidateTerm(mixedEnUkParen[1]);
      const cUk = validateUkrainianTranslation(mixedEnUkParen[2]);
      if (!cEn.rejectedReason) {
        enTerm = cEn.term;
        if (!ukTrans && !cUk.issue) ukTrans = cUk.uk;
        continue;
      }
    }

    const mixedUkEnParen = cleanedInline.match(
      /^([А-ЯІЇЄҐа-яіїєґ][^()]*?)\s*\(([A-Za-z][^)]+)\)\s*$/
    );
    if (mixedUkEnParen && !enTerm) {
      const cEn = cleanAndValidateCandidateTerm(mixedUkEnParen[2]);
      const cUk = validateUkrainianTranslation(mixedUkEnParen[1]);
      if (!cEn.rejectedReason) {
        enTerm = cEn.term;
        if (!ukTrans && !cUk.issue) ukTrans = cUk.uk;
        continue;
      }
    }

    // 4. Змішана колонка без розділювача: "english phrase український переклад"
    if (!enTerm && hasLatinChars(cleanedInline) && hasCyrillicChars(cleanedInline)) {
      const latThenCyr = cleanedInline.match(
        /^([A-Za-z][A-Za-z\s'’/(),.-]{0,80}?)\s+([А-ЯІЇЄҐа-яіїєґ].+)$/
      );
      if (latThenCyr) {
        const cEn = cleanAndValidateCandidateTerm(stripInlineIpaAndPos(latThenCyr[1]));
        const cUk = validateUkrainianTranslation(latThenCyr[2]);
        if (!cEn.rejectedReason && !cUk.issue) {
          enTerm = cEn.term;
          ukTrans = cUk.uk;
          continue;
        }
      }
      const cyrThenLat = cleanedInline.match(
        /^([А-ЯІЇЄҐа-яіїєґ][А-ЯІЇЄҐа-яіїєґ\s'’/(),.-]{0,80}?)\s+([A-Za-z].+)$/
      );
      if (cyrThenLat) {
        const cUk = validateUkrainianTranslation(cyrThenLat[1]);
        const cEn = cleanAndValidateCandidateTerm(stripInlineIpaAndPos(cyrThenLat[2]));
        if (!cEn.rejectedReason && !cUk.issue) {
          enTerm = cEn.term;
          ukTrans = cUk.uk;
          continue;
        }
      }
    }

    // 5. Англійська колонка
    if (!enTerm && hasLatinChars(cleanedInline) && !hasCyrillicChars(cleanedInline)) {
      const cEn = cleanAndValidateCandidateTerm(cleanedInline);
      if (!cEn.rejectedReason) {
        enTerm = cEn.term;
        continue;
      }
    }

    // 6. Українська колонка (дозволяємо також вкраплення латиниці, якщо домінує кирилиця, напр. "PR-кампанія")
    if (!ukTrans && hasCyrillicChars(cleanedInline)) {
      const cUk = validateUkrainianTranslation(cleanedInline);
      if (!cUk.issue) {
        ukTrans = cUk.uk;
        continue;
      }
    }

    // 7. Якщо вже є і EN і UK — це або POS, або приклад англійською, або пояснення вживання
    const latePos = !partOfSpeech ? normalizePartOfSpeechStrict(cleanedInline) : '';
    if (latePos) {
      partOfSpeech = latePos;
      continue;
    }

    extraParts.push(cleanedInline);
  }

  for (const extra of extraParts) {
    if (!exampleEn && hasLatinChars(extra) && !hasCyrillicChars(extra) && extra.split(/\s+/).length >= 4) {
      exampleEn = extra.replace(/^["'«“”]+|["'»“”]+$/g, '').trim();
    } else if (!isPlaceholderToken(extra)) {
      usage = usage ? `${usage}; ${extra}` : extra;
    }
  }

  // Перевірка, чи це не довге речення-коментар (напр., український абзац без слова)
  if (!enTerm && ukTrans) {
    if (ukTrans.split(/\s+/).length > 8 || ukTrans.length > 85 || /[.?!]$/.test(ukTrans)) {
      return { kind: 'ignored' };
    }
  }

  if (!enTerm && !ukTrans) {
    return {
      kind: 'rejected',
      rejected: {
        raw,
        termCandidate: stripped.slice(0, 60),
        reasons: ['не знайдено англійського або українського слова'],
        suggestedTemplate: buildSuggestedLineTemplate('', '', '', ''),
      },
    };
  }

  return {
    kind: 'ok',
    entry: {
      term: enTerm,
      translation: ukTrans,
      ipa,
      partOfSpeech,
      synonyms: Array.from(new Set(synonyms)),
      antonyms: Array.from(new Set(antonyms)),
      usage,
      ...(exampleEn ? { exampleEn } : {}),
      formatIssues: [],
      rawLine: raw,
    },
  };
}

/**
 * Збирає багаторядкові картки з мітками типу:
 *   Слово: abolish
 *   Переклад: скасувати
 *   IPA: /əˈbɒlɪʃ/
 *   Частина мови: verb
 *   Синоніми: cancel, repeal
 *   Вживання: про закони
 */
function collapseLabeledCardBlocks(lines: string[]): string[] {
  const keyRe =
    /^(?:[-*•]\s*|\d+[.)]\s*)?(?:\*\*)?(Слово|Вираз|Фраза|Word|Term|Phrase|English|Переклад|Translation|Ukrainian|IPA|Транскрипція(?:\s+IPA)?|Частина\s+мови|Part\s+of\s+speech|POS|Синоніми|Син\.?|Synonyms|Антоніми|Ант\.?|Antonyms|Вживання|Usage|Контекст|Приклад(?:и)?|Example(?:s)?)(?:\*\*)?\s*:\s*(.+)$/i;

  const isStartKey = (k: string) =>
    /^(?:слово|вираз|фраза|word|term|phrase|english)$/i.test(k.trim());

  const isMetaKey = (k: string) =>
    /^(?:переклад|translation|ukrainian|ipa|транскрипція(?:\s+ipa)?|частина\s+мови|part\s+of\s+speech|pos|синоніми|син\.?|synonyms|антоніми|ант\.?|antonyms|вживання|usage|контекст|приклад(?:и)?|example(?:s)?)$/i.test(
      k.trim()
    );

  // Перевіряємо, чи в тексті взагалі є багаторядкові картки
  let metaLineCount = 0;
  for (const l of lines) {
    const m = l.trim().match(keyRe);
    if (m && isMetaKey(m[1])) metaLineCount += 1;
  }
  if (metaLineCount === 0) return lines;

  const out: string[] = [];
  let buffer: string[] = [];

  const flush = () => {
    if (buffer.length > 0) {
      out.push(buffer.join(' — '));
      buffer = [];
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flush();
      continue;
    }
    const m = trimmed.match(keyRe);
    if (m) {
      const label = m[1].trim();
      const val = m[2].replace(/^\*\*|\*\*$/g, '').trim();
      if (isStartKey(label)) {
        flush();
        buffer.push(val);
        continue;
      }
      if (isMetaKey(label) && buffer.length > 0) {
        if (/^(?:переклад|translation|ukrainian)$/i.test(label)) {
          buffer.push(val);
        } else {
          buffer.push(`${label}: ${val}`);
        }
        continue;
      }
    }

    flush();
    buffer.push(trimmed);
  }
  flush();
  return out;
}

/**
 * Парсить один рядок у довільному форматі (включно з повним форматом застосунку).
 */
export function parseFormattedWordLine(line: string): ParsedWordEntry | null {
  const res = parseFormattedWordLineDetailed(line);
  return res.kind === 'ok' && res.entry ? res.entry : null;
}

export function parseWordBatchWithDiagnostics(rawInput: string): BatchParseResult {
  const trimmed = rawInput.trim();
  if (!trimmed) return { entries: [], rejected: [], ignoredCount: 0 };

  // Прибираємо зовнішні ```json ... ``` або ``` ... ``` обгортки
  const unfenced = trimmed
    .replace(/^```(?:json|csv|txt|md|markdown)?\s*\r?\n?/i, '')
    .replace(/\r?\n?```\s*$/i, '')
    .trim();

  // 1) Спроба розпарсити як JSON масив або об'єкт
  if (unfenced.startsWith('[') || unfenced.startsWith('{')) {
    try {
      const json = JSON.parse(unfenced) as unknown;
      const list = Array.isArray(json)
        ? json
        : json && typeof json === 'object' && Array.isArray((json as Record<string, unknown>).words)
          ? ((json as Record<string, unknown>).words as unknown[])
          : [json];
      const entries: ParsedWordEntry[] = [];
      const rejected: RejectedImportEntry[] = [];
      let ignoredCount = 0;

      for (const item of list) {
        if (typeof item === 'string') {
          const r = parseFormattedWordLineDetailed(item);
          if (r.kind === 'ok' && r.entry) entries.push(r.entry);
          else if (r.kind === 'rejected' && r.rejected) rejected.push(r.rejected);
          else ignoredCount += 1;
          continue;
        }
        if (!item || typeof item !== 'object') {
          ignoredCount += 1;
          continue;
        }
        const obj = item as Record<string, unknown>;
        const rawTerm = String(obj.term ?? obj.en ?? obj.word ?? obj.english ?? obj.phrase ?? '');
        const rawUk = String(obj.translation ?? obj.uk ?? obj.ua ?? obj.ukrainian ?? obj.meaning ?? '');
        const rawIpa = normalizeIpa(String(obj.ipa ?? obj.transcription ?? obj.phonetic ?? ''));
        const rawPos = String(obj.part_of_speech ?? obj.partOfSpeech ?? obj.pos ?? '');

        const termCheck = rawTerm.trim() ? cleanAndValidateCandidateTerm(rawTerm) : { term: '' };
        const ukCheck = rawUk.trim() ? validateUkrainianTranslation(rawUk) : { uk: '' };
        const cleanEn = termCheck.rejectedReason ? '' : termCheck.term;
        const cleanUk = ukCheck.issue ? '' : ukCheck.uk;
        const normPos =
          normalizePartOfSpeechStrict(rawPos) ||
          normalizeSpaces(unwrapTemplateBrackets(rawPos));

        if (!cleanEn && !cleanUk) {
          rejected.push({
            raw: `${rawTerm} — ${rawUk}`.trim() || JSON.stringify(obj).slice(0, 80),
            termCandidate: rawTerm || rawUk,
            reasons: [termCheck.rejectedReason || ukCheck.issue || 'порожній запис'],
            suggestedTemplate: STANDARD_WORD_FORMAT,
          });
          continue;
        }

        const toStrList = (v: unknown): string[] => {
          if (Array.isArray(v)) {
            return v
              .map((s) =>
                typeof s === 'object' && s !== null && 'synonymEn' in s
                  ? normalizeSpaces(String((s as { synonymEn?: string }).synonymEn || ''))
                  : normalizeSpaces(String(s))
              )
              .filter((s) => Boolean(s) && !hasDigits(s) && !isPlaceholderToken(s));
          }
          if (typeof v === 'string') return parseListField(v);
          return [];
        };

        entries.push({
          term: cleanEn,
          translation: cleanUk,
          ipa: isValidIpaFormat(rawIpa) ? rawIpa : '',
          partOfSpeech: normPos,
          synonyms: toStrList(obj.synonyms),
          antonyms: toStrList(obj.antonyms ?? obj.antonymsJson),
          usage: normalizeSpaces(
            unwrapTemplateBrackets(String(obj.usage ?? obj.usageUk ?? obj.context ?? obj.note ?? ''))
          ),
          exampleEn: normalizeSpaces(String(obj.example ?? obj.exampleEn ?? '')) || undefined,
          formatIssues: [],
          rawLine: `${rawTerm}${rawUk ? ` — ${rawUk}` : ''}`,
        });
      }

      if (entries.length > 0 || rejected.length > 0) {
        return { entries, rejected, ignoredCount };
      }
    } catch {
      // Fallback до рядкового парсера
    }
  }

  // 2) Рядковий або багаторядковий формат
  const rawLines = trimmed.split(/\r?\n/);
  const lines = collapseLabeledCardBlocks(rawLines);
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

  if (!existing.en?.trim() && entry.term) {
    existing.en = entry.term;
    changed = true;
  }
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
  if (entry.exampleEn?.trim()) {
    const currentEx = existing.examplesJson || [];
    const seen = new Set(currentEx.map((e) => normalizeSpaces(e.en).toLowerCase()));
    const cleanEx = normalizeSpaces(entry.exampleEn);
    if (!seen.has(cleanEx.toLowerCase())) {
      existing.examplesJson = [...currentEx, { en: cleanEx, uk: existing.uk || entry.translation || '' }].slice(0, 3);
      changed = true;
    }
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
  const hasBothSides = Boolean(entry.term?.trim() && entry.translation?.trim());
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
    examplesJson: entry.exampleEn
      ? [{ en: entry.exampleEn, uk: entry.translation || '' }]
      : [],
    collocationsJson: [],
    antonymsJson: entry.antonyms,
    similarMistakesJson: [],
    zipfScore: null,
    frequencyLabel: 'Часто',
    isNgsl: false,
    spokenUsage: 'часто',
    isAiEstimated: false,
    isIpaAiGenerated: false,
    needsReview: !hasBothSides || !entry.ipa,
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
