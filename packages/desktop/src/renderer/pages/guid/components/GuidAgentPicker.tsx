/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { assistantRuntimeKey, type Assistant } from '@/common/types/agent/assistantTypes';
import type { AgentPreflight } from '@/common/types/agent/agentPreflight';
import workMateLogo from '@/renderer/assets/logos/brand/app.png';
import ThemedLogo from '@/renderer/components/agent/ThemedLogo';
import { WorkMateInlineSearchInput } from '@/renderer/components/base';
import { useAssistantOrder } from '@/renderer/hooks/assistant/useAssistantOrder';
import { useManagedAgentRuntimeCatalog } from '@/renderer/hooks/agent/useManagedAgents';
import PreflightBadge from '@/renderer/pages/agent-center/PreflightBadge';
import { iconColors } from '@/renderer/styles/colors';
import { managedAgentSearchText } from '@/renderer/utils/model/agentTypes';
import { resolveAssistantAvatar } from '@/renderer/utils/model/assistantAvatar';
import { selectableAssistants } from '@/renderer/utils/model/assistantSelection';
import { Button, Dropdown } from '@arco-design/web-react';
import { Check, Down, Robot } from '@icon-park/react';
import classNames from 'classnames';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Mirrors the Agent settings search: the assistant's own name and description
 * plus the joined runtime-agent haystack (backend/command/binary), so both
 * surfaces find the same agents for the same query.
 */
