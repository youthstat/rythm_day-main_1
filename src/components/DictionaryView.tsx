import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch, speakEnglishWord } from '../lib/api.ts';
import {
  getWordPracticeCategories,
  type PracticeCategoryFilter,
} from '../lib/wordPracticeHelpers.ts';
import { isWordInTodayRepeat } from '../lib/notifications.ts';
import { CURATED_VOCABULARY } from '../data/curatedVocabulary.ts';
import {
  STANDARD_WORD_FORMAT,
  type RejectedImportEntry,
  type SimilarWordCandidate,
} from '../lib/wordMatcherFormula.ts';
import type { SynonymItem, WordItem } from '../types/app.ts';
import {
  AlertTriangle,
  Check,
  CheckSquare,
  Download,
  Edit3,
  Eraser,
  FilePlus2,
  Info,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';

import {
  analyzeWordWithAi,
  buildUsageNoteFromAi,
  buildWordPayloadFromAiAnalysis,
  type AiWordAnalysis,
} from '../lib/aiWordAssistant.ts';

interface DictionaryViewProps {
  accent: 'US' | 'UK';
  todayIso?: string;
  refreshSignal?: number;
  aiEnabled?: boolean;
  onToggleAi?: (enabled: boolean) => Promise<void> | void;
  onOpenAiHelper?: (initialQuery?: string) => void;
  onWordsChanged?: () => void;
}

interface PreviewResponse {
  duplicate: WordItem | null;
  similarWords?: SimilarWordCandidate[];
  preview: {
    enNormalized: string;
    suggestedEn?: string | null;
    spellingWarning: string | null;
    translationMatch: boolean;
    suggestedTranslationUk: string | null;
    translationSource?: string;
    swappedInputs?: boolean;
    ipa: string;
    audioUrl: string;
    isIpaAiGenerated: boolean;
    partOfSpeech: string;
    usageUk?: string;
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

const STATUS_LABELS_EN: Record<string, string> = {
  усі: 'All',
  нове: 'New',
  'не знаю': "Don't know",
  вчу: 'Learning',
  повторюю: 'Reviewing',
  вивчила: 'Learned',
  знаю: 'Known',
  перевірити: 'Needs review',
};

const REGISTER_LABELS_EN: Record<string, string> = {
  нейтральне: 'Neutral',
  розмовне: 'Spoken',
  офіційне: 'Formal',
  сленг: 'Slang',
  грубе: 'Blunt',
  застаріле: 'Archaic',
};

const TOPIC_LABELS_EN: Record<string, string> = {
  дім: 'Home',
  їжа: 'Food',
  покупки: 'Shopping',
  робота: 'Work',
  подорожі: 'Travel',
  'здоров’я': 'Health',
  емоції: 'Emotions',
  стосунки: 'Relationships',
  навчання: 'Study',
  'кіно та сценарії': 'Film & Script',
  йога: 'Yoga',
};

const TYPE_LABELS_EN: Record<string, string> = {
  слово: 'Word',
  'фразове дієслово': 'Phrasal Verb',
  ідіома: 'Idiom',
  'сталий вираз': 'Fixed Expression',
  'розмовна фраза': 'Spoken Phrase',
};

const SITUATION_LABELS_EN: Record<string, string> = {
  привітання: 'Greeting',
  прохання: 'Request',
  'згода й незгода': 'Agreement',
  'телефонна розмова': 'Phone Call',
};

const PRACTICE_CATEGORY_CHIPS: Array<{ id: PracticeCategoryFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'phrases', label: 'Phrases' },
  { id: 'phrasal_verbs', label: 'Phrasal Verbs' },
  { id: 'verbs', label: 'Verbs' },
  { id: 'nouns', label: 'Nouns' },
  { id: 'adjectives', label: 'Adjectives' },
  { id: 'frequent', label: 'Frequent' },
];

export const DictionaryView: React.FC<DictionaryViewProps> = ({
  accent,
  todayIso,
  refreshSignal = 0,
  aiEnabled = false,
  onToggleAi,
  onOpenAiHelper,
  onWordsChanged,
}) => {
  const effectiveToday = todayIso || new Date().toISOString().slice(0, 10);
  const [wordsList, setWordsList] = useState<WordItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('усі');
  const [todayRepeatOnly, setTodayRepeatOnly] = useState(false);
  const [topicFilter, setTopicFilter] = useState<string>('усі');
  const [categoryFilter, setCategoryFilter] = useState<PracticeCategoryFilter>('all');
  const [repetitionFilter, setRepetitionFilter] = useState<'all' | 'zero' | 'low' | 'mastered'>('all');
  const [posFilter, setPosFilter] = useState<string>('усі');
  const [selectedWord, setSelectedWord] = useState<WordItem | null>(null);
  const [syncingCurated, setSyncingCurated] = useState(false);

  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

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

  // Clear All & Inline Delete Confirmations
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
  const [aiWordLoading, setAiWordLoading] = useState(false);
  const [aiWordResult, setAiWordResult] = useState<AiWordAnalysis | null>(null);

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
  const [structuredDiagnostics, setStructuredDiagnostics] = useState<{
    rejectedEntries: RejectedImportEntry[];
    matchedEquivalents: Array<{ input: string; matched: string; matchType: string }>;
    ignoredCount: number;
    requiredFormat: string;
  } | null>(null);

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
    const rawEn = enInput.trim();
    const rawUk = ukInput.trim();
    if (!rawEn && !rawUk) {
      setFormError('Введи хоча б англійське або українське слово.');
      return;
    }
    setFormError(null);
    setPreviewLoading(true);
    try {
      const res = await apiFetch<PreviewResponse>('/api/words/preview', {
        method: 'POST',
        body: JSON.stringify({ en: rawEn, uk: rawUk }),
      });
      setPreviewData(res);
      if (res.preview.swappedInputs) {
        setEnInput(res.preview.enNormalized || '');
        setUkInput(res.preview.suggestedTranslationUk || '');
      } else {
        if (!rawEn && res.preview.enNormalized) {
          setEnInput(res.preview.enNormalized);
        }
        if (!rawUk && res.preview.suggestedTranslationUk) {
          setUkInput(res.preview.suggestedTranslationUk);
        }
      }
      setEditIpa(res.preview.ipa || '');
      setEditPartOfSpeech(res.preview.partOfSpeech || '');
      setEditRegister(res.preview.register || 'нейтральне');
      setEditCats(res.preview.suggestedCategories || []);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Preview check failed');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleSaveWord = async (allowAppendMeaning = false) => {
    if (!enInput.trim() && !ukInput.trim()) {
      setFormError('Введи хоча б англійське або українське слово.');
      return;
    }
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
          usageUk: p?.usageUk || '',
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
      setAiWordResult(null);
      await loadWords();
      onWordsChanged?.();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Failed to save word');
    } finally {
      setSaving(false);
    }
  };

  const handleAiAnalyzeInModal = async () => {
    const query = (enInput.trim() || ukInput.trim());
    if (!query) {
      setFormError('Введи слово, розмовну фразу або сленг (EN чи UK).');
      return;
    }
    setFormError(null);
    if (!aiEnabled) {
      await onToggleAi?.(true);
    }
    setAiWordLoading(true);
    try {
      const { analysis } = await analyzeWordWithAi({
        query,
        context: whereFound.trim(),
        accent,
      });
      setAiWordResult(analysis);
      if (analysis.en) setEnInput(analysis.en);
      if (analysis.uk) setUkInput(analysis.uk);
      if (analysis.ipa) setEditIpa(analysis.ipa);
      if (analysis.partOfSpeech) setEditPartOfSpeech(analysis.partOfSpeech);
      if (analysis.register) setEditRegister(analysis.register);
      if (analysis.categories?.length) setEditCats(analysis.categories);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'AI аналіз не вдався.');
    } finally {
      setAiWordLoading(false);
    }
  };

  const handleSaveAiWordFromModal = async () => {
    if (!aiWordResult || saving) return;
    setSaving(true);
    setFormError(null);
    try {
      const payload = buildWordPayloadFromAiAnalysis(
        {
          ...aiWordResult,
          en: enInput.trim() || aiWordResult.en,
          uk: ukInput.trim() || aiWordResult.uk,
          ipa: editIpa.trim() || aiWordResult.ipa,
          partOfSpeech: editPartOfSpeech.trim() || aiWordResult.partOfSpeech,
          register: (editRegister as AiWordAnalysis['register']) || aiWordResult.register,
          categories: editCats.length ? editCats : aiWordResult.categories,
        },
        { whereFound: whereFound.trim() || undefined }
      );
      await apiFetch('/api/words', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setShowAddModal(false);
      setEnInput('');
      setUkInput('');
      setWhereFound('');
      setEditIpa('');
      setEditPartOfSpeech('');
      setPreviewData(null);
      setAiWordResult(null);
      await loadWords();
      onWordsChanged?.();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Не вдалося додати слово.');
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
          whereFound: 'Added from synonyms',
          ...prev.preview,
          categories: prev.preview.suggestedCategories,
        }),
      });
      setActionFeedback(`Added "${syn.synonymEn}" to dictionary.`);
      await loadWords();
      onWordsChanged?.();
    } catch (err: unknown) {
      setActionFeedback(err instanceof Error ? err.message : 'Failed to add synonym');
    }
  };

  const handleSaveEdit = async () => {
    if (!editingWord || (!editWordEn.trim() && !editWordUk.trim())) return;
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
    if (snapshot) showUndoToast([snapshot], `Deleted "${snapshot.en}"`);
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
        showUndoToast(snapshot, `Deleted ${snapshot.length} words`);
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
        showUndoToast(snapshot, `Cleared dictionary (${snapshot.length})`);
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
    a.download = 'daily-rhythm-dictionary.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportCsv = async () => {
    setCsvFeedback(null);
    try {
      const res = await apiFetch<{
        importedCount: number;
        updatedCount?: number;
        skippedDuplicates?: number;
        rejectedRows?: number;
      }>('/api/words/import-csv', {
        method: 'POST',
        body: JSON.stringify({ csv: csvText }),
      });
      const details = [
        `Додано: ${res.importedCount}`,
        res.updatedCount ? `Оновлено: ${res.updatedCount}` : '',
        res.skippedDuplicates ? `Дублікати/схожі: ${res.skippedDuplicates}` : '',
        res.rejectedRows ? `Пропущено: ${res.rejectedRows}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      setCsvFeedback(details);
      if ((res.importedCount > 0 || (res.updatedCount ?? 0) > 0) && !res.rejectedRows) {
        setCsvText('');
      }
      await loadWords();
      onWordsChanged?.();
    } catch (err: unknown) {
      setCsvFeedback(err instanceof Error ? err.message : 'Import error');
    }
  };

  const handleStructuredImport = async () => {
    if (!structuredText.trim()) return;
    setStructuredImporting(true);
    setStructuredFeedback(null);
    setStructuredDiagnostics(null);
    try {
      const res = await apiFetch<{
        addedCount: number;
        updatedCount: number;
        equivalentMatchedCount?: number;
        verifiedCount: number;
        queuedCount: number;
        needsReviewCount: number;
        ignoredCount?: number;
        rejectedEntries?: RejectedImportEntry[];
        matchedEquivalents?: Array<{ input: string; matched: string; matchType: string }>;
        requiredFormat?: string;
      }>('/api/words/parse-import', {
        method: 'POST',
        body: JSON.stringify({ input: structuredText }),
      });
      const rejectedEntries = res.rejectedEntries || [];
      const matchedEquivalents = res.matchedEquivalents || [];
      setStructuredDiagnostics({
        rejectedEntries,
        matchedEquivalents,
        ignoredCount: res.ignoredCount ?? 0,
        requiredFormat: res.requiredFormat || STANDARD_WORD_FORMAT,
      });
      const parts = [
        `Додано: ${res.addedCount}`,
        res.updatedCount > 0 ? `Оновлено: ${res.updatedCount}` : '',
        matchedEquivalents.length > 0 ? `Схожих об’єднано: ${matchedEquivalents.length}` : '',
        res.verifiedCount > 0 ? `Перевірено: ${res.verifiedCount}` : '',
        rejectedEntries.length > 0 ? `Пропущено: ${rejectedEntries.length}` : '',
      ].filter(Boolean);
      setStructuredFeedback(parts.join(' · '));
      if (rejectedEntries.length === 0) {
        setStructuredText('');
      }
      await loadWords();
      onWordsChanged?.();
    } catch (err: unknown) {
      setStructuredFeedback(err instanceof Error ? err.message : 'Parse error');
    } finally {
      setStructuredImporting(false);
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
          ? `Added ${res.addedCount} core words. Total: ${res.totalCount}.`
          : `All core words are already in dictionary (${res.totalCount}).`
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
      return (
        matchQuery &&
        matchStatus &&
        matchTopic &&
        matchPracticeCat &&
        matchRepetition &&
        matchPos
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
  ]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: wordsList.length };
    for (const chip of PRACTICE_CATEGORY_CHIPS) {
      if (chip.id !== 'all') counts[chip.id] = 0;
    }
    for (const w of wordsList) {
      const cats = getWordPracticeCategories(w);
      for (const c of cats) {
        counts[c] = (counts[c] || 0) + 1;
      }
    }
    return counts;
  }, [wordsList]);

  useEffect(() => {
    setVisibleLimit(60);
  }, [search, statusFilter, todayRepeatOnly, topicFilter, categoryFilter, repetitionFilter, posFilter]);

  const visibleWords = useMemo(
    () => filtered.slice(0, visibleLimit),
    [filtered, visibleLimit]
  );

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
    <div className="space-y-4">
      {/* Header Toolbar */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-50">Dictionary</h1>
            <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
              Total: {wordsList.length} · Shown: {filtered.length} · Accent: {accent}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setShowAddModal(true)}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-600 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Word
            </button>
            {onOpenAiHelper && (
              <button
                type="button"
                onClick={() => onOpenAiHelper(search.trim())}
                className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  aiEnabled
                    ? 'border-amber-600/70 bg-amber-950/40 text-amber-200 hover:bg-amber-900/50'
                    : 'border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                AI Сленг
              </button>
            )}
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
              className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                selectionMode
                  ? 'border-emerald-500 bg-emerald-950/50 text-emerald-200'
                  : 'border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800'
              }`}
            >
              <CheckSquare className="h-3.5 w-3.5" />
              {selectionMode ? 'Cancel' : 'Select'}
            </button>
            <button
              onClick={() => setShowStructuredImport(true)}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-700/70 bg-emerald-950/30 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-950/60 whitespace-nowrap shrink-0"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              Import List
            </button>
            {wordsList.length < CURATED_VOCABULARY.length && (
              <button
                onClick={handleSyncCurated}
                disabled={syncingCurated}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-sky-700/70 bg-sky-950/30 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-950/50 whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {syncingCurated ? 'Syncing...' : 'Core Words'}
              </button>
            )}
            <button
              onClick={handleExportCsv}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </button>
            <button
              onClick={() => setShowCsvModal(true)}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5" />
              Import CSV
            </button>
            {wordsList.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-rose-900/70 px-2.5 py-1.5 text-xs font-medium text-rose-400 hover:bg-rose-950/40 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Multi-select action bar */}
        {selectionMode && (
          <div className="rounded-xl border border-emerald-800/70 bg-emerald-950/25 p-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-emerald-200 tabular-nums">
                Selected: {selectedIds.length}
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
                className="min-h-[34px] rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
              >
                {filtered.length > 0 && filtered.every((w) => selectedIds.includes(w.id))
                  ? 'Deselect visible'
                  : `Select visible (${filtered.length})`}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedIds.length > 0 && !confirmBulkDelete && (
                <button
                  type="button"
                  onClick={() => setConfirmBulkDelete(true)}
                  className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl bg-rose-700 px-3 text-xs font-semibold text-white hover:bg-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete ({selectedIds.length})
                </button>
              )}
              {confirmBulkDelete && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-rose-200 font-medium">
                    Delete {selectedIds.length} words?
                  </span>
                  <button
                    type="button"
                    disabled={bulkDeleting}
                    onClick={handleBulkDeleteSelected}
                    className="min-h-[32px] rounded-lg bg-rose-700 px-3 text-xs font-semibold text-white hover:bg-rose-600 disabled:opacity-60"
                  >
                    {bulkDeleting ? 'Deleting...' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmBulkDelete(false)}
                    className="min-h-[32px] rounded-lg border border-slate-700 px-2.5 text-xs text-slate-200 hover:bg-slate-800"
                  >
                    No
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
                className="min-h-[34px] rounded-xl border border-slate-700 px-3 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                Done
              </button>
            </div>
          </div>
        )}

        {confirmClearAll && (
          <div className="rounded-xl border border-rose-800/80 bg-rose-950/40 p-3 flex flex-wrap items-center justify-between gap-2.5">
            <p className="text-xs font-medium text-rose-200">
              Delete all {wordsList.length} dictionary words?
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={clearingAll}
                onClick={handleClearAllWords}
                className="min-h-[34px] rounded-xl bg-rose-700 px-3 text-xs font-semibold text-white hover:bg-rose-600 disabled:opacity-60"
              >
                {clearingAll ? 'Clearing...' : 'Delete All'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearAll(false)}
                className="min-h-[34px] rounded-xl border border-slate-700 px-3 text-xs font-medium text-slate-200 hover:bg-slate-800"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Search & Filters */}
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search words, phrases, or translations..."
              className="min-h-[40px] w-full rounded-xl border border-slate-700 bg-slate-950 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value={repetitionFilter}
              onChange={(e) => setRepetitionFilter(e.target.value as 'all' | 'zero' | 'low' | 'mastered')}
              aria-label="Filter by repetitions"
              className="min-h-[38px] rounded-xl border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-200"
            >
              <option value="all">Reps: All</option>
              <option value="zero">0 reps (priority)</option>
              <option value="low">1–2 reps</option>
              <option value="mastered">3+ reps</option>
            </select>

            <select
              value={posFilter}
              onChange={(e) => setPosFilter(e.target.value)}
              aria-label="Filter by part of speech"
              className="min-h-[38px] rounded-xl border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-200"
            >
              <option value="усі">POS: All</option>
              {uniquePartsOfSpeech.map((pos) => (
                <option key={pos} value={pos}>
                  {pos}
                </option>
              ))}
            </select>

            <select
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value)}
              aria-label="Filter by topic"
              className="min-h-[38px] rounded-xl border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-200"
            >
              <option value="усі">All tags</option>
              {TOPICS.map((t) => (
                <option key={t} value={t}>
                  Topic: {TOPIC_LABELS_EN[t] || t}
                </option>
              ))}
              {TYPES.map((t) => (
                <option key={t} value={t}>
                  Type: {TYPE_LABELS_EN[t] || t}
                </option>
              ))}
              {LEVELS.map((l) => (
                <option key={l} value={l}>
                  Level: {l}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Status Chips + "Today Repeat" */}
        <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-800/80 p-1">
          <button
            type="button"
            onClick={() => setTodayRepeatOnly((v) => !v)}
            className={`min-h-[32px] rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums ${
              todayRepeatOnly
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-amber-300 hover:bg-slate-900/60'
            }`}
          >
            Today ({todayRepeatCount})
          </button>
          {['усі', ...STATUSES, 'перевірити'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`min-h-[32px] rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === st
                  ? 'bg-slate-900 text-slate-100 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {STATUS_LABELS_EN[st] || st}
            </button>
          ))}
        </div>

        {/* Category Filter Strip */}
        <div className="flex flex-wrap items-center gap-1.5">
          {PRACTICE_CATEGORY_CHIPS.map((chip) => {
            const count = categoryCounts[chip.id] ?? 0;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setCategoryFilter(chip.id)}
                className={`min-h-[32px] rounded-xl px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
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

      {/* Main Split: Word List (with immediate translations) + Word Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-6 rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-3.5 py-2.5 text-xs text-slate-400">
            <span>Tap word for details · Hold row to multi-select</span>
          </div>

          {loading ? (
            <div className="p-6 text-center text-sm text-slate-400">Loading dictionary...</div>
          ) : filtered.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-400">
              No words match your filters. Tap Add Word or adjust filters.
            </div>
          ) : (
            <>
            <ul className="divide-y divide-slate-800">
              {visibleWords.map((w) => {
                const isSelected = selectedIds.includes(w.id);

                return (
                  <li
                    key={w.id}
                    onPointerDown={(e) => startRowLongPress(w.id, e)}
                    onPointerMove={moveRowLongPress}
                    onPointerUp={cancelRowLongPress}
                    onPointerCancel={cancelRowLongPress}
                    className={`px-3.5 sm:px-4 py-3 transition-colors ${
                      isSelected
                        ? 'bg-emerald-950/35'
                        : selectedWord?.id === w.id
                          ? 'bg-slate-800/50'
                          : 'hover:bg-slate-800/35'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      {selectionMode && (
                        <button
                          type="button"
                          onClick={() => toggleSelectWordId(w.id)}
                          aria-label={`Select ${w.en}`}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-emerald-400 shrink-0"
                        >
                          {isSelected ? (
                            <CheckSquare className="h-4 w-4" />
                          ) : (
                            <Square className="h-4 w-4 text-slate-500" />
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
                            setSelectedWord(selectedWord?.id === w.id ? null : w);
                          }
                        }}
                        className="min-w-0 flex-1 text-left space-y-0.5"
                      >
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span className="text-sm sm:text-base font-bold text-slate-100 leading-snug break-words">
                            {w.en || w.uk}
                          </span>
                          {w.ipa && (
                            <span className="font-mono-script text-xs sm:text-sm text-emerald-400">
                              {w.ipa}
                            </span>
                          )}
                        </div>
                        <p className="text-xs sm:text-sm font-medium text-slate-200 break-words leading-snug">
                          {w.en ? (
                            w.uk || <span className="italic text-slate-500">без перекладу</span>
                          ) : (
                            <span className="italic text-slate-500">без англійського відповідника</span>
                          )}
                        </p>
                        <p className="text-xs text-slate-400 tabular-nums">
                          {w.partOfSpeech ? `${w.partOfSpeech} · ` : ''}
                          {STATUS_LABELS_EN[w.status] || w.status} · Reps: {w.repetitionCount ?? w.card?.reps ?? 0}
                        </p>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        {w.en && (
                          <button
                            type="button"
                            onClick={() => speakEnglishWord(w.en, accent, w.audioUrl)}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-700 hover:text-slate-100"
                            aria-label={`Pronounce ${w.en}`}
                            title="Pronounce"
                          >
                            <Volume2 className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedWord(selectedWord?.id === w.id ? null : w)}
                          className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl hover:bg-slate-700 ${
                            selectedWord?.id === w.id ? 'text-emerald-400' : 'text-slate-400 hover:text-slate-100'
                          }`}
                          aria-label={`Card details for ${w.en}`}
                          title="Details"
                        >
                          <Info className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(w)}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-300 hover:bg-slate-700 hover:text-emerald-300"
                          aria-label={`Edit ${w.en}`}
                          title="Edit"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDeleteId(confirmDeleteId === w.id ? null : w.id)
                          }
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-rose-400 hover:bg-rose-950/60"
                          aria-label={`Delete ${w.en}`}
                          title="Delete"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {confirmDeleteId === w.id && (
                      <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-rose-900/70 bg-rose-950/40 px-3 py-2 text-xs">
                        <span className="text-rose-200">Delete "{w.en || w.uk}"?</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDeleteWord(w.id)}
                            className="rounded-lg bg-rose-700 px-2.5 py-1 font-semibold text-white hover:bg-rose-600"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg border border-slate-700 px-2 py-1 text-slate-300 hover:bg-slate-800"
                          >
                            No
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {filtered.length > visibleLimit && (
              <div className="border-t border-slate-800 px-3.5 py-3 flex flex-wrap items-center justify-between gap-2 bg-slate-950/50 text-xs">
                <span className="text-slate-400 tabular-nums">
                  Показано {visibleWords.length} із {filtered.length}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((prev) => prev + 60)}
                    className="min-h-[34px] rounded-xl border border-slate-700 bg-slate-900 px-3 font-semibold text-slate-100 hover:bg-slate-800"
                  >
                    Показати ще (+60)
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibleLimit(filtered.length)}
                    className="min-h-[34px] rounded-xl border border-slate-800 px-2.5 text-slate-300 hover:bg-slate-800"
                  >
                    Усі
                  </button>
                </div>
              </div>
            )}
            </>
          )}
        </div>

        {/* Selected Word Full Card */}
        <div className="lg:col-span-6">
          {selectedWord ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5 space-y-4">
              {/* Top Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
                <div className="flex items-center gap-2 text-xs tabular-nums">
                  <span className="font-semibold text-emerald-400">
                    Reps: {selectedWord.repetitionCount ?? selectedWord.card?.reps ?? 0}
                  </span>
                  <span className="text-slate-500">·</span>
                  <span className="text-slate-300">
                    Priority:{' '}
                    {(selectedWord.repetitionCount ?? 0) === 0
                      ? 'High'
                      : (selectedWord.repetitionCount ?? 0) <= 2
                        ? 'Medium'
                        : 'Normal'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => openEditModal(selectedWord)}
                    className="min-h-[34px] inline-flex items-center gap-1 rounded-xl border border-slate-700 px-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                    aria-label="Edit"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button
                    onClick={() =>
                      setConfirmDeleteId(confirmDeleteId === selectedWord.id ? null : selectedWord.id)
                    }
                    className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl border border-slate-700 text-rose-400 hover:bg-rose-950/50"
                    aria-label="Delete"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {confirmDeleteId === selectedWord.id && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-900/70 bg-rose-950/40 px-3 py-2 text-xs">
                  <span className="text-rose-200">Delete "{selectedWord.en || selectedWord.uk}"?</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleDeleteWord(selectedWord.id)}
                      className="rounded-lg bg-rose-700 px-2.5 py-1 font-semibold text-white hover:bg-rose-600"
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded-lg border border-slate-700 px-2.5 py-1 text-slate-300 hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Two-Column Word Card Layout: Front + Back */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Front
                    </span>
                    {selectedWord.en && (
                      <button
                        onClick={() =>
                          speakEnglishWord(selectedWord.en, accent, selectedWord.audioUrl)
                        }
                        className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-xl border border-slate-700 text-slate-200 hover:bg-slate-800"
                        aria-label="Pronounce"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div>
                    <h2 className="text-lg font-bold text-slate-50 break-words">
                      {selectedWord.en || (
                        <span className="italic text-slate-500 text-sm font-medium">
                          без англійського відповідника
                        </span>
                      )}
                    </h2>
                    <p className="mt-1 font-mono-script text-xs text-emerald-400">
                      {selectedWord.ipa || 'No IPA'}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      POS:{' '}
                      <strong className="text-slate-200">
                        {selectedWord.partOfSpeech || '—'}
                      </strong>
                    </p>
                  </div>

                  <div className="pt-2 border-t border-slate-800/80 text-xs text-slate-400 space-y-1">
                    <p>
                      Status:{' '}
                      <strong className="text-slate-200">
                        {STATUS_LABELS_EN[selectedWord.status] || selectedWord.status}
                      </strong>{' '}
                      · Register:{' '}
                      <strong className="text-slate-200">
                        {REGISTER_LABELS_EN[selectedWord.register] || selectedWord.register}
                      </strong>
                    </p>
                    {selectedWord.whereFound && <p>Source: {selectedWord.whereFound}</p>}
                  </div>
                </div>

                <div className="rounded-xl border border-emerald-900/50 bg-slate-950/70 p-3.5 space-y-2.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400 block">
                    Back
                  </span>

                  <p className="text-base font-bold text-slate-50 leading-snug">
                    {selectedWord.uk || (
                      <span className="italic text-slate-500 text-sm font-medium">
                        без перекладу
                      </span>
                    )}
                  </p>

                  {selectedWord.usageUk && (
                    <p className="text-xs text-slate-300 leading-relaxed">
                      <strong className="text-slate-200">Usage:</strong> {selectedWord.usageUk}
                    </p>
                  )}

                  {selectedWord.synonyms && selectedWord.synonyms.length > 0 && (
                    <p className="text-xs text-slate-300">
                      <strong className="text-slate-200">Synonyms:</strong>{' '}
                      {selectedWord.synonyms.map((s) => s.synonymEn).join(', ')}
                    </p>
                  )}

                  {selectedWord.antonymsJson && selectedWord.antonymsJson.length > 0 && (
                    <p className="text-xs text-slate-300">
                      <strong className="text-slate-200">Antonyms:</strong>{' '}
                      {selectedWord.antonymsJson.join(', ')}
                    </p>
                  )}

                  {selectedWord.collocationsJson && selectedWord.collocationsJson.length > 0 && (
                    <p className="text-xs text-slate-300">
                      <strong className="text-slate-200">Collocations:</strong>{' '}
                      {selectedWord.collocationsJson.join(' · ')}
                    </p>
                  )}
                </div>
              </div>

              {/* Examples */}
              {selectedWord.examplesJson && selectedWord.examplesJson.length > 0 && (
                <div className="border-t border-slate-800 pt-3">
                  <h3 className="text-xs font-semibold text-slate-400">Examples</h3>
                  <ul className="mt-2 space-y-2">
                    {selectedWord.examplesJson.map((ex, i) => (
                      <li key={i} className="text-xs">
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
                <div className="border-t border-slate-800 pt-3">
                  <h3 className="text-xs font-semibold text-slate-400">Synonyms</h3>
                  <div className="mt-2 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400">
                          <th className="py-1.5 pr-2.5 font-medium">Synonym</th>
                          <th className="py-1.5 pr-2.5 font-medium">Translation</th>
                          <th className="py-1.5 pr-2.5 font-medium">Nuance</th>
                          <th className="py-1.5 font-medium">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {selectedWord.synonyms.map((s, idx) => (
                          <tr key={idx}>
                            <td className="py-2 pr-2.5 font-semibold text-slate-100">{s.synonymEn}</td>
                            <td className="py-2 pr-2.5 text-slate-300">{s.translationUk || '—'}</td>
                            <td className="py-2 pr-2.5 text-slate-400">{s.nuanceUk}</td>
                            <td className="py-2">
                              <button
                                onClick={() => handleQuickAddSynonym(s)}
                                className="min-h-[30px] rounded-lg border border-slate-700 px-2 py-1 text-[11px] font-medium text-emerald-400 hover:bg-emerald-950/40 whitespace-nowrap"
                              >
                                + Learn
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
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center text-xs text-slate-400">
              Select a word or expression on the left to view its full front/back card, IPA, examples, and synonyms.
            </div>
          )}
        </div>
      </div>

      {/* Add Word Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="max-h-[85dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-50">Add Word or Phrase</h2>
              <button
                onClick={() => setShowAddModal(false)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2.5 text-[11px] text-slate-400 leading-relaxed">
              Можна заповнити лише одне поле (англійською або українською) — переклад і IPA підтягнуться автоматично. Якщо не знайдуться, слово збережеться як є.
            </p>

            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300">English</label>
                <input
                  type="text"
                  value={enInput}
                  onChange={(e) => setEnInput(e.target.value)}
                  placeholder="e.g., get rid of"
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300">Ukrainian</label>
                <input
                  type="text"
                  value={ukInput}
                  onChange={(e) => setUkInput(e.target.value)}
                  placeholder="Український переклад (необов’язково)..."
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-slate-100"
                />
              </div>
            </div>

            <div className="mt-3">
              <label className="block text-[11px] font-medium text-slate-300">
                Source / Context (optional)
              </label>
              <input
                type="text"
                value={whereFound}
                onChange={(e) => setWhereFound(e.target.value)}
                placeholder="Book, movie, podcast, tutor lesson..."
                className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-slate-100"
              />
            </div>

            {formError && (
              <p className="mt-3 rounded-xl border border-rose-900 bg-rose-950/60 px-3.5 py-2 text-xs text-rose-200">
                {formError}
              </p>
            )}

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleAiAnalyzeInModal()}
                disabled={aiWordLoading || (!enInput.trim() && !ukInput.trim())}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-amber-600/70 bg-amber-950/50 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-900/60 disabled:opacity-60"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {aiWordLoading
                  ? 'AI аналізує...'
                  : aiEnabled
                    ? 'AI: переклад і коли вживати'
                    : 'Увімкнути AI і розібрати'}
              </button>
              <button
                type="button"
                onClick={handlePreview}
                disabled={previewLoading || (!enInput.trim() && !ukInput.trim())}
                className="min-h-[40px] rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-200 disabled:opacity-60"
              >
                {previewLoading ? 'Пошук...' : 'Словник / IPA'}
              </button>
              <button
                type="button"
                onClick={() =>
                  aiWordResult ? void handleSaveAiWordFromModal() : void handleSaveWord(false)
                }
                disabled={saving || (!enInput.trim() && !ukInput.trim())}
                className="min-h-[40px] rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-60"
              >
                {saving ? 'Збереження...' : 'Додати до бази слів'}
              </button>
              {(enInput || ukInput || whereFound || previewData || aiWordResult) && (
                <button
                  type="button"
                  onClick={() => {
                    setEnInput('');
                    setUkInput('');
                    setWhereFound('');
                    setEditIpa('');
                    setEditPartOfSpeech('');
                    setPreviewData(null);
                    setAiWordResult(null);
                    setFormError(null);
                  }}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  Очистити поля
                </button>
              )}
            </div>

            {aiWordResult && (
              <div className="mt-4 rounded-2xl border border-emerald-800/70 bg-slate-950/85 p-3.5 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-lg border border-amber-600/70 bg-amber-950/60 px-2 py-0.5 font-semibold text-amber-200">
                      <Sparkles className="h-3 w-3" />
                      {aiWordResult.register}
                    </span>
                    {aiWordResult.partOfSpeech && (
                      <span className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-0.5 text-slate-300">
                        {aiWordResult.partOfSpeech}
                      </span>
                    )}
                    {aiWordResult.ipa && (
                      <span className="font-mono-script text-emerald-400">
                        {aiWordResult.ipa}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {aiWordResult.frequencyLabel}
                  </span>
                </div>

                {aiWordResult.toneNoteUk && (
                  <p className="text-[11px] text-slate-400">{aiWordResult.toneNoteUk}</p>
                )}

                <div className="rounded-xl border border-emerald-900/50 bg-emerald-950/25 p-2.5 space-y-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    Коли і де зустрічається
                  </p>
                  <p className="text-xs text-slate-100 leading-relaxed">
                    {buildUsageNoteFromAi(aiWordResult)}
                  </p>
                  {aiWordResult.avoidWhenUk && (
                    <p className="text-[11px] text-amber-200/90">
                      <strong>Обережно:</strong> {aiWordResult.avoidWhenUk}
                    </p>
                  )}
                </div>

                {aiWordResult.examples.length > 0 && (
                  <ul className="space-y-1">
                    {aiWordResult.examples.slice(0, 2).map((ex, idx) => (
                      <li
                        key={idx}
                        className="rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1.5"
                      >
                        <p className="text-slate-100">“{ex.en}”</p>
                        <p className="text-[11px] text-slate-400">
                          {ex.uk}
                          {ex.situationUk ? ` · ${ex.situationUk}` : ''}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}

                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveAiWordFromModal()}
                  className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 font-semibold text-white hover:bg-emerald-600 disabled:opacity-60"
                >
                  <Plus className="h-4 w-4" />
                  {saving ? 'Додавання...' : 'Додати це слово до бази слів'}
                </button>
              </div>
            )}

            {previewData && (
              <div className="mt-5 space-y-3.5 border-t border-slate-800 pt-4">
                {previewData.duplicate && (
                  <div className="rounded-xl border border-amber-800 bg-amber-950/50 p-3 text-xs text-amber-100">
                    <p className="font-semibold flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4" />
                      «{previewData.duplicate.en || previewData.duplicate.uk}» вже є у словнику
                      {previewData.duplicate.uk ? ` (${previewData.duplicate.uk})` : ''}.
                    </p>
                    <button
                      onClick={() => handleSaveWord(true)}
                      className="mt-2 min-h-[34px] rounded-lg bg-amber-700 px-3 py-1 text-xs font-medium text-white hover:bg-amber-600"
                    >
                      Оновити / додати значення
                    </button>
                  </div>
                )}

                {previewData.similarWords && previewData.similarWords.length > 0 && (
                  <div className="rounded-xl border border-sky-900/70 bg-sky-950/30 p-2.5 text-xs space-y-1.5">
                    <p className="text-[11px] font-semibold text-sky-300">
                      Схожі слова (натисни, щоб підставити):
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {previewData.similarWords.map((sw, i) => (
                        <button
                          key={`${sw.en}-${sw.uk}-${i}`}
                          type="button"
                          onClick={() => {
                            if (sw.en) setEnInput(sw.en);
                            if (sw.uk) setUkInput(sw.uk);
                            if (sw.ipa) setEditIpa(sw.ipa);
                            if (sw.partOfSpeech) setEditPartOfSpeech(sw.partOfSpeech);
                          }}
                          className="rounded-lg border border-sky-800/70 bg-slate-900 px-2.5 py-1 text-[11px] text-sky-100 hover:bg-sky-900/50 text-left"
                        >
                          <span className="font-semibold">{sw.en}</span>
                          {sw.uk ? <span className="text-slate-300"> — {sw.uk}</span> : null}
                          {sw.ipa ? (
                            <span className="ml-1 font-mono-script text-emerald-400">{sw.ipa}</span>
                          ) : null}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {previewData.preview.spellingWarning && (
                  <div className="rounded-xl border border-amber-800 bg-amber-950/50 p-2.5 text-xs text-amber-100">
                    Spelling: {previewData.preview.spellingWarning} · Suggestion:{' '}
                    <button
                      onClick={() => setEnInput(previewData.preview.enNormalized)}
                      className="underline font-semibold"
                    >
                      {previewData.preview.enNormalized}
                    </button>
                  </div>
                )}

                {previewData.preview.suggestedTranslationUk &&
                  previewData.preview.suggestedTranslationUk !== ukInput.trim() && (
                    <div className="rounded-xl border border-amber-800 bg-amber-950/50 p-2.5 text-xs text-amber-100">
                      Знайдений переклад:{' '}
                      <strong>{previewData.preview.suggestedTranslationUk}</strong>{' '}
                      <button
                        onClick={() => setUkInput(previewData.preview.suggestedTranslationUk || ukInput)}
                        className="ml-2 underline font-semibold"
                      >
                        Підставити
                      </button>
                    </div>
                  )}

                {previewData.preview.suggestedEn &&
                  previewData.preview.suggestedEn !== enInput.trim() && (
                    <div className="rounded-xl border border-amber-800 bg-amber-950/50 p-2.5 text-xs text-amber-100">
                      Знайдений англійський відповідник:{' '}
                      <strong>{previewData.preview.suggestedEn}</strong>{' '}
                      <button
                        onClick={() => setEnInput(previewData.preview.suggestedEn || enInput)}
                        className="ml-2 underline font-semibold"
                      >
                        Підставити
                      </button>
                    </div>
                  )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-400">
                      IPA {previewData.preview.isIpaAiGenerated ? '(auto)' : ''}
                    </label>
                    <input
                      type="text"
                      value={editIpa}
                      onChange={(e) => setEditIpa(e.target.value)}
                      className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 font-mono-script text-xs text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400">Part of Speech</label>
                    <input
                      type="text"
                      value={editPartOfSpeech}
                      onChange={(e) => setEditPartOfSpeech(e.target.value)}
                      className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400">Register</label>
                    <select
                      value={editRegister}
                      onChange={(e) => setEditRegister(e.target.value)}
                      className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-100"
                    >
                      {REGISTERS.map((r) => (
                        <option key={r} value={r}>
                          {REGISTER_LABELS_EN[r] || r}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="text-xs text-slate-300">
                  Frequency: <strong>{previewData.preview.frequencyLabel}</strong> (Zipf{' '}
                  {previewData.preview.zipfScore}
                  {previewData.preview.isAiEstimated ? ', est.' : ''})
                  {previewData.preview.isNgsl ? ' · Core (NGSL 1.2)' : ''} · Spoken:{' '}
                  <strong>{previewData.preview.spokenUsage}</strong>
                </div>

                {/* Editable Categories */}
                <div>
                  <p className="text-[11px] font-medium text-slate-400 mb-1.5">Tags:</p>
                  <div className="flex flex-wrap gap-1.5">
                    {TOPICS.map((t) => {
                      const active = editCats.some((c) => c.name === t && c.type === 'тема');
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => toggleCat(editCats, setEditCats, t, 'тема')}
                          className={`min-h-[30px] rounded-lg px-2 py-1 text-xs transition-colors ${
                            active ? 'bg-emerald-700 text-white' : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {TOPIC_LABELS_EN[t] || t}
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
                          className={`min-h-[30px] rounded-lg px-2 py-1 text-xs transition-colors ${
                            active ? 'bg-slate-100 text-slate-900' : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {SITUATION_LABELS_EN[s] || s}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  onClick={() => handleSaveWord(false)}
                  disabled={saving || Boolean(previewData.duplicate)}
                  className="w-full min-h-[42px] rounded-xl bg-emerald-700 py-2.5 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save to Dictionary'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Edit Existing Word Modal */}
      {editingWord && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="max-h-[85dvh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-3.5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-50">Edit Word</h2>
              <button
                onClick={() => setEditingWord(null)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] text-slate-400">English</label>
                <input
                  value={editWordEn}
                  onChange={(e) => setEditWordEn(e.target.value)}
                  className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-400">Ukrainian</label>
                <input
                  value={editWordUk}
                  onChange={(e) => setEditWordUk(e.target.value)}
                  className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="text-[11px] text-slate-400">IPA</label>
                <input
                  value={editWordIpa}
                  onChange={(e) => setEditWordIpa(e.target.value)}
                  placeholder="/.../"
                  className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 font-mono-script text-xs text-emerald-300"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-400">Part of Speech</label>
                <input
                  value={editWordPos}
                  onChange={(e) => setEditWordPos(e.target.value)}
                  placeholder="phrasal verb, noun..."
                  className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-400">Status</label>
                <select
                  value={editWordStatus}
                  onChange={(e) => setEditWordStatus(e.target.value)}
                  className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-100"
                >
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABELS_EN[s] || s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] text-slate-400">Register</label>
                <select
                  value={editWordRegister}
                  onChange={(e) => setEditWordRegister(e.target.value)}
                  className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-100"
                >
                  {REGISTERS.map((r) => (
                    <option key={r} value={r}>
                      {REGISTER_LABELS_EN[r] || r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-slate-400">Source</label>
                <input
                  value={editWordWhere}
                  onChange={(e) => setEditWordWhere(e.target.value)}
                  className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] text-slate-400">Example (EN)</label>
                <input
                  value={editWordExampleEn}
                  onChange={(e) => setEditWordExampleEn(e.target.value)}
                  className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-400">Example Translation (UK)</label>
                <input
                  value={editWordExampleUk}
                  onChange={(e) => setEditWordExampleUk(e.target.value)}
                  className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] text-slate-400">Collocations (comma separated)</label>
              <input
                value={editWordCollocations}
                onChange={(e) => setEditWordCollocations(e.target.value)}
                className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-100"
              />
            </div>

            <div>
              <label className="text-[11px] text-slate-400">Antonyms (comma separated)</label>
              <input
                value={editWordAntonyms}
                onChange={(e) => setEditWordAntonyms(e.target.value)}
                placeholder="e.g., fragile, temporary"
                className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-100"
              />
            </div>

            <div>
              <label className="text-[11px] text-slate-400">Common Mistakes / Notes (; separated)</label>
              <input
                value={editWordMistakes}
                onChange={(e) => setEditWordMistakes(e.target.value)}
                className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-100"
              />
            </div>

            <div>
              <p className="text-[11px] text-slate-400 mb-1.5">Tags:</p>
              <div className="flex flex-wrap gap-1.5">
                {TYPES.map((t) => {
                  const active = editWordCats.some((c) => c.name === t && c.type === 'тип');
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => toggleCat(editWordCats, setEditWordCats, t, 'тип')}
                      className={`min-h-[28px] rounded-lg px-2 text-xs ${
                        active ? 'bg-emerald-700 text-white' : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {TYPE_LABELS_EN[t] || t}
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
                      className={`min-h-[28px] rounded-lg px-2 text-xs ${
                        active ? 'bg-slate-100 text-slate-900' : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {TOPIC_LABELS_EN[t] || t}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                onClick={handleSaveEdit}
                disabled={savingEdit}
                className="flex-1 min-h-[40px] rounded-xl bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-60"
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
              <button
                onClick={() => setEditingWord(null)}
                className="flex-1 min-h-[40px] rounded-xl border border-slate-700 text-xs text-slate-200 hover:bg-slate-800"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CSV Import Modal */}
      {showCsvModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-3.5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-100">Import CSV</h2>
              <button
                onClick={() => setShowCsvModal(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-400">
                Підтримуються <code>,</code> / <code>;</code> / табуляція, опційні IPA та частина мови, а також рядки лише англійською або українською. Приклад:{' '}
                <code>en,uk,ipa,partOfSpeech</code>
              </p>
              {csvText.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setCsvText('');
                    setCsvFeedback(null);
                  }}
                  className="min-h-[28px] inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
                >
                  <Eraser className="h-3 w-3" />
                  Очистити поле
                </button>
              )}
            </div>
            <textarea
              rows={6}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="resilient,стійкий,/rɪˈzɪliənt/,adjective,Frequent,neutral,learning,book"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 font-mono-script text-xs text-slate-100"
            />
            {csvFeedback && <p className="text-xs font-medium text-emerald-400">{csvFeedback}</p>}
            <button
              onClick={handleImportCsv}
              className="w-full min-h-[40px] rounded-xl bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-600"
            >
              Import CSV
            </button>
          </div>
        </div>
      )}

      {/* Structured Format & JSON Auto-Import Modal */}
      {showStructuredImport && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl max-h-[85dvh] overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-3.5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-100">
                Швидкий імпорт списку / JSON
              </h2>
              <button
                onClick={() => setShowStructuredImport(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Вставте слова у <strong>будь-якому зручному форматі</strong>: через <code>—</code>, <code>-</code>, <code>:</code>, <code>=</code>, <code>|</code>, таблицю, JSON, CSV, картки або просто по одному слову в рядок (англійською чи українською).<br />
              <span className="text-slate-400">
                Приклад розширеного рядка (необов’язково):{' '}
              </span>
              <code className="text-emerald-300 break-words">
                {STANDARD_WORD_FORMAT}
              </code>
              <br />
              <span className="text-slate-400">
                Схожі слова й дублікати автоматично об’єднуються, а відсутній переклад чи IPA підтягуються зі словника (якщо не знайдуться — слово все одно збережеться).
              </span>
            </p>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-400">
                  Список слів для додавання
                </span>
                {structuredText.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setStructuredText('');
                      setStructuredFeedback(null);
                      setStructuredDiagnostics(null);
                    }}
                    className="min-h-[28px] inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
                  >
                    <Eraser className="h-3 w-3" />
                    Очистити поле
                  </button>
                )}
              </div>
              <textarea
                rows={7}
                value={structuredText}
                onChange={(e) => setStructuredText(e.target.value)}
                placeholder={'resilient — стійкий\na loophole (лазівка)\nabolish\nвитривалість\na hedge against — страховка від — /ə hɛdʒ əˈɡɛnst/ — phrase'}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 font-mono-script text-xs text-slate-100"
              />
            </div>
            {structuredFeedback && (
              <p className="rounded-xl border border-emerald-900 bg-emerald-950/40 px-3 py-2 text-xs font-medium text-emerald-300">
                {structuredFeedback}
              </p>
            )}
            {structuredDiagnostics && structuredDiagnostics.matchedEquivalents.length > 0 && (
              <div className="rounded-xl border border-sky-900/70 bg-sky-950/30 p-3 space-y-1">
                <p className="text-xs font-semibold text-sky-300">
                  Знайдені схожі слова у словнику ({structuredDiagnostics.matchedEquivalents.length}):
                </p>
                <ul className="space-y-0.5 text-[11px] text-sky-100/90">
                  {structuredDiagnostics.matchedEquivalents.slice(0, 8).map((eq, i) => (
                    <li key={`${eq.input}-${i}`}>
                      «{eq.input}» → «{eq.matched}» ({eq.matchType})
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {structuredDiagnostics && structuredDiagnostics.rejectedEntries.length > 0 && (
              <div className="rounded-xl border border-amber-800/80 bg-amber-950/35 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-amber-200">
                    Пропущені рядки ({structuredDiagnostics.rejectedEntries.length}):
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setStructuredText(
                        structuredDiagnostics.rejectedEntries
                          .map((r) => r.suggestedTemplate)
                          .join('\n')
                      )
                    }
                    className="min-h-[30px] rounded-lg border border-amber-600/70 bg-slate-900 px-2.5 text-[11px] font-semibold text-amber-200 hover:bg-slate-800"
                  >
                    Підставити для редагування
                  </button>
                </div>
                <ul className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {structuredDiagnostics.rejectedEntries.map((rej, idx) => (
                    <li
                      key={`${rej.raw}-${idx}`}
                      className="rounded-lg border border-slate-800 bg-slate-950/80 px-2.5 py-2 text-[11px] space-y-0.5"
                    >
                      <p className="font-mono-script text-slate-200 break-words">{rej.raw}</p>
                      <p className="text-rose-300">
                        Причина: {rej.reasons.join('; ')}
                      </p>
                      {rej.equivalentHint && (
                        <p className="text-emerald-300">{rej.equivalentHint}</p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <button
              onClick={handleStructuredImport}
              disabled={structuredImporting}
              className="w-full min-h-[42px] rounded-xl bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-60"
            >
              {structuredImporting ? 'Імпортування та пошук перекладів...' : 'Імпортувати у словник'}
            </button>
          </div>
        </div>
      )}

      {/* Undo Snackbar */}
      {undoSnackbar && (
        <div
          role="status"
          className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] lg:bottom-6 left-1/2 z-[65] -translate-x-1/2 flex items-center gap-3 rounded-2xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 shadow-2xl"
        >
          <span className="text-xs font-medium text-slate-100">
            {undoSnackbar.label}
          </span>
          <button
            type="button"
            onClick={handleUndoDelete}
            className="min-h-[32px] inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-2.5 text-xs font-semibold text-white hover:bg-emerald-600 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Undo
          </button>
        </div>
      )}
    </div>
  );
};
