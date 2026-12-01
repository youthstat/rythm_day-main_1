import React, { useMemo, useState } from 'react';
import { apiFetch, speakEnglishWord } from '../lib/api.ts';
import {
  CheckCircle2,
  Compass,
  FileCheck2,
  History,
  Layers,
  RotateCcw,
  Sparkles,
  Volume2,
} from 'lucide-react';

export type SpecializedTrainerId =
  | 'articles'
  | 'past_story'
  | 'to_be_not'
  | 'verb_pairs'
  | 'prepositions';

interface SpecializedGrammarTrainersProps {
  accent: 'US' | 'UK';
  completedRuleIds: string[];
  onRefresh: () => void;
  initialTrainer?: SpecializedTrainerId;
}

interface TrainerDrill {
  id: string;
  tag: string;
  promptUk: string;
  sentenceEn: string;
  options?: string[];
  correct: string;
  accepted?: string[];
  explanationUk: string;
  spokenSentenceEn: string;
}

const TRAINER_TABS: Array<{
  id: SpecializedTrainerId;
  ruleId: string;
  shortLabel: string;
  titleUk: string;
  subtitleUk: string;
}> = [
  {
    id: 'articles',
    ruleId: 'trainer-articles',
    shortLabel: 'Артиклі (a/an/the/Ø)',
    titleUk: 'Блок правил і тренажер на артиклі (a / an / the / Ø)',
    subtitleUk: 'Країни, загальні поняття, перша згадка та конкретні речі без зайвого "the".',
  },
  {
    id: 'past_story',
    ruleId: 'trainer-past-story',
    shortLabel: 'Past Simple + 12 дієслів',
    titleUk: 'Тренажер збереження Past Simple у розповіді історій та 12 неправильних дієслів',
    subtitleUk: 'Швидка перевірка V1→V2 + утримання минулого часу на всій довжині історії.',
  },
  {
    id: 'to_be_not',
    ruleId: 'trainer-to-be-not',
    shortLabel: '«to be» і «not»',
    titleUk: 'Блок відпрацювання «to be» і перевірки «not»',
    subtitleUk: "I'm not sure замість I can sure, grades were cancelled і жодного загубленого not.",
  },
  {
    id: 'verb_pairs',
    ruleId: 'trainer-verb-pairs',
    shortLabel: 'Точні пари дієслів',
    titleUk: 'Модуль точних пар дієслів із фідбеку (abolish vs eradicate · improve vs upgrade · rely on vs relay)',
    subtitleUk: 'Контрастні вправи за розділом Words used incorrectly із живими прикладами B2→C1.',
  },
  {
    id: 'prepositions',
    ruleId: 'trainer-prepositions',
    shortLabel: 'Прийменники після дієслів',
    titleUk: 'Тренажер фіксованих прийменників після дієслів (depend on / wait for / good at / enter Ø)',
    subtitleUk: 'Зв’язки дієслово/прикметник + прийменник, де український переклад найчастіше підводить.',
  },
];

