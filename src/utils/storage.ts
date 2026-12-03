import type {
  FolderItem,
  KadoConfig,
  LibraryViewMode,
  PromptItem,
  PromptVersion,
  UiMode,
  VaultExportPack,
} from '../types/prompt';
import { normalizePromptCategory } from '../types/prompt';

export const STORAGE_KEYS = {
  PROMPTS: 'prompt_studio_vault_prompts_v1',
  FOLDERS: 'prompt_studio_vault_folders_v1',
  LEGACY_AI_CONFIG: 'prompt_studio_ai_config_v1',
  KADO_CONFIG: 'prompt_studio_kado_config_v1',
  KADO_SAFETY_ID: 'prompt_studio_kado_safety_id_v1',
  PREFS: 'prompt_studio_prefs_v1',
  RECENT_VAR_VALUES: 'prompt_studio_recent_var_values_v1',
  USAGE_COUNTS: 'prompt_studio_usage_counts_v1',
} as const;

export const MAX_RECENT_VAR_VALUES = 3;

export interface UserPreferences {
  theme: 'dark' | 'light';
  uiMode: UiMode;
  monospaceEditor: boolean;
  sidebarCollapsed: boolean;
  activePromptId: string | null;
  libraryViewMode: LibraryViewMode;
  webSearchEnabled: boolean;
}

export const DEFAULT_KADO_CONFIG: KadoConfig = {
  modelPreset: 'kado',
  customModel: '',
  temperature: 0.4,
  maxTokens: 2048,
  autoOverflowFallback: true,
};

export const DEFAULT_PREFS: UserPreferences = {
  theme: 'light',
  uiMode: 'simple',
  monospaceEditor: false,
  sidebarCollapsed: false,
  activePromptId: null,
  libraryViewMode: 'grid',
  webSearchEnabled: true,
};

export const DEFAULT_FOLDERS: FolderItem[] = [
  { id: 'folder-engineering', name: 'Engineering', createdAt: '2026-11-01T10:00:00.000Z' },
  { id: 'folder-writing', name: 'Content & Strategy', createdAt: '2026-11-01T10:05:00.000Z' },
  { id: 'folder-agents', name: 'System Personas', createdAt: '2026-11-01T10:10:00.000Z' },
];

export function safeJsonParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * Normalizes a prompt record from legacy or imported storage so no user data is ever lost.
 */
function normalizePromptRecord(raw: unknown, idx: number): PromptItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  const now = new Date().toISOString();

  const id =
    typeof p.id === 'string' && p.id.trim()
      ? p.id.trim()
      : `migrated-prompt-${Date.now()}-${idx}`;
  const title =
    typeof p.title === 'string' && p.title.trim() ? p.title.trim() : 'Untitled Prompt';
  const description = typeof p.description === 'string' ? p.description : '';
  const systemPrompt = typeof p.systemPrompt === 'string' ? p.systemPrompt : '';
  const userPrompt =
    typeof p.userPrompt === 'string'
      ? p.userPrompt
      : typeof p.content === 'string'
        ? p.content
        : '';
  const isSplitMode =
    typeof p.isSplitMode === 'boolean' ? p.isSplitMode : Boolean(systemPrompt.trim());
  const type =
    p.type === 'prompt' || p.type === 'template' || p.type === 'system'
      ? p.type
      : isSplitMode
        ? 'system'
        : 'prompt';

  const rawVersions = Array.isArray(p.versions) ? (p.versions as PromptVersion[]) : [];
  const versions: PromptVersion[] =
    rawVersions.length > 0
      ? rawVersions.map((v, vIdx) => ({
          id: typeof v?.id === 'string' && v.id ? v.id : `v${vIdx + 1}-${id}`,
          versionNumber:
            typeof v?.versionNumber === 'number' && Number.isFinite(v.versionNumber)
              ? v.versionNumber
              : vIdx + 1,
          label: typeof v?.label === 'string' && v.label ? v.label : 'Saved snapshot',
          createdAt: typeof v?.createdAt === 'string' ? v.createdAt : now,
          isSplitMode: Boolean(v?.isSplitMode),
          systemPrompt: typeof v?.systemPrompt === 'string' ? v.systemPrompt : '',
          userPrompt: typeof v?.userPrompt === 'string' ? v.userPrompt : '',
        }))
      : [
          {
            id: `v1-${id}`,
            versionNumber: 1,
            label: 'Initial snapshot',
            createdAt: typeof p.createdAt === 'string' ? p.createdAt : now,
            isSplitMode,
            systemPrompt,
            userPrompt,
          },
        ];

  return {
    id,
    title,
    description,
    category: normalizePromptCategory(p.category),
    type,
    folderId: typeof p.folderId === 'string' && p.folderId.trim() ? p.folderId.trim() : null,
    tags: Array.isArray(p.tags)
      ? Array.from(
          new Set(
            p.tags
              .filter((t): t is string => typeof t === 'string')
              .map((t) => t.trim().toLowerCase())
              .filter(Boolean)
          )
        ).slice(0, 20)
      : [],
    isFavorite: Boolean(p.isFavorite),
    isSplitMode,
    systemPrompt,
    userPrompt,
    variableDefaults:
      p.variableDefaults && typeof p.variableDefaults === 'object' && !Array.isArray(p.variableDefaults)
        ? (p.variableDefaults as Record<string, string>)
        : undefined,
    variableMeta:
      p.variableMeta && typeof p.variableMeta === 'object' && !Array.isArray(p.variableMeta)
        ? (p.variableMeta as PromptItem['variableMeta'])
        : undefined,
    versions,
    createdAt: typeof p.createdAt === 'string' ? p.createdAt : now,
    updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : now,
    isCurated: false,
  };
}

