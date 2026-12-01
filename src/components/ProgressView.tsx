import React, { useEffect, useState } from 'react';
import { Award, Flame, Sparkles, Trophy } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type {
  DashboardResponse,
  DebateItem,
  GamificationSummary,
  SelfDevEntryItem,
  WordItem,
} from '../types/app.ts';

interface ProgressViewProps {
  dashboard: DashboardResponse;
  onRefresh: () => void;
}

interface ProgressResponse {
  today: string;
  plans: Array<{
    date: string;
    englishDone: boolean;
    yogaDone: boolean;
    debatesDone: boolean;
    selfDevDone: boolean;
    scriptDone: boolean;
    isMinimalDay: boolean;
  }>;
  statusCounts: Record<string, number>;
  newWordsWeek: number;
  lessonsCompleted: number;
  accuracyByType: Array<{ type: string; total: number; accuracy: number }>;
  hardestWords: WordItem[];
  debates: {
    totalMinutes: number;
    sessionsCount: number;
    recent: DebateItem[];
  };
  selfDev: {
    entriesCount: number;
    recent: SelfDevEntryItem[];
  };
  screenwriting: {
    analysesCount: number;
  };
  tasksCompleted: number;
  tasksOpen: number;
  gamification?: GamificationSummary;
  repetitionBreakdown?: {
    zero: number;
    low: number;
    mastered: number;
    totalRepetitions: number;
  };
}

