import type { User } from 'firebase/auth';
import { APP_CONFIG } from '../config/appConfig.ts';
import { auth } from './firebase.ts';
import {
  getActiveCloudOwner,
  loadCloudAppState,
  queueCloudAppStateSave,
} from './firestoreSync.ts';
import {
  WEEKLY_B2_C1_LESSONS,
  RECOMMENDED_FILMS_TO_WATCH,
  DEFAULT_CUSTOM_SECTIONS,
} from '../data/curriculumData.ts';
import {
  DEFAULT_DEVELOPER_PROPOSALS,
  extractDeveloperProposalTitlesFromFeedback,
} from '../data/grammarData.ts';
import { extractStructuredTutorFeedback } from './tutorFeedbackParser.ts';
import { CURATED_VOCABULARY } from '../data/curatedVocabulary.ts';
import {
  buildWordItemFromParsedEntry,
  findDuplicateByTermAndPos,
  mergeMissingFieldsIntoWord,
  normalizeIpa,
  normalizeSpaces,
  parseWordBatchWithDiagnostics,
  stripToTermKey,
  toSynonymItems,
  wordDuplicateKey,
  type ParsedWordEntry,
} from './wordEntryParser.ts';
import {
  buildTermCanonicalVariants,
  cleanAndValidateCandidateTerm,
  findCuratedEquivalent,
  findSimilarWords,
  findWordByUkrainian,
  findWordEquivalent,
  hasCyrillicChars,
  hasDigits,
  hasLatinChars,
  isTermEquivalentOrSimilar,
  isValidIpaFormat,
  normalizePartOfSpeechStrict,
  STANDARD_WORD_FORMAT,
  stripListAndNumberNoise,
  validateUkrainianTranslation,
  validateWordBeforeSave,
  type RejectedImportEntry,
} from './wordMatcherFormula.ts';
import {
  expandWordCardData,
  lookupWordTranslationAndMeta,
  verifyWordWithLinguisticAI,
} from './wordEnrichment.ts';
import {
  evaluatePassageTranslation,
  evaluateSingleTranslation,
  generateContextualPassage,
  generateSixQuestions,
  prioritizeWordsForPractice,
} from './contextualPracticeGenerator.ts';
import {
  buildGamificationSummary,
  createInitialGamificationState,
  recordDailyLogin,
  recordExerciseCompletion,
  type GamificationStoreState,
} from './gamification.ts';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  normalizeNotificationSettings,
  sanitizeExternalUrl,
} from './notifications.ts';
import type {
  DailyEnglishPack,
  DailyPlan,
  DailyProgressDay,
  DashboardResponse,
  DebateItem,
  DeveloperProposalItem,
  LessonItem,
  NotificationSettings,
  PersonalTaskItem,
  PhraseDrillItem,
  QuestionDrillItem,
  ScreenplayAnalysisNoteItem,
  ScreenwritingDayRecord,
  SelfDevEntryItem,
  StoryIdeaItem,
  TutorFeedbackItem,
  TutorFeedbackPendingWord,
  UserProfile,
  WordItem,
} from '../types/app.ts';

export const TUTOR_WORD_FORMAT_TEMPLATE = STANDARD_WORD_FORMAT;

const STORE_KEY = 'rytm_dnya_local_store_v2';
const CURRENT_CURATED_SEED_VERSION = 4;

export interface LocalNoteItem {
  id: number;
  date: string;
  track: string;
  category?: string;
  type?: 'text' | 'link';
  url?: string | null;
  title: string | null;
  content: string;
  createdAt?: string;
}

export interface LocalMistakeItem {
  id: number;
  originalText: string;
  userFragment: string;
  correction: string;
  explanationUk: string;
  ruleUk: string;
  resolved: boolean;
  createdAt: string;
}

export interface LocalStoreState {
  nextId: number;
  user: UserProfile;
  plans: DailyPlan[];
  words: WordItem[];
  tasks: PersonalTaskItem[];
  debates: DebateItem[];
  selfDevEntries: SelfDevEntryItem[];
  screenplayNotes: ScreenplayAnalysisNoteItem[];
  storyIdeas?: StoryIdeaItem[];
  screenwritingDaily?: Record<string, { didWriteToday: boolean; analyzedAndRead: boolean; pagesWritten: number }>;
  screenwritingDayRecords?: Record<string, ScreenwritingDayRecord>;
  dailyProgressByDate?: Record<string, DailyProgressDay>;
  notes: LocalNoteItem[];
  mistakes: LocalMistakeItem[];
  tutorFeedbacks: TutorFeedbackItem[];
  developerProposals?: DeveloperProposalItem[];
  developerProposalsSeeded?: boolean;
  deletedWordKeys?: string[];
  curatedSeeded?: boolean;
  curatedSeedVersion?: number;
  gamification?: GamificationStoreState;
  completedLessonIds: number[];
}

export function getKyivTodayClient(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Kyiv',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function getKyivTomorrowClient(): string {
  const today = getKyivTodayClient();
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function createInitialState(): LocalStoreState {
  const today = getKyivTodayClient();
  return {
    nextId: 100,
    user: {
      id: 1,
      uid: 'local-owner',
      email: APP_CONFIG.ownerEmail,
      displayName: 'Особистий кабінет',
      englishLevel: 'B2',
      placementTestDone: true,
      accent: 'US',
      timezone: APP_CONFIG.timezone,
      yogaGoalMinutes: 60,
      readingGoalPages: 10,
        scheduleJson: [
        { id: 'yoga', time: '07:30', title: 'Йога (відмітка дня)', duration: 'щодня', track: 'yoga' },
        { id: 'english', time: '09:00', title: 'Англійська B2→C1 · Слова дня, вправи, питання й фрази', duration: '45 хв', track: 'english' },
        { id: 'debates', time: '14:00', title: 'Дебати · 1 год спілкування та інсайти', duration: '60 хв', track: 'debates' },
        { id: 'self_dev', time: '19:00', title: 'Щось нове · Нотатка дня', duration: 'щодня', track: 'self_dev' },
        { id: 'screenwriting', time: '20:30', title: 'Сценаристика · Розбір і 5+ сторінок', duration: '45 хв', track: 'screenwriting' },
      ],
      customSectionsJson: DEFAULT_CUSTOM_SECTIONS,
      watchedFilmsJson: [],
      grammarCompletedIdsJson: [],
      notificationSettingsJson: { ...DEFAULT_NOTIFICATION_SETTINGS },
      adaptiveSettingsJson: {
        requestRetention: 0.9,
        highAccuracyNewLimit: 9,
        midAccuracyNewLimit: 6,
        pauseQueueThreshold: 60,
      },
    },
    plans: [
      {
        id: 1,
        date: today,
        englishDone: false,
        yogaDone: false,
        readingDone: false,
        scriptDone: false,
        debatesDone: false,
        selfDevDone: false,
        isMinimalDay: false,
      },
    ],
    words: [],
    tasks: [],
    debates: [],
    selfDevEntries: [],
    screenplayNotes: [],
    storyIdeas: [],
    screenwritingDaily: {},
    screenwritingDayRecords: {},
    dailyProgressByDate: {},
    notes: [],
    mistakes: [],
    tutorFeedbacks: [],
    developerProposals: DEFAULT_DEVELOPER_PROPOSALS.map((p, idx) => ({
      id: 1000 + idx,
      title: p.title,
      category: p.category,
      details: p.details,
      source: p.source,
      status: p.status || ('done' as const),
      createdAt: new Date().toISOString(),
    })),
    developerProposalsSeeded: true,
    deletedWordKeys: [],
    curatedSeeded: false,
    curatedSeedVersion: 0,
    gamification: createInitialGamificationState(today),
    completedLessonIds: [],
  };
}

function normalizeWordMetadata(w: WordItem): WordItem {
  const reps = w.repetitionCount ?? w.card?.reps ?? 0;
  const fixedUk = (w.uk || '')
    .replace(/величиний/g, 'величний')
    .replace(/випадково зустрілися/g, 'випадково зустрітися');
  return {
    ...w,
    uk: fixedUk,
    readingUk: '',
    repetitionCount: reps,
    priority: reps === 0 ? 'high' : reps <= 2 ? 'medium' : 'normal',
    lastReviewedAt: w.lastReviewedAt ?? null,
    nextReviewAt: w.nextReviewAt ?? w.card?.due ?? null,
    isInTodayRepeat:
      typeof w.isInTodayRepeat === 'boolean' ? w.isInTodayRepeat : w.status === 'не знаю',
    notificationEnabled: w.notificationEnabled !== false,
    aiVerified: Boolean(w.aiVerified),
    aiCorrectedIpa: Boolean(w.aiCorrectedIpa),
    aiCheckedAt: w.aiCheckedAt ?? null,
  };
}

function addDeletedWordTombstones(
  state: LocalStoreState,
  words: Array<{ en: string; partOfSpeech?: string | null }>
) {
  const set = new Set((state.deletedWordKeys || []).map((k) => k.trim().toLowerCase()).filter(Boolean));
  for (const w of words) {
    if (!w?.en?.trim()) continue;
    set.add(stripToTermKey(w.en));
    set.add(wordDuplicateKey(w.en, w.partOfSpeech));
  }
  state.deletedWordKeys = Array.from(set);
}

function removeDeletedWordTombstones(
  state: LocalStoreState,
  en: string,
  partOfSpeech?: string | null
) {
  if (!state.deletedWordKeys || state.deletedWordKeys.length === 0) return;
  const tKey = stripToTermKey(en);
  const pKey = wordDuplicateKey(en, partOfSpeech);
  state.deletedWordKeys = state.deletedWordKeys.filter((k) => k !== tKey && k !== pKey);
}

function isWordTombstoned(state: LocalStoreState, en: string, partOfSpeech?: string | null): boolean {
  const deletedSet = new Set(
    (state.deletedWordKeys || []).map((k) => k.trim().toLowerCase()).filter(Boolean)
  );
  if (deletedSet.size === 0) return false;
  return deletedSet.has(stripToTermKey(en)) || deletedSet.has(wordDuplicateKey(en, partOfSpeech));
}

function seedCuratedVocabularyIfNeeded(state: LocalStoreState): boolean {
  let changed = false;
  const now = new Date().toISOString();

  if (!state.gamification) {
    state.gamification = createInitialGamificationState(getKyivTodayClient());
    changed = true;
  }

  const maxExistingId = state.words.reduce((max, w) => Math.max(max, w.id || 0), 100);
  if ((state.nextId || 0) < maxExistingId) {
    state.nextId = maxExistingId;
    changed = true;
  }

  if (!state.curatedSeeded || (state.curatedSeedVersion ?? 0) < CURRENT_CURATED_SEED_VERSION) {
    for (const entry of [...CURATED_VOCABULARY].reverse()) {
      if (isWordTombstoned(state, entry.term, entry.part_of_speech)) {
        continue;
      }
      const dup = findDuplicateByTermAndPos(state.words, entry.term, entry.part_of_speech);
      if (dup) {
        const merged = mergeMissingFieldsIntoWord(dup, {
          term: entry.term,
          translation: entry.translation,
          ipa: entry.ipa,
          partOfSpeech: entry.part_of_speech,
          synonyms: entry.synonyms,
          antonyms: entry.antonyms,
          usage: entry.usage,
        });
        if (!dup.examplesJson || dup.examplesJson.length === 0) {
          dup.examplesJson = entry.examples;
          changed = true;
        }
        if (!dup.collocationsJson || dup.collocationsJson.length === 0) {
          dup.collocationsJson = entry.collocations;
          changed = true;
        }
        if (!dup.aiVerified) {
          dup.aiVerified = true;
          dup.aiCheckedAt = now;
          changed = true;
        }
        if (merged) changed = true;
      } else {
        const word: WordItem = {
          id: ++state.nextId,
          en: entry.term,
          uk: entry.translation,
          whereFound: 'Словник B2→C1',
          ipa: normalizeIpa(entry.ipa),
          readingUk: '',
          audioUrl: null,
          partOfSpeech: entry.part_of_speech,
          usageUk: entry.usage,
          examplesJson: entry.examples,
          collocationsJson: entry.collocations,
          antonymsJson: entry.antonyms,
          similarMistakesJson: [],
          zipfScore: 4.3,
          frequencyLabel: 'Часто',
          isNgsl: false,
          spokenUsage: 'часто',
          isAiEstimated: false,
          isIpaAiGenerated: false,
          needsReview: false,
          register: 'нейтральне',
          dataSource: 'curated_seed',
          status: 'нове',
          repetitionCount: 0,
          priority: 'high',
          lastReviewedAt: null,
          aiVerified: true,
          aiCorrectedIpa: Boolean(entry.aiCorrectedIpa),
          aiCheckedAt: now,
          correctDaysJson: [],
          recentErrorDatesJson: [],
          sentenceSuccessCount: 0,
          createdAt: now,
          synonyms: toSynonymItems(entry.synonyms),
          categories: [
            {
              id: state.nextId * 10 + 1,
              name: entry.term.includes(' ') ? 'сталий вираз' : entry.part_of_speech,
              type: 'тип',
            },
            { id: state.nextId * 10 + 2, name: 'B2', type: 'рівень' },
          ],
          card: {
            due: now,
            scheduledDays: 0,
            reps: 0,
            lapses: 0,
            state: 0,
          },
        };
        state.words.unshift(word);
        changed = true;
      }
    }
    state.curatedSeeded = true;
    state.curatedSeedVersion = CURRENT_CURATED_SEED_VERSION;
    changed = true;
  }

  return changed;
}

function recordDailyProgressMetric(
  state: LocalStoreState,
  today: string,
  opts: { wordReviewed?: boolean; wordKnown?: boolean; term?: string; taskTitle?: string; taskDelta?: number }
) {
  if (!state.dailyProgressByDate) state.dailyProgressByDate = {};
  const existing = state.dailyProgressByDate[today] || {
    date: today,
    wordsReviewed: 0,
    wordsKnown: 0,
    tasksCompleted: 0,
    reviewedWordTerms: [],
    completedTitles: [],
  };
  if (opts.wordReviewed) existing.wordsReviewed += 1;
  if (opts.wordKnown) existing.wordsKnown += 1;
  if (opts.taskDelta) existing.tasksCompleted = Math.max(0, existing.tasksCompleted + opts.taskDelta);
  if (opts.term) {
    const terms = new Set(existing.reviewedWordTerms || []);
    terms.add(opts.term);
    existing.reviewedWordTerms = Array.from(terms).slice(-40);
  }
  if (opts.taskTitle) {
    const titles = new Set(existing.completedTitles || []);
    titles.add(opts.taskTitle);
    existing.completedTitles = Array.from(titles).slice(-25);
  }
  state.dailyProgressByDate[today] = existing;
}

function removeIdsFromNotificationQueue(state: LocalStoreState, idsSet: Set<number>) {
  const ns = normalizeNotificationSettings(state.user.notificationSettingsJson);
  ns.shownWordIds = ns.shownWordIds.filter((id) => !idsSet.has(id));
  state.user.notificationSettingsJson = ns;
}

function incrementWordRepetition(
  state: LocalStoreState,
  wordId: number | null | undefined,
  today: string,
  pointsEarned = 5,
  countCompletion = true
): WordItem | null {
  if (!state.gamification) {
    state.gamification = createInitialGamificationState(today);
  }
  if (countCompletion) {
    recordExerciseCompletion(state.gamification, today, pointsEarned, 1);
  }
  if (!wordId || wordId <= 0) return null;
  const w = state.words.find((x) => x.id === wordId);
  if (!w) return null;

  const nextReps = (w.repetitionCount ?? w.card?.reps ?? 0) + 1;
  w.repetitionCount = nextReps;
  w.lastReviewedAt = new Date().toISOString();
  w.priority = nextReps === 0 ? 'high' : nextReps <= 2 ? 'medium' : 'normal';
  if (w.card) {
    w.card.reps = Math.max(w.card.reps || 0, nextReps);
  }
  return w;
}

let memoryStateCache: LocalStoreState | null = null;
let storageListenerBound = false;

function ensureCrossTabCacheInvalidation() {
  if (storageListenerBound || typeof window === 'undefined') return;
  storageListenerBound = true;
  window.addEventListener('storage', (event) => {
    if (event.key === STORE_KEY) {
      memoryStateCache = null;
    }
  });
}

function loadState(): LocalStoreState {
  if (typeof window === 'undefined') return createInitialState();
  ensureCrossTabCacheInvalidation();
  if (memoryStateCache) {
    return memoryStateCache;
  }
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) {
      const init = createInitialState();
      seedCuratedVocabularyIfNeeded(init);
      saveState(init);
      return init;
    }
    const parsed = JSON.parse(raw) as LocalStoreState;
    if (!parsed.user.customSectionsJson || parsed.user.customSectionsJson.length === 0) {
      parsed.user.customSectionsJson = DEFAULT_CUSTOM_SECTIONS;
    }
    parsed.user.notificationSettingsJson = normalizeNotificationSettings(
      parsed.user.notificationSettingsJson
    );
    if (!Array.isArray(parsed.user.watchedFilmsJson)) {
      parsed.user.watchedFilmsJson = [];
    }
    if (!Array.isArray(parsed.storyIdeas)) {
      parsed.storyIdeas = [];
    }
    if (!parsed.screenwritingDaily) {
      parsed.screenwritingDaily = {};
    }
    if (!parsed.screenwritingDayRecords) {
      parsed.screenwritingDayRecords = {};
    }
    if (!parsed.dailyProgressByDate) {
      parsed.dailyProgressByDate = {};
    }
    if (!Array.isArray(parsed.user.grammarCompletedIdsJson)) {
      parsed.user.grammarCompletedIdsJson = [];
    }
    if (!parsed.developerProposalsSeeded) {
      const existing = Array.isArray(parsed.developerProposals) ? parsed.developerProposals : [];
      const seeded = DEFAULT_DEVELOPER_PROPOSALS.map((p) => ({
        id: ++parsed.nextId,
        title: p.title,
        category: p.category,
        details: p.details,
        source: p.source,
        status: p.status || ('done' as const),
        createdAt: new Date().toISOString(),
      }));
      parsed.developerProposals = [...existing, ...seeded];
      parsed.developerProposalsSeeded = true;
      saveState(parsed);
    } else if (Array.isArray(parsed.developerProposals)) {
      const doneTitles = new Set(
        DEFAULT_DEVELOPER_PROPOSALS.filter((p) => p.status === 'done').map((p) =>
          p.title.trim().toLowerCase()
        )
      );
      let changedDone = false;
      parsed.developerProposals = parsed.developerProposals.map((item) => {
        if (item.status !== 'done' && doneTitles.has(item.title.trim().toLowerCase())) {
          changedDone = true;
          return { ...item, status: 'done' as const };
        }
        return item;
      });
      if (changedDone) saveState(parsed);
    }
    if (!Array.isArray(parsed.deletedWordKeys)) {
      parsed.deletedWordKeys = [];
    }
    const repairedChanged = sanitizeAndRepairWordsInState(parsed);
    const seededChanged = seedCuratedVocabularyIfNeeded(parsed);
    if (repairedChanged || seededChanged) {
      saveState(parsed);
    } else {
      memoryStateCache = parsed;
    }
    return parsed;
  } catch {
    const fresh = createInitialState();
    seedCuratedVocabularyIfNeeded(fresh);
    memoryStateCache = fresh;
    return fresh;
  }
}

