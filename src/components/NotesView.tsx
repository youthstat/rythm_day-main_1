import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import { Plus, Search, Trash2 } from 'lucide-react';

interface NoteItem {
  id: number;
  date: string;
  track: string;
  title: string | null;
  content: string;
}

const TRACK_LABELS: Record<string, string> = {
  all: 'Усі',
  english: 'Англійська B2→C1',
  yoga: 'Йога',
  debates: 'Дебати',
  self_dev: 'Щось нове',
  screenwriting: 'Сценаристика',
  weekly_review: 'Огляд тижня',
  general: 'Загальне',
};

export const NotesView: React.FC = () => {
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [search, setSearch] = useState('');
  const [trackFilter, setTrackFilter] = useState('all');

  const [newTitle, setNewTitle] = useState('');
  const [newTrack, setNewTrack] = useState('general');
  const [newContent, setNewContent] = useState('');
  const [saving, setSaving] = useState(false);

  const loadNotes = async () => {
    const res = await apiFetch<NoteItem[]>('/api/notes');
    setNotes(res);
  };

  useEffect(() => {
    loadNotes();
  }, []);

  const handleCreate = async () => {
    if (!newContent.trim()) return;
    setSaving(true);
    try {
      await apiFetch('/api/notes', {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle.trim() || null,
          track: newTrack,
          content: newContent.trim(),
        }),
      });
      setNewTitle('');
      setNewContent('');
      await loadNotes();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    await apiFetch(`/api/notes/${id}`, { method: 'DELETE' });
    await loadNotes();
  };

  const filtered = notes.filter((n) => {
    const matchTrack = trackFilter === 'all' || n.track === trackFilter;
    const q = search.trim().toLowerCase();
    const matchQ =
      !q ||
      (n.title || '').toLowerCase().includes(q) ||
      n.content.toLowerCase().includes(q);
    return matchTrack && matchQ;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
          Нотатки
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Усі записи з розділу «Щось нове», дебатів, англійської, сценаристики, йоги та тижневих підсумків.
        </p>
      </div>

      {/* Add Note */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Заголовок (за бажанням)"
            className="sm:col-span-2 min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <select
            value={newTrack}
            onChange={(e) => setNewTrack(e.target.value)}
            className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            {Object.entries(TRACK_LABELS)
              .filter(([k]) => k !== 'all')
              .map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
          </select>
        </div>
        <textarea
          rows={3}
          value={newContent}
          onChange={(e) => setNewContent(e.target.value)}
          placeholder="Текст нотатки..."
          className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm dark:border-slate-700 dark:bg-slate-950"
        />
        <button
          onClick={handleCreate}
          disabled={saving}
          className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800"
        >
          <Plus className="h-4 w-4" />
          {saving ? 'Збереження...' : 'Додати нотатку'}
        </button>
      </div>

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Пошук у нотатках..."
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 text-sm dark:border-slate-800 dark:bg-slate-900"
          />
        </div>
        <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
          {Object.entries(TRACK_LABELS).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setTrackFilter(k)}
              className={`min-h-[36px] rounded-lg px-3 text-xs font-medium whitespace-nowrap ${
                trackFilter === k
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Notes List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filtered.length === 0 ? (
          <div className="md:col-span-2 rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
            Нотаток не знайдено.
          </div>
        ) : (
          filtered.map((n) => (
            <article
              key={n.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {n.date} · {TRACK_LABELS[n.track] || n.track}
                    </p>
                    {n.title && (
                      <h3 className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">
                        {n.title}
                      </h3>
                    )}
                  </div>
                  <button
                    onClick={() => handleDelete(n.id)}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600"
                    aria-label="Видалити нотатку"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <p className="mt-2.5 text-sm leading-relaxed text-slate-700 whitespace-pre-wrap dark:text-slate-300">
                  {n.content}
                </p>
              </div>
            </article>
          ))
        )}
      </div>
    </div>
  );
};
