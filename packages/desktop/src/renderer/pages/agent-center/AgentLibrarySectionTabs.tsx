/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import classNames from 'classnames';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { agentLibraryPath } from './agentLibraryRoutes';

export type AgentLibrarySection = 'library' | 'assistants' | 'squads';

/**
 * Sections of the settings Agent library: the agent identities (instructions,
 * capabilities, publish, playbooks), assistant availability / picker order, and
 * Squad templates (Leader + members) that tasks hand work to. They live in the
 * same secondary library, so switching is a tab, not a separate catalog with
 * its own back link.
 */
const AgentLibrarySectionTabs: React.FC<{ active: AgentLibrarySection }> = ({ active }) => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const sections: { key: AgentLibrarySection; label: string; path: string }[] = [
    {
      key: 'library',
      label: t('settings.agentLibrary', { defaultValue: 'Agent library' }),
      path: agentLibraryPath.list,
    },
    {
      key: 'assistants',
      label: t('settings.agentLibraryAssistantsTab', { defaultValue: 'Assistants: enable & order' }),
      path: agentLibraryPath.assistants,
    },
    {
      key: 'squads',
      label: t('agent.agentCenter.squad.title', { defaultValue: 'Squad templates' }),
      path: agentLibraryPath.squads,
    },
  ];
  return (
    <div
      role='tablist'
      data-testid='agent-library-sections'
      className='mb-16px flex items-center gap-4px border-b border-solid border-[var(--color-border-2)] overflow-x-auto'
    >
      {sections.map((section) => {
        const selected = section.key === active;
        return (
          <button
            key={section.key}
            type='button'
            role='tab'
            aria-selected={selected}
            data-testid={`agent-library-section-${section.key}`}
            className={classNames(
              'shrink-0 whitespace-nowrap border-0 border-b-2 border-solid bg-transparent px-10px py-8px text-14px cursor-pointer',
              selected
                ? 'border-[var(--color-text-1)] text-[var(--color-text-1)] font-medium'
                : 'border-transparent text-[var(--color-text-3)] hover:text-[var(--color-text-1)]'
            )}
            onClick={() => {
              if (!selected) navigate(section.path);
            }}
          >
            {section.label}
          </button>
        );
      })}
    </div>
  );
};

export default AgentLibrarySectionTabs;