function sanitizeAndRepairWordsInState(state: LocalStoreState): boolean {
  let changed = false;
  const repaired: WordItem[] = [];
  const canonIndex = new Map<string, number>();
  const ukIndex = new Map<string, number>();
  const tombstonesToAdd: Array<{ en: string; partOfSpeech?: string | null }> = [];

  const indexWord = (w: WordItem, idx: number) => {
    if (w.en) {
      const v = buildTermCanonicalVariants(w.en);
      if (v.exact) canonIndex.set(v.exact, idx);
      for (const k of v.canonical) if (k) canonIndex.set(k, idx);
    }
    if (!w.en && w.uk) {
      const ukKey = w.uk.trim().toLowerCase().replace(/\s+/g, ' ');
      if (ukKey) ukIndex.set(ukKey, idx);
    }
  };

  for (const rawWord of state.words || []) {
    if (!rawWord) {
      changed = true;
      continue;
    }
    if (isWordTombstoned(state, rawWord.en, rawWord.partOfSpeech)) {
      changed = true;
      continue;
    }

    let en = stripListAndNumberNoise(rawWord.en || '');
    let uk = normalizeSpaces(rawWord.uk || '');
    let ipa = rawWord.ipa ? normalizeIpa(rawWord.ipa) : '';
    let pos = normalizePartOfSpeechStrict(rawWord.partOfSpeech) || rawWord.partOfSpeech || '';

    const mixedParen = en.match(/^([A-Za-z][^()]*?)\s*\(([А-ЯІЇЄҐа-яіїєґ][^)]+)\)\s*$/);
    if (mixedParen) {
      const extractedEn = normalizeSpaces(mixedParen[1]);
      const extractedUk = normalizeSpaces(mixedParen[2]);
      if (
        uk &&
        !hasCyrillicChars(uk) &&
        (uk.startsWith('/') || uk.startsWith('[') || isValidIpaFormat(uk))
      ) {
        if (!ipa) ipa = normalizeIpa(uk);
        uk = extractedUk;
        en = extractedEn;
        changed = true;
      } else if (!uk) {
        uk = extractedUk;
        en = extractedEn;
        changed = true;
      } else if (extractedUk.length >= 2) {
        en = extractedEn;
        changed = true;
      }
    }

    if (
      uk &&
      !hasCyrillicChars(uk) &&
      (uk.startsWith('/') || uk.startsWith('[') || /[ɑɒæɛɜɪɔʊʌəʃʒθðŋˈˌː]/.test(uk)) &&
      isValidIpaFormat(uk)
    ) {
      if (!ipa) ipa = normalizeIpa(uk);
      const curated = findCuratedEquivalent(en, pos);
      uk = curated?.translation || rawWord.examplesJson?.[0]?.uk || '';
      if (!pos && curated?.part_of_speech) pos = curated.part_of_speech;
      changed = true;
    }

    const hasValidEn = Boolean(en && !cleanAndValidateCandidateTerm(en).rejectedReason);
    const hasValidUk = Boolean(uk && hasCyrillicChars(uk));
    const termCheck = hasValidEn ? cleanAndValidateCandidateTerm(en) : { term: '' };

    if ((!hasValidEn && !hasValidUk) || (en && /^hard work vs luck debate/i.test(en))) {
      tombstonesToAdd.push({ en: rawWord.en, partOfSpeech: rawWord.partOfSpeech });
      changed = true;
      continue;
    }

    const finalEn = hasValidEn ? termCheck.term : '';
    if (
      finalEn !== (rawWord.en || '') ||
      uk !== (rawWord.uk || '') ||
      (ipa || null) !== (rawWord.ipa || null) ||
      (pos || null) !== (rawWord.partOfSpeech || null)
    ) {
      changed = true;
    }

    const normalizedItem = normalizeWordMetadata({
      ...rawWord,
      en: finalEn,
      uk,
      ipa: ipa || null,
      partOfSpeech: pos || null,
    });

    let dupIdx = -1;
    if (normalizedItem.en) {
      const v = buildTermCanonicalVariants(normalizedItem.en);
      for (const k of [v.exact, ...v.canonical]) {
        if (!k) continue;
        const hit = canonIndex.get(k);
        if (hit !== undefined) {
          dupIdx = hit;
          break;
        }
      }
    } else if (normalizedItem.uk) {
      const ukKey = normalizedItem.uk.trim().toLowerCase().replace(/\s+/g, ' ');
      const hit = ukIndex.get(ukKey);
      if (hit !== undefined) dupIdx = hit;
    }
    const dup = dupIdx !== -1 ? repaired[dupIdx] : undefined;

    if (dup) {
      const scoreWord = (w: WordItem) =>
        (w.repetitionCount ?? w.card?.reps ?? 0) * 10 +
        (w.aiVerified ? 6 : 0) +
        (w.ipa ? 4 : 0) +
        (w.uk ? 4 : 0) +
        (w.en ? 4 : 0) +
        (w.examplesJson?.length ?? 0) * 2 +
        (w.synonyms?.length ?? 0);

      const keepIncoming = scoreWord(normalizedItem) > scoreWord(dup);
      const primary = keepIncoming ? normalizedItem : dup;
      const secondary = keepIncoming ? dup : normalizedItem;

      mergeMissingFieldsIntoWord(primary, {
        term: secondary.en,
        translation: secondary.uk,
        ipa: secondary.ipa || '',
        partOfSpeech: secondary.partOfSpeech || '',
        synonyms: (secondary.synonyms || []).map((s) => s.synonymEn),
        antonyms: secondary.antonymsJson || [],
        usage: secondary.usageUk || '',
      });

      if ((!primary.examplesJson || primary.examplesJson.length === 0) && secondary.examplesJson?.length) {
        primary.examplesJson = secondary.examplesJson;
      }
      if ((!primary.collocationsJson || primary.collocationsJson.length === 0) && secondary.collocationsJson?.length) {
        primary.collocationsJson = secondary.collocationsJson;
      }
      const maxReps = Math.max(
        primary.repetitionCount ?? primary.card?.reps ?? 0,
        secondary.repetitionCount ?? secondary.card?.reps ?? 0
      );
      primary.repetitionCount = maxReps;
      if (primary.card) {
        primary.card.reps = Math.max(primary.card.reps || 0, secondary.card?.reps || 0);
      }
      if (secondary.isInTodayRepeat) primary.isInTodayRepeat = true;
      primary.correctDaysJson = Array.from(
        new Set([...(primary.correctDaysJson || []), ...(secondary.correctDaysJson || [])])
      );
      primary.recentErrorDatesJson = Array.from(
        new Set([...(primary.recentErrorDatesJson || []), ...(secondary.recentErrorDatesJson || [])])
      );

      if (keepIncoming) {
        repaired[dupIdx] = primary;
      }
      indexWord(primary, dupIdx);
      indexWord(secondary, dupIdx);
      changed = true;
      continue;
    }

    const newIdx = repaired.length;
    repaired.push(normalizedItem);
    indexWord(normalizedItem, newIdx);
  }

  if (tombstonesToAdd.length > 0) {
    addDeletedWordTombstones(state, tombstonesToAdd);
  }
  state.words = repaired;
  return changed;
}

function saveState(state: LocalStoreState, skipCloudSync = false, immediateCloud = false) {
  memoryStateCache = state;
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORE_KEY, JSON.stringify(state));
  if (!skipCloudSync) {
    queueCloudAppStateSave(state, immediateCloud);
  }
}

export async function hydrateLocalStoreFromCloud(user?: User | null): Promise<void> {
  const owner = getActiveCloudOwner(user);
  if (!owner) return;
  const local = loadState();
  const merged = await loadCloudAppState(owner, local);
  merged.deletedWordKeys = Array.isArray(merged.deletedWordKeys) ? merged.deletedWordKeys : [];
  const repairedChanged = sanitizeAndRepairWordsInState(merged);
  const seededChanged = seedCuratedVocabularyIfNeeded(merged);
  saveState(merged, !(repairedChanged || seededChanged), repairedChanged || seededChanged);
}

function ensureTodayPlan(state: LocalStoreState): DailyPlan {
  const today = getKyivTodayClient();
  let plan = state.plans.find((p) => p.date === today);
  if (!plan) {
    plan = {
      id: ++state.nextId,
      date: today,
      englishDone: false,
      yogaDone: false,
      readingDone: false,
      scriptDone: false,
      debatesDone: false,
      selfDevDone: false,
      isMinimalDay: false,
    };
    state.plans.unshift(plan);
  }
  return plan;
}

function buildLessons(state: LocalStoreState): LessonItem[] {
  return WEEKLY_B2_C1_LESSONS.map((l) => {
    const done = state.completedLessonIds.includes(l.orderNum);
    return {
      id: l.orderNum,
      orderNum: l.orderNum,
      level: l.level,
      topicUk: l.topicUk,
      grammarTopicUk: l.grammarTopicUk,
      grammarExplanationUk: l.grammarExplanationUk,
      examplesJson: l.examplesJson,
      targetWordsJson: l.targetWordsJson,
      isCheckpoint: l.isCheckpoint,
      completed: done,
      locked: false,
      progress: done
        ? {
            stepsCompletedJson: {
              review: true,
              grammar: true,
              words: true,
              exercises: true,
              translation: true,
              dialogue: true,
            },
            completedAt: new Date().toISOString(),
            accuracy: 92,
          }
        : null,
    };
  });
}