const ARTICLE_DRILLS: TrainerDrill[] = [
  {
    id: 'art-1',
    tag: 'Країна (Ø)',
    promptUk: 'Обери правильний артикль перед назвою країни:',
    sentenceEn: 'She moved to _____ France to study cinema.',
    options: ['a', 'an', 'the', 'Ø (без артикля)'],
    correct: 'Ø (без артикля)',
    explanationUk: 'Більшість країн (France, Norway, Ukraine) вживаються БЕЗ артикля.',
    spokenSentenceEn: 'She moved to France to study cinema.',
  },
  {
    id: 'art-2',
    tag: 'Злічувана однина (a)',
    promptUk: 'Обери артикль перед одиничним злічуваним іменником:',
    sentenceEn: 'Ignoring student stress was _____ serious mistake.',
    options: ['a', 'an', 'the', 'Ø (без артикля)'],
    correct: 'a',
    explanationUk: 'Mistake — злічуваний іменник в однині при першій згадці, тому обов’язково бере a.',
    spokenSentenceEn: 'Ignoring student stress was a serious mistake.',
  },
  {
    id: 'art-3',
    tag: 'Конкретна подія (the)',
    promptUk: 'Йдеться про конкретну історичну подію:',
    sentenceEn: 'Thousands of citizens joined _____ revolution in 1789.',
    options: ['a', 'an', 'the', 'Ø (без артикля)'],
    correct: 'the',
    explanationUk: 'Конкретна відома подія («саме та революція») → the (і join без прийменника to).',
    spokenSentenceEn: 'Thousands of citizens joined the revolution in 1789.',
  },
  {
    id: 'art-4',
    tag: 'Загальне поняття (Ø)',
    promptUk: 'Говоримо про загальну ідею освіти й оцінок у світі:',
    sentenceEn: '_____ education should inspire curiosity, not fear.',
    options: ['A', 'An', 'The', 'Ø (без артикля)'],
    correct: 'Ø (без артикля)',
    explanationUk: 'Абстрактні загальні поняття (education, money, stress) загалом вживаються без артикля.',
    spokenSentenceEn: 'Education should inspire curiosity, not fear.',
  },
  {
    id: 'art-5',
    tag: 'Голосний звук (an)',
    promptUk: 'Обери артикль перед honest (початкова h не читається!):',
    sentenceEn: 'The committee asked for _____ honest assessment.',
    options: ['a', 'an', 'the', 'Ø (без артикля)'],
    correct: 'an',
    explanationUk: 'У слові honest [ˈɒnɪst] звук голосний, тому ставимо an (an honest assessment).',
    spokenSentenceEn: 'The committee asked for an honest assessment.',
  },
  {
    id: 'art-6',
    tag: 'Країна з States/Kingdom (the)',
    promptUk: 'Назва країни містить слово States / Kingdom / Republic:',
    sentenceEn: 'That grading model started in _____ United States.',
    options: ['a', 'an', 'the', 'Ø (без артикля)'],
    correct: 'the',
    explanationUk: 'Якщо в назві країни є States, Kingdom або Republic — ставимо the (the United States).',
    spokenSentenceEn: 'That grading model started in the United States.',
  },
  {
    id: 'art-7',
    tag: 'Множина загалом (Ø)',
    promptUk: 'Множина в загальному значенні (про всі оцінки):',
    sentenceEn: '_____ grades often push children to chase numbers.',
    options: ['A', 'An', 'The', 'Ø (без артикля)'],
    correct: 'Ø (без артикля)',
    explanationUk: 'Коли говоримо про категорію в множині загалом (grades, exams), артикль не ставимо.',
    spokenSentenceEn: 'Grades often push children to chase numbers.',
  },
  {
    id: 'art-8',
    tag: 'Повторна згадка (the)',
    promptUk: 'Друга згадка про вже відоме завдання:',
    sentenceEn: 'We gave candidates a trial task, and _____ trial task revealed their real skills.',
    options: ['a', 'an', 'the', 'Ø (без артикля)'],
    correct: 'the',
    explanationUk: 'Вперше — a trial task, вдруге (про те саме завдання) — the trial task.',
    spokenSentenceEn: 'We gave candidates a trial task, and the trial task revealed their real skills.',
  },
];

const IRREGULAR_12_VERBS = [
  { v1: 'see', v2: 'saw', uk: 'бачити' },
  { v1: 'give', v2: 'gave', uk: 'давати' },
  { v1: 'hide', v2: 'hid', uk: 'ховати' },
  { v1: 'find', v2: 'found', uk: 'знаходити' },
  { v1: 'buy', v2: 'bought', uk: 'купувати' },
  { v1: 'think', v2: 'thought', uk: 'думати' },
  { v1: 'teach', v2: 'taught', uk: 'навчати' },
  { v1: 'go', v2: 'went', uk: 'йти / їхати' },
  { v1: 'say', v2: 'said', uk: 'казати' },
  { v1: 'tell', v2: 'told', uk: 'розповідати комусь' },
  { v1: 'spend', v2: 'spent', uk: 'витрачати' },
  { v1: 'feel', v2: 'felt', uk: 'відчувати' },
];

