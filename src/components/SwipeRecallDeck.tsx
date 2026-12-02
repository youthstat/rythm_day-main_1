import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch, speakEnglishWord } from '../lib/api.ts';
import type { WordItem } from '../types/app.ts';
import { Check, RotateCcw, Volume2, X } from 'lucide-react';

interface SwipeRecallDeckProps {
  words: WordItem[];
  accent: 'US' | 'UK';
  focusedWordId?: number | null;
  emptyTitle?: string;
  emptyDescription?: string;
  onRefresh: () => void;
  onWordProcessed?: (word: WordItem, known: boolean) => void;
}

export const SwipeRecallDeck: React.FC<SwipeRecallDeckProps> = ({
  words,
  accent,
  focusedWordId,
  emptyTitle = 'На сьогодні всі слова повторено',
  emptyDescription = 'Обери іншу категорію вище або додай нові слова у «Словнику».',
  onRefresh,
  onWordProcessed,
}) => {
  const orderedWords = useMemo(() => {
    if (!focusedWordId) return words;
    const target = words.find((w) => w.id === focusedWordId);
    if (!target) return words;
    return [target, ...words.filter((w) => w.id !== focusedWordId)];
  }, [words, focusedWordId]);

  const [queue, setQueue] = useState<WordItem[]>(orderedWords);
  const [knownCount, setKnownCount] = useState(0);
  const [repeatCount, setRepeatCount] = useState(0);
  const [revealed, setRevealed] = useState(false);

  // Drag / Swipe state
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [exitDir, setExitDir] = useState<'left' | 'right' | null>(null);
  const startPointRef = useRef<{ x: number; y: number } | null>(null);
  const pointerMovedRef = useRef(false);
  const lockingRef = useRef(false);

  useEffect(() => {
    setQueue(orderedWords);
    setKnownCount(0);
    setRepeatCount(0);
    setRevealed(false);
    setDragX(0);
    setExitDir(null);
    lockingRef.current = false;
  }, [orderedWords]);

  const currentWord = queue[0] || null;

  const commitSwipe = async (known: boolean) => {
    if (!currentWord || lockingRef.current) return;
    lockingRef.current = true;
    const swipedWord = currentWord;

    setExitDir(known ? 'right' : 'left');
    setDragX(known ? 340 : -340);

    if (swipedWord.id > 0) {
      apiFetch(`/api/words/${swipedWord.id}/swipe`, {
        method: 'POST',
        body: JSON.stringify({ known }),
      })
        .then(() => {
          onRefresh();
        })
        .catch(() => {});
    }

    onWordProcessed?.(swipedWord, known);

    setTimeout(() => {
      if (known) {
        setKnownCount((c) => c + 1);
        setQueue((prev) => prev.slice(1));
      } else {
        setRepeatCount((c) => c + 1);
        // Move "Не знаю" word to the end of the session queue if there are others, or drop if single and handled
        setQueue((prev) => {
          const rest = prev.slice(1);
          return rest.length > 0 ? [...rest, swipedWord] : [];
        });
      }
      setRevealed(false);
      setDragX(0);
      setExitDir(null);
      lockingRef.current = false;
    }, 170);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (lockingRef.current) return;
    startPointRef.current = { x: e.clientX, y: e.clientY };
    pointerMovedRef.current = false;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !startPointRef.current) return;
    const dx = e.clientX - startPointRef.current.x;
    const dy = e.clientY - startPointRef.current.y;
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
      pointerMovedRef.current = true;
    }
    if (Math.abs(dx) >= Math.abs(dy) * 0.7 || Math.abs(dx) > 12) {
      setDragX(dx);
    }
  };

  const handlePointerUp = () => {
    if (!isDragging) return;
    setIsDragging(false);
    startPointRef.current = null;
    if (dragX > 75) {
      void commitSwipe(true);
    } else if (dragX < -75) {
      void commitSwipe(false);
    } else {
      setDragX(0);
    }
  };

  const handleCardTap = () => {
    if (pointerMovedRef.current || lockingRef.current) return;
    setRevealed((r) => !r);
  };

  if (!currentWord) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-7 text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-950/60 text-emerald-400">
          <Check className="h-6 w-6" />
        </div>
        <div className="space-y-1.5">
          <h3 className="text-lg font-bold text-slate-50">{emptyTitle}</h3>
          <p className="text-sm text-slate-400">{emptyDescription}</p>
        </div>
        {(knownCount > 0 || repeatCount > 0) && (
          <p className="text-xs text-slate-300 tabular-nums">
            Знаю: <strong className="text-emerald-400">{knownCount}</strong> · На повторення:{' '}
            <strong className="text-amber-400">{repeatCount}</strong>
          </p>
        )}
        {orderedWords.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setQueue(orderedWords);
              setKnownCount(0);
              setRepeatCount(0);
              setRevealed(false);
            }}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-600"
          >
            <RotateCcw className="h-4 w-4" />
            Повторити ще раз ({orderedWords.length})
          </button>
        )}
      </div>
    );
  }

  const swipeRightOpacity = Math.min(1, Math.max(0, (dragX - 18) / 90));
  const swipeLeftOpacity = Math.min(1, Math.max(0, (-dragX - 18) / 90));
  const rotation = Math.max(-14, Math.min(14, dragX / 18));

  return (
    <div className="mx-auto max-w-md space-y-4 select-none">
      {/* Compact Session Counter */}
      <div className="flex items-center justify-between text-xs text-slate-400 tabular-nums px-1">
        <span>У черзі: {queue.length}</span>
        <span>
          Знаю: <strong className="text-emerald-400">{knownCount}</strong> · Не знаю:{' '}
          <strong className="text-rose-400">{repeatCount}</strong>
        </span>
      </div>

      {/* Swipeable Card */}
      <div className="relative">
        <div
          role="button"
          tabIndex={0}
          onClick={handleCardTap}
          onKeyDown={(e) => {
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault();
              setRevealed((r) => !r);
            } else if (e.key === 'ArrowRight') {
              void commitSwipe(true);
            } else if (e.key === 'ArrowLeft') {
              void commitSwipe(false);
            }
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{
            transform: `translate3d(${dragX}px, 0, 0) rotate(${rotation}deg)`,
            opacity: exitDir ? 0 : 1,
            transition: isDragging
              ? 'none'
              : 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 170ms ease-out',
            touchAction: 'pan-y',
          }}
          className="relative min-h-[290px] sm:min-h-[320px] cursor-grab active:cursor-grabbing rounded-3xl border border-slate-700/80 bg-slate-900 p-6 sm:p-8 flex flex-col justify-between shadow-lg"
        >
          {/* Directional Swipe Indicators */}
          {swipeRightOpacity > 0.05 && (
            <div
              style={{ opacity: swipeRightOpacity }}
              className="pointer-events-none absolute top-5 left-5 rounded-xl border-2 border-emerald-400 bg-emerald-950/80 px-3 py-1 text-xs font-bold tracking-wider text-emerald-300"
            >
              ЗНАЮ ✓
            </div>
          )}
          {swipeLeftOpacity > 0.05 && (
            <div
              style={{ opacity: swipeLeftOpacity }}
              className="pointer-events-none absolute top-5 right-5 rounded-xl border-2 border-rose-400 bg-rose-950/80 px-3 py-1 text-xs font-bold tracking-wider text-rose-300"
            >
              НЕ ЗНАЮ ✕
            </div>
          )}

          {/* Top bar inside card */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-400">
              {currentWord.isInTodayRepeat
                ? 'Повторюю сьогодні'
                : currentWord.partOfSpeech || 'Тапни, щоб побачити переклад'}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                speakEnglishWord(currentWord.en, accent, currentWord.audioUrl);
              }}
              aria-label={`Озвучити ${currentWord.en}`}
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl border border-slate-800 bg-slate-950/80 text-slate-300 hover:text-emerald-400"
            >
              <Volume2 className="h-4 w-4" />
            </button>
          </div>

          {/* Center Word & Reveal */}
          <div className="my-auto py-4 text-center space-y-3">
            <h3 className="text-2xl sm:text-3xl font-bold text-slate-50 leading-snug break-words">
              {currentWord.en}
            </h3>
            {currentWord.ipa && (
              <p className="font-mono-script text-sm text-emerald-400">{currentWord.ipa}</p>
            )}

            {revealed ? (
              <div className="mt-4 pt-4 border-t border-slate-800 space-y-2">
                <p className="text-xl font-bold text-emerald-300 break-words">
                  {currentWord.uk}
                </p>
                {currentWord.usageUk && (
                  <p className="text-xs text-slate-400 leading-relaxed">{currentWord.usageUk}</p>
                )}
              </div>
            ) : (
              <p className="pt-2 text-xs text-slate-500">
                Тапни по картці, щоб відкрити переклад
              </p>
            )}
          </div>

          <p className="text-center text-[11px] text-slate-500">
            ← Свайп вліво: Не знаю · Свайп вправо: Знаю →
          </p>
        </div>
      </div>

      {/* STRICTLY TWO BUTTONS BELOW THE CARD */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => void commitSwipe(false)}
          className="min-h-[52px] inline-flex items-center justify-center gap-2 rounded-2xl border border-rose-800/80 bg-rose-950/40 px-4 text-sm font-bold text-rose-200 transition-colors hover:bg-rose-900/60 active:scale-[0.99]"
        >
          <X className="h-5 w-5" />
          Не знаю
        </button>
        <button
          type="button"
          onClick={() => void commitSwipe(true)}
          className="min-h-[52px] inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-700 px-4 text-sm font-bold text-white transition-colors hover:bg-emerald-600 active:scale-[0.99]"
        >
          <Check className="h-5 w-5" />
          Знаю
        </button>
      </div>
    </div>
  );
};
