/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { Tag, Typography } from '@arco-design/web-react';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AGENT_WORKFLOW_TEMPLATE_CATEGORIES,
  buildAgentWorkflowTemplates,
  type AgentWorkflowTemplate,
} from '@/common/types/agent/agentWorkflowTemplates';

const { Text } = Typography;

export type AgentPlaybookPresetPickerProps = {
  onSelect: (template: AgentWorkflowTemplate) => void;
};

const AgentPlaybookPresetPicker: React.FC<AgentPlaybookPresetPickerProps> = ({ onSelect }) => {
  const { t } = useTranslation();
  const templates = useMemo(() => buildAgentWorkflowTemplates(t), [t]);

  return (
    <div className='flex flex-col gap-8px' data-testid='agent-playbook-preset-picker'>
      <div>
        <Text bold>{t('agent.agentCenter.playbook.presets.title')}</Text>
        <Text type='secondary' className='block text-12px'>
          {t('agent.agentCenter.playbook.presets.description')}
        </Text>
      </div>
      {AGENT_WORKFLOW_TEMPLATE_CATEGORIES.map((category) => {
        const items = templates.filter((template) => template.category === category);
        if (items.length === 0) return null;
        return (
          <div key={category} className='flex flex-col gap-6px' data-testid={`agent-playbook-preset-group-${category}`}>
            <Text type='secondary' className='text-12px'>
              {t(`agent.agentCenter.playbook.presets.categories.${category}`)}
            </Text>
            <div className='grid grid-cols-1 md:grid-cols-2 gap-8px'>
              {items.map((template) => (
                <button
                  key={template.id}
                  type='button'
                  className='flex min-h-64px w-full cursor-pointer flex-col items-start rounded-8px border border-[var(--color-border-2)] bg-[var(--color-bg-1)] p-10px text-left transition-colors hover:border-[var(--primary-6)] hover:bg-[var(--color-fill-1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary-6)]'
                  onClick={() => onSelect(template)}
                  data-testid={`agent-playbook-preset-${template.id}`}
                >
                  <span className='flex items-center gap-6px font-medium text-t-primary'>
                    <span className='min-w-0'>{template.name}</span>
                    {template.deliverable ? (
                      <Tag size='small' bordered className='shrink-0'>
                        .{template.deliverable}
                      </Tag>
                    ) : null}
                  </span>
                  <span className='mt-2px block text-12px text-t-tertiary'>{template.description}</span>
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default AgentPlaybookPresetPicker;
