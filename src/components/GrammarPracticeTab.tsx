import React, { useMemo, useState } from 'react';
import { apiFetch, speakEnglishWord } from '../lib/api.ts';
import {
  DETAILED_GRAMMAR_RULES,
  matchGrammarRulesForTutorFeedback,
} from '../data/grammarData.ts';
import type {
  GrammarCategory,
  GrammarExerciseItem,
  TutorFeedbackItem,
} from '../types/app.ts';
import {
  SpecializedGrammarTrainers,
  type SpecializedTrainerId,
} from './SpecializedGrammarTrainers.tsx';
import {
  BookOpenCheck,
  CheckCircle2,
  Code2,
  Lightbulb,
  Plus,
  Search,
  Sparkles,
  Volume2,
} from 'lucide-react';

interface GrammarPracticeTabProps {
  accent: 'US' | 'UK';
  completedRuleIds: string[];
  tutorHistory: TutorFeedbackItem[];
  onRefresh: () => void;
  onOpenDeveloperWindow: () => void;
}

type CategoryFilter = 'all' | 'feedback' | GrammarCategory;

const FILTER_OPTIONS: Array<{ id: CategoryFilter; label: string }> = [
  { id: 'all', label: 'Усі правила (22)' },
  { id: 'feedback', label: 'За фідбеком репетитора' },
  { id: 'Базова точність', label: 'Базова точність' },
  { id: 'Дієслова й часи', label: 'Дієслова й часи' },
  { id: 'Питання й структура', label: 'Питання й структура' },
  { id: 'Артиклі й іменники', label: 'Артиклі й іменники' },
  { id: 'Прийменники й лексика B2→C1', label: 'Прийменники й лексика B2→C1' },
];

function normalizeEnglishAnswer(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/[.?!]+$/, '')
    .replace(/\s+/g, ' ');
}

