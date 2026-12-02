import { useCallback, useEffect, useRef, useState } from 'react';
import { signInOwner } from './lib/ownerAuth.ts';
import { apiFetch } from './lib/api.ts';
import { hydrateLocalStoreFromCloud } from './lib/localStore.ts';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  dispatchWordReminderNotification,
  isIntervalElapsed,
  isWithinActiveHours,
  normalizeNotificationSettings,
  pickNextReminderWord,
} from './lib/notifications.ts';
import type { DashboardResponse, NotificationSettings, WordItem } from './types/app.ts';
import { AuthScreen, isUnlocked } from './components/AuthScreen.tsx';
import { TodayView } from './components/TodayView.tsx';
import {
  EnglishWorkspace,
  type EnglishOuterTab,
  type EnglishTab,
  type EnglishTaskMode,
} from './components/EnglishWorkspace.tsx';
import { DebatesWorkspace } from './components/DebatesWorkspace.tsx';
import { SelfDevWorkspace } from './components/SelfDevWorkspace.tsx';
import { ScreenwritingWorkspace } from './components/ScreenwritingWorkspace.tsx';
import { ProgressView } from './components/ProgressView.tsx';
import { NotesView } from './components/NotesView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { DeveloperWindowModal } from './components/DeveloperWindowModal.tsx';
import { QuickAddContextModal, type QuickAddKind } from './components/QuickAddContextModal.tsx';
import { OfflineIndicator } from './hooks/usePWAInstall.tsx';
import {
  Bell,
  FileText,
  Home,
  Plus,
  Settings,
  TrendingUp,
  X,
} from 'lucide-react';

type ActiveModule = 'home' | 'english' | 'screenwriting' | 'notes' | 'progress' | 'settings';
type HomeSubTrack = 'debates' | 'self_dev' | null;

