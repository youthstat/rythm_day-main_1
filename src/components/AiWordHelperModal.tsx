import React, { useEffect, useRef, useState } from 'react';
import { apiFetch, speakEnglishWord } from '../lib/api.ts';
import {
  analyzeWordWithAi,
  buildWordPayloadFromAiAnalysis,
  checkAiServerStatus,
  type AiServerStatus,
  type AiWordAnalysis,
} from '../lib/aiWordAssistant.ts';
import { findWordEquivalent } from '../lib/wordMatcherFormula.ts';
import type { WordItem } from '../types/app.ts';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Eraser,
  Loader2,
  MessageCircle,
  Plus,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';

interface AiWordHelperModalProps {
  open: boolean;
  aiEnabled: boolean;
  accent: 'US' | 'UK';
  initialQuery?: string;
  onToggleAi: (enabled: boolean) => Promise<void> | void;
  onClose: () => void;
  onWordAdded: () => void;
}

const SAMPLE_SLANG_PROMPTS = [
  'lowkey',
  'ghost someone',
  'no cap',
  'spill the tea',
  'read the room',
  'забити на щось',
];

const REGISTER_STYLE: Record<string, { label: string; cls: string }> = {
  сленг: {
    label: 'Сленг',
    cls: 'border-amber-600/70 bg-amber-950/60 text-amber-200',
  },
  розмовне: {
    label: 'Розмовне',
    cls: 'border-sky-600/70 bg-sky-950/60 text-sky-200',
  },
  грубе: {
    label: 'Грубе / 18+',
    cls: 'border-rose-700/80 bg-rose-950/60 text-rose-200',
  },
  офіційне: {
    label: 'Офіційне',
    cls: 'border-indigo-700/70 bg-indigo-950/60 text-indigo-200',
  },
  застаріле: {
    label: 'Застаріле',
    cls: 'border-slate-700 bg-slate-800 text-slate-300',
  },
  нейтральне: {
    label: 'Нейтральне',
    cls: 'border-emerald-700/70 bg-emerald-950/50 text-emerald-200',
  },
};

