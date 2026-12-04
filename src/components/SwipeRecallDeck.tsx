import React, { useEffect, useRef, useState } from 'react';
import { apiFetch, speakEnglishWord } from '../lib/api.ts';
import type { WordItem } from '../types/app.ts';
import { Check, RotateCcw, Shuffle, Trash2, Volume2, X } from 'lucide-react';

interface SwipeRecallDeckProps {
  words: WordItem[];
  accent: 'US' | 'UK';
  poolKey?: string;
  focusedWordId?: number | null;
  emptyTitle?: string;
  emptyDescription?: string;
  onRefresh: () => void;
  onWordProcessed?: (word: WordItem, known: boolean) => void;
}

function shuffleWords<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildRandomizedDeck(words: WordItem[], focusedWordId?: number | null): WordItem[] {
  if (!words.length) return [];
  if (focusedWordId) {
    const target = words.find((w) => w.id === focusedWordId);
    if (target) {
      return [target, ...shuffleWords(words.filter((w) => w.id !== focusedWordId))];
    }
  }
  return shuffleWords(words);
}

export const SwipeRecallDeck: React.FC<SwipeRecallDeckProps> = ({
  words,
  accent,
  poolKey = 'default',
  focusedWordId,
  emptyTitle = 'Усе повторено на сьогодні',
  emptyDescription = 'Обери інший фільтр вище або додай нові слова у Словнику.',
  onRefresh,
  onWordProcessed,
}) => {
  const [queue, setQueue] = useState<WordItem[]>(() =>
    buildRandomizedDeck(words, focusedWordId)
  );
  const [knownCount, setKnownCount] = useState(0);
  const [repeatCount, setRepeatCount] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingWord, setDeletingWord] = useState(false);

  const lastPoolKeyRef = useRef<string>(poolKey);
  const lastFocusedRef = useRef<number | null | undefined>(focusedWordId);
  const initializedWithWordsRef = useRef<boolean>(words.length > 0);
  const hasPendingRefreshRef = useRef<boolean>(false);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  const wordsSignature = `${words.length}`;

  useEffect(() => {
    const poolChanged = lastPoolKeyRef.current !== poolKey;
    const focusAppeared = Boolean(focusedWordId && focusedWordId !== lastFocusedRef.current);
    const becameNonEmpty = !initializedWithWordsRef.current && words.length > 0;

    if (poolChanged || focusAppeared || becameNonEmpty) {
      lastPoolKeyRef.current = poolKey;
      lastFocusedRef.current = focusedWordId;
      initializedWithWordsRef.current = words.length > 0;
      setQueue(buildRandomizedDeck(words, focusedWordId));
      setKnownCount(0);
      setRepeatCount(0);
      setRevealed(false);
      setConfirmDeleteId(null);
      return;
    }

    if (words.length === 0) {
      initializedWithWordsRef.current = false;
      setQueue([]);
      return;
    }

    // Оновлюємо метадані карток без скидання лічильників та порядку поточної сесії
    const byId = new Map(words.map((w) => [w.id, w]));
    setQueue((prev) =>
      prev.map((item) => byId.get(item.id) || item)
    );
  }, [poolKey, focusedWordId, words, wordsSignature]);

  useEffect(() => {
    return () => {
      if (hasPendingRefreshRef.current) {
        hasPendingRefreshRef.current = false;
        onRefreshRef.current();
      }
    };
  }, []);

  const currentWord = queue[0] || null;

  const restartShuffled = () => {
    setQueue(buildRandomizedDeck(words, focusedWordId));
    setKnownCount(0);
    setRepeatCount(0);
    setRevealed(false);
    setConfirmDeleteId(null);
  };

  const handleDeleteCurrentWord = async () => {
    if (!currentWord || currentWord.id <= 0 || deletingWord) return;
    const targetId = currentWord.id;
    setDeletingWord(true);
    try {
      await apiFetch(`/api/words/${targetId}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      setRevealed(false);
      setQueue((prev) => prev.filter((w) => w.id !== targetId));
      hasPendingRefreshRef.current = false;
      onRefreshRef.current();
    } catch {
      // keep card if delete fails
    } finally {
      setDeletingWord(false);
    }
  };

  const handleAnswer = (known: boolean) => {
    if (!currentWord) return;
    const answeredWord = currentWord;

    if (answeredWord.id > 0) {
      hasPendingRefreshRef.current = true;
      void apiFetch(`/api/words/${answeredWord.id}/swipe`, {
        method: 'POST',
        body: JSON.stringify({ known }),
      }).catch(() => {});
    }

    onWordProcessed?.(answeredWord, known);

    const remainingBefore = queue.length;
    if (known) {
      setKnownCount((c) => c + 1);
      setQueue((prev) => prev.slice(1));
      if (remainingBefore <= 1 && hasPendingRefreshRef.current) {
        hasPendingRefreshRef.current = false;
        setTimeout(() => onRefreshRef.current(), 0);
      }
    } else {
      setRepeatCount((c) => c + 1);
      setQueue((prev) => {
        const rest = prev.slice(1);
        if (rest.length === 0) return [answeredWord];
        // Вставляємо слово у випадкову позицію в межах черги для повторного закріплення
        const insertAt = Math.min(
          rest.length,
          Math.max(1, Math.floor(Math.random() * Math.min(rest.length + 1, 6)) + 1)
        );
        const next = [...rest];
        next.splice(insertAt, 0, answeredWord);
        return next;
      });
    }
    setRevealed(false);
    setConfirmDeleteId(null);
  };

  if (!currentWord) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-5 text-center space-y-3">
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-emerald-950/60 text-emerald-400">
          <Check className="h-5 w-5" />
        </div>
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-slate-50">{emptyTitle}</h3>
          <p className="text-xs text-slate-400">{emptyDescription}</p>
        </div>
        {(knownCount > 0 || repeatCount > 0) && (
          <p className="text-xs text-slate-200 tabular-nums">
            Знаю: <strong className="text-emerald-400">{knownCount}</strong> · Не знаю:{' '}
            <strong className="text-rose-400">{repeatCount}</strong>
          </p>
        )}
        {words.length > 0 && (
          <button
            type="button"
            onClick={restartShuffled}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-600"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Повторити у випадковому порядку ({words.length})
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-3 select-none">
      {/* Persistent Session Counters + Shuffle Button */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 tabular-nums px-1">
        <div className="flex items-center gap-2.5">
          <span>
            У черзі: <strong className="text-slate-100">{queue.length}</strong>
          </span>
          <span className="text-slate-600">·</span>
          <span>
            Знаю: <strong className="text-emerald-400">{knownCount}</strong>
          </span>
          <span className="text-slate-600">·</span>
          <span>
            Не знаю: <strong className="text-rose-400">{repeatCount}</strong>
          </span>
        </div>

        <button
          type="button"
          onClick={restartShuffled}
          title="Перемішати слова випадково"
          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
        >
          <Shuffle className="h-3 w-3 text-emerald-400" />
          Перемішати
        </button>
      </div>

      {/* Tap-to-Reveal Card (No laggy drag physics) */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => setRevealed((r) => !r)}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            setRevealed((r) => !r);
          } else if (e.key === 'ArrowRight') {
            handleAnswer(true);
          } else if (e.key === 'ArrowLeft') {
            handleAnswer(false);
          }
        }}
        className="relative min-h-[240px] sm:min-h-[270px] cursor-pointer rounded-2xl border border-slate-700/80 bg-slate-900 p-5 sm:p-6 flex flex-col justify-between shadow-lg transition-colors hover:border-slate-600"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-slate-400">
            {currentWord.isInTodayRepeat
              ? 'Повторення на сьогодні'
              : currentWord.partOfSpeech || 'Натисни картку для перекладу'}
          </span>
          <div
            className="flex items-center gap-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            {currentWord.id > 0 && (
              confirmDeleteId === currentWord.id ? (
                <div className="inline-flex items-center gap-1 rounded-xl border border-rose-800/80 bg-rose-950/90 px-2 py-1 text-[11px]">
                  <span className="text-rose-200 font-medium">Видалити?</span>
                  <button
                    type="button"
                    disabled={deletingWord}
                    onClick={() => void handleDeleteCurrentWord()}
                    className="rounded-md bg-rose-600 px-1.5 py-0.5 font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                  >
                    Так
                  </button>
                  <button
                    type="button"
                    disabled={deletingWord}
                    onClick={() => setConfirmDeleteId(null)}
                    className="rounded-md bg-slate-800 px-1.5 py-0.5 text-slate-300 hover:text-white"
                  >
                    Ні
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(currentWord.id)}
                  aria-label={`Видалити ${currentWord.en}`}
                  title="Видалити слово зі списку"
                  className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-xl border border-slate-800 bg-slate-950/80 text-slate-400 hover:border-rose-800/70 hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )
            )}
            <button
              type="button"
              onClick={() => speakEnglishWord(currentWord.en, accent, currentWord.audioUrl)}
              aria-label={`Озвучити ${currentWord.en}`}
              className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-xl border border-slate-800 bg-slate-950/80 text-slate-300 hover:text-emerald-400"
            >
              <Volume2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="my-auto py-3 text-center space-y-2">
          <h3 className="text-xl sm:text-2xl font-bold text-slate-50 leading-snug break-words">
            {currentWord.en || currentWord.uk}
          </h3>
          {currentWord.ipa && (
            <p className="font-mono-script text-xs text-emerald-400">{currentWord.ipa}</p>
          )}

          {revealed ? (
            <div className="mt-3 pt-3 border-t border-slate-800 space-y-1.5">
              <p className="text-base sm:text-lg font-bold text-emerald-300 break-words">
                {currentWord.en
                  ? currentWord.uk || 'Без перекладу (можна додати у словнику)'
                  : 'Без англійського відповідника'}
              </p>
              {currentWord.usageUk && (
                <p className="text-[11px] text-slate-400 leading-relaxed">{currentWord.usageUk}</p>
              )}
            </div>
          ) : (
            <p className="pt-1 text-[11px] text-slate-500">Натисни на картку, щоб відкрити переклад</p>
          )}
        </div>

        <p className="text-center text-[10px] text-slate-500">
          Слова йдуть у випадковому порядку · Натисни кнопку нижче
        </p>
      </div>

      {/* Instant Two-Button Recall Controls */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => handleAnswer(false)}
          className="min-h-[46px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-800/80 bg-rose-950/45 px-3 text-xs sm:text-sm font-bold text-rose-200 transition-colors hover:bg-rose-900/60 active:scale-[0.98]"
        >
          <X className="h-4 w-4" />
          Не знаю
        </button>
        <button
          type="button"
          onClick={() => handleAnswer(true)}
          className="min-h-[46px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-xs sm:text-sm font-bold text-white transition-colors hover:bg-emerald-600 active:scale-[0.98]"
        >
          <Check className="h-4 w-4" />
          Знаю
        </button>
      </div>
    </div>
  );
};
