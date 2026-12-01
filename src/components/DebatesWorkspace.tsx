import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import type { DashboardResponse, DebateItem } from '../types/app.ts';
import { QuickNoteModal, QuickTaskModal } from './QuickAddModals.tsx';
import { ArrowLeft, CheckCircle2, FileText, MessageCircle, Plus, Trash2 } from 'lucide-react';

interface DebatesWorkspaceProps {
  dashboard: DashboardResponse;
  onBack: () => void;
  onRefresh: () => void;
}

export const DebatesWorkspace: React.FC<DebatesWorkspaceProps> = ({
  dashboard,
  onBack,
  onRefresh,
}) => {
  const [items, setItems] = useState<DebateItem[]>([]);
  const [topic, setTopic] = useState('');
  const [partnerOrFormat, setPartnerOrFormat] = useState('Англійський клуб / 1-на-1');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [insights, setInsights] = useState('');
  const [newPhrases, setNewPhrases] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [showNoteModal, setShowNoteModal] = useState(false);

  const loadDebates = async () => {
    const res = await apiFetch<DebateItem[]>('/api/debates');
    setItems(res);
  };

  useEffect(() => {
    loadDebates();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim() || !insights.trim()) return;
    setSaving(true);
    setFeedback(null);
    try {
      await apiFetch('/api/debates', {
        method: 'POST',
        body: JSON.stringify({
          date: dashboard.today,
          topic: topic.trim(),
          partnerOrFormat: partnerOrFormat.trim() || null,
          durationMinutes,
          insights: insights.trim(),
          newPhrases: newPhrases.trim() || null,
        }),
      });
      setTopic('');
      setInsights('');
      setNewPhrases('');
      setFeedback('Сесію дебатів збережено, інсайти додано в Нотатки!');
      await loadDebates();
      onRefresh();
    } catch (err: unknown) {
      setFeedback(err instanceof Error ? err.message : 'Помилка збереження');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    await apiFetch(`/api/debates/${id}`, { method: 'DELETE' });
    await loadDebates();
  };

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
              Дебати · 1 година спілкування
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Сьогодні: {dashboard.todayDebatesMinutes} хв · {dashboard.todayPlan.debatesDone ? 'Пройшла' : 'У плані'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowTaskModal(true)}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800"
          >
            <Plus className="h-4 w-4" />
            Додати завдання
          </button>
          <button
            onClick={() => setShowNoteModal(true)}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <FileText className="h-4 w-4" />
            Нотатка
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <form
          onSubmit={handleSave}
          className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4"
        >
          <div className="flex items-center gap-2">
            <MessageCircle className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
            <h2 className="text-base font-bold">Записати 1 годину дебатів та інсайти</h2>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Тема розмови / дискусії *</label>
              <input
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Напр.: Чи замінить ШІ автентичний авторський голос у медіа?"
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Формат / співрозмовник</label>
                <input
                  value={partnerOrFormat}
                  onChange={(e) => setPartnerOrFormat(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Тривалість (хв)</label>
                <input
                  type="number"
                  min={15}
                  max={240}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value) || 60)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">
                Головні інсайти, аргументи та що спрацювало *
              </label>
              <textarea
                rows={4}
                value={insights}
                onChange={(e) => setInsights(e.target.value)}
                placeholder="Яка аргументація переконала? Де виникли складнощі з часами, артиклями чи запитаннями?"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">
                Влучні фрази або конструкції з розмови (за бажанням)
              </label>
              <textarea
                rows={2}
                value={newPhrases}
                onChange={(e) => setNewPhrases(e.target.value)}
                placeholder="Напр.: To put it differently..., Wouldn't it be more accurate to..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          {feedback && (
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{feedback}</p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            <CheckCircle2 className="h-4 w-4" />
            {saving ? 'Збереження...' : 'Зберегти дебати та зарахувати день'}
          </button>
        </form>

        <div className="lg:col-span-6 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-3">
            <h2 className="text-base font-bold">Історія дебатів та інсайтів ({items.length})</h2>
            {items.length === 0 ? (
              <p className="text-sm text-slate-500">
                Поки немає записів. Після години спілкування зафіксуй головну думку та аргументи тут.
              </p>
            ) : (
              <div className="space-y-3">
                {items.map((item) => (
                  <article
                    key={item.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {item.date} · {item.durationMinutes} хв {item.partnerOrFormat ? `· ${item.partnerOrFormat}` : ''}
                        </p>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                          {item.topic}
                        </h3>
                      </div>
                      <button
                        onClick={() => handleDelete(item.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600"
                        aria-label="Видалити запис"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                      {item.insights}
                    </p>
                    {item.newPhrases && (
                      <p className="text-xs text-emerald-700 dark:text-emerald-400 pt-1">
                        Фрази: {item.newPhrases}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {showTaskModal && (
        <QuickTaskModal
          defaultDate={dashboard.today}
          defaultTrack="debates"
          onClose={() => setShowTaskModal(false)}
          onSaved={onRefresh}
        />
      )}
      {showNoteModal && (
        <QuickNoteModal
          defaultDate={dashboard.today}
          defaultTrack="debates"
          onClose={() => setShowNoteModal(false)}
          onSaved={onRefresh}
        />
      )}
    </div>
  );
};
