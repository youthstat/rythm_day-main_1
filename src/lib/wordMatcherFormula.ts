import { CURATED_VOCABULARY, type CuratedVocabularyEntry } from '../data/curatedVocabulary.ts';
import type { WordItem } from '../types/app.ts';

export const STANDARD_WORD_FORMAT =
  'слово — переклад — /IPA/ — частина мови — Синоніми: syn1, syn2 — Антоніми: ant1, ant2 — Вживання: коротке пояснення';

const VALID_POS_CANONICAL: Record<string, string> = {
  noun: 'noun',
  n: 'noun',
  іменник: 'noun',
  ім: 'noun',
  'proper noun': 'proper noun',
  'plural noun': 'plural noun',
  'множинний іменник': 'plural noun',
  'countable noun': 'noun',
  'uncountable noun': 'noun',
  'mass noun': 'noun',
  'collective noun': 'noun',
  'compound noun': 'noun',
  'noun phrase': 'noun phrase',
  'іменникова фраза': 'noun phrase',
  'іменникове словосполучення': 'noun phrase',
  verb: 'verb',
  v: 'verb',
  vb: 'verb',
  дієслово: 'verb',
  дієсл: 'verb',
  'transitive verb': 'verb',
  'intransitive verb': 'verb',
  'regular verb': 'verb',
  'irregular verb': 'verb',
  'modal verb': 'verb',
  modal: 'verb',
  'модальне дієслово': 'verb',
  'auxiliary verb': 'verb',
  'linking verb': 'verb',
  'reflexive verb': 'verb',
  'verb phrase': 'verb phrase',
  'verbal phrase': 'verb phrase',
  'дієслівна фраза': 'verb phrase',
  'дієслівний вираз': 'verb phrase',
  adjective: 'adjective',
  adj: 'adjective',
  a: 'adjective',
  прикметник: 'adjective',
  прикм: 'adjective',
  'compound adjective': 'adjective',
  'adjective phrase': 'adjective phrase',
  'прикметникова фраза': 'adjective phrase',
  participle: 'adjective',
  'past participle': 'adjective',
  'present participle': 'adjective',
  дієприкметник: 'adjective',
  gerund: 'noun',
  герундій: 'noun',
  adverb: 'adverb',
  adv: 'adverb',
  прислівник: 'adverb',
  присл: 'adverb',
  'adverb phrase': 'adverb phrase',
  'adverbial phrase': 'adverbial phrase',
  'прислівникова фраза': 'adverbial phrase',
  'phrasal verb': 'phrasal verb',
  'phr v': 'phrasal verb',
  'phrasal v': 'phrasal verb',
  pv: 'phrasal verb',
  'фразове дієслово': 'phrasal verb',
  'фраз дієслово': 'phrasal verb',
  'prepositional phrase': 'prepositional phrase',
  'прийменникова фраза': 'prepositional phrase',
  idiom: 'idiom',
  idm: 'idiom',
  ідіома: 'idiom',
  'idiomatic expression': 'idiom',
  'idiomatic phrase': 'idiom',
  'ідіоматичний вираз': 'idiom',
  фразеологізм: 'idiom',
  phrase: 'phrase',
  phr: 'phrase',
  фраза: 'phrase',
  'стала фраза': 'phrase',
  'сталий вираз': 'phrase',
  'розмовна фраза': 'phrase',
  'розмовний вираз': 'phrase',
  'часта фраза': 'phrase',
  'fixed phrase': 'phrase',
  'fixed expression': 'phrase',
  'set phrase': 'phrase',
  'set expression': 'phrase',
  'spoken phrase': 'phrase',
  'common phrase': 'phrase',
  'linking phrase': 'phrase',
  'вставне слово': 'phrase',
  'вставна фраза': 'phrase',
  'сполучна фраза': 'phrase',
  'discourse marker': 'phrase',
  connector: 'conjunction',
  expression: 'phrase',
  expr: 'phrase',
  вираз: 'phrase',
  slang: 'slang',
  сленг: 'slang',
  proverb: 'idiom',
  saying: 'idiom',
  прислівя: 'idiom',
  "прислів'я": 'idiom',
  'прислів’я': 'idiom',
  preposition: 'preposition',
  prep: 'preposition',
  прийменник: 'preposition',
  conjunction: 'conjunction',
  conj: 'conjunction',
  сполучник: 'conjunction',
  pronoun: 'pronoun',
  pron: 'pronoun',
  займенник: 'pronoun',
  determiner: 'determiner',
  det: 'determiner',
  визначник: 'determiner',
  article: 'article',
  артикль: 'article',
  particle: 'particle',
  частка: 'particle',
  interjection: 'interjection',
  interj: 'interjection',
  exclamation: 'interjection',
  вигук: 'interjection',
  collocation: 'collocation',
  colloc: 'collocation',
  словосполучення: 'collocation',
  колокація: 'collocation',
  abbreviation: 'abbreviation',
  acronym: 'abbreviation',
  абревіатура: 'abbreviation',
  prefix: 'prefix',
  suffix: 'suffix',
};