export function assistantMatchesSearch(
  assistant: Assistant,
  localeKey: string,
  query: string,
  agentSearchText?: string
): boolean {
  const searchableText = [
    assistant.name,
    assistant.name_i18n?.[localeKey],
    assistant.description,
    assistant.description_i18n?.[localeKey],
    agentSearchText,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return searchableText.includes(query);
}

/** Search earns its row once the list is long enough to scan. */
export const AGENT_PICKER_SEARCH_THRESHOLD = 8;

const AssistantAvatar: React.FC<{ assistant: Assistant; size: number }> = ({ assistant, size }) => {
  const avatar =
    assistantRuntimeKey(assistant).toLowerCase() === 'aionrs'
      ? ({ kind: 'image', value: workMateLogo } as const)
      : resolveAssistantAvatar(assistant.avatar);
  return (
    <span
      className='inline-flex shrink-0 items-center justify-center overflow-hidden rounded-999px bg-fill-2'
      style={{ width: size, height: size }}
    >
      {avatar.kind === 'image' ? (
        <ThemedLogo src={avatar.value} alt='' className='object-contain' style={{ width: size, height: size }} />
      ) : avatar.kind === 'emoji' ? (
        <span style={{ fontSize: size * 0.7, lineHeight: 1 }}>{avatar.value}</span>
      ) : (
        <Robot theme='outline' size={size * 0.7} />
      )}
    </span>
  );
};

export type GuidAgentPickerProps = {
  assistants: Assistant[];
  selectedAssistantId?: string | null;
  localeKey: string;
  onSelectAssistant: (assistantId: string) => void;
  /** C5 readiness keyed by runtime agent id; empty on older cores. */
  preflightByAgent?: Map<string, AgentPreflight>;
};

/**
 * 3.0 V6: the agent is one pill in the composer instead of a strip above it.
 * The menu keeps the user's assistant order, searches like Agent settings,
 * and flags runtimes whose preflight is not a pass.
 */
const GuidAgentPicker: React.FC<GuidAgentPickerProps> = ({
  assistants,
  selectedAssistantId,
  localeKey,
  onSelectAssistant,
  preflightByAgent,
}) => {
  const { t } = useTranslation();
  const { assistantOrder } = useAssistantOrder();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const enabled = useMemo(() => selectableAssistants(assistants, assistantOrder), [assistantOrder, assistants]);
  const runtimeCatalog = useManagedAgentRuntimeCatalog();
  const searchTextById = useMemo(() => {
    const map = new Map<string, string>();
    for (const agent of runtimeCatalog) map.set(agent.id, managedAgentSearchText(agent, localeKey));
    return map;
  }, [localeKey, runtimeCatalog]);
  const showSearch = enabled.length > AGENT_PICKER_SEARCH_THRESHOLD;
  const query = showSearch ? search.trim().toLowerCase() : '';
  const filtered = query
    ? enabled.filter((assistant) =>
        assistantMatchesSearch(
          assistant,
          localeKey,
          query,
          assistant.agent_id ? searchTextById.get(assistant.agent_id) : undefined
        )
      )
    : enabled;

  if (enabled.length === 0) return null;
  const selected = enabled.find((assistant) => assistant.id === selectedAssistantId) ?? null;
  const labelOf = (assistant: Assistant) => assistant.name_i18n?.[localeKey] || assistant.name;
  const selectedPreflight = selected?.agent_id ? preflightByAgent?.get(selected.agent_id) : undefined;

  const menu = (
    <div
      data-testid='assistant-overflow-panel'
      className='w-280px max-w-[calc(100vw-32px)] p-4px rd-[var(--wm-radius-card)] border border-solid border-wm-border-default shadow-lg'
      style={{ background: 'var(--color-bg-popup)' }}
    >
      {showSearch ? (
        <div className='px-4px pt-2px pb-6px'>
          <WorkMateInlineSearchInput
            value={search}
            onChange={setSearch}
            placeholder={t('guid.agentPicker.search')}
            data-testid='guid-agent-picker-search'
          />
        </div>
      ) : null}
      <div className='max-h-320px overflow-y-auto' role='listbox' aria-label={t('guid.agentPicker.label')}>
        {filtered.length === 0 ? (
          <div className='px-10px py-12px text-12px text-wm-text-tertiary'>{t('guid.agentPicker.noMatch')}</div>
        ) : (
          filtered.map((assistant) => {
            const isSelected = assistant.id === selectedAssistantId;
            const preflight = assistant.agent_id ? preflightByAgent?.get(assistant.agent_id) : undefined;
            return (
              <button
                key={assistant.id}
                type='button'
                role='option'
                aria-selected={isSelected}
                data-testid={`assistant-overflow-${assistant.id}`}
                data-assistant-id={assistant.id}
                data-assistant-backend={assistantRuntimeKey(assistant)}
                data-assistant-selected={isSelected ? 'true' : 'false'}
                onClick={() => {
                  onSelectAssistant(assistant.id);
                  setOpen(false);
                  setSearch('');
                }}
                className={classNames(
                  'w-full flex items-center gap-8px px-8px py-6px rd-[var(--wm-radius-control)] border-0 cursor-pointer text-start text-13px transition-colors duration-120',
                  isSelected
                    ? 'bg-wm-accent-subtle text-wm-text-primary'
                    : 'bg-transparent text-wm-text-secondary hover:bg-wm-raised hover:text-wm-text-primary'
                )}
              >
                <AssistantAvatar assistant={assistant} size={20} />
                <span className='min-w-0 flex-1 truncate'>{labelOf(assistant)}</span>
                {preflight && preflight.level !== 'pass' ? (
                  <PreflightBadge preflight={preflight} showFix={false} />
                ) : null}
                {isSelected ? <Check theme='outline' size={14} className='shrink-0 text-wm-accent' /> : null}
              </button>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <Dropdown
      trigger='click'
      position='tl'
      popupVisible={open}
      onVisibleChange={(visible) => {
        setOpen(visible);
        if (!visible) setSearch('');
      }}
      droplist={menu}
    >
      <Button
        className='sendbox-model-btn guid-config-btn'
        shape='round'
        size='small'
        data-testid='assistant-more-btn'
        data-assistant-id={selected?.id}
        data-assistant-selected={selected ? 'true' : undefined}
        aria-label={t('guid.agentPicker.label')}
        aria-haspopup='listbox'
        aria-expanded={open}
      >
        <span className='flex items-center gap-6px min-w-0'>
          {selected ? (
            <AssistantAvatar assistant={selected} size={16} />
          ) : (
            <Robot theme='outline' size='14' fill={iconColors.secondary} className='shrink-0' />
          )}
          <span className='guid-model-label max-w-160px truncate'>
            {selected ? labelOf(selected) : t('guid.agentPicker.choose')}
          </span>
          {selectedPreflight && selectedPreflight.level !== 'pass' ? (
            <span
              className='inline-block w-6px h-6px rd-full shrink-0'
              data-testid='guid-agent-picker-preflight-dot'
              style={{
                background:
                  selectedPreflight.level === 'fail' ? 'var(--wm-status-failed)' : 'var(--wm-status-needs-you)',
              }}
              aria-label={t(`agent.agentCenter.preflight.level.${selectedPreflight.level}`)}
            />
          ) : null}
          <Down theme='outline' size='12' fill={iconColors.secondary} className='shrink-0' />
        </span>
      </Button>
    </Dropdown>
  );
};

export default GuidAgentPicker;
