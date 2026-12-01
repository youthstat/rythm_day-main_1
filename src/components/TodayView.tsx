import React, { useMemo, useState } from 'react';
import type { CustomSectionConfig, DashboardResponse, PersonalTaskItem } from '../types/app.ts';
import { apiFetch, speakEnglishWord } from '../lib/api.ts';
import { DEFAULT_CUSTOM_SECTIONS } from '../data/curriculumData.ts';
import { QuickNoteModal, QuickTaskModal, type TaskTrack } from './QuickAddModals.tsx';
import type { EnglishTab } from './EnglishWorkspace.tsx';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Calendar,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Code2,
  Eye,
  EyeOff,
  Feather,
  Flame,
  Languages,
  Layers,
  MessageCircle,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  StickyNote,
  Sun,
  Trash2,
  TrendingUp,
  Trophy,
  Volume2,
  X,
} from 'lucide-react';

interface TodayViewProps {
  dashboard: DashboardResponse;
  onOpenTrack: (
    track: 'english' | 'debates' | 'self_dev' | 'screenwriting' | 'progress' | 'notes',
    englishTab?: EnglishTab
  ) => void;
  onRefresh: () => void;
  onOpenDeveloperWindow?: () => void;
}

const TRACK_LABELS: Record<string, string> = {
  general: 'Загальне',
  english: 'Англійська B2→C1',
  yoga: 'Йога',
  debates: 'Дебати',
  self_dev: 'Щось нове',
  screenwriting: 'Сценаристика',
};

