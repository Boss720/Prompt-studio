import type {
  AIConfig,
  FolderItem,
  PromptItem,
  VaultExportPack,
} from '../types/prompt';
import { normalizePromptCategory } from '../types/prompt';

export const STORAGE_KEYS = {
  PROMPTS: 'prompt_studio_vault_prompts_v1',
  FOLDERS: 'prompt_studio_vault_folders_v1',
  AI_CONFIG: 'prompt_studio_ai_config_v1',
  PREFS: 'prompt_studio_prefs_v1',
  RECENT_VAR_VALUES: 'prompt_studio_recent_var_values_v1',
} as const;

export const MAX_RECENT_VAR_VALUES = 3;

export interface UserPreferences {
  theme: 'dark' | 'light';
  monospaceEditor: boolean;
  sidebarCollapsed: boolean;
  activePromptId: string | null;
}

export const DEFAULT_AI_CONFIG: AIConfig = {
  provider: 'default_gemini',
  apiKey: '',
  model: 'gemini-4-hydrogen',
  baseUrl: 'https://openrouter.ai/api/v1',
  temperature: 0.4,
  maxTokens: 2048,
};

export const DEFAULT_PREFS: UserPreferences = {
  theme: 'dark',
  monospaceEditor: true,
  sidebarCollapsed: false,
  activePromptId: null,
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

export function loadVaultPrompts(seedPrompts: PromptItem[]): PromptItem[] {
  if (typeof window === 'undefined') return seedPrompts;
  const raw = window.localStorage.getItem(STORAGE_KEYS.PROMPTS);
  if (!raw) return seedPrompts;
  const parsed = safeJsonParse<unknown>(raw, null);
  if (!Array.isArray(parsed)) return seedPrompts;
  return (parsed as PromptItem[]).map((p) => ({
    ...p,
    category: normalizePromptCategory(p.category),
  }));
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
  return parsed as FolderItem[];
}

export function saveFolders(folders: FolderItem[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEYS.FOLDERS, JSON.stringify(folders));
}

export function loadAIConfig(): AIConfig {
  if (typeof window === 'undefined') return DEFAULT_AI_CONFIG;
  const parsed = safeJsonParse<Partial<AIConfig>>(
    window.localStorage.getItem(STORAGE_KEYS.AI_CONFIG),
    {}
  );
  return { ...DEFAULT_AI_CONFIG, ...parsed };
}

export function saveAIConfig(config: AIConfig): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEYS.AI_CONFIG, JSON.stringify(config));
}

export function loadPreferences(): UserPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  const parsed = safeJsonParse<Partial<UserPreferences>>(
    window.localStorage.getItem(STORAGE_KEYS.PREFS),
    {}
  );
  return { ...DEFAULT_PREFS, ...parsed };
}

export function savePreferences(prefs: UserPreferences): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEYS.PREFS, JSON.stringify(prefs));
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
    '# Prompt Studio Vault Export',
    `Exported ${new Date().toISOString().split('T')[0]} · ${prompts.length} prompts`,
    '',
  ];

  for (const p of prompts) {
    lines.push(`---`);
    lines.push(`## ${p.title}`);
    const folderName = p.folderId ? folderMap.get(p.folderId) : 'Unfiled';
    lines.push(
      `Category: ${p.category} · Type: ${p.type} · Folder: ${folderName || 'Unfiled'}${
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
    .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
    .map((p, idx) => {
      const cat = normalizePromptCategory(p.category);
      const userPrompt = typeof p.userPrompt === 'string' ? p.userPrompt : typeof p.content === 'string' ? p.content : '';
      const systemPrompt = typeof p.systemPrompt === 'string' ? p.systemPrompt : '';
      const isSplitMode = typeof p.isSplitMode === 'boolean' ? p.isSplitMode : Boolean(systemPrompt.trim());
      const type =
        p.type === 'prompt' || p.type === 'template' || p.type === 'system'
          ? p.type
          : isSplitMode
            ? 'system'
            : 'prompt';
      const id =
        typeof p.id === 'string' && p.id.trim()
          ? `imp-${p.id}-${Date.now()}-${idx}`
          : `imp-${Date.now()}-${idx}`;
      return {
        id,
        title: typeof p.title === 'string' && p.title.trim() ? p.title.trim().slice(0, 120) : 'Imported Prompt',
        description: typeof p.description === 'string' ? p.description.slice(0, 500) : '',
        category: cat,
        type,
        folderId: typeof p.folderId === 'string' ? p.folderId : null,
        tags: Array.isArray(p.tags)
          ? p.tags.filter((t): t is string => typeof t === 'string').slice(0, 12)
          : [],
        isFavorite: Boolean(p.isFavorite),
        isSplitMode,
        systemPrompt,
        userPrompt,
        versions: Array.isArray(p.versions) && p.versions.length > 0
          ? (p.versions as PromptItem['versions'])
          : [
              {
                id: `v1-${id}`,
                versionNumber: 1,
                label: 'Imported snapshot',
                createdAt: now,
                isSplitMode,
                systemPrompt,
                userPrompt,
              },
            ],
        createdAt: typeof p.createdAt === 'string' ? p.createdAt : now,
        updatedAt: now,
      };
    });

  if (prompts.length === 0) {
    throw new Error('The JSON file did not contain any valid prompts.');
  }

  return { prompts, folders };
}
