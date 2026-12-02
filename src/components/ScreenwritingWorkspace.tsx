import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import type {
  DashboardResponse,
  ScreenplayAnalysisNoteItem,
  ScreenwritingDayRecord,
  StoryIdeaItem,
} from '../types/app.ts';
import {
  type RecommendedFilmItem,
  UNIVERSAL_SCREENPLAY_QUESTIONS,
} from '../data/curriculumData.ts';
import { QuickNoteModal, QuickTaskModal } from './QuickAddModals.tsx';
import screenwritingDeskImg from '../assets/images/screenwriting_desk_scene_1796024926844.jpg';
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardList,
  Edit3,
  Feather,
  FileText,
  Film,
  Lightbulb,
  PenLine,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';

interface ScreenwritingWorkspaceProps {
  dashboard: DashboardResponse;
  onBack?: () => void;
  onRefresh: () => void;
}

interface ScreenwritingResponse {
  recommendedFilms: RecommendedFilmItem[];
  watchedFilms: string[];
  analysisNotes: ScreenplayAnalysisNoteItem[];
  storyIdeas: StoryIdeaItem[];
  todayChecklist: {
    date: string;
    didWriteToday: boolean;
    analyzedAndRead: boolean;
    pagesWritten: number;
    scriptDone: boolean;
  };
}

interface DailyBlocksResponse {
  today: string;
  current: ScreenwritingDayRecord;
  previousDayPlan: { date: string; text: string } | null;
  history: ScreenwritingDayRecord[];
}

const IDEA_STATUSES = ['нова', 'в розробці', 'синопсис', 'у сценарії'];

