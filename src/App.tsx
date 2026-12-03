import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActiveView,
  EnhancementPresetId,
  FolderItem,
  KadoConfig,
  PromptItem,
  PromptVersion,
  ToastMessage,
} from './types/prompt';
import { CURATED_PROMPTS, createInitialVaultPrompts } from './data/curatedPrompts';
import { formatPromptForCopy } from './utils/templateEngine';
import {
  DEFAULT_FOLDERS,
  loadFolders,
  loadKadoConfig,
  loadPreferences,
  loadRecentVariableValues,
  loadUsageCounts,
  loadVaultPrompts,
  recordRecentVariableValue,
  recordRecentVariableValuesBatch,
  removeRecentVariableValue,
  saveFolders,
  saveKadoConfig,
  savePreferences,
  saveRecentVariableValues,
  saveUsageCounts,
  saveVaultPrompts,
  type RecentVariableValuesMap,
  type UsageCountsMap,
  type UserPreferences,
} from './utils/storage';
import { fetchKadoHealth } from './services/kadoService';
import { formatFirebaseAuthError, useFirebase } from './contexts/FirebaseContext';
import {
  createFolderInCloud,
  createPromptInCloud,
  deleteFolderInCloud,
  deletePromptInCloud,
  ensureUserProfile,
  importPackToCloud,
  seedInitialCloudWorkspaceIfEmpty,
  subscribeUserFolders,
  subscribeUserPrompts,
  updatePromptInCloud,
} from './services/firestoreSync';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { PromptLibraryView } from './components/PromptLibraryView';
import { EnhancementWorkspace } from './components/EnhancementWorkspace';
import { TemplateCatalogView } from './components/TemplateCatalogView';
import { KadoSettingsModal } from './components/KadoSettingsModal';
import { CommandPalette } from './components/CommandPalette';
import { ToastContainer } from './components/ToastContainer';