export const ProgressView: React.FC<ProgressViewProps> = ({ dashboard }) => {
  const [data, setData] = useState<ProgressResponse | null>(null);
  const [sundayWentWell, setSundayWentWell] = useState('');
  const [sundayHard, setSundayHard] = useState('');
  const [sundayGoal, setSundayGoal] = useState('');
  const [sundaySaved, setSundaySaved] = useState(false);

  useEffect(() => {
    apiFetch<ProgressResponse>('/api/progress').then(setData).catch(console.error);
  }, []);

  const handleSaveSundayReview = async () => {
    if (!sundayWentWell.trim() && !sundayHard.trim() && !sundayGoal.trim()) return;
    await apiFetch('/api/notes', {
      method: 'POST',
      body: JSON.stringify({
        track: 'weekly_review',
        title: 'Щонедільний огляд тижня',
        content: `Що вийшло: ${sundayWentWell}\nЩо було важко: ${sundayHard}\nОдна ціль на тиждень: ${sundayGoal}`,
      }),
    });
    setSundaySaved(true);
    setSundayWentWell('');
    setSundayHard('');
    setSundayGoal('');
  };

  if (!data) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
        Завантаження прогресу...
      </div>
    );
  }

  const g = data.gamification || dashboard.gamification;
  const todayPct = g
    ? Math.min(100, Math.round((g.todayCompletedCount / Math.max(1, g.todayTargetCount)) * 100))
    : 0;
  const maxActivityCompletions = Math.max(
    1,
    ...(g?.recentActivity.map((a) => a.completions) ?? [1])
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
          Прогрес і навички
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Серії входів, бали активності, повторення слів, календар виконання (5 напрямів) та ваші нагороди.
        </p>
      </div>

      {/* Gamification & Daily Activity Overview */}
      {g && (
        <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/80 via-white to-slate-50 p-5 sm:p-6 dark:border-emerald-900/50 dark:from-emerald-950/30 dark:via-slate-900 dark:to-slate-900 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Trophy className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Гейміфікація та щоденна активність
              </h2>
            </div>
            <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200 tabular-nums">
              Всього входів: {g.loginDatesCount} дн.
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 tabular-nums">
            <div className="rounded-xl border border-slate-200/80 bg-white/90 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
              <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <Flame className="h-3.5 w-3.5 text-amber-500" />
                Серія входів
              </p>
              <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-50">
                {g.loginStreak} дн.
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Рекорд: {g.longestStreak} дн.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-white/90 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
              <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <Sparkles className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Бали активності
              </p>
              <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-50">
                {g.points}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                +1 за щоденний вхід і за кожне завдання
              </p>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-white/90 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
              <p className="text-xs text-slate-500 dark:text-slate-400">Виконано сьогодні</p>
              <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-50">
                {g.todayCompletedCount} / {g.todayTargetCount}
              </p>
              <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all dark:bg-emerald-500"
                  style={{ width: `${todayPct}%` }}
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-white/90 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
              <p className="text-xs text-slate-500 dark:text-slate-400">Всього виконано</p>
              <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-50">
                {g.totalCompletedCount}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Повторень слів: {data.repetitionBreakdown?.totalRepetitions ?? 0}
              </p>
            </div>
          </div>

          {data.repetitionBreakdown && (
            <div className="grid grid-cols-3 gap-3 rounded-xl border border-slate-200/80 bg-white/80 p-3.5 text-center dark:border-slate-800 dark:bg-slate-950/40 tabular-nums">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">0 повторень (пріоритет)</p>
                <p className="mt-0.5 text-lg font-bold text-amber-600 dark:text-amber-400">
                  {data.repetitionBreakdown.zero}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">1–2 повторення</p>
                <p className="mt-0.5 text-lg font-bold text-sky-600 dark:text-sky-400">
                  {data.repetitionBreakdown.low}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">3+ повторень</p>
                <p className="mt-0.5 text-lg font-bold text-emerald-600 dark:text-emerald-400">
                  {data.repetitionBreakdown.mastered}
                </p>
              </div>
            </div>
          )}

          {/* 14-day Activity Bar Chart */}
          {g.recentActivity.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Активність за останні 14 днів</span>
                <span>Завершень і балів за день</span>
              </div>
              <div className="grid grid-cols-7 sm:grid-cols-14 gap-1.5 items-end h-28 rounded-xl border border-slate-200/80 bg-white/80 p-3 dark:border-slate-800 dark:bg-slate-950/40 tabular-nums">
                {g.recentActivity.map((day) => {
                  const pct =
                    day.completions > 0
                      ? Math.max(18, Math.round((day.completions / maxActivityCompletions) * 100))
                      : 8;
                  return (
                    <div
                      key={day.date}
                      title={`${day.date}: ${day.completions} вик., ${day.points} балів`}
                      className="flex flex-col items-center justify-end h-full gap-1"
                    >
                      <div className="w-full flex-1 flex items-end">
                        <div
                          className={`w-full rounded-t-md transition-all ${
                            day.completions > 0
                              ? 'bg-emerald-600 dark:bg-emerald-500'
                              : day.points > 0
                                ? 'bg-amber-400/70 dark:bg-amber-500/60'
                                : 'bg-slate-200 dark:bg-slate-800'
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        {day.date.slice(8)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Badges */}
          {g.badges.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <Award className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  Нагороди ({g.badges.filter((b) => b.unlocked).length} / {g.badges.length})
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {g.badges.map((badge) => (
                  <div
                    key={badge.id}
                    className={`rounded-xl border p-3 transition-colors ${
                      badge.unlocked
                        ? 'border-emerald-300 bg-emerald-50/80 dark:border-emerald-800 dark:bg-emerald-950/40'
                        : 'border-slate-200 bg-white/60 opacity-65 dark:border-slate-800 dark:bg-slate-950/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {badge.title}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          badge.unlocked
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {badge.unlocked ? 'Отримано' : 'У процесі'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      {badge.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Streaks KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 tabular-nums">
        {[
          {
            label: 'Англійська B2→C1',
            val: `${dashboard.streaks.english} дн.`,
            sub: `Тем тижня: ${data.lessonsCompleted}`,
          },
          {
            label: 'Йога',
            val: `${dashboard.streaks.yoga} дн.`,
            sub: 'Щоденна відмітка',
          },
          {
            label: 'Дебати',
            val: `${dashboard.streaks.debates} дн.`,
            sub: `${data.debates.sessionsCount} сесій · ${data.debates.totalMinutes} хв`,
          },
          {
            label: 'Щось нове',
            val: `${dashboard.streaks.selfDev} дн.`,
            sub: `Нотаток: ${data.selfDev.entriesCount}`,
          },
          {
            label: 'Сценаристика',
            val: `${dashboard.streaks.screenwriting} дн.`,
            sub: `Розборів: ${data.screenwriting.analysesCount}`,
          },
          {
            label: 'Завдання й дедлайни',
            val: `${data.tasksCompleted} вик.`,
            sub: `Активних: ${data.tasksOpen}`,
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <p className="text-xs text-slate-500 dark:text-slate-400">{kpi.label}</p>
            <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-50">{kpi.val}</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{kpi.sub}</p>
          </div>
        ))}
      </div>

      {/* Calendar Heatmap (last 28 days) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Календар виконання (останні дні)</h2>
          <span className="text-xs text-slate-500">0–5 напрямів на день</span>
        </div>
        {data.plans.length === 0 ? (
          <p className="text-xs text-slate-500">Поки немає записів активності.</p>
        ) : (
          <div className="grid grid-cols-7 gap-2 tabular-nums">
            {data.plans
              .slice(0, 28)
              .reverse()
              .map((p) => {
                const count = [
                  p.englishDone,
                  p.yogaDone,
                  p.debatesDone,
                  p.selfDevDone,
                  p.scriptDone,
                ].filter(Boolean).length;
                const bg =
                  count === 5
                    ? 'bg-emerald-700 text-white'
                    : count >= 3
                      ? 'bg-emerald-200 text-emerald-950 dark:bg-emerald-900/70 dark:text-emerald-100'
                      : count >= 1
                        ? 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
                        : 'bg-slate-100 text-slate-400 dark:bg-slate-950 dark:text-slate-600';
                return (
                  <div
                    key={p.date}
                    title={`${p.date}: ${count}/5`}
                    className={`rounded-xl p-2 text-center text-xs font-medium ${bg}`}
                  >
                    <span className="block">{p.date.slice(5)}</span>
                    <span className="block text-[10px] opacity-80">{count}/5</span>
                  </div>
                );
              })}
          </div>
        )}
      </div>

      {/* Word Statuses & Accuracy + Debates / Self-dev */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Прогрес слів за статусами</h2>
            <span className="text-xs text-slate-500 tabular-nums">
              +{data.newWordsWeek} за тиждень
            </span>
          </div>
          <div className="space-y-2.5 tabular-nums">
            {Object.entries(data.statusCounts).map(([status, cnt]) => {
              const total = Object.values(data.statusCounts).reduce((a, b) => a + b, 0) || 1;
              const pct = Math.round((cnt / total) * 100);
              return (
                <div key={status} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="capitalize font-medium text-slate-700 dark:text-slate-300">
                      {status}
                    </span>
                    <span className="text-slate-500">
                      {cnt} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-700 dark:bg-emerald-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {data.hardestWords.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
              <p className="text-xs font-semibold text-slate-500 mb-2">
                Найскладніші слова («не знаю» / часті помилки):
              </p>
              <p className="text-sm text-slate-800 dark:text-slate-200">
                {data.hardestWords.map((w) => `${w.en} (${w.uk})`).join(' · ')}
              </p>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <h2 className="text-base font-semibold">Точність вправ, дебати та «Щось нове»</h2>
          {data.accuracyByType.length === 0 ? (
            <p className="text-xs text-slate-500">
              Виконайте перші вправи зі слів або перекладу, щоб побачити статистику точності.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm tabular-nums">
              {data.accuracyByType.map((item) => (
                <li key={item.type} className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-700 dark:text-slate-300">{item.type}</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {item.accuracy}% ({item.total} спроб)
                  </span>
                </li>
              ))}
            </ul>
          )}

          {data.debates.recent.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
              <p className="text-xs font-semibold text-slate-500 mb-2">
                Останні сесії дебатів:
              </p>
              <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                {data.debates.recent.slice(0, 4).map((d) => (
                  <li key={d.id}>
                    {d.date} · {d.durationMinutes} хв · {d.topic}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {data.selfDev.recent.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
              <p className="text-xs font-semibold text-slate-500 mb-2">
                Останні нотатки «Щось нове»:
              </p>
              <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                {data.selfDev.recent.slice(0, 4).map((e) => (
                  <li key={e.id}>
                    {e.date} · {e.insight.slice(0, 70)}{e.insight.length > 70 ? '...' : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* Sunday Weekly Review */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <h2 className="text-base font-semibold">Щонедільний огляд тижня</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-slate-500 mb-1">Що вийшло цього тижня?</label>
            <textarea
              rows={2}
              value={sundayWentWell}
              onChange={(e) => setSundayWentWell(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Що було важко?</label>
            <textarea
              rows={2}
              value={sundayHard}
              onChange={(e) => setSundayHard(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Одна ціль на наступний тиждень</label>
            <textarea
              rows={2}
              value={sundayGoal}
              onChange={(e) => setSundayGoal(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={handleSaveSundayReview}
            className="min-h-[44px] rounded-xl bg-slate-900 px-5 text-sm font-medium text-white dark:bg-slate-100 dark:text-slate-900"
          >
            Зберегти огляд у нотатки
          </button>
          {sundaySaved && (
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              Збережено в «Нотатки» ✓
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