export const TodayView: React.FC<TodayViewProps> = ({
  dashboard,
  onOpenTrack,
  onRefresh,
  onOpenDeveloperWindow,
}) => {
  const [minimalLoading, setMinimalLoading] = useState(false);
  const [yogaLoading, setYogaLoading] = useState(false);
  const [selfDevLoading, setSelfDevLoading] = useState(false);
  const [minimalMessage, setMinimalMessage] = useState<string | null>(null);
  const [showDayCardBack, setShowDayCardBack] = useState(false);

  // Quick Modals
  const [taskModalTrack, setTaskModalTrack] = useState<TaskTrack | null>(null);
  const [noteModalTrack, setNoteModalTrack] = useState<TaskTrack | null>(null);
  const [noteDefaultTitle, setNoteDefaultTitle] = useState<string | undefined>(undefined);

  // Tasks by Day Filter
  const [taskFilterMode, setTaskFilterMode] = useState<'date' | 'all_open'>('date');
  const [selectedDate, setSelectedDate] = useState(dashboard.today);

  // Edit Sections Modal
  const [showSectionsModal, setShowSectionsModal] = useState(false);
  const [sectionsDraft, setSectionsDraft] = useState<CustomSectionConfig[]>([]);
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [newSectionSubtitle, setNewSectionSubtitle] = useState('');
  const [newSectionGoal, setNewSectionGoal] = useState('');
  const [sectionsSaving, setSectionsSaving] = useState(false);
  const [sectionsError, setSectionsError] = useState<string | null>(null);

  const activeSections: CustomSectionConfig[] = useMemo(() => {
    const saved = dashboard.user.customSectionsJson;
    if (Array.isArray(saved) && saved.length > 0) {
      return saved;
    }
    return DEFAULT_CUSTOM_SECTIONS;
  }, [dashboard.user.customSectionsJson]);

  const visibleSections = useMemo(
    () => activeSections.filter((s) => s.visible !== false),
    [activeSections]
  );

  const openSectionsEditor = () => {
    setSectionsDraft(activeSections.map((s) => ({ ...s })));
    setNewSectionTitle('');
    setNewSectionSubtitle('');
    setNewSectionGoal('');
    setSectionsError(null);
    setShowSectionsModal(true);
  };

  const handleSaveSections = async () => {
    setSectionsSaving(true);
    setSectionsError(null);
    try {
      const cleaned = sectionsDraft.map((s) => ({
        ...s,
        title: s.title.trim() || 'Розділ',
        subtitle: s.subtitle.trim(),
        goalText: s.goalText.trim(),
      }));
      await apiFetch('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({ customSectionsJson: cleaned }),
      });
      setShowSectionsModal(false);
      onRefresh();
    } catch (err: unknown) {
      setSectionsError(err instanceof Error ? err.message : 'Не вдалося зберегти розділи');
    } finally {
      setSectionsSaving(false);
    }
  };

  const handleAddCustomSection = () => {
    const title = newSectionTitle.trim();
    if (!title) return;
    const id = `sec-custom-${Date.now()}`;
    setSectionsDraft((prev) => [
      ...prev,
      {
        id,
        key: id,
        title,
        subtitle: newSectionSubtitle.trim() || 'Мій розділ',
        goalText: newSectionGoal.trim() || 'Персональна практика та нотатки',
        visible: true,
        isCustom: true,
      },
    ]);
    setNewSectionTitle('');
    setNewSectionSubtitle('');
    setNewSectionGoal('');
  };

  const tomorrowDate = useMemo(() => {
    const d = new Date(`${dashboard.today}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  }, [dashboard.today]);

  const plan = dashboard.todayPlan;
  const completedCount = [
    plan.yogaDone,
    plan.englishDone,
    plan.debatesDone,
    plan.selfDevDone,
    plan.scriptDone,
  ].filter(Boolean).length;

  const nextUnfinishedTrack = (): 'english' | 'debates' | 'self_dev' | 'screenwriting' => {
    if (!plan.englishDone) return 'english';
    if (!plan.debatesDone) return 'debates';
    if (!plan.selfDevDone) return 'self_dev';
    if (!plan.scriptDone) return 'screenwriting';
    return 'english';
  };

  const formatKyivDate = (isoDate: string) => {
    try {
      const d = new Date(`${isoDate}T12:00:00Z`);
      return new Intl.DateTimeFormat('uk-UA', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }).format(d);
    } catch {
      return isoDate;
    }
  };

  const formatDeadline = (deadlineAt: string) => {
    if (!deadlineAt) return 'Без часу';
    const [datePart, timePart] = deadlineAt.split('T');
    if (!datePart) return deadlineAt;
    const [, mm, dd] = datePart.split('-');
    return `${dd}.${mm} ${timePart ? timePart.slice(0, 5) : ''}`.trim();
  };

  const isDeadlineOverdue = (task: PersonalTaskItem) => {
    if (task.completed || !task.deadlineAt) return false;
    const nowLocal = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Europe/Kyiv',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
      .format(new Date())
      .replace(' ', 'T');
    return task.deadlineAt < nowLocal;
  };

  const handleToggleYoga = async () => {
    setYogaLoading(true);
    try {
      await apiFetch('/api/yoga/toggle', {
        method: 'POST',
        body: JSON.stringify({ done: !plan.yogaDone }),
      });
      onRefresh();
    } finally {
      setYogaLoading(false);
    }
  };

  const handleToggleSelfDev = async () => {
    setSelfDevLoading(true);
    try {
      await apiFetch('/api/self-dev/toggle', {
        method: 'POST',
        body: JSON.stringify({ done: !plan.selfDevDone }),
      });
      onRefresh();
    } finally {
      setSelfDevLoading(false);
    }
  };

  const handleMinimalDay = async () => {
    setMinimalLoading(true);
    setMinimalMessage(null);
    try {
      await apiFetch('/api/daily/minimal-day', { method: 'POST' });
      setMinimalMessage(
        'Мінімальний день активовано: усі щоденні напрями збережено на сьогодні.'
      );
      onRefresh();
    } catch (err: unknown) {
      setMinimalMessage(err instanceof Error ? err.message : 'Помилка');
    } finally {
      setMinimalLoading(false);
    }
  };

  const handleToggleTask = async (task: PersonalTaskItem) => {
    await apiFetch(`/api/tasks/${task.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ completed: !task.completed }),
    });
    onRefresh();
  };

  const handleDeleteTask = async (taskId: number) => {
    await apiFetch(`/api/tasks/${taskId}`, { method: 'DELETE' });
    onRefresh();
  };

  const visibleTasks = useMemo(() => {
    const all = dashboard.tasks || [];
    if (taskFilterMode === 'all_open') {
      return [...all]
        .filter((t) => !t.completed)
        .sort((a, b) => a.deadlineAt.localeCompare(b.deadlineAt));
    }
    return [...all]
      .filter((t) => t.scheduledDate === selectedDate)
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        return a.deadlineAt.localeCompare(b.deadlineAt);
      });
  }, [dashboard.tasks, taskFilterMode, selectedDate]);

  const schedule = dashboard.user.scheduleJson || [];
  const nextTrack = nextUnfinishedTrack();
  const nextTrackNames: Record<string, string> = {
    english: 'Англійська B2→C1',
    debates: 'Дебати',
    self_dev: 'Щось нове',
    screenwriting: 'Сценаристика',
  };

  const renderSectionCard = (section: CustomSectionConfig) => {
    switch (section.key) {
      case 'yoga':
        return (
          <article
            key={section.id}
            className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Sun className="h-5 w-5 text-emerald-400" />
                  <h2 className="text-lg font-semibold text-slate-100">{section.title}</h2>
                </div>
                <span
                  className={`text-xs font-semibold ${
                    plan.yogaDone ? 'text-emerald-400' : 'text-slate-400'
                  }`}
                >
                  {plan.yogaDone ? 'Пройшла' : 'Не пройшла'}
                </span>
              </div>

              <p className="mt-4 text-sm text-slate-300 leading-relaxed">
                {section.goalText || 'Проста щоденна відмітка без зайвих таймерів: зафіксуй, чи відбулася практика сьогодні.'}
              </p>
              <p className="mt-2 text-xs text-slate-400 tabular-nums">
                {section.subtitle ? `${section.subtitle} · ` : ''}Серія: {dashboard.streaks.yoga} дн.
              </p>
            </div>

            <div className="mt-5 pt-4 border-t border-slate-800 space-y-2.5">
              <button
                onClick={handleToggleYoga}
                disabled={yogaLoading}
                className={`w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors ${
                  plan.yogaDone
                    ? 'bg-emerald-700 text-white hover:bg-emerald-600'
                    : 'bg-slate-100 text-slate-900 hover:bg-slate-200'
                }`}
              >
                {plan.yogaDone ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Пройшла сьогодні (зняти)
                  </>
                ) : (
                  <>
                    <Circle className="h-4 w-4" />
                    Позначити: я пройшла йогу сьогодні
                  </>
                )}
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setTaskModalTrack('yoga')}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Завдання
                </button>
                <button
                  onClick={() => {
                    setNoteDefaultTitle(undefined);
                    setNoteModalTrack('yoga');
                  }}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800"
                >
                  <StickyNote className="h-3.5 w-3.5" />
                  Нотатка
                </button>
              </div>
            </div>
          </article>
        );

      case 'english':
        return (
          <article
            key={section.id}
            className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Languages className="h-5 w-5 text-emerald-400" />
                  <h2 className="text-lg font-semibold text-slate-100">{section.title}</h2>
                </div>
                <span
                  className={`text-xs font-semibold ${
                    plan.englishDone ? 'text-emerald-400' : 'text-slate-400'
                  }`}
                >
                  {plan.englishDone ? 'Виконано' : 'У плані'}
                </span>
              </div>

              <div className="mt-4 space-y-2 text-sm text-slate-300">
                <p className="font-medium text-slate-100">
                  {dashboard.latestTutorFeedback
                    ? `Наступний фокус (репетитор): ${dashboard.latestTutorFeedback.nextLessonTopicUk}`
                    : `Тиждень ${dashboard.currentLesson?.orderNum}: ${dashboard.currentLesson?.topicUk}`}
                </p>
                <p className="text-xs text-slate-400 tabular-nums">
                  Нові слова: {dashboard.newWordsCount} · Повторення зі словника: {dashboard.reviewWordsCount} · Фрази: {dashboard.phrasesCount}
                </p>
                <p className="text-xs text-slate-400">
                  {section.goalText || 'Англійська IPA-транскрипція, переклад тексту й питань, вправи зі слів і фраз'}
                </p>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-slate-800 space-y-2.5">
              <button
                onClick={() => onOpenTrack('english', 'daily')}
                className="w-full min-h-[44px] rounded-xl bg-slate-100 px-4 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-200"
              >
                Відкрити слова дня і вправи
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => onOpenTrack('english', 'grammar')}
                  className="col-span-2 min-h-[40px] rounded-xl border border-emerald-700/60 bg-emerald-950/30 px-2.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-950/60"
                >
                  Граматика, лайфхаки й практика (22 правила)
                </button>
                <button
                  onClick={() => onOpenTrack('english', 'words_practice')}
                  className="min-h-[40px] rounded-xl border border-slate-700 px-2.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
                >
                  6 ігор зі слів
                </button>
                <button
                  onClick={() => onOpenTrack('english', 'translation')}
                  className="min-h-[40px] rounded-xl border border-slate-700 px-2.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
                >
                  Текст і питання
                </button>
                <button
                  onClick={() => onOpenTrack('english', 'phrases')}
                  className="min-h-[40px] rounded-xl border border-slate-700 px-2.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
                >
                  Фрази й вирази
                </button>
                <button
                  onClick={() => onOpenTrack('english', 'tutor_feedback')}
                  className="min-h-[40px] rounded-xl border border-slate-700 px-2.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
                >
                  Фідбек репетитора
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setTaskModalTrack('english')}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Завдання
                </button>
                <button
                  onClick={() => {
                    setNoteDefaultTitle(undefined);
                    setNoteModalTrack('english');
                  }}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800"
                >
                  <StickyNote className="h-3.5 w-3.5" />
                  Нотатка
                </button>
              </div>
            </div>
          </article>
        );

      case 'debates':
        return (
          <article
            key={section.id}
            className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <MessageCircle className="h-5 w-5 text-emerald-400" />
                  <h2 className="text-lg font-semibold text-slate-100">
                    {section.title} {section.subtitle ? `· ${section.subtitle}` : ''}
                  </h2>
                </div>
                <span
                  className={`text-xs font-semibold tabular-nums ${
                    plan.debatesDone ? 'text-emerald-400' : 'text-slate-400'
                  }`}
                >
                  {dashboard.todayDebatesMinutes} / 60 хв
                </span>
              </div>

              <div className="mt-4 space-y-2 text-sm text-slate-300">
                <p className="font-medium text-slate-100">
                  {section.goalText || 'Жива практика аргументації англійською або українською'}
                </p>
                <p className="text-xs text-slate-400 tabular-nums">
                  Сесій сьогодні: {dashboard.todayDebatesCount} · Серія: {dashboard.streaks.debates} дн.
                </p>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-slate-800 space-y-2.5">
              <button
                onClick={() => onOpenTrack('debates')}
                className="w-full min-h-[44px] rounded-xl bg-slate-100 px-4 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-200"
              >
                Записати годину й інсайти
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setTaskModalTrack('debates')}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Завдання
                </button>
                <button
                  onClick={() => {
                    setNoteDefaultTitle(undefined);
                    setNoteModalTrack('debates');
                  }}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800"
                >
                  <StickyNote className="h-3.5 w-3.5" />
                  Нотатка
                </button>
              </div>
            </div>
          </article>
        );

      case 'self_dev':
        return (
          <article
            key={section.id}
            className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Sparkles className="h-5 w-5 text-emerald-400" />
                  <h2 className="text-lg font-semibold text-slate-100">{section.title}</h2>
                </div>
                <span
                  className={`text-xs font-semibold tabular-nums ${
                    plan.selfDevDone ? 'text-emerald-400' : 'text-slate-400'
                  }`}
                >
                  {plan.selfDevDone ? 'Виконано' : 'У плані'}
                  {dashboard.todaySelfDevCount > 0 ? ` · ${dashboard.todaySelfDevCount}` : ''}
                </span>
              </div>

              <div className="mt-4 space-y-2 text-sm text-slate-300">
                <p className="leading-relaxed">
                  {section.goalText || 'Щоденна відмітка та проста нотатка про щось нове за день.'}
                </p>
                <p className="text-xs text-slate-400 tabular-nums">
                  {section.subtitle ? `${section.subtitle} · ` : ''}Серія: {dashboard.streaks.selfDev} дн.
                </p>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-slate-800 space-y-2.5">
              <button
                onClick={handleToggleSelfDev}
                disabled={selfDevLoading}
                className={`w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors ${
                  plan.selfDevDone
                    ? 'bg-emerald-700 text-white hover:bg-emerald-600'
                    : 'bg-slate-100 text-slate-900 hover:bg-slate-200'
                }`}
              >
                {plan.selfDevDone ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Виконано сьогодні (зняти)
                  </>
                ) : (
                  <>
                    <Circle className="h-4 w-4" />
                    Позначити: сьогодні було щось нове
                  </>
                )}
              </button>
              <button
                onClick={() => onOpenTrack('self_dev')}
                className="w-full min-h-[40px] rounded-xl border border-slate-700 px-4 text-xs font-semibold text-slate-200 hover:bg-slate-800"
              >
                Нотатка
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setTaskModalTrack('self_dev')}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Завдання
                </button>
                <button
                  onClick={() => {
                    setNoteDefaultTitle(undefined);
                    setNoteModalTrack('self_dev');
                  }}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800"
                >
                  <StickyNote className="h-3.5 w-3.5" />
                  Швидка нотатка
                </button>
              </div>
            </div>
          </article>
        );

      case 'screenwriting':
        return (
          <article
            key={section.id}
            className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Feather className="h-5 w-5 text-emerald-400" />
                  <h2 className="text-lg font-semibold text-slate-100">{section.title}</h2>
                </div>
                <span
                  className={`text-xs font-semibold tabular-nums ${
                    plan.scriptDone ? 'text-emerald-400' : 'text-slate-400'
                  }`}
                >
                  {plan.scriptDone ? 'Виконано сьогодні' : `${dashboard.screenplayCount} фільмів`}
                </span>
              </div>

              <div className="mt-4 space-y-2 text-sm text-slate-300">
                <p className="font-medium text-slate-100">
                  {section.subtitle || 'Прочитати · Проаналізувати · 5+ стор./день · Мої ідеї'}
                </p>
                <p className="text-xs text-slate-400">
                  {section.goalText || 'Вписуй будь-який фільм для розбору за однаковими питаннями, рахуй 5+ сторінок за день і записуй свої ідеї.'}
                </p>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-slate-800 space-y-2.5">
              <button
                onClick={() => onOpenTrack('screenwriting')}
                className="w-full min-h-[44px] rounded-xl bg-slate-100 px-4 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-200"
              >
                Відкрити сценаристику й ідеї
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setTaskModalTrack('screenwriting')}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Завдання
                </button>
                <button
                  onClick={() => {
                    setNoteDefaultTitle(undefined);
                    setNoteModalTrack('screenwriting');
                  }}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800"
                >
                  <StickyNote className="h-3.5 w-3.5" />
                  Нотатка
                </button>
              </div>
            </div>
          </article>
        );

      case 'progress':
        return (
          <article
            key={section.id}
            className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <TrendingUp className="h-5 w-5 text-emerald-400" />
                  <h2 className="text-lg font-semibold text-slate-100">{section.title}</h2>
                </div>
                <span className="text-xs font-medium text-slate-400 tabular-nums">
                  {dashboard.accuracy7d}% точність
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2.5 tabular-nums text-xs">
                <div className="rounded-xl bg-slate-950/70 p-2.5 border border-slate-800/80">
                  <span className="text-slate-400">Англійська</span>
                  <p className="mt-0.5 text-base font-bold text-slate-100">{dashboard.streaks.english} дн.</p>
                </div>
                <div className="rounded-xl bg-slate-950/70 p-2.5 border border-slate-800/80">
                  <span className="text-slate-400">Йога</span>
                  <p className="mt-0.5 text-base font-bold text-slate-100">{dashboard.streaks.yoga} дн.</p>
                </div>
                <div className="rounded-xl bg-slate-950/70 p-2.5 border border-slate-800/80">
                  <span className="text-slate-400">Дебати</span>
                  <p className="mt-0.5 text-base font-bold text-slate-100">{dashboard.streaks.debates} дн.</p>
                </div>
                <div className="rounded-xl bg-slate-950/70 p-2.5 border border-slate-800/80">
                  <span className="text-slate-400">Щось нове / Сцен.</span>
                  <p className="mt-0.5 text-base font-bold text-slate-100">
                    {dashboard.streaks.selfDev} / {dashboard.streaks.screenwriting} дн.
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-slate-800 flex items-center justify-between">
              <button
                onClick={() => onOpenTrack('progress')}
                className="min-h-[44px] text-sm font-medium text-emerald-400 hover:text-emerald-300"
              >
                Графіки й огляд →
              </button>
              <button
                onClick={() => onOpenTrack('notes')}
                className="min-h-[44px] text-sm font-medium text-slate-400 hover:text-slate-200"
              >
                Усі нотатки
              </button>
            </div>
          </article>
        );

      default:
        return (
          <article
            key={section.id}
            className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Layers className="h-5 w-5 text-emerald-400" />
                  <h2 className="text-lg font-semibold text-slate-100">{section.title}</h2>
                </div>
                {section.subtitle && (
                  <span className="text-xs font-medium text-slate-400">{section.subtitle}</span>
                )}
              </div>

              <p className="mt-4 text-sm text-slate-300 leading-relaxed">
                {section.goalText || 'Персональний розділ для завдань і нотаток.'}
              </p>
            </div>

            <div className="mt-5 pt-4 border-t border-slate-800 grid grid-cols-2 gap-2">
              <button
                onClick={() => setTaskModalTrack('general')}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 text-xs font-semibold text-slate-900 hover:bg-slate-200"
              >
                <Plus className="h-3.5 w-3.5" />
                Завдання
              </button>
              <button
                onClick={() => {
                  setNoteDefaultTitle(section.title);
                  setNoteModalTrack('general');
                }}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                <StickyNote className="h-3.5 w-3.5" />
                Нотатка
              </button>
            </div>
          </article>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Today Header Summary */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium capitalize text-slate-400">
              {formatKyivDate(dashboard.today)}
              {plan.isMinimalDay && ' · Мінімальний день'}
            </p>
            <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-50 tabular-nums">
              Виконано {completedCount} з 5
            </h1>
            <p className="mt-2 text-sm text-slate-300">
              {dashboard.adaptive.messageUk}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => onOpenTrack(nextTrack)}
              className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-600 whitespace-nowrap shrink-0"
            >
              <span>
                {completedCount === 5
                  ? 'Повторити матеріал'
                  : `Продовжити · ${nextTrackNames[nextTrack]}`}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>

            <button
              onClick={() => setTaskModalTrack('general')}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              Завдання
            </button>

            <button
              onClick={() => {
                setNoteDefaultTitle(undefined);
                setNoteModalTrack('general');
              }}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <StickyNote className="h-4 w-4" />
              Нотатка
            </button>

            <button
              onClick={openSectionsEditor}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Pencil className="h-3.5 w-3.5" />
              Редагувати розділи
            </button>

            {onOpenDeveloperWindow && (
              <button
                onClick={onOpenDeveloperWindow}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Code2 className="h-3.5 w-3.5 text-emerald-400" />
                Вікно розробника
              </button>
            )}

            {!plan.isMinimalDay && completedCount < 5 && (
              <button
                onClick={handleMinimalDay}
                disabled={minimalLoading}
                className="min-h-[44px] rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-400 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                {minimalLoading ? 'Збереження...' : 'Мінімальний день'}
              </button>
            )}
          </div>
        </div>

        {minimalMessage && (
          <p className="mt-4 text-xs text-slate-300 border-t border-slate-800 pt-3">
            {minimalMessage}
          </p>
        )}

        {/* Daily Schedule Strip */}
        {schedule.length > 0 && (
          <div className="mt-6 pt-5 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {schedule.map((item) => {
              const trackDone =
                (item.track === 'yoga' && plan.yogaDone) ||
                (item.track === 'english' && plan.englishDone) ||
                (item.track === 'debates' && plan.debatesDone) ||
                ((item.track === 'self_dev' || item.track === 'reading') && plan.selfDevDone) ||
                (item.track === 'screenwriting' && plan.scriptDone);

              const handleScheduleClick = () => {
                if (item.track === 'yoga') {
                  handleToggleYoga();
                  return;
                }
                if (item.track === 'reading' || item.track === 'self_dev') {
                  onOpenTrack('self_dev');
                  return;
                }
                if (
                  item.track === 'english' ||
                  item.track === 'debates' ||
                  item.track === 'screenwriting'
                ) {
                  onOpenTrack(item.track);
                }
              };

              return (
                <button
                  key={item.id}
                  onClick={handleScheduleClick}
                  className="min-h-[48px] flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-left transition-colors hover:bg-slate-800/70"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs text-slate-400 tabular-nums">
                      <Clock className="h-3.5 w-3.5 shrink-0" />
                      <span>{item.time}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{item.duration}</span>
                    </div>
                    <p className="mt-0.5 truncate text-xs font-medium text-slate-200">
                      {item.title}
                    </p>
                  </div>
                  {trackDone ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                  ) : (
                    <Circle className="h-5 w-5 shrink-0 text-slate-700" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Gamification & Word of the Day */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Streak, Points, Progress Bar & Badges */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 flex flex-col justify-between space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Flame className="h-5 w-5 text-amber-400" />
              <div>
                <h2 className="text-lg font-semibold text-slate-100">Щоденна активність</h2>
                <p className="text-xs text-slate-400">
                  +1 бал за щоденний вхід та додаткові бали за кожну вправу
                </p>
              </div>
            </div>
            <button
              onClick={() => onOpenTrack('english', 'words_practice')}
              className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-600"
            >
              <Play className="h-3.5 w-3.5" />
              Почати
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <span className="text-[11px] text-slate-400">Серія днів поспіль</span>
              <p className="mt-0.5 text-lg font-bold text-amber-300">
                {dashboard.gamification.loginStreak} дн.
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <span className="text-[11px] text-slate-400">Бали активності</span>
              <p className="mt-0.5 text-lg font-bold text-emerald-400">
                {dashboard.gamification.points}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <span className="text-[11px] text-slate-400">Виконано сьогодні</span>
              <p className="mt-0.5 text-lg font-bold text-slate-100">
                {dashboard.gamification.todayCompletedCount} / {dashboard.gamification.todayTargetCount}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <span className="text-[11px] text-slate-400">Всього виконано</span>
              <p className="mt-0.5 text-lg font-bold text-slate-100">
                {dashboard.gamification.totalCompletedCount}
              </p>
            </div>
          </div>

          {/* Daily Progress Bar */}
          <div className="space-y-1.5 tabular-nums">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">Денний прогрес тренувань</span>
              <span className="font-semibold text-emerald-400">
                {Math.min(
                  100,
                  Math.round(
                    (dashboard.gamification.todayCompletedCount /
                      Math.max(1, dashboard.gamification.todayTargetCount)) *
                      100
                  )
                )}
                %
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round(
                      (dashboard.gamification.todayCompletedCount /
                        Math.max(1, dashboard.gamification.todayTargetCount)) *
                        100
                    )
                  )}%`,
                }}
              />
            </div>
          </div>

          {/* Badges */}
          <div className="pt-2 border-t border-slate-800">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 mb-2">
              <Trophy className="h-4 w-4 text-amber-400" />
              <span>Нагороди за регулярність</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {dashboard.gamification.badges.map((badge) => (
                <div
                  key={badge.id}
                  className={`rounded-xl border px-3 py-2 text-xs ${
                    badge.unlocked
                      ? 'border-emerald-700/70 bg-emerald-950/30 text-emerald-200'
                      : 'border-slate-800 bg-slate-950/50 text-slate-500'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-semibold">
                    <Award className={`h-3.5 w-3.5 shrink-0 ${badge.unlocked ? 'text-amber-400' : 'text-slate-600'}`} />
                    <span className="truncate">{badge.title}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] opacity-80 line-clamp-1">{badge.description}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Word of the Day Card */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 flex flex-col justify-between space-y-4">
          {dashboard.wordOfTheDay ? (
            <>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                    Картка дня · Повторень: {dashboard.wordOfTheDay.repetitionCount ?? 0}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      speakEnglishWord(
                        dashboard.wordOfTheDay!.en,
                        dashboard.user.accent,
                        dashboard.wordOfTheDay!.audioUrl
                      )
                    }
                    className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800"
                    aria-label="Озвучити картку дня"
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                </div>

                <h3 className="mt-3 text-2xl font-bold text-slate-50 break-words">
                  {dashboard.wordOfTheDay.en}
                </h3>
                <p className="mt-1 font-mono-script text-sm text-emerald-400">
                  {dashboard.wordOfTheDay.ipa || 'IPA не вказано'}
                  {dashboard.wordOfTheDay.partOfSpeech && (
                    <span className="font-sans text-xs text-slate-400">
                      {' '}· {dashboard.wordOfTheDay.partOfSpeech}
                    </span>
                  )}
                </p>

                {showDayCardBack ? (
                  <div className="mt-4 rounded-xl border border-emerald-900/60 bg-slate-950/70 p-3.5 space-y-2 text-xs">
                    <p className="text-base font-semibold text-slate-100">
                      {dashboard.wordOfTheDay.uk}
                    </p>
                    {dashboard.wordOfTheDay.usageUk && (
                      <p className="text-slate-300">
                        <strong>Вживання:</strong> {dashboard.wordOfTheDay.usageUk}
                      </p>
                    )}
                    {dashboard.wordOfTheDay.synonyms && dashboard.wordOfTheDay.synonyms.length > 0 && (
                      <p className="text-slate-300">
                        <strong>Синоніми:</strong>{' '}
                        {dashboard.wordOfTheDay.synonyms.map((s) => s.synonymEn).join(', ')}
                      </p>
                    )}
                    {dashboard.wordOfTheDay.antonymsJson && dashboard.wordOfTheDay.antonymsJson.length > 0 && (
                      <p className="text-slate-300">
                        <strong>Антоніми:</strong> {dashboard.wordOfTheDay.antonymsJson.join(', ')}
                      </p>
                    )}
                    {dashboard.wordOfTheDay.examplesJson?.[0] && (
                      <p className="text-slate-400 italic">
                        “{dashboard.wordOfTheDay.examplesJson[0].en}”
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="mt-4 text-xs text-slate-400">
                    Пригадай переклад, синоніми та контекст вживання, перш ніж відкрити зворотну сторону.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowDayCardBack((prev) => !prev)}
                  className="min-h-[42px] rounded-xl border border-slate-700 px-3 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                >
                  {showDayCardBack ? 'Сховати переклад' : 'Перевірити себе'}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenTrack('english', 'words_practice')}
                  className="min-h-[42px] rounded-xl bg-slate-100 px-3 text-xs font-semibold text-slate-900 hover:bg-slate-200"
                >
                  Почати тренування
                </button>
              </div>
            </>
          ) : (
            <div className="flex flex-col justify-between h-full">
              <div>
                <h3 className="text-base font-semibold text-slate-100">Картка дня</h3>
                <p className="mt-2 text-xs text-slate-400">
                  Додай слова до словника або відкрий тренування англійської.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenTrack('english', 'daily')}
                className="min-h-[42px] rounded-xl bg-slate-100 px-4 text-xs font-semibold text-slate-900"
              >
                Почати
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Personal Tasks by Day & Mandatory Deadlines */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <Calendar className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-lg font-semibold text-slate-100">
                Мої завдання за днями та дедлайни
              </h2>
              <p className="text-xs text-slate-400">
                Плануй будь-яку дату — кожне завдання має дедлайн.
              </p>
            </div>
          </div>

          <button
            onClick={() => setTaskModalTrack('general')}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-100 px-4 text-xs font-semibold text-slate-900 hover:bg-slate-200 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Додати завдання з дедлайном
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              setTaskFilterMode('date');
              setSelectedDate(dashboard.today);
            }}
            className={`min-h-[38px] rounded-xl px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              taskFilterMode === 'date' && selectedDate === dashboard.today
                ? 'bg-emerald-700 text-white'
                : 'bg-slate-800 text-slate-300'
            }`}
          >
            Сьогодні ({dashboard.today.slice(5)})
          </button>
          <button
            onClick={() => {
              setTaskFilterMode('date');
              setSelectedDate(tomorrowDate);
            }}
            className={`min-h-[38px] rounded-xl px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              taskFilterMode === 'date' && selectedDate === tomorrowDate
                ? 'bg-emerald-700 text-white'
                : 'bg-slate-800 text-slate-300'
            }`}
          >
            Завтра ({tomorrowDate.slice(5)})
          </button>
          <button
            onClick={() => setTaskFilterMode('all_open')}
            className={`min-h-[38px] rounded-xl px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              taskFilterMode === 'all_open'
                ? 'bg-emerald-700 text-white'
                : 'bg-slate-800 text-slate-300'
            }`}
          >
            Усі активні ({(dashboard.tasks || []).filter((t) => !t.completed).length})
          </button>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => {
              setSelectedDate(e.target.value);
              setTaskFilterMode('date');
            }}
            aria-label="Вибрати дату завдань"
            className="min-h-[38px] rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-slate-200 tabular-nums"
          />
        </div>

        {visibleTasks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 p-5 text-center text-xs text-slate-400">
            На вибрану дату завдань поки немає. Натисни «+ Додати завдання з дедлайном» або надішли боту команду{' '}
            <code>/add {selectedDate} | Завдання | {selectedDate} 20:00</code>.
          </div>
        ) : (
          <ul className="divide-y divide-slate-800">
            {visibleTasks.map((task) => {
              const overdue = isDeadlineOverdue(task);
              return (
                <li key={task.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <button
                      onClick={() => handleToggleTask(task)}
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                        task.completed
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-slate-600 bg-slate-950'
                      }`}
                      aria-label={task.completed ? 'Позначити невиконаним' : 'Позначити виконаним'}
                    >
                      {task.completed && <Check className="h-3.5 w-3.5" />}
                    </button>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-sm font-medium ${
                          task.completed ? 'line-through text-slate-500' : 'text-slate-100'
                        }`}
                      >
                        {task.title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs tabular-nums">
                        <span className="text-slate-400">
                          {TRACK_LABELS[task.track] || task.track} · дата: {task.scheduledDate}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            overdue
                              ? 'text-rose-400'
                              : task.completed
                                ? 'text-slate-500'
                                : 'text-amber-400'
                          }`}
                        >
                          {overdue && <AlertTriangle className="h-3 w-3" />}
                          Дедлайн: {formatDeadline(task.deadlineAt)}
                        </span>
                      </div>
                      {task.note && (
                        <p className="mt-1 text-xs text-slate-400 whitespace-pre-wrap">
                          {task.note}
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    onClick={() => handleDeleteTask(task.id)}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-400"
                    aria-label="Видалити завдання"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Primary & Custom Track Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {visibleSections.map((sec) => renderSectionCard(sec))}
      </section>

      {/* Edit Sections Modal */}
      {showSectionsModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4 backdrop-blur-sm">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-50">Редагувати розділи</h2>
                <p className="text-xs text-slate-400">
                  Змінюй назви, підзаголовки, цілі, приховуй непотрібні розділи або додай власний.
                </p>
              </div>
              <button
                onClick={() => setShowSectionsModal(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800"
                aria-label="Закрити"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3">
              {sectionsDraft.map((sec, idx) => (
                <div
                  key={sec.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-emerald-400">
                      {sec.isCustom ? 'Власний розділ' : `Базовий розділ · ${sec.key}`}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSectionsDraft((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, visible: item.visible === false ? true : false } : item
                            )
                          )
                        }
                        className={`min-h-[34px] inline-flex items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium ${
                          sec.visible !== false
                            ? 'border-emerald-700/60 text-emerald-300 bg-emerald-950/30'
                            : 'border-slate-700 text-slate-400 bg-slate-900'
                        }`}
                      >
                        {sec.visible !== false ? (
                          <>
                            <Eye className="h-3.5 w-3.5" />
                            Видимий
                          </>
                        ) : (
                          <>
                            <EyeOff className="h-3.5 w-3.5" />
                            Прихований
                          </>
                        )}
                      </button>
                      {sec.isCustom && (
                        <button
                          type="button"
                          onClick={() =>
                            setSectionsDraft((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-slate-700 text-rose-400 hover:bg-rose-950/40"
                          aria-label="Видалити розділ"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Назва</label>
                      <input
                        value={sec.title}
                        onChange={(e) =>
                          setSectionsDraft((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, title: e.target.value } : item))
                          )
                        }
                        className="min-h-[40px] w-full rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Короткий підзаголовок</label>
                      <input
                        value={sec.subtitle}
                        onChange={(e) =>
                          setSectionsDraft((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, subtitle: e.target.value } : item))
                          )
                        }
                        className="min-h-[40px] w-full rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Опис або щоденна ціль</label>
                    <input
                      value={sec.goalText}
                      onChange={(e) =>
                        setSectionsDraft((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, goalText: e.target.value } : item))
                        )
                      }
                      className="min-h-[40px] w-full rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-slate-200"
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Add custom section */}
            <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/50 p-4 space-y-3">
              <p className="text-xs font-bold text-slate-200">+ Додати власний розділ</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  value={newSectionTitle}
                  onChange={(e) => setNewSectionTitle(e.target.value)}
                  placeholder="Назва (напр.: Читання книг, Вокал)"
                  className="min-h-[40px] rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-slate-100"
                />
                <input
                  value={newSectionSubtitle}
                  onChange={(e) => setNewSectionSubtitle(e.target.value)}
                  placeholder="Підзаголовок (напр.: 20 хв ввечері)"
                  className="min-h-[40px] rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-slate-100"
                />
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  value={newSectionGoal}
                  onChange={(e) => setNewSectionGoal(e.target.value)}
                  placeholder="Опис / ціль розділу..."
                  className="flex-1 min-h-[40px] rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-slate-100"
                />
                <button
                  type="button"
                  onClick={handleAddCustomSection}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-600 px-4 text-xs font-semibold text-emerald-300 hover:bg-emerald-950/40 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Додати розділ
                </button>
              </div>
            </div>

            {sectionsError && (
              <p className="text-xs text-rose-400">{sectionsError}</p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setSectionsDraft(DEFAULT_CUSTOM_SECTIONS.map((s) => ({ ...s })))}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Скинути стандартні
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowSectionsModal(false)}
                  className="min-h-[42px] rounded-xl border border-slate-700 px-4 text-xs font-medium text-slate-300 hover:bg-slate-800"
                >
                  Скасувати
                </button>
                <button
                  type="button"
                  disabled={sectionsSaving}
                  onClick={handleSaveSections}
                  className="min-h-[42px] rounded-xl bg-emerald-700 px-5 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-60"
                >
                  {sectionsSaving ? 'Збереження...' : 'Зберегти розділи'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {taskModalTrack && (
        <QuickTaskModal
          defaultDate={selectedDate}
          defaultTrack={taskModalTrack}
          onClose={() => setTaskModalTrack(null)}
          onSaved={onRefresh}
        />
      )}

      {noteModalTrack && (
        <QuickNoteModal
          defaultDate={dashboard.today}
          defaultTrack={noteModalTrack}
          defaultTitle={noteDefaultTitle}
          onClose={() => {
            setNoteModalTrack(null);
            setNoteDefaultTitle(undefined);
          }}
          onSaved={onRefresh}
        />
      )}
    </div>
  );
};