export const GrammarPracticeTab: React.FC<GrammarPracticeTabProps> = ({
  accent,
  completedRuleIds,
  tutorHistory,
  onRefresh,
  onOpenDeveloperWindow,
}) => {
  const [viewMode, setViewMode] = useState<'trainers' | 'rules'>('trainers');
  const [trainerTab, setTrainerTab] = useState<SpecializedTrainerId>('articles');
  const [filter, setFilter] = useState<CategoryFilter>('all');
  const [search, setSearch] = useState('');
  const [selectedRuleId, setSelectedRuleId] = useState<string>(DETAILED_GRAMMAR_RULES[0].id);

  // Interactive drill state
  const [mcqPicked, setMcqPicked] = useState<Record<string, string>>({});
  const [fixInputs, setFixInputs] = useState<Record<string, string>>({});
  const [fixChecked, setFixChecked] = useState<Record<string, { ok: boolean; expected: string }>>({});
  const [completing, setCompleting] = useState(false);

  // Quick proposal form
  const [proposeOpen, setProposeOpen] = useState(false);
  const [proposeTitle, setProposeTitle] = useState('');
  const [proposeDetails, setProposeDetails] = useState('');
  const [proposeSaving, setProposeSaving] = useState(false);
  const [proposeNotice, setProposeNotice] = useState<string | null>(null);

  const feedbackMatchedRules = useMemo(
    () => matchGrammarRulesForTutorFeedback(tutorHistory),
    [tutorHistory]
  );
  const feedbackMatchedIdSet = useMemo(
    () => new Set(feedbackMatchedRules.map((r) => r.id)),
    [feedbackMatchedRules]
  );

  const tutorRulesList = useMemo(() => {
    const out: Array<{
      titleUk: string;
      wrongEn: string;
      betterEn: string;
      ruleUk: string;
      drillEn: string;
      date: string;
    }> = [];
    for (const fb of tutorHistory.slice(0, 5)) {
      for (const r of fb.rulesJson || []) {
        out.push({ ...r, date: fb.date });
      }
    }
    return out;
  }, [tutorHistory]);

  const filteredRules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return DETAILED_GRAMMAR_RULES.filter((r) => {
      if (filter === 'feedback') {
        if (feedbackMatchedIdSet.size > 0 && !feedbackMatchedIdSet.has(r.id)) return false;
      } else if (filter !== 'all' && r.category !== filter) {
        return false;
      }
      if (!q) return true;
      return (
        r.titleUk.toLowerCase().includes(q) ||
        r.ruleSummaryUk.toLowerCase().includes(q) ||
        r.lifehackUk.toLowerCase().includes(q) ||
        r.shortFormulaEn.toLowerCase().includes(q)
      );
    });
  }, [filter, search, feedbackMatchedIdSet]);

  const activeRule = useMemo(() => {
    return (
      filteredRules.find((r) => r.id === selectedRuleId) ||
      filteredRules[0] ||
      DETAILED_GRAMMAR_RULES[0]
    );
  }, [filteredRules, selectedRuleId]);

  const completedSet = useMemo(() => new Set(completedRuleIds), [completedRuleIds]);
  const isRuleDone = completedSet.has(activeRule.id);

  const handleToggleRuleComplete = async () => {
    setCompleting(true);
    try {
      await apiFetch('/api/grammar/complete', {
        method: 'POST',
        body: JSON.stringify({ ruleId: activeRule.id, completed: !isRuleDone }),
      });
      onRefresh();
    } finally {
      setCompleting(false);
    }
  };

  const handleCheckFixExercise = (ex: GrammarExerciseItem) => {
    const userVal = normalizeEnglishAnswer(fixInputs[ex.id] || '');
    if (!userVal) return;
    const accepted = [
      normalizeEnglishAnswer(ex.correctAnswer),
      ...(ex.acceptedAnswers || []).map(normalizeEnglishAnswer),
    ];
    const ok = accepted.includes(userVal);
    setFixChecked((prev) => ({
      ...prev,
      [ex.id]: { ok, expected: ex.correctAnswer },
    }));
  };

  const handleProposeToDeveloper = async (e?: React.FormEvent, presetTitle?: string, presetDetails?: string) => {
    if (e) e.preventDefault();
    const title = (presetTitle ?? proposeTitle).trim();
    if (!title) return;
    setProposeSaving(true);
    setProposeNotice(null);
    try {
      await apiFetch('/api/developer/proposals', {
        method: 'POST',
        body: JSON.stringify({
          title,
          category: 'Граматика',
          details: (presetDetails ?? proposeDetails).trim() || undefined,
          source: 'grammar_tab',
        }),
      });
      setProposeNotice(`Записано в базу розробника: «${title}»`);
      if (!presetTitle) {
        setProposeTitle('');
        setProposeDetails('');
        setProposeOpen(false);
      }
    } catch (err: unknown) {
      setProposeNotice(err instanceof Error ? err.message : 'Помилка збереження');
    } finally {
      setProposeSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Summary & Action Toolbar */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-50">
              Детальна граматика, лайфхаки й практика (A2→C1)
            </h2>
            <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
              Опрацьовано {completedRuleIds.length} з {DETAILED_GRAMMAR_RULES.length} правил · Пов’язано з фідбеком:{' '}
              {feedbackMatchedRules.length}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setProposeOpen((v) => !v)}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-600/70 px-3.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-950/40 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Запропонувати блок розробнику
            </button>
            <button
              onClick={onOpenDeveloperWindow}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              <Code2 className="h-3.5 w-3.5 text-emerald-400" />
              Вікно розробника
            </button>
          </div>
        </div>

        {proposeOpen && (
          <form
            onSubmit={(e) => void handleProposeToDeveloper(e)}
            className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2.5"
          >
            <p className="text-xs font-semibold text-slate-200">
              Записати у базу, який новий граматичний блок або тренажер треба створити розробнику:
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                value={proposeTitle}
                onChange={(e) => setProposeTitle(e.target.value)}
                placeholder="Наприклад: Тренажер артиклів у географічних назвах..."
                className="flex-1 min-h-[40px] rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100"
              />
              <input
                value={proposeDetails}
                onChange={(e) => setProposeDetails(e.target.value)}
                placeholder="Короткий коментар (необов’язково)"
                className="sm:w-64 min-h-[40px] rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-slate-200"
              />
              <button
                type="submit"
                disabled={proposeSaving || !proposeTitle.trim()}
                className="min-h-[40px] rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-60 whitespace-nowrap"
              >
                {proposeSaving ? 'Запис...' : 'Записати в базу'}
              </button>
            </div>
          </form>
        )}

        {proposeNotice && (
          <p className="rounded-xl border border-emerald-900 bg-emerald-950/40 px-3.5 py-2 text-xs font-semibold text-emerald-300">
            {proposeNotice}
          </p>
        )}

        {/* Mode Switcher: 5 Specialized Trainers vs 22 Detailed Rules */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setViewMode('trainers')}
              className={`min-h-[38px] rounded-xl px-4 text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'trainers'
                  ? 'bg-emerald-700 text-white'
                  : 'bg-slate-800 text-slate-300 hover:text-slate-100'
              }`}
            >
              5 спеціалізованих тренажерів (Артиклі · Past · to be · Пари · Прийменники)
            </button>
            <button
              onClick={() => setViewMode('rules')}
              className={`min-h-[38px] rounded-xl px-4 text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'rules'
                  ? 'bg-emerald-700 text-white'
                  : 'bg-slate-800 text-slate-300 hover:text-slate-100'
              }`}
            >
              Усі {DETAILED_GRAMMAR_RULES.length} детальних правил і лайфхаків
            </button>
          </div>
        </div>

        {viewMode === 'rules' && (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pt-2 border-t border-slate-800">
            <div className="flex flex-wrap gap-1.5">
              {FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => setFilter(opt.id)}
                  className={`min-h-[34px] rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                    filter === opt.id
                      ? 'bg-emerald-700 text-white'
                      : 'bg-slate-800 text-slate-300 hover:text-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relative sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Пошук правила або лайфхаку..."
                className="min-h-[38px] w-full rounded-xl border border-slate-700 bg-slate-950 pl-8 pr-3 text-xs text-slate-100"
              />
            </div>
          </div>
        )}
      </div>

      {viewMode === 'trainers' && (
        <SpecializedGrammarTrainers
          accent={accent}
          completedRuleIds={completedRuleIds}
          onRefresh={onRefresh}
          initialTrainer={trainerTab}
          key={trainerTab}
        />
      )}

      {/* Tutor Feedback Rules Strip */}
      {tutorRulesList.length > 0 && (
        <section className="rounded-2xl border border-emerald-900/60 bg-emerald-950/20 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-400" />
              <h3 className="text-sm font-bold text-emerald-200">
                Правила з твого останнього фідбеку репетитора ({tutorRulesList.length})
              </h3>
            </div>
            <span className="text-xs text-slate-400">Автоматично оновлюється при додаванні фідбеку</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {tutorRulesList.slice(0, 6).map((tr, i) => (
              <div
                key={i}
                className="rounded-xl border border-slate-800 bg-slate-900/90 p-3.5 space-y-1.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-bold text-slate-100">{tr.titleUk}</p>
                  <span className="text-[11px] text-slate-500 shrink-0 tabular-nums">{tr.date}</span>
                </div>
                {tr.wrongEn && tr.wrongEn !== '—' && (
                  <p>
                    <span className="text-rose-300">✗ {tr.wrongEn}</span>{' '}
                    <span className="text-slate-500">→</span>{' '}
                    <span className="font-semibold text-emerald-400">✓ {tr.betterEn}</span>
                  </p>
                )}
                {tr.ruleUk && <p className="text-slate-300 leading-relaxed">{tr.ruleUk}</p>}
                {tr.drillEn && (
                  <p className="text-slate-400">
                    <strong className="text-slate-200">Drill:</strong> {tr.drillEn}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Main 2-Column Grammar Detail & Practice View */}
      {viewMode === 'rules' && (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Rule List */}
        <aside className="lg:col-span-4 rounded-2xl border border-slate-800 bg-slate-900 p-3.5 space-y-1.5 max-h-[760px] overflow-y-auto">
          {filteredRules.length === 0 ? (
            <p className="p-4 text-xs text-slate-400 text-center">
              За цим запитом правил не знайдено.
            </p>
          ) : (
            filteredRules.map((rule) => {
              const selected = activeRule.id === rule.id;
              const done = completedSet.has(rule.id);
              const fromFb = feedbackMatchedIdSet.has(rule.id);
              return (
                <button
                  key={rule.id}
                  onClick={() => setSelectedRuleId(rule.id)}
                  className={`w-full rounded-xl border p-3 text-left transition-colors ${
                    selected
                      ? 'border-emerald-500 bg-emerald-950/35'
                      : 'border-slate-800/80 hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-400">
                      {rule.level} · {rule.category}
                      {fromFb ? ' · з фідбеку' : ''}
                    </span>
                    {done && <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />}
                  </div>
                  <p className="mt-1 text-xs sm:text-sm font-semibold text-slate-100 leading-snug">
                    {rule.titleUk}
                  </p>
                </button>
              );
            })
          )}
        </aside>

        {/* Active Rule Deep Dive + Lifehacks + Interactive Practice */}
        <section className="lg:col-span-8 rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs text-emerald-400 font-medium">
                {activeRule.level} · {activeRule.category}
                {feedbackMatchedIdSet.has(activeRule.id) ? ' · актуально за фідбеком репетитора' : ''}
              </p>
              <h3 className="mt-1 text-xl font-bold text-slate-50 leading-snug">
                {activeRule.titleUk}
              </h3>
              <p className="mt-2 font-mono text-xs sm:text-sm text-emerald-300 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 inline-block">
                {activeRule.shortFormulaEn}
              </p>
            </div>

            <button
              onClick={() =>
                void handleProposeToDeveloper(
                  undefined,
                  `Поглиблений тренажер: ${activeRule.titleUk}`,
                  `Створити додатковий блок вправ для правила "${activeRule.titleUk}"`
                )
              }
              className="min-h-[36px] rounded-xl border border-slate-700 px-3 text-xs font-medium text-slate-300 hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              + Блок у базу розробника
            </button>
          </div>

          {/* Core Rule + Why Hard + Lifehack */}
          <div className="space-y-3">
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-1.5">
              <p className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <BookOpenCheck className="h-4 w-4 text-emerald-400" />
                Суть правила
              </p>
              <p className="text-sm text-slate-200 leading-relaxed">{activeRule.ruleSummaryUk}</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-1.5">
                <p className="text-xs font-bold text-amber-300">Чому це складно українцям</p>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {activeRule.whyHardForUkrainiansUk}
                </p>
              </div>

              <div className="rounded-xl border border-emerald-900/60 bg-emerald-950/20 p-4 space-y-1.5">
                <p className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                  <Lightbulb className="h-4 w-4 text-emerald-400" />
                  Лайфхак, як запам’ятати
                </p>
                <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                  {activeRule.lifehackUk}
                </p>
              </div>
            </div>

            {activeRule.speakingTipUk && (
              <p className="text-xs text-slate-300 bg-slate-950/40 rounded-xl border border-slate-800 px-4 py-3">
                <strong className="text-slate-100">Порада для мовлення:</strong>{' '}
                {activeRule.speakingTipUk}
              </p>
            )}
          </div>

          {/* Wrong vs Right Table */}
          {activeRule.wrongRightPairs.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-300">Типові помилки (Wrong vs Right)</p>
              <div className="overflow-x-auto rounded-xl border border-slate-800">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-950 text-slate-400 text-xs">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Неправильно (✗)</th>
                      <th className="px-4 py-2.5 font-semibold">Правильно (✓)</th>
                      <th className="px-3 py-2.5 font-semibold text-right">Озвучка</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {activeRule.wrongRightPairs.map((pair, idx) => (
                      <tr key={idx} className="bg-slate-900/50">
                        <td className="px-4 py-2.5 text-rose-300">{pair.wrong}</td>
                        <td className="px-4 py-2.5">
                          <span className="font-semibold text-emerald-300">{pair.right}</span>
                          {pair.noteUk && (
                            <span className="block text-[11px] text-slate-400 mt-0.5">
                              {pair.noteUk}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <button
                            onClick={() => speakEnglishWord(pair.right.split('/')[0].trim(), accent)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700"
                            aria-label={`Озвучити ${pair.right}`}
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Optional Reference Table (Irregular verbs / Pronouns / Prepositions) */}
          {activeRule.referenceTable && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-300">
                {activeRule.referenceTable.titleUk}
              </p>
              <div className="overflow-x-auto rounded-xl border border-slate-800">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-950 text-slate-400 text-xs">
                    <tr>
                      {activeRule.referenceTable.headers.map((h, i) => (
                        <th key={i} className="px-4 py-2.5 font-semibold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {activeRule.referenceTable.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="bg-slate-900/40">
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className={`px-4 py-2 ${
                              cIdx === 0
                                ? 'font-semibold text-slate-100'
                                : cIdx === 1
                                  ? 'text-emerald-300 font-medium'
                                  : 'text-slate-300'
                            }`}
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Interactive Practice Exercises */}
          <div className="space-y-3 pt-3 border-t border-slate-800">
            <h4 className="text-sm font-bold text-slate-100">
              Інтерактивна практика до правила ({activeRule.exercises.length})
            </h4>

            {activeRule.exercises.map((ex, idx) => {
              if (ex.type === 'mcq' && ex.options) {
                const picked = mcqPicked[ex.id];
                const ok = picked === ex.correctAnswer;
                return (
                  <div
                    key={ex.id}
                    className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 space-y-3"
                  >
                    <p className="text-xs text-slate-400">
                      Вправа {idx + 1} · {ex.promptUk}
                    </p>
                    <p className="text-sm font-semibold text-slate-100">{ex.questionEn}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {ex.options.map((opt) => {
                        const isSelected = picked === opt;
                        const style = !picked
                          ? 'border-slate-700 hover:bg-slate-800 text-slate-200'
                          : opt === ex.correctAnswer
                            ? 'border-emerald-600 bg-emerald-950/50 text-emerald-200'
                            : isSelected
                              ? 'border-rose-500 bg-rose-950/50 text-rose-200'
                              : 'border-slate-800 text-slate-400 opacity-60';
                        return (
                          <button
                            key={opt}
                            onClick={() => setMcqPicked((p) => ({ ...p, [ex.id]: opt }))}
                            className={`min-h-[42px] rounded-xl border px-3.5 py-2 text-left text-xs font-semibold transition-colors ${style}`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {picked && (
                      <p className={`text-xs leading-relaxed ${ok ? 'text-emerald-400' : 'text-rose-300'}`}>
                        {ok ? '✓ Правильно! ' : `✗ Правильна відповідь: ${ex.correctAnswer}. `}
                        {ex.explanationUk}
                      </p>
                    )}
                  </div>
                );
              }

              // Fix sentence typing drill
              const res = fixChecked[ex.id];
              return (
                <div
                  key={ex.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 space-y-3"
                >
                  <p className="text-xs text-slate-400">
                    Вправа {idx + 1} · {ex.promptUk}
                  </p>
                  <p className="text-sm font-semibold text-amber-200">{ex.questionEn}</p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      value={fixInputs[ex.id] || ''}
                      onChange={(e) =>
                        setFixInputs((prev) => ({ ...prev, [ex.id]: e.target.value }))
                      }
                      placeholder="Введи виправлене речення англійською..."
                      className="flex-1 min-h-[42px] rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-sm text-slate-100"
                    />
                    <button
                      onClick={() => handleCheckFixExercise(ex)}
                      className="min-h-[42px] rounded-xl bg-slate-100 px-4 text-xs font-semibold text-slate-900 hover:bg-slate-200 whitespace-nowrap"
                    >
                      Перевірити
                    </button>
                  </div>
                  {res && (
                    <div
                      className={`rounded-lg border p-3 text-xs space-y-1 ${
                        res.ok
                          ? 'border-emerald-900 bg-emerald-950/30 text-emerald-200'
                          : 'border-rose-900 bg-rose-950/30 text-rose-200'
                      }`}
                    >
                      <p className="font-bold">
                        {res.ok ? '✓ Точно виправлено!' : `✗ Еталон: ${res.expected}`}
                      </p>
                      <p>{ex.explanationUk}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <button
            onClick={handleToggleRuleComplete}
            disabled={completing}
            className={`w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-colors ${
              isRuleDone
                ? 'border border-emerald-700 bg-emerald-950/40 text-emerald-300 hover:bg-emerald-950/70'
                : 'bg-emerald-700 text-white hover:bg-emerald-600'
            }`}
          >
            <CheckCircle2 className="h-4 w-4" />
            {completing
              ? 'Збереження...'
              : isRuleDone
                ? 'Правило опрацьовано ✓ (натисни, щоб зняти відмітку)'
                : 'Позначити правило вивченим (зарахувати англійську сьогодні)'}
          </button>
        </section>
      </div>
      )}
    </div>
  );
};