export default function App() {
  const [prefs, setPrefs] = useState<UserPreferences>(() => loadPreferences());
  const [prompts, setPrompts] = useState<PromptItem[]>(() =>
    loadVaultPrompts(createInitialVaultPrompts())
  );
  const [folders, setFolders] = useState<FolderItem[]>(() => loadFolders());
  const [kadoConfig, setKadoConfig] = useState<KadoConfig>(() => loadKadoConfig());
  const [hasServerKadoKey, setHasServerKadoKey] = useState<boolean>(false);
  const [usageCounts, setUsageCounts] = useState<UsageCountsMap>(() => loadUsageCounts());

  const [activeView, setActiveView] = useState<ActiveView>('library');
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [pendingQuickPreset, setPendingQuickPreset] = useState<EnhancementPresetId | null>(null);

  const [activePromptId, setActivePromptId] = useState<string>(() => {
    const initial = loadVaultPrompts(createInitialVaultPrompts());
    const storedActive = loadPreferences().activePromptId;
    if (storedActive && initial.some((p) => p.id === storedActive)) {
      return storedActive;
    }
    return initial[0]?.id ?? '';
  });

  const [variablesByPrompt, setVariablesByPrompt] = useState<
    Record<string, Record<string, string>>
  >(() => {
    const initialPrompts = loadVaultPrompts(createInitialVaultPrompts());
    const map: Record<string, Record<string, string>> = {};
    initialPrompts.forEach((p) => {
      if (p.variableDefaults) {
        map[p.id] = { ...p.variableDefaults };
      }
    });
    return map;
  });

  const [recentVariableValues, setRecentVariableValues] = useState<RecentVariableValuesMap>(
    () => loadRecentVariableValues()
  );
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = useCallback(
    (type: ToastMessage['type'], title: string, description?: string) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, title, description }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  const {
    user: authUser,
    authReady,
    authBusy,
    signInWithGoogle,
    signOutUser,
  } = useFirebase();
  const [cloudSyncing, setCloudSyncing] = useState(false);

  const promptsRef = useRef<PromptItem[]>(prompts);
  promptsRef.current = prompts;

  const foldersRef = useRef<FolderItem[]>(folders);
  foldersRef.current = folders;

  const pendingCloudTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );
  const autoVersionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasSignedInRef = useRef(false);

  // Sync theme to documentElement
  useEffect(() => {
    const root = document.documentElement;
    if (prefs.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [prefs.theme]);

  // Persist to localStorage in guest/local mode so signed-in cloud vaults stay isolated
  useEffect(() => {
    if (!authUser) {
      saveVaultPrompts(prompts);
    }
  }, [prompts, authUser]);

  useEffect(() => {
    if (!authUser) {
      saveFolders(folders);
    }
  }, [folders, authUser]);

  useEffect(() => {
    saveKadoConfig(kadoConfig);
  }, [kadoConfig]);

  useEffect(() => {
    savePreferences({ ...prefs, activePromptId });
  }, [prefs, activePromptId]);

  useEffect(() => {
    saveUsageCounts(usageCounts);
  }, [usageCounts]);

  useEffect(() => {
    saveRecentVariableValues(recentVariableValues);
  }, [recentVariableValues]);

  // Check server Kado health once on mount
  useEffect(() => {
    fetchKadoHealth()
      .then((h) => setHasServerKadoKey(h.hasServerKadoKey))
      .catch(() => {});
  }, []);

  // Subscribe to per-user private Firestore workspace when signed in
  useEffect(() => {
    if (!authReady) return;

    pendingCloudTimersRef.current.forEach((timer) => clearTimeout(timer));
    pendingCloudTimersRef.current.clear();

    if (!authUser) {
      setCloudSyncing(false);
      if (wasSignedInRef.current) {
        wasSignedInRef.current = false;
        const localPrompts = loadVaultPrompts(createInitialVaultPrompts());
        const localFolders = loadFolders();
        setPrompts(localPrompts);
        setFolders(localFolders);
        setSelectedFolderId(null);
        if (localPrompts[0]) {
          setActivePromptId(localPrompts[0].id);
        }
      }
      return;
    }

    wasSignedInRef.current = true;
    let cancelled = false;
    let unsubFolders: (() => void) | null = null;
    let unsubPrompts: (() => void) | null = null;

    setCloudSyncing(true);

    (async () => {
      try {
        await ensureUserProfile(authUser);
        if (cancelled) return;

        await seedInitialCloudWorkspaceIfEmpty(
          authUser.uid,
          DEFAULT_FOLDERS,
          createInitialVaultPrompts()
        );
        if (cancelled) return;

        unsubFolders = subscribeUserFolders(
          authUser.uid,
          (cloudFolders) => {
            if (!cancelled) setFolders(cloudFolders);
          },
          () => {
            if (!cancelled) {
              addToast('error', 'Folder sync issue', 'Check your account permissions.');
            }
          }
        );

        unsubPrompts = subscribeUserPrompts(
          authUser.uid,
          (cloudPrompts) => {
            if (cancelled) return;
            setPrompts((prev) => {
              const dirtyIds = pendingCloudTimersRef.current;
              if (dirtyIds.size === 0) return cloudPrompts;
              const prevById = new Map(prev.map((p) => [p.id, p]));
              return cloudPrompts.map((cp) =>
                dirtyIds.has(cp.id) ? (prevById.get(cp.id) ?? cp) : cp
              );
            });
            setActivePromptId((curr) => {
              if (cloudPrompts.some((p) => p.id === curr)) return curr;
              return cloudPrompts[0]?.id ?? curr;
            });
            setVariablesByPrompt((prev) => {
              let changed = false;
              const next = { ...prev };
              for (const p of cloudPrompts) {
                if (p.variableDefaults && !next[p.id]) {
                  next[p.id] = { ...p.variableDefaults };
                  changed = true;
                }
              }
              return changed ? next : prev;
            });
            setCloudSyncing(false);
          },
          () => {
            if (!cancelled) {
              setCloudSyncing(false);
              addToast('error', 'Prompt sync issue', 'Unable to load your cloud prompts.');
            }
          }
        );
      } catch {
        if (!cancelled) {
          setCloudSyncing(false);
          addToast('error', 'Cloud sync error', 'Could not initialize your private cloud library.');
        }
      }
    })();

    return () => {
      cancelled = true;
      unsubFolders?.();
      unsubPrompts?.();
      pendingCloudTimersRef.current.forEach((timer) => clearTimeout(timer));
      pendingCloudTimersRef.current.clear();
    };
  }, [authReady, authUser, addToast]);

  const scheduleCloudPromptUpdate = useCallback(
    (prompt: PromptItem) => {
      if (!authUser) return;
      const uid = authUser.uid;
      const existingTimer = pendingCloudTimersRef.current.get(prompt.id);
      if (existingTimer) clearTimeout(existingTimer);
      const timer = setTimeout(() => {
        pendingCloudTimersRef.current.delete(prompt.id);
        void updatePromptInCloud(uid, prompt).catch(() => {
          addToast('error', 'Save sync failed', 'Changes could not be synced to cloud.');
        });
      }, 450);
      pendingCloudTimersRef.current.set(prompt.id, timer);
    },
    [authUser, addToast]
  );

  const trackPromptUsage = useCallback((promptId: string) => {
    setUsageCounts((prev) => ({
      ...prev,
      [promptId]: (prev[promptId] ?? 0) + 1,
    }));
  }, []);

  const activePrompt = useMemo<PromptItem>(() => {
    const found = prompts.find((p) => p.id === activePromptId);
    if (found) return found;
    if (prompts.length > 0) return prompts[0];
    const now = new Date().toISOString();
    return {
      id: 'fallback-empty',
      title: 'Untitled Prompt',
      description: '',
      category: 'Coding & Engineering',
      type: 'prompt',
      folderId: null,
      tags: [],
      isFavorite: false,
      isSplitMode: false,
      systemPrompt: '',
      userPrompt: '',
      versions: [],
      createdAt: now,
      updatedAt: now,
    };
  }, [prompts, activePromptId]);

  const activeVariables = variablesByPrompt[activePrompt.id] ?? {};

  const hasUnsavedChanges = useMemo(() => {
    const latest = activePrompt.versions[activePrompt.versions.length - 1];
    if (!latest) return Boolean(activePrompt.userPrompt.trim() || activePrompt.systemPrompt.trim());
    return (
      latest.userPrompt !== activePrompt.userPrompt ||
      latest.systemPrompt !== activePrompt.systemPrompt ||
      latest.isSplitMode !== activePrompt.isSplitMode
    );
  }, [activePrompt]);

  const saveVersionSnapshotForId = useCallback(
    (promptId: string, label: string, silent = false) => {
      const current = promptsRef.current.find((p) => p.id === promptId);
      if (!current) return;
      const latest = current.versions[current.versions.length - 1];
      if (
        latest &&
        latest.userPrompt === current.userPrompt &&
        latest.systemPrompt === current.systemPrompt &&
        latest.isSplitMode === current.isSplitMode
      ) {
        if (!silent) {
          addToast('info', 'Up to date', 'Current draft already matches the latest version.');
        }
        return;
      }

      const now = new Date().toISOString();
      const nextNum = (latest?.versionNumber ?? 0) + 1;
      const snapshot: PromptVersion = {
        id: `v${nextNum}-${Date.now()}`,
        versionNumber: nextNum,
        label,
        createdAt: now,
        isSplitMode: current.isSplitMode,
        systemPrompt: current.systemPrompt,
        userPrompt: current.userPrompt,
      };
      const updatedDoc: PromptItem = {
        ...current,
        updatedAt: now,
        versions: [...current.versions.slice(-49), snapshot],
      };

      promptsRef.current = promptsRef.current.map((p) =>
        p.id === updatedDoc.id ? updatedDoc : p
      );
      setPrompts((prev) => prev.map((p) => (p.id === updatedDoc.id ? updatedDoc : p)));

      if (authUser) {
        const pendingTimer = pendingCloudTimersRef.current.get(promptId);
        if (pendingTimer) {
          clearTimeout(pendingTimer);
          pendingCloudTimersRef.current.delete(promptId);
        }
        void updatePromptInCloud(authUser.uid, updatedDoc).catch(() => {
          if (!silent) {
            addToast('error', 'Snapshot sync failed', 'Could not persist snapshot to cloud.');
          }
        });
      }

      if (!silent) {
        addToast('success', prefs.uiMode === 'advanced' ? `Saved v${nextNum}` : 'Changes saved', label);
      }
    },
    [authUser, addToast, prefs.uiMode]
  );

  // Automatic idle version snapshot whenever the user edits a prompt
  const scheduleAutoVersionSnapshot = useCallback(
    (promptId: string) => {
      if (autoVersionTimerRef.current) {
        clearTimeout(autoVersionTimerRef.current);
      }
      autoVersionTimerRef.current = setTimeout(() => {
        saveVersionSnapshotForId(promptId, 'Auto-saved edit', true);
      }, 12000);
    },
    [saveVersionSnapshotForId]
  );

  useEffect(() => {
    return () => {
      if (autoVersionTimerRef.current) {
        clearTimeout(autoVersionTimerRef.current);
      }
    };
  }, []);

  const updateActivePrompt = useCallback(
    (patch: Partial<PromptItem>) => {
      const current = promptsRef.current.find((p) => p.id === activePrompt.id);
      if (!current) return;
      const now = new Date().toISOString();
      const updatedDoc: PromptItem = { ...current, ...patch, updatedAt: now };
      promptsRef.current = promptsRef.current.map((p) =>
        p.id === updatedDoc.id ? updatedDoc : p
      );
      setPrompts((prev) => prev.map((p) => (p.id === updatedDoc.id ? updatedDoc : p)));

      if (
        patch.userPrompt !== undefined ||
        patch.systemPrompt !== undefined ||
        patch.isSplitMode !== undefined
      ) {
        scheduleAutoVersionSnapshot(updatedDoc.id);
      }

      if (authUser) {
        scheduleCloudPromptUpdate(updatedDoc);
      }
    },
    [activePrompt.id, authUser, scheduleCloudPromptUpdate, scheduleAutoVersionSnapshot]
  );

  // Global keyboard shortcuts: Cmd/Ctrl+K and Cmd/Ctrl+S
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (activeView === 'enhance') {
          saveVersionSnapshotForId(activePrompt.id, 'Keyboard save (⌘S)');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeView, activePrompt.id, saveVersionSnapshotForId]);

  const handleOpenPromptInEnhance = useCallback(
    (prompt: PromptItem) => {
      // Auto-snapshot previous prompt if it had unsaved content edits
      if (activePrompt.id !== prompt.id) {
        saveVersionSnapshotForId(activePrompt.id, 'Auto-saved edit', true);
      }
      setActivePromptId(prompt.id);
      setActiveView('enhance');
    },
    [activePrompt.id, saveVersionSnapshotForId]
  );

  const handleCreateNewPrompt = useCallback(
    (folderId: string | null = null) => {
      saveVersionSnapshotForId(activePrompt.id, 'Auto-saved edit', true);
      const now = new Date().toISOString();
      const id = `prompt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const created: PromptItem = {
        id,
        title: 'Untitled Prompt',
        description: '',
        category: 'Coding & Engineering',
        type: 'prompt',
        folderId,
        tags: [],
        isFavorite: false,
        isSplitMode: false,
        systemPrompt: '',
        userPrompt: '',
        versions: [
          {
            id: `v1-${id}`,
            versionNumber: 1,
            label: 'Created',
            createdAt: now,
            isSplitMode: false,
            systemPrompt: '',
            userPrompt: '',
          },
        ],
        createdAt: now,
        updatedAt: now,
      };
      setPrompts((prev) => [created, ...prev]);
      setActivePromptId(id);
      setActiveView('enhance');
      if (authUser) {
        void createPromptInCloud(authUser.uid, created).catch(() => {
          addToast('error', 'Cloud save failed', 'Could not create prompt in your cloud library.');
        });
      }
      addToast('info', 'Created new prompt');
    },
    [activePrompt.id, saveVersionSnapshotForId, authUser, addToast]
  );

  const clonePromptIntoLibrary = useCallback(
    (source: PromptItem, openImmediately: boolean) => {
      const now = new Date().toISOString();
      const id = `prompt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const cloned: PromptItem = {
        ...source,
        id,
        isCurated: false,
        title: source.isCurated ? source.title : `${source.title} (Copy)`,
        createdAt: now,
        updatedAt: now,
        versions: [
          {
            id: `v1-${id}`,
            versionNumber: 1,
            label: source.isCurated ? 'Cloned from Templates' : 'Duplicated',
            createdAt: now,
            isSplitMode: source.isSplitMode,
            systemPrompt: source.systemPrompt,
            userPrompt: source.userPrompt,
          },
        ],
      };
      setPrompts((prev) => [cloned, ...prev]);
      if (source.variableDefaults) {
        setVariablesByPrompt((prev) => ({
          ...prev,
          [id]: { ...source.variableDefaults },
        }));
      }
      if (openImmediately) {
        setActivePromptId(id);
        setActiveView('enhance');
      }
      if (authUser) {
        void createPromptInCloud(authUser.uid, cloned).catch(() => {
          addToast('error', 'Cloud save failed', 'Could not sync cloned prompt.');
        });
      }
      addToast(
        'success',
        openImmediately ? 'Ready to improve' : 'Saved to My Prompts',
        cloned.title
      );
    },
    [authUser, addToast]
  );

  const handleApplyEnhancedPrompt = useCallback(
    (enhancedText: string, presetLabel: string) => {
      const current = promptsRef.current.find((p) => p.id === activePrompt.id);
      if (!current) return;
      const now = new Date().toISOString();
      const versions = [...current.versions];
      const latest = versions[versions.length - 1];

      if (
        !latest ||
        latest.userPrompt !== current.userPrompt ||
        latest.systemPrompt !== current.systemPrompt
      ) {
        const preNum = (latest?.versionNumber ?? 0) + 1;
        versions.push({
          id: `v${preNum}-pre-${Date.now()}`,
          versionNumber: preNum,
          label: 'Pre-enhancement snapshot',
          createdAt: now,
          isSplitMode: current.isSplitMode,
          systemPrompt: current.systemPrompt,
          userPrompt: current.userPrompt,
        });
      }

      const postNum = (versions[versions.length - 1]?.versionNumber ?? 0) + 1;
      versions.push({
        id: `v${postNum}-kado-${Date.now()}`,
        versionNumber: postNum,
        label: `Enhanced · ${presetLabel}`,
        createdAt: now,
        isSplitMode: current.isSplitMode,
        systemPrompt: current.systemPrompt,
        userPrompt: enhancedText,
      });

      const updatedDoc: PromptItem = {
        ...current,
        userPrompt: enhancedText,
        versions: versions.slice(-50),
        updatedAt: now,
      };

      promptsRef.current = promptsRef.current.map((p) =>
        p.id === updatedDoc.id ? updatedDoc : p
      );
      setPrompts((prev) => prev.map((p) => (p.id === updatedDoc.id ? updatedDoc : p)));

      if (authUser) {
        void updatePromptInCloud(authUser.uid, updatedDoc).catch(() => {
          addToast('error', 'Cloud sync failed', 'Enhancement applied locally.');
        });
      }
      addToast(
        'success',
        'Prompt updated',
        prefs.uiMode === 'advanced'
          ? `Saved as v${postNum} in Saved Versions.`
          : 'Your previous draft is safely backed up.'
      );
    },
    [activePrompt.id, authUser, addToast, prefs.uiMode]
  );

  const handleSaveEnhancedAsNew = useCallback(
    (enhancedText: string, presetLabel: string) => {
      const now = new Date().toISOString();
      const id = `prompt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const created: PromptItem = {
        ...activePrompt,
        id,
        title: `${activePrompt.title || 'Untitled Prompt'} (${presetLabel})`,
        userPrompt: enhancedText,
        createdAt: now,
        updatedAt: now,
        versions: [
          {
            id: `v1-${id}`,
            versionNumber: 1,
            label: `Enhanced · ${presetLabel}`,
            createdAt: now,
            isSplitMode: activePrompt.isSplitMode,
            systemPrompt: activePrompt.systemPrompt,
            userPrompt: enhancedText,
          },
        ],
      };
      setPrompts((prev) => [created, ...prev]);
      setActivePromptId(id);
      if (authUser) {
        void createPromptInCloud(authUser.uid, created).catch(() => {
          addToast('error', 'Cloud sync failed', 'Could not save new prompt to cloud.');
        });
      }
      addToast('success', 'Saved as new prompt', created.title);
    },
    [activePrompt, authUser, addToast]
  );

  const handleRestoreVersion = useCallback(
    (ver: PromptVersion) => {
      const current = promptsRef.current.find((p) => p.id === activePrompt.id);
      if (!current) return;
      const now = new Date().toISOString();
      const nextNum = (current.versions[current.versions.length - 1]?.versionNumber ?? 0) + 1;
      const restoredSnap: PromptVersion = {
        id: `v${nextNum}-restore-${Date.now()}`,
        versionNumber: nextNum,
        label: `Restored from v${ver.versionNumber}`,
        createdAt: now,
        isSplitMode: ver.isSplitMode,
        systemPrompt: ver.systemPrompt,
        userPrompt: ver.userPrompt,
      };
      const updatedDoc: PromptItem = {
        ...current,
        isSplitMode: ver.isSplitMode,
        systemPrompt: ver.systemPrompt,
        userPrompt: ver.userPrompt,
        versions: [...current.versions.slice(-49), restoredSnap],
        updatedAt: now,
      };
      promptsRef.current = promptsRef.current.map((p) =>
        p.id === updatedDoc.id ? updatedDoc : p
      );
      setPrompts((prev) => prev.map((p) => (p.id === updatedDoc.id ? updatedDoc : p)));
      if (authUser) {
        void updatePromptInCloud(authUser.uid, updatedDoc).catch(() => {
          addToast('error', 'Cloud sync failed', 'Restored version could not be synced.');
        });
      }
      addToast('success', `Restored v${ver.versionNumber}`, ver.label);
    },
    [activePrompt.id, authUser, addToast]
  );

  const handleToggleFavorite = useCallback(
    (id: string) => {
      const current = promptsRef.current.find((p) => p.id === id);
      if (!current) return;
      const now = new Date().toISOString();
      const updatedDoc: PromptItem = {
        ...current,
        isFavorite: !current.isFavorite,
        updatedAt: now,
      };
      promptsRef.current = promptsRef.current.map((p) =>
        p.id === updatedDoc.id ? updatedDoc : p
      );
      setPrompts((prev) => prev.map((p) => (p.id === updatedDoc.id ? updatedDoc : p)));
      if (authUser) {
        void updatePromptInCloud(authUser.uid, updatedDoc).catch(() => {
          addToast('error', 'Cloud sync failed', 'Could not update favorite status.');
        });
      }
    },
    [authUser, addToast]
  );

  const handleDeletePrompt = useCallback(
    (id: string) => {
      const pendingTimer = pendingCloudTimersRef.current.get(id);
      if (pendingTimer) {
        clearTimeout(pendingTimer);
        pendingCloudTimersRef.current.delete(id);
      }
      setPrompts((prev) => {
        const remaining = prev.filter((p) => p.id !== id);
        if (activePromptId === id && remaining.length > 0) {
          setActivePromptId(remaining[0].id);
        }
        return remaining;
      });
      if (authUser) {
        void deletePromptInCloud(authUser.uid, id).catch(() => {
          addToast('error', 'Cloud sync failed', 'Could not delete prompt in cloud.');
        });
      }
      addToast('info', 'Prompt deleted');
    },
    [activePromptId, authUser, addToast]
  );

  const handleCreateFolder = useCallback(
    (name: string) => {
      const folder: FolderItem = {
        id: `folder-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        createdAt: new Date().toISOString(),
      };
      setFolders((prev) => [...prev, folder]);
      if (authUser) {
        void createFolderInCloud(authUser.uid, folder).catch(() => {
          addToast('error', 'Cloud sync failed', 'Could not save folder to cloud.');
        });
      }
      addToast('success', 'Folder created', name);
    },
    [authUser, addToast]
  );

  const handleDeleteFolder = useCallback(
    (id: string) => {
      const affectedIds = promptsRef.current
        .filter((p) => p.folderId === id)
        .map((p) => p.id);
      setFolders((prev) => prev.filter((f) => f.id !== id));
      setPrompts((prev) =>
        prev.map((p) => (p.folderId === id ? { ...p, folderId: null } : p))
      );
      if (selectedFolderId === id) setSelectedFolderId(null);
      if (authUser) {
        void deleteFolderInCloud(authUser.uid, id, affectedIds).catch(() => {
          addToast('error', 'Cloud sync failed', 'Could not delete folder in cloud.');
        });
      }
      addToast('info', 'Folder deleted', 'Prompts inside were moved to All Prompts.');
    },
    [selectedFolderId, authUser, addToast]
  );

  const handleImportPack = useCallback(
    (importedPrompts: PromptItem[], importedFolders: FolderItem[]) => {
      const existingFolderIds = new Set(foldersRef.current.map((f) => f.id));
      if (importedFolders.length > 0) {
        setFolders((prev) => {
          const existingIds = new Set(prev.map((f) => f.id));
          const uniqueNew = importedFolders.filter((f) => !existingIds.has(f.id));
          return [...prev, ...uniqueNew];
        });
      }
      setPrompts((prev) => [...importedPrompts, ...prev]);
      if (authUser) {
        void importPackToCloud(
          authUser.uid,
          importedPrompts,
          importedFolders,
          existingFolderIds
        ).catch(() => {
          addToast('error', 'Import sync failed', 'Imported pack could not be synced to cloud.');
        });
      }
    },
    [authUser, addToast]
  );

  const handleToggleTagFilter = useCallback((tag: string) => {
    setActiveView('library');
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  }, []);

  const handleGoogleSignIn = useCallback(async () => {
    try {
      const signedIn = await signInWithGoogle();
      if (signedIn) {
        addToast(
          'success',
          `Signed in as ${signedIn.displayName || signedIn.email || 'Google user'}`,
          'Your prompts are now synced privately to your account.'
        );
      }
    } catch (err: unknown) {
      const formatted = formatFirebaseAuthError(err);
      addToast('error', formatted.title, formatted.description);
    }
  }, [signInWithGoogle, addToast]);

  const handleSignOut = useCallback(async () => {
    try {
      await signOutUser();
      addToast('info', 'Signed out', 'Switched back to local browser workspace.');
    } catch {
      addToast('error', 'Sign-out failed', 'Please try again.');
    }
  }, [signOutUser, addToast]);

  const breadcrumb = useMemo(() => {
    if (activeView === 'enhance') {
      return `Improve Prompt / ${activePrompt.title || 'Untitled Prompt'}`;
    }
    if (activeView === 'templates') {
      return 'Templates';
    }
    if (selectedFolderId) {
      const folder = folders.find((f) => f.id === selectedFolderId);
      return `My Prompts / ${folder?.name ?? 'Folder'}`;
    }
    if (onlyFavorites) {
      return 'My Prompts / Favorites';
    }
    return 'My Prompts';
  }, [activeView, activePrompt.title, selectedFolderId, folders, onlyFavorites]);

  const sidebarProps = {
    uiMode: prefs.uiMode,
    activeView,
    onSelectView: (v: ActiveView) => {
      setActiveView(v);
      setMobileNavOpen(false);
    },
    prompts,
    folders,
    templateCount: CURATED_PROMPTS.length,
    selectedFolderId,
    onlyFavorites,
    selectedTags,
    onSelectAllPrompts: () => {
      setSelectedFolderId(null);
      setOnlyFavorites(false);
      setSelectedTags([]);
      setActiveView('library');
      setMobileNavOpen(false);
    },
    onSelectFavorites: () => {
      setSelectedFolderId(null);
      setOnlyFavorites(true);
      setActiveView('library');
      setMobileNavOpen(false);
    },
    onSelectFolder: (folderId: string) => {
      setSelectedFolderId(folderId);
      setOnlyFavorites(false);
      setActiveView('library');
      setMobileNavOpen(false);
    },
    onCreateFolder: handleCreateFolder,
    onDeleteFolder: handleDeleteFolder,
    onToggleTag: handleToggleTagFilter,
    onClearTags: () => setSelectedTags([]),
    onCreateNewPrompt: () => {
      handleCreateNewPrompt(selectedFolderId);
      setMobileNavOpen(false);
    },
    onOpenSettings: () => {
      setSettingsOpen(true);
      setMobileNavOpen(false);
    },
    theme: prefs.theme,
    onToggleTheme: () =>
      setPrefs((p) => ({ ...p, theme: p.theme === 'dark' ? 'light' : 'dark' })),
    kadoConfig,
    hasServerKadoKey,
    authUser,
    authReady,
    authBusy,
    cloudSyncing,
    onSignInWithGoogle: () => {
      setMobileNavOpen(false);
      void handleGoogleSignIn();
    },
    onSignOut: () => {
      setMobileNavOpen(false);
      void handleSignOut();
    },
  };

  return (
    <div className="h-screen w-screen flex overflow-hidden bg-white dark:bg-[#0D0F14] text-zinc-900 dark:text-zinc-100">
      {/* Desktop Collapsible Sidebar */}
      <div className="hidden md:flex shrink-0">
        <Sidebar
          {...sidebarProps}
          collapsed={prefs.sidebarCollapsed}
          onToggleCollapsed={() =>
            setPrefs((p) => ({ ...p, sidebarCollapsed: !p.sidebarCollapsed }))
          }
        />
      </div>

      {/* Mobile Sidebar Slide-Over */}
      {mobileNavOpen && (
        <div
          className="md:hidden fixed inset-0 z-40 flex bg-black/45 backdrop-blur-xs"
          onClick={() => setMobileNavOpen(false)}
        >
          <div className="flex h-full" onClick={(e) => e.stopPropagation()}>
            <Sidebar
              {...sidebarProps}
              collapsed={false}
              onToggleCollapsed={() => setMobileNavOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Main Column: Top Bar + Active Workspace */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        <TopBar
          activeView={activeView}
          breadcrumb={breadcrumb}
          uiMode={prefs.uiMode}
          onChangeUiMode={(mode) => setPrefs((p) => ({ ...p, uiMode: mode }))}
          onOpenMobileMenu={() => setMobileNavOpen(true)}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          onCreateNewPrompt={() => handleCreateNewPrompt(selectedFolderId)}
          onOpenSettings={() => setSettingsOpen(true)}
          onSwitchToEnhance={() => setActiveView('enhance')}
        />

        <main className="flex-1 min-h-0 flex overflow-hidden">
          <div key={activeView} className="flex-1 min-w-0 min-h-0 flex animate-view-in">
            {activeView === 'library' && (
              <PromptLibraryView
                uiMode={prefs.uiMode}
                prompts={prompts}
                folders={folders}
                usageCounts={usageCounts}
                isLoading={cloudSyncing}
                viewMode={prefs.libraryViewMode}
                onChangeViewMode={(mode) =>
                  setPrefs((p) => ({ ...p, libraryViewMode: mode }))
                }
                selectedFolderId={selectedFolderId}
                onlyFavorites={onlyFavorites}
                selectedTags={selectedTags}
                onToggleOnlyFavorites={() => setOnlyFavorites((v) => !v)}
                onToggleTag={handleToggleTagFilter}
                onClearFilters={() => {
                  setSelectedFolderId(null);
                  setOnlyFavorites(false);
                  setSelectedTags([]);
                }}
                onOpenEnhance={handleOpenPromptInEnhance}
                onCopyPrompt={(item) => {
                  const text = formatPromptForCopy(item, 'raw', variablesByPrompt[item.id]);
                  navigator.clipboard?.writeText(text).catch(() => {});
                  trackPromptUsage(item.id);
                  addToast('success', 'Copied to clipboard', item.title);
                }}
                onToggleFavorite={handleToggleFavorite}
                onDuplicatePrompt={(p) => clonePromptIntoLibrary(p, false)}
                onDeletePrompt={handleDeletePrompt}
                onCreateNewPrompt={handleCreateNewPrompt}
                onBrowseTemplates={() => setActiveView('templates')}
                onImportPack={handleImportPack}
                onNotify={addToast}
              />
            )}

            {activeView === 'enhance' && (
              <EnhancementWorkspace
                uiMode={prefs.uiMode}
                prompt={activePrompt}
                folders={folders}
                variableValues={activeVariables}
                recentVariableValues={recentVariableValues}
                monospace={prefs.monospaceEditor}
                webSearchEnabled={prefs.webSearchEnabled}
                kadoConfig={kadoConfig}
                hasUnsavedChanges={hasUnsavedChanges}
                pendingQuickPreset={pendingQuickPreset}
                onConsumeQuickPreset={() => setPendingQuickPreset(null)}
                onUpdatePrompt={updateActivePrompt}
                onSaveSnapshot={(label) =>
                  saveVersionSnapshotForId(activePrompt.id, label ?? 'Saved version')
                }
                onApplyEnhancedPrompt={handleApplyEnhancedPrompt}
                onSaveEnhancedAsNew={handleSaveEnhancedAsNew}
                onRestoreVersion={handleRestoreVersion}
                onToggleMonospace={() =>
                  setPrefs((p) => ({ ...p, monospaceEditor: !p.monospaceEditor }))
                }
                onToggleWebSearch={() =>
                  setPrefs((p) => ({ ...p, webSearchEnabled: !p.webSearchEnabled }))
                }
                onChangeVariable={(name, value) =>
                  setVariablesByPrompt((prev) => ({
                    ...prev,
                    [activePrompt.id]: {
                      ...(prev[activePrompt.id] ?? {}),
                      [name]: value,
                    },
                  }))
                }
                onCommitVariable={(name, value) =>
                  setRecentVariableValues((prev) => recordRecentVariableValue(prev, name, value))
                }
                onCommitAllVariables={() => {
                  const currentVars = variablesByPrompt[activePrompt.id];
                  if (currentVars) {
                    setRecentVariableValues((prev) =>
                      recordRecentVariableValuesBatch(prev, currentVars)
                    );
                  }
                }}
                onRemoveRecentVariableValue={(name, value) =>
                  setRecentVariableValues((prev) => removeRecentVariableValue(prev, name, value))
                }
                onFillVariableDefaults={() => {
                  if (activePrompt.variableDefaults) {
                    setVariablesByPrompt((prev) => ({
                      ...prev,
                      [activePrompt.id]: {
                        ...(prev[activePrompt.id] ?? {}),
                        ...activePrompt.variableDefaults,
                      },
                    }));
                  }
                }}
                onClearVariables={() =>
                  setVariablesByPrompt((prev) => ({ ...prev, [activePrompt.id]: {} }))
                }
                onSelectModelPreset={(preset) =>
                  setKadoConfig((prev) => ({ ...prev, modelPreset: preset }))
                }
                onSwitchToAdvanced={() => setPrefs((p) => ({ ...p, uiMode: 'advanced' }))}
                onOpenSettings={() => setSettingsOpen(true)}
                onTrackUsage={trackPromptUsage}
                onNotify={addToast}
              />
            )}

            {activeView === 'templates' && (
              <TemplateCatalogView
                uiMode={prefs.uiMode}
                templates={CURATED_PROMPTS}
                viewMode={prefs.libraryViewMode}
                onChangeViewMode={(mode) =>
                  setPrefs((p) => ({ ...p, libraryViewMode: mode }))
                }
                onOpenAndEnhance={(item) => clonePromptIntoLibrary(item, true)}
                onCloneToLibrary={(item) => clonePromptIntoLibrary(item, false)}
                onCopyTemplate={(item) => {
                  const text = formatPromptForCopy(item, 'raw');
                  navigator.clipboard?.writeText(text).catch(() => {});
                  addToast('success', 'Copied to clipboard', item.title);
                }}
              />
            )}
          </div>
        </main>
      </div>

      {/* Model & AI Settings Modal */}
      <KadoSettingsModal
        isOpen={settingsOpen}
        config={kadoConfig}
        hasServerKadoKey={hasServerKadoKey}
        onSave={(next) => {
          setKadoConfig(next);
          addToast('success', 'Settings saved');
        }}
        onClose={() => setSettingsOpen(false)}
      />

      {/* Quick Search / Command Palette (Cmd/Ctrl + K) */}
      <CommandPalette
        isOpen={commandPaletteOpen}
        uiMode={prefs.uiMode}
        onClose={() => setCommandPaletteOpen(false)}
        prompts={prompts}
        templates={CURATED_PROMPTS}
        theme={prefs.theme}
        onSelectPrompt={handleOpenPromptInEnhance}
        onOpenTemplate={(tpl) => clonePromptIntoLibrary(tpl, true)}
        onCreateNewPrompt={() => handleCreateNewPrompt(selectedFolderId)}
        onSwitchView={(v) => setActiveView(v)}
        onToggleTheme={() =>
          setPrefs((p) => ({ ...p, theme: p.theme === 'dark' ? 'light' : 'dark' }))
        }
        onToggleUiMode={() =>
          setPrefs((p) => ({ ...p, uiMode: p.uiMode === 'simple' ? 'advanced' : 'simple' }))
        }
        onOpenSettings={() => setSettingsOpen(true)}
        onQuickEnhance={(preset) => {
          setActiveView('enhance');
          setPendingQuickPreset(preset);
        }}
      />

      {/* Toast Notifications */}
      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
