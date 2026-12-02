import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth } from './firebase.ts';
import { APP_CONFIG } from '../config/appConfig.ts';

const owner = APP_CONFIG.owner;
const PLACEHOLDER_PASSWORD = 'ЗМІНИ-МЕНЕ-на-свій-пароль-мін-6-символів';

let lastAuthError: string | null = null;

export function getLastCloudAuthError(): string | null {
  return lastAuthError;
}

export function clearLastCloudAuthError() {
  lastAuthError = null;
}

function mapAuthErrorToUk(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/unauthorized-domain':
      return `Домен (${typeof window !== 'undefined' ? window.location.hostname : ''}) не додано в Firebase Authentication → Settings → Authorized domains.`;
    case 'auth/operation-not-allowed':
      return 'У Firebase Console не ввімкнено потрібний метод входу (Google або Email/Password у розділі Authentication → Sign-in method).';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Невірний email/пароль власника в config.json або цей користувач ще не створений у Firebase Auth.';
    case 'auth/popup-closed-by-user':
      return 'Вікно входу Google було закрито до завершення.';
    case 'auth/popup-blocked':
      return 'Браузер заблокував спливаюче вікно Google-входу. Дозвольте pop-up для цього сайту.';
    default:
      return err instanceof Error ? err.message : 'Не вдалося підключитися до Firebase Auth.';
  }
}

export async function waitForInitialAuthUser(timeoutMs = 2000): Promise<User | null> {
  if (!APP_CONFIG.firebaseEnabled) return null;
  if (auth.currentUser) return auth.currentUser;
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        unsub();
        resolve(auth.currentUser);
      }
    }, timeoutMs);
    const unsub = onAuthStateChanged(auth, (user) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        unsub();
        resolve(user);
      }
    });
  });
}

/**
 * Повертає активного Firebase-користувача:
 * 1) якщо вже є збережена сесія (наприклад, Google-вхід) — використовує її;
 * 2) якщо в config.json задано реальний пароль власника — входить автоматично.
 */
export async function signInOwner(): Promise<User | null> {
  if (!APP_CONFIG.firebaseEnabled) return null;
  lastAuthError = null;

  const existing = await waitForInitialAuthUser();
  if (existing) return existing;

  const hasCustomOwnerPassword =
    Boolean(owner.email?.trim()) &&
    Boolean(owner.password?.trim()) &&
    owner.password.trim() !== PLACEHOLDER_PASSWORD &&
    owner.password.trim().length >= 6;

  if (!hasCustomOwnerPassword) {
    lastAuthError =
      'Увійди через Google у Налаштуваннях (або задай власний пароль у config.json і ввімкни Email/Password у Firebase).';
    return null;
  }

  try {
    const cred = await signInWithEmailAndPassword(auth, owner.email, owner.password);
    return cred.user;
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (
      code === 'auth/user-not-found' ||
      code === 'auth/invalid-credential' ||
      code === 'auth/invalid-login-credentials'
    ) {
      try {
        const cred = await createUserWithEmailAndPassword(auth, owner.email, owner.password);
        return cred.user;
      } catch (createErr) {
        lastAuthError = mapAuthErrorToUk(createErr);
        console.error('Owner sign-up failed:', createErr);
        return null;
      }
    }
    lastAuthError = mapAuthErrorToUk(err);
    console.error('Owner sign-in failed:', err);
    return null;
  }
}

export async function signInWithGoogleAccount(): Promise<{ user: User | null; error: string | null }> {
  if (!APP_CONFIG.firebaseEnabled) {
    return { user: null, error: 'Firebase вимкнено в config.json.' };
  }
  lastAuthError = null;
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const cred = await signInWithPopup(auth, provider);
    return { user: cred.user, error: null };
  } catch (err) {
    const msg = mapAuthErrorToUk(err);
    lastAuthError = msg;
    console.error('Google sign-in failed:', err);
    return { user: null, error: msg };
  }
}

export async function signOutCloud(): Promise<void> {
  lastAuthError = null;
  if (auth.currentUser) {
    await signOut(auth);
  }
}
