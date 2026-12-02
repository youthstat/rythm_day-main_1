import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { APP_CONFIG } from '../config/appConfig.ts';
import { auth, db, handleFirestoreError, OperationType } from './firebase.ts';
import type { LocalStoreState } from './localStore.ts';
import type { TutorFeedbackItem, WordItem } from '../types/app.ts';
import { buildWordShards, dedupeWords, mergeWordShards } from './wordShards.ts';
import { stripToTermKey, wordDuplicateKey } from './wordEntryParser.ts';

const WORD_GROUPS = 'wordGroups';
export const OWNER_PRIMARY_UID = 'owner_primary';

export interface CloudOwnerIdentity {
  uid: string;
  email?: string | null;
  displayName?: string | null;
}

export function getActiveCloudOwner(explicitUser?: User | null): CloudOwnerIdentity | null {
  if (!APP_CONFIG.firebaseEnabled) return null;
  const user = explicitUser ?? auth.currentUser;
  if (user) {
    return {
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
    };
  }
  return {
    uid: OWNER_PRIMARY_UID,
    email: APP_CONFIG.owner.email,
    displayName: 'Власник',
  };
}

function formatCloudSyncErrorUk(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (
    raw.includes('permission-denied') ||
    raw.includes('Missing or insufficient permissions')
  ) {
    return 'Немає доступу до Firestore (permission-denied). Відкрий Firebase Console → Firestore Database → Rules і опублікуй правила для users/owner_primary.';
  }
  if (raw.includes('unavailable') || raw.includes('offline')) {
    return 'Немає зв’язку з сервером Firestore. Перевір інтернет — зміни збережено локально й відправляться автоматично.';
  }
  return raw;
}

/** docId групи → JSON її слів, як воно зараз у хмарі (щоб писати лише змінені групи). */
let groupCache: Map<string, string> | null = null;
let lastCloudError: string | null = null;
let cloudSyncListeners: Array<(status: { error: string | null; syncing: boolean }) => void> = [];

export function getLastCloudSyncError(): string | null {
  return lastCloudError;
}

export function subscribeCloudSyncStatus(
  listener: (status: { error: string | null; syncing: boolean }) => void
): () => void {
  cloudSyncListeners.push(listener);
  return () => {
    cloudSyncListeners = cloudSyncListeners.filter((l) => l !== listener);
  };
}

function notifyCloudSyncListeners(error: string | null, syncing: boolean) {
  lastCloudError = error;
  for (const l of cloudSyncListeners) {
    l({ error, syncing });
  }
}