export const AiWordHelperModal: React.FC<AiWordHelperModalProps> = ({
  open,
  aiEnabled,
  accent,
  initialQuery = '',
  onToggleAi,
  onClose,
  onWordAdded,
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [contextInput, setContextInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AiWordAnalysis | null>(null);
  const [existingMatch, setExistingMatch] = useState<WordItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [recentHistory, setRecentHistory] = useState<AiWordAnalysis[]>([]);
  const [serverStatus, setServerStatus] = useState<AiServerStatus | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    if (initialQuery.trim()) {
      setQuery(initialQuery.trim());
    }
    setError(null);
    if (aiEnabled) {
      void checkAiServerStatus().then(setServerStatus);
      window.setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open, aiEnabled, initialQuery]);

  if (!open) return null;

  const checkDuplicateLocally = async (enTerm: string, pos: string) => {
    try {
      const words = await apiFetch<WordItem[]>('/api/words');
      const match = enTerm ? findWordEquivalent(enTerm, pos, words, { allowFuzzy: false }) : null;
      setExistingMatch(match?.word || null);
    } catch {
      setExistingMatch(null);
    }
  };

  const runLookup = async (overrideQuery?: string) => {
    const target = (overrideQuery ?? query).trim();
    if (!target) {
      setError('Введи слово, фразу або сленг.');
      return;
    }
    if (!aiEnabled) {
      setError('Спочатку увімкни AI перемикачем зверху.');
      return;
    }
    setQuery(target);
    setLoading(true);
    setError(null);
    setSavedNotice(null);
    setExistingMatch(null);
    try {
      const { analysis: result } = await analyzeWordWithAi({
        query: target,
        context: contextInput.trim(),
        accent,
      });
      setAnalysis(result);
      setRecentHistory((prev) => {
        const deduped = prev.filter(
          (item) => item.en.toLowerCase() !== result.en.toLowerCase()
        );
        return [result, ...deduped].slice(0, 6);
      });
      await checkDuplicateLocally(result.en, result.partOfSpeech);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Не вдалося проаналізувати слово.');
    } finally {
      setLoading(false);
    }
  };

  const handleAddToDatabase = async (updateExisting = false) => {
    if (!analysis || saving) return;
    setSaving(true);
    setError(null);
    try {
      const payload = buildWordPayloadFromAiAnalysis(analysis, {
        whereFound: contextInput.trim() || undefined,
        allowAppendMeaning: updateExisting,
      });
      await apiFetch('/api/words', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setSavedNotice(
        updateExisting
          ? `Слово «${analysis.en}» оновлено в базі слів.`
          : `Слово «${analysis.en}» додано до бази слів!`
      );
      setExistingMatch(null);
      onWordAdded();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Не вдалося зберегти слово.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSwitch = async () => {
    const next = !aiEnabled;
    setError(null);
    await onToggleAi(next);
    if (next) {
      const st = await checkAiServerStatus();
      setServerStatus(st);
      window.setTimeout(() => inputRef.current?.focus(), 60);
    }
  };

  const regMeta = analysis
    ? REGISTER_STYLE[analysis.register] || REGISTER_STYLE.розмовне
    : null;

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="AI перекладач слів і сленгу"
    >
      <div className="w-full max-w-xl max-h-[88dvh] flex flex-col rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`inline-flex h-8 w-8 items-center justify-center rounded-xl shrink-0 ${
                aiEnabled
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              <Sparkles className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-50 truncate">
                AI Словник і Сленг
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Переклад, відтінки й коли зустрічається
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              role="switch"
              aria-checked={aiEnabled}
              onClick={() => void handleToggleSwitch()}
              className={`min-h-[32px] inline-flex items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors ${
                aiEnabled
                  ? 'border-emerald-600/80 bg-emerald-700 text-white hover:bg-emerald-600'
                  : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  aiEnabled ? 'bg-white' : 'bg-slate-500'
                }`}
              />
              {aiEnabled ? 'AI Увімк.' : 'AI Вимк.'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрити"
              className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {!aiEnabled ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-5 text-center space-y-3">
              <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
                <Sparkles className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-100">
                  Штучний інтелект зараз вимкнений
                </p>
                <p className="text-xs text-slate-400 leading-relaxed max-w-sm mx-auto">
                  Увімкни AI, щоб миттєво розбирати розмовні фрази, сленг, ідіоми та дізнаватися,
                  де й коли носії їх вживають — і додавати слово в базу однією кнопкою.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleToggleSwitch()}
                className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 text-xs font-semibold text-white hover:bg-emerald-600"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Увімкнути AI
              </button>
            </div>
          ) : (
            <>
              {serverStatus && !serverStatus.reachable && (
                <div className="rounded-xl border border-amber-800/80 bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-100 leading-relaxed">
                  AI-сервер недоступний на цьому домені (статичний GitHub Pages не виконує бекенд).
                  Відкрий застосунок через Google Cloud — там і сторінки швидші, і AI працює одразу.
                </div>
              )}

              {serverStatus && serverStatus.reachable && !serverStatus.available && (
                <div className="rounded-xl border border-amber-800/80 bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-100 leading-relaxed">
                  Сервер підключено, але ключ AI ще не прив’язаний у{' '}
                  <strong>Settings &gt; Secrets</strong>.
                </div>
              )}

              {/* Search Form */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runLookup();
                }}
                className="space-y-2.5"
              >
                <div className="flex gap-2">
                  <div className="relative flex-1 min-w-0">
                    <input
                      ref={inputRef}
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Слово, сленг або фраза (EN чи UK)..."
                      className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 pr-9 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-600 focus:outline-none"
                    />
                    {query && (
                      <button
                        type="button"
                        onClick={() => {
                          setQuery('');
                          setContextInput('');
                          setAnalysis(null);
                          setError(null);
                          setSavedNotice(null);
                          inputRef.current?.focus();
                        }}
                        aria-label="Очистити"
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-white"
                      >
                        <Eraser className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={loading || !query.trim()}
                    className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-50 shrink-0"
                  >
                    {loading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    {loading ? 'Аналіз...' : 'Розібрати'}
                  </button>
                </div>

                <input
                  type="text"
                  value={contextInput}
                  onChange={(e) => setContextInput(e.target.value)}
                  placeholder="Де почула / контекст (необов’язково): серіал, переписка, робота..."
                  className="min-h-[36px] w-full rounded-xl border border-slate-800 bg-slate-950/70 px-3 text-xs text-slate-200 placeholder:text-slate-500 focus:border-slate-600 focus:outline-none"
                />
              </form>

              {/* Sample / Recent Quick Chips */}
              {!analysis && !loading && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-slate-400">
                    Спробуй розмовне або сленг:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {SAMPLE_SLANG_PROMPTS.map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => void runLookup(sample)}
                        className="min-h-[30px] rounded-xl border border-slate-800 bg-slate-950 px-2.5 text-xs text-slate-200 hover:border-emerald-700/70 hover:text-emerald-300 transition-colors"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {recentHistory.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-500">Нещодавні:</span>
                  {recentHistory.map((item) => (
                    <button
                      key={item.en}
                      type="button"
                      onClick={() => {
                        setAnalysis(item);
                        setQuery(item.en);
                        setSavedNotice(null);
                        setError(null);
                        void checkDuplicateLocally(item.en, item.partOfSpeech);
                      }}
                      className={`rounded-lg border px-2 py-0.5 text-[11px] transition-colors ${
                        analysis?.en === item.en
                          ? 'border-emerald-700 bg-emerald-950/50 text-emerald-200'
                          : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {item.en}
                    </button>
                  ))}
                </div>
              )}

              {error && (
                <div className="rounded-xl border border-rose-900/80 bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-200 leading-relaxed">
                  {error}
                </div>
              )}

              {loading && (
                <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-6 flex flex-col items-center justify-center gap-2 text-xs text-slate-300">
                  <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
                  <span>Шукаю точний переклад, сленговий відтінок і живі приклади...</span>
                </div>
              )}

              {/* Analysis Card */}
              {analysis && !loading && (
                <div className="rounded-2xl border border-slate-800 bg-slate-950/80 p-4 space-y-3.5">
                  {/* Top Word Row */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <h3 className="text-xl font-bold text-white break-words">
                          {analysis.en}
                        </h3>
                        {analysis.ipa && (
                          <span className="font-mono-script text-xs sm:text-sm text-emerald-400">
                            {analysis.ipa}
                          </span>
                        )}
                      </div>
                      <p className="text-base font-semibold text-emerald-200 leading-snug">
                        {analysis.uk}
                      </p>
                      {analysis.literalUk && (
                        <p className="text-xs text-slate-400">
                          Дослівно: <span className="italic text-slate-300">«{analysis.literalUk}»</span>
                        </p>
                      )}
                    </div>

                    {analysis.en && (
                      <button
                        type="button"
                        onClick={() => speakEnglishWord(analysis.en, accent)}
                        aria-label={`Озвучити ${analysis.en}`}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 hover:text-emerald-300 shrink-0"
                      >
                        <Volume2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  {/* Register + POS + Frequency meta line */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {regMeta && (
                      <span
                        className={`inline-flex items-center rounded-lg border px-2 py-0.5 font-semibold ${regMeta.cls}`}
                      >
                        {regMeta.label}
                      </span>
                    )}
                    {analysis.partOfSpeech && (
                      <span className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-0.5 text-slate-300">
                        {analysis.partOfSpeech}
                      </span>
                    )}
                    <span className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-0.5 text-slate-400">
                      Частота: {analysis.frequencyLabel}
                    </span>
                    {analysis.toneNoteUk && (
                      <span className="text-slate-400 ml-0.5">· {analysis.toneNoteUk}</span>
                    )}
                  </div>

                  {/* When & where used (key user ask!) */}
                  {analysis.whenUsedUk && (
                    <div className="rounded-xl border border-emerald-900/60 bg-emerald-950/25 p-3 space-y-1">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                        <MessageCircle className="h-3.5 w-3.5" />
                        Коли і де зустрічається
                      </p>
                      <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
                        {analysis.whenUsedUk}
                      </p>
                      {analysis.avoidWhenUk && (
                        <p className="text-xs text-amber-200/90 pt-1">
                          <strong>Обережно:</strong> {analysis.avoidWhenUk}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Formal / Casual switches */}
                  {(analysis.formalAlternativeEn || analysis.casualAlternativeEn) && (
                    <div className="flex flex-wrap gap-2 text-xs">
                      {analysis.formalAlternativeEn && (
                        <button
                          type="button"
                          onClick={() => void runLookup(analysis.formalAlternativeEn)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-slate-300 hover:border-slate-600 hover:text-white"
                        >
                          <span className="text-slate-400">Офіційніше:</span>
                          <strong className="text-slate-100">{analysis.formalAlternativeEn}</strong>
                          <ArrowRight className="h-3 w-3 text-slate-400" />
                        </button>
                      )}
                      {analysis.casualAlternativeEn && (
                        <button
                          type="button"
                          onClick={() => void runLookup(analysis.casualAlternativeEn)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-slate-300 hover:border-slate-600 hover:text-white"
                        >
                          <span className="text-slate-400">Розмовніше:</span>
                          <strong className="text-amber-200">{analysis.casualAlternativeEn}</strong>
                          <ArrowRight className="h-3 w-3 text-slate-400" />
                        </button>
                      )}
                    </div>
                  )}

                  {/* Real-life examples */}
                  {analysis.examples.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Живі приклади
                      </p>
                      <ul className="space-y-1.5">
                        {analysis.examples.map((ex, idx) => (
                          <li
                            key={idx}
                            className="rounded-xl border border-slate-800/90 bg-slate-900/80 px-3 py-2 flex items-start justify-between gap-2"
                          >
                            <div className="min-w-0 space-y-0.5">
                              {ex.situationUk && (
                                <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                                  {ex.situationUk}
                                </span>
                              )}
                              <p className="text-xs sm:text-sm text-slate-100 leading-snug">
                                “{ex.en}”
                              </p>
                              <p className="text-xs text-slate-400 leading-snug">{ex.uk}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => speakEnglishWord(ex.en, accent)}
                              aria-label="Озвучити приклад"
                              className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-emerald-300 shrink-0"
                            >
                              <Volume2 className="h-3.5 w-3.5" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Synonyms & Collocations */}
                  {(analysis.synonyms.length > 0 || analysis.collocations.length > 0) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      {analysis.synonyms.length > 0 && (
                        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 space-y-1">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            Схожі вирази / синоніми
                          </p>
                          <ul className="space-y-1">
                            {analysis.synonyms.map((s, i) => (
                              <li key={i} className="text-slate-200 leading-snug">
                                <button
                                  type="button"
                                  onClick={() => void runLookup(s.synonymEn)}
                                  className="font-semibold text-emerald-300 hover:underline text-left"
                                >
                                  {s.synonymEn}
                                </button>
                                {s.translationUk ? ` — ${s.translationUk}` : ''}
                                {s.nuanceUk ? (
                                  <span className="text-slate-400"> ({s.nuanceUk})</span>
                                ) : null}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {analysis.collocations.length > 0 && (
                        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 space-y-1">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            Часті поєднання
                          </p>
                          <div className="flex flex-wrap gap-1">
                            {analysis.collocations.map((col, i) => (
                              <span
                                key={i}
                                className="rounded-lg border border-slate-700/80 bg-slate-950 px-2 py-0.5 text-[11px] text-slate-200"
                              >
                                {col}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Duplicate Notice */}
                  {existingMatch && !savedNotice && (
                    <div className="rounded-xl border border-amber-700/70 bg-amber-950/40 px-3 py-2 text-xs text-amber-100 flex items-start gap-2">
                      <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        Слово <strong>«{existingMatch.en || existingMatch.uk}»</strong> вже є в
                        базі ({existingMatch.uk || 'без перекладу'}). Можеш оновити його пояснення й
                        приклади від AI.
                      </span>
                    </div>
                  )}

                  {savedNotice && (
                    <div className="rounded-xl border border-emerald-700/80 bg-emerald-950/50 px-3 py-2.5 text-xs font-semibold text-emerald-200 flex items-center gap-2">
                      <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                      <span>{savedNotice}</span>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Sticky Bottom CTA when an analysis is ready */}
        {aiEnabled && analysis && !loading && (
          <div className="border-t border-slate-800 bg-slate-900 px-4 py-3 sm:px-5 flex flex-wrap items-center gap-2">
            {savedNotice ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setContextInput('');
                  setAnalysis(null);
                  setSavedNotice(null);
                  setError(null);
                  window.setTimeout(() => inputRef.current?.focus(), 40);
                }}
                className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-100 px-4 text-xs sm:text-sm font-semibold text-slate-900 hover:bg-white"
              >
                <Sparkles className="h-4 w-4" />
                Розібрати наступне слово
              </button>
            ) : existingMatch ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleAddToDatabase(true)}
                className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 text-xs sm:text-sm font-semibold text-white hover:bg-amber-500 disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                {saving ? 'Оновлення...' : 'Оновити це слово в базі'}
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleAddToDatabase(false)}
                className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                {saving ? 'Додавання...' : 'Додати слово до бази слів'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
