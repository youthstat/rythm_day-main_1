import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch, speakEnglishWord } from '../lib/api.ts';
import {
  getWordPracticeCategories,
  type PracticeCategoryFilter,
} from '../lib/wordPracticeHelpers.ts';
import { isWordInTodayRepeat } from '../lib/notifications.ts';
import { CURATED_VOCABULARY } from '../data/curatedVocabulary.ts';
import type { SynonymItem, WordItem } from '../types/app.ts';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FilePlus2,
  Info,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';

interface DictionaryViewProps {
  accent: 'US' | 'UK';
  todayIso?: string;
  refreshSignal?: number;
  onWordsChanged?: () => void;
}

interface PreviewResponse {
  duplicate: WordItem | null;
  preview: {
    enNormalized: string;
    spellingWarning: string | null;
    translationMatch: boolean;
    suggestedTranslationUk: string | null;
    ipa: string;
    audioUrl: string;
    isIpaAiGenerated: boolean;
    partOfSpeech: string;
    examples: Array<{ en: string; uk: string }>;
    collocations: string[];
    similarMistakes: string[];
    zipfScore: number;
    frequencyLabel: string;
    isNgsl: boolean;
    spokenUsage: string;
    isAiEstimated: boolean;
    register: string;
    dataSource: string;
    suggestedCategories: Array<{ name: string; type: 'тема' | 'тип' | 'рівень' | 'ситуація' }>;
    synonyms: SynonymItem[];
    antonyms?: string[];
  };
}

const TOPICS = [
  'дім', 'їжа', 'покупки', 'робота', 'подорожі', 'здоров’я',
  'емоції', 'стосунки', 'навчання', 'кіно та сценарії', 'йога',
];
const TYPES = ['слово', 'фразове дієслово', 'ідіома', 'сталий вираз', 'розмовна фраза'];
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];
const SITUATIONS = ['привітання', 'прохання', 'згода й незгода', 'телефонна розмова'];
const STATUSES = ['нове', 'не знаю', 'вчу', 'повторюю', 'вивчила', 'знаю'];
const REGISTERS = ['нейтральне', 'розмовне', 'офіційне', 'сленг', 'грубе', 'застаріле'];

const PRACTICE_CATEGORY_CHIPS: Array<{ id: PracticeCategoryFilter; label: string }> = [
  { id: 'all', label: 'Усі категорії' },
  { id: 'phrases', label: 'Фрази й вирази' },
  { id: 'phrasal_verbs', label: 'Фразові дієслова' },
  { id: 'verbs', label: 'Дієслова' },
  { id: 'nouns', label: 'Іменники' },
  { id: 'adjectives', label: 'Прикметники' },
  { id: 'frequent', label: 'Часто вживані' },
];

