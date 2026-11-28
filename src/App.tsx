import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Menu, SlidersHorizontal, X } from 'lucide-react';
import type {
  ActiveView,
  AIConfig,
  CritiqueScorecard,
  FolderItem,
  ImprovementAction,
  InspectorTab,
  PendingImprovement,
  PromptCategory,
  PromptItem,
  PromptVersion,
  ToastMessage,
  TonePreset,
} from './types/prompt';
import { CURATED_PROMPTS, createInitialVaultPrompts } from './data/curatedPrompts';
import {
  extractPromptVariables,
  formatPromptForCopy,
} from './utils/templateEngine';
import { lintPrompt } from './utils/linter';
import {
  DEFAULT_FOLDERS,
  loadAIConfig,
  loadFolders,
  loadPreferences,
  loadRecentVariableValues,
  loadVaultPrompts,
  recordRecentVariableValue,
  recordRecentVariableValuesBatch,
  removeRecentVariableValue,
  saveAIConfig,
  saveFolders,
  savePreferences,
  saveRecentVariableValues,
  saveVaultPrompts,
  type RecentVariableValuesMap,
  type UserPreferences,
} from './utils/storage';
import {
  fetchServerHealth,
  requestPromptCritique,
  requestPromptImprovement,
} from './services/aiClient';
import { useFirebase } from './contexts/FirebaseContext';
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
import { StudioEditor } from './components/StudioEditor';
import { RightInspector } from './components/RightInspector';
import { PromptLibrary } from './components/PromptLibrary';
import { VaultView } from './components/VaultView';
import { PlaygroundView } from './components/PlaygroundView';
import { ApiSettingsModal } from './components/ApiSettingsModal';
import { CommandPalette } from './components/CommandPalette';
import { ToastContainer } from './components/ToastContainer';

const ACTION_LABELS: Record<ImprovementAction, string> = {
  enhance: 'Enhanced & Optimized',
  system_prompt: 'Converted to System Prompt',
  shorten: 'Shortened & Compressed',
  make_specific: 'Made Specific',
  few_shot: 'Added Few-Shot Examples',
  chain_of_thought: 'Added Chain-of-Thought',
  structure_xml: 'Structured as XML',
  structure_markdown: 'Structured as Markdown',
  adjust_tone: 'Adjusted Tone',
  custom: 'Custom Refinement',
  auto_fix: 'Auto-Fixed from Critique',
};