const PLACEHOLDER_INNER_PATTERNS = [
  /^\.{2,}$/,
  /^\/\.{2,}\/$/,
  /^ipa(?:\s*\/\.{2,}\/)?$/i,
  /^транскрипція(?:\s+ipa)?$/i,
  /^вираз(?:\/слово)?$/i,
  /^слово(?:\/вираз)?$/i,
  /^word(?:\/phrase)?$/i,
  /^term$/i,
  /^expression$/i,
  /^переклад(?:\s+українською)?$/i,
  /^український\s+переклад$/i,
  /^translation$/i,
  /^частина\s+мови$/i,
  /^part\s+of\s+speech$/i,
  /^pos$/i,
  /^syn1(?:\s*,\s*syn2)?$/i,
  /^ant1(?:\s*,\s*ant2)?$/i,
  /^синонім(?:и)?$/i,
  /^антонім(?:и)?$/i,
  /^коротке\s+пояснення$/i,
  /^пояснення(?:\s+вживання)?$/i,
  /^вживання$/i,
  /^usage$/i,
  /^приклад$/i,
  /^example$/i,
  /^немає$/i,
  /^none$/i,
  /^n\/a$/i,
  /^[-–—]$/,
  /^уточнити\s+переклад$/i,
];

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
  /^синоніми\s*:?$/i,
  /^антоніми\s*:?$/i,
  /^вживання\s*:?$/i,
  /^список\s+слів\b/i,
  /^формат\s*(?:списку|повернення)?\s*:?$/i,
  /^поверни\s+додаткову\s+інформацію\b/i,
  /^ось\s+(?:список|доповнений|заповнений|переклад|відповідь|слова)\b/i,
  /^here\s+(?:is|are)\s+the\b/i,
  /^sure[,!.]?\s+here\b/i,
  /^додаткова\s+інформація\b/i,
  /^english\s*$/i,
  /^ukrainian\s*$/i,
  /^word\s*$/i,
  /^translation\s*$/i,
  /^слово\s*$/i,
  /^переклад\s*$/i,
];

export interface EquivalentMatchResult {
  word: WordItem;
  matchType: 'exact' | 'canonical' | 'morphological' | 'variant' | 'fuzzy';
  matchedKey: string;
  similarity?: number;
}

