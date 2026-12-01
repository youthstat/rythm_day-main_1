import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import type { DeveloperProposalItem } from '../types/app.ts';
import {
  Check,
  CheckCircle2,
  Circle,
  Code2,
  Copy,
  Lock,
  Plus,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';

interface DeveloperWindowModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const DeveloperWindowModal: React.FC<DeveloperWindowModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [unlocked, setUnlocked] = useState(false);
  const [password, setPassword] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [proposals, setProposals] = useState<DeveloperProposalItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [showAllInCommaList, setShowAllInCommaList] = useState(false);
  const [copied, setCopied] = useState(false);

  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('Граматика');
  const [newDetails, setNewDetails] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadProposals = async () => {
    setLoading(true);
    try {
      const rows = await apiFetch<DeveloperProposalItem[]>('/api/developer/proposals');
      setProposals(Array.isArray(rows) ? rows : []);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Не вдалося завантажити пропозиції');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && unlocked) {
      void loadProposals();
    }
  }, [isOpen, unlocked]);

  const commaSeparatedText = useMemo(() => {
    const filtered = showAllInCommaList
      ? proposals
      : proposals.filter((p) => p.status !== 'done');
    return filtered.map((p) => p.title.trim()).filter(Boolean).join(', ');
  }, [proposals, showAllInCommaList]);

  if (!isOpen) return null;

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifying(true);
    setAuthError(null);
    try {
      await apiFetch('/api/developer/verify', {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      setUnlocked(true);
      setPassword('');
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Невірний пароль розробника');
    } finally {
      setVerifying(false);
    }
  };

  const handleCopyCommaList = async () => {
    if (!commaSeparatedText) return;
    try {
      await navigator.clipboard.writeText(commaSeparatedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const handleAddProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setSaving(true);
    setFormError(null);
    try {
      await apiFetch('/api/developer/proposals', {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle.trim(),
          category: newCategory,
          details: newDetails.trim() || undefined,
          source: 'developer_window',
        }),
      });
      setNewTitle('');
      setNewDetails('');
      await loadProposals();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Не вдалося додати запис');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (item: DeveloperProposalItem) => {
    const nextStatus = item.status === 'done' ? 'pending' : 'done';
    await apiFetch(`/api/developer/proposals/${item.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    await loadProposals();
  };

  const handleDelete = async (id: number) => {
    await apiFetch(`/api/developer/proposals/${id}`, { method: 'DELETE' });
    await loadProposals();
  };

  const pendingCount = proposals.filter((p) => p.status !== 'done').length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Вікно розробника"
    >
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Code2 className="h-5 w-5 text-emerald-400 shrink-0" />
            <div>
              <h2 className="text-lg font-bold text-slate-50">Вікно розробника</h2>
              <p className="text-xs text-slate-400">
                Пропозиції блоків, нових правил і покращень із бази даних
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {unlocked && (
              <button
                onClick={() => setUnlocked(false)}
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 text-xs font-medium text-slate-300 hover:bg-slate-800 whitespace-nowrap"
              >
                <Lock className="h-3.5 w-3.5" />
                Заблокувати
              </button>
            )}
            <button
              onClick={onClose}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              aria-label="Закрити вікно розробника"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {!unlocked ? (
          <form
            onSubmit={handleVerify}
            className="rounded-xl border border-slate-800 bg-slate-950/70 p-6 space-y-4 max-w-md mx-auto"
          >
            <div className="flex items-center gap-2.5 text-slate-200">
              <Lock className="h-4 w-4 text-emerald-400" />
              <p className="text-sm font-semibold">Введи пароль розробника (з конфігурації)</p>
            </div>

            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Пароль розробника..."
              autoFocus
              className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-sm text-slate-100 focus:border-emerald-500 focus:outline-none"
            />

            {authError && <p className="text-xs font-medium text-rose-400">{authError}</p>}

            <button
              type="submit"
              disabled={verifying || !password.trim()}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-60"
            >
              <Unlock className="h-4 w-4" />
              {verifying ? 'Перевірка...' : 'Відкрити пропозиції'}
            </button>
          </form>
        ) : (
          <div className="space-y-5">
            {/* Comma-Separated Summary Card */}
            <div className="rounded-xl border border-emerald-900/70 bg-emerald-950/20 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-emerald-300">
                    Усі пропозиції створення через кому ({showAllInCommaList ? proposals.length : pendingCount})
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Зберігається в базі даних та автоматично поповнюється з нових фідбеків репетитора
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setShowAllInCommaList((v) => !v)}
                    className="min-h-[34px] rounded-lg border border-slate-700 px-3 text-xs font-medium text-slate-300 hover:bg-slate-800 whitespace-nowrap"
                  >
                    {showAllInCommaList ? 'Лише в черзі' : 'Показати всі'}
                  </button>
                  <button
                    onClick={handleCopyCommaList}
                    disabled={!commaSeparatedText}
                    className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 text-xs font-semibold text-slate-900 hover:bg-slate-200 disabled:opacity-50 whitespace-nowrap"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Скопійовано' : 'Копіювати'}
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950 p-3.5 text-sm leading-relaxed text-slate-100 select-all">
                {loading
                  ? 'Завантаження пропозицій...'
                  : commaSeparatedText || 'Поки немає активних пропозицій для створення.'}
              </div>
            </div>

            {/* Add New Proposal */}
            <form
              onSubmit={handleAddProposal}
              className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3"
            >
              <p className="text-xs font-bold text-slate-200">
                Додати нову пропозицію блоку або правила в базу
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Що потрібно створити (напр. Тренажер інверсії C1)"
                  className="sm:col-span-2 min-h-[42px] rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-sm text-slate-100"
                />
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="min-h-[42px] rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs font-medium text-slate-200"
                >
                  <option value="Граматика">Граматика</option>
                  <option value="Фідбек репетитора">Фідбек репетитора</option>
                  <option value="Лексика B2→C1">Лексика B2→C1</option>
                  <option value="Блок вправ">Блок вправ</option>
                  <option value="Функціонал">Функціонал</option>
                </select>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  value={newDetails}
                  onChange={(e) => setNewDetails(e.target.value)}
                  placeholder="Короткий опис або контекст (необов’язково)..."
                  className="flex-1 min-h-[40px] rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-xs text-slate-200"
                />
                <button
                  type="submit"
                  disabled={saving || !newTitle.trim()}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-60 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {saving ? 'Збереження...' : 'Додати в базу'}
                </button>
              </div>
              {formError && <p className="text-xs text-rose-400">{formError}</p>}
            </form>

            {/* Proposals List Management */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-400">
                Керування списком у базі ({proposals.length})
              </p>
              {proposals.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-400">
                  Список порожній. Додай пропозицію вище або завантаж новий фідбек репетитора.
                </div>
              ) : (
                <ul className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-950/40">
                  {proposals.map((item) => (
                    <li key={item.id} className="p-3.5 flex items-start justify-between gap-3">
                      <button
                        onClick={() => handleToggleStatus(item)}
                        className="mt-0.5 text-slate-400 hover:text-emerald-400 shrink-0"
                        aria-label={item.status === 'done' ? 'Повернути в чергу' : 'Позначити створеним'}
                      >
                        {item.status === 'done' ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <Circle className="h-4 w-4" />
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-sm font-semibold ${
                            item.status === 'done' ? 'line-through text-slate-500' : 'text-slate-100'
                          }`}
                        >
                          {item.title}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-400">
                          {item.category} · джерело: {item.source === 'tutor_feedback' ? 'фідбек репетитора' : item.source === 'grammar_guide' ? 'нова граматика' : 'користувач'} ·{' '}
                          {item.status === 'done' ? 'створено' : 'потрібно створити'}
                        </p>
                        {item.details && (
                          <p className="mt-1 text-xs text-slate-400">{item.details}</p>
                        )}
                      </div>
                      <button
                        onClick={() => handleDelete(item.id)}
                        className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-800 hover:text-rose-400 shrink-0"
                        aria-label="Видалити пропозицію"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
