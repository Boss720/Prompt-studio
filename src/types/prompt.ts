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

export type ActiveView = 'studio' | 'library' | 'vault' | 'playground';
export type InspectorTab = 'improve' | 'variables' | 'critique' | 'history';

export type AIProviderType = 'default_gemini' | 'gemini' | 'openai' | 'anthropic' | 'custom_openai';

export interface AIConfig {
  provider: AIProviderType;
  apiKey: string;
  model: string;
  baseUrl: string;
  temperature: number;
  maxTokens: number;
}

export type ImprovementAction =
  | 'enhance'
  | 'system_prompt'
  | 'shorten'
  | 'make_specific'
  | 'few_shot'
  | 'chain_of_thought'
  | 'structure_xml'
  | 'structure_markdown'
  | 'adjust_tone'
  | 'custom'
  | 'auto_fix';

export type TonePreset =
  | 'Technical'
  | 'Executive'
  | 'Concise'
  | 'Socratic'
  | 'Creative'
  | 'Strict';

export interface LinterIssue {
  id: string;
  severity: 'error' | 'warning' | 'info';
  title: string;
  detail: string;
  category: 'variables' | 'clarity' | 'constraints' | 'format' | 'length' | 'structure';
}

export interface CritiqueScorecard {
  overallScore: number;
  dimensions: {
    clarity: number;
    specificity: number;
    context: number;
    constraints: number;
    outputFormat: number;
  };
  summary: string;
  strengths: string[];
  recommendations: string[];
  latencyMs?: number;
  model?: string;
}

export interface PendingImprovement {
  action: ImprovementAction;
  actionLabel: string;
  originalSystem: string;
  originalUser: string;
  improvedSystem: string;
  improvedUser: string;
  isSplitMode: boolean;
  targetField: 'user' | 'system' | 'both';
  latencyMs?: number;
  model?: string;
}

export interface PlaygroundOutput {
  text: string;
  latencyMs: number;
  estimatedOutputTokens: number;
  provider: string;
  model: string;
  error?: string;
  isStreaming?: boolean;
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
