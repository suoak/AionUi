/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import WmIcon from '@/renderer/components/design/WmIcon';
import { useLayoutContext } from '@/renderer/hooks/context/LayoutContext';
import { Code, FileSearch, History, Lock, Notes, Right, Robot } from '@icon-park/react';
import type { Icon } from '@icon-park/react/es/runtime';
import classNames from 'classnames';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { orderStarterCards, STARTER_CARDS, starterLock, type StarterCardId, type StarterTemplate } from '../starters';

const CARD_ICON: Record<StarterCardId, Icon> = { office: Notes, code: Code, research: FileSearch };

export type GuidStartersProps = {
  /** Code card first: the home already points at a git repository. */
  codeFirst: boolean;
  hasFolder: boolean;
  availableSkills: ReadonlySet<string>;
  /** The selected agent's own example prompts, shown as the first card. */
  agentPrompts?: { name: string; prompts: string[] } | null;
  /** Newest conversation, for the "Continue" card. */
  recent?: { id: string; name: string } | null;
  onUsePrompt: (prompt: string, skill?: string) => void;
  onPickFolder: () => void;
  onOpenSkills: () => void;
  onOpenRecent: (id: string) => void;
};

type OpenCard = StarterCardId | 'agent' | null;

/**
 * 3.0 V6 home starters: up to four compact cards under the composer. A card
 * opens its three templates; picking one fills the composer (and switches on
 * the template's skill). Locked templates go straight to what unlocks them.
 */
const GuidStarters: React.FC<GuidStartersProps> = ({
  codeFirst,
  hasFolder,
  availableSkills,
  agentPrompts,
  recent,
  onUsePrompt,
  onPickFolder,
  onOpenSkills,
  onOpenRecent,
}) => {
  const { t } = useTranslation();
  // Line up with the composer, which bleeds 14px each side on mobile.
  const isMobile = useLayoutContext()?.isMobile ?? false;
  const [open, setOpen] = useState<OpenCard>(null);
  const cards = orderStarterCards(STARTER_CARDS, codeFirst);
  const showAgent = Boolean(agentPrompts && agentPrompts.prompts.length > 0);

  const cardButton = (id: Exclude<OpenCard, null>, icon: Icon, label: string) => (
    <button
      key={id}
      type='button'
      data-testid={`guid-starter-card-${id}`}
      title={label}
      aria-expanded={open === id}
      onClick={() => setOpen((current) => (current === id ? null : id))}
      className={classNames(
        'min-w-0 flex items-center gap-8px px-12px py-10px rd-[var(--wm-radius-card)] border border-solid cursor-pointer text-start text-13px transition-colors duration-120',
        open === id
          ? 'border-wm-accent bg-wm-accent-subtle text-wm-text-primary'
          : 'border-wm-border-default bg-wm-raised text-wm-text-secondary hover:text-wm-text-primary hover:border-wm-border-strong'
      )}
    >
      <WmIcon icon={icon} className={open === id ? 'text-wm-accent shrink-0' : 'shrink-0'} />
      <span className='min-w-0 truncate'>{label}</span>
    </button>
  );

  const templateRow = (template: StarterTemplate) => {
    const lock = starterLock(template, { hasFolder, availableSkills });
    const title = t(`guid.starters.templates.${template.id}.title`);
    const prompt = t(`guid.starters.templates.${template.id}.prompt`);
    const hint =
      lock === 'folder'
        ? t('guid.starters.lock.folder')
        : lock === 'skill'
          ? t('guid.starters.lock.skill', { skill: template.skill })
          : prompt;
    return (
      <button
        key={template.id}
        type='button'
        data-testid={`guid-starter-template-${template.id}`}
        data-locked={lock === 'none' ? undefined : lock}
        onClick={() => {
          if (lock === 'folder') onPickFolder();
          else if (lock === 'skill') onOpenSkills();
          else {
            onUsePrompt(prompt, template.skill);
            setOpen(null);
          }
        }}
        className='group w-full flex items-center gap-10px px-12px py-8px rd-[var(--wm-radius-control)] border-0 bg-transparent cursor-pointer text-start hover:bg-wm-raised transition-colors duration-120'
      >
        <span className='min-w-0 flex-1'>
          <span className='block text-13px text-wm-text-primary'>{title}</span>
          <span className='block text-12px text-wm-text-tertiary truncate'>{hint}</span>
        </span>
        <WmIcon
          icon={lock === 'none' ? Right : Lock}
          size={14}
          className={classNames(
            'shrink-0 text-wm-text-tertiary group-hover:text-wm-text-primary',
            lock === 'none' && 'rtl:rotate-180'
          )}
        />
      </button>
    );
  };

  const promptRow = (prompt: string, index: number) => (
    <button
      key={`${index}-${prompt}`}
      type='button'
      data-testid={`guid-starter-agent-prompt-${index}`}
      onClick={() => {
        onUsePrompt(prompt);
        setOpen(null);
      }}
      className='group w-full flex items-center gap-10px px-12px py-8px rd-[var(--wm-radius-control)] border-0 bg-transparent cursor-pointer text-start hover:bg-wm-raised transition-colors duration-120'
    >
      <span className='min-w-0 flex-1 text-13px text-wm-text-primary'>{prompt}</span>
      <WmIcon
        icon={Right}
        size={14}
        className='shrink-0 text-wm-text-tertiary group-hover:text-wm-text-primary rtl:rotate-180'
      />
    </button>
  );

  const openCard = open && open !== 'agent' ? cards.find((card) => card.id === open) : undefined;

  return (
    <div
      className='mt-16px'
      style={isMobile ? { width: 'calc(100% + 28px)', marginInline: -14 } : { width: '100%' }}
      data-testid='guid-starters'
    >
      <div className='grid gap-8px' style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }}>
        {showAgent ? cardButton('agent', Robot, agentPrompts!.name) : null}
        {cards.map((card) => cardButton(card.id, CARD_ICON[card.id], t(`guid.starters.cards.${card.id}`)))}
        {recent ? (
          <button
            type='button'
            data-testid='guid-starter-recent'
            onClick={() => onOpenRecent(recent.id)}
            title={recent.name}
            className='min-w-0 flex items-center gap-8px px-12px py-10px rd-[var(--wm-radius-card)] border border-solid border-wm-border-default bg-wm-raised text-wm-text-secondary hover:text-wm-text-primary hover:border-wm-border-strong cursor-pointer text-start text-13px transition-colors duration-120'
          >
            <WmIcon icon={History} className='shrink-0' />
            <span className='min-w-0 truncate'>{t('guid.starters.continue', { name: recent.name })}</span>
          </button>
        ) : null}
      </div>
      {open ? (
        <div
          className='mt-8px p-4px rd-[var(--wm-radius-card)] border border-solid border-wm-border-subtle'
          data-testid='guid-starter-templates'
        >
          {open === 'agent' && agentPrompts
            ? agentPrompts.prompts.map(promptRow)
            : openCard?.templates.map(templateRow)}
        </div>
      ) : null}
    </div>
  );
};

export default GuidStarters;