async function readWordGroups(ownerUid: string): Promise<WordItem[][]> {
  const path = `users/${ownerUid}/${WORD_GROUPS}`;
  let snap;
  try {
    snap = await getDocs(collection(db, 'users', ownerUid, WORD_GROUPS));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
  const cache = new Map<string, string>();
  const lists: WordItem[][] = [];
  snap.forEach((d) => {
    const words = ((d.data() as { words?: WordItem[] }).words || []) as WordItem[];
    cache.set(d.id, JSON.stringify(words));
    lists.push(words);
  });
  groupCache = cache;
  return lists;
}

async function writeWordGroups(ownerUid: string, words: WordItem[]): Promise<void> {
  if (!groupCache) await readWordGroups(ownerUid);
  const cache = groupCache!;
  const shards = buildWordShards(words);

  const ops: Array<{ id: string; json?: string; list?: WordItem[] }> = [];
  for (const [id, list] of shards) {
    const json = JSON.stringify(stripUndefined(list));
    if (cache.get(id) !== json) ops.push({ id, json, list });
  }
  for (const id of cache.keys()) {
    if (!shards.has(id)) ops.push({ id });
  }

  for (let i = 0; i < ops.length; i += 400) {
    const slice = ops.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const op of slice) {
      const ref = doc(db, 'users', ownerUid, WORD_GROUPS, op.id);
      if (op.list) {
        batch.set(ref, {
          uid: ownerUid,
          count: op.list.length,
          words: stripUndefined(op.list),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.delete(ref);
      }
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${ownerUid}/${WORD_GROUPS}`);
    }
    for (const op of slice) {
      if (op.json !== undefined) cache.set(op.id, op.json);
      else cache.delete(op.id);
    }
  }
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (val !== undefined) {
        result[key] = stripUndefined(val);
      }
    }
    return result as T;
  }
  return value;
}

export async function ensureUserProfileDoc(user: CloudOwnerIdentity): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const email = (user.email || '').slice(0, 320);
  const displayName = (user.displayName || user.email || 'Власник').slice(0, 120);

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!snap.exists()) {
    try {
      await setDoc(ref, {
        uid: user.uid,
        email,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  } else {
    const existingData = snap.data() as { email?: string; displayName?: string };
    if (existingData.email !== email || existingData.displayName !== displayName) {
      try {
        await updateDoc(ref, {
          email,
          displayName,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }
  }
}

function mergeWordsKeepingProgress(
  cloudWords: WordItem[],
  localWords: WordItem[],
  deletedWordKeys: string[]
): WordItem[] {
  const deletedSet = new Set(deletedWordKeys.map((k) => k.trim().toLowerCase()).filter(Boolean));
  const byKey = new Map<string, WordItem>();

  const isDeleted = (w: WordItem) => {
    const tKey = stripToTermKey(w.en);
    const pKey = wordDuplicateKey(w.en, w.partOfSpeech);
    return deletedSet.has(tKey) || deletedSet.has(pKey);
  };

  const mergeOne = (w: WordItem) => {
    if (!w?.en?.trim() || isDeleted(w)) return;
    const key = wordDuplicateKey(w.en, w.partOfSpeech);
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, w);
      return;
    }
    const prevReps = prev.repetitionCount ?? prev.card?.reps ?? 0;
    const curReps = w.repetitionCount ?? w.card?.reps ?? 0;
    const primary = curReps > prevReps ? w : prev;
    const secondary = primary === w ? prev : w;

    const mergedCorrectDays = Array.from(
      new Set([...(primary.correctDaysJson || []), ...(secondary.correctDaysJson || [])])
    );
    const mergedErrorDates = Array.from(
      new Set([...(primary.recentErrorDatesJson || []), ...(secondary.recentErrorDatesJson || [])])
    );
    byKey.set(key, {
      ...secondary,
      ...primary,
      repetitionCount: Math.max(prevReps, curReps),
      correctDaysJson: mergedCorrectDays,
      recentErrorDatesJson: mergedErrorDates,
    });
  };

  for (const w of cloudWords) mergeOne(w);
  for (const w of localWords) mergeOne(w);

  return dedupeWords(Array.from(byKey.values()).sort((a, b) => b.id - a.id));
}

function mergeFeedbackLists(
  cloudList: TutorFeedbackItem[] = [],
  localList: TutorFeedbackItem[] = []
): TutorFeedbackItem[] {
  const seen = new Map<string, TutorFeedbackItem>();
  const keyOf = (f: TutorFeedbackItem) =>
    `${f.date}::${(f.rawText || '').trim().slice(0, 120).toLowerCase()}`;

  for (const f of [...cloudList, ...localList]) {
    if (!f) continue;
    const k = keyOf(f);
    const prev = seen.get(k);
    if (!prev) {
      seen.set(k, f);
    } else {
      const prevPending = prev.pendingWordsJson?.length ?? 0;
      const curPending = f.pendingWordsJson?.length ?? 0;
      const prevAdded = prev.wordsToAddJson?.length ?? 0;
      const curAdded = f.wordsToAddJson?.length ?? 0;
      if (curAdded > prevAdded || (curAdded === prevAdded && curPending < prevPending)) {
        seen.set(k, f);
      }
    }
  }
  return Array.from(seen.values()).sort((a, b) => b.id - a.id);
}

export async function loadCloudAppState(
  user: CloudOwnerIdentity,
  localState: LocalStoreState
): Promise<LocalStoreState> {
  notifyCloudSyncListeners(null, true);
  try {
    const path = `users/${user.uid}/appState/main`;
    const stateRef = doc(db, 'users', user.uid, 'appState', 'main');

    await ensureUserProfileDoc(user);

    let snap;
    try {
      snap = await getDocFromServer(stateRef);
    } catch {
      try {
        snap = await getDoc(stateRef);
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, path);
      }
    }

    const groupLists = await readWordGroups(user.uid);

    if (snap && snap.exists()) {
      const docData = snap.data() as { state?: LocalStoreState; wordsSharded?: boolean };
      if (docData?.state && typeof docData.state === 'object') {
        const legacyWords = Array.isArray(docData.state.words) ? docData.state.words : [];
        const needsMigration = !docData.wordsSharded && legacyWords.length > 0;
        const cloudWords = needsMigration ? dedupeWords(legacyWords) : mergeWordShards(groupLists);

        const cloudDeleted = Array.isArray(docData.state.deletedWordKeys)
          ? docData.state.deletedWordKeys
          : [];
        const localDeleted = Array.isArray(localState.deletedWordKeys)
          ? localState.deletedWordKeys
          : [];
        const mergedDeleted = Array.from(new Set([...cloudDeleted, ...localDeleted]));

        const mergedWords = mergeWordsKeepingProgress(
          cloudWords,
          localState.words || [],
          mergedDeleted
        );
        const mergedFeedbacks = mergeFeedbackLists(
          docData.state.tutorFeedbacks || [],
          localState.tutorFeedbacks || []
        );

        const merged: LocalStoreState = {
          ...localState,
          ...docData.state,
          words: mergedWords,
          deletedWordKeys: mergedDeleted,
          tutorFeedbacks: mergedFeedbacks,
          nextId: Math.max(
            localState.nextId || 100,
            docData.state.nextId || 100,
            ...mergedWords.map((w) => w.id || 0),
            ...mergedFeedbacks.map((f) => f.id || 0)
          ),
          user: {
            ...localState.user,
            ...docData.state.user,
            uid: user.uid,
            email: user.email || docData.state.user?.email || localState.user.email,
            displayName:
              user.displayName ||
              docData.state.user?.displayName ||
              localState.user.displayName,
          },
        };

        if (
          needsMigration ||
          mergedWords.length !== cloudWords.length ||
          mergedFeedbacks.length !== (docData.state.tutorFeedbacks || []).length ||
          mergedDeleted.length !== cloudDeleted.length
        ) {
          await runWrite(user, merged);
        }
        notifyCloudSyncListeners(null, false);
        return merged;
      }
    }

    const initialForUser: LocalStoreState = {
      ...localState,
      words: dedupeWords(localState.words || []),
      deletedWordKeys: localState.deletedWordKeys || [],
      user: {
        ...localState.user,
        uid: user.uid,
        email: user.email || localState.user.email,
        displayName: user.displayName || localState.user.displayName,
      },
    };

    await runWrite(user, initialForUser);
    notifyCloudSyncListeners(null, false);
    return initialForUser;
  } catch (err) {
    const msg = formatCloudSyncErrorUk(err);
    notifyCloudSyncListeners(msg, false);
    throw new Error(msg);
  }
}

let syncTimer: ReturnType<typeof setTimeout> | null = null;
let pendingState: LocalStoreState | null = null;
let writeChain: Promise<void> = Promise.resolve();

function runWrite(user: CloudOwnerIdentity, state: LocalStoreState): Promise<void> {
  const next = writeChain.then(async () => {
    notifyCloudSyncListeners(null, true);
    try {
      await writeCloudAppState(user, state);
      notifyCloudSyncListeners(null, false);
    } catch (err) {
      const msg = formatCloudSyncErrorUk(err);
      notifyCloudSyncListeners(msg, false);
      throw new Error(msg);
    }
  });
  writeChain = next.catch(() => undefined);
  return next;
}

export function queueCloudAppStateSave(state: LocalStoreState, immediate = false) {
  const owner = getActiveCloudOwner();
  if (!owner) return;

  pendingState = state;
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }

  if (immediate) {
    const snapshot = pendingState;
    pendingState = null;
    void runWrite(owner, snapshot).catch((err) => {
      pendingState = snapshot;
      console.error('Immediate cloud sync failed:', err);
    });
    return;
  }

  syncTimer = setTimeout(() => {
    syncTimer = null;
    const snapshot = pendingState;
    pendingState = null;
    const activeOwner = getActiveCloudOwner();
    if (!snapshot || !activeOwner) return;
    void runWrite(activeOwner, snapshot).catch((err) => {
      pendingState = snapshot;
      console.error('Cloud sync failed:', err);
    });
  }, 450);
}

async function writeCloudAppState(user: CloudOwnerIdentity, state: LocalStoreState): Promise<void> {
  const path = `users/${user.uid}/appState/main`;
  const stateRef = doc(db, 'users', user.uid, 'appState', 'main');

  await writeWordGroups(user.uid, dedupeWords(state.words || []));

  const cleanState = stripUndefined({
    ...state,
    words: [],
    user: {
      ...state.user,
      uid: user.uid,
      email: user.email || state.user.email,
    },
  });

  const approxSize = JSON.stringify(cleanState).length;
  if (approxSize > 900_000) {
    console.warn(`Основний документ (${approxSize} байт) наближається до ліміту Firestore 1 МБ.`);
  }

  try {
    await updateDoc(stateRef, {
      state: cleanState,
      wordsSharded: true,
      updatedAt: serverTimestamp(),
    });
  } catch (updateErr) {
    try {
      await ensureUserProfileDoc(user);
      await setDoc(stateRef, {
        uid: user.uid,
        state: cleanState,
        wordsSharded: true,
        updatedAt: serverTimestamp(),
      });
    } catch (createErr) {
      handleFirestoreError(createErr ?? updateErr, OperationType.WRITE, path);
    }
  }
}

export async function flushCloudAppStateSave(): Promise<void> {
  const owner = getActiveCloudOwner();
  if (!owner || !pendingState) return;
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  const snapshot = pendingState;
  pendingState = null;
  try {
    await runWrite(owner, snapshot);
  } catch (err) {
    pendingState = snapshot;
    console.error('Cloud flush failed:', err);
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    void flushCloudAppStateSave();
  });
  window.addEventListener('online', () => {
    void flushCloudAppStateSave();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      void flushCloudAppStateSave();
    }
  });
}