export default function App() {
  const [unlocked, setUnlocked] = useState<boolean>(() => isUnlocked());
  const [cloud, setCloud] = useState<'connecting' | 'online' | 'offline'>('connecting');
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [loadingDash, setLoadingDash] = useState(false);
  const [dashError, setDashError] = useState<string | null>(null);

  // Navigation State: Home = TodayView ("сторінка будинку")
  const [activeModule, setActiveModule] = useState<ActiveModule>('home');
  const [homeSubTrack, setHomeSubTrack] = useState<HomeSubTrack>(null);
  const [englishOuterTab, setEnglishOuterTab] = useState<EnglishOuterTab>('tasks');
  const [englishTaskMode, setEnglishTaskMode] = useState<EnglishTaskMode>('swipes');
  const [englishInnerTab, setEnglishInnerTab] = useState<EnglishTab>('daily');
  const [deepLinkLessonId, setDeepLinkLessonId] = useState<number | null>(null);
  const [focusedWordId, setFocusedWordId] = useState<number | null>(null);

  // Quick Add '+' Modal
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [devWindowOpen, setDevWindowOpen] = useState(false);

  // In-app reminder banner (used when Safari tab is open or system permission isn't granted)
  const [inAppReminder, setInAppReminder] = useState<{
    word: WordItem;
    showTranslation: boolean;
  } | null>(null);
  const [allWordsDoneNotice, setAllWordsDoneNotice] = useState(false);
  const schedulingLockRef = useRef(false);

  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  const openWordFromNotification = useCallback((wordId: number) => {
    if (!Number.isFinite(wordId) || wordId <= 0) return;
    setFocusedWordId(wordId);
    setHomeSubTrack(null);
    setActiveModule('english');
    setEnglishOuterTab('tasks');
    setEnglishTaskMode('swipes');
    setInAppReminder(null);
  }, []);

  // Deep-links: ?repeatWordId=... & #lesson=... & SW postMessage
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const repeatParam = Number(params.get('repeatWordId'));
    if (Number.isFinite(repeatParam) && repeatParam > 0) {
      openWordFromNotification(repeatParam);
      params.delete('repeatWordId');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      history.replaceState(null, '', nextUrl);
    }

    const checkHash = () => {
      const m = window.location.hash.match(/lesson=(\d+)/);
      if (m) {
        setDeepLinkLessonId(Number(m[1]));
        setHomeSubTrack(null);
        setActiveModule('english');
        setEnglishOuterTab('tasks');
        setEnglishTaskMode('exercises');
        setEnglishInnerTab('weekly');
      }
    };
    checkHash();
    window.addEventListener('hashchange', checkHash);

    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'OPEN_REPEAT_WORD' && event.data?.wordId) {
        openWordFromNotification(Number(event.data.wordId));
      }
    };
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }

    return () => {
      window.removeEventListener('hashchange', checkHash);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
    };
  }, [openWordFromNotification]);

  const fetchDashboard = useCallback(async () => {
    setLoadingDash(true);
    setDashError(null);
    try {
      const data = await apiFetch<DashboardResponse>('/api/me');
      setDashboard(data);
    } catch (err: unknown) {
      setDashError(err instanceof Error ? err.message : 'Не вдалося завантажити дані');
    } finally {
      setLoadingDash(false);
    }
  }, []);

  useEffect(() => {
    if (!unlocked) {
      setDashboard(null);
      return;
    }

    let cancelled = false;
    (async () => {
      setCloud('connecting');
      const user = await signInOwner();
      if (cancelled) return;
      if (user) {
        try {
          await hydrateLocalStoreFromCloud(user);
          if (!cancelled) setCloud('online');
        } catch (err) {
          console.error('Failed to sync from Firestore:', err);
          if (!cancelled) setCloud('offline');
        }
      } else {
        setCloud('offline');
      }
      if (!cancelled) {
        await fetchDashboard();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [unlocked, fetchDashboard]);

  // Trigger a scheduled or test word reminder
  const runReminderCheck = useCallback(
    async (forceTest = false, overrideSettings?: NotificationSettings) => {
      if (!dashboard || schedulingLockRef.current) return;
      const settings = normalizeNotificationSettings(
        overrideSettings || dashboard.user.notificationSettingsJson || DEFAULT_NOTIFICATION_SETTINGS
      );

      if (!forceTest) {
        if (!settings.enabled) return;
        if (!isWithinActiveHours(settings, dashboard.user.timezone)) return;
        if (!isIntervalElapsed(settings)) return;
      }

      schedulingLockRef.current = true;
      try {
        const words = await apiFetch<WordItem[]>('/api/words');
        const { word, nextShownIds } = pickNextReminderWord(
          words,
          settings.shownWordIds,
          dashboard.today
        );

        if (!word) {
          if (forceTest) {
            setAllWordsDoneNotice(true);
          }
          return;
        }

        setAllWordsDoneNotice(false);
        const nowIso = new Date().toISOString();
        const updatedSettings: NotificationSettings = {
          ...settings,
          lastNotificationAt: nowIso,
          shownWordIds: nextShownIds,
        };

        await apiFetch('/api/me', {
          method: 'PATCH',
          body: JSON.stringify({ notificationSettingsJson: updatedSettings }),
        });

        setDashboard((prev) =>
          prev
            ? {
                ...prev,
                user: { ...prev.user, notificationSettingsJson: updatedSettings },
              }
            : prev
        );

        const delivery = await dispatchWordReminderNotification(
          word,
          settings.showTranslationInNotification,
          openWordFromNotification
        );

        if (delivery === 'in_app' || forceTest) {
          setInAppReminder({
            word,
            showTranslation: settings.showTranslationInNotification,
          });
        }
      } finally {
        schedulingLockRef.current = false;
      }
    },
    [dashboard, openWordFromNotification]
  );

  // Poll every 30s and on tab visibility focus
  useEffect(() => {
    if (!unlocked || !dashboard) return;
    void runReminderCheck(false);

    const intervalId = window.setInterval(() => {
      void runReminderCheck(false);
    }, 30_000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runReminderCheck(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [unlocked, dashboard, runReminderCheck]);

  if (!unlocked) {
    return <AuthScreen onUnlock={() => setUnlocked(true)} />;
  }

  const navigateModule = (mod: ActiveModule) => {
    setActiveModule(mod);
    setHomeSubTrack(null);
    if (window.location.hash) {
      history.replaceState(null, '', window.location.pathname);
    }
  };

  const openTrackFromHome = (
    target: 'english' | 'debates' | 'self_dev' | 'screenwriting' | 'progress' | 'notes',
    englishTab: EnglishTab = 'daily'
  ) => {
    if (target === 'progress') {
      navigateModule('progress');
      return;
    }
    if (target === 'notes') {
      navigateModule('notes');
      return;
    }
    if (target === 'screenwriting') {
      navigateModule('screenwriting');
      return;
    }
    if (target === 'english') {
      setHomeSubTrack(null);
      setActiveModule('english');
      setEnglishOuterTab('tasks');
      if (englishTab === 'daily') {
        setEnglishTaskMode('swipes');
      } else {
        setEnglishTaskMode('exercises');
        setEnglishInnerTab(englishTab);
      }
      return;
    }
    setActiveModule('home');
    setHomeSubTrack(target);
  };

  const contextQuickAddKind = (): QuickAddKind => {
    if (activeModule === 'notes') return 'link_note';
    if (activeModule === 'english' && englishOuterTab === 'dictionary') return 'word';
    if (activeModule === 'home' || activeModule === 'screenwriting') return 'task';
    return 'word';
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-10">
      {/* Mobile-First Sticky Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-900/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-1.5 px-2.5 sm:px-6">
          {/* Left: Home (Будинок), English, Сценаристика */}
          <nav aria-label="Основна навігація" className="flex items-center gap-1 sm:gap-2 min-w-0">
            <button
              type="button"
              onClick={() => navigateModule('home')}
              title="Home"
              aria-label="Home"
              className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-2.5 sm:px-3 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeModule === 'home'
                  ? 'bg-emerald-700/25 text-emerald-300'
                  : 'text-slate-200 hover:bg-slate-800'
              }`}
            >
              <Home className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Home</span>
            </button>

            <button
              type="button"
              onClick={() => navigateModule('english')}
              className={`min-h-[40px] inline-flex items-center rounded-xl px-2.5 sm:px-3 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeModule === 'english'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
              }`}
            >
              English
            </button>

            <button
              type="button"
              onClick={() => navigateModule('screenwriting')}
              className={`min-h-[40px] inline-flex items-center rounded-xl px-2.5 sm:px-3 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeModule === 'screenwriting'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
              }`}
            >
              Сценаристика
            </button>
          </nav>

          {/* Right: Нотатки (icon), Прогрес (icon), ⚙️ (gear icon ONLY, no label), '+' Quick Add */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <span
              title={
                cloud === 'online'
                  ? 'Синхронізація з Firebase активна'
                  : cloud === 'connecting'
                    ? 'Підключення…'
                    : 'Автономний локальний режим'
              }
              className={`hidden md:inline-block h-2 w-2 rounded-full mr-1 ${
                cloud === 'online'
                  ? 'bg-emerald-400'
                  : cloud === 'connecting'
                    ? 'bg-slate-400'
                    : 'bg-amber-400'
              }`}
            />

            <button
              type="button"
              onClick={() => navigateModule('notes')}
              aria-label="Нотатки"
              title="Нотатки"
              className={`min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl transition-colors ${
                activeModule === 'notes'
                  ? 'bg-slate-800 text-emerald-400'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <FileText className="h-4.5 w-4.5" />
            </button>

            <button
              type="button"
              onClick={() => navigateModule('progress')}
              aria-label="Прогрес"
              title="Прогрес"
              className={`min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl transition-colors ${
                activeModule === 'progress'
                  ? 'bg-slate-800 text-emerald-400'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <TrendingUp className="h-4.5 w-4.5" />
            </button>

            {/* STRICTLY GEAR ICON ONLY, NO LABEL */}
            <button
              type="button"
              onClick={() => navigateModule('settings')}
              aria-label="Налаштування"
              title="Налаштування"
              className={`min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl transition-colors ${
                activeModule === 'settings'
                  ? 'bg-slate-800 text-emerald-400'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Settings className="h-4.5 w-4.5" />
            </button>

            <button
              type="button"
              onClick={() => setQuickAddOpen(true)}
              aria-label="Швидке додавання"
              title="Додати слово / нотатку / посилання / завдання"
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl bg-emerald-700 text-white hover:bg-emerald-600 transition-colors shrink-0"
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Clickable In-App Word Reminder Banner */}
      {inAppReminder && (
        <div className="mx-auto max-w-7xl px-3 sm:px-6 pt-3">
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-700/70 bg-emerald-950/60 px-4 py-3 shadow-lg">
            <button
              type="button"
              onClick={() => openWordFromNotification(inAppReminder.word.id)}
              className="min-w-0 flex-1 flex items-center gap-3 text-left"
            >
              <Bell className="h-5 w-5 text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-white truncate">
                  {inAppReminder.word.en}
                  {inAppReminder.showTranslation ? ` — ${inAppReminder.word.uk}` : ''}
                </p>
                <p className="text-xs text-emerald-300">Натисніть, щоб повторити</p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setInAppReminder(null)}
              aria-label="Закрити нагадування"
              className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {allWordsDoneNotice && (
        <div className="mx-auto max-w-7xl px-3 sm:px-6 pt-3">
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs text-slate-200">
            <span>На сьогодні все повторено — активних невивчених слів для нагадувань немає.</span>
            <button
              type="button"
              onClick={() => setAllWordsDoneNotice(false)}
              className="text-slate-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-3 sm:px-6 py-4 sm:py-6">
        {dashError && (
          <div className="mb-5 rounded-xl border border-rose-900 bg-rose-950/60 px-4 py-3 text-sm text-rose-200">
            {dashError}
          </div>
        )}

        {loadingDash && !dashboard ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-10 text-center text-sm text-slate-400">
            Завантаження щоденного плану...
          </div>
        ) : dashboard ? (
          <>
            {activeModule === 'home' && !homeSubTrack && (
              <TodayView
                dashboard={dashboard}
                onOpenTrack={openTrackFromHome}
                onRefresh={fetchDashboard}
                onOpenDeveloperWindow={() => setDevWindowOpen(true)}
              />
            )}

            {activeModule === 'home' && homeSubTrack === 'debates' && (
              <DebatesWorkspace
                dashboard={dashboard}
                onBack={() => setHomeSubTrack(null)}
                onRefresh={fetchDashboard}
              />
            )}

            {activeModule === 'home' && homeSubTrack === 'self_dev' && (
              <SelfDevWorkspace
                dashboard={dashboard}
                onBack={() => setHomeSubTrack(null)}
                onRefresh={fetchDashboard}
              />
            )}

            {activeModule === 'english' && (
              <EnglishWorkspace
                dashboard={dashboard}
                initialOuterTab={englishOuterTab}
                initialTaskMode={englishTaskMode}
                focusedWordId={focusedWordId}
                onClearFocusedWord={() => setFocusedWordId(null)}
                initialLessonId={deepLinkLessonId}
                initialTab={englishInnerTab}
                refreshSignal={refreshSignal}
                onRefresh={fetchDashboard}
                onOpenDeveloperWindow={() => setDevWindowOpen(true)}
              />
            )}

            {activeModule === 'screenwriting' && (
              <ScreenwritingWorkspace
                dashboard={dashboard}
                onRefresh={fetchDashboard}
              />
            )}

            {activeModule === 'notes' && <NotesView refreshSignal={refreshSignal} />}

            {activeModule === 'progress' && (
              <ProgressView dashboard={dashboard} onRefresh={fetchDashboard} />
            )}

            {activeModule === 'settings' && (
              <SettingsView
                dashboard={dashboard}
                onRefresh={fetchDashboard}
                onOpenDeveloperWindow={() => setDevWindowOpen(true)}
                onTestNotification={(settings) => runReminderCheck(true, settings)}
                onSignOut={() => {
                  setUnlocked(false);
                  setDashboard(null);
                }}
              />
            )}
          </>
        ) : null}
      </main>

      {quickAddOpen && dashboard && (
        <QuickAddContextModal
          defaultKind={contextQuickAddKind()}
          defaultDate={dashboard.today}
          defaultNoteCategory={activeModule === 'screenwriting' ? 'screenwriting' : 'english'}
          onClose={() => setQuickAddOpen(false)}
          onSaved={() => {
            setRefreshSignal((s) => s + 1);
            void fetchDashboard();
          }}
        />
      )}

      <DeveloperWindowModal
        isOpen={devWindowOpen}
        onClose={() => setDevWindowOpen(false)}
      />

      <OfflineIndicator />
    </div>
  );
}
