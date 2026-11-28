import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  normalizePromptCategory,
  type FolderItem,
  type PromptItem,
  type PromptType,
  type PromptVersion,
  type VariableFieldMeta,
} from '../types/prompt';

// Volumetric bounds synchronized verbatim with firebase-blueprint.json and firestore.rules
const ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
const MAX_DISPLAY_NAME = 120;
const MAX_EMAIL = 254;
const MAX_PHOTO_URL = 1024;
const MAX_FOLDER_NAME = 80;
const MAX_TITLE = 200;
const MAX_DESCRIPTION = 1000;
const MAX_CATEGORY = 60;
const MAX_PROMPT_BODY = 50000;
const MAX_TAGS = 20;
const MAX_TAG_LEN = 50;
const MAX_VAR_KEYS = 50;
const MAX_VERSIONS = 50;

const VALID_TYPES: ReadonlySet<PromptType> = new Set(['prompt', 'template', 'system']);

export function sanitizeDocId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  if (ID_PATTERN.test(cleaned)) return cleaned;
  return `${fallbackPrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function clampString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.length > maxLen ? value.slice(0, maxLen) : value;
}

function sanitizeTags(tags: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const t of tags) {
    const clean = clampString(t.trim(), MAX_TAG_LEN);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= MAX_TAGS) break;
    }
  }
  return out;
}

function sanitizeVariableDefaults(
  defaults?: Record<string, string>
): Record<string, string> {
  if (!defaults || typeof defaults !== 'object') return {};
  const result: Record<string, string> = {};
  const entries = Object.entries(defaults).slice(0, MAX_VAR_KEYS);
  for (const [k, v] of entries) {
    const cleanKey = clampString(k.trim(), 80);
    if (cleanKey) {
      result[cleanKey] = clampString(v, 500);
    }
  }
  return result;
}

function sanitizeVariableMeta(
  meta?: Record<string, VariableFieldMeta>
): Record<string, VariableFieldMeta> {
  if (!meta || typeof meta !== 'object') return {};
  const result: Record<string, VariableFieldMeta> = {};
  const entries = Object.entries(meta).slice(0, MAX_VAR_KEYS);
  for (const [k, v] of entries) {
    const cleanKey = clampString(k.trim(), 80);
    if (cleanKey && v && typeof v === 'object') {
      const next: VariableFieldMeta = {};
      if (typeof v.label === 'string' && v.label.trim()) {
        next.label = clampString(v.label.trim(), 120);
      }
      if (typeof v.placeholder === 'string' && v.placeholder.trim()) {
        next.placeholder = clampString(v.placeholder.trim(), 200);
      }
      result[cleanKey] = next;
    }
  }
  return result;
}

function sanitizeVersions(versions: PromptVersion[]): PromptVersion[] {
  // Keep the most recent MAX_VERSIONS snapshots
  return versions.slice(-MAX_VERSIONS).map((v, idx) => ({
    id: sanitizeDocId(v.id || `v${idx + 1}`, 'ver'),
    versionNumber: typeof v.versionNumber === 'number' ? v.versionNumber : idx + 1,
    label: clampString(v.label || 'Snapshot', 120),
    createdAt: clampString(v.createdAt || new Date().toISOString(), 64),
    isSplitMode: Boolean(v.isSplitMode),
    systemPrompt: clampString(v.systemPrompt || '', MAX_PROMPT_BODY),
    userPrompt: clampString(v.userPrompt || '', MAX_PROMPT_BODY),
  }));
}

function buildEditablePromptFields(prompt: PromptItem) {
  const safeType: PromptType = VALID_TYPES.has(prompt.type) ? prompt.type : 'prompt';
  const safeFolderId =
    prompt.folderId && ID_PATTERN.test(prompt.folderId) ? prompt.folderId : '';

  return {
    title: clampString(prompt.title, MAX_TITLE),
    description: clampString(prompt.description, MAX_DESCRIPTION),
    category: clampString(normalizePromptCategory(prompt.category), MAX_CATEGORY),
    type: safeType,
    folderId: safeFolderId,
    tags: sanitizeTags(prompt.tags),
    isFavorite: Boolean(prompt.isFavorite),
    isSplitMode: Boolean(prompt.isSplitMode),
    systemPrompt: clampString(prompt.systemPrompt, MAX_PROMPT_BODY),
    userPrompt: clampString(prompt.userPrompt, MAX_PROMPT_BODY),
    variableDefaults: sanitizeVariableDefaults(prompt.variableDefaults),
    variableMeta: sanitizeVariableMeta(prompt.variableMeta),
    versions: sanitizeVersions(prompt.versions),
  };
}

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const profileFields = {
    displayName: clampString(user.displayName || 'Prompt Studio User', MAX_DISPLAY_NAME),
    email: clampString(user.email || '', MAX_EMAIL),
    photoURL: clampString(user.photoURL || '', MAX_PHOTO_URL),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        ...profileFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...profileFields,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function seedInitialCloudWorkspaceIfEmpty(
  uid: string,
  starterFolders: FolderItem[],
  starterPrompts: PromptItem[]
): Promise<boolean> {
  const promptsPath = `users/${uid}/prompts`;
  try {
    const existingSnap = await getDocs(
      query(collection(db, 'users', uid, 'prompts'), where('ownerId', '==', uid), limit(1))
    );
    if (!existingSnap.empty) {
      return false;
    }

    const batch = writeBatch(db);
    const folderIdMap = new Map<string, string>();

    for (const f of starterFolders) {
      const safeFolderId = sanitizeDocId(f.id, 'folder');
      folderIdMap.set(f.id, safeFolderId);
      const folderRef = doc(db, 'users', uid, 'folders', safeFolderId);
      batch.set(folderRef, {
        id: safeFolderId,
        ownerId: uid,
        name: clampString(f.name || 'Folder', MAX_FOLDER_NAME) || 'Folder',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const p of starterPrompts) {
      const safePromptId = sanitizeDocId(p.id, 'prompt');
      const mappedFolderId = p.folderId ? (folderIdMap.get(p.folderId) ?? '') : '';
      const promptRef = doc(db, 'users', uid, 'prompts', safePromptId);
      batch.set(promptRef, {
        id: safePromptId,
        ownerId: uid,
        ...buildEditablePromptFields({ ...p, folderId: mappedFolderId || null }),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, promptsPath);
  }
}

export function subscribeUserFolders(
  uid: string,
  onData: (folders: FolderItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/folders`;
  const q = query(collection(db, 'users', uid, 'folders'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: FolderItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: typeof data.id === 'string' ? data.id : d.id,
          name: typeof data.name === 'string' ? data.name : 'Folder',
          createdAt: timestampToIso(data.createdAt),
        };
      });
      items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export function subscribeUserPrompts(
  uid: string,
  onData: (prompts: PromptItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/prompts`;
  const q = query(collection(db, 'users', uid, 'prompts'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: PromptItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        const folderIdRaw = typeof data.folderId === 'string' ? data.folderId : '';
        return {
          id: typeof data.id === 'string' ? data.id : d.id,
          title: typeof data.title === 'string' ? data.title : 'Untitled Prompt',
          description: typeof data.description === 'string' ? data.description : '',
          category: normalizePromptCategory(
            typeof data.category === 'string' ? data.category : undefined
          ),
          type: VALID_TYPES.has(data.type) ? data.type : 'prompt',
          folderId: folderIdRaw ? folderIdRaw : null,
          tags: Array.isArray(data.tags)
            ? data.tags.filter((t): t is string => typeof t === 'string')
            : [],
          isFavorite: Boolean(data.isFavorite),
          isSplitMode: Boolean(data.isSplitMode),
          systemPrompt: typeof data.systemPrompt === 'string' ? data.systemPrompt : '',
          userPrompt: typeof data.userPrompt === 'string' ? data.userPrompt : '',
          variableDefaults:
            data.variableDefaults && typeof data.variableDefaults === 'object'
              ? (data.variableDefaults as Record<string, string>)
              : undefined,
          variableMeta:
            data.variableMeta && typeof data.variableMeta === 'object'
              ? (data.variableMeta as Record<string, VariableFieldMeta>)
              : undefined,
          versions: Array.isArray(data.versions)
            ? (data.versions as PromptVersion[])
            : [],
          createdAt: timestampToIso(data.createdAt),
          updatedAt: timestampToIso(data.updatedAt),
        };
      });
      items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function createPromptInCloud(uid: string, prompt: PromptItem): Promise<void> {
  const safeId = sanitizeDocId(prompt.id, 'prompt');
  const path = `users/${uid}/prompts/${safeId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'prompts', safeId), {
      id: safeId,
      ownerId: uid,
      ...buildEditablePromptFields({ ...prompt, id: safeId }),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePromptInCloud(uid: string, prompt: PromptItem): Promise<void> {
  const safeId = sanitizeDocId(prompt.id, 'prompt');
  const path = `users/${uid}/prompts/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'prompts', safeId), {
      ...buildEditablePromptFields({ ...prompt, id: safeId }),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePromptInCloud(uid: string, promptId: string): Promise<void> {
  const safeId = sanitizeDocId(promptId, 'prompt');
  const path = `users/${uid}/prompts/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'prompts', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createFolderInCloud(uid: string, folder: FolderItem): Promise<void> {
  const safeId = sanitizeDocId(folder.id, 'folder');
  const path = `users/${uid}/folders/${safeId}`;
  const safeName = clampString(folder.name.trim(), MAX_FOLDER_NAME) || 'Folder';
  try {
    await setDoc(doc(db, 'users', uid, 'folders', safeId), {
      id: safeId,
      ownerId: uid,
      name: safeName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteFolderInCloud(
  uid: string,
  folderId: string,
  affectedPromptIds: string[]
): Promise<void> {
  const safeFolderId = sanitizeDocId(folderId, 'folder');
  const path = `users/${uid}/folders/${safeFolderId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', uid, 'folders', safeFolderId));
    for (const pid of affectedPromptIds) {
      const safePid = sanitizeDocId(pid, 'prompt');
      batch.update(doc(db, 'users', uid, 'prompts', safePid), {
        folderId: '',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function importPackToCloud(
  uid: string,
  importedPrompts: PromptItem[],
  importedFolders: FolderItem[],
  existingFolderIds: Set<string>
): Promise<void> {
  const path = `users/${uid}/prompts`;
  try {
    const batch = writeBatch(db);
    const folderIdMap = new Map<string, string>();

    for (const f of importedFolders) {
      const safeId = sanitizeDocId(f.id, 'folder');
      folderIdMap.set(f.id, safeId);
      if (!existingFolderIds.has(safeId)) {
        batch.set(doc(db, 'users', uid, 'folders', safeId), {
          id: safeId,
          ownerId: uid,
          name: clampString(f.name.trim(), MAX_FOLDER_NAME) || 'Folder',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    for (const p of importedPrompts) {
      const freshId = sanitizeDocId(
        `imp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        'prompt'
      );
      const mappedFolder = p.folderId
        ? folderIdMap.get(p.folderId) ??
          (existingFolderIds.has(p.folderId) ? p.folderId : '')
        : '';
      batch.set(doc(db, 'users', uid, 'prompts', freshId), {
        id: freshId,
        ownerId: uid,
        ...buildEditablePromptFields({ ...p, id: freshId, folderId: mappedFolder || null }),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