export function loadVaultPrompts(seedPrompts: PromptItem[]): PromptItem[] {
  if (typeof window === 'undefined') return seedPrompts;
  const raw = window.localStorage.getItem(STORAGE_KEYS.PROMPTS);
  if (!raw) return seedPrompts;
  const parsed = safeJsonParse<unknown>(raw, null);
  if (!Array.isArray(parsed)) return seedPrompts;
  const normalized = parsed
    .map((item, idx) => normalizePromptRecord(item, idx))
    .filter((item): item is PromptItem => item !== null);
  return normalized.length > 0 ? normalized : seedPrompts;
}

export function saveVaultPrompts(prompts: PromptItem[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEYS.PROMPTS, JSON.stringify(prompts));
}

export function loadFolders(): FolderItem[] {
  if (typeof window === 'undefined') return DEFAULT_FOLDERS;
  const raw = window.localStorage.getItem(STORAGE_KEYS.FOLDERS);
  if (!raw) return DEFAULT_FOLDERS;
  const parsed = safeJsonParse<unknown>(raw, null);
  if (!Array.isArray(parsed)) return DEFAULT_FOLDERS;
  return parsed
    .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
    .map((f, idx) => ({
      id: typeof f.id === 'string' && f.id.trim() ? f.id : `folder-${idx}`,
      name: typeof f.name === 'string' && f.name.trim() ? f.name.trim() : 'Folder',
      createdAt: typeof f.createdAt === 'string' ? f.createdAt : new Date().toISOString(),
    }));
}

export function saveFolders(folders: FolderItem[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEYS.FOLDERS, JSON.stringify(folders));
}

export function loadKadoConfig(): KadoConfig {
  if (typeof window === 'undefined') return DEFAULT_KADO_CONFIG;
  const raw = window.localStorage.getItem(STORAGE_KEYS.KADO_CONFIG);
  if (raw) {
    const parsed = safeJsonParse<Record<string, unknown>>(raw, {});
    const clean: KadoConfig = {
      modelPreset:
        parsed.modelPreset === 'kado' ||
        parsed.modelPreset === 'kado-overflow' ||
        parsed.modelPreset === 'custom'
          ? parsed.modelPreset
          : 'kado',
      customModel: typeof parsed.customModel === 'string' ? parsed.customModel : '',
      temperature:
        typeof parsed.temperature === 'number' && Number.isFinite(parsed.temperature)
          ? Math.min(1.5, Math.max(0, parsed.temperature))
          : DEFAULT_KADO_CONFIG.temperature,
      maxTokens:
        typeof parsed.maxTokens === 'number' && Number.isFinite(parsed.maxTokens)
          ? Math.min(8192, Math.max(256, parsed.maxTokens))
          : DEFAULT_KADO_CONFIG.maxTokens,
      autoOverflowFallback:
        typeof parsed.autoOverflowFallback === 'boolean'
          ? parsed.autoOverflowFallback
          : DEFAULT_KADO_CONFIG.autoOverflowFallback,
    };
    if ('apiKey' in parsed) {
      window.localStorage.setItem(STORAGE_KEYS.KADO_CONFIG, JSON.stringify(clean));
    }
    return clean;
  }

  // Graceful migration of temperature/maxTokens from legacy config; discard legacy non-Kado keys
  const legacyRaw = window.localStorage.getItem(STORAGE_KEYS.LEGACY_AI_CONFIG);
  if (legacyRaw) {
    const legacy = safeJsonParse<Record<string, unknown>>(legacyRaw, {});
    const migrated: KadoConfig = {
      ...DEFAULT_KADO_CONFIG,
      temperature:
        typeof legacy.temperature === 'number' && Number.isFinite(legacy.temperature)
          ? Math.min(1.5, Math.max(0, legacy.temperature))
          : DEFAULT_KADO_CONFIG.temperature,
      maxTokens:
        typeof legacy.maxTokens === 'number' && Number.isFinite(legacy.maxTokens)
          ? Math.min(8192, Math.max(256, legacy.maxTokens))
          : DEFAULT_KADO_CONFIG.maxTokens,
    };
    window.localStorage.setItem(STORAGE_KEYS.KADO_CONFIG, JSON.stringify(migrated));
    window.localStorage.removeItem(STORAGE_KEYS.LEGACY_AI_CONFIG);
    return migrated;
  }

  return DEFAULT_KADO_CONFIG;
}