export default function App() {
  const [prefs, setPrefs] = useState<UserPreferences>(() => loadPreferences());
  const [prompts, setPrompts] = useState<PromptItem[]>(() =>
    loadVaultPrompts(createInitialVaultPrompts())
  );
  const [folders, setFolders] = useState<FolderItem[]>(() => loadFolders());
  const [aiConfig, setAiConfig] = useState<AIConfig>(() => loadAIConfig());
  const [hasDefaultGeminiKey, setHasDefaultGeminiKey] = useState<boolean>(true);

  const [activeView, setActiveView] = useState<ActiveView>('studio');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('improve');
  const [selectedVaultFolderId, setSelectedVaultFolderId] = useState<string | null>(null);
  const [selectedLibraryCategory, setSelectedLibraryCategory] = useState<PromptCategory | 'All'>('All');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const libraryCategoryCounts = useMemo(() => {
    const counts = new Map<PromptCategory, number>();
    for (const p of CURATED_PROMPTS) {
      counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
    }
    return counts;
  }, []);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);

  const [apiSettingsOpen, setApiSettingsOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);

  const [activePromptId, setActivePromptId] = useState<string>(() => {
    const initial = loadVaultPrompts(createInitialVaultPrompts());
    const storedActive = loadPreferences().activePromptId;
    if (storedActive && initial.some((p) => p.id === storedActive)) {
      return storedActive;
    }
    return initial[0]?.id ?? '';
  });

  // Variable values keyed by promptId -> variableName -> string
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

  // Recent values history keyed by variableName -> last 3 distinct values
  const [recentVariableValues, setRecentVariableValues] = useState<RecentVariableValuesMap>(
    () => loadRecentVariableValues()
  );

  // AI improvement & critique state
  const [isImproving, setIsImproving] = useState(false);
  const [activeImproveAction, setActiveImproveAction] = useState<ImprovementAction | null>(null);
  const [pendingImprovement, setPendingImprovement] = useState<PendingImprovement | null>(null);
  const [isCritiquing, setIsCritiquing] = useState(false);
  const [critiqueByPrompt, setCritiqueByPrompt] = useState<Record<string, CritiqueScorecard>>({});
  const [aiError, setAiError] = useState<string | null>(null);
  const [versionCompare, setVersionCompare] = useState<{
    base: PromptVersion;
    target: PromptVersion;
  } | null>(null);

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

  // Persist to localStorage ONLY in guest/local mode so signed-in users' private prompts stay isolated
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
    saveAIConfig(aiConfig);
  }, [aiConfig]);

  useEffect(() => {
    savePreferences({ ...prefs, activePromptId });
  }, [prefs, activePromptId]);

  // Subscribe to per-user private Firestore workspace when authenticated via Google OAuth
  useEffect(() => {
    if (!authReady) return;

    // Clear any in-flight debounce timers from previous session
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
        setSelectedVaultFolderId(null);
        setPendingImprovement(null);
        setVersionCompare(null);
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
            if (!cancelled) {
              setFolders(cloudFolders);
            }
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
          addToast(
            'error',
            'Cloud sync error',
            'Could not initialize your private cloud vault.'
          );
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
    } catch {
      addToast('error', 'Google sign-in failed', 'Please allow the sign-in popup and try again.');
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

  useEffect(() => {
    saveRecentVariableValues(recentVariableValues);
  }, [recentVariableValues]);

  // Check backend health once on mount
  useEffect(() => {
    fetchServerHealth()
      .then((h) => setHasDefaultGeminiKey(h.hasDefaultGeminiKey))
      .catch(() => {});
  }, []);

  // Ensure activePrompt always resolves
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

  const detectedVariables = useMemo(
    () =>
      extractPromptVariables(
        activePrompt.systemPrompt,
        activePrompt.userPrompt,
        activePrompt.isSplitMode
      ),
    [activePrompt.systemPrompt, activePrompt.userPrompt, activePrompt.isSplitMode]
  );

  const linterIssues = useMemo(
    () =>
      lintPrompt(
        activePrompt.systemPrompt,
        activePrompt.userPrompt,
        activePrompt.isSplitMode,
        activeVariables
      ),
    [
      activePrompt.systemPrompt,
      activePrompt.userPrompt,
      activePrompt.isSplitMode,
      activeVariables,
    ]
  );

  const hasUnsavedChanges = useMemo(() => {
    const latest = activePrompt.versions[activePrompt.versions.length - 1];
    if (!latest) return Boolean(activePrompt.userPrompt.trim() || activePrompt.systemPrompt.trim());
    return (
      latest.userPrompt !== activePrompt.userPrompt ||
      latest.systemPrompt !== activePrompt.systemPrompt ||
      latest.isSplitMode !== activePrompt.isSplitMode
    );
  }, [activePrompt]);

  const updateActivePrompt = useCallback(
    (patch: Partial<PromptItem>) => {
      const current = promptsRef.current.find((p) => p.id === activePrompt.id);
      if (!current) return;
      const now = new Date().toISOString();
      const updatedDoc: PromptItem = { ...current, ...patch, updatedAt: now };
      promptsRef.current = promptsRef.current.map((p) =>
        p.id === updatedDoc.id ? updatedDoc : p
      );
      setPrompts((prev) =>
        prev.map((p) => (p.id === updatedDoc.id ? updatedDoc : p))
      );
      if (authUser) {
        scheduleCloudPromptUpdate(updatedDoc);
      }
    },
    [activePrompt.id, authUser, scheduleCloudPromptUpdate]
  );

  const handleSaveSnapshot = useCallback(
    (label = 'Manual save') => {
      const current = promptsRef.current.find((p) => p.id === activePrompt.id);
      if (!current) return;
      const now = new Date().toISOString();
      const nextNum =
        (current.versions[current.versions.length - 1]?.versionNumber ?? 0) + 1;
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
        versions: [...current.versions, snapshot],
      };
      promptsRef.current = promptsRef.current.map((p) =>
        p.id === updatedDoc.id ? updatedDoc : p
      );
      setPrompts((prev) =>
        prev.map((p) => (p.id === updatedDoc.id ? updatedDoc : p))
      );
      if (authUser) {
        const pendingTimer = pendingCloudTimersRef.current.get(activePrompt.id);
        if (pendingTimer) {
          clearTimeout(pendingTimer);
          pendingCloudTimersRef.current.delete(activePrompt.id);
        }
        void updatePromptInCloud(authUser.uid, updatedDoc).catch(() => {
          addToast('error', 'Snapshot sync failed', 'Could not persist snapshot to cloud.');
        });
      }
      addToast('success', 'Snapshot saved', `Recorded in Version History (${label}).`);
    },
    [activePrompt.id, authUser, addToast]
  );

  // Global keyboard shortcuts: Cmd/Ctrl+K and Cmd/Ctrl+S
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (activeView === 'studio') {
          handleSaveSnapshot('Keyboard save (⌘S)');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeView, handleSaveSnapshot]);

  const handleCreateNewPrompt = useCallback(
    (folderId: string | null = null) => {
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
      setPendingImprovement(null);
      setVersionCompare(null);
      setActiveView('studio');
      if (authUser) {
        void createPromptInCloud(authUser.uid, created).catch(() => {
          addToast('error', 'Cloud save failed', 'Could not create prompt in your cloud vault.');
        });
      }
      addToast('info', 'Created new prompt');
    },
    [authUser, addToast]
  );

  const clonePromptIntoVault = useCallback(
    (source: PromptItem, openImmediately: boolean) => {
      const now = new Date().toISOString();
      const id = `vault-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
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
            label: source.isCurated ? 'Cloned from Library' : 'Duplicated',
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
        setPendingImprovement(null);
        setVersionCompare(null);
        setActiveView('studio');
      }
      if (authUser) {
        void createPromptInCloud(authUser.uid, cloned).catch(() => {
          addToast('error', 'Cloud save failed', 'Could not sync cloned prompt.');
        });
      }
      addToast(
        'success',
        openImmediately ? 'Opened in Studio' : 'Cloned to Vault',
        cloned.title
      );
    },
    [authUser, addToast]
  );

  const handleRunImprovement = useCallback(
    async (
      action: ImprovementAction,
      options?: {
        tone?: TonePreset;
        customInstruction?: string;
        critiqueContext?: string;
        targetField?: 'user' | 'system';
        overrideSourceText?: string;
      }
    ) => {
      setAiError(null);
      setActiveView('studio');
      setVersionCompare(null);

      const targetField: 'user' | 'system' =
        options?.targetField ?? (activePrompt.isSplitMode && action === 'system_prompt' ? 'system' : 'user');

      const sourceSystem =
        targetField === 'system' && options?.overrideSourceText !== undefined
          ? options.overrideSourceText
          : activePrompt.systemPrompt;
      const sourceUser =
        targetField === 'user' && options?.overrideSourceText !== undefined
          ? options.overrideSourceText
          : activePrompt.userPrompt;

      const textToCheck = targetField === 'system' ? sourceSystem : sourceUser || sourceSystem;
      if (!textToCheck.trim()) {
        setAiError('Write a prompt in the editor before running an AI transformation.');
        return;
      }

      setIsImproving(true);
      setActiveImproveAction(action);

      try {
        const res = await requestPromptImprovement({
          action,
          systemPrompt: sourceSystem,
          userPrompt: sourceUser,
          isSplitMode: activePrompt.isSplitMode,
          targetField,
          tone: options?.tone,
          customInstruction: options?.customInstruction,
          critiqueContext: options?.critiqueContext,
          config: aiConfig,
        });

        const label =
          action === 'adjust_tone' && options?.tone
            ? `Tone: ${options.tone}`
            : action === 'custom' && options?.customInstruction
              ? `Custom: ${options.customInstruction.slice(0, 32)}`
              : ACTION_LABELS[action];

        const becomesSplitSystem = action === 'system_prompt' && !activePrompt.isSplitMode;

        setPendingImprovement({
          action,
          actionLabel: label,
          originalSystem: activePrompt.systemPrompt,
          originalUser: activePrompt.userPrompt,
          improvedSystem:
            targetField === 'system'
              ? res.output
              : becomesSplitSystem
                ? res.output
                : activePrompt.systemPrompt,
          improvedUser:
            targetField === 'system'
              ? activePrompt.userPrompt
              : res.output,
          isSplitMode: activePrompt.isSplitMode,
          targetField: targetField === 'system' ? 'system' : 'user',
          latencyMs: res.latencyMs,
          model: res.model,
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Prompt improvement failed.';
        setAiError(msg);
        addToast('error', 'AI Improvement failed', msg);
      } finally {
        setIsImproving(false);
        setActiveImproveAction(null);
      }
    },
    [activePrompt, aiConfig, addToast]
  );

  const handleRunCritique = useCallback(async () => {
    setAiError(null);
    setActiveView('studio');
    setInspectorTab('critique');

    if (!activePrompt.userPrompt.trim() && !activePrompt.systemPrompt.trim()) {
      setAiError('Write a prompt before running Critique & Score.');
      return;
    }

    setIsCritiquing(true);
    try {
      const res = await requestPromptCritique({
        systemPrompt: activePrompt.systemPrompt,
        userPrompt: activePrompt.userPrompt,
        isSplitMode: activePrompt.isSplitMode,
        config: aiConfig,
      });
      setCritiqueByPrompt((prev) => ({
        ...prev,
        [activePrompt.id]: res.scorecard,
      }));
      addToast(
        'success',
        `Scorecard ready · ${res.scorecard.overallScore.toFixed(1)}/10`,
        `Evaluated with ${res.model}`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Critique failed.';
      setAiError(msg);
      addToast('error', 'Critique failed', msg);
    } finally {
      setIsCritiquing(false);
    }
  }, [activePrompt, aiConfig, addToast]);

  const handleAutoFixFromCritique = useCallback(() => {
    const scorecard = critiqueByPrompt[activePrompt.id];
    const contextLines = scorecard
      ? [
          `Overall score: ${scorecard.overallScore}/10`,
          `Summary: ${scorecard.summary}`,
          ...scorecard.recommendations.map((r, i) => `${i + 1}. ${r}`),
        ].join('\n')
      : 'Fix clarity, specificity, constraints, and output format issues.';
    handleRunImprovement('auto_fix', {
      critiqueContext: contextLines,
      targetField: 'user',
    });
  }, [activePrompt.id, critiqueByPrompt, handleRunImprovement]);

  const handleAcceptImprovement = useCallback(() => {
    if (!pendingImprovement) return;
    const current = promptsRef.current.find((p) => p.id === activePrompt.id);
    if (!current) return;

    const now = new Date().toISOString();
    const isConvertingToSystem =
      pendingImprovement.action === 'system_prompt' && !current.isSplitMode;

    const versions = [...current.versions];
    const latest = versions[versions.length - 1];

    // Snapshot previous state if it differs from latest saved snapshot
    if (
      !latest ||
      latest.userPrompt !== current.userPrompt ||
      latest.systemPrompt !== current.systemPrompt
    ) {
      const preNum = (latest?.versionNumber ?? 0) + 1;
      versions.push({
        id: `v${preNum}-pre-${Date.now()}`,
        versionNumber: preNum,
        label: 'Pre-AI backup',
        createdAt: now,
        isSplitMode: current.isSplitMode,
        systemPrompt: current.systemPrompt,
        userPrompt: current.userPrompt,
      });
    }

    const nextSystem = isConvertingToSystem
      ? pendingImprovement.improvedUser
      : pendingImprovement.improvedSystem;
    const nextUser = isConvertingToSystem
      ? current.userPrompt
      : pendingImprovement.improvedUser;
    const nextSplit = isConvertingToSystem ? true : current.isSplitMode;

    const postNum = (versions[versions.length - 1]?.versionNumber ?? 0) + 1;
    versions.push({
      id: `v${postNum}-ai-${Date.now()}`,
      versionNumber: postNum,
      label: `${pendingImprovement.actionLabel} via AI`,
      createdAt: now,
      isSplitMode: nextSplit,
      systemPrompt: nextSystem,
      userPrompt: nextUser,
    });

    const updatedDoc: PromptItem = {
      ...current,
      isSplitMode: nextSplit,
      type: isConvertingToSystem ? 'system' : current.type,
      systemPrompt: nextSystem,
      userPrompt: nextUser,
      versions,
      updatedAt: now,
    };

    promptsRef.current = promptsRef.current.map((p) =>
      p.id === updatedDoc.id ? updatedDoc : p
    );
    setPrompts((prev) =>
      prev.map((p) => (p.id === updatedDoc.id ? updatedDoc : p))
    );

    if (authUser) {
      void updatePromptInCloud(authUser.uid, updatedDoc).catch(() => {
        addToast('error', 'Cloud sync failed', 'Improvement applied locally only.');
      });
    }

    setPendingImprovement(null);
    addToast('success', 'Improvement applied', 'Previous version archived in Version History.');
  }, [pendingImprovement, activePrompt.id, authUser, addToast]);

  const handleSaveImprovementAsVariation = useCallback(() => {
    if (!pendingImprovement) return;
    const now = new Date().toISOString();
    const id = `var-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const variation: PromptItem = {
      ...activePrompt,
      id,
      title: `${activePrompt.title || 'Untitled'} (${pendingImprovement.actionLabel})`,
      systemPrompt: pendingImprovement.improvedSystem,
      userPrompt: pendingImprovement.improvedUser,
      createdAt: now,
      updatedAt: now,
      versions: [
        {
          id: `v1-${id}`,
          versionNumber: 1,
          label: `Variation · ${pendingImprovement.actionLabel}`,
          createdAt: now,
          isSplitMode: activePrompt.isSplitMode,
          systemPrompt: pendingImprovement.improvedSystem,
          userPrompt: pendingImprovement.improvedUser,
        },
      ],
    };
    setPrompts((prev) => [variation, ...prev]);
    setActivePromptId(id);
    setPendingImprovement(null);
    if (authUser) {
      void createPromptInCloud(authUser.uid, variation).catch(() => {
        addToast('error', 'Cloud sync failed', 'Could not save variation to cloud.');
      });
    }
    addToast('success', 'Saved as new variation', variation.title);
  }, [pendingImprovement, activePrompt, authUser, addToast]);

  const handleIterateImprovement = useCallback(() => {
    if (!pendingImprovement) return;
    const currentImproved =
      pendingImprovement.targetField === 'system'
        ? pendingImprovement.improvedSystem
        : pendingImprovement.improvedUser;
    handleRunImprovement('enhance', {
      targetField: pendingImprovement.targetField === 'system' ? 'system' : 'user',
      overrideSourceText: currentImproved,
    });
  }, [pendingImprovement, handleRunImprovement]);

  const handleRestoreVersion = useCallback(
    (ver: PromptVersion) => {
      const current = promptsRef.current.find((p) => p.id === activePrompt.id);
      if (!current) return;
      const now = new Date().toISOString();
      const nextNum =
        (current.versions[current.versions.length - 1]?.versionNumber ?? 0) + 1;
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
        versions: [...current.versions, restoredSnap],
        updatedAt: now,
      };
      promptsRef.current = promptsRef.current.map((p) =>
        p.id === updatedDoc.id ? updatedDoc : p
      );
      setPrompts((prev) =>
        prev.map((p) => (p.id === updatedDoc.id ? updatedDoc : p))
      );
      if (authUser) {
        void updatePromptInCloud(authUser.uid, updatedDoc).catch(() => {
          addToast('error', 'Cloud sync failed', 'Restored version could not be synced.');
        });
      }
      setVersionCompare(null);
      addToast('success', `Restored v${ver.versionNumber}`, ver.label);
    },
    [activePrompt.id, authUser, addToast]
  );

  const handleChangeVariable = useCallback(
    (name: string, value: string) => {
      setVariablesByPrompt((prev) => ({
        ...prev,
        [activePrompt.id]: {
          ...(prev[activePrompt.id] ?? {}),
          [name]: value,
        },
      }));
    },
    [activePrompt.id]
  );

  const handleCommitVariable = useCallback((name: string, value: string) => {
    setRecentVariableValues((prev) => recordRecentVariableValue(prev, name, value));
  }, []);

  const handleCommitActiveVariables = useCallback(() => {
    const currentVars = variablesByPrompt[activePrompt.id];
    if (!currentVars) return;
    setRecentVariableValues((prev) => recordRecentVariableValuesBatch(prev, currentVars));
  }, [variablesByPrompt, activePrompt.id]);

  const handleRemoveRecentVariableValue = useCallback((name: string, value: string) => {
    setRecentVariableValues((prev) => removeRecentVariableValue(prev, name, value));
  }, []);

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
      if (selectedVaultFolderId === id) setSelectedVaultFolderId(null);
      if (authUser) {
        void deleteFolderInCloud(authUser.uid, id, affectedIds).catch(() => {
          addToast('error', 'Cloud sync failed', 'Could not delete folder in cloud.');
        });
      }
      addToast('info', 'Folder deleted', 'Prompts inside were moved to Unfiled.');
    },
    [selectedVaultFolderId, authUser, addToast]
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

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden studio-shell text-zinc-900 dark:text-zinc-100">
      {/* Mobile Top Bar (<= md) */}
      <div className="md:hidden h-12 px-3 border-b border-zinc-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-[#0A0A0F]/95 backdrop-blur-md flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          aria-label="Open navigation menu"
          className="p-2 rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.07] transition-colors"
        >
          <Menu className="w-4 h-4" />
        </button>
        <span className="text-[13.5px] font-semibold tracking-[-0.015em]">Prompt Studio</span>
        {activeView === 'studio' ? (
          <button
            type="button"
            onClick={() => setMobileInspectorOpen(true)}
            aria-label="Open prompt inspector"
            className="p-2 rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.07] transition-colors"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
        ) : (
          <div className="w-8" />
        )}
      </div>

      {/* Main 3-Pane Workspace */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Desktop Sidebar */}
        <div className="hidden md:flex">
          <Sidebar
            activeView={activeView}
            onSelectView={(v) => {
              if (v === 'library') {
                setSelectedLibraryCategory('All');
              }
              setActiveView(v);
              setPendingImprovement(null);
              setVersionCompare(null);
            }}
            collapsed={prefs.sidebarCollapsed}
            onToggleCollapsed={() =>
              setPrefs((p) => ({ ...p, sidebarCollapsed: !p.sidebarCollapsed }))
            }
            prompts={prompts}
            libraryCount={CURATED_PROMPTS.length}
            categoryCounts={libraryCategoryCounts}
            activePromptId={activePrompt.id}
            selectedLibraryCategory={selectedLibraryCategory}
            onSelectPrompt={(p) => {
              setActivePromptId(p.id);
              setPendingImprovement(null);
              setVersionCompare(null);
              setActiveView('studio');
            }}
            onSelectCategory={(category) => {
              setSelectedLibraryCategory(category);
              setActiveView('library');
            }}
            onCreateNewPrompt={() => handleCreateNewPrompt(null)}
            onOpenCommandPalette={() => setCommandPaletteOpen(true)}
            onOpenApiSettings={() => setApiSettingsOpen(true)}
            theme={prefs.theme}
            onToggleTheme={() =>
              setPrefs((p) => ({ ...p, theme: p.theme === 'dark' ? 'light' : 'dark' }))
            }
            aiConfig={aiConfig}
            hasDefaultGeminiKey={hasDefaultGeminiKey}
            authUser={authUser}
            authReady={authReady}
            authBusy={authBusy}
            cloudSyncing={cloudSyncing}
            onSignInWithGoogle={handleGoogleSignIn}
            onSignOut={handleSignOut}
          />
        </div>

        {/* Mobile Sidebar Drawer */}
        {mobileNavOpen && (
          <div
            className="md:hidden fixed inset-0 z-40 flex bg-black/70 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          >
            <div className="flex h-full" onClick={(e) => e.stopPropagation()}>
              <Sidebar
                activeView={activeView}
                onSelectView={(v) => {
                  if (v === 'library') {
                    setSelectedLibraryCategory('All');
                  }
                  setActiveView(v);
                  setMobileNavOpen(false);
                }}
                collapsed={false}
                onToggleCollapsed={() => setMobileNavOpen(false)}
                prompts={prompts}
                libraryCount={CURATED_PROMPTS.length}
                categoryCounts={libraryCategoryCounts}
                activePromptId={activePrompt.id}
                selectedLibraryCategory={selectedLibraryCategory}
                onSelectPrompt={(p) => {
                  setActivePromptId(p.id);
                  setActiveView('studio');
                  setMobileNavOpen(false);
                }}
                onSelectCategory={(category) => {
                  setSelectedLibraryCategory(category);
                  setActiveView('library');
                  setMobileNavOpen(false);
                }}
                onCreateNewPrompt={() => {
                  handleCreateNewPrompt(null);
                  setMobileNavOpen(false);
                }}
                onOpenCommandPalette={() => {
                  setMobileNavOpen(false);
                  setCommandPaletteOpen(true);
                }}
                onOpenApiSettings={() => {
                  setMobileNavOpen(false);
                  setApiSettingsOpen(true);
                }}
                theme={prefs.theme}
                onToggleTheme={() =>
                  setPrefs((p) => ({ ...p, theme: p.theme === 'dark' ? 'light' : 'dark' }))
                }
                aiConfig={aiConfig}
                hasDefaultGeminiKey={hasDefaultGeminiKey}
                authUser={authUser}
                authReady={authReady}
                authBusy={authBusy}
                cloudSyncing={cloudSyncing}
                onSignInWithGoogle={() => {
                  setMobileNavOpen(false);
                  void handleGoogleSignIn();
                }}
                onSignOut={() => {
                  setMobileNavOpen(false);
                  void handleSignOut();
                }}
              />
            </div>
          </div>
        )}

        {/* Floating Obsidian / Alabaster Main Stage with Tactile Hover Scale & Transitions */}
        <main className="flex-1 min-w-0 min-h-0 flex overflow-hidden md:my-2.5 md:mr-2.5 md:rounded-2xl md:border md:border-zinc-200/90 md:dark:border-white/[0.08] stage-frame bg-white dark:bg-[#0A0A0E]">
          <div key={activeView} className="flex-1 min-w-0 min-h-0 flex animate-stage-enter">
          {activeView === 'studio' && (
            <>
              <div className="flex-1 min-w-0 min-h-0">
                <StudioEditor
                  prompt={activePrompt}
                  folders={folders}
                  variableValues={activeVariables}
                  linterIssues={linterIssues}
                  monospace={prefs.monospaceEditor}
                  hasUnsavedChanges={hasUnsavedChanges}
                  pendingImprovement={pendingImprovement}
                  versionCompare={versionCompare}
                  isIteratingImprovement={isImproving}
                  onUpdatePrompt={updateActivePrompt}
                  onSaveSnapshot={() => handleSaveSnapshot('Manual save')}
                  onToggleMonospace={() =>
                    setPrefs((p) => ({ ...p, monospaceEditor: !p.monospaceEditor }))
                  }
                  onCopySuccess={(label) => {
                    handleCommitActiveVariables();
                    addToast('success', label);
                  }}
                  onOpenInPlayground={() => setActiveView('playground')}
                  onSelectInspectorTab={(tab) => {
                    setInspectorTab(tab);
                    if (window.innerWidth < 1024) setMobileInspectorOpen(true);
                  }}
                  onAcceptImprovement={handleAcceptImprovement}
                  onSaveImprovementAsVariation={handleSaveImprovementAsVariation}
                  onIterateImprovement={handleIterateImprovement}
                  onDiscardImprovement={() => setPendingImprovement(null)}
                  onCloseVersionCompare={() => setVersionCompare(null)}
                  onRestoreComparedVersion={handleRestoreVersion}
                />
              </div>

              {/* Desktop Right Inspector */}
              <div className="hidden lg:flex">
                <RightInspector
                  activeTab={inspectorTab}
                  onSelectTab={setInspectorTab}
                  prompt={activePrompt}
                  detectedVariables={detectedVariables}
                  variableValues={activeVariables}
                  recentVariableValues={recentVariableValues}
                  onChangeVariable={handleChangeVariable}
                  onCommitVariable={handleCommitVariable}
                  onRemoveRecentVariableValue={handleRemoveRecentVariableValue}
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
                  onCopyCompiled={() => {
                    handleCommitActiveVariables();
                    const text = formatPromptForCopy(activePrompt, 'raw', activeVariables);
                    navigator.clipboard?.writeText(text).catch(() => {});
                    addToast('success', 'Compiled prompt copied');
                  }}
                  linterIssues={linterIssues}
                  critique={critiqueByPrompt[activePrompt.id] ?? null}
                  isImproving={isImproving}
                  activeImproveAction={activeImproveAction}
                  isCritiquing={isCritiquing}
                  aiError={aiError}
                  onRunImprovement={handleRunImprovement}
                  onRunCritique={handleRunCritique}
                  onAutoFixFromCritique={handleAutoFixFromCritique}
                  onRestoreVersion={handleRestoreVersion}
                  onCompareVersions={(base, target) => setVersionCompare({ base, target })}
                />
              </div>

              {/* Mobile / Tablet Inspector Slide-Over */}
              {mobileInspectorOpen && (
                <div
                  className="lg:hidden fixed inset-0 z-40 flex justify-end bg-black/60"
                  onClick={() => setMobileInspectorOpen(false)}
                >
                  <div
                    className="relative flex h-full max-w-[90vw]"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => setMobileInspectorOpen(false)}
                      aria-label="Close inspector drawer"
                      className="absolute -left-10 top-3 p-2 rounded-md bg-zinc-900 text-zinc-200 border border-zinc-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                    <RightInspector
                      activeTab={inspectorTab}
                      onSelectTab={setInspectorTab}
                      prompt={activePrompt}
                      detectedVariables={detectedVariables}
                      variableValues={activeVariables}
                      recentVariableValues={recentVariableValues}
                      onChangeVariable={handleChangeVariable}
                      onCommitVariable={handleCommitVariable}
                      onRemoveRecentVariableValue={handleRemoveRecentVariableValue}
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
                      onCopyCompiled={() => {
                        handleCommitActiveVariables();
                        const text = formatPromptForCopy(activePrompt, 'raw', activeVariables);
                        navigator.clipboard?.writeText(text).catch(() => {});
                        addToast('success', 'Compiled prompt copied');
                      }}
                      linterIssues={linterIssues}
                      critique={critiqueByPrompt[activePrompt.id] ?? null}
                      isImproving={isImproving}
                      activeImproveAction={activeImproveAction}
                      isCritiquing={isCritiquing}
                      aiError={aiError}
                      onRunImprovement={(action, opts) => {
                        setMobileInspectorOpen(false);
                        handleRunImprovement(action, opts);
                      }}
                      onRunCritique={handleRunCritique}
                      onAutoFixFromCritique={() => {
                        setMobileInspectorOpen(false);
                        handleAutoFixFromCritique();
                      }}
                      onRestoreVersion={handleRestoreVersion}
                      onCompareVersions={(base, target) => {
                        setMobileInspectorOpen(false);
                        setVersionCompare({ base, target });
                      }}
                    />
                  </div>
                </div>
              )}
            </>
          )}

          {activeView === 'library' && (
            <PromptLibrary
              curatedPrompts={CURATED_PROMPTS}
              selectedCategory={selectedLibraryCategory}
              onSelectCategory={setSelectedLibraryCategory}
              onOpenInStudio={(item) => clonePromptIntoVault(item, true)}
              onCloneToVault={(item) => clonePromptIntoVault(item, false)}
              onCopyPrompt={(item) => {
                const text = formatPromptForCopy(item, 'raw');
                navigator.clipboard?.writeText(text).catch(() => {});
                addToast('success', 'Copied prompt', item.title);
              }}
            />
          )}

          {activeView === 'vault' && (
            <VaultView
              prompts={prompts}
              folders={folders}
              selectedFolderId={selectedVaultFolderId}
              onSelectFolder={setSelectedVaultFolderId}
              onOpenPrompt={(p) => {
                setActivePromptId(p.id);
                setPendingImprovement(null);
                setVersionCompare(null);
                setActiveView('studio');
              }}
              onCreateNewPrompt={handleCreateNewPrompt}
              onDuplicatePrompt={(p) => clonePromptIntoVault(p, false)}
              onDeletePrompt={handleDeletePrompt}
              onToggleFavorite={(id) => {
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
                setPrompts((prev) =>
                  prev.map((p) => (p.id === updatedDoc.id ? updatedDoc : p))
                );
                if (authUser) {
                  void updatePromptInCloud(authUser.uid, updatedDoc).catch(() => {
                    addToast('error', 'Cloud sync failed', 'Could not update pin state.');
                  });
                }
              }}
              onCreateFolder={handleCreateFolder}
              onDeleteFolder={handleDeleteFolder}
              onImportPack={handleImportPack}
              onNotify={addToast}
            />
          )}

          {activeView === 'playground' && (
            <PlaygroundView
              activePrompt={activePrompt}
              allPrompts={prompts}
              variableValues={activeVariables}
              recentVariableValues={recentVariableValues}
              onChangeVariable={handleChangeVariable}
              onCommitVariable={handleCommitVariable}
              onCommitAllVariables={handleCommitActiveVariables}
              onRemoveRecentVariableValue={handleRemoveRecentVariableValue}
              aiConfig={aiConfig}
              onOpenApiSettings={() => setApiSettingsOpen(true)}
              onCopySuccess={(label) => addToast('success', label)}
            />
          )}
          </div>
        </main>
      </div>

      {/* Modals & Notifications */}
      <ApiSettingsModal
        isOpen={apiSettingsOpen}
        config={aiConfig}
        hasDefaultGeminiKey={hasDefaultGeminiKey}
        onSave={(nextConfig) => {
          setAiConfig(nextConfig);
          addToast('success', 'API settings saved', `Active model: ${nextConfig.model}`);
        }}
        onClose={() => setApiSettingsOpen(false)}
      />

      <CommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        vaultPrompts={prompts}
        curatedPrompts={CURATED_PROMPTS}
        theme={prefs.theme}
        onSelectVaultPrompt={(p) => {
          setActivePromptId(p.id);
          setActiveView('studio');
        }}
        onOpenCuratedPrompt={(item) => clonePromptIntoVault(item, true)}
        onCreateNewPrompt={() => handleCreateNewPrompt(null)}
        onSwitchView={(v) => setActiveView(v)}
        onToggleTheme={() =>
          setPrefs((p) => ({ ...p, theme: p.theme === 'dark' ? 'light' : 'dark' }))
        }
        onOpenApiSettings={() => setApiSettingsOpen(true)}
        onTriggerImproveAction={(action) => handleRunImprovement(action)}
        onTriggerCritique={handleRunCritique}
      />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
