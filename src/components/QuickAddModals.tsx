import React, { useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import { X } from 'lucide-react';

export type TaskTrack = 'english' | 'yoga' | 'debates' | 'self_dev' | 'screenwriting' | 'general';

const TRACK_OPTIONS: Array<{ id: TaskTrack; label: string }> = [
  { id: 'general', label: 'Загальне' },
  { id: 'english', label: 'Англійська B2→C1' },
  { id: 'yoga', label: 'Йога' },
  { id: 'debates', label: 'Дебати' },
  { id: 'self_dev', label: 'Щось нове' },
  { id: 'screenwriting', label: 'Сценаристика' },
];

interface QuickTaskModalProps {
  defaultDate: string;
  defaultTrack?: TaskTrack;
  onClose: () => void;
  onSaved: () => void;
}

export const QuickTaskModal: React.FC<QuickTaskModalProps> = ({
  defaultDate,
  defaultTrack = 'general',
  onClose,
  onSaved,
}) => {
  const [title, setTitle] = useState('');
  const [track, setTrack] = useState<TaskTrack>(defaultTrack);
  const [scheduledDate, setScheduledDate] = useState(defaultDate);
  const [deadlineDate, setDeadlineDate] = useState(defaultDate);
  const [deadlineTime, setDeadlineTime] = useState('20:00');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Введіть назву завдання.');
      return;
    }
    if (!deadlineDate || !deadlineTime) {
      setError('Дедлайн (дата і час) є обов’язковим для кожного завдання.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          track,
          scheduledDate,
          deadlineAt: `${deadlineDate}T${deadlineTime}`,
          note: note.trim() || null,
        }),
      });
      onSaved();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Не вдалося зберегти завдання');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <form
        onSubmit={handleSave}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900 dark:text-slate-50">
            Додати завдання з дедлайном
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700"
            aria-label="Закрити"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Що потрібно зробити *
            </label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Напр.: Подивитися лекцію та виписати 3 тези"
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Напрям
              </label>
              <select
                value={track}
                onChange={(e) => setTrack(e.target.value as TaskTrack)}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {TRACK_OPTIONS.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                День виконання *
              </label>
              <input
                type="date"
                value={scheduledDate}
                onChange={(e) => {
                  setScheduledDate(e.target.value);
                  if (!deadlineDate || deadlineDate < e.target.value) {
                    setDeadlineDate(e.target.value);
                  }
                }}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Обов’язковий дедлайн (дата і час) *
            </label>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="date"
                value={deadlineDate}
                onChange={(e) => setDeadlineDate(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="time"
                value={deadlineTime}
                onChange={(e) => setDeadlineTime(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Нотатка до завдання (за бажанням)
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Деталі, контекст або критерій виконання..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>

        {error && (
          <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-600 dark:border-slate-700 dark:text-slate-300"
          >
            Скасувати
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {saving ? 'Збереження...' : 'Зберегти завдання'}
          </button>
        </div>
      </form>
    </div>
  );
};

interface QuickNoteModalProps {
  defaultDate: string;
  defaultTrack?: TaskTrack;
  defaultTitle?: string;
  onClose: () => void;
  onSaved: () => void;
}

export const QuickNoteModal: React.FC<QuickNoteModalProps> = ({
  defaultDate,
  defaultTrack = 'general',
  defaultTitle = '',
  onClose,
  onSaved,
}) => {
  const [title, setTitle] = useState(defaultTitle);
  const [track, setTrack] = useState<TaskTrack>(defaultTrack);
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    setSaving(true);
    try {
      await apiFetch('/api/notes', {
        method: 'POST',
        body: JSON.stringify({
          date: defaultDate,
          track,
          title: title.trim() || null,
          content: content.trim(),
        }),
      });
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <form
        onSubmit={handleSave}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900 dark:text-slate-50">Швидка нотатка</h3>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700"
            aria-label="Закрити"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3">
          <select
            value={track}
            onChange={(e) => setTrack(e.target.value as TaskTrack)}
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            {TRACK_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Заголовок (за бажанням)"
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <textarea
            rows={4}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Запиши інсайт, думку або спостереження..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-600 dark:border-slate-700 dark:text-slate-300"
          >
            Скасувати
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
          >
            {saving ? 'Збереження...' : 'Зберегти нотатку'}
          </button>
        </div>
      </form>
    </div>
  );
};