const PAST_STORY_DRILLS: TrainerDrill[] = [
  {
    id: 'ps-1',
    tag: 'Збереження Past Simple',
    promptUk: 'Тримай усю історію в минулому (виправ теперішній час):',
    sentenceEn: 'Yesterday I see the mentor, and she tell me the truth.',
    correct: 'Yesterday I saw the mentor, and she told me the truth.',
    accepted: ['yesterday i saw the mentor, and she told me the truth'],
    explanationUk: 'Обидва дієслова історії мають бути в V2: see → saw, tell → told.',
    spokenSentenceEn: 'Yesterday I saw the mentor, and she told me the truth.',
  },
  {
    id: 'ps-2',
    tag: 'Множина в Past Simple',
    promptUk: 'Обери правильний варіант для розповіді про минулий рік:',
    sentenceEn: 'Last year, _____ and students _____ relieved.',
    options: [
      'grades was cancelled / feel',
      'grades were cancelled / felt',
      'grades cancelled / felt',
      'grades were cancelled / feel',
    ],
    correct: 'grades were cancelled / felt',
    explanationUk: 'Grades (множина) → were cancelled; історія триває в минулому → feel → felt.',
    spokenSentenceEn: 'Last year, grades were cancelled and students felt relieved.',
  },
  {
    id: 'ps-3',
    tag: 'hide / find / spend',
    promptUk: 'Обери рядок без помилок у формах V2:',
    sentenceEn: 'He _____ his notes, _____ a quiet café, and _____ two hours rewriting.',
    options: ['hided / finded / spended', 'hid / found / spent', 'hidden / found / spend', 'hid / founded / spent'],
    correct: 'hid / found / spent',
    explanationUk: 'hide → hid, find → found (founded = заснувати!), spend → spent.',
    spokenSentenceEn: 'He hid his notes, found a quiet cafe, and spent two hours rewriting.',
  },
  {
    id: 'ps-4',
    tag: 'buy / think / teach',
    promptUk: 'Виправ 3 неправильні дієслова на минулий час:',
    sentenceEn: 'At first I think the course was easy, then she teach me a better structure.',
    correct: 'At first I thought the course was easy, then she taught me a better structure.',
    accepted: ['at first i thought the course was easy, then she taught me a better structure'],
    explanationUk: 'think → thought, teach → taught.',
    spokenSentenceEn: 'At first I thought the course was easy, then she taught me a better structure.',
  },
  {
    id: 'ps-5',
    tag: 'give / go / say',
    promptUk: 'Обери правильний варіант продовження історії:',
    sentenceEn: 'After the panel _____ me feedback, I _____ home and _____ nothing.',
    options: ['gave / went / said', 'give / go / say', 'gived / went / said', 'gave / gone / told'],
    correct: 'gave / went / said',
    explanationUk: 'give → gave, go → went, say → said (без особи після себе!).',
    spokenSentenceEn: 'After the panel gave me feedback, I went home and said nothing.',
  },
];

const TO_BE_NOT_DRILLS: TrainerDrill[] = [
  {
    id: 'bn-1',
    tag: "I'm not sure",
    promptUk: 'Виправ помилку з фідбеку «I can sure who is winner»:',
    sentenceEn: 'I can sure who won the debate.',
    correct: "I'm not sure who won the debate.",
    accepted: ["i'm not sure who won the debate", 'i am not sure who won the debate'],
    explanationUk: 'Sure — прикметник, тому потрібне дієслово to be (am) і слово not → I’m not sure.',
    spokenSentenceEn: "I'm not sure who won the debate.",
  },
  {
    id: 'bn-2',
    tag: 'were vs was',
    promptUk: 'Обери правильне речення з множиною:',
    sentenceEn: 'Як правильно сказати «Усі оцінки скасували, а мої аргументи були точними»?',
    options: [
      'Grades was cancelled, and my thoughts is correct.',
      'Grades were cancelled, and my thoughts are correct.',
      'Grades were cancelled, and my thoughts were correct.',
      'Grades cancelled, and my thoughts correct.',
    ],
    correct: 'Grades were cancelled, and my thoughts were correct.',
    explanationUk: 'І grades, і thoughts у множині в минулому беруть WERE (а не was/is).',
    spokenSentenceEn: 'Grades were cancelled, and my thoughts were correct.',
  },
  {
    id: 'bn-3',
    tag: 'Пропуск not',
    promptUk: 'Обери заперечення, яке не перевертає зміст на протилежний:',
    sentenceEn: 'The candidate failed because he _____ my expectations.',
    options: ['can accept', "didn't meet", "don't met", 'was not meet'],
    correct: "didn't meet",
    explanationUk: 'В минулому часі заперечення до meet — didn’t meet expectations («не виправдав очікувань»).',
    spokenSentenceEn: "The candidate failed because he didn't meet my expectations.",
  },
  {
    id: 'bn-4',
    tag: 'Без зайвого is перед дієсловом дії',
    promptUk: 'Виправ зайве "is" та "like" з фідбеку («It’s look like so simple»):',
    sentenceEn: "It's look like so simple.",
    correct: 'It looks so simple.',
    accepted: ['it looks so simple', 'it looks simple'],
    explanationUk: 'Коли є дієслово дії look, зв’язка is заборонена — ставимо -s: It looks so simple.',
    spokenSentenceEn: 'It looks so simple.',
  },
  {
    id: 'bn-5',
    tag: 'Прикметник + not',
    promptUk: 'Виправ заперечення перед прикметником lucky:',
    sentenceEn: "Those children don't lucky, and they couldn't need help (маючи на увазі «їм не потрібна»). ",
    correct: "Those children aren't lucky, and they don't need help.",
    accepted: [
      "those children aren't lucky, and they don't need help",
      'those children are not lucky, and they do not need help',
    ],
    explanationUk: 'З прикметником lucky ставимо aren’t (to be + not), а з дієсловом need — don’t need.',
    spokenSentenceEn: "Those children aren't lucky, and they don't need help.",
  },
  {
    id: 'bn-6',
    tag: 'Додаємо to be в емоціях',
    promptUk: 'Додай пропущене дієслово to be:',
    sentenceEn: 'Today I so happy, and you so worried.',
    correct: "Today I'm so happy, and you're so worried.",
    accepted: [
      "today i'm so happy, and you're so worried",
      'today i am so happy, and you are so worried',
    ],
    explanationUk: 'Happy і worried — прикметники стану, тому обов’язкові зв’язки I’m / you’re.',
    spokenSentenceEn: "Today I'm so happy, and you're so worried.",
  },
];