export async function handleLocalApiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const body = options.body ? JSON.parse(String(options.body)) : {};
  const path = url.split('?')[0].replace(/^https?:\/\/[^/]+/, '');
  const state = loadState();
  const today = getKyivTodayClient();

  const buildLocalDailyPack = (): DailyEnglishPack => {
    const cleanedWords = state.words.map((w) => normalizeWordMetadata(w));
    const newWords = cleanedWords.filter(
      (w) => (w.repetitionCount ?? w.card?.reps ?? 0) === 0 || w.status === 'нове'
    );
    const newIds = new Set(newWords.map((w) => w.id));
    const reviewWords = cleanedWords.filter((w) => !newIds.has(w.id));
    const phrases = cleanedWords.filter((w) => w.en.trim().includes(' '));
    const feedbacks = state.tutorFeedbacks || [];
    return {
      newWords,
      reviewWords,
      phrases,
      latestTutorFeedback: feedbacks[0] || null,
      feedbackHistory: feedbacks,
    };
  };

  if (path === '/api/me' && method === 'GET') {
    const todayPlan = ensureTodayPlan(state);
    if (!state.gamification) {
      state.gamification = createInitialGamificationState(today);
    }
    recordDailyLogin(state.gamification, today);
    const gamification = buildGamificationSummary(state.gamification, state.words, today);
    saveState(state);

    const allLessons = buildLessons(state);
    const currentLesson = allLessons.find((l) => !l.completed) || allLessons[0];
    const dueCardsCount = state.words.filter(
      (w) => !w.card?.due || new Date(w.card.due).getTime() <= Date.now()
    ).length;
    const pack = buildLocalDailyPack();
    const wordOfTheDay = prioritizeWordsForPractice(state.words)[0] || null;

    const dash: DashboardResponse = {
      user: state.user,
      today,
      todayPlan,
      streaks: {
        english: state.plans.filter((p) => p.englishDone).length,
        yoga: state.plans.filter((p) => p.yogaDone).length,
        debates: state.plans.filter((p) => p.debatesDone).length,
        selfDev: state.plans.filter((p) => p.selfDevDone).length,
        screenwriting: state.plans.filter((p) => p.scriptDone).length,
      },
      gamification,
      wordOfTheDay,
      dueCardsCount,
      accuracy7d: 90,
      adaptive: {
        mode: 'B2 → C1',
        newWordsAllowed: 9,
        reviewLimit: 35,
        messageUk: APP_CONFIG.firebaseEnabled
          ? auth.currentUser
            ? 'Хмарна синхронізація Firebase активна · Усі слова, нотатки й прогрес зберігаються у твоєму акаунті.'
            : 'Однокористувацька хмара Firebase активна · Усі слова, видалення, фідбеки й прогрес зберігаються автоматично без створення акаунта.'
          : 'Автономний режим активний · Усі дані зберігаються локально на цьому пристрої.',
        harderExercises: true,
      },
      currentLesson,
      tasks: state.tasks,
      todayDebatesCount: state.debates.filter((d) => d.date === today).length,
      todayDebatesMinutes: state.debates
        .filter((d) => d.date === today)
        .reduce((s, d) => s + d.durationMinutes, 0),
      todaySelfDevCount: state.selfDevEntries.filter((e) => e.date === today).length,
      newWordsCount: pack.newWords.length,
      reviewWordsCount: pack.reviewWords.length,
      phrasesCount: pack.phrases.length,
      latestTutorFeedback: pack.latestTutorFeedback,
      screenplayCount: RECOMMENDED_FILMS_TO_WATCH.length,
    };
    return dash as T;
  }

  if (path === '/api/me' && method === 'PATCH') {
    if (body.accent) state.user.accent = body.accent;
    if (Array.isArray(body.scheduleJson)) state.user.scheduleJson = body.scheduleJson;
    if (Array.isArray(body.customSectionsJson)) state.user.customSectionsJson = body.customSectionsJson;
    if (Array.isArray(body.watchedFilmsJson)) state.user.watchedFilmsJson = body.watchedFilmsJson;
    if (body.adaptiveSettingsJson) state.user.adaptiveSettingsJson = body.adaptiveSettingsJson;
    if (body.notificationSettingsJson && typeof body.notificationSettingsJson === 'object') {
      state.user.notificationSettingsJson = normalizeNotificationSettings({
        ...(state.user.notificationSettingsJson || DEFAULT_NOTIFICATION_SETTINGS),
        ...(body.notificationSettingsJson as Partial<NotificationSettings>),
      });
    }
    if (typeof body.aiEnabled === 'boolean') {
      state.user.aiEnabled = body.aiEnabled;
    }
    saveState(state);
    return state.user as T;
  }

  if (path === '/api/yoga/toggle' && method === 'POST') {
    const plan = ensureTodayPlan(state);
    plan.yogaDone = typeof body.done === 'boolean' ? body.done : !plan.yogaDone;
    saveState(state);
    return plan as T;
  }

  if (path === '/api/self-dev/toggle' && method === 'POST') {
    const plan = ensureTodayPlan(state);
    const nextDone = typeof body.done === 'boolean' ? body.done : !plan.selfDevDone;
    plan.selfDevDone = nextDone;
    plan.readingDone = nextDone;
    saveState(state);
    return plan as T;
  }

  if (path === '/api/track/toggle' && method === 'POST') {
    const plan = ensureTodayPlan(state);
    const track = String(body.track || '');
    const explicit = typeof body.done === 'boolean' ? body.done : undefined;
    if (track === 'english') {
      plan.englishDone = explicit ?? !plan.englishDone;
    } else if (track === 'yoga') {
      plan.yogaDone = explicit ?? !plan.yogaDone;
    } else if (track === 'debates') {
      plan.debatesDone = explicit ?? !plan.debatesDone;
    } else if (track === 'self_dev') {
      const nextDone = explicit ?? !plan.selfDevDone;
      plan.selfDevDone = nextDone;
      plan.readingDone = nextDone;
    } else if (track === 'screenwriting') {
      plan.scriptDone = explicit ?? !plan.scriptDone;
    }
    saveState(state);
    return plan as T;
  }

  if (path === '/api/daily/minimal-day' && method === 'POST') {
    const plan = ensureTodayPlan(state);
    plan.isMinimalDay = true;
    plan.yogaDone = true;
    plan.englishDone = true;
    plan.debatesDone = true;
    plan.selfDevDone = true;
    plan.scriptDone = true;
    saveState(state);
    return plan as T;
  }

  // Tasks
  if (path === '/api/tasks' && method === 'GET') return state.tasks as T;
  if (path === '/api/tasks' && method === 'POST') {
    if (!body.title?.trim() || !body.deadlineAt?.trim()) {
      throw new Error('Вкажіть назву завдання та обов’язковий дедлайн');
    }
    const task: PersonalTaskItem = {
      id: ++state.nextId,
      title: body.title.trim(),
      track: body.track || 'general',
      scheduledDate: body.scheduledDate || today,
      deadlineAt: body.deadlineAt,
      note: body.note || null,
      completed: false,
      createdAt: new Date().toISOString(),
    };
    state.tasks.push(task);
    saveState(state);
    return task as T;
  }
  if (path.startsWith('/api/tasks/') && method === 'PATCH') {
    const id = Number(path.split('/').pop());
    const idx = state.tasks.findIndex((t) => t.id === id);
    if (idx !== -1) {
      const prevCompleted = Boolean(state.tasks[idx].completed);
      state.tasks[idx] = { ...state.tasks[idx], ...body };
      const nextCompleted = Boolean(state.tasks[idx].completed);
      if (!prevCompleted && nextCompleted) {
        recordDailyProgressMetric(state, today, {
          taskDelta: 1,
          taskTitle: state.tasks[idx].title,
        });
        if (state.tasks[idx].track === 'english') {
          const plan = ensureTodayPlan(state);
          plan.englishDone = true;
        }
      } else if (prevCompleted && !nextCompleted) {
        recordDailyProgressMetric(state, today, { taskDelta: -1 });
      }
      saveState(state);
      return state.tasks[idx] as T;
    }
    throw new Error('Завдання не знайдено');
  }
  if (path.startsWith('/api/tasks/') && method === 'DELETE') {
    const id = Number(path.split('/').pop());
    state.tasks = state.tasks.filter((t) => t.id !== id);
    saveState(state);
    return { ok: true } as T;
  }

  // Debates
  if (path === '/api/debates' && method === 'GET') return state.debates as T;
  if (path === '/api/debates' && method === 'POST') {
    const item: DebateItem = {
      id: ++state.nextId,
      date: body.date || today,
      topic: String(body.topic || '').trim(),
      partnerOrFormat: body.partnerOrFormat || null,
      durationMinutes: Number(body.durationMinutes || 60),
      insights: String(body.insights || '').trim(),
      newPhrases: body.newPhrases || null,
      completed: true,
      createdAt: new Date().toISOString(),
    };
    state.debates.unshift(item);
    const plan = ensureTodayPlan(state);
    plan.debatesDone = true;
    state.notes.unshift({
      id: ++state.nextId,
      date: item.date,
      track: 'debates',
      title: `Дебати (${item.durationMinutes} хв): ${item.topic}`,
      content: `${item.insights}${item.newPhrases ? `\n\nКлючові фрази: ${item.newPhrases}` : ''}`,
    });
    saveState(state);
    return item as T;
  }
  if (path.startsWith('/api/debates/') && method === 'DELETE') {
    const id = Number(path.split('/').pop());
    state.debates = state.debates.filter((d) => d.id !== id);
    saveState(state);
    return { ok: true } as T;
  }

  // Self-dev ("Щось нове")
  if (path === '/api/self-dev' && method === 'GET') return state.selfDevEntries as T;
  if (path === '/api/self-dev' && method === 'POST') {
    const insightText = String(body.insight || '').trim();
    if (!insightText) {
      throw new Error('Напиши коротку нотатку для розділу «Щось нове»');
    }
    const item: SelfDevEntryItem = {
      id: ++state.nextId,
      date: body.date || today,
      title: String(body.title || '').trim() || 'Щось нове',
      category: body.category || 'щось нове',
      insight: insightText,
      actionStep: body.actionStep || null,
      sourceRef: body.sourceRef || null,
      createdAt: new Date().toISOString(),
    };
    state.selfDevEntries.unshift(item);
    const plan = ensureTodayPlan(state);
    plan.selfDevDone = true;
    plan.readingDone = true;
    state.notes.unshift({
      id: ++state.nextId,
      date: item.date,
      track: 'self_dev',
      title: item.title,
      content: `${item.insight}${item.actionStep ? `\n\nНаступний крок: ${item.actionStep}` : ''}`,
    });
    saveState(state);
    return item as T;
  }
  if (path.startsWith('/api/self-dev/') && method === 'DELETE') {
    const id = Number(path.split('/').pop());
    state.selfDevEntries = state.selfDevEntries.filter((e) => e.id !== id);
    saveState(state);
    return { ok: true } as T;
  }

  // Words (Manual + Structured Parser + AI Verification)
  if (path === '/api/words' && method === 'GET') {
    return state.words.map((w) => normalizeWordMetadata(w)) as T;
  }
  if (path === '/api/words/preview' && method === 'POST') {
    const rawEn = normalizeSpaces(String(body.en || ''));
    const rawUk = normalizeSpaces(String(body.uk || ''));
    if (!rawEn && !rawUk) {
      throw new Error('Введи хоча б англійське або українське слово.');
    }
    const rawPos = normalizeSpaces(String(body.partOfSpeech || ''));
    const lookup = await lookupWordTranslationAndMeta({
      en: rawEn,
      uk: rawUk,
      partOfSpeech: rawPos,
      existingWords: state.words,
      allowRemote: true,
    });
    const en = lookup.en;
    const uk = lookup.uk;
    const pos = normalizePartOfSpeechStrict(lookup.partOfSpeech) || lookup.partOfSpeech;

    let enriched: WordItem | null = null;
    let verified = false;
    let correctedIpa = false;
    let needsReview = !en || !uk || !lookup.ipa;

    if (en) {
      const tempWord: WordItem = {
        id: 0,
        en,
        uk: uk || '',
        whereFound: null,
        ipa: lookup.ipa || null,
        readingUk: '',
        audioUrl: null,
        partOfSpeech: pos || null,
        usageUk: lookup.usageUk || null,
        examplesJson: lookup.examples || [],
        collocationsJson: lookup.collocations || [],
        antonymsJson: lookup.antonyms || [],
        similarMistakesJson: [],
        zipfScore: 4.2,
        frequencyLabel: 'Часто',
        isNgsl: false,
        spokenUsage: 'часто',
        isAiEstimated: false,
        isIpaAiGenerated: false,
        needsReview: false,
        register: 'нейтральне',
        dataSource: 'manual',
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
        createdAt: new Date().toISOString(),
        synonyms: toSynonymItems(lookup.synonyms || []),
        categories: [],
      };
      const verification = await verifyWordWithLinguisticAI(tempWord);
      enriched = verification.word;
      verified = verification.verified;
      correctedIpa = verification.correctedIpa;
      needsReview = verification.needsReview;
    }

    const dup = en
      ? findWordEquivalent(en, enriched?.partOfSpeech || pos, state.words)?.word || null
      : uk
        ? findWordByUkrainian(uk, state.words) || null
        : null;
    const similarWords = findSimilarWords(rawEn || rawUk, state.words, 5);
    const finalUk = enriched?.uk || uk || '';

    return {
      duplicate: dup,
      similarWords,
      preview: {
        enNormalized: en,
        suggestedEn: !rawEn || lookup.swappedInputs ? en || null : null,
        spellingWarning: null,
        translationMatch: Boolean(rawUk && finalUk),
        suggestedTranslationUk: finalUk || null,
        translationSource: lookup.translationSource,
        swappedInputs: lookup.swappedInputs,
        ipa: enriched?.ipa || lookup.ipa || '',
        readingUk: '',
        audioUrl: enriched?.audioUrl || '',
        isIpaAiGenerated: false,
        partOfSpeech: enriched?.partOfSpeech || pos || '',
        usageUk: enriched?.usageUk || lookup.usageUk || '',
        examples: enriched?.examplesJson || lookup.examples || [],
        collocations: enriched?.collocationsJson || lookup.collocations || [],
        similarMistakes: [],
        zipfScore: 4.2,
        frequencyLabel: 'Часто',
        isNgsl: false,
        spokenUsage: 'часто',
        isAiEstimated: false,
        register: 'нейтральне',
        dataSource: verified ? 'ai_verified' : 'manual',
        suggestedCategories: [
          {
            name: en.includes(' ') ? 'сталий вираз' : enriched?.partOfSpeech || pos || 'B2–C1',
            type: en.includes(' ') ? 'тип' : 'рівень',
          },
        ],
        synonyms: enriched?.synonyms || toSynonymItems(lookup.synonyms || []),
        antonyms: enriched?.antonymsJson || lookup.antonyms || [],
        aiVerified: verified,
        aiCorrectedIpa: correctedIpa,
        needsReview,
      },
    } as T;
  }
  if (path === '/api/words' && method === 'POST') {
    const rawEn = normalizeSpaces(String(body.en || ''));
    const rawUk = normalizeSpaces(String(body.uk || ''));
    if (!rawEn && !rawUk) {
      throw new Error('Введи хоча б англійське або українське слово.');
    }

    const rawPos = body.partOfSpeech ? normalizeSpaces(String(body.partOfSpeech)) : '';
    const lookup = await lookupWordTranslationAndMeta({
      en: rawEn,
      uk: rawUk,
      ipa: String(body.ipa || ''),
      partOfSpeech: rawPos,
      existingWords: state.words,
      allowRemote: body.autoVerify !== false,
    });

    const check = validateWordBeforeSave({
      en: lookup.en,
      uk: lookup.uk,
      ipa: lookup.ipa || body.ipa,
      partOfSpeech: lookup.partOfSpeech || rawPos,
      requireRichMetadata: false,
      allowSingleLanguage: true,
    });
    if (!check.ok) {
      throw new Error(`Некоректний запис: ${check.reasons.join('; ')}`);
    }

    const en = check.cleanEn;
    const uk = check.cleanUk;
    const partOfSpeech = check.cleanPos;

    const eqMatch = en
      ? findWordEquivalent(en, partOfSpeech, state.words)
      : null;
    const ukDup = !eqMatch && !en && uk ? findWordByUkrainian(uk, state.words) : undefined;
    const dup = eqMatch?.word || ukDup;

    if (dup && !body.allowAppendMeaning && !body.mergeMissing) {
      // Якщо у наявного слова бракувало перекладу/IPA — тихо доповнюємо замість помилки
      const merged = mergeMissingFieldsIntoWord(dup, {
        term: en,
        translation: uk,
        ipa: normalizeIpa(body.ipa || lookup.ipa),
        partOfSpeech,
        synonyms: Array.isArray(body.synonyms)
          ? body.synonyms.map((s: { synonymEn?: string } | string) =>
              typeof s === 'string' ? s : s.synonymEn || ''
            )
          : lookup.synonyms,
        antonyms: Array.isArray(body.antonyms) ? body.antonyms : lookup.antonyms,
        usage: String(body.usageUk || lookup.usageUk || ''),
      });
      if (merged) {
        saveState(state, false, true);
        return dup as T;
      }
      throw new Error(
        `Слово «${dup.en || dup.uk}»${dup.uk && dup.en ? ` — ${dup.uk}` : ''} вже є у словнику.`
      );
    }
    if (dup) {
      mergeMissingFieldsIntoWord(dup, {
        term: en,
        translation: uk,
        ipa: normalizeIpa(body.ipa || lookup.ipa),
        partOfSpeech,
        synonyms: Array.isArray(body.synonyms)
          ? body.synonyms.map((s: { synonymEn?: string } | string) =>
              typeof s === 'string' ? s : s.synonymEn || ''
            )
          : lookup.synonyms,
        antonyms: Array.isArray(body.antonyms) ? body.antonyms : lookup.antonyms,
        usage: String(body.usageUk || lookup.usageUk || ''),
      });
      if (body.usageUk && (!dup.usageUk || body.dataSource === 'ai_verified')) {
        dup.usageUk = String(body.usageUk);
      }
      if (body.register && body.register !== 'нейтральне' && (!dup.register || dup.register === 'нейтральне')) {
        dup.register = String(body.register);
      }
      if (Array.isArray(body.examples) && body.examples.length > 0 && (!dup.examplesJson || dup.examplesJson.length === 0)) {
        dup.examplesJson = body.examples;
      }
      if (Array.isArray(body.collocations) && body.collocations.length > 0 && (!dup.collocationsJson || dup.collocationsJson.length === 0)) {
        dup.collocationsJson = body.collocations;
      }
      if (body.allowAppendMeaning && uk && !dup.uk.toLowerCase().includes(uk.toLowerCase())) {
        dup.uk = dup.uk ? `${dup.uk}; ${uk}` : uk;
      }
      if (en) removeDeletedWordTombstones(state, en, partOfSpeech);
      saveState(state, false, true);
      return dup as T;
    }

    if (en) removeDeletedWordTombstones(state, en, partOfSpeech);
    const now = new Date().toISOString();
    const initialIpa = normalizeIpa(body.ipa || lookup.ipa) || null;
    const baseWord: WordItem = {
      id: ++state.nextId,
      en,
      uk,
      whereFound: body.whereFound || null,
      ipa: initialIpa,
      readingUk: '',
      audioUrl: body.audioUrl || null,
      partOfSpeech: partOfSpeech || null,
      usageUk: body.usageUk || lookup.usageUk || null,
      examplesJson:
        Array.isArray(body.examples) && body.examples.length > 0
          ? body.examples
          : lookup.examples,
      collocationsJson:
        Array.isArray(body.collocations) && body.collocations.length > 0
          ? body.collocations
          : lookup.collocations,
      antonymsJson:
        Array.isArray(body.antonyms) && body.antonyms.length > 0
          ? body.antonyms
          : lookup.antonyms,
      similarMistakesJson: Array.isArray(body.similarMistakes) ? body.similarMistakes : [],
      zipfScore: body.zipfScore ?? null,
      frequencyLabel: body.frequencyLabel || 'Часто',
      isNgsl: Boolean(body.isNgsl),
      spokenUsage: body.spokenUsage || 'часто',
      isAiEstimated: false,
      isIpaAiGenerated: false,
      needsReview: Boolean(body.needsReview) || !en || !uk || !initialIpa,
      register: body.register || 'нейтральне',
      dataSource: body.dataSource || 'manual',
      status: 'нове',
      repetitionCount: 0,
      priority: 'high',
      lastReviewedAt: null,
      aiVerified: Boolean(body.aiVerified),
      aiCorrectedIpa: Boolean(body.aiCorrectedIpa),
      aiCheckedAt: body.aiVerified ? now : null,
      correctDaysJson: [],
      recentErrorDatesJson: [],
      sentenceSuccessCount: 0,
      createdAt: now,
      synonyms:
        Array.isArray(body.synonyms) && body.synonyms.length > 0
          ? body.synonyms
          : toSynonymItems(lookup.synonyms),
      categories: Array.isArray(body.categories) ? body.categories : [],
      card: {
        due: now,
        scheduledDays: 0,
        reps: 0,
        lapses: 0,
        state: 0,
      },
    };
    const skipRemoteVerify =
      body.autoVerify === false ||
      !en ||
      (body.dataSource === 'ai_verified' && Boolean(body.aiVerified) && Boolean(uk));
    const finalWord = skipRemoteVerify
      ? baseWord
      : (await verifyWordWithLinguisticAI(baseWord)).word;
    state.words.unshift(finalWord);
    saveState(state, false, true);
    return finalWord as T;
  }
  if (path === '/api/words/parse-import' && method === 'POST') {
    const rawInput = String(body.input || '');
    const parsed = parseWordBatchWithDiagnostics(rawInput);
    if (parsed.entries.length === 0 && parsed.rejected.length === 0) {
      throw new Error(
        'Не знайдено жодного слова у вставленому тексті. Можна вставити будь-який список (через «—», «-», «:», «|», таблицю, JSON або просто слова по одному в рядок).'
      );
    }

    let addedCount = 0;
    let updatedCount = 0;
    let equivalentMatchedCount = 0;
    let verifiedCount = 0;
    let queuedCount = 0;
    let needsReviewCount = 0;
    const processedWords: WordItem[] = [];
    const matchedEquivalents: Array<{ input: string; matched: string; matchType: string }> = [];
    const rejectedEntries: RejectedImportEntry[] = parsed.rejected.map((r) =>
      buildRejectedWithEquivalentHint(r, state.words)
    );

    // Обмежуємо кількість онлайн-запитів у великому імпорті, щоб інтерфейс залишався швидким
    const allowRemoteForBatch = parsed.entries.length <= 20;

    for (const entry of parsed.entries) {
      const lookup = await lookupWordTranslationAndMeta({
        en: entry.term,
        uk: entry.translation,
        ipa: entry.ipa,
        partOfSpeech: entry.partOfSpeech,
        existingWords: state.words,
        allowRemote: allowRemoteForBatch && (!entry.term || !entry.translation),
      });

      const resolvedEn = lookup.en;
      const resolvedUk = lookup.uk;
      const resolvedIpa = normalizeIpa(entry.ipa || lookup.ipa);
      const resolvedPos =
        normalizePartOfSpeechStrict(entry.partOfSpeech || lookup.partOfSpeech) ||
        entry.partOfSpeech ||
        lookup.partOfSpeech;

      const check = validateWordBeforeSave({
        en: resolvedEn,
        uk: resolvedUk,
        ipa: resolvedIpa,
        partOfSpeech: resolvedPos,
        requireRichMetadata: false,
        allowSingleLanguage: true,
      });

      if (!check.ok) {
        rejectedEntries.push(
          rejectMalformedEntryWithEquivalent(
            { ...entry, formatIssues: check.reasons },
            state.words
          )
        );
        continue;
      }

      const enrichedEntry: ParsedWordEntry = {
        ...entry,
        term: check.cleanEn,
        translation: check.cleanUk,
        ipa: resolvedIpa,
        partOfSpeech: check.cleanPos,
        usage: entry.usage || lookup.usageUk,
        synonyms: Array.from(new Set([...(entry.synonyms || []), ...(lookup.synonyms || [])])),
        antonyms: Array.from(new Set([...(entry.antonyms || []), ...(lookup.antonyms || [])])),
      };

      if (enrichedEntry.term) {
        removeDeletedWordTombstones(state, enrichedEntry.term, enrichedEntry.partOfSpeech);
      }

      const eqMatch = enrichedEntry.term
        ? findWordEquivalent(enrichedEntry.term, enrichedEntry.partOfSpeech, state.words, {
            allowFuzzy: true,
          })
        : null;
      const ukDup =
        !eqMatch && !enrichedEntry.term && enrichedEntry.translation
          ? findWordByUkrainian(enrichedEntry.translation, state.words)
          : undefined;
      const existingWord = eqMatch?.word || ukDup;

      if (existingWord) {
        const updatedMissing = mergeMissingFieldsIntoWord(existingWord, enrichedEntry);
        if (!existingWord.aiVerified && existingWord.en && allowRemoteForBatch) {
          const ver = await verifyWordWithLinguisticAI(existingWord);
          Object.assign(existingWord, ver.word);
          if (ver.verified) verifiedCount += 1;
          else queuedCount += 1;
          if (ver.needsReview) needsReviewCount += 1;
        }
        if (updatedMissing) updatedCount += 1;
        equivalentMatchedCount += 1;
        matchedEquivalents.push({
          input: entry.term || entry.translation,
          matched: existingWord.en || existingWord.uk,
          matchType: eqMatch?.matchType || 'ukrainian',
        });
        processedWords.push(existingWord);
        continue;
      }

      const fresh = buildWordItemFromParsedEntry(enrichedEntry, ++state.nextId, 'parsed_import');
      if (lookup.examples.length > 0 && (fresh.examplesJson?.length ?? 0) === 0) {
        fresh.examplesJson = lookup.examples;
      }
      if (lookup.collocations.length > 0 && (fresh.collocationsJson?.length ?? 0) === 0) {
        fresh.collocationsJson = lookup.collocations;
      }

      if (fresh.en && (allowRemoteForBatch || findCuratedEquivalent(fresh.en, fresh.partOfSpeech))) {
        const ver = await verifyWordWithLinguisticAI(fresh);
        if (ver.verified) verifiedCount += 1;
        else queuedCount += 1;
        if (ver.needsReview) needsReviewCount += 1;
        state.words.unshift(ver.word);
        processedWords.push(ver.word);
      } else {
        queuedCount += 1;
        if (fresh.needsReview) needsReviewCount += 1;
        state.words.unshift(fresh);
        processedWords.push(fresh);
      }
      addedCount += 1;
    }

    if (addedCount > 0 || updatedCount > 0) {
      saveState(state, false, true);
    }
    return {
      addedCount,
      updatedCount,
      equivalentMatchedCount,
      verifiedCount,
      queuedCount,
      needsReviewCount,
      ignoredCount: parsed.ignoredCount,
      rejectedEntries,
      matchedEquivalents,
      words: processedWords,
      requiredFormat: TUTOR_WORD_FORMAT_TEMPLATE,
    } as T;
  }
  if (path === '/api/words/deduplicate' && method === 'POST') {
    const before = state.words.length;
    const changed = sanitizeAndRepairWordsInState(state);
    if (changed) saveState(state, false, true);
    return {
      removedCount: Math.max(0, before - state.words.length),
      totalCount: state.words.length,
    } as T;
  }
  if (path === '/api/words/verify-queue' && method === 'POST') {
    const queue = state.words.filter((w) => !w.aiVerified).slice(0, 20);
    let verifiedCount = 0;
    for (const w of queue) {
      const check = await verifyWordWithLinguisticAI(w);
      Object.assign(w, check.word);
      if (check.verified) verifiedCount += 1;
    }
    saveState(state);
    const remainingQueueCount = state.words.filter((w) => !w.aiVerified).length;
    return {
      processedCount: queue.length,
      verifiedCount,
      remainingQueueCount,
    } as T;
  }
  if (path.startsWith('/api/words/') && path.endsWith('/verify-ai') && method === 'POST') {
    const id = Number(path.split('/')[3]);
    const idx = state.words.findIndex((w) => w.id === id);
    if (idx === -1) throw new Error('Слово не знайдено');
    const target = state.words[idx];
    if (!target.en?.trim() || !target.uk?.trim()) {
      const lookup = await lookupWordTranslationAndMeta({
        en: target.en,
        uk: target.uk,
        ipa: target.ipa || '',
        partOfSpeech: target.partOfSpeech || '',
        existingWords: state.words.filter((w) => w.id !== target.id),
        allowRemote: true,
      });
      if (!target.en?.trim() && lookup.en) target.en = lookup.en;
      if (!target.uk?.trim() && lookup.uk) target.uk = lookup.uk;
      if (!target.ipa?.trim() && lookup.ipa) target.ipa = lookup.ipa;
      if (!target.partOfSpeech?.trim() && lookup.partOfSpeech) {
        target.partOfSpeech = lookup.partOfSpeech;
      }
    }
    const expanded = await expandWordCardData(target);
    state.words[idx] = expanded;
    saveState(state, false, true);
    return { word: expanded } as T;
  }
  if (path === '/api/words/sync-curated' && method === 'POST') {
    const beforeCount = state.words.length;
    sanitizeAndRepairWordsInState(state);
    state.curatedSeeded = false;
    state.curatedSeedVersion = 0;
    seedCuratedVocabularyIfNeeded(state);
    sanitizeAndRepairWordsInState(state);
    saveState(state, false, true);
    return {
      addedCount: Math.max(0, state.words.length - beforeCount),
      totalCount: state.words.length,
    } as T;
  }
  if (path === '/api/words/import-csv' && method === 'POST') {
    const csvText = String(body.csv || '');
    const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) throw new Error('Порожній CSV');
    let importedCount = 0;
    let updatedCount = 0;
    let skippedDuplicates = 0;
    let rejectedRows = 0;
    const allowRemote = lines.length <= 20;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const sep = line.includes('\t') ? '\t' : line.includes(';') && !line.includes(',') ? ';' : ',';
      const cols =
        sep === ','
          ? line
              .split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/)
              .map((c) => c.replace(/^"|"$/g, '').replace(/""/g, '"').trim())
          : line
              .split(sep)
              .map((c) => c.replace(/^"|"$/g, '').replace(/""/g, '"').trim());

      if (
        i === 0 &&
        /^(?:en|english|word|term|слово|англійська)$/i.test(cols[0] || '')
      ) {
        continue;
      }

      const lookup = await lookupWordTranslationAndMeta({
        en: cols[0] || '',
        uk: cols[1] || '',
        ipa: cols[2] || '',
        partOfSpeech: cols[3] || '',
        existingWords: state.words,
        allowRemote: allowRemote && (!cols[0] || !cols[1]),
      });

      const check = validateWordBeforeSave({
        en: lookup.en,
        uk: lookup.uk,
        ipa: lookup.ipa,
        partOfSpeech: lookup.partOfSpeech,
        requireRichMetadata: false,
        allowSingleLanguage: true,
      });
      if (!check.ok) {
        rejectedRows += 1;
        continue;
      }

      const existing = check.cleanEn
        ? findWordEquivalent(check.cleanEn, check.cleanPos, state.words, { allowFuzzy: true })?.word
        : check.cleanUk
          ? findWordByUkrainian(check.cleanUk, state.words)
          : undefined;

      if (existing) {
        const merged = mergeMissingFieldsIntoWord(existing, {
          term: check.cleanEn,
          translation: check.cleanUk,
          ipa: lookup.ipa,
          partOfSpeech: check.cleanPos,
          synonyms: lookup.synonyms,
          antonyms: lookup.antonyms,
          usage: lookup.usageUk,
        });
        if (merged) updatedCount += 1;
        skippedDuplicates += 1;
        continue;
      }

      if (check.cleanEn) removeDeletedWordTombstones(state, check.cleanEn, check.cleanPos);
      const nowIso = new Date().toISOString();
      state.words.unshift({
        id: ++state.nextId,
        en: check.cleanEn,
        uk: check.cleanUk,
        whereFound: cols[7] || 'CSV імпорт',
        ipa: lookup.ipa || null,
        readingUk: '',
        audioUrl: null,
        partOfSpeech: check.cleanPos || null,
        usageUk: lookup.usageUk || null,
        examplesJson: lookup.examples,
        collocationsJson: lookup.collocations,
        antonymsJson: lookup.antonyms,
        similarMistakesJson: [],
        zipfScore: null,
        frequencyLabel: cols[4] || 'Інколи',
        isNgsl: false,
        spokenUsage: 'інколи',
        isAiEstimated: false,
        isIpaAiGenerated: false,
        needsReview: !check.cleanEn || !check.cleanUk || !lookup.ipa,
        register: cols[5] || 'нейтральне',
        dataSource: 'manual',
        status: (cols[6] as WordItem['status']) || 'нове',
        repetitionCount: 0,
        priority: 'high',
        correctDaysJson: [],
        recentErrorDatesJson: [],
        sentenceSuccessCount: 0,
        createdAt: nowIso,
        synonyms: toSynonymItems(lookup.synonyms),
        categories: [],
        card: { due: nowIso, scheduledDays: 0, reps: 0, lapses: 0, state: 0 },
      });
      importedCount += 1;
    }
    if (importedCount > 0 || updatedCount > 0) saveState(state, false, true);
    return { importedCount, updatedCount, skippedDuplicates, rejectedRows } as T;
  }
  if (path === '/api/words/clear' && method === 'DELETE') {
    const deletedIds = new Set(state.words.map((w) => w.id));
    addDeletedWordTombstones(state, state.words);
    state.words = [];
    state.curatedSeeded = true;
    state.curatedSeedVersion = CURRENT_CURATED_SEED_VERSION;
    removeIdsFromNotificationQueue(state, deletedIds);
    saveState(state, false, true);
    return { ok: true } as T;
  }
  if (path === '/api/words/bulk-delete' && method === 'POST') {
    const idSet = new Set<number>(Array.isArray(body.ids) ? body.ids.map(Number) : []);
    const toDelete = state.words.filter((w) => idSet.has(w.id));
    addDeletedWordTombstones(state, toDelete);
    state.words = state.words.filter((w) => !idSet.has(w.id));
    removeIdsFromNotificationQueue(state, idSet);
    saveState(state, false, true);
    return { ok: true } as T;
  }
  if (path === '/api/words/restore' && method === 'POST') {
    const incoming = Array.isArray(body.words) ? (body.words as WordItem[]) : [];
    const existingIds = new Set(state.words.map((w) => w.id));
    let restoredCount = 0;
    for (const w of incoming) {
      if (!w || !w.id) continue;
      removeDeletedWordTombstones(state, w.en, w.partOfSpeech);
      if (existingIds.has(w.id)) continue;
      state.words.unshift(normalizeWordMetadata(w));
      existingIds.add(w.id);
      restoredCount += 1;
    }
    saveState(state, false, true);
    return { ok: true, restoredCount } as T;
  }
  if (path.startsWith('/api/words/') && path.endsWith('/swipe') && method === 'POST') {
    const wordId = Number(path.split('/')[3]);
    const w = state.words.find((x) => x.id === wordId);
    if (!w) throw new Error('Слово не знайдено');
    const known = Boolean(body.known);
    const nowIso = new Date().toISOString();
    const prevReps = w.repetitionCount ?? w.card?.reps ?? 0;

    if (known) {
      const days = prevReps >= 3 ? 7 : prevReps >= 1 ? 3 : 1;
      const nextDue = new Date(Date.now() + days * 86400000).toISOString();
      w.status = 'вивчила';
      w.needsReview = false;
      w.isInTodayRepeat = false;
      w.lastReviewedAt = nowIso;
      w.nextReviewAt = nextDue;
      w.card = {
        due: nextDue,
        scheduledDays: days,
        reps: prevReps + 1,
        lapses: w.card?.lapses || 0,
        state: 2,
      };
      const daysSet = new Set(w.correctDaysJson || []);
      daysSet.add(today);
      w.correctDaysJson = Array.from(daysSet);
      incrementWordRepetition(state, wordId, today, 5, true);
      recordDailyProgressMetric(state, today, {
        wordReviewed: true,
        wordKnown: true,
        term: w.en,
      });
    } else {
      w.status = 'не знаю';
      w.needsReview = true;
      w.isInTodayRepeat = true;
      w.lastReviewedAt = nowIso;
      w.nextReviewAt = nowIso;
      w.recentErrorDatesJson = [...(w.recentErrorDatesJson || []), today];
      w.card = {
        due: nowIso,
        scheduledDays: 0,
        reps: prevReps + 1,
        lapses: (w.card?.lapses || 0) + 1,
        state: 3,
      };
      incrementWordRepetition(state, wordId, today, 2, true);
      recordDailyProgressMetric(state, today, {
        wordReviewed: true,
        wordKnown: false,
        term: w.en,
      });
    }
    const plan = ensureTodayPlan(state);
    plan.englishDone = true;
    saveState(state, false, true);
    return { word: w } as T;
  }
  if (path.startsWith('/api/words/') && method === 'PATCH') {
    const id = Number(path.split('/').pop());
    const idx = state.words.findIndex((w) => w.id === id);
    if (idx !== -1) {
      const updated: WordItem = {
        ...state.words[idx],
        ...body,
        ipa: body.ipa !== undefined ? normalizeIpa(body.ipa) || null : state.words[idx].ipa,
        readingUk: '',
      };
      if (updated.en?.trim()) {
        const others = state.words.filter((w) => w.id !== id);
        const dup = findWordEquivalent(updated.en, updated.partOfSpeech, others)?.word;
        if (dup) {
          mergeMissingFieldsIntoWord(dup, {
            term: updated.en,
            translation: updated.uk || '',
            ipa: updated.ipa || '',
            partOfSpeech: updated.partOfSpeech || '',
            synonyms: (updated.synonyms || []).map((s) => s.synonymEn),
            antonyms: updated.antonymsJson || [],
            usage: updated.usageUk || '',
          });
          state.words = state.words.filter((w) => w.id !== id);
          saveState(state, false, true);
          return dup as T;
        }
      }
      state.words[idx] = updated;
      saveState(state, false, true);
      return state.words[idx] as T;
    }
    throw new Error('Слово не знайдено');
  }
  if (path.startsWith('/api/words/') && method === 'DELETE') {
    const id = Number(path.split('/').pop());
    const toDelete = state.words.filter((w) => w.id === id);
    addDeletedWordTombstones(state, toDelete);
    state.words = state.words.filter((w) => w.id !== id);
    removeIdsFromNotificationQueue(state, new Set([id]));
    saveState(state, false, true);
    return { ok: true } as T;
  }

  // Flashcards
  if (path === '/api/cards/due' && method === 'GET') {
    const now = Date.now();
    const due = state.words
      .filter((w) => !w.card?.due || new Date(w.card.due).getTime() <= now)
      .map((w) => ({
        word: { ...w, readingUk: '' },
        card: w.card || { due: new Date().toISOString(), scheduledDays: 0, reps: 0, lapses: 0 },
      }));
    return due as T;
  }
  if (path.startsWith('/api/cards/') && path.endsWith('/review') && method === 'POST') {
    const wordId = Number(path.split('/')[3]);
    const w = state.words.find((x) => x.id === wordId);
    if (!w) throw new Error('Картку не знайдено');
    const rating = Number(body.rating || 3);
    const days = rating === 1 ? 0 : rating === 2 ? 1 : rating === 3 ? 3 : 7;
    const nextDue = new Date(Date.now() + days * 86400000).toISOString();
    const nowIso = new Date().toISOString();
    w.card = {
      due: nextDue,
      scheduledDays: days,
      reps: (w.card?.reps || 0) + 1,
      lapses: rating === 1 ? (w.card?.lapses || 0) + 1 : w.card?.lapses || 0,
      state: rating === 1 ? 3 : 2,
    };
    w.lastReviewedAt = nowIso;
    w.nextReviewAt = nextDue;
    w.isInTodayRepeat = rating === 1;
    if (rating === 1) {
      w.recentErrorDatesJson = [...(w.recentErrorDatesJson || []), today];
    }
    w.status = rating === 1 ? 'не знаю' : rating >= 3 ? 'вивчила' : 'вчу';
    incrementWordRepetition(state, wordId, today, rating === 1 ? 2 : 5, true);
    recordDailyProgressMetric(state, today, {
      wordReviewed: true,
      wordKnown: rating >= 3,
      term: w.en,
    });
    const plan = ensureTodayPlan(state);
    plan.englishDone = true;
    saveState(state, false, true);
    return { card: w.card, word: w } as T;
  }

  if (path === '/api/lessons' && method === 'GET') return buildLessons(state) as T;
  if (path.startsWith('/api/lessons/') && path.endsWith('/complete') && method === 'POST') {
    const lessonId = Number(path.split('/')[3]);
    if (!state.completedLessonIds.includes(lessonId)) {
      state.completedLessonIds.push(lessonId);
    }
    const plan = ensureTodayPlan(state);
    plan.englishDone = true;
    saveState(state);
    return { englishDone: true } as T;
  }

  if (path === '/api/english/daily-pack' && method === 'GET') {
    return buildLocalDailyPack() as T;
  }

  if (path === '/api/exercises/attempt' && method === 'POST') {
    const wordId = typeof body.wordId === 'number' ? body.wordId : null;
    const isCorrect = Boolean(body.isCorrect);
    if (wordId) {
      const w = state.words.find((x) => x.id === wordId);
      if (w) {
        w.lastReviewedAt = new Date().toISOString();
        if (!isCorrect) {
          w.status = 'не знаю';
          w.needsReview = true;
          w.isInTodayRepeat = true;
          w.nextReviewAt = new Date().toISOString();
          w.recentErrorDatesJson = [...(w.recentErrorDatesJson || []), today];
          if (w.card) {
            w.card.lapses = (w.card.lapses || 0) + 1;
          }
        } else {
          const daysSet = new Set(w.correctDaysJson || []);
          daysSet.add(today);
          w.correctDaysJson = Array.from(daysSet);
          if (w.status === 'нове' || w.status === 'не знаю') {
            w.status = 'вчу';
            w.needsReview = false;
            w.isInTodayRepeat = false;
          }
        }
        recordDailyProgressMetric(state, today, {
          wordReviewed: true,
          wordKnown: isCorrect,
          term: w.en,
        });
      }
      incrementWordRepetition(state, wordId, today, isCorrect ? 5 : 2, true);
      const plan = ensureTodayPlan(state);
      plan.englishDone = true;
      saveState(state, false, true);
    }
    return { ok: true } as T;
  }

  if (path === '/api/exercises/generate-passage' && method === 'POST') {
    const passage = generateContextualPassage(
      state.words,
      String(body.topic || 'щоденні рішення та аргументація'),
      body.direction === 'en_to_uk' ? 'en_to_uk' : 'uk_to_en',
      state.tutorFeedbacks?.[0] || null,
      Number(body.seedOffset || 0)
    );
    return passage as T;
  }

  if (path === '/api/exercises/check-translation' && method === 'POST') {
    const userTranslation = String(body.userTranslation || '').trim();
    const res = evaluatePassageTranslation({
      sourceText: String(body.sourceText || ''),
      userTranslation,
      idealEn: body.idealEn,
      targetTerms: Array.isArray(body.targetTerms) ? body.targetTerms : [],
      direction: body.direction === 'en_to_uk' ? 'en_to_uk' : 'uk_to_en',
    });

    const targetIds: number[] = Array.isArray(body.targetWordIds)
      ? body.targetWordIds.map(Number).filter((n: number) => Number.isFinite(n) && n > 0)
      : [];
    if (targetIds.length > 0) {
      for (const wid of targetIds) {
        incrementWordRepetition(state, wid, today, 3, false);
      }
      if (!state.gamification) state.gamification = createInitialGamificationState(today);
      recordExerciseCompletion(state.gamification, today, 10, 1);
      const plan = ensureTodayPlan(state);
      plan.englishDone = true;
      saveState(state);
    } else if (userTranslation) {
      if (!state.gamification) state.gamification = createInitialGamificationState(today);
      recordExerciseCompletion(state.gamification, today, 6, 1);
      saveState(state);
    }
    return res as T;
  }

  if (path === '/api/exercises/generate-question-drill' && method === 'POST') {
    const items = generateSixQuestions(
      state.words,
      state.tutorFeedbacks?.[0] || null,
      Number(body.seedOffset || 0)
    );
    return { items } as T;
  }

  if (path === '/api/exercises/check-question' && method === 'POST') {
    const userAnswer = String(body.userAnswer || '').trim();
    const idealEn = String(body.idealEn || '').trim();
    const res = evaluateSingleTranslation({
      userAnswer,
      idealEn,
      grammarFocusUk: body.grammarFocusUk,
      targetTerms: Array.isArray(body.targetTerms) ? body.targetTerms : [],
      ruleUk: body.ruleUk,
    });
    const targetIds: number[] = Array.isArray(body.targetWordIds)
      ? body.targetWordIds.map(Number).filter((n: number) => Number.isFinite(n) && n > 0)
      : [];
    if (targetIds.length > 0) {
      for (const wid of targetIds) {
        incrementWordRepetition(state, wid, today, res.isCorrect ? 6 : 2, true);
      }
    } else {
      incrementWordRepetition(state, null, today, res.isCorrect ? 5 : 2, true);
    }
    saveState(state);
    return res as T;
  }

  if (path === '/api/exercises/generate-phrase-drill' && method === 'POST') {
    const prioritized = prioritizeWordsForPractice(state.words);
    const userPhrases = prioritized
      .filter((w) => w.en.includes(' '))
      .slice(0, 8)
      .map(
        (w, i): PhraseDrillItem => ({
          id: `up_${w.id}_${i}`,
          wordId: w.id,
          phraseEn: w.en,
          ipa: w.ipa || '',
          readingUk: '',
          meaningUk: w.uk,
          situationUk: w.usageUk || 'Фраза з твого словника',
          promptUk: `Переклади з цією фразою: «У цьому обговоренні важливо врахувати "${w.uk}"»`,
          idealEn: w.examplesJson?.[0]?.en || `In this discussion, it is important to use "${w.en}".`,
          usageNoteUk: w.usageUk || 'Перевір точний прийменник у фразі.',
          fromUserDictionary: true,
        })
      );
    const defaults: PhraseDrillItem[] = [
      {
        id: 'lp_1',
        phraseEn: 'be at odds with',
        ipa: '/bi æt ɒdz wɪð/',
        readingUk: '',
        meaningUk: 'суперечити, розходитися в поглядах',
        situationUk: 'Дебати та рецензії',
        promptUk: 'Його нова позиція повністю суперечить попереднім заявам.',
        idealEn: 'His new stance is completely at odds with his previous statements.',
        usageNoteUk: 'Обов’язковий прийменник with.',
        fromUserDictionary: false,
      },
      {
        id: 'lp_2',
        phraseEn: 'read between the lines',
        ipa: '/riːd bɪˈtwiːn ðə laɪnz/',
        readingUk: '',
        meaningUk: 'читати між рядків',
        situationUk: 'Аналіз фільмів і діалогів',
        promptUk: 'Щоб зрозуміти підтекст цієї сцени, доведеться читати між рядків.',
        idealEn: 'To grasp the subtext of this scene, you have to read between the lines.',
        usageNoteUk: 'Артикль the перед lines обов’язковий.',
        fromUserDictionary: false,
      },
    ];
    const items: PhraseDrillItem[] = userPhrases.length >= 5 ? userPhrases : [...userPhrases, ...defaults];
    return { items } as T;
  }

  if (path === '/api/exercises/check-phrase' && method === 'POST') {
    const userAnswer = String(body.userAnswer || '').trim();
    const idealEn = String(body.idealEn || '').trim();
    const phraseEn = String(body.phraseEn || '').trim();
    const res = evaluateSingleTranslation({
      userAnswer,
      idealEn,
      targetTerms: phraseEn ? [{ en: phraseEn, uk: '' }] : [],
      ruleUk: phraseEn || 'Сталі фрази та прийменники',
    });
    const wordId = typeof body.wordId === 'number' ? body.wordId : null;
    incrementWordRepetition(state, wordId, today, res.isCorrect ? 5 : 2, true);
    saveState(state);
    return res as T;
  }

  if (path === '/api/tutor-feedback' && method === 'GET') {
    return (state.tutorFeedbacks || []) as T;
  }
  if (path === '/api/tutor-feedback' && method === 'POST') {
    const rawText = String(body.rawText || '').trim();
    const result = await applyLocalTutorFeedback(state, rawText, 'web', today);
    saveState(state, false, true);
    return result as T;
  }
  if (path.startsWith('/api/tutor-feedback/') && path.endsWith('/complete-words') && method === 'POST') {
    const feedbackId = Number(path.split('/')[3]);
    const rawInput = String(body.input || body.rawInput || '');
    const res = await completePendingFeedbackWords(
      state,
      feedbackId,
      rawInput,
      today,
      Boolean(body.savePendingAsIs)
    );
    saveState(state, false, true);
    return res as T;
  }
  if (path.startsWith('/api/tutor-feedback/') && method === 'DELETE') {
    const id = Number(path.split('/').pop());
    state.tutorFeedbacks = (state.tutorFeedbacks || []).filter((f) => f.id !== id);
    saveState(state, false, true);
    return { ok: true } as T;
  }

  if (path === '/api/screenwriting' && method === 'GET') {
    const watchedFilms = state.user.watchedFilmsJson || [];
    const watchedSet = new Set(watchedFilms.map((f) => f.trim().toLowerCase()));
    const recommendedFilms = RECOMMENDED_FILMS_TO_WATCH.filter(
      (f) => !watchedSet.has(f.title.trim().toLowerCase())
    ).slice(0, 8);
    const todayNotes = state.screenplayNotes.filter((n) => n.date === today);
    const savedDaily = state.screenwritingDaily?.[today];
    const pagesToday =
      savedDaily?.pagesWritten ??
      todayNotes.reduce((sum, n) => sum + (Number(n.pagesWritten) || 0), 0);
    const todayPlan = ensureTodayPlan(state);

    return {
      recommendedFilms,
      watchedFilms,
      analysisNotes: state.screenplayNotes,
      storyIdeas: state.storyIdeas || [],
      todayChecklist: {
        date: today,
        didWriteToday: savedDaily?.didWriteToday ?? (todayPlan.scriptDone || pagesToday >= 5),
        analyzedAndRead: savedDaily?.analyzedAndRead ?? (todayPlan.scriptDone || todayNotes.length > 0),
        pagesWritten: pagesToday,
        scriptDone: todayPlan.scriptDone,
      },
    } as T;
  }
  if (path === '/api/screenwriting/watch-film' && method === 'POST') {
    const filmTitle = String(body.filmTitle || '').trim();
    const currentWatched = state.user.watchedFilmsJson || [];
    const nextWatched = currentWatched.some((f) => f.toLowerCase() === filmTitle.toLowerCase())
      ? currentWatched
      : [...currentWatched, filmTitle];
    state.user.watchedFilmsJson = nextWatched;
    saveState(state);
    const watchedSet = new Set(nextWatched.map((f) => f.trim().toLowerCase()));
    const recommendedFilms = RECOMMENDED_FILMS_TO_WATCH.filter(
      (f) => !watchedSet.has(f.title.trim().toLowerCase())
    ).slice(0, 8);
    return { watchedFilms: nextWatched, recommendedFilms } as T;
  }
  if (path === '/api/screenwriting/daily-check' && method === 'POST') {
    const pagesWritten = Number(body.pagesWritten || 0);
    const didWriteToday = Boolean(body.didWriteToday);
    const analyzedAndRead = Boolean(body.analyzedAndRead);
    if (!state.screenwritingDaily) state.screenwritingDaily = {};
    state.screenwritingDaily[today] = { didWriteToday, analyzedAndRead, pagesWritten };
    const plan = ensureTodayPlan(state);
    plan.scriptDone =
      typeof body.done === 'boolean'
        ? body.done
        : (didWriteToday && analyzedAndRead && pagesWritten >= 5);
    saveState(state);
    return { plan, pagesWritten, didWriteToday, analyzedAndRead } as T;
  }
  if (path === '/api/screenwriting/analysis-note' && method === 'POST') {
    const answersJson =
      body.answersJson && typeof body.answersJson === 'object' ? body.answersJson : null;
    const rawObs = String(body.observations || '').trim();
    const builtFromAnswers = answersJson
      ? Object.values(answersJson as Record<string, string>)
          .map((v) => String(v || '').trim())
          .filter(Boolean)
          .join('\n\n')
      : '';
    const observations = rawObs || builtFromAnswers;
    const pagesWritten = Math.max(0, Number(body.pagesWritten || 0));
    const created: ScreenplayAnalysisNoteItem = {
      id: ++state.nextId,
      filmTitle: String(body.filmTitle || '').trim(),
      date: body.date || today,
      observations,
      keyTakeaway: body.keyTakeaway || null,
      answersJson,
      pagesWritten,
      didWriteToday: Boolean(body.didWriteToday ?? pagesWritten >= 5),
      analyzedAndRead: Boolean(body.analyzedAndRead ?? true),
      createdAt: new Date().toISOString(),
    };
    state.screenplayNotes.unshift(created);
    const plan = ensureTodayPlan(state);
    plan.scriptDone = true;
    state.notes.unshift({
      id: ++state.nextId,
      date: created.date,
      track: 'screenwriting',
      title: `Сценарій: ${created.filmTitle}${pagesWritten ? ` (${pagesWritten} стор.)` : ''}`,
      content: `${created.observations}${created.keyTakeaway ? `\n\nГоловний інсайт: ${created.keyTakeaway}` : ''}`,
    });
    saveState(state);
    return created as T;
  }
  if (path.startsWith('/api/screenwriting/analysis-note/') && method === 'DELETE') {
    const id = Number(path.split('/').pop());
    state.screenplayNotes = state.screenplayNotes.filter((n) => n.id !== id);
    saveState(state);
    return { ok: true } as T;
  }

  // Screenwriting daily workflow (with automatic previous-day plan carryover & self-analysis)
  if (path === '/api/screenwriting/daily-blocks' && method === 'GET') {
    const records = state.screenwritingDayRecords || {};
    const current: ScreenwritingDayRecord = records[today] || {
      date: today,
      analysis: '',
      result: '',
      nextDayPlan: '',
      pagesWritten: 0,
      plannedPages: 5,
      workedWell: '',
      didNotWork: '',
      sceneTurnNote: '',
      yesterdayPlanStatus: 'pending',
      updatedAt: '',
    };
    const priorDatesWithPlan = Object.keys(records)
      .filter((d) => d < today && Boolean(records[d]?.nextDayPlan?.trim()))
      .sort((a, b) => b.localeCompare(a));
    const prevDate = priorDatesWithPlan[0] || null;
    const previousDayPlan = prevDate
      ? {
          date: prevDate,
          text: records[prevDate].nextDayPlan,
          plannedPages: records[prevDate].plannedPages,
        }
      : null;
    const history = Object.values(records).sort((a, b) => b.date.localeCompare(a.date));
    return { today, current, previousDayPlan, history } as T;
  }
  if (path === '/api/screenwriting/daily-blocks' && method === 'POST') {
    const targetDate = String(body.date || today);
    if (!state.screenwritingDayRecords) state.screenwritingDayRecords = {};
    const prev = state.screenwritingDayRecords[targetDate] || {
      date: targetDate,
      analysis: '',
      result: '',
      nextDayPlan: '',
      pagesWritten: 0,
      plannedPages: 5,
      workedWell: '',
      didNotWork: '',
      sceneTurnNote: '',
      yesterdayPlanStatus: 'pending' as const,
      updatedAt: '',
    };
    const nextPages =
      typeof body.pagesWritten === 'number'
        ? Math.max(0, body.pagesWritten)
        : (prev.pagesWritten ?? 0);
    const nextPlannedPages =
      typeof body.plannedPages === 'number'
        ? Math.max(0, body.plannedPages)
        : (prev.plannedPages ?? 5);
    const nextRecord: ScreenwritingDayRecord = {
      date: targetDate,
      analysis: typeof body.analysis === 'string' ? body.analysis : prev.analysis,
      result: typeof body.result === 'string' ? body.result : prev.result,
      nextDayPlan: typeof body.nextDayPlan === 'string' ? body.nextDayPlan : prev.nextDayPlan,
      pagesWritten: nextPages,
      plannedPages: nextPlannedPages,
      workedWell: typeof body.workedWell === 'string' ? body.workedWell : (prev.workedWell || ''),
      didNotWork: typeof body.didNotWork === 'string' ? body.didNotWork : (prev.didNotWork || ''),
      sceneTurnNote:
        typeof body.sceneTurnNote === 'string' ? body.sceneTurnNote : (prev.sceneTurnNote || ''),
      yesterdayPlanStatus:
        body.yesterdayPlanStatus === 'pending' ||
        body.yesterdayPlanStatus === 'partial' ||
        body.yesterdayPlanStatus === 'done'
          ? body.yesterdayPlanStatus
          : (prev.yesterdayPlanStatus || 'pending'),
      updatedAt: new Date().toISOString(),
    };
    state.screenwritingDayRecords[targetDate] = nextRecord;
    if (!state.screenwritingDaily) state.screenwritingDaily = {};
    state.screenwritingDaily[targetDate] = {
      didWriteToday: nextPages > 0,
      analyzedAndRead: Boolean(nextRecord.analysis.trim() || nextRecord.workedWell?.trim()),
      pagesWritten: nextPages,
    };
    const hasContent = Boolean(
      nextPages > 0 ||
        nextRecord.analysis.trim() ||
        nextRecord.result.trim() ||
        nextRecord.workedWell?.trim() ||
        nextRecord.didNotWork?.trim() ||
        nextRecord.sceneTurnNote?.trim() ||
        nextRecord.nextDayPlan.trim()
    );
    if (hasContent && targetDate === today) {
      const plan = ensureTodayPlan(state);
      plan.scriptDone = true;
      recordDailyProgressMetric(state, targetDate, {
        taskDelta: 1,
        taskTitle: 'Screenwriting: daily log',
      });
    }
    saveState(state);
    return nextRecord as T;
  }

  // Story Ideas ("Мої ідеї")
  if (path === '/api/story-ideas' && method === 'GET') {
    return (state.storyIdeas || []) as T;
  }
  if (path === '/api/story-ideas' && method === 'POST') {
    const idea: StoryIdeaItem = {
      id: ++state.nextId,
      title: String(body.title || '').trim(),
      shortPlot: String(body.shortPlot || '').trim(),
      genreOrFormat: body.genreOrFormat ? String(body.genreOrFormat).trim() : null,
      notes: body.notes ? String(body.notes).trim() : null,
      status: String(body.status || 'нова'),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    state.storyIdeas = [idea, ...(state.storyIdeas || [])];
    saveState(state);
    return idea as T;
  }
  if (path.startsWith('/api/story-ideas/') && method === 'PATCH') {
    const id = Number(path.split('/').pop());
    const idx = (state.storyIdeas || []).findIndex((x) => x.id === id);
    if (idx !== -1 && state.storyIdeas) {
      state.storyIdeas[idx] = {
        ...state.storyIdeas[idx],
        ...body,
        updatedAt: new Date().toISOString(),
      };
      saveState(state);
      return state.storyIdeas[idx] as T;
    }
    throw new Error('Ідею не знайдено');
  }
  if (path.startsWith('/api/story-ideas/') && method === 'DELETE') {
    const id = Number(path.split('/').pop());
    state.storyIdeas = (state.storyIdeas || []).filter((x) => x.id !== id);
    saveState(state);
    return { ok: true } as T;
  }

  // Notes & Links
  if (path === '/api/notes' && method === 'GET') return state.notes as T;
  if (path === '/api/notes' && method === 'POST') {
    const type: 'text' | 'link' = body.type === 'link' ? 'link' : 'text';
    const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
    const safeUrl = rawUrl ? sanitizeExternalUrl(rawUrl) : null;
    if (type === 'link' && !safeUrl) {
      throw new Error('Вкажіть коректне посилання (наприклад, https://...)');
    }
    const content = String(body.content || '').trim();
    if (type === 'text' && !content) {
      throw new Error('Введіть текст нотатки');
    }
    const category = String(body.category || body.track || 'general');
    const created: LocalNoteItem = {
      id: ++state.nextId,
      date: body.date || today,
      track: category,
      category,
      type,
      url: safeUrl,
      title: body.title ? String(body.title).trim() : null,
      content,
      createdAt: new Date().toISOString(),
    };
    state.notes.unshift(created);
    saveState(state);
    return created as T;
  }
  if (path.startsWith('/api/notes/') && method === 'DELETE') {
    const id = Number(path.split('/').pop());
    state.notes = state.notes.filter((n) => n.id !== id);
    saveState(state);
    return { ok: true } as T;
  }

  if (path === '/api/mistakes' && method === 'GET') return state.mistakes as T;
  if (path.startsWith('/api/mistakes/') && method === 'PATCH') {
    const id = Number(path.split('/').pop());
    const m = state.mistakes.find((x) => x.id === id);
    if (!m) throw new Error('Помилку не знайдено');
    m.resolved = Boolean(body.resolved ?? true);
    saveState(state);
    return m as T;
  }
  if (path === '/api/progress' && method === 'GET') {
    if (!state.gamification) {
      state.gamification = createInitialGamificationState(today);
    }
    const gamification = buildGamificationSummary(state.gamification, state.words, today);
    const zeroReps = state.words.filter((w) => (w.repetitionCount ?? w.card?.reps ?? 0) === 0).length;
    const lowReps = state.words.filter((w) => {
      const r = w.repetitionCount ?? w.card?.reps ?? 0;
      return r >= 1 && r <= 2;
    }).length;
    const highReps = state.words.filter((w) => (w.repetitionCount ?? w.card?.reps ?? 0) >= 3).length;

    return {
      today,
      plans: state.plans,
      dailyProgressByDate: state.dailyProgressByDate || {},
      screenwritingDayRecords: state.screenwritingDayRecords || {},
      gamification,
      repetitionBreakdown: {
        zero: zeroReps,
        low: lowReps,
        mastered: highReps,
        totalRepetitions: state.words.reduce(
          (sum, w) => sum + (w.repetitionCount ?? w.card?.reps ?? 0),
          0
        ),
      },
      statusCounts: {
        нове: state.words.filter((w) => w.status === 'нове').length,
        'не знаю': state.words.filter((w) => w.status === 'не знаю').length,
        вчу: state.words.filter((w) => w.status === 'вчу').length,
        повторюю: state.words.filter((w) => w.status === 'повторюю').length,
        вивчила: state.words.filter((w) => w.status === 'вивчила').length,
        знаю: state.words.filter((w) => w.status === 'знаю').length,
      },
      newWordsWeek: state.words.length,
      lessonsCompleted: state.completedLessonIds.length,
      accuracyByType: [],
      hardestWords: state.words.filter((w) => w.status === 'не знаю').slice(0, 6),
      debates: {
        totalMinutes: state.debates.reduce((s, d) => s + d.durationMinutes, 0),
        sessionsCount: state.debates.length,
        recent: state.debates.slice(0, 6),
      },
      selfDev: {
        entriesCount: state.selfDevEntries.length,
        recent: state.selfDevEntries.slice(0, 6),
      },
      screenwriting: {
        analysesCount: state.screenplayNotes.length,
      },
      tasksCompleted: state.tasks.filter((t) => t.completed).length,
      tasksOpen: state.tasks.filter((t) => !t.completed).length,
    } as T;
  }

  if (path === '/api/backup' && method === 'GET') {
    return state as T;
  }

  // Grammar rule completion
  if (path === '/api/grammar/complete' && method === 'POST') {
    const ruleId = String(body.ruleId || '').trim();
    const list = new Set(state.user.grammarCompletedIdsJson || []);
    const shouldComplete = typeof body.completed === 'boolean' ? body.completed : !list.has(ruleId);
    if (shouldComplete) {
      list.add(ruleId);
      const plan = ensureTodayPlan(state);
      plan.englishDone = true;
    } else {
      list.delete(ruleId);
    }
    state.user.grammarCompletedIdsJson = Array.from(list);
    saveState(state);
    return { grammarCompletedIdsJson: state.user.grammarCompletedIdsJson } as T;
  }

  // Developer Window (Config Password + DB Proposals)
  if (path === '/api/developer/verify' && method === 'POST') {
    const entered = String(body.password || '').trim();
    const ok = entered === APP_CONFIG.developerPasscode;
    if (!ok) {
      throw new Error('Невірний пароль розробника');
    }
    return { ok: true } as T;
  }
  if (path === '/api/developer/proposals' && method === 'GET') {
    return (state.developerProposals || []) as T;
  }
  if (path === '/api/developer/proposals' && method === 'POST') {
    const title = String(body.title || '').trim();
    if (!title) throw new Error('Вкажіть назву пропозиції або блоку для створення');
    const created: DeveloperProposalItem = {
      id: ++state.nextId,
      title,
      category: String(body.category || 'Граматика').trim(),
      details: body.details ? String(body.details).trim() : null,
      source: String(body.source || 'user'),
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    state.developerProposals = [created, ...(state.developerProposals || [])];
    saveState(state);
    return created as T;
  }
  if (path.startsWith('/api/developer/proposals/') && method === 'PATCH') {
    const id = Number(path.split('/').pop());
    const idx = (state.developerProposals || []).findIndex((p) => p.id === id);
    if (idx === -1 || !state.developerProposals) throw new Error('Пропозицію не знайдено');
    state.developerProposals[idx] = {
      ...state.developerProposals[idx],
      ...(typeof body.title === 'string' && body.title.trim() ? { title: body.title.trim() } : {}),
      ...(typeof body.details === 'string' ? { details: body.details.trim() || null } : {}),
      ...(body.status === 'pending' || body.status === 'done' ? { status: body.status } : {}),
    };
    saveState(state);
    return state.developerProposals[idx] as T;
  }
  if (path.startsWith('/api/developer/proposals/') && method === 'DELETE') {
    const id = Number(path.split('/').pop());
    state.developerProposals = (state.developerProposals || []).filter((p) => p.id !== id);
    saveState(state);
    return { ok: true } as T;
  }

  throw new Error(`Маршрут ${method} ${path} не підтримується у версії без сервера.`);
}

export function exportLocalBackupJson(): string {
  return JSON.stringify(loadState(), null, 2);
}

function formatCleanSuggestedLine(parts: {
  en?: string | null;
  uk?: string | null;
  ipa?: string | null;
  pos?: string | null;
  syns?: string[];
  ants?: string[];
  usage?: string | null;
}): string {
  const tokens = [parts.en, parts.uk, parts.ipa, parts.pos]
    .map((v) => (v || '').trim())
    .filter(Boolean);
  if (parts.syns && parts.syns.length > 0) {
    tokens.push(`Синоніми: ${parts.syns.slice(0, 3).join(', ')}`);
  }
  if (parts.ants && parts.ants.length > 0) {
    tokens.push(`Антоніми: ${parts.ants.slice(0, 3).join(', ')}`);
  }
  if (parts.usage && parts.usage.trim()) {
    tokens.push(`Вживання: ${parts.usage.trim()}`);
  }
  return tokens.join(' — ');
}

function buildRejectedWithEquivalentHint(
  rej: RejectedImportEntry,
  words: WordItem[]
): RejectedImportEntry {
  const candidate = rej.termCandidate;
  if (!candidate || hasDigits(candidate)) {
    return rej;
  }
  const dbMatch = findWordEquivalent(candidate, null, words, { allowFuzzy: true });
  if (dbMatch) {
    const w = dbMatch.word;
    const syns = (w.synonyms || []).map((s) => s.synonymEn).filter(Boolean);
    const ants = (w.antonymsJson || []).filter(Boolean);
    return {
      ...rej,
      equivalentHint: `У словнику вже є відповідник (${dbMatch.matchType}): «${w.en || w.uk}»${w.uk && w.en ? ` — ${w.uk}` : ''}${w.ipa ? ` ${w.ipa}` : ''}`,
      suggestedTemplate: formatCleanSuggestedLine({
        en: w.en,
        uk: w.uk,
        ipa: w.ipa,
        pos: w.partOfSpeech,
        syns,
        ants,
        usage: w.usageUk,
      }),
    };
  }
  const curated = findCuratedEquivalent(candidate, null, { allowFuzzy: true });
  if (curated) {
    return {
      ...rej,
      equivalentHint: `Знайдено схоже слово у базі: «${curated.term}» — ${curated.translation}${curated.ipa ? ` ${curated.ipa}` : ''}`,
      suggestedTemplate: formatCleanSuggestedLine({
        en: curated.term,
        uk: curated.translation,
        ipa: curated.ipa,
        pos: curated.part_of_speech,
        syns: curated.synonyms,
        ants: curated.antonyms,
        usage: curated.usage,
      }),
    };
  }
  return rej;
}

function rejectMalformedEntryWithEquivalent(
  entry: ParsedWordEntry,
  words: WordItem[]
): RejectedImportEntry {
  const baseRej: RejectedImportEntry = {
    raw: entry.rawLine || `${entry.term} — ${entry.translation}`,
    termCandidate: entry.term,
    reasons:
      entry.formatIssues && entry.formatIssues.length > 0
        ? entry.formatIssues
        : ['не вдалося розпізнати слово'],
    suggestedTemplate: formatCleanSuggestedLine({
      en: entry.term,
      uk: entry.translation,
      ipa: entry.ipa,
      pos: entry.partOfSpeech,
      syns: entry.synonyms,
      ants: entry.antonyms,
      usage: entry.usage,
    }),
  };
  const dbMatch = findWordEquivalent(entry.term, entry.partOfSpeech, words, { allowFuzzy: true });
  if (dbMatch) {
    const w = dbMatch.word;
    const syns = entry.synonyms.length
      ? entry.synonyms
      : (w.synonyms || []).map((s) => s.synonymEn).filter(Boolean);
    const ants = entry.antonyms.length ? entry.antonyms : (w.antonymsJson || []).filter(Boolean);
    return {
      ...baseRej,
      equivalentHint: `У словнику вже є відповідник (${dbMatch.matchType}): «${w.en || w.uk}»${w.uk && w.en ? ` — ${w.uk}` : ''}${w.ipa ? ` ${w.ipa}` : ''}`,
      suggestedTemplate: formatCleanSuggestedLine({
        en: w.en,
        uk: entry.translation || w.uk,
        ipa: entry.ipa || w.ipa,
        pos: entry.partOfSpeech || w.partOfSpeech,
        syns,
        ants,
        usage: entry.usage || w.usageUk,
      }),
    };
  }
  const curated = findCuratedEquivalent(entry.term, entry.partOfSpeech, { allowFuzzy: true });
  if (curated) {
    return {
      ...baseRej,
      equivalentHint: `Знайдено схоже слово у базі: «${curated.term}» — ${curated.translation}${curated.ipa ? ` ${curated.ipa}` : ''}`,
      suggestedTemplate: formatCleanSuggestedLine({
        en: curated.term,
        uk: entry.translation || curated.translation,
        ipa: entry.ipa || curated.ipa,
        pos: entry.partOfSpeech || curated.part_of_speech,
        syns: entry.synonyms.length ? entry.synonyms : curated.synonyms,
        ants: entry.antonyms.length ? entry.antonyms : curated.antonyms,
        usage: entry.usage || curated.usage,
      }),
    };
  }
  return baseRej;
}

function computeMissingWordFields(w: {
  uk?: string | null;
  ipa?: string | null;
  partOfSpeech?: string | null;
  synonyms?: Array<unknown> | null;
  usageUk?: string | null;
}): string[] {
  const missing: string[] = [];
  const ukCheck = validateUkrainianTranslation(w.uk || '');
  if (ukCheck.issue) {
    missing.push('переклад українською');
  }
  if (!isValidIpaFormat(w.ipa)) {
    missing.push('IPA (/.../)');
  }
  if (!normalizePartOfSpeechStrict(w.partOfSpeech)) {
    missing.push('частина мови');
  }
  if ((!w.synonyms || w.synonyms.length === 0) && !w.usageUk?.trim()) {
    missing.push('синоніми або вживання');
  }
  return missing;
}

async function applyLocalTutorFeedback(
  state: LocalStoreState,
  rawText: string,
  source: 'web',
  today: string
) {
  const structured = extractStructuredTutorFeedback(rawText);

  const foundCount = structured.wordsToLearn.length;
  let skippedPreviousCount = 0;
  const added: NonNullable<TutorFeedbackItem['wordsToAddJson']> = [];
  const pendingWords: TutorFeedbackPendingWord[] = [];
  const seenPending = new Set<string>();
  const addedInThisBatch = new Set<string>();
  const allowRemote = structured.wordsToLearn.length <= 20;

  for (const item of structured.wordsToLearn) {
    const termCheck = cleanAndValidateCandidateTerm(item.en);
    if (termCheck.rejectedReason) continue;
    const cleanEn = termCheck.term;
    const key = cleanEn.toLowerCase();

    if (
      addedInThisBatch.has(key) ||
      findWordEquivalent(cleanEn, null, state.words, { allowFuzzy: true })
    ) {
      skippedPreviousCount += 1;
      continue;
    }

    const lookup = await lookupWordTranslationAndMeta({
      en: cleanEn,
      uk: item.uk || '',
      ipa: item.ipa || '',
      partOfSpeech: cleanEn.includes(' ') ? 'phrase' : '',
      existingWords: state.words,
      allowRemote,
    });

    const ukCheck = validateUkrainianTranslation(lookup.uk || '');
    const resolvedUk = ukCheck.issue ? '' : ukCheck.uk;
    const nowIso = new Date().toISOString();

    const candidate: WordItem = {
      id: state.nextId + 1,
      en: cleanEn,
      uk: resolvedUk,
      whereFound: `Фідбек репетитора (${today})`,
      ipa: lookup.ipa || (item.ipa ? normalizeIpa(item.ipa) : null),
      readingUk: '',
      audioUrl: null,
      partOfSpeech: lookup.partOfSpeech || (cleanEn.includes(' ') ? 'phrase' : null),
      usageUk: lookup.usageUk || item.reasonUk || null,
      examplesJson: item.exampleEn
        ? [{ en: item.exampleEn, uk: resolvedUk }, ...lookup.examples].slice(0, 3)
        : lookup.examples,
      collocationsJson: lookup.collocations,
      antonymsJson: lookup.antonyms,
      similarMistakesJson: item.reasonUk ? [item.reasonUk] : [],
      zipfScore: null,
      frequencyLabel: 'Інколи',
      isNgsl: false,
      spokenUsage: 'інколи',
      isAiEstimated: false,
      isIpaAiGenerated: false,
      needsReview: !resolvedUk,
      register: 'нейтральне',
      dataSource: 'tutor_feedback',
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
      createdAt: nowIso,
      synonyms: toSynonymItems(lookup.synonyms),
      card: { due: nowIso, scheduledDays: 0, reps: 0, lapses: 0, state: 0 },
    };

    const verification = await verifyWordWithLinguisticAI(candidate);
    const enriched = verification.word;
    const missingFields = computeMissingWordFields(enriched);

    // Якщо немає навіть українського перекладу — додаємо в pendingWords (користувач може доповнити в будь-якому форматі або зберегти «як є»).
    // Якщо переклад є — одразу зберігаємо в словник (навіть якщо для фрази немає IPA!).
    if (!enriched.uk?.trim()) {
      if (!seenPending.has(key)) {
        seenPending.add(key);
        pendingWords.push({
          en: cleanEn,
          ...(enriched.ipa ? { ipa: enriched.ipa } : {}),
          ...(enriched.partOfSpeech ? { partOfSpeech: enriched.partOfSpeech } : {}),
          reasonUk: item.reasonUk,
          ...(item.exampleEn ? { exampleEn: item.exampleEn } : {}),
          missingFields:
            missingFields.length > 0 ? missingFields : ['переклад українською'],
        });
      }
      continue;
    }

    addedInThisBatch.add(key);
    removeDeletedWordTombstones(state, enriched.en, enriched.partOfSpeech);
    enriched.id = ++state.nextId;
    state.words.unshift(enriched);
    added.push({
      en: enriched.en,
      uk: enriched.uk,
      ipa: enriched.ipa || '',
      readingUk: '',
      isPhrase: enriched.en.includes(' '),
      reasonUk: item.reasonUk,
      ...(item.exampleEn ? { exampleEn: item.exampleEn } : {}),
    });
  }

  for (const rule of structured.rules) {
    if (!rule.wrongEn || rule.wrongEn === '—') continue;
    state.mistakes.unshift({
      id: ++state.nextId,
      originalText: `Фідбек репетитора (${today}) · ${rule.titleUk}`.slice(0, 220),
      userFragment: rule.wrongEn,
      correction: rule.betterEn,
      explanationUk: rule.ruleUk,
      ruleUk: rule.drillEn ? `Drill: ${rule.drillEn}` : rule.titleUk,
      resolved: false,
      createdAt: new Date().toISOString(),
    });
  }

  const processedCount = added.length;
  const fb: TutorFeedbackItem = {
    id: ++state.nextId,
    date: today,
    source,
    rawText,
    summaryUk:
      pendingWords.length > 0
        ? `Фідбек збережено: ${processedCount} слів додано в словник, ще ${pendingWords.length} без перекладу — можна доповнити в будь-якому форматі або зберегти як є.`
        : `Проаналізовано новий фідбек: знайдено ${foundCount} слів/виразів, додано ${processedCount} та сформовано ${structured.rules.length} правил.`,
    nextLessonTopicUk:
      structured.titleHintUk ||
      structured.grammarFocus.slice(0, 2).join(' · ') ||
      'Закріплення нових слів і правил зауважень репетитора',
    grammarFocusJson:
      structured.grammarFocus.length > 0
        ? structured.grammarFocus
        : ['Дієслово-зв’язка am / is / are', 'Збереження Past Simple у розповіді'],
    recommendationsJson:
      structured.recommendations.length > 0
        ? structured.recommendations
        : ['Відпрацювати всі слова з нового фідбеку у 5 вправах', 'Проговорити дрили вголос'],
    rulesJson: structured.rules,
    wordsToRepeatJson: [],
    wordsToAddJson: added,
    pendingWordsJson: pendingWords,
    requiredFormatTemplate: TUTOR_WORD_FORMAT_TEMPLATE,
    foundCount,
    processedCount,
    skippedPreviousCount,
    createdAt: new Date().toISOString(),
  };
  state.tutorFeedbacks = [fb, ...(state.tutorFeedbacks || [])];

  const proposedList = extractDeveloperProposalTitlesFromFeedback({
    nextLessonTopicUk: fb.nextLessonTopicUk,
    grammarFocus: fb.grammarFocusJson || [],
    rules: fb.rulesJson || [],
  });
  const currentProps = state.developerProposals || [];
  const existingPropKeys = new Set(currentProps.map((p) => p.title.trim().toLowerCase()));
  for (const item of proposedList) {
    const k = item.title.trim().toLowerCase();
    if (!k || existingPropKeys.has(k)) continue;
    existingPropKeys.add(k);
    currentProps.unshift({
      id: ++state.nextId,
      title: item.title,
      category: item.category,
      details: item.details,
      source: 'tutor_feedback',
      status: 'pending',
      createdAt: new Date().toISOString(),
    });
  }
  state.developerProposals = currentProps;

  return {
    feedback: fb,
    addedWords: added,
    pendingWords,
    requiredFormat: TUTOR_WORD_FORMAT_TEMPLATE,
    repeatedWords: [],
    rules: structured.rules,
    foundCount,
    processedCount,
    skippedPreviousCount,
  };
}

async function completePendingFeedbackWords(
  state: LocalStoreState,
  feedbackId: number,
  rawInput: string,
  today: string,
  savePendingAsIs = false
) {
  const fb = (state.tutorFeedbacks || []).find((f) => f.id === feedbackId);
  if (!fb) throw new Error('Фідбек не знайдено');

  const parsed: {
    entries: ParsedWordEntry[];
    rejected: RejectedImportEntry[];
    ignoredCount: number;
  } = savePendingAsIs
    ? {
        entries: (fb.pendingWordsJson || []).map((pw) => ({
          term: pw.en,
          translation: pw.uk || '',
          ipa: pw.ipa || '',
          partOfSpeech: pw.partOfSpeech || '',
          synonyms: [],
          antonyms: [],
          usage: pw.reasonUk || '',
          exampleEn: pw.exampleEn,
          formatIssues: [],
          rawLine: pw.en,
        })),
        rejected: [],
        ignoredCount: 0,
      }
    : parseWordBatchWithDiagnostics(rawInput);

  if (parsed.entries.length === 0 && parsed.rejected.length === 0) {
    throw new Error(
      'Не вдалося знайти жодного слова. Встав список у будь-якому зручному форматі (слово — переклад, таблиця, JSON або просто слова по рядках).'
    );
  }

  const addedWords: NonNullable<TutorFeedbackItem['wordsToAddJson']> = [];
  const stillIncomplete: TutorFeedbackPendingWord[] = [];
  const rejectedEntries: RejectedImportEntry[] = parsed.rejected.map((r) =>
    buildRejectedWithEquivalentHint(r, state.words)
  );
  const matchedEquivalents: Array<{ input: string; matched: string; matchType: string }> = [];
  const resolvedTerms: string[] = [];

  const allowRemote = parsed.entries.length <= 20;

  for (const entry of parsed.entries) {
    // Підбираємо схоже слово з очікуваного списку фідбеку (якщо є невелика різниця у формі/написанні)
    const matchedPending = (fb.pendingWordsJson || []).find(
      (pw) =>
        (entry.term && isTermEquivalentOrSimilar(pw.en, entry.term, 0.78)) ||
        (!entry.term &&
          entry.translation &&
          pw.uk &&
          pw.uk.toLowerCase().includes(entry.translation.toLowerCase()))
    );

    const lookup = await lookupWordTranslationAndMeta({
      en: entry.term || matchedPending?.en || '',
      uk: entry.translation || matchedPending?.uk || '',
      ipa: entry.ipa || matchedPending?.ipa || '',
      partOfSpeech: entry.partOfSpeech || matchedPending?.partOfSpeech || '',
      existingWords: state.words,
      allowRemote: allowRemote && !(entry.translation || matchedPending?.uk),
    });

    const resolvedEn = lookup.en || entry.term || matchedPending?.en || '';
    const resolvedUk = lookup.uk || entry.translation || matchedPending?.uk || '';
    const resolvedIpa = normalizeIpa(entry.ipa || matchedPending?.ipa || lookup.ipa);
    const resolvedPos =
      normalizePartOfSpeechStrict(
        entry.partOfSpeech || matchedPending?.partOfSpeech || lookup.partOfSpeech
      ) ||
      entry.partOfSpeech ||
      matchedPending?.partOfSpeech ||
      lookup.partOfSpeech ||
      '';

    const check = validateWordBeforeSave({
      en: resolvedEn,
      uk: resolvedUk,
      ipa: resolvedIpa,
      partOfSpeech: resolvedPos,
      requireRichMetadata: false,
      allowSingleLanguage: true,
    });
    if (!check.ok) {
      rejectedEntries.push(
        rejectMalformedEntryWithEquivalent(
          { ...entry, formatIssues: check.reasons },
          state.words
        )
      );
      continue;
    }

    const enrichedEntry: ParsedWordEntry = {
      ...entry,
      term: check.cleanEn,
      translation: check.cleanUk,
      ipa: resolvedIpa,
      partOfSpeech: check.cleanPos,
      usage: entry.usage || lookup.usageUk || matchedPending?.reasonUk || '',
      exampleEn: entry.exampleEn || matchedPending?.exampleEn,
      synonyms: Array.from(new Set([...(entry.synonyms || []), ...(lookup.synonyms || [])])),
      antonyms: Array.from(new Set([...(entry.antonyms || []), ...(lookup.antonyms || [])])),
    };

    if (enrichedEntry.term) {
      removeDeletedWordTombstones(state, enrichedEntry.term, enrichedEntry.partOfSpeech);
    }

    const eqMatch = enrichedEntry.term
      ? findWordEquivalent(enrichedEntry.term, enrichedEntry.partOfSpeech, state.words, {
          allowFuzzy: true,
        })
      : null;
    const ukDup =
      !eqMatch && !enrichedEntry.term && enrichedEntry.translation
        ? findWordByUkrainian(enrichedEntry.translation, state.words)
        : undefined;
    const existingWord = eqMatch?.word || ukDup;

    if (existingWord) {
      mergeMissingFieldsIntoWord(existingWord, enrichedEntry);
      if (existingWord.en && allowRemote) {
        const ver = await verifyWordWithLinguisticAI(existingWord);
        Object.assign(existingWord, ver.word);
      }
      if (entry.term) resolvedTerms.push(entry.term);
      if (existingWord.en) resolvedTerms.push(existingWord.en);
      if (matchedPending?.en) resolvedTerms.push(matchedPending.en);
      matchedEquivalents.push({
        input: entry.term || entry.translation,
        matched: existingWord.en || existingWord.uk,
        matchType: eqMatch?.matchType || 'ukrainian',
      });
      addedWords.push({
        en: existingWord.en || existingWord.uk,
        uk: existingWord.uk,
        ipa: existingWord.ipa || '',
        readingUk: '',
        isPhrase: (existingWord.en || '').includes(' '),
        reasonUk: `Оновлено наявне слово (${existingWord.en || existingWord.uk}) з фідбеку (${today})`,
      });
      continue;
    }

    const fresh = buildWordItemFromParsedEntry(
      enrichedEntry,
      state.nextId + 1,
      'tutor_feedback'
    );
    fresh.whereFound = `Фідбек репетитора (${fb.date || today})`;
    if (lookup.examples.length > 0 && (fresh.examplesJson?.length ?? 0) === 0) {
      fresh.examplesJson = lookup.examples;
    }
    if (lookup.collocations.length > 0 && (fresh.collocationsJson?.length ?? 0) === 0) {
      fresh.collocationsJson = lookup.collocations;
    }

    const finalWord =
      fresh.en && (allowRemote || findCuratedEquivalent(fresh.en, fresh.partOfSpeech))
        ? (await verifyWordWithLinguisticAI(fresh)).word
        : fresh;

    finalWord.id = ++state.nextId;
    state.words.unshift(finalWord);
    if (finalWord.en) resolvedTerms.push(finalWord.en);
    if (entry.term) resolvedTerms.push(entry.term);
    if (matchedPending?.en) resolvedTerms.push(matchedPending.en);
    addedWords.push({
      en: finalWord.en || finalWord.uk,
      uk: finalWord.uk,
      ipa: finalWord.ipa || '',
      readingUk: '',
      isPhrase: (finalWord.en || '').includes(' '),
      reasonUk: `Додано з фідбеку (${fb.date || today})`,
    });
  }

  for (const item of state.tutorFeedbacks || []) {
    if (!item.pendingWordsJson || item.pendingWordsJson.length === 0) continue;
    item.pendingWordsJson = item.pendingWordsJson.filter(
      (pw) =>
        !resolvedTerms.some((rt) => isTermEquivalentOrSimilar(pw.en, rt, 0.78)) &&
        !findWordEquivalent(pw.en, pw.partOfSpeech, state.words)
    );
  }

  // Дедуплікуємо wordsToAddJson у самому фідбеку
  const existingAddedKeys = new Set(
    (fb.wordsToAddJson || []).map((w) => w.en.trim().toLowerCase())
  );
  for (const aw of addedWords) {
    const k = aw.en.trim().toLowerCase();
    if (!existingAddedKeys.has(k)) {
      existingAddedKeys.add(k);
      fb.wordsToAddJson = [...(fb.wordsToAddJson || []), aw];
    }
  }
  fb.processedCount = fb.wordsToAddJson?.length ?? 0;
  fb.summaryUk =
    (fb.pendingWordsJson?.length ?? 0) > 0
      ? `Фідбек збережено: ${fb.processedCount} слів додано, ще ${fb.pendingWordsJson?.length} очікують уточнення.`
      : `Усі слова з фідбеку (${fb.processedCount}) збережено в базі даних.`;

  return {
    feedback: fb,
    addedWords,
    remainingPending: fb.pendingWordsJson || [],
    stillIncomplete,
    rejectedEntries,
    matchedEquivalents,
    ignoredCount: parsed.ignoredCount,
    requiredFormat: TUTOR_WORD_FORMAT_TEMPLATE,
  };
}

export function importLocalBackupJson(jsonText: string) {
  const parsed = JSON.parse(jsonText) as Partial<LocalStoreState>;
  const current = loadState();
  const merged: LocalStoreState = {
    ...current,
    ...parsed,
    user: parsed.user || current.user,
  };
  sanitizeAndRepairWordsInState(merged);
  saveState(merged, false, true);
}
