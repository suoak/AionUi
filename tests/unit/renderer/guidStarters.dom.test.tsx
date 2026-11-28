/**
 * @license
 * Copyright 2026 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import GuidStarters from '@/renderer/pages/guid/components/GuidStarters';
import { orderStarterCards, STARTER_CARDS, starterLock, withStarterSkill } from '@/renderer/pages/guid/starters';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options && Object.keys(options).length ? `${key}:${JSON.stringify(options)}` : key,
  }),
}));

const ALL_SKILLS = new Set(
  STARTER_CARDS.flatMap((card) => card.templates.map((tpl) => tpl.skill).filter(Boolean)) as string[]
);

describe('starters model', () => {
  it('ships three cards of three templates, each skill a real builtin name', () => {
    expect(STARTER_CARDS.map((card) => card.id)).toEqual(['office', 'code', 'research']);
    for (const card of STARTER_CARDS) expect(card.templates).toHaveLength(3);
    expect([...ALL_SKILLS].toSorted()).toEqual(
      ['mermaid', 'officecli-data-dashboard', 'officecli-docx', 'officecli-pptx', 'officecli-xlsx', 'pdf'].toSorted()
    );
  });

  it('locks folder work without a folder, then missing skills', () => {
    const fix = { id: 'fix', needsFolder: true };
    const deck = { id: 'deck', skill: 'officecli-pptx' };
    expect(starterLock(fix, { hasFolder: false, availableSkills: ALL_SKILLS })).toBe('folder');
    expect(starterLock(fix, { hasFolder: true, availableSkills: ALL_SKILLS })).toBe('none');
    expect(starterLock(deck, { hasFolder: false, availableSkills: new Set() })).toBe('skill');
    expect(starterLock(deck, { hasFolder: false, availableSkills: ALL_SKILLS })).toBe('none');
  });

  it('puts the code card first only for a repository', () => {
    expect(orderStarterCards(STARTER_CARDS, true).map((card) => card.id)).toEqual(['code', 'office', 'research']);
    expect(orderStarterCards(STARTER_CARDS, false).map((card) => card.id)).toEqual(['office', 'code', 'research']);
  });

  it('adds a template skill once, keeping the existing opt-ins', () => {
    expect(withStarterSkill(['a'], 'pdf')).toEqual(['a', 'pdf']);
    expect(withStarterSkill(['pdf'], 'pdf')).toEqual(['pdf']);
    expect(withStarterSkill(undefined, undefined)).toEqual([]);
  });
});

const setup = (props: Partial<React.ComponentProps<typeof GuidStarters>> = {}) => {
  const handlers = {
    onUsePrompt: vi.fn(),
    onPickFolder: vi.fn(),
    onOpenSkills: vi.fn(),
    onOpenRecent: vi.fn(),
  };
  render(<GuidStarters codeFirst={false} hasFolder={false} availableSkills={ALL_SKILLS} {...handlers} {...props} />);
  return handlers;
};

describe('GuidStarters', () => {
  it('fills the composer with a template prompt and its skill', () => {
    const { onUsePrompt } = setup();
    expect(screen.queryByTestId('guid-starter-templates')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('guid-starter-card-office'));
    fireEvent.click(screen.getByTestId('guid-starter-template-deck'));
    expect(onUsePrompt).toHaveBeenCalledWith('guid.starters.templates.deck.prompt', 'officecli-pptx');
    expect(screen.queryByTestId('guid-starter-templates')).not.toBeInTheDocument();
  });

  it('toggles a card closed on a second click', () => {
    setup();
    fireEvent.click(screen.getByTestId('guid-starter-card-research'));
    expect(screen.getByTestId('guid-starter-templates')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('guid-starter-card-research'));
    expect(screen.queryByTestId('guid-starter-templates')).not.toBeInTheDocument();
  });

  it('sends locked code templates to the folder picker', () => {
    const { onUsePrompt, onPickFolder } = setup();
    fireEvent.click(screen.getByTestId('guid-starter-card-code'));
    const fix = screen.getByTestId('guid-starter-template-fix');
    expect(fix).toHaveAttribute('data-locked', 'folder');
    fireEvent.click(fix);
    expect(onPickFolder).toHaveBeenCalled();
    expect(onUsePrompt).not.toHaveBeenCalled();
  });

  it('sends templates whose skill is missing to the skill library', () => {
    const { onOpenSkills } = setup({ availableSkills: new Set() });
    fireEvent.click(screen.getByTestId('guid-starter-card-research'));
    fireEvent.click(screen.getByTestId('guid-starter-template-diagram'));
    expect(onOpenSkills).toHaveBeenCalled();
  });

  it('runs code templates once a folder is set, code card first for a repo', () => {
    const { onUsePrompt } = setup({ hasFolder: true, codeFirst: true });
    const cards = screen.getAllByTestId(/^guid-starter-card-/).map((node) => node.getAttribute('data-testid'));
    expect(cards[0]).toBe('guid-starter-card-code');
    fireEvent.click(screen.getByTestId('guid-starter-card-code'));
    fireEvent.click(screen.getByTestId('guid-starter-template-explain'));
    expect(onUsePrompt).toHaveBeenCalledWith('guid.starters.templates.explain.prompt', undefined);
  });

  it("shows the agent's own prompts as the first card", () => {
    const { onUsePrompt } = setup({ agentPrompts: { name: 'Writer', prompts: ['Draft a post'] } });
    const first = screen.getAllByTestId(/^guid-starter-card-/)[0];
    expect(first).toHaveTextContent('Writer');
    fireEvent.click(first);
    fireEvent.click(screen.getByTestId('guid-starter-agent-prompt-0'));
    expect(onUsePrompt).toHaveBeenCalledWith('Draft a post');
  });

  it('opens the newest conversation from the continue card', () => {
    const { onOpenRecent } = setup({ recent: { id: 'c-1', name: 'Q3 deck' } });
    fireEvent.click(screen.getByTestId('guid-starter-recent'));
    expect(onOpenRecent).toHaveBeenCalledWith('c-1');
  });

  it('omits empty agent and recent cards', () => {
    setup({ agentPrompts: { name: 'Writer', prompts: [] }, recent: null });
    expect(screen.queryByTestId('guid-starter-card-agent')).not.toBeInTheDocument();
    expect(screen.queryByTestId('guid-starter-recent')).not.toBeInTheDocument();
  });
});