const VERB_PAIR_CARDS = [
  {
    left: 'abolish (grades / a law)',
    right: 'eradicate (a disease / poverty)',
    noteUk: 'Систему й правила скасовують — abolish; хвороби й бідність викорінюють — eradicate.',
  },
  {
    left: 'improve (skills / a draft)',
    right: 'upgrade (a laptop / a ticket)',
    noteUk: 'Навички, мову й роботу покращують — improve; техніку й тарифи оновлюють — upgrade.',
  },
  {
    left: 'rely on (evidence / friends)',
    right: 'relay (a message / race)',
    noteUk: 'Покладатися — rely on; передавати сигнал чи естафету — relay.',
  },
  {
    left: 'committee (admissions board)',
    right: 'commission (fee / payment)',
    noteUk: 'Приймальна чи шкільна комісія — committee; відсоток із продажів — commission.',
  },
];

const VERB_PAIR_DRILLS: TrainerDrill[] = [
  {
    id: 'vp-1',
    tag: 'abolish vs eradicate',
    promptUk: 'Обери точне слово для скасування шкільних оцінок:',
    sentenceEn: 'Several progressive schools decided to _____ letter grades.',
    options: ['eradicate', 'abolish', 'upgrade', 'relay'],
    correct: 'abolish',
    explanationUk: 'Системи й офіційні правила скасовують словом abolish (або get rid of).',
    spokenSentenceEn: 'Several progressive schools decided to abolish letter grades.',
  },
  {
    id: 'vp-2',
    tag: 'improve vs upgrade',
    promptUk: 'Обери точну пару для роботи студента й комп’ютера:',
    sentenceEn: 'You can _____ your laptop, while feedback helps you _____ your writing.',
    options: ['improve / upgrade', 'upgrade / improve', 'rely / relay', 'abolish / eradicate'],
    correct: 'upgrade / improve',
    explanationUk: 'Техніку — upgrade, а навички чи роботу — improve.',
    spokenSentenceEn: 'You can upgrade your laptop, while feedback helps you improve your writing.',
  },
  {
    id: 'vp-3',
    tag: 'rely on vs relay',
    promptUk: 'Яке слово означає «покладатися на реальні факти»?',
    sentenceEn: 'Strong speakers _____ concrete evidence rather than vague claims.',
    options: ['relay on', 'rely on', 'depend from', 'relay to'],
    correct: 'rely on',
    explanationUk: 'Покладатися = rely on (не relay on — це «передавати естафету»).',
    spokenSentenceEn: 'Strong speakers rely on concrete evidence rather than vague claims.',
  },
  {
    id: 'vp-4',
    tag: 'committee vs commission',
    promptUk: 'Як правильно назвати приймальну комісію університету?',
    sentenceEn: 'The admissions _____ reviewed every motivation letter.',
    options: ['commission', 'committee', 'company', 'community'],
    correct: 'committee',
    explanationUk: 'Група людей, яка приймає рішення про вступ чи проєкти — admissions committee.',
    spokenSentenceEn: 'The admissions committee reviewed every motivation letter.',
  },
  {
    id: 'vp-5',
    tag: 'passionate about vs burned',
    promptUk: 'Обери природну фразу замість кальки «he burned this job»:',
    sentenceEn: 'Hire someone who is genuinely _____ the work.',
    options: ['burned this job', 'passionate about', 'distinguished in', 'peaceful about'],
    correct: 'passionate about',
    explanationUk: '«Горіти справою» англійською — be passionate about (або hungry for).',
    spokenSentenceEn: 'Hire someone who is genuinely passionate about the work.',
  },
  {
    id: 'vp-6',
    tag: 'link between · singles out · correct',
    promptUk: 'Виправ 2 хибні слова з таблиці фідбеку («chain between» і «recorrect»):',
    sentenceEn: 'There is a chain between grades and stress, so we must recorrect the system.',
    correct: 'There is a link between grades and stress, so we must correct the system.',
    accepted: [
      'there is a link between grades and stress, so we must correct the system',
      'there is a link between grades and stress, so we must fix the system',
    ],
    explanationUk: '«Зв’язок між» — a link between; слова *recorrect* не існує — кажемо correct або fix.',
    spokenSentenceEn: 'There is a link between grades and stress, so we must correct the system.',
  },
];

