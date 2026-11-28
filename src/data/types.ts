export type ExternalPromptVariable = {
  name: string;
  label: string;
  placeholder?: string;
  default?: string;
};

export type Variable = ExternalPromptVariable;

export type Prompt = {
  id: string;
  title: string;
  category: string;
  subcategory?: string;
  tags: string[];
  description: string;
  body: string;
  variables?: Variable[];
  models?: string[];
  adult?: boolean;
  source?: string;
};
