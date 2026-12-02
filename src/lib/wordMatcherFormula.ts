import { CURATED_VOCABULARY, type CuratedVocabularyEntry } from '../data/curatedVocabulary.ts';
import type { WordItem } from '../types/app.ts';

export const STANDARD_WORD_FORMAT =
  '[вираз/слово] — [переклад українською] — [IPA /.../] — [частина мови] — Синоніми: [syn1, syn2] — Антоніми: [ant1, ant2] — Вживання: [коротке пояснення]';

const VALID_POS_CANONICAL: Record<string, string> = {
  noun: 'noun',
  n: 'noun',
  іменник: 'noun',
  'proper noun': 'proper noun',
  'plural noun': 'plural noun',
  'множинний іменник': 'plural noun',
  'countable noun': 'noun',
  'uncountable noun': 'noun',
  'mass noun': 'noun',
  'noun phrase': 'noun phrase',
  'іменникова фраза': 'noun phrase',
  verb: 'verb',
  v: 'verb',
  дієслово: 'verb',
  'modal verb': 'verb',
  'auxiliary verb': 'verb',
  'linking verb': 'verb',
  'verb phrase': 'verb phrase',
  'дієслівна фраза': 'verb phrase',
  adjective: 'adjective',
  adj: 'adjective',
  прикметник: 'adjective',
  'adjective phrase': 'adjective phrase',
  adverb: 'adverb',
  adv: 'adverb',
  прислівник: 'adverb',
  'adverb phrase': 'adverb phrase',
  'adverbial phrase': 'adverbial phrase',
  'phrasal verb': 'phrasal verb',
  'фразове дієслово': 'phrasal verb',
  'prepositional phrase': 'prepositional phrase',
  idiom: 'idiom',
  ідіома: 'idiom',
  'idiomatic expression': 'idiom',
  'idiomatic phrase': 'idiom',
  phrase: 'phrase',
  фраза: 'phrase',
  'сталий вираз': 'phrase',
  'розмовна фраза': 'phrase',
  'fixed phrase': 'phrase',
  'fixed expression': 'phrase',
  'set phrase': 'phrase',
  expression: 'phrase',
  вираз: 'phrase',
  preposition: 'preposition',
  прийменник: 'preposition',
  conjunction: 'conjunction',
  сполучник: 'conjunction',
  pronoun: 'pronoun',
  займенник: 'pronoun',
  interjection: 'interjection',
  вигук: 'interjection',
  collocation: 'collocation',
  словосполучення: 'collocation',
};

const JUNK_TERM_PATTERNS = [
  /^english\s+feedback\b/i,
  /^recommendations\b/i,
  /^words\s+to\s+learn\b/i,
  /^words\s+used\s+incorrectly\b/i,
  /^where\s+i\s+went\s+wrong\b/i,
  /^new\s+words\b/i,
  /^key\s+vocabulary\b/i,
  /^part\s+\d+\b/i,
  /^week\s+\d+\b/i,
  /^примітка\b/i,
  /^синоніми\b/i,
  /^антоніми\b/i,
  /^вживання\b/i,
  /^\[(?:вираз|слово|word|term|expression|вираз\/слово)\]$/i,
];

export interface EquivalentMatchResult {
  word: WordItem;
  matchType: 'exact' | 'canonical' | 'morphological' | 'variant';
  matchedKey: string;
}

export interface RejectedImportEntry {
  raw: string;
  termCandidate: string;
  reasons: string[];
  equivalentHint?: string;
  suggestedTemplate: string;
}