const PREPOSITION_DRILLS: TrainerDrill[] = [
  {
    id: 'pr-1',
    tag: 'depend on',
    promptUk: 'Обери фіксований прийменник після depend:',
    sentenceEn: 'Your progress depends _____ daily practice, not luck.',
    options: ['from', 'on', 'of', 'at'],
    correct: 'on',
    explanationUk: 'Depend завжди бере прийменник on (ніколи не from!).',
    spokenSentenceEn: 'Your progress depends on daily practice, not luck.',
  },
  {
    id: 'pr-2',
    tag: 'enter Ø',
    promptUk: 'Який прийменник потрібен після enter?',
    sentenceEn: 'Everyone went silent when the director entered _____ the room.',
    options: ['into', 'in', 'to', 'Ø (без прийменника)'],
    correct: 'Ø (без прийменника)',
    explanationUk: 'Після enter прийменник не ставиться: enter the room (НІКОЛИ enter into the room).',
    spokenSentenceEn: 'Everyone went silent when the director entered the room.',
  },
  {
    id: 'pr-3',
    tag: 'good at',
    promptUk: 'Здібності й навички — який прийменник після good?',
    sentenceEn: "She's really good _____ structuring debate arguments.",
    options: ['in', 'at', 'on', 'for'],
    correct: 'at',
    explanationUk: 'Стала зв’язка для навичок — good at (ніколи не good in!).',
    spokenSentenceEn: "She's really good at structuring debate arguments.",
  },
  {
    id: 'pr-4',
    tag: 'wait for',
    promptUk: 'Обери прийменник після wait:',
    sentenceEn: "I'm waiting _____ the tutor's feedback.",
    options: ['to', 'on', 'for', 'Ø (без прийменника)'],
    correct: 'for',
    explanationUk: 'Чекати на щось/когось — wait for.',
    spokenSentenceEn: "I'm waiting for the tutor's feedback.",
  },
  {
    id: 'pr-5',
    tag: 'listen to',
    promptUk: 'Обери прийменник після listen:',
    sentenceEn: 'Listen _____ both sides before taking a stance.',
    options: ['to', 'at', 'for', 'Ø (без прийменника)'],
    correct: 'to',
    explanationUk: 'Listen завжди бере прийменник to (listen to me, listen to music).',
    spokenSentenceEn: 'Listen to both sides before taking a stance.',
  },
  {
    id: 'pr-6',
    tag: 'afraid of',
    promptUk: 'Який прийменник після afraid?',
    sentenceEn: 'Many students are afraid _____ making small grammar slips.',
    options: ['from', 'of', 'about', 'Ø (без прийменника)'],
    correct: 'of',
    explanationUk: 'Боятися чогось — afraid of + noun/V-ing.',
    spokenSentenceEn: 'Many students are afraid of making small grammar slips.',
  },
  {
    id: 'pr-7',
    tag: 'work as',
    promptUk: 'Вказуємо професію чи роль:',
    sentenceEn: 'Before filmmaking, she worked _____ a script editor.',
    options: ['like', 'as', 'for', 'by'],
    correct: 'as',
    explanationUk: 'Професія або роль людини — work as (а не work like).',
    spokenSentenceEn: 'Before filmmaking, she worked as a script editor.',
  },
  {
    id: 'pr-8',
    tag: 'join Ø',
    promptUk: 'Згадай виправлення з граматики («joined to revolution»):',
    sentenceEn: 'Two new analysts joined _____ the admissions committee.',
    options: ['to', 'into', 'with', 'Ø (без прийменника)'],
    correct: 'Ø (без прийменника)',
    explanationUk: 'Join у значенні «приєднатися до групи/події» вживається БЕЗ прийменника (joined the committee).',
    spokenSentenceEn: 'Two new analysts joined the admissions committee.',
  },
];