export function saveKadoConfig(config: KadoConfig): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEYS.KADO_CONFIG, JSON.stringify(config));
}

export function getOrCreateSafetyIdentifier(): string {
  const fallback = () => {
    const rand =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random().toString(36).slice(2, 12)}`;
    return `usr_${rand}`;
  };

  if (typeof window === 'undefined') return fallback();

  const existing = window.localStorage.getItem(STORAGE_KEYS.KADO_SAFETY_ID);
  if (existing && /^usr_[a-zA-Z0-9_-]{8,128}$/.test(existing)) {
    return existing;
  }
  const created = fallback();
  window.localStorage.setItem(STORAGE_KEYS.KADO_SAFETY_ID, created);
  return created;
}

export function loadPreferences(): UserPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  const parsed = safeJsonParse<Partial<UserPreferences>>(
    window.localStorage.getItem(STORAGE_KEYS.PREFS),
    {}
  );
  return {
    ...DEFAULT_PREFS,
    ...parsed,
    theme: parsed.theme === 'dark' ? 'dark' : 'light',
    uiMode: parsed.uiMode === 'advanced' ? 'advanced' : 'simple',
    libraryViewMode: parsed.libraryViewMode === 'list' ? 'list' : 'grid',
    webSearchEnabled:
      typeof parsed.webSearchEnabled === 'boolean' ? parsed.webSearchEnabled : true,
  };
}

export function savePreferences(prefs: UserPreferences): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEYS.PREFS, JSON.stringify(prefs));
}

export type UsageCountsMap = Record<string, number>;

export function loadUsageCounts(): UsageCountsMap {
  if (typeof window === 'undefined') return {};
  const parsed = safeJsonParse<unknown>(
    window.localStorage.getItem(STORAGE_KEYS.USAGE_COUNTS),
    null
  );
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  const clean: UsageCountsMap = {};
  for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      clean[k] = Math.floor(v);
    }
  }
  return clean;
}

export function saveUsageCounts(counts: UsageCountsMap): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEYS.USAGE_COUNTS, JSON.stringify(counts));
}

export type RecentVariableValuesMap = Record<string, string[]>;

export function loadRecentVariableValues(): RecentVariableValuesMap {
  if (typeof window === 'undefined') return {};
  const parsed = safeJsonParse<unknown>(
    window.localStorage.getItem(STORAGE_KEYS.RECENT_VAR_VALUES),
    null
  );
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {};
  }
  const sanitized: RecentVariableValuesMap = {};
  for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
    const varName = key.trim();
    if (!varName || !Array.isArray(val)) continue;
    const deduped: string[] = [];
    for (const item of val) {
      if (typeof item !== 'string') continue;
      const trimmed = item.trim();
      if (!trimmed || deduped.includes(trimmed)) continue;
      deduped.push(trimmed);
      if (deduped.length >= MAX_RECENT_VAR_VALUES) break;
    }
    if (deduped.length > 0) {
      sanitized[varName] = deduped;
    }
  }
  return sanitized;
}

export function saveRecentVariableValues(map: RecentVariableValuesMap): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEYS.RECENT_VAR_VALUES, JSON.stringify(map));
}

export function recordRecentVariableValue(
  history: RecentVariableValuesMap,
  varName: string,
  value: string,
  maxItems = MAX_RECENT_VAR_VALUES
): RecentVariableValuesMap {
  const key = varName.trim();
  const trimmed = value.trim();
  if (!key || !trimmed) return history;

  const existing = history[key] ?? [];
  if (existing[0] === trimmed) return history;

  const nextList = [trimmed, ...existing.filter((item) => item !== trimmed)].slice(0, maxItems);
  return {
    ...history,
    [key]: nextList,
  };
}

export function recordRecentVariableValuesBatch(
  history: RecentVariableValuesMap,
  values: Record<string, string>,
  maxItems = MAX_RECENT_VAR_VALUES
): RecentVariableValuesMap {
  let next = history;
  for (const [name, val] of Object.entries(values)) {
    next = recordRecentVariableValue(next, name, val, maxItems);
  }
  return next;
}

export function removeRecentVariableValue(
  history: RecentVariableValuesMap,
  varName: string,
  valueToRemove: string
): RecentVariableValuesMap {
  const key = varName.trim();
  const existing = history[key];
  if (!existing) return history;

  const filtered = existing.filter((item) => item !== valueToRemove);
  if (filtered.length === existing.length) return history;

  const next = { ...history };
  if (filtered.length === 0) {
    delete next[key];
  } else {
    next[key] = filtered;
  }
  return next;
}

export function createVaultExportJson(
  prompts: PromptItem[],
  folders: FolderItem[]
): string {
  const pack: VaultExportPack = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    source: 'Prompt Studio',
    folders,
    prompts,
  };
  return JSON.stringify(pack, null, 2);
}

export function createVaultExportMarkdown(
  prompts: PromptItem[],
  folders: FolderItem[]
): string {
  const folderMap = new Map(folders.map((f) => [f.id, f.name]));
  const lines: string[] = [
    '# Prompt Studio Library Export',
    `Exported ${new Date().toISOString().split('T')[0]} · ${prompts.length} prompts`,
    '',
  ];

  for (const p of prompts) {
    lines.push('---');
    lines.push(`## ${p.title}`);
    const folderName = p.folderId ? folderMap.get(p.folderId) : 'Unfiled';
    lines.push(
      `Category: ${p.category} · Folder: ${folderName || 'Unfiled'}${
        p.tags.length ? ` · Tags: ${p.tags.join(', ')}` : ''
      }`
    );
    if (p.description) {
      lines.push('', p.description);
    }
    if (p.isSplitMode && p.systemPrompt.trim()) {
      lines.push('', '### System Prompt', '```', p.systemPrompt.trim(), '```');
      lines.push('', '### User Prompt', '```', p.userPrompt.trim(), '```');
    } else {
      lines.push('', '```', p.userPrompt.trim(), '```');
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function parseImportedVaultJson(rawText: string): {
  prompts: PromptItem[];
  folders: FolderItem[];
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Invalid JSON file. Please provide a valid Prompt Studio JSON export.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Unexpected JSON structure.');
  }

  const obj = parsed as Record<string, unknown>;
  const rawPrompts = Array.isArray(obj.prompts)
    ? obj.prompts
    : Array.isArray(parsed)
      ? parsed
      : null;

  if (!rawPrompts) {
    throw new Error('No "prompts" array found in JSON file.');
  }

  const now = new Date().toISOString();

  const folders: FolderItem[] = Array.isArray(obj.folders)
    ? obj.folders
        .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
        .map((f, idx) => ({
          id: typeof f.id === 'string' && f.id.trim() ? f.id : `imported-folder-${Date.now()}-${idx}`,
          name: typeof f.name === 'string' && f.name.trim() ? f.name.trim().slice(0, 80) : 'Imported Folder',
          createdAt: typeof f.createdAt === 'string' ? f.createdAt : now,
        }))
    : [];

  const prompts: PromptItem[] = rawPrompts
    .map((p, idx) => {
      const normalized = normalizePromptRecord(p, idx);
      if (!normalized) return null;
      const freshId = `imp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
      return {
        ...normalized,
        id: freshId,
        title: normalized.title.slice(0, 120),
        description: normalized.description.slice(0, 500),
        tags: normalized.tags.slice(0, 12),
        updatedAt: now,
      };
    })
    .filter((p): p is PromptItem => p !== null);

  if (prompts.length === 0) {
    throw new Error('The JSON file did not contain any valid prompts.');
  }

  return { prompts, folders };
}
