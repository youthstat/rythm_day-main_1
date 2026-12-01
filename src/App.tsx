import { useEffect, useState } from 'react';
import { signInOwner } from './lib/ownerAuth.ts';
import { apiFetch } from './lib/api.ts';
import { hydrateLocalStoreFromCloud } from './lib/localStore.ts';
import type { DashboardResponse } from './types/app.ts';
import { AuthScreen, isUnlocked } from './components/AuthScreen.tsx';
import { TodayView } from './components/TodayView.tsx';
import { DictionaryView } from './components/DictionaryView.tsx';
import { EnglishWorkspace, type EnglishTab } from './components/EnglishWorkspace.tsx';
import { DebatesWorkspace } from './components/DebatesWorkspace.tsx';
import { SelfDevWorkspace } from './components/SelfDevWorkspace.tsx';
import { ScreenwritingWorkspace } from './components/ScreenwritingWorkspace.tsx';
import { ProgressView } from './components/ProgressView.tsx';
import { NotesView } from './components/NotesView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { DeveloperWindowModal } from './components/DeveloperWindowModal.tsx';
import { OfflineIndicator } from './hooks/usePWAInstall.tsx';
import {
  BookMarked,
  CalendarCheck2,
  FileText,
  Settings,
  TrendingUp,
} from 'lucide-react';

type MainTab = 'today' | 'dictionary' | 'progress' | 'notes' | 'settings';
type SubTrack = 'english' | 'debates' | 'self_dev' | 'screenwriting' | null;

