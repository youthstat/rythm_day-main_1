import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import type { DashboardResponse, SelfDevEntryItem } from '../types/app.ts';
import { QuickTaskModal } from './QuickAddModals.tsx';
import { ArrowLeft, CheckCircle2, Circle, Plus, Sparkles, StickyNote, Trash2 } from 'lucide-react';

interface SelfDevWorkspaceProps {
  dashboard: DashboardResponse;
  onBack: () => void;
  onRefresh: () => void;
}

export const SelfDevWorkspace: React.FC<SelfDevWorkspaceProps> = ({
  dashboard,
  onBack,
  onRefresh,
}) => {
  const [entries, setEntries] = useState<SelfDevEntryItem[]>([]);
  const [noteText, setNoteText] = useState('');
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [showTaskModal, setShowTaskModal] = useState(false);

  const loadEntries = async () => {
    const res = await apiFetch<SelfDevEntryItem[]>('/api/self-dev');
    setEntries(res);
  };

  useEffect(() => {
    loadEntries();
  }, []);

  const handleToggleDone = async () => {
    setToggling(true);
    setFeedback(null);
    try {
      await apiFetch('/api/self-dev/toggle', {
        method: 'POST',
        body: JSON.stringify({ done: !dashboard.todayPlan.selfDevDone }),
      });
      onRefresh();
    } finally {
      setToggling(false);
    }
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    setSaving(true);
    setFeedback(null);
    try {
      await apiFetch('/api/self-dev', {
        method: 'POST',
        body: JSON.stringify({
          date: dashboard.today,
          title: 'Щось нове',
          category: 'щось нове',
          insight: noteText.trim(),
        }),
      });
      setNoteText('');
      setFeedback('Нотатку збережено і день «Щось нове» позначено виконаним ✓');
      await loadEntries();
      onRefresh();
    } catch (err: unknown) {
      setFeedback(err instanceof Error ? err.message : 'Помилка збереження');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    await apiFetch(`/api/self-dev/${id}`, { method: 'DELETE' });
    await loadEntries();
  };

  const doneToday = dashboard.todayPlan.selfDevDone;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
            aria-label="Назад"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50">
              Щось нове
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {doneToday ? 'Сьогодні виконано ✓' : 'У плані на сьогодні'} · Нотаток за день: {dashboard.todaySelfDevCount}
            </p>
          </div>
        </div>

        <button
          onClick={() => setShowTaskModal(true)}
          className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800"
        >
          <Plus className="h-4 w-4" />
          Додати завдання
        </button>
      </div>

      {/* One-tap daily check-in */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <Sparkles className="h-5 w-5 text-emerald-700 dark:text-emerald-400 mt-0.5 shrink-0" />
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Щоденна відмітка
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              За бажанням можна просто позначити день виконаним або залишити коротку нотатку нижче.
            </p>
          </div>
        </div>
        <button
          onClick={handleToggleDone}
          disabled={toggling}
          className={`min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
            doneToday
              ? 'bg-emerald-700 text-white hover:bg-emerald-800'
              : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200'
          }`}
        >
          {doneToday ? (
            <>
              <CheckCircle2 className="h-4 w-4" />
              Виконано сьогодні ✓ (зняти)
            </>
          ) : (
            <>
              <Circle className="h-4 w-4" />
              Позначити: сьогодні було щось нове
            </>
          )}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <form
          onSubmit={handleSaveNote}
          className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4"
        >
          <div className="flex items-center gap-2">
            <StickyNote className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
            <h2 className="text-base font-bold">Нотатка</h2>
          </div>

          <textarea
            rows={5}
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="Запиши коротку нотатку..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm dark:border-slate-700 dark:bg-slate-950"
          />

          {feedback && (
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{feedback}</p>
          )}

          <button
            type="submit"
            disabled={saving || !noteText.trim()}
            className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900"
          >
            <CheckCircle2 className="h-4 w-4" />
            {saving ? 'Збереження...' : 'Зберегти нотатку'}
          </button>
        </form>

        <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-3">
          <h2 className="text-base font-bold">Мої нотатки ({entries.length})</h2>
          {entries.length === 0 ? (
            <p className="text-sm text-slate-500">
              Нотаток поки немає.
            </p>
          ) : (
            <div className="space-y-3">
              {entries.map((entry) => (
                <article
                  key={entry.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs text-slate-500 tabular-nums">{entry.date}</p>
                    <button
                      onClick={() => handleDelete(entry.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600"
                      aria-label="Видалити нотатку"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                    {entry.insight}
                  </p>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>

      {showTaskModal && (
        <QuickTaskModal
          defaultDate={dashboard.today}
          defaultTrack="self_dev"
          onClose={() => setShowTaskModal(false)}
          onSaved={onRefresh}
        />
      )}
    </div>
  );
};
