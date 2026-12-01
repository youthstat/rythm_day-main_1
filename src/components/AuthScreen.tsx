import React, { useRef, useState } from 'react';
import { APP_CONFIG } from '../config/appConfig.ts';
import emblemImg from '../assets/images/daily_studio_emblem_1796024923387.jpg';
import { ArrowRight, Lock } from 'lucide-react';

export const UNLOCK_KEY = 'rytm_dnya_unlocked';

export function isUnlocked(): boolean {
  try {
    return window.localStorage.getItem(UNLOCK_KEY) === '1';
  } catch {
    return false;
  }
}

interface AuthScreenProps {
  onUnlock: () => void;
}

/** Екран входу за паролем (єдиний власник, без Google-акаунтів). */
export const AuthScreen: React.FC<AuthScreenProps> = ({ onUnlock }) => {
  const [value, setValue] = useState('');
  const [error, setError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (value.trim() === APP_CONFIG.passcode) {
      try {
        window.localStorage.setItem(UNLOCK_KEY, '1');
      } catch {
        // приватний режим — просто не запам'ятовуємо вхід
      }
      onUnlock();
      return;
    }
    setError(true);
    setValue('');
    inputRef.current?.focus();
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900 p-6 sm:p-8 space-y-6"
      >
        <div className="flex items-center gap-4">
          <img
            src={emblemImg}
            alt="Ритм Дня"
            className="h-14 w-14 rounded-xl object-cover border border-slate-700"
          />
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-50">Ритм Дня</h1>
            <p className="text-sm text-slate-400">Особистий простір · B2 → C1</p>
          </div>
        </div>

        <div className="space-y-2">
          <label htmlFor="passcode" className="flex items-center gap-2 text-sm font-medium text-slate-300">
            <Lock className="h-4 w-4 text-emerald-400" /> Пароль
          </label>
          <input
            id="passcode"
            ref={inputRef}
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            autoFocus
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError(false);
            }}
            className="min-h-[48px] w-full rounded-xl border border-slate-700 bg-slate-950 px-4 text-lg tracking-widest text-slate-100 outline-none focus:border-emerald-600"
          />
          {error && <p className="text-sm text-rose-300">Невірний пароль. Спробуй ще раз.</p>}
        </div>

        <button
          type="submit"
          className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-6 py-3 text-base font-semibold text-white transition-colors hover:bg-emerald-800"
        >
          Увійти <ArrowRight className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
};