export const DictionaryView: React.FC<DictionaryViewProps> = ({
  accent,
  todayIso,
  refreshSignal = 0,
  onWordsChanged,
}) => {
  const effectiveToday = todayIso || new Date().toISOString().slice(0, 10);
  const [wordsList, setWordsList] = useState<WordItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('усі');
  const [todayRepeatOnly, setTodayRepeatOnly] = useState(false);
  const [topicFilter, setTopicFilter] = useState<string>('усі');
  const [categoryFilter, setCategoryFilter] = useState<PracticeCategoryFilter>('all');
  const [repetitionFilter, setRepetitionFilter] = useState<'all' | 'zero' | 'low' | 'mastered'>('all');
  const [posFilter, setPosFilter] = useState<string>('усі');
  const [aiFilter, setAiFilter] = useState<'all' | 'verified' | 'queued' | 'needs_review'>('all');
  const [selectedWord, setSelectedWord] = useState<WordItem | null>(null);
  const [expandingId, setExpandingId] = useState<number | null>(null);
  const [verifyingQueue, setVerifyingQueue] = useState(false);
  const [syncingCurated, setSyncingCurated] = useState(false);

  // Accordion Translation ("Гармошка" для перекладу) & Inline Recall Input
  const [expandedWordIds, setExpandedWordIds] = useState<Record<number, boolean>>({});
  const [typingAnswers, setTypingAnswers] = useState<Record<number, string>>({});
  const [checkedAnswers, setCheckedAnswers] = useState<Record<number, { ok: boolean; text: string }>>({});

  // Multi-select + Long-press + Undo Snackbar
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [undoSnackbar, setUndoSnackbar] = useState<{ words: WordItem[]; label: string } | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressNextRowClickRef = useRef(false);

  // Clear All & Inline Delete Confirmations (no window.confirm)
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  // Add / Preview state
  const [showAddModal, setShowAddModal] = useState(false);
  const [enInput, setEnInput] = useState('');
  const [ukInput, setUkInput] = useState('');
  const [whereFound, setWhereFound] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewData, setPreviewData] = useState<PreviewResponse | null>(null);
  const [editIpa, setEditIpa] = useState('');
  const [editPartOfSpeech, setEditPartOfSpeech] = useState('');
  const [editRegister, setEditRegister] = useState('нейтральне');
  const [editCats, setEditCats] = useState<Array<{ name: string; type: 'тема' | 'тип' | 'рівень' | 'ситуація' }>>([]);
  const [formError, setFormError] = useState<string | null>(null);

  // Edit existing word modal
  const [editingWord, setEditingWord] = useState<WordItem | null>(null);
  const [editWordEn, setEditWordEn] = useState('');
  const [editWordUk, setEditWordUk] = useState('');
  const [editWordIpa, setEditWordIpa] = useState('');
  const [editWordPos, setEditWordPos] = useState('');
  const [editWordWhere, setEditWordWhere] = useState('');
  const [editWordStatus, setEditWordStatus] = useState('вчу');
  const [editWordRegister, setEditWordRegister] = useState('нейтральне');
  const [editWordCollocations, setEditWordCollocations] = useState('');
  const [editWordAntonyms, setEditWordAntonyms] = useState('');
  const [editWordMistakes, setEditWordMistakes] = useState('');
  const [editWordExampleEn, setEditWordExampleEn] = useState('');
  const [editWordExampleUk, setEditWordExampleUk] = useState('');
  const [editWordCats, setEditWordCats] = useState<Array<{ name: string; type: 'тема' | 'тип' | 'рівень' | 'ситуація' }>>([]);
  const [savingEdit, setSavingEdit] = useState(false);

  // CSV & Structured Format Import modals
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [csvFeedback, setCsvFeedback] = useState<string | null>(null);
  const [showStructuredImport, setShowStructuredImport] = useState(false);
  const [structuredText, setStructuredText] = useState('');
  const [structuredImporting, setStructuredImporting] = useState(false);
  const [structuredFeedback, setStructuredFeedback] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const loadWords = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<WordItem[]>('/api/words');
      setWordsList(data);
      setSelectedWord((prev) => (prev ? data.find((w) => w.id === prev.id) || null : null));
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadWords();
  }, [refreshSignal]);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    };
  }, []);

  const openEditModal = (word: WordItem) => {
    setEditingWord(word);
    setEditWordEn(word.en);
    setEditWordUk(word.uk);
    setEditWordIpa(word.ipa || '');
    setEditWordPos(word.partOfSpeech || '');
    setEditWordWhere(word.whereFound || '');
    setEditWordStatus(word.status || 'вчу');
    setEditWordRegister(word.register || 'нейтральне');
    setEditWordCollocations((word.collocationsJson || []).join(', '));
    setEditWordAntonyms((word.antonymsJson || []).join(', '));
    setEditWordMistakes((word.similarMistakesJson || []).join('; '));
    setEditWordExampleEn(word.examplesJson?.[0]?.en || '');
    setEditWordExampleUk(word.examplesJson?.[0]?.uk || '');
    setEditWordCats(
      (word.categories || []).map((c) => ({ name: c.name, type: c.type }))
    );
  };

  const handlePreview = async () => {
    if (!enInput.trim() || !ukInput.trim()) {
      setFormError('Заповніть обидва обов’язкові поля: «Англійською» та «Українською».');
      return;
    }
    setFormError(null);
    setPreviewLoading(true);
    try {
      const res = await apiFetch<PreviewResponse>('/api/words/preview', {
        method: 'POST',
        body: JSON.stringify({ en: enInput.trim(), uk: ukInput.trim() }),
      });
      setPreviewData(res);
      setEditIpa(res.preview.ipa || '');
      setEditPartOfSpeech(res.preview.partOfSpeech || '');
      setEditRegister(res.preview.register || 'нейтральне');
      setEditCats(res.preview.suggestedCategories || []);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Помилка перевірки');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleSaveWord = async (allowAppendMeaning = false) => {
    if (!enInput.trim() || !ukInput.trim()) return;
    setSaving(true);
    setFormError(null);
    try {
      const p = previewData?.preview;
      await apiFetch('/api/words', {
        method: 'POST',
        body: JSON.stringify({
          en: enInput.trim(),
          uk: ukInput.trim(),
          whereFound: whereFound.trim(),
          ipa: editIpa || p?.ipa || '',
          audioUrl: p?.audioUrl || '',
          partOfSpeech: editPartOfSpeech || p?.partOfSpeech || '',
          examples: p?.examples || [],
          collocations: p?.collocations || [],
          similarMistakes: p?.similarMistakes || [],
          zipfScore: p?.zipfScore ?? null,
          frequencyLabel: p?.frequencyLabel || 'Інколи',
          isNgsl: p?.isNgsl || false,
          spokenUsage: p?.spokenUsage || 'інколи',
          isAiEstimated: p?.isAiEstimated || false,
          isIpaAiGenerated: p?.isIpaAiGenerated || false,
          register: editRegister,
          dataSource: p?.dataSource || 'manual',
          categories: editCats,
          synonyms: p?.synonyms || [],
          antonyms: p?.antonyms || [],
          allowAppendMeaning,
        }),
      });
      setShowAddModal(false);
      setEnInput('');
      setUkInput('');
      setWhereFound('');
      setEditIpa('');
      setEditPartOfSpeech('');
      setPreviewData(null);
      await loadWords();
      onWordsChanged?.();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Не вдалося зберегти');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickAddSynonym = async (syn: SynonymItem) => {
    setActionFeedback(null);
    try {
      const prev = await apiFetch<PreviewResponse>('/api/words/preview', {
        method: 'POST',
        body: JSON.stringify({ en: syn.synonymEn, uk: syn.translationUk }),
      });
      await apiFetch('/api/words', {
        method: 'POST',
        body: JSON.stringify({
          en: syn.synonymEn,
          uk: syn.translationUk,
          whereFound: 'Додано із синонімів',
          ...prev.preview,
          categories: prev.preview.suggestedCategories,
        }),
      });
      setActionFeedback(`Слово «${syn.synonymEn}» додано до словника.`);
      await loadWords();
      onWordsChanged?.();
    } catch (err: unknown) {
      setActionFeedback(err instanceof Error ? err.message : 'Помилка додавання синоніма');
    }
  };

  const handleSaveEdit = async () => {
    if (!editingWord || !editWordEn.trim() || !editWordUk.trim()) return;
    setSavingEdit(true);
    try {
      const parsedAntonyms = editWordAntonyms
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const parsedCollocations = editWordCollocations
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const parsedMistakes = editWordMistakes
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean);
      const restExamples = (editingWord.examplesJson || []).slice(1);
      const nextExamples =
        editWordExampleEn.trim()
          ? [{ en: editWordExampleEn.trim(), uk: editWordExampleUk.trim() || editWordUk.trim() }, ...restExamples]
          : editingWord.examplesJson || [];

      await apiFetch(`/api/words/${editingWord.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          en: editWordEn.trim(),
          uk: editWordUk.trim(),
          ipa: editWordIpa.trim(),
          partOfSpeech: editWordPos.trim(),
          whereFound: editWordWhere.trim(),
          status: editWordStatus,
          register: editWordRegister,
          collocationsJson: parsedCollocations,
          antonymsJson: parsedAntonyms,
          similarMistakesJson: parsedMistakes,
          examplesJson: nextExamples,
          categories: editWordCats,
        }),
      });
      setEditingWord(null);
      await loadWords();
      onWordsChanged?.();
    } finally {
      setSavingEdit(false);
    }
  };

  const showUndoToast = (deletedWords: WordItem[], label: string) => {
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    setUndoSnackbar({ words: deletedWords, label });
    undoTimerRef.current = window.setTimeout(() => {
      setUndoSnackbar(null);
      undoTimerRef.current = null;
    }, 6500);
  };

  const handleUndoDelete = async () => {
    if (!undoSnackbar) return;
    const toRestore = undoSnackbar.words;
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    setUndoSnackbar(null);
    await apiFetch('/api/words/restore', {
      method: 'POST',
      body: JSON.stringify({ words: toRestore }),
    });
    await loadWords();
    onWordsChanged?.();
  };

  const handleDeleteWord = async (id: number) => {
    const snapshot = wordsList.find((w) => w.id === id);
    await apiFetch(`/api/words/${id}`, { method: 'DELETE' });
    setConfirmDeleteId(null);
    if (selectedWord?.id === id) setSelectedWord(null);
    if (snapshot) showUndoToast([snapshot], `Видалено слово «${snapshot.en}»`);
    await loadWords();
    onWordsChanged?.();
  };

  const handleBulkDeleteSelected = async () => {
    if (selectedIds.length === 0) return;
    setBulkDeleting(true);
    try {
      const idSet = new Set(selectedIds);
      const snapshot = wordsList.filter((w) => idSet.has(w.id));
      await apiFetch('/api/words/bulk-delete', {
        method: 'POST',
        body: JSON.stringify({ ids: selectedIds }),
      });
      if (selectedWord && idSet.has(selectedWord.id)) setSelectedWord(null);
      setSelectedIds([]);
      setSelectionMode(false);
      setConfirmBulkDelete(false);
      if (snapshot.length > 0) {
        showUndoToast(snapshot, `Видалено слів: ${snapshot.length}`);
      }
      await loadWords();
      onWordsChanged?.();
    } finally {
      setBulkDeleting(false);
    }
  };

  const toggleSelectWordId = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleAccordionWord = (id: number) => {
    setExpandedWordIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleRecallTypingChange = (id: number, value: string) => {
    setTypingAnswers((prev) => ({ ...prev, [id]: value }));
    // As soon as user begins typing, automatically hide the translation
    if (value.length > 0) {
      setExpandedWordIds((prev) => (prev[id] ? { ...prev, [id]: false } : prev));
    }
    setCheckedAnswers((prev) => {
      if (!prev[id]) return prev;
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  };

  const handleCheckRecallAnswer = (word: WordItem) => {
    const raw = (typingAnswers[word.id] || '').trim().toLowerCase();
    if (!raw) return;
    const expectedVariants = word.uk
      .split(/[,;/()]+/)
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.length >= 2);
    const ok =
      word.uk.trim().toLowerCase() === raw ||
      expectedVariants.some((v) => v === raw || (raw.length >= 3 && v.includes(raw)));
    setCheckedAnswers((prev) => ({
      ...prev,
      [word.id]: {
        ok,
        text: ok
          ? `Вірно! (${word.uk})`
          : `Перевір переклад: натисни «Показати переклад» нижче.`,
      },
    }));
  };

  const startRowLongPress = (wordId: number, e: React.PointerEvent) => {
    if (selectionMode) return;
    if ((e.target as HTMLElement).closest('button, input')) return;
    longPressStartRef.current = { x: e.clientX, y: e.clientY };
    if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = window.setTimeout(() => {
      suppressNextRowClickRef.current = true;
      setSelectionMode(true);
      setSelectedIds((prev) => (prev.includes(wordId) ? prev : [...prev, wordId]));
    }, 450);
  };

  const moveRowLongPress = (e: React.PointerEvent) => {
    if (!longPressStartRef.current || !longPressTimerRef.current) return;
    const dx = Math.abs(e.clientX - longPressStartRef.current.x);
    const dy = Math.abs(e.clientY - longPressStartRef.current.y);
    if (dx > 10 || dy > 10) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
      longPressStartRef.current = null;
    }
  };

  const cancelRowLongPress = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
  };

  const handleClearAllWords = async () => {
    setClearingAll(true);
    try {
      const snapshot = [...wordsList];
      await apiFetch('/api/words/clear', { method: 'DELETE' });
      setConfirmClearAll(false);
      setSelectedWord(null);
      if (snapshot.length > 0) {
        showUndoToast(snapshot, `Очищено словник (${snapshot.length})`);
      }
      await loadWords();
      onWordsChanged?.();
    } finally {
      setClearingAll(false);
    }
  };

  const handleExportCsv = async () => {
    const header = 'en,uk,ipa,partOfSpeech,frequencyLabel,register,status,whereFound';
    const rows = wordsList.map((w) =>
      [w.en, w.uk, w.ipa || '', w.partOfSpeech || '', w.frequencyLabel, w.register, w.status, w.whereFound || '']
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'rytm-dnya-dictionary.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportCsv = async () => {
    setCsvFeedback(null);
    try {
      const res = await apiFetch<{ importedCount: number }>('/api/words/import-csv', {
        method: 'POST',
        body: JSON.stringify({ csv: csvText }),
      });
      setCsvFeedback(`Імпортовано слів: ${res.importedCount}`);
      setCsvText('');
      await loadWords();
      onWordsChanged?.();
    } catch (err: unknown) {
      setCsvFeedback(err instanceof Error ? err.message : 'Помилка імпорту');
    }
  };

  const handleStructuredImport = async () => {
    if (!structuredText.trim()) return;
    setStructuredImporting(true);
    setStructuredFeedback(null);
    try {
      const res = await apiFetch<{
        addedCount: number;
        updatedCount: number;
        verifiedCount: number;
        queuedCount: number;
        needsReviewCount: number;
      }>('/api/words/parse-import', {
        method: 'POST',
        body: JSON.stringify({ input: structuredText }),
      });
      setStructuredFeedback(
        `Додано нових: ${res.addedCount} · Оновлено відсутні поля: ${res.updatedCount} · AI перевірено: ${res.verifiedCount}${
          res.queuedCount > 0 ? ` · У черзі AI: ${res.queuedCount}` : ''
        }${res.needsReviewCount > 0 ? ` · Потребує перевірки: ${res.needsReviewCount}` : ''}`
      );
      setStructuredText('');
      await loadWords();
      onWordsChanged?.();
    } catch (err: unknown) {
      setStructuredFeedback(err instanceof Error ? err.message : 'Помилка розбору формату');
    } finally {
      setStructuredImporting(false);
    }
  };

  const handleExpandCard = async (word: WordItem) => {
    setExpandingId(word.id);
    setActionFeedback(null);
    try {
      const res = await apiFetch<{ word: WordItem }>(`/api/words/${word.id}/verify-ai`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setSelectedWord(res.word);
      setWordsList((prev) => prev.map((w) => (w.id === res.word.id ? res.word : w)));
      setActionFeedback(
        res.word.aiCorrectedIpa
          ? `Картку «${res.word.en}» розширено та оновлено виправлену IPA.`
          : `Картку «${res.word.en}» розширено: синоніми, антоніми, приклади та словосполучення оновлено.`
      );
      onWordsChanged?.();
    } catch (err: unknown) {
      setActionFeedback(err instanceof Error ? err.message : 'Не вдалося розширити картку');
    } finally {
      setExpandingId(null);
    }
  };

  const handleVerifyAiQueue = async () => {
    setVerifyingQueue(true);
    setActionFeedback(null);
    try {
      const res = await apiFetch<{
        processedCount: number;
        verifiedCount: number;
        remainingQueueCount: number;
      }>('/api/words/verify-queue', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setActionFeedback(
        `Опрацьовано чергу: ${res.processedCount} · Підтверджено AI: ${res.verifiedCount} · Залишилось у черзі: ${res.remainingQueueCount}`
      );
      await loadWords();
      onWordsChanged?.();
    } finally {
      setVerifyingQueue(false);
    }
  };

  const handleSyncCurated = async () => {
    setSyncingCurated(true);
    setActionFeedback(null);
    try {
      const res = await apiFetch<{ addedCount: number; totalCount: number }>(
        '/api/words/sync-curated',
        { method: 'POST', body: JSON.stringify({}) }
      );
      setActionFeedback(
        res.addedCount > 0
          ? `Додано нових слів: ${res.addedCount}. Усього в словнику: ${res.totalCount}.`
          : `Усі базові слова вже є у словнику (${res.totalCount}).`
      );
      await loadWords();
      onWordsChanged?.();
    } finally {
      setSyncingCurated(false);
    }
  };

  const uniquePartsOfSpeech = useMemo(() => {
    const set = new Set<string>();
    for (const w of wordsList) {
      if (w.partOfSpeech?.trim()) set.add(w.partOfSpeech.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [wordsList]);

  const aiQueueCount = useMemo(
    () => wordsList.filter((w) => !w.aiVerified).length,
    [wordsList]
  );

  const todayRepeatCount = useMemo(
    () => wordsList.filter((w) => isWordInTodayRepeat(w, effectiveToday)).length,
    [wordsList, effectiveToday]
  );

  const filtered = useMemo(() => {
    return wordsList.filter((w) => {
      if (todayRepeatOnly && !isWordInTodayRepeat(w, effectiveToday)) {
        return false;
      }
      const q = search.trim().toLowerCase();
      const matchQuery =
        !q ||
        w.en.toLowerCase().includes(q) ||
        w.uk.toLowerCase().includes(q) ||
        (w.usageUk || '').toLowerCase().includes(q) ||
        (w.whereFound || '').toLowerCase().includes(q);
      const matchStatus =
        statusFilter === 'усі' ||
        (statusFilter === 'перевірити' ? w.needsReview : w.status === statusFilter);
      const matchTopic =
        topicFilter === 'усі' ||
        (w.categories || []).some((c) => c.name === topicFilter);
      const matchPracticeCat =
        categoryFilter === 'all' ||
        getWordPracticeCategories(w).includes(categoryFilter);
      const reps = w.repetitionCount ?? w.card?.reps ?? 0;
      const matchRepetition =
        repetitionFilter === 'all' ||
        (repetitionFilter === 'zero' && reps === 0) ||
        (repetitionFilter === 'low' && reps >= 1 && reps <= 2) ||
        (repetitionFilter === 'mastered' && reps >= 3);
      const matchPos =
        posFilter === 'усі' ||
        (w.partOfSpeech || '').trim().toLowerCase() === posFilter.toLowerCase();
      const matchAi =
        aiFilter === 'all' ||
        (aiFilter === 'verified' && Boolean(w.aiVerified)) ||
        (aiFilter === 'queued' && !w.aiVerified) ||
        (aiFilter === 'needs_review' && Boolean(w.needsReview));
      return (
        matchQuery &&
        matchStatus &&
        matchTopic &&
        matchPracticeCat &&
        matchRepetition &&
        matchPos &&
        matchAi
      );
    });
  }, [
    wordsList,
    todayRepeatOnly,
    effectiveToday,
    search,
    statusFilter,
    topicFilter,
    categoryFilter,
    repetitionFilter,
    posFilter,
    aiFilter,
  ]);

  const toggleCat = (
    list: Array<{ name: string; type: 'тема' | 'тип' | 'рівень' | 'ситуація' }>,
    setter: (next: Array<{ name: string; type: 'тема' | 'тип' | 'рівень' | 'ситуація' }>) => void,
    name: string,
    type: 'тема' | 'тип' | 'рівень' | 'ситуація'
  ) => {
    const exists = list.some((c) => c.name === name && c.type === type);
    if (exists) {
      setter(list.filter((c) => !(c.name === name && c.type === type)));
    } else {
      setter([...list, { name, type }]);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-50">Словник</h1>
            <p className="mt-1 text-sm text-slate-400 tabular-nums">
              Усього слів і виразів: {wordsList.length} · Показано: {filtered.length} · Вимова: {accent} (англійська IPA)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setShowAddModal(true)}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-600 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              Додати слово
            </button>
            <button
              type="button"
              onClick={() => {
                if (selectionMode) {
                  setSelectionMode(false);
                  setSelectedIds([]);
                  setConfirmBulkDelete(false);
                } else {
                  setSelectionMode(true);
                }
              }}
              className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                selectionMode
                  ? 'border-emerald-500 bg-emerald-950/50 text-emerald-200'
                  : 'border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800'
              }`}
            >
              <CheckSquare className="h-4 w-4" />
              {selectionMode ? 'Скасувати вибір' : 'Вибрати'}
            </button>
            <button
              onClick={() => setShowStructuredImport(true)}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-emerald-700/70 bg-emerald-950/30 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-950/60 whitespace-nowrap shrink-0"
            >
              <FilePlus2 className="h-4 w-4" />
              Імпорт формату / JSON
            </button>
            {wordsList.length < CURATED_VOCABULARY.length && (
              <button
                onClick={handleSyncCurated}
                disabled={syncingCurated}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-sky-700/70 bg-sky-950/30 px-3.5 py-2 text-xs font-semibold text-sky-300 hover:bg-sky-950/50 whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {syncingCurated ? 'Додавання...' : 'Базові слова'}
              </button>
            )}
            {aiQueueCount > 0 && (
              <button
                onClick={handleVerifyAiQueue}
                disabled={verifyingQueue}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-amber-700/70 bg-amber-950/30 px-3.5 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-950/50 whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${verifyingQueue ? 'animate-spin' : ''}`} />
                {verifyingQueue ? 'Перевірка...' : `Перевірити AI (${aiQueueCount})`}
              </button>
            )}
            <button
              onClick={handleExportCsv}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4" />
              CSV
            </button>
            <button
              onClick={() => setShowCsvModal(true)}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Upload className="h-4 w-4" />
              Імпорт
            </button>
            {wordsList.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-rose-900/70 px-3 py-2 text-xs font-medium text-rose-400 hover:bg-rose-950/40 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-4 w-4" />
                Очистити
              </button>
            )}
          </div>
        </div>

        {/* Multi-select action bar */}
        {selectionMode && (
          <div className="rounded-xl border border-emerald-800/70 bg-emerald-950/25 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs sm:text-sm font-semibold text-emerald-200 tabular-nums">
                Вибрано: {selectedIds.length}
              </span>
              <button
                type="button"
                onClick={() => {
                  const visibleIds = filtered.map((w) => w.id);
                  const allVisibleSelected =
                    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
                  if (allVisibleSelected) {
                    setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
                  } else {
                    setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
                  }
                }}
                className="min-h-[36px] rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs font-medium text-slate-200 hover:bg-slate-800"
              >
                {filtered.length > 0 && filtered.every((w) => selectedIds.includes(w.id))
                  ? 'Зняти видимі'
                  : `Вибрати видимі (${filtered.length})`}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedIds.length > 0 && !confirmBulkDelete && (
                <button
                  type="button"
                  onClick={() => setConfirmBulkDelete(true)}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-rose-700 px-4 text-xs font-semibold text-white hover:bg-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Видалити вибрані ({selectedIds.length})
                </button>
              )}
              {confirmBulkDelete && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-rose-200 font-medium">
                    Підтвердити видалення {selectedIds.length} слів?
                  </span>
                  <button
                    type="button"
                    disabled={bulkDeleting}
                    onClick={handleBulkDeleteSelected}
                    className="min-h-[36px] rounded-lg bg-rose-700 px-3.5 text-xs font-semibold text-white hover:bg-rose-600 disabled:opacity-60"
                  >
                    {bulkDeleting ? 'Видаляю...' : 'Так, видалити'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmBulkDelete(false)}
                    className="min-h-[36px] rounded-lg border border-slate-700 px-3 text-xs text-slate-200 hover:bg-slate-800"
                  >
                    Ні
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setSelectionMode(false);
                  setSelectedIds([]);
                  setConfirmBulkDelete(false);
                }}
                className="min-h-[38px] rounded-xl border border-slate-700 px-3.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                Закрити
              </button>
            </div>
          </div>
        )}

        {confirmClearAll && (
          <div className="rounded-xl border border-rose-800/80 bg-rose-950/40 p-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs sm:text-sm font-medium text-rose-200">
              Видалити всі слова й вирази зі словника ({wordsList.length})? Цю дію неможливо скасувати.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={clearingAll}
                onClick={handleClearAllWords}
                className="min-h-[38px] rounded-xl bg-rose-700 px-4 text-xs font-semibold text-white hover:bg-rose-600 disabled:opacity-60"
              >
                {clearingAll ? 'Очищення...' : 'Так, видалити все'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearAll(false)}
                className="min-h-[38px] rounded-xl border border-slate-700 px-3.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
              >
                Скасувати
              </button>
            </div>
          </div>
        )}

        {/* Search & Filters */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Пошук за словом, фразою, перекладом або контекстом вживання..."
              className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-950 pl-10 pr-4 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={repetitionFilter}
              onChange={(e) => setRepetitionFilter(e.target.value as 'all' | 'zero' | 'low' | 'mastered')}
              aria-label="Фільтр за повтореннями"
              className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-slate-200"
            >
              <option value="all">Повторення: усі</option>
              <option value="zero">0 повторень (пріоритет)</option>
              <option value="low">1–2 повторення</option>
              <option value="mastered">3+ повторень</option>
            </select>

            <select
              value={posFilter}
              onChange={(e) => setPosFilter(e.target.value)}
              aria-label="Фільтр за частиною мови"
              className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-slate-200"
            >
              <option value="усі">Частина мови: усі</option>
              {uniquePartsOfSpeech.map((pos) => (
                <option key={pos} value={pos}>
                  {pos}
                </option>
              ))}
            </select>

            <select
              value={aiFilter}
              onChange={(e) => setAiFilter(e.target.value as 'all' | 'verified' | 'queued' | 'needs_review')}
              aria-label="Фільтр за AI перевіркою"
              className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-slate-200"
            >
              <option value="all">Перевірка AI: усі</option>
              <option value="verified">AI перевірено</option>
              <option value="queued">Черга на AI перевірку</option>
              <option value="needs_review">Потребує уваги</option>
            </select>

            <select
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value)}
              aria-label="Фільтр за темою"
              className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-slate-200"
            >
              <option value="усі">Усі теми / теги</option>
              {TOPICS.map((t) => (
                <option key={t} value={t}>
                  Тема: {t}
                </option>
              ))}
              {TYPES.map((t) => (
                <option key={t} value={t}>
                  Тип: {t}
                </option>
              ))}
              {LEVELS.map((l) => (
                <option key={l} value={l}>
                  Рівень: {l}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Status Chips + "Повторюю сьогодні" */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-800/80 p-1">
          <button
            type="button"
            onClick={() => setTodayRepeatOnly((v) => !v)}
            className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums ${
              todayRepeatOnly
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-amber-300 hover:bg-slate-900/60'
            }`}
          >
            Повторюю сьогодні ({todayRepeatCount})
          </button>
          {['усі', ...STATUSES, 'перевірити'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === st
                  ? 'bg-slate-900 text-slate-100 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        {/* Category Filter Strip */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {PRACTICE_CATEGORY_CHIPS.map((chip) => {
            const count =
              chip.id === 'all'
                ? wordsList.length
                : wordsList.filter((w) => getWordPracticeCategories(w).includes(chip.id)).length;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setCategoryFilter(chip.id)}
                className={`min-h-[34px] rounded-xl px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  categoryFilter === chip.id
                    ? 'bg-emerald-700 text-white'
                    : 'border border-slate-800 bg-slate-950/60 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {chip.label} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Split: Accordion Word List + Word Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-6 rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-2.5 text-[11px] text-slate-400">
            <span>Тапни по слову, щоб відкрити/сховати переклад · Затисни рядок для вибору</span>
          </div>

          {loading ? (
            <div className="p-8 text-center text-sm text-slate-400">Завантаження словника...</div>
          ) : filtered.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              Немає слів за вибраними фільтрами. Натисніть «Додати слово» або змініть фільтр.
            </div>
          ) : (
            <ul className="divide-y divide-slate-800">
              {filtered.map((w) => {
                const isExpanded = Boolean(expandedWordIds[w.id]);
                const isSelected = selectedIds.includes(w.id);
                const typed = typingAnswers[w.id] || '';
                const checkInfo = checkedAnswers[w.id];

                return (
                  <li
                    key={w.id}
                    onPointerDown={(e) => startRowLongPress(w.id, e)}
                    onPointerMove={moveRowLongPress}
                    onPointerUp={cancelRowLongPress}
                    onPointerCancel={cancelRowLongPress}
                    className={`px-4 sm:px-5 py-3.5 transition-colors ${
                      isSelected
                        ? 'bg-emerald-950/35'
                        : selectedWord?.id === w.id
                          ? 'bg-slate-800/50'
                          : 'hover:bg-slate-800/35'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2.5">
                      {selectionMode && (
                        <button
                          type="button"
                          onClick={() => toggleSelectWordId(w.id)}
                          aria-label={`Вибрати ${w.en}`}
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-emerald-400 shrink-0"
                        >
                          {isSelected ? (
                            <CheckSquare className="h-5 w-5" />
                          ) : (
                            <Square className="h-5 w-5 text-slate-500" />
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          if (suppressNextRowClickRef.current) {
                            suppressNextRowClickRef.current = false;
                            return;
                          }
                          if (selectionMode) {
                            toggleSelectWordId(w.id);
                          } else {
                            toggleAccordionWord(w.id);
                          }
                        }}
                        className="min-w-0 flex-1 min-h-[40px] flex items-center justify-between gap-2 text-left"
                      >
                        <span className="text-base font-semibold text-slate-100 leading-snug break-words">
                          {w.en}
                        </span>
                        {!selectionMode && (
                          <span className="shrink-0 text-slate-500">
                            {isExpanded ? (
                              <ChevronUp className="h-4 w-4 text-emerald-400" />
                            ) : (
                              <ChevronDown className="h-4 w-4" />
                            )}
                          </span>
                        )}
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => speakEnglishWord(w.en, accent, w.audioUrl)}
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-700 hover:text-slate-100"
                          aria-label={`Озвучити ${w.en}`}
                          title="Озвучити"
                        >
                          <Volume2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedWord(selectedWord?.id === w.id ? null : w)}
                          className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl hover:bg-slate-700 ${
                            selectedWord?.id === w.id ? 'text-emerald-400' : 'text-slate-400 hover:text-slate-100'
                          }`}
                          aria-label={`Картка слова ${w.en}`}
                          title="Детальна картка"
                        >
                          <Info className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(w)}
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-300 hover:bg-slate-700 hover:text-emerald-300"
                          aria-label={`Редагувати ${w.en}`}
                          title="Редагувати"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDeleteId(confirmDeleteId === w.id ? null : w.id)
                          }
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-rose-400 hover:bg-rose-950/60"
                          aria-label={`Видалити ${w.en}`}
                          title="Видалити"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Accordion Expanded Translation Panel */}
                    {isExpanded && (
                      <div className="mt-2.5 rounded-xl border border-slate-800 bg-slate-950/75 p-3 space-y-1.5">
                        <p className="text-sm font-semibold text-emerald-300 break-words">
                          {w.uk}
                        </p>
                        {w.ipa && (
                          <p className="font-mono-script text-xs text-slate-300">{w.ipa}</p>
                        )}
                        {w.usageUk && (
                          <p className="text-xs text-slate-400 leading-relaxed">{w.usageUk}</p>
                        )}
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {w.partOfSpeech ? `${w.partOfSpeech} · ` : ''}
                          Стан: {w.status} · Повторень: {w.repetitionCount ?? w.card?.reps ?? 0}
                        </p>
                      </div>
                    )}

                    {/* Inline Recall Answer Input (hides translation immediately while typing) */}
                    {!selectionMode && (
                      <div className="mt-2.5 flex items-center gap-2">
                        <input
                          type="text"
                          value={typed}
                          onChange={(e) => handleRecallTypingChange(w.id, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleCheckRecallAnswer(w);
                            }
                          }}
                          placeholder="Перевір себе: впиши переклад..."
                          className="min-h-[36px] flex-1 rounded-lg border border-slate-800 bg-slate-950 px-3 text-xs text-slate-100 placeholder:text-slate-600 focus:border-emerald-600 focus:outline-none"
                        />
                        {typed.trim().length > 0 && (
                          <button
                            type="button"
                            onClick={() => handleCheckRecallAnswer(w)}
                            className="min-h-[36px] inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 text-xs font-semibold text-slate-100 hover:bg-slate-700 shrink-0"
                          >
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            Перевірити
                          </button>
                        )}
                        {checkInfo && (
                          <button
                            type="button"
                            onClick={() => toggleAccordionWord(w.id)}
                            className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 text-[11px] font-medium text-slate-300 hover:bg-slate-800 shrink-0"
                          >
                            {isExpanded ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            {isExpanded ? 'Сховати' : 'Показати'}
                          </button>
                        )}
                      </div>
                    )}

                    {checkInfo && (
                      <p
                        className={`mt-1.5 text-xs font-medium ${
                          checkInfo.ok ? 'text-emerald-400' : 'text-amber-300'
                        }`}
                      >
                        {checkInfo.text}
                      </p>
                    )}

                    {confirmDeleteId === w.id && (
                      <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-rose-900/70 bg-rose-950/40 px-3 py-2 text-xs">
                        <span className="text-rose-200">Видалити «{w.en}»?</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDeleteWord(w.id)}
                            className="rounded-lg bg-rose-700 px-3 py-1 font-semibold text-white hover:bg-rose-600"
                          >
                            Видалити
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg border border-slate-700 px-2.5 py-1 text-slate-300 hover:bg-slate-800"
                          >
                            Ні
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Selected Word Full Card (Two-Column Front / Back) */}
        <div className="lg:col-span-6">
          {selectedWord ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 space-y-5">
              {/* Top Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
                <div className="flex items-center gap-2 text-xs tabular-nums">
                  <span className="font-semibold text-emerald-400">
                    Повторень: {selectedWord.repetitionCount ?? selectedWord.card?.reps ?? 0}
                  </span>
                  <span className="text-slate-500">·</span>
                  <span className="text-slate-300">
                    Пріоритет:{' '}
                    {(selectedWord.repetitionCount ?? 0) === 0
                      ? 'високий'
                      : (selectedWord.repetitionCount ?? 0) <= 2
                        ? 'середній'
                        : 'звичайний'}
                  </span>
                  {selectedWord.aiVerified && (
                    <span className="inline-flex items-center gap-1 text-emerald-400">
                      · <CheckCircle2 className="h-3.5 w-3.5" /> AI перевірено
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleExpandCard(selectedWord)}
                    disabled={expandingId === selectedWord.id}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-60"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {expandingId === selectedWord.id ? 'Оновлюю...' : 'Розширити картку'}
                  </button>
                  <button
                    onClick={() => openEditModal(selectedWord)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 text-xs font-medium text-slate-200 hover:bg-slate-800"
                    aria-label="Редагувати"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Редагувати
                  </button>
                  <button
                    onClick={() =>
                      setConfirmDeleteId(confirmDeleteId === selectedWord.id ? null : selectedWord.id)
                    }
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-slate-700 text-rose-400 hover:bg-rose-950/50"
                    aria-label="Видалити"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {confirmDeleteId === selectedWord.id && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-900/70 bg-rose-950/40 px-4 py-2.5 text-xs">
                  <span className="text-rose-200">Точно видалити «{selectedWord.en}»?</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleDeleteWord(selectedWord.id)}
                      className="rounded-lg bg-rose-700 px-3 py-1.5 font-semibold text-white hover:bg-rose-600"
                    >
                      Так, видалити
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-300 hover:bg-slate-800"
                    >
                      Скасувати
                    </button>
                  </div>
                </div>
              )}

              {/* Two-Column Word Card Layout: Front (Left) + Back (Right) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Front Side */}
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Лицьова сторона
                    </span>
                    <button
                      onClick={() =>
                        speakEnglishWord(selectedWord.en, accent, selectedWord.audioUrl)
                      }
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl border border-slate-700 text-slate-200 hover:bg-slate-800"
                      aria-label="Прослухати вимову"
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div>
                    <h2 className="text-2xl font-bold text-slate-50 break-words">
                      {selectedWord.en}
                    </h2>
                    <p className="mt-1.5 font-mono-script text-sm text-emerald-400">
                      {selectedWord.ipa || 'IPA не вказано'}
                      {selectedWord.aiCorrectedIpa && ' (виправлено AI)'}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Частина мови:{' '}
                      <strong className="text-slate-200">
                        {selectedWord.partOfSpeech || 'не вказано'}
                      </strong>
                    </p>
                  </div>

                  <div className="pt-3 border-t border-slate-800/80 text-xs text-slate-400 space-y-1">
                    <p>
                      Стан: <strong className="text-slate-200">{selectedWord.status}</strong> · Регістр:{' '}
                      <strong className="text-slate-200">{selectedWord.register}</strong>
                    </p>
                    {selectedWord.whereFound && <p>Джерело: {selectedWord.whereFound}</p>}
                  </div>
                </div>

                {/* Back Side */}
                <div className="rounded-xl border border-emerald-900/50 bg-slate-950/70 p-4 space-y-3">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400 block">
                    Зворотна сторона
                  </span>

                  <p className="text-lg font-bold text-slate-50 leading-snug">
                    {selectedWord.uk}
                  </p>

                  {selectedWord.usageUk && (
                    <p className="text-xs text-slate-300 leading-relaxed">
                      <strong className="text-slate-200">Вживання:</strong> {selectedWord.usageUk}
                    </p>
                  )}

                  {selectedWord.synonyms && selectedWord.synonyms.length > 0 && (
                    <p className="text-xs text-slate-300">
                      <strong className="text-slate-200">Синоніми:</strong>{' '}
                      {selectedWord.synonyms.map((s) => s.synonymEn).join(', ')}
                    </p>
                  )}

                  {selectedWord.antonymsJson && selectedWord.antonymsJson.length > 0 && (
                    <p className="text-xs text-slate-300">
                      <strong className="text-slate-200">Антоніми:</strong>{' '}
                      {selectedWord.antonymsJson.join(', ')}
                    </p>
                  )}

                  {selectedWord.collocationsJson && selectedWord.collocationsJson.length > 0 && (
                    <p className="text-xs text-slate-300">
                      <strong className="text-slate-200">Словосполучення:</strong>{' '}
                      {selectedWord.collocationsJson.join(' · ')}
                    </p>
                  )}
                </div>
              </div>

              {/* Examples */}
              {selectedWord.examplesJson && selectedWord.examplesJson.length > 0 && (
                <div className="border-t border-slate-800 pt-4">
                  <h3 className="text-xs font-semibold text-slate-400">Приклади вживання</h3>
                  <ul className="mt-2.5 space-y-2.5">
                    {selectedWord.examplesJson.map((ex, i) => (
                      <li key={i} className="text-sm">
                        <p className="font-medium text-slate-100">{ex.en}</p>
                        <p className="text-slate-400">{ex.uk}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {actionFeedback && (
                <p className="text-xs font-medium text-emerald-400">{actionFeedback}</p>
              )}

              {/* Synonyms Table */}
              {selectedWord.synonyms && selectedWord.synonyms.length > 0 && (
                <div className="border-t border-slate-800 pt-4">
                  <h3 className="text-xs font-semibold text-slate-400">Синоніми та швидке додавання</h3>
                  <div className="mt-2.5 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400">
                          <th className="py-2 pr-3 font-medium">Синонім</th>
                          <th className="py-2 pr-3 font-medium">Переклад</th>
                          <th className="py-2 pr-3 font-medium">Коли вживати</th>
                          <th className="py-2 font-medium">Дія</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {selectedWord.synonyms.map((s, idx) => (
                          <tr key={idx}>
                            <td className="py-2.5 pr-3 font-semibold text-slate-100">{s.synonymEn}</td>
                            <td className="py-2.5 pr-3 text-slate-300">{s.translationUk || '—'}</td>
                            <td className="py-2.5 pr-3 text-slate-400">{s.nuanceUk}</td>
                            <td className="py-2.5">
                              <button
                                onClick={() => handleQuickAddSynonym(s)}
                                className="min-h-[34px] rounded-lg border border-slate-700 px-2.5 py-1 text-xs font-medium text-emerald-400 hover:bg-emerald-950/40 whitespace-nowrap"
                              >
                                + Вчити
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center text-sm text-slate-400">
              Виберіть слово чи вираз ліворуч, щоб побачити двоколонкову картку (лицьова й зворотна сторони), IPA, приклади та синоніми.
            </div>
          )}
        </div>
      </div>

      {/* Add Word Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4 backdrop-blur-sm">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-slate-50">Додати слово чи вираз</h2>
              <button
                onClick={() => setShowAddModal(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300">Англійською *</label>
                <input
                  type="text"
                  value={enInput}
                  onChange={(e) => setEnInput(e.target.value)}
                  placeholder="Напр.: get rid of"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-sm text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300">Українською *</label>
                <input
                  type="text"
                  value={ukInput}
                  onChange={(e) => setUkInput(e.target.value)}
                  placeholder="Напр.: позбутися чогось"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-sm text-slate-100"
                />
              </div>
            </div>

            <div className="mt-4">
              <label className="block text-xs font-medium text-slate-300">
                Де зустріла (за бажанням)
              </label>
              <input
                type="text"
                value={whereFound}
                onChange={(e) => setWhereFound(e.target.value)}
                placeholder="Книга, фільм, подкаст, урок з репетитором..."
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-sm text-slate-100"
              />
            </div>

            {formError && (
              <p className="mt-4 rounded-xl border border-rose-900 bg-rose-950/60 px-4 py-2.5 text-xs text-rose-200">
                {formError}
              </p>
            )}

            <div className="mt-5 flex flex-wrap gap-3">
              <button
                onClick={handlePreview}
                disabled={previewLoading}
                className="min-h-[44px] rounded-xl bg-slate-100 px-5 py-2.5 text-sm font-medium text-slate-900 hover:bg-slate-200 disabled:opacity-60"
              >
                {previewLoading ? 'Аналізую...' : 'Перевірити та заповнити IPA / приклади'}
              </button>
              <button
                onClick={() => handleSaveWord(false)}
                disabled={saving}
                className="min-h-[44px] rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-800"
              >
                Зберегти вручну одразу
              </button>
            </div>

            {previewData && (
              <div className="mt-6 space-y-4 border-t border-slate-800 pt-5">
                {previewData.duplicate && (
                  <div className="rounded-xl border border-amber-800 bg-amber-950/50 p-4 text-xs text-amber-100">
                    <p className="font-semibold flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4" />
                      Слово «{previewData.duplicate.en}» вже є у словнику ({previewData.duplicate.uk}).
                    </p>
                    <button
                      onClick={() => handleSaveWord(true)}
                      className="mt-2 min-h-[36px] rounded-lg bg-amber-700 px-3 py-1 text-xs font-medium text-white"
                    >
                      Додати як нове значення до наявного
                    </button>
                  </div>
                )}

                {previewData.preview.spellingWarning && (
                  <div className="rounded-xl border border-amber-800 bg-amber-950/50 p-3 text-xs text-amber-100">
                    Правопис: {previewData.preview.spellingWarning} · Можливий варіант:{' '}
                    <button
                      onClick={() => setEnInput(previewData.preview.enNormalized)}
                      className="underline font-semibold"
                    >
                      {previewData.preview.enNormalized}
                    </button>
                  </div>
                )}

                {!previewData.preview.translationMatch &&
                  previewData.preview.suggestedTranslationUk && (
                    <div className="rounded-xl border border-amber-800 bg-amber-950/50 p-3 text-xs text-amber-100">
                      Сумнівний переклад — пропонований варіант:{' '}
                      <strong>{previewData.preview.suggestedTranslationUk}</strong>{' '}
                      <button
                        onClick={() => setUkInput(previewData.preview.suggestedTranslationUk || ukInput)}
                        className="ml-2 underline font-semibold"
                      >
                        Прийняти варіант
                      </button>
                    </div>
                  )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400">
                      Англійська IPA {previewData.preview.isIpaAiGenerated ? '(авто)' : ''}
                    </label>
                    <input
                      type="text"
                      value={editIpa}
                      onChange={(e) => setEditIpa(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 font-mono-script text-xs text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400">Частина мови</label>
                    <input
                      type="text"
                      value={editPartOfSpeech}
                      onChange={(e) => setEditPartOfSpeech(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400">Регістр</label>
                    <select
                      value={editRegister}
                      onChange={(e) => setEditRegister(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-slate-100"
                    >
                      {REGISTERS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="text-xs text-slate-300">
                  Частотність: <strong>{previewData.preview.frequencyLabel}</strong> (Zipf{' '}
                  {previewData.preview.zipfScore}
                  {previewData.preview.isAiEstimated ? ', орієнтовно' : ''})
                  {previewData.preview.isNgsl ? ' · базове слово (NGSL 1.2)' : ''} · У розмові:{' '}
                  <strong>{previewData.preview.spokenUsage}</strong>
                </div>

                {/* Editable Categories */}
                <div>
                  <p className="text-xs font-medium text-slate-400 mb-2">
                    Категорії (можна виправити перед збереженням):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {TOPICS.map((t) => {
                      const active = editCats.some((c) => c.name === t && c.type === 'тема');
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => toggleCat(editCats, setEditCats, t, 'тема')}
                          className={`min-h-[32px] rounded-lg px-2.5 py-1 text-xs transition-colors ${
                            active
                              ? 'bg-emerald-700 text-white'
                              : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {t}
                        </button>
                      );
                    })}
                    {SITUATIONS.map((s) => {
                      const active = editCats.some((c) => c.name === s && c.type === 'ситуація');
                      return (
                        <button
                          key={s}
                          type="button"
                          onClick={() => toggleCat(editCats, setEditCats, s, 'ситуація')}
                          className={`min-h-[32px] rounded-lg px-2.5 py-1 text-xs transition-colors ${
                            active
                              ? 'bg-slate-100 text-slate-900'
                              : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {s}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  onClick={() => handleSaveWord(false)}
                  disabled={saving || Boolean(previewData.duplicate)}
                  className="w-full min-h-[48px] rounded-xl bg-emerald-700 py-3 text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
                >
                  {saving ? 'Збереження...' : 'Зберегти у словник'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Edit Existing Word Modal */}
      {editingWord && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4 backdrop-blur-sm">
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-50">Редагувати слово або вираз</h2>
              <button
                onClick={() => setEditingWord(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400">Англійською *</label>
                <input
                  value={editWordEn}
                  onChange={(e) => setEditWordEn(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-slate-100"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400">Українською *</label>
                <input
                  value={editWordUk}
                  onChange={(e) => setEditWordUk(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs text-slate-400">Англійська IPA</label>
                <input
                  value={editWordIpa}
                  onChange={(e) => setEditWordIpa(e.target.value)}
                  placeholder="/.../"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 font-mono-script text-xs text-emerald-300"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400">Частина мови / тип</label>
                <input
                  value={editWordPos}
                  onChange={(e) => setEditWordPos(e.target.value)}
                  placeholder="фразове дієслово, іменник..."
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400">Стан</label>
                <select
                  value={editWordStatus}
                  onChange={(e) => setEditWordStatus(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-slate-100"
                >
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400">Регістр</label>
                <select
                  value={editWordRegister}
                  onChange={(e) => setEditWordRegister(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-slate-100"
                >
                  {REGISTERS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400">Де зустріла / джерело</label>
                <input
                  value={editWordWhere}
                  onChange={(e) => setEditWordWhere(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400">Приклад речення (EN)</label>
                <input
                  value={editWordExampleEn}
                  onChange={(e) => setEditWordExampleEn(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400">Переклад прикладу (UK)</label>
                <input
                  value={editWordExampleUk}
                  onChange={(e) => setEditWordExampleUk(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="text-xs text-slate-400">Словосполучення (через кому)</label>
              <input
                value={editWordCollocations}
                onChange={(e) => setEditWordCollocations(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-slate-100"
              />
            </div>

            <div>
              <label className="text-xs text-slate-400">Антоніми (через кому)</label>
              <input
                value={editWordAntonyms}
                onChange={(e) => setEditWordAntonyms(e.target.value)}
                placeholder="Напр.: fragile, temporary"
                className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-slate-100"
              />
            </div>

            <div>
              <label className="text-xs text-slate-400">Типові помилки / пояснення (через ;)</label>
              <input
                value={editWordMistakes}
                onChange={(e) => setEditWordMistakes(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-slate-100"
              />
            </div>

            <div>
              <p className="text-xs text-slate-400 mb-1.5">Категорії:</p>
              <div className="flex flex-wrap gap-1.5">
                {TYPES.map((t) => {
                  const active = editWordCats.some((c) => c.name === t && c.type === 'тип');
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => toggleCat(editWordCats, setEditWordCats, t, 'тип')}
                      className={`min-h-[30px] rounded-lg px-2.5 text-xs ${
                        active ? 'bg-emerald-700 text-white' : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {t}
                    </button>
                  );
                })}
                {TOPICS.map((t) => {
                  const active = editWordCats.some((c) => c.name === t && c.type === 'тема');
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => toggleCat(editWordCats, setEditWordCats, t, 'тема')}
                      className={`min-h-[30px] rounded-lg px-2.5 text-xs ${
                        active ? 'bg-slate-100 text-slate-900' : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                onClick={handleSaveEdit}
                disabled={savingEdit}
                className="flex-1 min-h-[44px] rounded-xl bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-60"
              >
                {savingEdit ? 'Збереження...' : 'Зберегти зміни'}
              </button>
              <button
                onClick={() => setEditingWord(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-700 text-sm text-slate-200 hover:bg-slate-800"
              >
                Скасувати
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CSV Import Modal */}
      {showCsvModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-100">Імпорт зі списку CSV</h2>
              <button
                onClick={() => setShowCsvModal(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Формат: <code>en,uk,ipa,partOfSpeech,frequencyLabel,register,status,whereFound</code>
            </p>
            <textarea
              rows={6}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={'resilient,стійкий,/rɪˈzɪliənt/,прикметник,Інколи,нейтральне,вчу,книга'}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 font-mono-script text-xs text-slate-100"
            />
            {csvFeedback && <p className="text-xs font-medium text-emerald-400">{csvFeedback}</p>}
            <button
              onClick={handleImportCsv}
              className="w-full min-h-[44px] rounded-xl bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-600"
            >
              Імпортувати
            </button>
          </div>
        </div>
      )}

      {/* Structured Format & JSON Auto-Import Modal */}
      {showStructuredImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-100">
                Швидкий імпорт слів (автоматичне додавання й перевірка AI)
              </h2>
              <button
                onClick={() => setShowStructuredImport(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Встав рядки у форматі:<br />
              <code className="text-emerald-300">
                [вираз] — [переклад] — [транскрипція IPA] — [частина мови] — Синоніми: [...] — Антоніми: [...] — Вживання: [...]
              </code>
              <br />
              або JSON-масив. Нові слова додаються одразу з пріоритетом, а для дублікатів оновлюються лише відсутні поля.
            </p>
            <textarea
              rows={8}
              value={structuredText}
              onChange={(e) => setStructuredText(e.target.value)}
              placeholder={
                'a hedge against — страховка від — /ə hɛdʒ əˈɡɛnst/ — phrase — Синоніми: [protection against, safeguard] — Антоніми: [exposure, risk] — Вживання: у фінансах та ризик-менеджменті'
              }
              className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3.5 font-mono-script text-xs text-slate-100"
            />
            {structuredFeedback && (
              <p className="rounded-xl border border-emerald-900 bg-emerald-950/40 px-3.5 py-2.5 text-xs font-medium text-emerald-300">
                {structuredFeedback}
              </p>
            )}
            <button
              onClick={handleStructuredImport}
              disabled={structuredImporting}
              className="w-full min-h-[46px] rounded-xl bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-60"
            >
              {structuredImporting ? 'Розбір і перевірка AI...' : 'Розібрати й додати в словник'}
            </button>
          </div>
        </div>
      )}

      {/* Undo Snackbar after deleting word(s) */}
      {undoSnackbar && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 flex items-center gap-3 rounded-2xl border border-slate-700 bg-slate-900 px-4 py-3 shadow-2xl"
        >
          <span className="text-xs sm:text-sm font-medium text-slate-100">
            {undoSnackbar.label}
          </span>
          <button
            type="button"
            onClick={handleUndoDelete}
            className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-600 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Скасувати
          </button>
        </div>
      )}
    </div>
  );
};