export function cleanSpaces(text: string): string {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

export function hasCyrillicChars(text: string): boolean {
  return /[а-яіїєґА-ЯІЇЄҐ]/.test(text);
}

export function hasLatinChars(text: string): boolean {
  return /[a-zA-Z]/.test(text);
}

export function hasDigits(text: string): boolean {
  return /\d/.test(text);
}

/**
 * Прибирає нумерацію списків (1., 1), (1), №1, #1), буліти, чекбокси, markdown-теги та виноски [1].
 */
export function stripListAndNumberNoise(raw: string): string {
  let s = String(raw || '').trim();
  // Прибираємо повторювані префікси списку: "- 1. ", "1) ", "(2) ", "✅ ", "[x] "
  for (let pass = 0; pass < 3; pass += 1) {
    const prev = s;
    s = s
      .replace(/^[-*•▪▫◦▸▹►✓✔✅🔹📌]+\s*/, '')
      .replace(/^\[[ xX✓✔]?\]\s*/, '')
      .replace(/^(?:№|#)?\s*\(?\d{1,4}\)?[.):\-]\s+/, '')
      .replace(/^\d{1,4}[.)](?=[A-Za-zА-ЯІЇЄҐа-яіїєґ"“«'*])/, '')
      .trim();
    if (s === prev) break;
  }
  // Прибираємо markdown-виділення
  s = s
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*([^*\s][^*]*?)\*/g, '$1');

  // Прибираємо кінцеві виноски типу "[1]" або "(2)" після тексту
  s = s.replace(/\s+(?:\[\d{1,3}\]|\(\d{1,3}\))$/g, '');
  return cleanSpaces(s);
}

/**
 * Очищує та перевіряє англійський термін.
 * Відхиляє будь-які числа, дати, рядки з цифрами або службові заголовки.
 */
export function cleanAndValidateCandidateTerm(raw: string): {
  term: string;
  rejectedReason?: string;
} {
  let cleaned = stripListAndNumberNoise(raw);
  cleaned = cleaned.replace(/^["'«“”]+|["'»“”]+$/g, '').trim();
  // Прибираємо висячу кінцеву нумерацію на кшталт "phrase 1" якщо є лише в кінці? Ні — якщо у фразі є цифра, це підозріло/невалідно.
  cleaned = cleanSpaces(cleaned);

  if (!cleaned) {
    return { term: '', rejectedReason: 'порожній вираз' };
  }
  if (/^\[.+\]$/.test(cleaned)) {
    return { term: cleaned, rejectedReason: 'шаблонний заповнювач замість слова' };
  }
  if (hasDigits(cleaned)) {
    return {
      term: cleaned,
      rejectedReason: 'містить цифри — числа, дати й нумерація не додаються до словника',
    };
  }
  if (!hasLatinChars(cleaned) || (cleaned.match(/[a-zA-Z]/g)?.length ?? 0) < 2) {
    return { term: cleaned, rejectedReason: 'має містити англійське слово (латиницею)' };
  }
  if (hasCyrillicChars(cleaned)) {
    return { term: cleaned, rejectedReason: 'англійське поле містить кирилицю або переплутані колонки' };
  }
  if (cleaned.length > 90 || cleaned.split(/\s+/).length > 10) {
    return { term: cleaned, rejectedReason: 'надто довгий фрагмент для окремого слова/фрази' };
  }
  if (JUNK_TERM_PATTERNS.some((re) => re.test(cleaned))) {
    return { term: cleaned, rejectedReason: 'службовий заголовок або нотатка, а не слово' };
  }

  return { term: cleaned };
}

/**
 * Приводить частину мови до єдиного канонічного вигляду або повертає '' якщо це не частина мови.
 */
export function normalizePartOfSpeechStrict(rawPos: string | null | undefined): string {
  const cleaned = cleanSpaces(String(rawPos || ''))
    .toLowerCase()
    .replace(/\.$/, '')
    .replace(/\((?:також\s+[^)]+|transitive|intransitive|countable|uncountable|plural|singular|formal|informal|colloquial)\)/gi, '')
    .trim();
  if (!cleaned || hasDigits(cleaned)) return '';

  // Підтримка комбінованих варіантів типу "verb/noun", "adjective / verb"
  if (cleaned.includes('/')) {
    const mapped = cleaned
      .split('/')
      .map((part) => VALID_POS_CANONICAL[part.trim()] || '')
      .filter(Boolean);
    if (mapped.length > 0) {
      return Array.from(new Set(mapped)).join(' / ');
    }
  }

  if (VALID_POS_CANONICAL[cleaned]) {
    return VALID_POS_CANONICAL[cleaned];
  }

  return '';
}

export function isValidIpaFormat(rawIpa: string | null | undefined): boolean {
  const cleaned = cleanSpaces(String(rawIpa || ''));
  if (!cleaned) return false;
  const inner = cleaned.replace(/^\[|\]$/g, '').replace(/^\/|\/$/g, '').trim();
  if (!inner || inner === '...' || inner.length < 2) return false;
  if (hasDigits(inner) || hasCyrillicChars(inner)) return false;
  return /[a-zA-Zɑɒæɛɜɪɔʊʌəʃʒθðŋˈˌː]/.test(inner);
}

/**
 * Нормалізує англійське слово до базового лематизованого токена для пошуку відповідників.
 */
function stemEnglishToken(token: string): string {
  let t = token
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/[^a-z']/g, '')
    .replace(/^'+|'+$/g, '');
  if (t.length <= 3) return t;

  // Уніфікація UK/US правопису
  t = t
    .replace(/our$/, 'or')
    .replace(/tre$/, 'ter')
    .replace(/ise$/, 'ize')
    .replace(/logue$/, 'log');

  if (t.endsWith('ies') && t.length > 4) return `${t.slice(0, -3)}y`;
  if (t.endsWith('ied') && t.length > 4) return `${t.slice(0, -3)}y`;
  if (t.endsWith('sses') || t.endsWith('xes') || t.endsWith('ches') || t.endsWith('shes')) {
    return t.slice(0, -2);
  }
  if (t.endsWith('s') && !t.endsWith('ss') && !t.endsWith('us') && t.length > 3) {
    t = t.slice(0, -1);
  }
  if (t.endsWith('ed') && t.length > 4) {
    const base = t.slice(0, -2);
    if (base.length >= 3) t = base;
  } else if (t.endsWith('ing') && t.length > 5) {
    const base = t.slice(0, -3);
    if (base.length >= 3) t = base;
  }
  return t;
}

/**
 * Формує всі канонічні ключі терміну (з урахуванням "to ", артиклів "a/an/the", дужок "(...)" і варіантів через "/").
 */
export function buildTermCanonicalVariants(rawTerm: string): {
  exact: string;
  canonical: string[];
  morphological: string[];
} {
  const base = cleanSpaces(rawTerm)
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/[.?!…]+$/, '');

  const slashParts = base.includes('/')
    ? [base, ...base.split('/').map((p) => cleanSpaces(p))]
    : [base];

  const canonicalSet = new Set<string>();
  const morphSet = new Set<string>();

  for (const part of slashParts) {
    if (!part) continue;
    const withoutParens = cleanSpaces(part.replace(/\([^)]*\)/g, ''));
    const candidates = [part, withoutParens].filter(Boolean);

    for (const c of candidates) {
      const strippedLead = cleanSpaces(
        c
          .replace(/^to\s+/i, '')
          .replace(/^(?:a|an|the)\s+/i, '')
          .replace(/\b(?:someone|something|sb|sth|my|your|one's)\b/gi, '')
      );
      if (c) canonicalSet.add(c);
      if (strippedLead) canonicalSet.add(strippedLead);

      const tokens = (strippedLead || c)
        .split(/\s+/)
        .map(stemEnglishToken)
        .filter(Boolean);
      if (tokens.length > 0) {
        morphSet.add(tokens.join(' '));
      }
    }
  }

  return {
    exact: base,
    canonical: Array.from(canonicalSet),
    morphological: Array.from(morphSet),
  };
}

/**
 * Формула пошуку відповідників у поточній базі слів користувача.
 */
export function findWordEquivalent(
  candidateTerm: string,
  candidatePos: string | null | undefined,
  words: WordItem[]
): EquivalentMatchResult | null {
  const cand = buildTermCanonicalVariants(candidateTerm);
  if (!cand.exact) return null;
  const targetPos = normalizePartOfSpeechStrict(candidatePos);

  const posCompatible = (w: WordItem) => {
    const wPos = normalizePartOfSpeechStrict(w.partOfSpeech);
    if (!targetPos || !wPos) return true;
    return wPos === targetPos || wPos.includes(targetPos) || targetPos.includes(wPos);
  };

  // 1. Точний збіг (term + сумісна POS)
  for (const w of words) {
    const wExact = cleanSpaces(w.en).toLowerCase().replace(/’/g, "'");
    if (wExact === cand.exact && posCompatible(w)) {
      return { word: w, matchType: 'exact', matchedKey: w.en };
    }
  }

  // 2. Канонічний збіг ("to declutter" <-> "declutter", "a red flag" <-> "red flag", дужки)
  for (const w of words) {
    if (!posCompatible(w)) continue;
    const wVars = buildTermCanonicalVariants(w.en);
    const shared = cand.canonical.find((k) => wVars.canonical.includes(k));
    if (shared) {
      const isSlashVariant = w.en.includes('/') || candidateTerm.includes('/');
      return {
        word: w,
        matchType: isSlashVariant ? 'variant' : 'canonical',
        matchedKey: w.en,
      };
    }
  }

  // 3. Морфологічний збіг (remedies <-> remedy, concealed <-> conceal, UK/US spelling)
  for (const w of words) {
    if (!posCompatible(w)) continue;
    const wVars = buildTermCanonicalVariants(w.en);
    const sharedMorph = cand.morphological.find((m) => m.length >= 3 && wVars.morphological.includes(m));
    if (sharedMorph) {
      return {
        word: w,
        matchType: 'morphological',
        matchedKey: w.en,
      };
    }
  }

  // 4. Резерв: точний збіг без фільтра POS, якщо різні POS-мітки не критичні (або для підказки)
  for (const w of words) {
    const wVars = buildTermCanonicalVariants(w.en);
    if (wVars.exact === cand.exact || cand.canonical.some((k) => wVars.canonical.includes(k))) {
      return {
        word: w,
        matchType: 'canonical',
        matchedKey: w.en,
      };
    }
  }

  return null;
}

/**
 * Шукає відповідник у вбудованому кураторському банку (навіть за канонічною/морфологічною формою).
 */
export function findCuratedEquivalent(
  candidateTerm: string,
  candidatePos?: string | null
): CuratedVocabularyEntry | undefined {
  const cand = buildTermCanonicalVariants(candidateTerm);
  if (!cand.exact) return undefined;
  const posKey = normalizePartOfSpeechStrict(candidatePos);

  const scoreItem = (item: CuratedVocabularyEntry): number => {
    const iv = buildTermCanonicalVariants(item.term);
    let score = 0;
    if (iv.exact === cand.exact) score += 100;
    else if (cand.canonical.some((k) => iv.canonical.includes(k))) score += 70;
    else if (cand.morphological.some((m) => m.length >= 3 && iv.morphological.includes(m))) score += 45;
    else return 0;

    if (posKey) {
      const iPos = normalizePartOfSpeechStrict(item.part_of_speech);
      if (iPos && (iPos === posKey || iPos.includes(posKey))) score += 15;
    }
    return score;
  };

  let best: { entry: CuratedVocabularyEntry; score: number } | null = null;
  for (const item of CURATED_VOCABULARY) {
    const s = scoreItem(item);
    if (s > 0 && (!best || s > best.score)) {
      best = { entry: item, score: s };
    }
  }
  return best?.entry;
}

/**
 * Перевіряє валідність українського перекладу.
 */
export function validateUkrainianTranslation(rawUk: string): {
  uk: string;
  issue?: string;
} {
  let uk = stripListAndNumberNoise(rawUk)
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .trim();
  uk = cleanSpaces(uk);

  if (!uk) {
    return { uk: '', issue: 'відсутній український переклад' };
  }
  if (/^\[.+\]$/.test(uk) || uk.toLowerCase() === 'уточнити переклад') {
    return { uk: '', issue: 'переклад не заповнений (залишився шаблон)' };
  }
  if (/^\d+$/.test(uk)) {
    return { uk: '', issue: 'у полі перекладу лише цифри' };
  }
  if (!hasCyrillicChars(uk)) {
    return { uk, issue: 'переклад має бути українською (кирилицею)' };
  }
  return { uk };
}

/**
 * Виконує сувору перевірку оформлення запису перед додаванням у базу даних.
 */
export function validateWordBeforeSave(params: {
  en: string;
  uk: string;
  ipa?: string | null;
  partOfSpeech?: string | null;
  synonymsCount?: number;
  usageUk?: string | null;
  requireRichMetadata?: boolean;
}): {
  ok: boolean;
  reasons: string[];
  cleanEn: string;
  cleanUk: string;
  cleanPos: string;
} {
  const reasons: string[] = [];
  const termCheck = cleanAndValidateCandidateTerm(params.en);
  if (termCheck.rejectedReason) {
    reasons.push(termCheck.rejectedReason);
  }

  const ukCheck = validateUkrainianTranslation(params.uk);
  if (ukCheck.issue) {
    reasons.push(ukCheck.issue);
  }

  const cleanPos = normalizePartOfSpeechStrict(params.partOfSpeech);
  if (params.requireRichMetadata !== false) {
    if (!isValidIpaFormat(params.ipa)) {
      reasons.push('бракує коректної IPA транскрипції (/.../)');
    }
    if (!cleanPos) {
      reasons.push('бракує коректної частини мови (noun, verb, adjective, phrase, idiom тощо)');
    }
  }

  return {
    ok: reasons.length === 0,
    reasons,
    cleanEn: termCheck.term,
    cleanUk: ukCheck.uk,
    cleanPos,
  };
}
