export type PromptCategory =
  | 'Coding & Engineering'
  | 'DevOps & SysAdmin'
  | 'System Prompts & Personas'
  | 'Writing & Fiction'
  | 'Copywriting & Marketing'
  | 'Business & Strategy'
  | 'Data & Analysis'
  | 'Research & Academic'
  | 'Education & Tutoring'
  | 'Productivity & Personal'
  | 'Career & Interview'
  | 'Roleplay & Characters'
  | 'Image & Video Generation'
  | 'Gaming & Worldbuilding'
  | 'Legal & Finance'
  | 'Health & Fitness';

export const PROMPT_CATEGORIES: PromptCategory[] = [
  'Coding & Engineering',
  'DevOps & SysAdmin',
  'System Prompts & Personas',
  'Writing & Fiction',
  'Copywriting & Marketing',
  'Business & Strategy',
  'Data & Analysis',
  'Research & Academic',
  'Education & Tutoring',
  'Productivity & Personal',
  'Career & Interview',
  'Roleplay & Characters',
  'Image & Video Generation',
  'Gaming & Worldbuilding',
  'Legal & Finance',
  'Health & Fitness',
];

const VALID_CATEGORY_SET = new Set<string>(PROMPT_CATEGORIES);

const LEGACY_CATEGORY_MAP: Record<string, PromptCategory> = {
  'Coding & Architecture': 'Coding & Engineering',
  'System Prompts & AI Personas': 'System Prompts & Personas',
  'Writing & Editing': 'Writing & Fiction',
  'Marketing & Copywriting': 'Copywriting & Marketing',
  'Product & Strategy': 'Business & Strategy',
  'Data & Research Synthesis': 'Data & Analysis',
  'Learning & Mastery': 'Education & Tutoring',
  'Creative & Ideation': 'Writing & Fiction',
};

export function normalizePromptCategory(category: unknown): PromptCategory {
  if (typeof category === 'string') {
    if (VALID_CATEGORY_SET.has(category)) {
      return category as PromptCategory;
    }
    if (category in LEGACY_CATEGORY_MAP) {
      return LEGACY_CATEGORY_MAP[category];
    }
  }
  return 'Coding & Engineering';
}

export type PromptType = 'prompt' | 'template' | 'system';

export interface PromptVersion {
  id: string;
  versionNumber: number;
  label: string;
  createdAt: string;
  isSplitMode: boolean;
  systemPrompt: string;
  userPrompt: string;
}

export interface VariableFieldMeta {
  label?: string;
  placeholder?: string;
}

export interface PromptItem {
  id: string;
  title: string;
  description: string;
  category: PromptCategory;
  type: PromptType;
  folderId: string | null;
  tags: string[];
  isFavorite: boolean;
  isSplitMode: boolean;
  systemPrompt: string;
  userPrompt: string;
  variableDefaults?: Record<string, string>;
  variableMeta?: Record<string, VariableFieldMeta>;
  versions: PromptVersion[];
  createdAt: string;
  updatedAt: string;
  isCurated?: boolean;
}

export interface FolderItem {
  id: string;
  name: string;
  createdAt: string;
}

export type ActiveView = 'library' | 'enhance' | 'templates';

export type UiMode = 'simple' | 'advanced';

export type LibraryViewMode = 'grid' | 'list';
export type LibrarySortBy = 'recent' | 'alphabetical' | 'most_used';

export type KadoModelPreset = 'kado' | 'kado-overflow' | 'custom';

export interface KadoConfig {
  modelPreset: KadoModelPreset;
  customModel: string;
  temperature: number;
  maxTokens: number;
  autoOverflowFallback: boolean;
}

export type EnhancementPresetId =
  | 'clarity_structure'
  | 'role_expert'
  | 'concise'
  | 'chain_of_thought'
  | 'custom';

export interface EnhancementPreset {
  id: EnhancementPresetId;
  label: string;
  simpleLabel: string;
  shortDescription: string;
  simpleDescription: string;
}

export const ENHANCEMENT_PRESETS: EnhancementPreset[] = [
  {
    id: 'clarity_structure',
    label: 'Clarity & Structure',
    simpleLabel: 'Make it clearer',
    shortDescription: 'Eliminate ambiguity with crisp sections, rules, and output format.',
    simpleDescription: 'Organize your request so AI gives a cleaner, more accurate answer.',
  },
  {
    id: 'role_expert',
    label: 'Role-Based Expert',
    simpleLabel: 'More professional',
    shortDescription: 'Anchor the prompt in a senior domain persona and decision rubric.',
    simpleDescription: 'Give the AI an expert perspective and polished, professional tone.',
  },
  {
    id: 'concise',
    label: 'Concise',
    simpleLabel: 'Shorter',
    shortDescription: 'Compress token overhead by 30–50% while preserving every constraint.',
    simpleDescription: 'Trim extra words while keeping everything important.',
  },
  {
    id: 'chain_of_thought',
    label: 'Chain-of-Thought',
    simpleLabel: 'More detailed',
    shortDescription: 'Add explicit step-by-step reasoning and verification checkpoints.',
    simpleDescription: 'Ask the AI to think step by step and cover important details.',
  },
  {
    id: 'custom',
    label: 'Custom Instruction',
    simpleLabel: 'Custom request',
    shortDescription: 'Direct Kado with your own tailored refinement instructions.',
    simpleDescription: 'Tell us in your own words how you want to adjust this prompt.',
  },
];

export interface LinterIssue {
  id: string;
  severity: 'error' | 'warning' | 'info';
  title: string;
  detail: string;
  category: 'variables' | 'clarity' | 'constraints' | 'format' | 'length' | 'structure';
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}

export interface VaultExportPack {
  schemaVersion: 1;
  exportedAt: string;
  source: 'Prompt Studio';
  folders: FolderItem[];
  prompts: PromptItem[];
}