export const ScreenwritingWorkspace: React.FC<ScreenwritingWorkspaceProps> = ({
  dashboard,
  onBack,
  onRefresh,
}) => {
  const [activeTab, setActiveTab] = useState<'three_windows' | 'daily_analysis' | 'my_ideas'>('three_windows');
  const [data, setData] = useState<ScreenwritingResponse | null>(null);

  // 3 Main Windows State (all fields optional)
  const [analysisText, setAnalysisText] = useState('');
  const [resultText, setResultText] = useState('');
  const [nextDayPlanText, setNextDayPlanText] = useState('');
  const [previousDayPlan, setPreviousDayPlan] = useState<{ date: string; text: string } | null>(null);
  const [dailyHistory, setDailyHistory] = useState<ScreenwritingDayRecord[]>([]);
  const [savingWindows, setSavingWindows] = useState(false);
  const [windowsFeedback, setWindowsFeedback] = useState<string | null>(null);

  // Daily Checklist (Read, Analyze, Write >= 5 pages)
  const [analyzedAndRead, setAnalyzedAndRead] = useState(false);
  const [didWriteToday, setDidWriteToday] = useState(false);
  const [pagesWritten, setPagesWritten] = useState<number>(5);
  const [checklistSaving, setChecklistSaving] = useState(false);
  const [checklistFeedback, setChecklistFeedback] = useState<string | null>(null);

  // Film Analysis Form (user writes any film title & answers identical universal questions)
  const [filmTitle, setFilmTitle] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [keyTakeaway, setKeyTakeaway] = useState('');
  const [savingAnalysis, setSavingAnalysis] = useState(false);
  const [analysisFeedback, setAnalysisFeedback] = useState<string | null>(null);

  // Watched films toggle
  const [watchingFilm, setWatchingFilm] = useState<string | null>(null);
  const [showWatchedList, setShowWatchedList] = useState(false);

  // Story Ideas ("Мої ідеї") CRUD
  const [ideaTitle, setIdeaTitle] = useState('');
  const [ideaShortPlot, setIdeaShortPlot] = useState('');
  const [ideaGenre, setIdeaGenre] = useState('');
  const [ideaNotes, setIdeaNotes] = useState('');
  const [ideaStatus, setIdeaStatus] = useState('нова');
  const [editingIdeaId, setEditingIdeaId] = useState<number | null>(null);
  const [savingIdea, setSavingIdea] = useState(false);
  const [ideaFeedback, setIdeaFeedback] = useState<string | null>(null);

  // Quick Modals
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [showNoteModal, setShowNoteModal] = useState(false);

  const loadData = async () => {
    const [res, blocks] = await Promise.all([
      apiFetch<ScreenwritingResponse>('/api/screenwriting'),
      apiFetch<DailyBlocksResponse>('/api/screenwriting/daily-blocks'),
    ]);
    setData(res);
    if (res.todayChecklist) {
      setAnalyzedAndRead(res.todayChecklist.analyzedAndRead);
      setDidWriteToday(res.todayChecklist.didWriteToday);
      setPagesWritten(res.todayChecklist.pagesWritten || 5);
    }
    setAnalysisText(blocks.current?.analysis || '');
    setResultText(blocks.current?.result || '');
    setNextDayPlanText(blocks.current?.nextDayPlan || '');
    setPreviousDayPlan(blocks.previousDayPlan || null);
    setDailyHistory(blocks.history || []);
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleSaveThreeWindows = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSavingWindows(true);
    setWindowsFeedback(null);
    try {
      await apiFetch('/api/screenwriting/daily-blocks', {
        method: 'POST',
        body: JSON.stringify({
          date: dashboard.today,
          analysis: analysisText,
          result: resultText,
          nextDayPlan: nextDayPlanText,
        }),
      });
      setWindowsFeedback('Записи збережено ✓ План на наступний день автоматично з’явиться завтра.');
      await loadData();
      onRefresh();
    } catch (err: unknown) {
      setWindowsFeedback(err instanceof Error ? err.message : 'Помилка збереження');
    } finally {
      setSavingWindows(false);
    }
  };

  if (!data) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center text-sm text-slate-400">
        Завантаження простору сценаристики...
      </div>
    );
  }

  const handleSaveDailyChecklist = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setChecklistSaving(true);
    setChecklistFeedback(null);
    try {
      const done = analyzedAndRead && didWriteToday && Number(pagesWritten) >= 5;
      await apiFetch('/api/screenwriting/daily-check', {
        method: 'POST',
        body: JSON.stringify({
          analyzedAndRead,
          didWriteToday,
          pagesWritten: Number(pagesWritten) || 0,
          done,
        }),
      });
      setChecklistFeedback(
        done
          ? 'Чекліст збережено: прочитала, проаналізувала і написала 5+ сторінок — день зараховано!'
          : 'Прогрес за сьогодні збережено. Для повного зарахування дня потрібно прочитати, проаналізувати й написати мінімум 5 сторінок.'
      );
      await loadData();
      onRefresh();
    } catch (err: unknown) {
      setChecklistFeedback(err instanceof Error ? err.message : 'Помилка збереження чекліста');
    } finally {
      setChecklistSaving(false);
    }
  };

  const handleSaveAnalysis = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanFilm = filmTitle.trim();
    const hasAnyAnswer = Object.values(answers).some((v) => String(v || '').trim().length > 0);
    if (!cleanFilm || (!hasAnyAnswer && !keyTakeaway.trim())) {
      setAnalysisFeedback('Вкажіть назву фільму та заповніть хоча б одну відповідь або інсайт.');
      return;
    }

    setSavingAnalysis(true);
    setAnalysisFeedback(null);
    try {
      const observations = UNIVERSAL_SCREENPLAY_QUESTIONS.map((q) => {
        const val = (answers[q.key] || '').trim();
        return val ? `${q.labelUk}\n${val}` : '';
      })
        .filter(Boolean)
        .join('\n\n');

      await apiFetch('/api/screenwriting/analysis-note', {
        method: 'POST',
        body: JSON.stringify({
          date: dashboard.today,
          filmTitle: cleanFilm,
          answersJson: answers,
          observations,
          keyTakeaway: keyTakeaway.trim() || null,
          pagesWritten: Number(pagesWritten) || 0,
          didWriteToday,
          analyzedAndRead: true,
        }),
      });

      setFilmTitle('');
      setAnswers({});
      setKeyTakeaway('');
      setAnalysisFeedback('Твій розбір і інсайти до фільму збережено!');
      await loadData();
      onRefresh();
    } catch (err: unknown) {
      setAnalysisFeedback(err instanceof Error ? err.message : 'Помилка збереження розбору');
    } finally {
      setSavingAnalysis(false);
    }
  };

  const handleDeleteAnalysis = async (id: number) => {
    await apiFetch(`/api/screenwriting/analysis-note/${id}`, { method: 'DELETE' });
    await loadData();
    onRefresh();
  };

  const handleMarkFilmWatched = async (film: RecommendedFilmItem) => {
    setWatchingFilm(film.id);
    try {
      const res = await apiFetch<{ watchedFilms: string[]; recommendedFilms: RecommendedFilmItem[] }>(
        '/api/screenwriting/watch-film',
        {
          method: 'POST',
          body: JSON.stringify({ filmTitle: film.title }),
        }
      );
      setData((prev) =>
        prev
          ? {
              ...prev,
              watchedFilms: res.watchedFilms,
              recommendedFilms: res.recommendedFilms,
            }
          : prev
      );
      setFilmTitle(film.title);
      setAnalysisFeedback(
        `«${film.title}» позначено як переглянутий — додано новий фільм у список праворуч, а назву підставлено у форму розбору.`
      );
    } finally {
      setWatchingFilm(null);
    }
  };

  const handleSaveIdea = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ideaTitle.trim() || !ideaShortPlot.trim()) {
      setIdeaFeedback('Вкажи назву ідеї та короткий сюжет.');
      return;
    }
    setSavingIdea(true);
    setIdeaFeedback(null);
    try {
      if (editingIdeaId !== null) {
        await apiFetch(`/api/story-ideas/${editingIdeaId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: ideaTitle.trim(),
            shortPlot: ideaShortPlot.trim(),
            genreOrFormat: ideaGenre.trim() || null,
            notes: ideaNotes.trim() || null,
            status: ideaStatus,
          }),
        });
        setIdeaFeedback('Ідею оновлено!');
      } else {
        await apiFetch('/api/story-ideas', {
          method: 'POST',
          body: JSON.stringify({
            title: ideaTitle.trim(),
            shortPlot: ideaShortPlot.trim(),
            genreOrFormat: ideaGenre.trim() || null,
            notes: ideaNotes.trim() || null,
            status: ideaStatus,
          }),
        });
        setIdeaFeedback('Нову ідею додано до твого банку сюжетів!');
      }
      setEditingIdeaId(null);
      setIdeaTitle('');
      setIdeaShortPlot('');
      setIdeaGenre('');
      setIdeaNotes('');
      setIdeaStatus('нова');
      await loadData();
    } catch (err: unknown) {
      setIdeaFeedback(err instanceof Error ? err.message : 'Не вдалося зберегти ідею');
    } finally {
      setSavingIdea(false);
    }
  };

  const handleStartEditIdea = (idea: StoryIdeaItem) => {
    setEditingIdeaId(idea.id);
    setIdeaTitle(idea.title);
    setIdeaShortPlot(idea.shortPlot);
    setIdeaGenre(idea.genreOrFormat || '');
    setIdeaNotes(idea.notes || '');
    setIdeaStatus(idea.status || 'нова');
    setIdeaFeedback(null);
  };

  const handleUpdateIdeaStatus = async (ideaId: number, status: string) => {
    await apiFetch(`/api/story-ideas/${ideaId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await loadData();
  };

  const handleDeleteIdea = async (ideaId: number) => {
    await apiFetch(`/api/story-ideas/${ideaId}`, { method: 'DELETE' });
    if (editingIdeaId === ideaId) {
      setEditingIdeaId(null);
      setIdeaTitle('');
      setIdeaShortPlot('');
      setIdeaGenre('');
      setIdeaNotes('');
    }
    await loadData();
  };

  const pagesReady = Number(pagesWritten) >= 5;

  return (
    <div className="space-y-5">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              onClick={onBack}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-800 bg-slate-900 text-slate-200 hover:bg-slate-800"
              aria-label="Назад"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-50">Сценаристика</h1>
            <p className="text-xs text-slate-400">
              Аналіз інших сценаріїв · Що фактично написав · Плани на наступний день
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowTaskModal(true)}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-600 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Додати завдання
          </button>
          <button
            onClick={() => setShowNoteModal(true)}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <FileText className="h-4 w-4" />
            Нотатка
          </button>
        </div>
      </div>

      {/* Mode Tabs at Top */}
      <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-800 bg-slate-900 p-1.5">
        <button
          onClick={() => setActiveTab('three_windows')}
          className={`min-h-[42px] inline-flex items-center gap-2 rounded-xl px-4 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'three_windows'
              ? 'bg-emerald-700 text-white'
              : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          <PenLine className="h-4 w-4" />
          Щоденна робота (3 вікна)
        </button>
        <button
          onClick={() => setActiveTab('daily_analysis')}
          className={`min-h-[42px] inline-flex items-center gap-2 rounded-xl px-4 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'daily_analysis'
              ? 'bg-emerald-700 text-white'
              : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Film className="h-4 w-4" />
          Розбір фільмів ({data.analysisNotes.length})
        </button>
        <button
          onClick={() => setActiveTab('my_ideas')}
          className={`min-h-[42px] inline-flex items-center gap-2 rounded-xl px-4 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'my_ideas'
              ? 'bg-emerald-700 text-white'
              : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Lightbulb className="h-4 w-4" />
          Мої ідеї ({data.storyIdeas.length})
        </button>
      </div>

      {/* TAB 0: 3 WINDOWS + PREVIOUS-DAY PLAN CARRYOVER */}
      {activeTab === 'three_windows' && (
        <div className="space-y-5">
          {/* Previous Day Plan Carryover Reminder */}
          {previousDayPlan && (
            <div className="rounded-2xl border border-amber-800/60 bg-amber-950/25 p-4 sm:p-5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                  <CalendarDays className="h-4 w-4" />
                  План із попереднього дня ({previousDayPlan.date})
                </div>
                <span className="text-[11px] text-amber-200/80">Автоматично перенесено</span>
              </div>
              <p className="text-sm text-amber-100 whitespace-pre-wrap leading-relaxed">
                {previousDayPlan.text}
              </p>
            </div>
          )}

          <form onSubmit={handleSaveThreeWindows} className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Window 1: Аналіз інших сценаріїв */}
              <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5 space-y-3 flex flex-col">
                <div className="flex items-center gap-2">
                  <Film className="h-4 w-4 text-emerald-400 shrink-0" />
                  <h2 className="text-sm sm:text-base font-bold text-slate-100">
                    1. Аналіз інших сценаріїв
                  </h2>
                </div>
                <p className="text-xs text-slate-400">
                  Нотатки про структуру, діалоги, темп чи прийоми з прочитаного (необов’язково).
                </p>
                <textarea
                  rows={7}
                  value={analysisText}
                  onChange={(e) => setAnalysisText(e.target.value)}
                  placeholder="Що сподобалося або спрацювало у чужому сценарії..."
                  className="w-full flex-1 rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </section>

              {/* Window 2: Що фактично написав */}
              <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5 space-y-3 flex flex-col">
                <div className="flex items-center gap-2">
                  <PenLine className="h-4 w-4 text-emerald-400 shrink-0" />
                  <h2 className="text-sm sm:text-base font-bold text-slate-100">
                    2. Що фактично написав
                  </h2>
                </div>
                <p className="text-xs text-slate-400">
                  {previousDayPlan
                    ? 'Звірся з вчорашнім планом вище та зафіксуй зроблене за сьогодні (необов’язково).'
                    : 'Які сцени, сторінки чи правки ти написав сьогодні (необов’язково).'}
                </p>
                <textarea
                  rows={7}
                  value={resultText}
                  onChange={(e) => setResultText(e.target.value)}
                  placeholder="Опиши, що вдалося написати сьогодні..."
                  className="w-full flex-1 rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </section>

              {/* Window 3: Плани на наступний день */}
              <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5 space-y-3 flex flex-col">
                <div className="flex items-center gap-2">
                  <ClipboardList className="h-4 w-4 text-amber-400 shrink-0" />
                  <h2 className="text-sm sm:text-base font-bold text-slate-100">
                    3. Плани на наступний день
                  </h2>
                </div>
                <p className="text-xs text-slate-400">
                  Усе, що напишеш тут, автоматично з’явиться завтра вгорі як нагадування (необов’язково).
                </p>
                <textarea
                  rows={7}
                  value={nextDayPlanText}
                  onChange={(e) => setNextDayPlanText(e.target.value)}
                  placeholder="Наприклад: дописати конфлікт у 2-му акті, скоротити діалог у сцені 4..."
                  className="w-full flex-1 rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </section>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
              <div className="text-xs text-slate-400 tabular-nums">
                Дата запису: <strong className="text-slate-200">{dashboard.today}</strong>
                {windowsFeedback && (
                  <span className="ml-3 font-semibold text-emerald-400">{windowsFeedback}</span>
                )}
              </div>
              <button
                type="submit"
                disabled={savingWindows}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                {savingWindows ? 'Збереження...' : 'Зберегти запис за сьогодні'}
              </button>
            </div>
          </form>

          {/* Compact History of Daily Screenwriting Logs */}
          {dailyHistory.length > 0 && (
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-200">
                Попередні дні ({dailyHistory.length})
              </h3>
              <div className="space-y-2.5">
                {dailyHistory.slice(0, 7).map((item) => (
                  <div
                    key={item.date}
                    className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-1.5 text-xs"
                  >
                    <p className="font-semibold text-emerald-400 tabular-nums">{item.date}</p>
                    {item.analysis && (
                      <p className="text-slate-300">
                        <strong className="text-slate-400">Аналіз:</strong> {item.analysis}
                      </p>
                    )}
                    {item.result && (
                      <p className="text-slate-200">
                        <strong className="text-slate-400">Написано:</strong> {item.result}
                      </p>
                    )}
                    {item.nextDayPlan && (
                      <p className="text-amber-200/90">
                        <strong className="text-amber-300">План на наступний день:</strong>{' '}
                        {item.nextDayPlan}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'daily_analysis' && (
        <div className="space-y-6">
          {/* Hero Banner inside secondary tab */}
          <div className="relative overflow-hidden rounded-2xl border border-slate-800">
            <img
              src={screenwritingDeskImg}
              alt="Робочий стіл сценаристки"
              referrerPolicy="no-referrer"
              className="h-32 sm:h-40 w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/55 to-transparent flex flex-col justify-end p-5">
              <h2 className="text-lg sm:text-xl font-bold text-white">
                Розбір фільмів та щоденний чекліст
              </h2>
            </div>
          </div>
          {/* Daily Checklist: Read + Analyze + Write minimum 5 pages */}
          <form
            onSubmit={handleSaveDailyChecklist}
            className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <BookOpen className="h-5 w-5 text-emerald-400" />
                <div>
                  <h2 className="text-base font-bold text-slate-100">
                    Щоденний чекліст сценаристки ({dashboard.today})
                  </h2>
                  <p className="text-xs text-slate-400">
                    Прочитати сценарій, проаналізувати й написати мінімум 5 сторінок за день.
                  </p>
                </div>
              </div>
              <span
                className={`text-xs font-semibold tabular-nums ${
                  data.todayChecklist.scriptDone ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {data.todayChecklist.scriptDone ? 'День зараховано' : 'У процесі'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => setAnalyzedAndRead((v) => !v)}
                className={`min-h-[52px] flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors ${
                  analyzedAndRead
                    ? 'border-emerald-700 bg-emerald-950/35 text-emerald-200'
                    : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:bg-slate-800/70'
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                    analyzedAndRead ? 'border-emerald-500 bg-emerald-600 text-white' : 'border-slate-600'
                  }`}
                >
                  {analyzedAndRead && <Check className="h-3.5 w-3.5" />}
                </span>
                <span className="text-xs sm:text-sm font-medium">
                  Прочитала сценарій і проаналізувала
                </span>
              </button>

              <button
                type="button"
                onClick={() => setDidWriteToday((v) => !v)}
                className={`min-h-[52px] flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors ${
                  didWriteToday
                    ? 'border-emerald-700 bg-emerald-950/35 text-emerald-200'
                    : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:bg-slate-800/70'
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                    didWriteToday ? 'border-emerald-500 bg-emerald-600 text-white' : 'border-slate-600'
                  }`}
                >
                  {didWriteToday && <Check className="h-3.5 w-3.5" />}
                </span>
                <span className="text-xs sm:text-sm font-medium">
                  Написала сьогодні свій текст / сцену
                </span>
              </button>

              <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-2.5 flex items-center justify-between gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300">
                    Написано сторінок (мін. 5)
                  </label>
                  <p className={`text-[11px] tabular-nums ${pagesReady ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {pagesReady ? 'Норму 5+ сторінок виконано' : `Ще ${Math.max(0, 5 - (Number(pagesWritten) || 0))} стор. до мінімуму`}
                  </p>
                </div>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={pagesWritten}
                  onChange={(e) => {
                    const val = Math.max(0, Number(e.target.value) || 0);
                    setPagesWritten(val);
                    if (val >= 5) setDidWriteToday(true);
                  }}
                  className="w-20 min-h-[40px] rounded-xl border border-slate-700 bg-slate-900 px-3 text-center text-sm font-bold text-slate-100 tabular-nums"
                />
              </div>
            </div>

            {checklistFeedback && (
              <p className="text-xs font-medium text-emerald-400">{checklistFeedback}</p>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={checklistSaving}
                className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-slate-100 px-5 text-xs font-semibold text-slate-900 hover:bg-slate-200 disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                {checklistSaving ? 'Збереження...' : 'Зберегти чекліст дня'}
              </button>
            </div>
          </form>

          {/* Main Grid: Left = User's Universal Film Breakdown Form & Notes; Right = Film Watchlist (Titles only, NO pre-written analyses) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7 space-y-5">
              <form
                onSubmit={handleSaveAnalysis}
                className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 space-y-4"
              >
                <div>
                  <h2 className="text-lg font-bold text-slate-100">
                    Мій розбір фільму чи сценарію
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    Впиши назву будь-якого фільму й відповідай на однакові запитання, щоб формувати власні інсайти.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Назва фільму або серіалу *
                  </label>
                  <input
                    value={filmTitle}
                    onChange={(e) => setFilmTitle(e.target.value)}
                    placeholder="Напр.: Початок, Стрінгер, Тар, або обери зі списку праворуч..."
                    className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-sm text-slate-100 placeholder:text-slate-500"
                  />
                </div>

                <div className="space-y-3.5 pt-1">
                  {UNIVERSAL_SCREENPLAY_QUESTIONS.map((q) => (
                    <div key={q.key}>
                      <label className="block text-xs font-semibold text-slate-200 mb-1">
                        {q.labelUk}
                      </label>
                      <textarea
                        rows={2}
                        value={answers[q.key] || ''}
                        onChange={(e) =>
                          setAnswers((prev) => ({ ...prev, [q.key]: e.target.value }))
                        }
                        placeholder={q.placeholderUk}
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-slate-100 placeholder:text-slate-500"
                      />
                    </div>
                  ))}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Короткий висновок / що переношу у свій сценарій (за бажанням)
                  </label>
                  <input
                    value={keyTakeaway}
                    onChange={(e) => setKeyTakeaway(e.target.value)}
                    placeholder="Головне правило або знахідка для твого тексту..."
                    className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-sm text-slate-100 placeholder:text-slate-500"
                  />
                </div>

                {analysisFeedback && (
                  <p className="text-xs font-medium text-emerald-400">{analysisFeedback}</p>
                )}

                <button
                  type="submit"
                  disabled={savingAnalysis}
                  className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-60"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {savingAnalysis ? 'Збереження...' : 'Зберегти мої інсайти до фільму'}
                </button>
              </form>

              {/* Saved User Film Analyses */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 space-y-4">
                <h3 className="text-base font-bold text-slate-100">
                  Мої розбори й інсайти ({data.analysisNotes.length})
                </h3>
                {data.analysisNotes.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Поки немає твоїх розборів. Впиши перший фільм вище й заповни відповіді.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {data.analysisNotes.map((note) => {
                      const hasStructuredAnswers =
                        note.answersJson && Object.values(note.answersJson).some((v) => String(v || '').trim());

                      return (
                        <article
                          key={note.id}
                          className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-xs text-slate-400 tabular-nums">
                                {note.date}
                                {typeof note.pagesWritten === 'number' && note.pagesWritten > 0
                                  ? ` · Написано: ${note.pagesWritten} стор.`
                                  : ''}
                              </p>
                              <h4 className="mt-0.5 text-base font-bold text-slate-100">
                                {note.filmTitle}
                              </h4>
                            </div>
                            <button
                              onClick={() => handleDeleteAnalysis(note.id)}
                              className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-400"
                              aria-label="Видалити розбір"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>

                          {hasStructuredAnswers ? (
                            <div className="space-y-2 pt-1">
                              {UNIVERSAL_SCREENPLAY_QUESTIONS.map((q) => {
                                const ans = note.answersJson?.[q.key]?.trim();
                                if (!ans) return null;
                                return (
                                  <div key={q.key} className="text-xs space-y-0.5">
                                    <p className="font-semibold text-slate-400">{q.labelUk}</p>
                                    <p className="text-sm text-slate-200 whitespace-pre-wrap">{ans}</p>
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <p className="text-sm text-slate-200 whitespace-pre-wrap">
                              {note.observations}
                            </p>
                          )}

                          {note.keyTakeaway && (
                            <p className="pt-1 text-xs font-semibold text-emerald-400">
                              Висновок для сценарію: {note.keyTakeaway}
                            </p>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Right Sidebar: Recommended Films WITHOUT pre-written analysis */}
            <aside className="lg:col-span-5 space-y-5">
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4">
                <div>
                  <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-emerald-400" />
                    Що варто подивитися й розібрати
                  </h3>
                  <p className="mt-1 text-xs text-slate-400">
                    Лише рекомендації без готового аналізу. Коли натискаєш «Подивилася», у списку з’являється новий фільм, а назва підставляється для твоїх інсайтів.
                  </p>
                </div>

                {data.recommendedFilms.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Ти переглянула всі фільми з рекомендаційного пулу! Продовжуй додавати власні назви у формі ліворуч.
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {data.recommendedFilms.map((film) => (
                      <li
                        key={film.id}
                        className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 flex flex-col gap-2.5"
                      >
                        <div>
                          <p className="text-sm font-semibold text-slate-100">{film.title}</p>
                          <p className="text-xs text-slate-400 tabular-nums">
                            {film.year} · {film.genre}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={watchingFilm === film.id}
                            onClick={() => handleMarkFilmWatched(film)}
                            className="min-h-[36px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-60 whitespace-nowrap"
                          >
                            <Check className="h-3.5 w-3.5" />
                            {watchingFilm === film.id ? 'Оновлюю...' : 'Подивилася'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setFilmTitle(film.title)}
                            className="min-h-[36px] inline-flex items-center justify-center rounded-lg border border-slate-700 px-3 text-xs font-medium text-slate-300 hover:bg-slate-800 whitespace-nowrap"
                          >
                            Розібрати
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                {data.watchedFilms.length > 0 && (
                  <div className="pt-3 border-t border-slate-800 space-y-2">
                    <button
                      type="button"
                      onClick={() => setShowWatchedList((v) => !v)}
                      className="text-xs font-semibold text-slate-400 hover:text-slate-200"
                    >
                      {showWatchedList
                        ? `Сховати переглянуті (${data.watchedFilms.length})`
                        : `Показати переглянуті (${data.watchedFilms.length})`}
                    </button>
                    {showWatchedList && (
                      <ul className="space-y-1 text-xs text-slate-400">
                        {data.watchedFilms.map((wf) => (
                          <li key={wf} className="flex items-center justify-between gap-2">
                            <span>{wf}</span>
                            <button
                              type="button"
                              onClick={() => setFilmTitle(wf)}
                              className="text-emerald-400 hover:underline shrink-0"
                            >
                              Розібрати
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            </aside>
          </div>
        </div>
      )}

      {/* TAB 2: MY STORY IDEAS ("МОЇ ІДЕЇ") */}
      {activeTab === 'my_ideas' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleSaveIdea}
            className="lg:col-span-5 rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Feather className="h-5 w-5 text-emerald-400" />
                <h2 className="text-base font-bold text-slate-100">
                  {editingIdeaId !== null ? 'Редагувати ідею' : 'Нова ідея сценарію'}
                </h2>
              </div>
              {editingIdeaId !== null && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingIdeaId(null);
                    setIdeaTitle('');
                    setIdeaShortPlot('');
                    setIdeaGenre('');
                    setIdeaNotes('');
                    setIdeaStatus('нова');
                  }}
                  className="text-xs text-slate-400 hover:text-slate-200"
                >
                  Скасувати
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Назва ідеї / проєкту *
              </label>
              <input
                value={ideaTitle}
                onChange={(e) => setIdeaTitle(e.target.value)}
                placeholder="Напр.: Нічна зміна в архіві"
                className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-sm text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Жанр або формат
                </label>
                <input
                  value={ideaGenre}
                  onChange={(e) => setIdeaGenre(e.target.value)}
                  placeholder="Повний метр, трилер, серіал..."
                  className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Статус</label>
                <select
                  value={ideaStatus}
                  onChange={(e) => setIdeaStatus(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-slate-100"
                >
                  {IDEA_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Короткий сюжет / логлайн *
              </label>
              <textarea
                rows={4}
                value={ideaShortPlot}
                onChange={(e) => setIdeaShortPlot(e.target.value)}
                placeholder="Про кого історія, чого прагне герой, що йде не так і чим усе ускладнюється..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Додаткові нотатки (сцени, репліки, персонажі)
              </label>
              <textarea
                rows={3}
                value={ideaNotes}
                onChange={(e) => setIdeaNotes(e.target.value)}
                placeholder="Деталі, образи або поворотні точки..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-xs text-slate-100"
              />
            </div>

            {ideaFeedback && (
              <p className="text-xs font-medium text-emerald-400">{ideaFeedback}</p>
            )}

            <button
              type="submit"
              disabled={savingIdea}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              {savingIdea
                ? 'Збереження...'
                : editingIdeaId !== null
                  ? 'Оновити ідею'
                  : 'Зберегти ідею сюжету'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-100">
                  Банк моїх ідей ({data.storyIdeas.length})
                </h2>
              </div>

              {data.storyIdeas.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-400">
                  Тут зберігаються твої сюжети, логлайни й майбутні сценарії. Додай першу ідею ліворуч.
                </div>
              ) : (
                <div className="space-y-3">
                  {data.storyIdeas.map((idea) => (
                    <article
                      key={idea.id}
                      className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h3 className="text-base font-bold text-slate-100">{idea.title}</h3>
                          <p className="text-xs text-slate-400">
                            {idea.genreOrFormat ? `${idea.genreOrFormat} · ` : ''}
                            Статус: {idea.status}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <select
                            value={idea.status}
                            onChange={(e) => handleUpdateIdeaStatus(idea.id, e.target.value)}
                            aria-label="Статус ідеї"
                            className="min-h-[34px] rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-xs text-slate-200"
                          >
                            {IDEA_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => handleStartEditIdea(idea)}
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800"
                            aria-label="Редагувати ідею"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteIdea(idea.id)}
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-slate-700 text-rose-400 hover:bg-rose-950/40"
                            aria-label="Видалити ідею"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <p className="text-sm text-slate-200 whitespace-pre-wrap leading-relaxed">
                        {idea.shortPlot}
                      </p>

                      {idea.notes && (
                        <p className="text-xs text-slate-400 whitespace-pre-wrap border-t border-slate-800 pt-2">
                          Нотатки: {idea.notes}
                        </p>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {showTaskModal && (
        <QuickTaskModal
          defaultDate={dashboard.today}
          defaultTrack="screenwriting"
          onClose={() => setShowTaskModal(false)}
          onSaved={onRefresh}
        />
      )}
      {showNoteModal && (
        <QuickNoteModal
          defaultDate={dashboard.today}
          defaultTrack="screenwriting"
          defaultTitle={filmTitle.trim() ? `Сценарій: ${filmTitle.trim()}` : 'Сценаристика'}
          onClose={() => setShowNoteModal(false)}
          onSaved={onRefresh}
        />
      )}
    </div>
  );
};