function normalizeEn(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/[.?!]+$/, '')
    .replace(/\s+/g, ' ');
}

export const SpecializedGrammarTrainers: React.FC<SpecializedGrammarTrainersProps> = ({
  accent,
  completedRuleIds,
  onRefresh,
  initialTrainer = 'articles',
}) => {
  const [activeTrainer, setActiveTrainer] = useState<SpecializedTrainerId>(initialTrainer);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [checkedTyped, setCheckedTyped] = useState<Record<string, { ok: boolean; expected: string }>>({});
  const [verbAnswers, setVerbAnswers] = useState<Record<string, string>>({});
  const [verbChecked, setVerbChecked] = useState<Record<string, boolean>>({});
  const [savingDone, setSavingDone] = useState(false);

  const meta = TRAINER_TABS.find((t) => t.id === activeTrainer) || TRAINER_TABS[0];
  const completedSet = useMemo(() => new Set(completedRuleIds), [completedRuleIds]);
  const isDone = completedSet.has(meta.ruleId);

  const drills: TrainerDrill[] = useMemo(() => {
    if (activeTrainer === 'articles') return ARTICLE_DRILLS;
    if (activeTrainer === 'past_story') return PAST_STORY_DRILLS;
    if (activeTrainer === 'to_be_not') return TO_BE_NOT_DRILLS;
    if (activeTrainer === 'verb_pairs') return VERB_PAIR_DRILLS;
    return PREPOSITION_DRILLS;
  }, [activeTrainer]);

  const correctCount = useMemo(() => {
    let ok = 0;
    for (const d of drills) {
      if (d.options) {
        if (picked[d.id] === d.correct) ok += 1;
      } else if (checkedTyped[d.id]?.ok) {
        ok += 1;
      }
    }
    return ok;
  }, [drills, picked, checkedTyped]);

  const handleCheckTyped = (d: TrainerDrill) => {
    const val = normalizeEn(typed[d.id] || '');
    if (!val) return;
    const valid = [normalizeEn(d.correct), ...(d.accepted || []).map(normalizeEn)];
    setCheckedTyped((prev) => ({
      ...prev,
      [d.id]: { ok: valid.includes(val), expected: d.correct },
    }));
  };

  const handleResetTrainer = () => {
    const ids = new Set(drills.map((d) => d.id));
    setPicked((prev) => {
      const next = { ...prev };
      ids.forEach((id) => delete next[id]);
      return next;
    });
    setTyped((prev) => {
      const next = { ...prev };
      ids.forEach((id) => delete next[id]);
      return next;
    });
    setCheckedTyped((prev) => {
      const next = { ...prev };
      ids.forEach((id) => delete next[id]);
      return next;
    });
    if (activeTrainer === 'past_story') {
      setVerbAnswers({});
      setVerbChecked({});
    }
  };

  const handleToggleDone = async () => {
    setSavingDone(true);
    try {
      await apiFetch('/api/grammar/complete', {
        method: 'POST',
        body: JSON.stringify({ ruleId: meta.ruleId, completed: !isDone }),
      });
      onRefresh();
    } finally {
      setSavingDone(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
            <Compass className="h-3.5 w-3.5" />
            5 інтерактивних тренажерів за граматикою та фідбеком
          </p>
          <h3 className="mt-1 text-lg font-bold text-slate-50">{meta.titleUk}</h3>
          <p className="mt-0.5 text-xs text-slate-400">{meta.subtitleUk}</p>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-emerald-300 tabular-nums">
            Результат: {correctCount} / {drills.length}
          </span>
          <button
            onClick={handleResetTrainer}
            className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 text-xs text-slate-300 hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Скинути
          </button>
        </div>
      </div>

      {/* 5 Trainer Module Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-800 bg-slate-950 p-1.5">
        {TRAINER_TABS.map((t) => {
          const done = completedSet.has(t.ruleId);
          return (
            <button
              key={t.id}
              onClick={() => setActiveTrainer(t.id)}
              className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTrainer === t.id
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              {done && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300 shrink-0" />}
              {t.shortLabel}
            </button>
          );
        })}
      </div>

      {/* Quick Cheat-Sheet per Trainer */}
      {activeTrainer === 'articles' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 space-y-1">
            <p className="font-bold text-emerald-300">a / an — один із багатьох</p>
            <p className="text-slate-300">
              Злічувана однина вперше: <em>a mistake, a trial task, an honest answer</em> (голосний звук!).
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 space-y-1">
            <p className="font-bold text-emerald-300">the — саме цей конкретний</p>
            <p className="text-slate-300">
              Повторна згадка, конкретна подія або країни з States/Republic/Kingdom: <em>the revolution, the United States</em>.
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 space-y-1">
            <p className="font-bold text-emerald-300">Ø — без артикля</p>
            <p className="text-slate-300">
              Країни й міста (<em>in France, in Norway</em>), абстрактні ідеї й множина загалом (<em>Education, Grades, Stress</em>).
            </p>
          </div>
        </div>
      )}

      {activeTrainer === 'past_story' && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
              <History className="h-3.5 w-3.5" />
              Швидка перевірка 12 неправильних дієслів (введи V2 у минулому часі):
            </p>
            <button
              onClick={() => {
                const next: Record<string, string> = {};
                const chk: Record<string, boolean> = {};
                IRREGULAR_12_VERBS.forEach((v) => {
                  next[v.v1] = v.v2;
                  chk[v.v1] = true;
                });
                setVerbAnswers(next);
                setVerbChecked(chk);
              }}
              className="text-[11px] font-semibold text-emerald-400 hover:underline"
            >
              Показати всі форми V2
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
            {IRREGULAR_12_VERBS.map((v) => {
              const typedV2 = (verbAnswers[v.v1] || '').trim().toLowerCase();
              const isChecked = verbChecked[v.v1];
              const isOk = typedV2 === v.v2;
              return (
                <div
                  key={v.v1}
                  className="rounded-xl border border-slate-800 bg-slate-900 p-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-100">{v.v1}</span>
                    <span className="text-[11px] text-slate-400">{v.uk}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <input
                      value={verbAnswers[v.v1] || ''}
                      onChange={(e) => {
                        setVerbAnswers((prev) => ({ ...prev, [v.v1]: e.target.value }));
                        setVerbChecked((prev) => ({ ...prev, [v.v1]: true }));
                      }}
                      placeholder="V2..."
                      className={`w-full min-h-[32px] rounded-lg border px-2 text-xs font-semibold ${
                        !isChecked || !typedV2
                          ? 'border-slate-700 bg-slate-950 text-slate-100'
                          : isOk
                            ? 'border-emerald-600 bg-emerald-950/40 text-emerald-300'
                            : 'border-rose-700 bg-rose-950/30 text-rose-200'
                      }`}
                    />
                    <button
                      onClick={() => speakEnglishWord(`${v.v1}, ${v.v2}`, accent)}
                      className="h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-lg bg-slate-800 text-slate-300 hover:text-emerald-300"
                      aria-label={`Озвучити ${v.v1} ${v.v2}`}
                    >
                      <Volume2 className="h-3 w-3" />
                    </button>
                  </div>
                  {isChecked && typedV2 && !isOk && (
                    <p className="text-[11px] text-emerald-400 font-semibold">V2: {v.v2}</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activeTrainer === 'to_be_not' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 space-y-1">
            <p className="font-bold text-emerald-300">Перевірка «to be» (am / is / are / was / were)</p>
            <p className="text-slate-300">
              Перед прикметниками (<em>happy, sure, worried, lucky</em>) завжди став to be. Множина в минулому = <strong>were</strong> (<em>grades were cancelled</em>). Перед дієсловом дії <em>looks</em> не став <em>is</em>!
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 space-y-1">
            <p className="font-bold text-emerald-300">Перевірка «not» (щоб не перевернути зміст)</p>
            <p className="text-slate-300">
              ✗ <em>I can sure</em> → ✓ <strong>I&apos;m not sure</strong> · ✗ <em>can accept</em> → ✓ <strong>didn&apos;t meet expectations</strong> · ✗ <em>couldn&apos;t need</em> → ✓ <strong>don&apos;t need help</strong>.
            </p>
          </div>
        </div>
      )}

      {activeTrainer === 'verb_pairs' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {VERB_PAIR_CARDS.map((card) => (
            <div
              key={card.left}
              className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 space-y-1 text-xs"
            >
              <p className="font-bold text-slate-100">
                <span className="text-emerald-300">{card.left}</span>{' '}
                <span className="text-slate-500">vs</span>{' '}
                <span className="text-sky-300">{card.right}</span>
              </p>
              <p className="text-slate-300 leading-relaxed">{card.noteUk}</p>
            </div>
          ))}
        </div>
      )}

      {activeTrainer === 'prepositions' && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 text-xs text-slate-300 flex flex-wrap gap-x-4 gap-y-1.5">
          <span><strong className="text-emerald-300">depend on</strong> (залежати від)</span>
          <span><strong className="text-emerald-300">rely on</strong> (покладатися)</span>
          <span><strong className="text-emerald-300">wait for</strong> (чекати на)</span>
          <span><strong className="text-emerald-300">listen to</strong> (слухати)</span>
          <span><strong className="text-emerald-300">good at</strong> (здібний до)</span>
          <span><strong className="text-emerald-300">afraid of</strong> (боятися)</span>
          <span><strong className="text-emerald-300">work as</strong> (працювати ким)</span>
          <span><strong className="text-amber-300">enter Ø / join Ø</strong> (без прийменника!)</span>
        </div>
      )}

      {/* Interactive Drills List */}
      <div className="space-y-3">
        {drills.map((d, idx) => {
          const pickedOpt = picked[d.id];
          const typedRes = checkedTyped[d.id];
          const hasAnswer = Boolean(pickedOpt || typedRes);
          const isOk = pickedOpt ? pickedOpt === d.correct : Boolean(typedRes?.ok);

          return (
            <div
              key={d.id}
              className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-semibold text-emerald-400">
                    {idx + 1}. {d.tag}
                  </span>
                  <p className="text-xs text-slate-400 mt-0.5">{d.promptUk}</p>
                </div>
                <button
                  onClick={() => speakEnglishWord(d.spokenSentenceEn, accent)}
                  className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg bg-slate-800 text-slate-300 hover:text-emerald-300 shrink-0"
                  aria-label="Озвучити правильне речення"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                </button>
              </div>

              <p className="text-sm font-semibold text-slate-100">{d.sentenceEn}</p>

              {d.options ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {d.options.map((opt) => {
                    const selected = pickedOpt === opt;
                    const style = !pickedOpt
                      ? 'border-slate-700 hover:bg-slate-800 text-slate-200'
                      : opt === d.correct
                        ? 'border-emerald-600 bg-emerald-950/50 text-emerald-200'
                        : selected
                          ? 'border-rose-500 bg-rose-950/50 text-rose-200'
                          : 'border-slate-800 text-slate-500 opacity-60';
                    return (
                      <button
                        key={opt}
                        onClick={() => setPicked((prev) => ({ ...prev, [d.id]: opt }))}
                        className={`min-h-[40px] rounded-xl border px-3.5 py-2 text-left text-xs font-semibold transition-colors ${style}`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    value={typed[d.id] || ''}
                    onChange={(e) => setTyped((prev) => ({ ...prev, [d.id]: e.target.value }))}
                    placeholder="Введи виправлене речення англійською..."
                    className="flex-1 min-h-[40px] rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100"
                  />
                  <button
                    onClick={() => handleCheckTyped(d)}
                    className="min-h-[40px] rounded-xl bg-slate-100 px-4 text-xs font-semibold text-slate-900 hover:bg-slate-200 whitespace-nowrap"
                  >
                    Перевірити
                  </button>
                </div>
              )}

              {hasAnswer && (
                <div
                  className={`rounded-lg border p-3 text-xs space-y-1 ${
                    isOk
                      ? 'border-emerald-900 bg-emerald-950/30 text-emerald-200'
                      : 'border-rose-900 bg-rose-950/30 text-rose-200'
                  }`}
                >
                  <p className="font-bold">
                    {isOk ? '✓ Точно! ' : `✗ Правильний варіант: ${d.correct}`}
                  </p>
                  <p>{d.explanationUk}</p>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <button
        onClick={handleToggleDone}
        disabled={savingDone}
        className={`w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl px-5 text-xs sm:text-sm font-semibold transition-colors ${
          isDone
            ? 'border border-emerald-700 bg-emerald-950/40 text-emerald-300'
            : 'bg-emerald-700 text-white hover:bg-emerald-600'
        }`}
      >
        <FileCheck2 className="h-4 w-4" />
        {savingDone
          ? 'Збереження...'
          : isDone
            ? 'Цей тренажер пройдено ✓ (натисни, щоб зняти відмітку)'
            : 'Позначити тренажер пройденим (зарахувати англійську сьогодні)'}
      </button>
    </section>
  );
};
