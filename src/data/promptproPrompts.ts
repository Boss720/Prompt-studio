import type { PromptCategory, PromptItem, VariableFieldMeta } from '../types/prompt';
import { extractVariables } from '../utils/templateEngine';
import type { Prompt } from './types';

import coding from './prompts/coding';
import devops from './prompts/devops';
import systemPersonas from './prompts/system-personas';
import writing from './prompts/writing';
import marketing from './prompts/marketing';
import business from './prompts/business';
import data from './prompts/data';
import research from './prompts/research';
import education from './prompts/education';
import productivity from './prompts/productivity';
import career from './prompts/career';
import roleplay from './prompts/roleplay';
import imageVideo from './prompts/image-video';
import gaming from './prompts/gaming';
import legalFinance from './prompts/legal-finance';
import healthFitness from './prompts/health-fitness';

const SEED_DATE = '2026-11-20T09:00:00.000Z';

const SLUG_TO_CATEGORY: Record<string, PromptCategory> = {
  coding: 'Coding & Engineering',
  devops: 'DevOps & SysAdmin',
  'system-personas': 'System Prompts & Personas',
  writing: 'Writing & Fiction',
  marketing: 'Copywriting & Marketing',
  business: 'Business & Strategy',
  data: 'Data & Analysis',
  research: 'Research & Academic',
  education: 'Education & Tutoring',
  productivity: 'Productivity & Personal',
  career: 'Career & Interview',
  roleplay: 'Roleplay & Characters',
  'image-video': 'Image & Video Generation',
  gaming: 'Gaming & Worldbuilding',
  'legal-finance': 'Legal & Finance',
  'health-fitness': 'Health & Fitness',
};

const RAW_PROMPTPRO_GROUPS: Prompt[] = [
  ...coding,
  ...devops,
  ...systemPersonas,
  ...writing,
  ...marketing,
  ...business,
  ...data,
  ...research,
  ...education,
  ...productivity,
  ...career,
  ...roleplay,
  ...imageVideo,
  ...gaming,
  ...legalFinance,
  ...healthFitness,
];

function convertPromptproItem(item: Prompt): PromptItem {
  const category: PromptCategory =
    SLUG_TO_CATEGORY[item.category] ?? 'Coding & Engineering';
  const isSystemPersona = item.category === 'system-personas';
  const detectedVars = extractVariables(item.body);
  const hasVariables = detectedVars.length > 0 || Boolean(item.variables?.length);

  const variableDefaults: Record<string, string> = {};
  const variableMeta: Record<string, VariableFieldMeta> = {};

  if (item.variables) {
    for (const v of item.variables) {
      if (v.default && v.default.trim()) {
        variableDefaults[v.name] = v.default.trim();
      }
      if (v.label || v.placeholder) {
        variableMeta[v.name] = {
          label: v.label,
          placeholder: v.placeholder,
        };
      }
    }
  }

  const id = `pp-${item.id}`;
  const systemPrompt = isSystemPersona ? item.body : '';
  const userPrompt = isSystemPersona ? '' : item.body;
  const isSplitMode = isSystemPersona;

  return {
    id,
    title: item.title,
    description: item.description,
    category,
    type: isSystemPersona ? 'system' : hasVariables ? 'template' : 'prompt',
    folderId: null,
    tags: item.tags ?? [],
    isFavorite: false,
    isSplitMode,
    systemPrompt,
    userPrompt,
    variableDefaults: Object.keys(variableDefaults).length > 0 ? variableDefaults : undefined,
    variableMeta: Object.keys(variableMeta).length > 0 ? variableMeta : undefined,
    isCurated: true,
    createdAt: SEED_DATE,
    updatedAt: SEED_DATE,
    versions: [
      {
        id: `v1-${id}`,
        versionNumber: 1,
        label: 'Prompt library baseline',
        createdAt: SEED_DATE,
        isSplitMode,
        systemPrompt,
        userPrompt,
      },
    ],
  };
}

export const PROMPTPRO_PROMPTS: PromptItem[] = RAW_PROMPTPRO_GROUPS
  .filter((item) => !item.adult)
  .map(convertPromptproItem);
