/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * 3.0 V6: home starters. Each card holds three templates; a template is a
 * prompt opening (the user finishes the sentence) plus, optionally, the
 * built-in skill it switches on for the new conversation. A template whose
 * requirement is missing is shown locked and its click goes straight to the
 * place that fixes it (pick a project folder, or the skill library).
 */

export type StarterCardId = 'office' | 'code' | 'research';

export type StarterTemplate = {
  /** i18n key under `guid.starters.templates.<id>` for `title` and `prompt`. */
  id: string;
  /** Built-in skill the template switches on for the new conversation. */
  skill?: string;
  /** Needs a project folder (code work runs in a folder). */
  needsFolder?: boolean;
};

export type StarterCard = {
  id: StarterCardId;
  templates: StarterTemplate[];
};

export const STARTER_CARDS: StarterCard[] = [
  {
    id: 'office',
    templates: [
      { id: 'deck', skill: 'officecli-pptx' },
      { id: 'report', skill: 'officecli-docx' },
      { id: 'sheet', skill: 'officecli-xlsx' },
    ],
  },
  {
    id: 'code',
    templates: [
      { id: 'explain', needsFolder: true },
      { id: 'fix', needsFolder: true },
      { id: 'tests', needsFolder: true },
    ],
  },
  {
    id: 'research',
    templates: [
      { id: 'summarize', skill: 'pdf' },
      { id: 'dashboard', skill: 'officecli-data-dashboard' },
      { id: 'diagram', skill: 'mermaid' },
    ],
  },
];

export type StarterLock = 'none' | 'folder' | 'skill';

/** Why a template cannot run as-is right now, if at all. */
export const starterLock = (
  template: StarterTemplate,
  ctx: { hasFolder: boolean; availableSkills: ReadonlySet<string> }
): StarterLock => {
  if (template.needsFolder && !ctx.hasFolder) return 'folder';
  if (template.skill && !ctx.availableSkills.has(template.skill)) return 'skill';
  return 'none';
};

/** Code first when the home already points at a git repository. */
export const orderStarterCards = (cards: StarterCard[], codeFirst: boolean): StarterCard[] =>
  codeFirst ? [...cards.filter((c) => c.id === 'code'), ...cards.filter((c) => c.id !== 'code')] : cards;

/** Skills to send after picking a template: the template's skill joins the opt-in list once. */
export const withStarterSkill = (enabled: readonly string[] | undefined, skill: string | undefined): string[] => {
  const list = [...(enabled ?? [])];
  if (skill && !list.includes(skill)) list.push(skill);
  return list;
};