export default function App() {
  const [unlocked, setUnlocked] = useState<boolean>(() => isUnlocked());
  const [cloud, setCloud] = useState<'connecting' | 'online' | 'offline'>('connecting');
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [loadingDash, setLoadingDash] = useState(false);
  const [dashError, setDashError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<MainTab>('today');
  const [activeTrack, setActiveTrack] = useState<SubTrack>(null);
  const [englishInitialTab, setEnglishInitialTab] = useState<EnglishTab>('daily');
  const [deepLinkLessonId, setDeepLinkLessonId] = useState<number | null>(null);
  const [devWindowOpen, setDevWindowOpen] = useState(false);

  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  useEffect(() => {
    const checkHash = () => {
      const m = window.location.hash.match(/lesson=(\d+)/);
      if (m) {
        setDeepLinkLessonId(Number(m[1]));
        setActiveTab('today');
        setActiveTrack('english');
        setEnglishInitialTab('weekly');
      }
    };
    checkHash();
    window.addEventListener('hashchange', checkHash);
    return () => window.removeEventListener('hashchange', checkHash);
  }, []);

  const fetchDashboard = async () => {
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
  };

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unlocked]);

  const navigateTab = (tab: MainTab) => {
    setActiveTab(tab);
    setActiveTrack(null);
    if (window.location.hash) {
      history.replaceState(null, '', window.location.pathname);
    }
  };

  const openTrack = (
    target: 'english' | 'debates' | 'self_dev' | 'screenwriting' | 'progress' | 'notes',
    englishTab: EnglishTab = 'daily'
  ) => {
    if (target === 'progress') {
      navigateTab('progress');
      return;
    }
    if (target === 'notes') {
      navigateTab('notes');
      return;
    }
    if (target === 'english') {
      setEnglishInitialTab(englishTab);
    }
    setActiveTab('today');
    setActiveTrack(target);
  };

  if (!unlocked) {
    return <AuthScreen onUnlock={() => setUnlocked(true)} />;
  }

  const nextActionTrack = (): 'english' | 'debates' | 'self_dev' | 'screenwriting' => {
    if (!dashboard) return 'english';
    if (!dashboard.todayPlan.englishDone) return 'english';
    if (!dashboard.todayPlan.debatesDone) return 'debates';
    if (!dashboard.todayPlan.selfDevDone) return 'self_dev';
    if (!dashboard.todayPlan.scriptDone) return 'screenwriting';
    return 'english';
  };

  const navItems: Array<{ id: MainTab; label: string; Icon: typeof CalendarCheck2 }> = [
    { id: 'today', label: 'Сьогодні', Icon: CalendarCheck2 },
    { id: 'dictionary', label: 'Словник', Icon: BookMarked },
    { id: 'progress', label: 'Прогрес', Icon: TrendingUp },
    { id: 'notes', label: 'Нотатки', Icon: FileText },
    { id: 'settings', label: 'Налаштування', Icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-24 md:pb-12">
      {/* Desktop Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-900/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 md:h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6">
          <button
            onClick={() => navigateTab('today')}
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0"
          >
            Ритм Дня
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => navigateTab(item.id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === item.id && !activeTrack
                    ? 'text-emerald-700 font-semibold dark:text-emerald-400'
                    : 'hover:text-slate-900 dark:hover:text-slate-50'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <span
              title={
                cloud === 'online'
                  ? 'Дані синхронізуються з Firebase'
                  : cloud === 'connecting'
                    ? 'Підключення до Firebase…'
                    : 'Немає з’єднання з Firebase — дані зберігаються лише на цьому пристрої'
              }
              className={`hidden sm:inline text-xs ${
                cloud === 'online' ? 'text-emerald-400' : cloud === 'connecting' ? 'text-slate-400' : 'text-amber-400'
              }`}
            >
              {cloud === 'online' ? '☁ синхронізовано' : cloud === 'connecting' ? '☁ …' : '☁ лише локально'}
            </span>
            <button
              onClick={() => openTrack(nextActionTrack())}
              className="min-h-[40px] rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap shrink-0"
            >
              Продовжити
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {dashError && (
          <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
            {dashError}
          </div>
        )}

        {loadingDash && !dashboard ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
            Завантаження щоденного плану...
          </div>
        ) : dashboard ? (
          <>
            {activeTab === 'today' && !activeTrack && (
              <TodayView
                dashboard={dashboard}
                onOpenTrack={openTrack}
                onRefresh={fetchDashboard}
                onOpenDeveloperWindow={() => setDevWindowOpen(true)}
              />
            )}

            {activeTab === 'today' && activeTrack === 'english' && (
              <EnglishWorkspace
                dashboard={dashboard}
                initialLessonId={deepLinkLessonId}
                initialTab={englishInitialTab}
                onBack={() => setActiveTrack(null)}
                onRefresh={fetchDashboard}
                onOpenDeveloperWindow={() => setDevWindowOpen(true)}
              />
            )}

            {activeTab === 'today' && activeTrack === 'debates' && (
              <DebatesWorkspace
                dashboard={dashboard}
                onBack={() => setActiveTrack(null)}
                onRefresh={fetchDashboard}
              />
            )}

            {activeTab === 'today' && activeTrack === 'self_dev' && (
              <SelfDevWorkspace
                dashboard={dashboard}
                onBack={() => setActiveTrack(null)}
                onRefresh={fetchDashboard}
              />
            )}

            {activeTab === 'today' && activeTrack === 'screenwriting' && (
              <ScreenwritingWorkspace
                dashboard={dashboard}
                onBack={() => setActiveTrack(null)}
                onRefresh={fetchDashboard}
              />
            )}

            {activeTab === 'dictionary' && (
              <DictionaryView
                accent={dashboard.user.accent}
                onWordsChanged={fetchDashboard}
              />
            )}

            {activeTab === 'progress' && (
              <ProgressView dashboard={dashboard} onRefresh={fetchDashboard} />
            )}

            {activeTab === 'notes' && <NotesView />}

            {activeTab === 'settings' && (
              <SettingsView
                dashboard={dashboard}
                onRefresh={fetchDashboard}
                onOpenDeveloperWindow={() => setDevWindowOpen(true)}
                onSignOut={() => {
                  setUnlocked(false);
                  setDashboard(null);
                }}
              />
            )}
          </>
        ) : null}
      </main>

      {/* Mobile Bottom 5-Tab Navigation Bar */}
      <nav
        aria-label="Головне меню"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 md:hidden pb-safe"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {navItems.map((item) => {
            const Icon = item.Icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => navigateTab(item.id)}
                className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium tracking-tight transition-colors ${
                  isActive
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="truncate max-w-full px-1">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <DeveloperWindowModal
        isOpen={devWindowOpen}
        onClose={() => setDevWindowOpen(false)}
      />

      <OfflineIndicator />
    </div>
  );
}
