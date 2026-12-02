import React, { useState } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase.ts';
import { apiFetch } from '../lib/api.ts';
import { UNLOCK_KEY } from './AuthScreen.tsx';
import { exportLocalBackupJson, importLocalBackupJson } from '../lib/localStore.ts';
import { PWAInstallButton } from '../hooks/usePWAInstall.tsx';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  getBrowserNotificationPermission,
  isIOSDeviceClient,
  isStandalonePwaClient,
  normalizeNotificationSettings,
} from '../lib/notifications.ts';
import type { DashboardResponse, NotificationSettings, ScheduleItem } from '../types/app.ts';
import { Bell, BellRing, Code2, Download, LogOut, Smartphone, Upload } from 'lucide-react';

interface SettingsViewProps {
  dashboard: DashboardResponse;
  onRefresh: () => void;
  onSignOut?: () => void;
  onOpenDeveloperWindow?: () => void;
  onTestNotification?: (settings: NotificationSettings) => Promise<void> | void;
}

const INTERVAL_PRESETS = [15, 30, 60, 120, 240];

export const SettingsView: React.FC<SettingsViewProps> = ({
  dashboard,
  onRefresh,
  onSignOut,
  onOpenDeveloperWindow,
  onTestNotification,
}) => {
  const [accent, setAccent] = useState<'US' | 'UK'>(dashboard.user.accent);
  const [schedule, setSchedule] = useState<ScheduleItem[]>(dashboard.user.scheduleJson || []);
  const [retention, setRetention] = useState(
    dashboard.user.adaptiveSettingsJson?.requestRetention ?? 0.9
  );
  const [notifSettings, setNotifSettings] = useState<NotificationSettings>(() =>
    normalizeNotificationSettings(
      dashboard.user.notificationSettingsJson || DEFAULT_NOTIFICATION_SETTINGS
    )
  );
  const [permissionState, setPermissionState] = useState<NotificationPermission | 'unsupported'>(() =>
    getBrowserNotificationPermission()
  );
  const [notifStatusMsg, setNotifStatusMsg] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const [importMsg, setImportMsg] = useState<string | null>(null);

  const handleRequestPermission = async () => {
    setNotifStatusMsg(null);
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPermissionState('unsupported');
      setNotifStatusMsg(
        'На цьому екрані Safari системні Web Push сповіщення доступні після додавання на головний екран. Поки що працюватимуть нагадування всередині застосунку.'
      );
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setPermissionState(result);
      if (result === 'granted') {
        const next = { ...notifSettings, enabled: true };
        setNotifSettings(next);
        await apiFetch('/api/me', {
          method: 'PATCH',
          body: JSON.stringify({ notificationSettingsJson: next }),
        });
        setNotifStatusMsg('Дозвіл надано ✓ Нагадування увімкнено.');
        onRefresh();
      } else if (result === 'denied') {
        setNotifStatusMsg(
          'Сповіщення заблоковані в браузері. Увімкни їх у налаштуваннях пристрою або браузера.'
        );
      }
    } catch {
      setNotifStatusMsg('Не вдалося запросити дозвіл на сповіщення.');
    }
  };

  const handleSavePrefs = async () => {
    setSaveMessage(null);
    await apiFetch('/api/me', {
      method: 'PATCH',
      body: JSON.stringify({
        accent,
        scheduleJson: schedule,
        adaptiveSettingsJson: {
          ...(dashboard.user.adaptiveSettingsJson || {
            highAccuracyNewLimit: 9,
            midAccuracyNewLimit: 6,
            pauseQueueThreshold: 60,
          }),
          requestRetention: retention,
        },
        notificationSettingsJson: notifSettings,
      }),
    });
    setSaveMessage('Налаштування збережено ✓');
    onRefresh();
  };

  const iosDevice = isIOSDeviceClient();
  const standalonePwa = isStandalonePwaClient();

  const handleDownloadBackup = () => {
    const jsonText = exportLocalBackupJson();
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rytm-dnya-backup-${dashboard.today}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportLocalBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      importLocalBackupJson(text);
      setImportMsg('Резервну копію імпортовано в локальне сховище ✓');
      onRefresh();
    } catch {
      setImportMsg('Не вдалося прочитати JSON-файл резервної копії.');
    }
  };

  const handleSignOut = async () => {
    try {
      window.localStorage.removeItem(UNLOCK_KEY);
    } catch {
      // ignore
    }
    if (auth.currentUser) {
      await signOut(auth);
    }
    onSignOut?.();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Налаштування
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {dashboard.user.email} · Рівень B2 → C1 · Часовий пояс: {dashboard.user.timezone}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <PWAInstallButton />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Learning, Schedule & GitHub Pages Config */}
        <div className="lg:col-span-7 space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
            <h2 className="text-base font-bold">Параметри навчання та розкладу</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Вимова за замовчуванням</label>
                <div className="flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
                  {(['US', 'UK'] as const).map((a) => (
                    <button
                      key={a}
                      onClick={() => setAccent(a)}
                      className={`flex-1 min-h-[36px] rounded-lg text-xs font-semibold ${
                        accent === a
                          ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {a}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-500 mb-1">
                  Ціль запам’ятовування FSRS: {Math.round(retention * 100)}%
                </label>
                <input
                  type="range"
                  min={0.8}
                  max={0.95}
                  step={0.01}
                  value={retention}
                  onChange={(e) => setRetention(Number(e.target.value))}
                  className="w-full mt-2"
                />
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-500">Години щоденного розкладу</p>
              {schedule.map((item, idx) => (
                <div key={item.id} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="time"
                    value={item.time}
                    onChange={(e) => {
                      const next = [...schedule];
                      next[idx] = { ...item, time: e.target.value };
                      setSchedule(next);
                    }}
                    className="col-span-4 sm:col-span-3 min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    value={item.title}
                    onChange={(e) => {
                      const next = [...schedule];
                      next[idx] = { ...item, title: e.target.value };
                      setSchedule(next);
                    }}
                    className="col-span-8 sm:col-span-6 min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    value={item.duration}
                    onChange={(e) => {
                      const next = [...schedule];
                      next[idx] = { ...item, duration: e.target.value };
                      setSchedule(next);
                    }}
                    className="col-span-12 sm:col-span-3 min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              ))}
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={handleSavePrefs}
                className="min-h-[44px] rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                Зберегти налаштування
              </button>
              {saveMessage && (
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  {saveMessage}
                </span>
              )}
            </div>
          </div>

          {/* Reminders & PWA Notifications Section */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Bell className="h-5 w-5 text-emerald-400" />
                <div>
                  <h2 className="text-base font-bold">Нагадування для повторення слів</h2>
                  <p className="text-xs text-slate-400">
                    При натисканні на сповіщення відкривається картка саме з тим словом.
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={notifSettings.enabled}
                onClick={() =>
                  setNotifSettings((prev) => ({ ...prev, enabled: !prev.enabled }))
                }
                className={`min-h-[36px] rounded-xl px-4 text-xs font-bold transition-colors shrink-0 ${
                  notifSettings.enabled
                    ? 'bg-emerald-700 text-white'
                    : 'border border-slate-700 bg-slate-950 text-slate-400'
                }`}
              >
                {notifSettings.enabled ? 'Увімкнено' : 'Вимкнено'}
              </button>
            </div>

            {/* Permission Prompt & iOS Safari PWA Guide */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-slate-300">
                  Статус дозволу:{' '}
                  <strong
                    className={
                      permissionState === 'granted'
                        ? 'text-emerald-400'
                        : permissionState === 'denied'
                          ? 'text-rose-400'
                          : 'text-amber-300'
                    }
                  >
                    {permissionState === 'granted'
                      ? 'Дозволено'
                      : permissionState === 'denied'
                        ? 'Заблоковано'
                        : permissionState === 'unsupported'
                          ? 'Не підтримується у вкладці'
                          : 'Ще не запитували'}
                  </strong>
                </div>

                {permissionState !== 'granted' && (
                  <button
                    type="button"
                    onClick={handleRequestPermission}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-600"
                  >
                    <BellRing className="h-3.5 w-3.5" />
                    Увімкнути сповіщення
                  </button>
                )}
              </div>

              {(iosDevice || !standalonePwa || permissionState === 'denied' || permissionState === 'unsupported') && (
                <div className="flex items-start gap-2.5 text-xs text-slate-400 leading-relaxed">
                  <Smartphone className="h-4 w-4 text-sky-400 shrink-0 mt-0.5" />
                  <p>
                    Для iPhone / Safari: відкрий меню <strong>Поділитися</strong> →{' '}
                    <strong>«На екран «Домой»»</strong> і запускай застосунок із домашнього екрана.
                    Якщо сповіщення заблоковані: перейди в{' '}
                    <strong>Налаштування iPhone → Сповіщення → Ритм Дня</strong> і дозволь показ.
                    Коли екран відкритий, також працюватиме вбудований банер-нагадування.
                  </p>
                </div>
              )}

              {notifStatusMsg && (
                <p className="text-xs font-medium text-emerald-400">{notifStatusMsg}</p>
              )}
            </div>

            {/* Interval Presets & Custom Minutes */}
            <div className="space-y-2.5">
              <label className="block text-xs font-semibold text-slate-300">
                Інтервал нагадувань (за замовчуванням — 60 хв)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {INTERVAL_PRESETS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() =>
                      setNotifSettings((prev) => ({ ...prev, intervalMinutes: mins }))
                    }
                    className={`min-h-[38px] rounded-xl px-3.5 text-xs font-semibold tabular-nums transition-colors ${
                      notifSettings.intervalMinutes === mins
                        ? 'bg-emerald-700 text-white'
                        : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {mins >= 60 ? `${mins / 60} год` : `${mins} хв`}
                  </button>
                ))}
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={720}
                    value={notifSettings.intervalMinutes}
                    onChange={(e) =>
                      setNotifSettings((prev) => ({
                        ...prev,
                        intervalMinutes: Math.max(1, Number(e.target.value) || 60),
                      }))
                    }
                    aria-label="Свій інтервал у хвилинах"
                    className="w-20 min-h-[38px] rounded-xl border border-slate-700 bg-slate-950 px-2.5 text-center text-xs font-semibold text-slate-100 tabular-nums"
                  />
                  <span className="text-xs text-slate-400">хв</span>
                </div>
              </div>
            </div>

            {/* Active Hours */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Активні години з
                </label>
                <input
                  type="time"
                  value={notifSettings.activeStartTime}
                  onChange={(e) =>
                    setNotifSettings((prev) => ({
                      ...prev,
                      activeStartTime: e.target.value || '09:00',
                    }))
                  }
                  className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-slate-100 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Активні години до
                </label>
                <input
                  type="time"
                  value={notifSettings.activeEndTime}
                  onChange={(e) =>
                    setNotifSettings((prev) => ({
                      ...prev,
                      activeEndTime: e.target.value || '21:00',
                    }))
                  }
                  className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-slate-100 tabular-nums"
                />
              </div>
            </div>

            {/* Show Translation Toggle */}
            <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 cursor-pointer">
              <div>
                <span className="block text-xs font-semibold text-slate-200">
                  Показувати переклад у сповіщенні
                </span>
                <span className="block text-[11px] text-slate-400">
                  За замовчуванням вимкнено, щоб пригадувати слово самостійно.
                </span>
              </div>
              <input
                type="checkbox"
                checked={notifSettings.showTranslationInNotification}
                onChange={(e) =>
                  setNotifSettings((prev) => ({
                    ...prev,
                    showTranslationInNotification: e.target.checked,
                  }))
                }
                className="h-4 w-4 accent-emerald-600"
              />
            </label>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleSavePrefs}
                className="min-h-[44px] rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-600"
              >
                Зберегти нагадування
              </button>
              {onTestNotification && (
                <button
                  type="button"
                  onClick={() => void onTestNotification(notifSettings)}
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-4 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                >
                  <BellRing className="h-4 w-4 text-emerald-400" />
                  Надіслати тест зараз
                </button>
              )}
            </div>
          </div>

        </div>

        {/* Backup + Account */}
        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-3">
            <h2 className="text-base font-bold">Резервна копія та акаунт</h2>
            <button
              onClick={handleDownloadBackup}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <Download className="h-4 w-4" />
              Завантажити повну копію (JSON)
            </button>

            <label className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800 cursor-pointer">
              <Upload className="h-4 w-4" />
              Імпортувати копію у локальне сховище
              <input
                type="file"
                accept="application/json"
                onChange={handleImportLocalBackup}
                className="sr-only"
              />
            </label>
            {importMsg && (
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {importMsg}
              </p>
            )}

            {onOpenDeveloperWindow && (
              <button
                onClick={onOpenDeveloperWindow}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-700/60 bg-emerald-950/30 text-sm font-semibold text-emerald-300 hover:bg-emerald-950/60"
              >
                <Code2 className="h-4 w-4" />
                Відкрити вікно розробника
              </button>
            )}

            <button
              onClick={handleSignOut}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-rose-200 text-sm font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950/40"
            >
              <LogOut className="h-4 w-4" />
              Вийти з акаунта
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