export interface SimilarWordCandidate {
  en: string;
  uk: string;
  ipa?: string | null;
  partOfSpeech?: string | null;
  source: 'dictionary' | 'curated';
  similarity: number;
  wordId?: number;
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

export function isPlaceholderToken(raw: string): boolean {
  const cleaned = cleanSpaces(raw)
    .replace(/^\[+|\]+$/g, '')
    .replace(/^<+|>+$/g, '')
    .trim();
  if (!cleaned) return true;
  return PLACEHOLDER_INNER_PATTERNS.some((re) => re.test(cleaned));
}

/**
 * Якщо користувач або ШІ залишив квадратні дужки шаблону навколо реального тексту
 * (напр., "[abolish]" або "[скасувати]" або "[/əˈbɒlɪʃ/]"), акуратно знімає їх.
 * Якщо всередині лише заповнювач ("[переклад українською]", "[...]"), повертає ''.
 */
export function unwrapTemplateBrackets(raw: string): string {
  let s = cleanSpaces(raw);
  if (!s) return '';
  if (s.startsWith('[') && s.endsWith(']') && s.indexOf(']') === s.length - 1) {
    const inner = cleanSpaces(s.slice(1, -1));
    if (!inner || isPlaceholderToken(inner)) return '';
    s = inner;
  }
  if (isPlaceholderToken(s)) return '';
  return s;
}

/**
 * Прибирає нумерацію списків (1., 1), (1), №1, #1), буліти, чекбокси, markdown-теги та виноски [1].
 */
export function stripListAndNumberNoise(raw: string): string {
  let s = String(raw || '').trim();
  for (let pass = 0; pass < 4; pass += 1) {
    const prev = s;
    s = s
      .replace(/^>\s*/, '')
      .replace(/^[-*•▪▫◦▸▹►✓✔✅🔹📌👉➡️🟡🟢🔵]+\s*/, '')
      .replace(/^\[[ xX✓✔]?\]\s*/, '')
      .replace(/^(?:№|#)?\s*\(?\d{1,4}\)?[.):]\s+/, '')
      .replace(/^\d{1,4}\s*[-–—]\s+(?=[A-Za-zА-ЯІЇЄҐа-яіїєґ["“«'*])/, '')
      .replace(/^\d{1,4}[.)](?=[A-Za-zА-ЯІЇЄҐа-яіїєґ["“«'*])/, '')
      .trim();
    if (s === prev) break;
  }
  s = s
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*([^*\s][^*]*?)\*/g, '$1');

  s = s.replace(/\s+(?:\[\d{1,3}\]|\(\d{1,3}\))$/g, '');
  return cleanSpaces(s);
}

/**
 * Очищує та перевіряє англійський термін.
 * Автоматично знімає дужки шаблону "[word]". Відхиляє лише порожні рядки, чисті числа/дати або службові заголовки.
 */
export function cleanAndValidateCandidateTerm(raw: string): {
  term: string;
  rejectedReason?: string;
} {
  let cleaned = stripListAndNumberNoise(raw);
  cleaned = cleaned.replace(/^(?:word|term|phrase|expression|english|en|слово|вираз|фраза|англійськ(?:а|ою))\s*:\s*/i, '');
  cleaned = unwrapTemplateBrackets(cleaned);
  cleaned = cleaned.replace(/^["'«“”]+|["'»“”]+$/g, '').trim();
  cleaned = cleanSpaces(cleaned);

  if (!cleaned) {
    return { term: '', rejectedReason: 'порожній вираз' };
  }
  if (isPlaceholderToken(cleaned)) {
    return { term: '', rejectedReason: 'шаблонний заповнювач замість слова' };
  }
  if (/^[\d\s.,:/\-–—()%]+$/.test(cleaned)) {
    return { term: cleaned, rejectedReason: 'містить лише цифри/дату, а не слово' };
  }
  // Відхиляємо дати на кшталт "Nov 30, 2026" або "2026-12-01"
  if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(cleaned) || /^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(cleaned)) {
    return { term: cleaned, rejectedReason: 'дата, а не слово' };
  }
  if (!hasLatinChars(cleaned) || (cleaned.match(/[a-zA-Z]/g)?.length ?? 0) < 1) {
    return { term: cleaned, rejectedReason: 'має містити англійське слово (латиницею)' };
  }
  if (hasCyrillicChars(cleaned)) {
    return { term: cleaned, rejectedReason: 'англійське поле містить кирилицю' };
  }
  if (cleaned.length > 110 || cleaned.split(/\s+/).length > 14) {
    return { term: cleaned, rejectedReason: 'надто довгий фрагмент для окремого слова/фрази' };
  }
  if (JUNK_TERM_PATTERNS.some((re) => re.test(cleaned))) {
    return { term: cleaned, rejectedReason: 'службовий заголовок або нотатка' };
  }

  return { term: cleaned };
}

/**
 * Приводить частину мови до єдиного канонічного вигляду або повертає '' якщо це не частина мови.
 * Підтримує дужки "[verb]", "(verb)", префікси "Частина мови: verb", "POS: adj",
 * комбінації через "/", ",", ";", "&", "and", "і", "та".
 */
export function normalizePartOfSpeechStrict(rawPos: string | null | undefined): string {
  let cleaned = cleanSpaces(String(rawPos || ''))
    .replace(/^(?:частина\s+мови|част\.?\s*мови|part\s+of\s+speech|pos|тип)\s*[:\-]?\s*/i, '')
    .trim();
  cleaned = unwrapTemplateBrackets(cleaned);
  if (cleaned.startsWith('(') && cleaned.endsWith(')') && cleaned.indexOf(')') === cleaned.length - 1) {
    cleaned = cleanSpaces(cleaned.slice(1, -1));
  }
  cleaned = cleaned
    .toLowerCase()
    .replace(/\((?:[^)]*)\)/g, ' ')
    .replace(/\./g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned || hasDigits(cleaned)) return '';

  if (VALID_POS_CANONICAL[cleaned]) {
    return VALID_POS_CANONICAL[cleaned];
  }

  // Підтримка комбінованих варіантів: "verb/noun", "adjective, verb", "noun & verb", "дієслово і іменник"
  if (/[\/,;&+]|\s+(?:and|or|та|і|й|або)\s+/i.test(cleaned)) {
    const parts = cleaned
      .split(/\s*[\/,;&+]\s*|\s+(?:and|or|та|і|й|або)\s+/i)
      .map((p) => p.trim())
      .filter(Boolean);
    const mapped = parts.map((part) => VALID_POS_CANONICAL[part] || '').filter(Boolean);
    if (mapped.length > 0 && mapped.length === parts.length) {
      return Array.from(new Set(mapped)).join(' / ');
    }
    if (mapped.length > 0 && parts.length <= 3) {
      return Array.from(new Set(mapped)).join(' / ');
    }
  }

  return '';
}

export function isValidIpaFormat(rawIpa: string | null | undefined): boolean {
  let cleaned = cleanSpaces(String(rawIpa || ''));
  if (!cleaned) return false;
  cleaned = cleaned
    .replace(/^\[+|\]+$/g, '')
    .replace(/^(?:ipa|транскрипція(?:\s+ipa)?|pronunciation)\s*[:\-]?\s*/i, '')
    .replace(/\((?:uk|us|br|am|brit|amer)\)/gi, '')
    .trim();
  const inner = cleaned.replace(/^\[+|\]+$/g, '').replace(/^\/+|\/+$/g, '').trim();
  if (!inner || /^\.{2,}$/.test(inner) || inner.length < 2) return false;
  if (hasDigits(inner) || hasCyrillicChars(inner)) return false;
  return /[a-zA-Zɑɒæɛɜɪɔʊʌəʃʒθðŋˈˌːɹɾɫʔ]/.test(inner);
}

/**
 * Намагається витягти IPA-транскрипцію з фрагмента на кшталт:
 * "/əˈbɒl.ɪʃ/", "[əˈbɒlɪʃ]", "IPA /əˈbɒlɪʃ/", "[IPA: /əˈbɒlɪʃ/]", "Транскрипція: /.../"
 */
export function extractIpaCandidate(raw: string): string {
  let s = cleanSpaces(raw);
  if (!s) return '';
  if (s.startsWith('[') && s.endsWith(']')) {
    const inner = cleanSpaces(s.slice(1, -1));
    if (/^(?:ipa|транскрипція)\b/i.test(inner) || (inner.startsWith('/') && inner.endsWith('/'))) {
      s = inner;
    }
  }
  const hasExplicitPrefix = /^(?:ipa|транскрипція(?:\s+ipa)?|pronunciation)(?:\s*[:\-]|\s+(?=\/|\[))/i.test(s);
  const stripped = cleanSpaces(
    s
      .replace(/^(?:ipa|транскрипція(?:\s+ipa)?|pronunciation)\s*[:\-]?\s*/i, '')
      .replace(/\b(?:uk|us)\s*[:.]\s*/gi, '')
      .replace(/\((?:uk|us|br|am|gb)\)/gi, '')
  );
  if (!stripped || hasCyrillicChars(stripped) || hasDigits(stripped)) return '';

  // Спершу явні /.../
  const slashMatch = stripped.match(/\/([^/\n]{2,90}(?:\s*\/\s*[^/\n]{2,40})?)\//);
  if (slashMatch) {
    const candidate = cleanSpaces(slashMatch[1]);
    if (isValidIpaFormat(candidate)) {
      return `/${candidate}/`;
    }
  }

  const isBracketed = /^\[[^\]]{2,90}\]$/.test(stripped);
  const hasIpaSymbols = /[ɑɒæɛɜɪɔʊʌəʃʒθðŋˈˌːɹɾɫʔ]/.test(stripped);
  if (hasExplicitPrefix || isBracketed || (hasIpaSymbols && stripped.split(/\s+/).length <= 10)) {
    const inner = stripped.replace(/^\[+|\]+$/g, '').replace(/^\/+|\/+$/g, '').trim();
    if (isValidIpaFormat(inner)) {
      return `/${inner}/`;
    }
  }

  return '';
}

function normalizeUkUsSpelling(text: string): string {
  return text
    .replace(/centred/g, 'centered')
    .replace(/centre/g, 'center')
    .replace(/theatre/g, 'theater')
    .replace(/metre/g, 'meter')
    .replace(/litre/g, 'liter')
    .replace(/fibre/g, 'fiber')
    .replace(/behaviour/g, 'behavior')
    .replace(/colour/g, 'color')
    .replace(/favour/g, 'favor')
    .replace(/honour/g, 'honor')
    .replace(/humour/g, 'humor')
    .replace(/labour/g, 'labor')
    .replace(/neighbour/g, 'neighbor')
    .replace(/rumour/g, 'rumor')
    .replace(/valour/g, 'valor')
    .replace(/travelling/g, 'traveling')
    .replace(/travelled/g, 'traveled')
    .replace(/cancelled/g, 'canceled')
    .replace(/cancelling/g, 'canceling')
    .replace(/modelling/g, 'modeling')
    .replace(/labelled/g, 'labeled')
    .replace(/organisation/g, 'organization')
    .replace(/organis(e|ed|ing)/g, 'organiz$1')
    .replace(/realis(e|ed|ing)/g, 'realiz$1')
    .replace(/recognis(e|ed|ing)/g, 'recogniz$1')
    .replace(/prioritis(e|ed|ing)/g, 'prioritiz$1')
    .replace(/minimis(e|ed|ing)/g, 'minimiz$1')
    .replace(/maximis(e|ed|ing)/g, 'maximiz$1')
    .replace(/criticis(e|ed|ing)/g, 'criticiz$1')
    .replace(/emphas(is)(e|ed|ing)/g, 'emphasiz$2')
    .replace(/analys(e|ed|ing)/g, 'analyz$1')
    .replace(/defence/g, 'defense')
    .replace(/offence/g, 'offense')
    .replace(/licence/g, 'license')
    .replace(/practise/g, 'practice')
    .replace(/programme/g, 'program')
    .replace(/catalogue/g, 'catalog')
    .replace(/dialogue/g, 'dialog')
    .replace(/\bgrey\b/g, 'gray')
    .replace(/our$/g, 'or')
    .replace(/tre$/g, 'ter')
    .replace(/ise$/g, 'ize')
    .replace(/logue$/g, 'log');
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
  if (t.length <= 2) return t;

  t = normalizeUkUsSpelling(t);
  if (t.length <= 3) return t;

  if (t.endsWith('ies') && t.length > 4) return `${t.slice(0, -3)}y`;
  if (t.endsWith('ied') && t.length > 4) return `${t.slice(0, -3)}y`;
  if (t.endsWith('sses') || t.endsWith('xes') || t.endsWith('ches') || t.endsWith('shes')) {
    return t.slice(0, -2);
  }
  if (t.endsWith('s') && !t.endsWith('ss') && !t.endsWith('us') && !t.endsWith('is') && t.length > 3) {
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
 * Обчислює схожість двох рядків у діапазоні [0, 1] на базі відстані Левенштейна.
 */
export function stringSimilarity(aRaw: string, bRaw: string): number {
  const a = cleanSpaces(aRaw).toLowerCase();
  const b = cleanSpaces(bRaw).toLowerCase();
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  if (Math.abs(a.length - b.length) / maxLen > 0.45) return 0;

  let prev = new Array<number>(b.length + 1);
  let curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) prev[j] = j;

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j += 1) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }

  return 1 - prev[b.length] / maxLen;
}

/**
 * Формує всі канонічні ключі терміну (з урахуванням "to ", "to be ", артиклів "a/an/the",
 * дефісів, UK/US правопису, дужок "(...)" і варіантів через "/").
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
    const withoutParens = cleanSpaces(part.replace(/\([^)]*\)/g, ' '));
    const candidates = [part, withoutParens].filter(Boolean);

    for (const c of candidates) {
      const normalizedHyphens = cleanSpaces(c.replace(/[-–—]/g, ' '));
      const spellingNorm = normalizeUkUsSpelling(normalizedHyphens);
      const strippedLead = cleanSpaces(
        spellingNorm
          .replace(/^to\s+be\s+/i, '')
          .replace(/^to\s+/i, '')
          .replace(/^(?:a|an|the)\s+/i, '')
          .replace(/\b(?:someone|something|somebody|sb|sth|my|your|one's|ones)\b/gi, ' ')
      );
      const noInternalArticles = cleanSpaces(
        strippedLead
          .split(/\s+/)
          .filter((tok) => tok && !['a', 'an', 'the'].includes(tok))
          .join(' ')
      );
      if (c) canonicalSet.add(c);
      if (spellingNorm) canonicalSet.add(spellingNorm);
      if (strippedLead) canonicalSet.add(strippedLead);
      if (noInternalArticles && noInternalArticles.length >= 3) {
        canonicalSet.add(noInternalArticles);
      }
      const collapsed = noInternalArticles.replace(/[\s'’]/g, '');
      if (collapsed.length >= 4) {
        canonicalSet.add(collapsed);
      }

      const tokens = (noInternalArticles || strippedLead || spellingNorm)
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
  words: WordItem[],
  options?: { allowFuzzy?: boolean }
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
    if (!w.en?.trim()) continue;
    const wExact = cleanSpaces(w.en).toLowerCase().replace(/’/g, "'");
    if (wExact === cand.exact && posCompatible(w)) {
      return { word: w, matchType: 'exact', matchedKey: w.en, similarity: 1 };
    }
  }

  // 2. Канонічний збіг ("to declutter" <-> "declutter", "a red flag" <-> "red flag", дефіси, UK/US, дужки)
  for (const w of words) {
    if (!w.en?.trim() || !posCompatible(w)) continue;
    const wVars = buildTermCanonicalVariants(w.en);
    const shared = cand.canonical.find((k) => k.length >= 3 && wVars.canonical.includes(k));
    if (shared) {
      const isSlashVariant = w.en.includes('/') || candidateTerm.includes('/');
      return {
        word: w,
        matchType: isSlashVariant ? 'variant' : 'canonical',
        matchedKey: w.en,
        similarity: 0.98,
      };
    }
  }

  // 3. Морфологічний збіг (remedies <-> remedy, concealed <-> conceal, self-centred <-> self-centered)
  for (const w of words) {
    if (!w.en?.trim() || !posCompatible(w)) continue;
    const wVars = buildTermCanonicalVariants(w.en);
    const sharedMorph = cand.morphological.find((m) => m.length >= 4 && wVars.morphological.includes(m));
    if (sharedMorph) {
      return {
        word: w,
        matchType: 'morphological',
        matchedKey: w.en,
        similarity: 0.94,
      };
    }
  }

  // 4. Резерв: точний або канонічний збіг без фільтра POS (щоб уникати повторів у базі)
  for (const w of words) {
    if (!w.en?.trim()) continue;
    const wVars = buildTermCanonicalVariants(w.en);
    if (
      wVars.exact === cand.exact ||
      cand.canonical.some((k) => k.length >= 3 && wVars.canonical.includes(k))
    ) {
      return {
        word: w,
        matchType: 'canonical',
        matchedKey: w.en,
        similarity: 0.95,
      };
    }
  }

  // 5. Опційний нечіткий пошук схожих слів (опечатки, дрібні варіації фраз)
  if (options?.allowFuzzy) {
    const primary = cand.canonical[cand.canonical.length > 1 ? 1 : 0] || cand.exact;
    const minLen = primary.includes(' ') ? 8 : 6;
    const threshold = primary.includes(' ') ? 0.86 : 0.88;
    if (primary.length >= minLen) {
      let best: { word: WordItem; sim: number } | null = null;
      for (const w of words) {
        if (!w.en?.trim()) continue;
        const wVars = buildTermCanonicalVariants(w.en);
        for (const wk of wVars.canonical) {
          if (wk.length < minLen - 1) continue;
          const sim = stringSimilarity(primary, wk);
          if (sim >= threshold && (!best || sim > best.sim)) {
            best = { word: w, sim };
          }
        }
      }
      if (best) {
        return {
          word: best.word,
          matchType: 'fuzzy',
          matchedKey: best.word.en,
          similarity: best.sim,
        };
      }
    }
  }

  return null;
}

/**
 * Шукає схожий термін у довільному списку кандидатів (напр., pendingWords фідбеку).
 */
export function isTermEquivalentOrSimilar(a: string, b: string, fuzzyThreshold = 0.8): boolean {
  const va = buildTermCanonicalVariants(a);
  const vb = buildTermCanonicalVariants(b);
  if (!va.exact || !vb.exact) return false;
  if (va.exact === vb.exact) return true;
  if (va.canonical.some((k) => k.length >= 2 && vb.canonical.includes(k))) return true;
  if (va.morphological.some((m) => m.length >= 3 && vb.morphological.includes(m))) return true;

  for (const ka of va.canonical) {
    if (ka.length < 4) continue;
    for (const kb of vb.canonical) {
      if (kb.length < 4) continue;
      if (stringSimilarity(ka, kb) >= fuzzyThreshold) return true;
    }
  }
  return false;
}

/**
 * Шукає відповідник у вбудованому кураторському банку (точний, канонічний, морфологічний, нечіткий).
 */
export function findCuratedEquivalent(
  candidateTerm: string,
  candidatePos?: string | null,
  options?: { allowFuzzy?: boolean }
): CuratedVocabularyEntry | undefined {
  const cand = buildTermCanonicalVariants(candidateTerm);
  if (!cand.exact) return undefined;
  const posKey = normalizePartOfSpeechStrict(candidatePos);

  const scoreItem = (item: CuratedVocabularyEntry): number => {
    const iv = buildTermCanonicalVariants(item.term);
    let score = 0;
    if (iv.exact === cand.exact) score += 100;
    else if (cand.canonical.some((k) => k.length >= 3 && iv.canonical.includes(k))) score += 75;
    else if (cand.morphological.some((m) => m.length >= 4 && iv.morphological.includes(m))) score += 55;
    else if (options?.allowFuzzy && cand.exact.length >= 5) {
      let bestSim = 0;
      for (const ck of cand.canonical) {
        if (ck.length < 5) continue;
        for (const ik of iv.canonical) {
          if (ik.length < 5) continue;
          const sim = stringSimilarity(ck, ik);
          if (sim > bestSim) bestSim = sim;
        }
      }
      if (bestSim >= 0.86) score += Math.round(bestSim * 45);
      else return 0;
    } else return 0;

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

function normalizeUkrainianVariants(rawUk: string): string[] {
  const base = cleanSpaces(rawUk)
    .toLowerCase()
    .replace(/’|`/g, "'")
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[«»"“”!.?…]/g, ' ');
  const parts = base
    .split(/[,;/|]+/)
    .map((p) => cleanSpaces(p))
    .filter((p) => p.length >= 2);
  const full = cleanSpaces(base.replace(/[,;/|]+/g, ' '));
  const out = new Set<string>(parts);
  if (full.length >= 2) out.add(full);
  return Array.from(out);
}

/**
 * Шукає слово в кураторському словнику за українським перекладом (для додавання «тільки українською»).
 */
export function findCuratedByUkrainian(rawUk: string): CuratedVocabularyEntry | undefined {
  const queryVars = normalizeUkrainianVariants(rawUk);
  if (queryVars.length === 0) return undefined;

  let best: { entry: CuratedVocabularyEntry; score: number } | null = null;
  for (const item of CURATED_VOCABULARY) {
    if (!item.translation) continue;
    const itemVars = normalizeUkrainianVariants(item.translation);
    let score = 0;
    for (const q of queryVars) {
      for (const iv of itemVars) {
        if (q === iv) {
          score = Math.max(score, 100);
        } else if (q.length >= 4 && iv.length >= 4) {
          const sim = stringSimilarity(q, iv);
          if (sim >= 0.84) {
            score = Math.max(score, Math.round(sim * 85));
          }
        }
      }
    }
    if (score > 0 && (!best || score > best.score)) {
      best = { entry: item, score };
    }
  }
  return best?.entry;
}

/**
 * Шукає слово у словнику користувача за українським перекладом.
 */
export function findWordByUkrainian(rawUk: string, words: WordItem[]): WordItem | undefined {
  const queryVars = normalizeUkrainianVariants(rawUk);
  if (queryVars.length === 0) return undefined;

  let best: { word: WordItem; score: number } | null = null;
  for (const w of words) {
    if (!w.uk?.trim()) continue;
    const itemVars = normalizeUkrainianVariants(w.uk);
    let score = 0;
    for (const q of queryVars) {
      for (const iv of itemVars) {
        if (q === iv) {
          score = Math.max(score, 100);
        } else if (q.length >= 4 && iv.length >= 4) {
          const sim = stringSimilarity(q, iv);
          if (sim >= 0.86) {
            score = Math.max(score, Math.round(sim * 85));
          }
        }
      }
    }
    if (score > 0 && (!best || score > best.score)) {
      best = { word: w, score };
    }
  }
  return best?.word;
}

/**
 * Повертає до `limit` схожих слів із бази користувача та кураторського словника (EN або UK).
 */
export function findSimilarWords(
  query: string,
  words: WordItem[],
  limit = 5
): SimilarWordCandidate[] {
  const q = cleanSpaces(query).toLowerCase();
  if (q.length < 2) return [];
  const isUk = hasCyrillicChars(q) && !hasLatinChars(q);
  const scored: SimilarWordCandidate[] = [];
  const seenEn = new Set<string>();

  const evalEntry = (
    en: string,
    uk: string,
    ipa: string | null | undefined,
    pos: string | null | undefined,
    source: 'dictionary' | 'curated',
    wordId?: number
  ) => {
    const key = cleanSpaces(en || uk).toLowerCase();
    if (!key || seenEn.has(key)) return;
    let sim = 0;
    if (isUk) {
      const vars = normalizeUkrainianVariants(uk);
      for (const v of vars) {
        if (v === q) sim = Math.max(sim, 1);
        else if (v.includes(q) || q.includes(v)) sim = Math.max(sim, 0.82);
        else sim = Math.max(sim, stringSimilarity(q, v));
      }
    } else {
      const vars = buildTermCanonicalVariants(en);
      for (const v of vars.canonical) {
        if (v === q) sim = Math.max(sim, 1);
        else if (v.startsWith(q) || q.startsWith(v)) sim = Math.max(sim, 0.84);
        else if (v.includes(q)) sim = Math.max(sim, 0.78);
        else sim = Math.max(sim, stringSimilarity(q, v));
      }
    }
    if (sim >= 0.65) {
      seenEn.add(key);
      scored.push({ en, uk, ipa, partOfSpeech: pos, source, similarity: sim, wordId });
    }
  };

  for (const w of words) {
    evalEntry(w.en, w.uk, w.ipa, w.partOfSpeech, 'dictionary', w.id);
  }
  for (const c of CURATED_VOCABULARY) {
    evalEntry(c.term, c.translation, c.ipa, c.part_of_speech, 'curated');
  }

  return scored.sort((a, b) => b.similarity - a.similarity).slice(0, limit);
}

/**
 * Перевіряє валідність українського перекладу (акуратно розпаковує "[переклад]").
 */
export function validateUkrainianTranslation(rawUk: string): {
  uk: string;
  issue?: string;
} {
  let uk = stripListAndNumberNoise(rawUk)
    .replace(/^(?:переклад(?:\s+українською)?|українськ(?:а|ою)|translation|uk|ua)\s*:\s*/i, '')
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .trim();
  uk = unwrapTemplateBrackets(uk);
  uk = uk.replace(/^["'«“”]+|["'»“”]+$/g, '').trim();
  uk = cleanSpaces(uk);

  if (!uk) {
    return { uk: '', issue: 'відсутній український переклад' };
  }
  if (isPlaceholderToken(uk)) {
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
 * Гнучка перевірка запису перед додаванням у базу даних.
 * Дозволяє зберігати слова без IPA, без частини мови і навіть лише однією мовою (EN або UK),
 * якщо переклад або транскрипцію не знайдено.
 */
export function validateWordBeforeSave(params: {
  en: string;
  uk: string;
  ipa?: string | null;
  partOfSpeech?: string | null;
  synonymsCount?: number;
  usageUk?: string | null;
  requireRichMetadata?: boolean;
  allowSingleLanguage?: boolean;
}): {
  ok: boolean;
  reasons: string[];
  cleanEn: string;
  cleanUk: string;
  cleanPos: string;
} {
  const reasons: string[] = [];
  const rawEn = cleanSpaces(params.en || '');
  const rawUk = cleanSpaces(params.uk || '');
  const allowSingle = params.allowSingleLanguage !== false;

  const termCheck = rawEn ? cleanAndValidateCandidateTerm(rawEn) : { term: '' };
  const ukCheck = rawUk ? validateUkrainianTranslation(rawUk) : { uk: '' };

  if (rawEn && termCheck.rejectedReason && !allowSingle) {
    reasons.push(termCheck.rejectedReason);
  }
  if (!allowSingle && ukCheck.issue) {
    reasons.push(ukCheck.issue);
  }

  const cleanEn = termCheck.rejectedReason ? '' : termCheck.term;
  const cleanUk = ukCheck.issue ? '' : ukCheck.uk;

  if (!cleanEn && !cleanUk) {
    if (termCheck.rejectedReason) reasons.push(termCheck.rejectedReason);
    else if (ukCheck.issue) reasons.push(ukCheck.issue);
    else reasons.push('потрібно вказати хоча б англійське або українське слово');
  }

  const cleanPos =
    normalizePartOfSpeechStrict(params.partOfSpeech) ||
    cleanSpaces(unwrapTemplateBrackets(String(params.partOfSpeech || '')));

  if (params.requireRichMetadata === true) {
    if (!isValidIpaFormat(params.ipa)) {
      reasons.push('бракує IPA транскрипції (/.../)');
    }
    if (!normalizePartOfSpeechStrict(params.partOfSpeech)) {
      reasons.push('бракує частини мови');
    }
  }

  return {
    ok: reasons.length === 0,
    reasons,
    cleanEn,
    cleanUk,
    cleanPos,
  };
}
