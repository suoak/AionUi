/**
 * @license
 * Copyright 2026 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { ConfigProvider } from '@arco-design/web-react';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { AgentPreflight } from '@/common/types/agent/agentPreflight';
import type { Assistant } from '@/common/types/agent/assistantTypes';
import GuidAgentPicker, { AGENT_PICKER_SEARCH_THRESHOLD } from '@/renderer/pages/guid/components/GuidAgentPicker';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue || key,
  }),
}));

vi.mock('@/renderer/utils/platform', () => ({
  resolveExtensionAssetUrl: vi.fn(() => null),
}));

vi.mock('@/renderer/hooks/agent/useManagedAgents', () => ({
  useManagedAgentRuntimeCatalog: () => [
    { id: 'agent-antigravity', name: 'Antigravity', backend: 'antigravity', command: 'agy' },
  ],
}));

function mk(id: string, name: string, source: Assistant['source'], sortOrder: number, extra: Partial<Assistant> = {}) {
  return {
    id,
    source,
    name,
    name_i18n: {},
    description_i18n: {},
    enabled: true,
    sort_order: sortOrder,
    preset_agent_type: 'claude',
    enabled_skills: [],
    custom_skill_names: [],
    disabled_builtin_skills: [],
    context_i18n: {},
    prompts: [],
    prompts_i18n: {},
    models: [],
    agent_status: 'online',
    team_selectable: true,
    deletable: source === 'user',
    ...extra,
  } as Assistant;
}

const renderPicker = (props: Partial<React.ComponentProps<typeof GuidAgentPicker>> = {}) =>
  render(
    <ConfigProvider>
      <GuidAgentPicker
        assistants={[mk('writer', 'Writer', 'user', 10), mk('cowork', 'Cowork', 'builtin', 20)]}
        selectedAssistantId='cowork'
        localeKey='en-US'
        onSelectAssistant={vi.fn()}
        {...props}
      />
    </ConfigProvider>
  );

const optionIds = () => screen.getAllByRole('option').map((node) => node.getAttribute('data-assistant-id'));

describe('GuidAgentPicker', () => {
  it('shows the selected assistant on the pill and marks it selected for e2e helpers', () => {
    renderPicker();
    const trigger = screen.getByTestId('assistant-more-btn');
    expect(trigger).toHaveTextContent('Cowork');
    expect(trigger).toHaveAttribute('data-assistant-id', 'cowork');
    expect(trigger).toHaveAttribute('data-assistant-selected', 'true');
  });

  it('asks the user to choose when nothing is selected', () => {
    renderPicker({ selectedAssistantId: null });
    expect(screen.getByTestId('assistant-more-btn')).toHaveTextContent('guid.agentPicker.choose');
  });

  it('reports the real assistant id and closes after a pick', () => {
    const onSelectAssistant = vi.fn();
    renderPicker({ onSelectAssistant });
    fireEvent.click(screen.getByTestId('assistant-more-btn'));
    fireEvent.click(screen.getByTestId('assistant-overflow-writer'));
    expect(onSelectAssistant).toHaveBeenCalledWith('writer');
  });

  it('orders by group then sort_order (generated, user, then official)', () => {
    renderPicker({
      selectedAssistantId: null,
      assistants: [
        mk('late', 'Late', 'user', 90),
        mk('official', 'Official', 'builtin', 1),
        mk('early', 'Early', 'user', 5),
        mk('bare', 'CSBU WorkMate', 'generated', 10, { preset_agent_type: 'aionrs' }),
      ],
    });
    fireEvent.click(screen.getByTestId('assistant-more-btn'));
    expect(optionIds()).toEqual(['bare', 'early', 'late', 'official']);
  });

  it('prefers localized names for the active locale', () => {
    renderPicker({
      selectedAssistantId: 'paper',
      localeKey: 'zh-CN',
      assistants: [mk('paper', 'Academic Paper', 'builtin', 1, { name_i18n: { 'zh-CN': '学术论文助手' } })],
    });
    expect(screen.getByTestId('assistant-more-btn')).toHaveTextContent('学术论文助手');
    expect(screen.queryByText('Academic Paper')).not.toBeInTheDocument();
  });

  it('hides search for short lists', () => {
    renderPicker();
    fireEvent.click(screen.getByTestId('assistant-more-btn'));
    expect(screen.queryByTestId('guid-agent-picker-search')).not.toBeInTheDocument();
  });

  it('searches long lists by runtime agent command (ag → agy → Antigravity)', () => {
    const fillers = Array.from({ length: AGENT_PICKER_SEARCH_THRESHOLD + 2 }, (_, index) =>
      mk(`filler-${index}`, `Filler ${index}`, 'builtin', index + 1)
    );
    const antigravity = mk('antigravity', 'Antigravity', 'builtin', 99, { agent_id: 'agent-antigravity' });
    renderPicker({ selectedAssistantId: null, assistants: [...fillers, antigravity] });
    fireEvent.click(screen.getByTestId('assistant-more-btn'));
    fireEvent.change(screen.getByPlaceholderText('guid.agentPicker.search'), { target: { value: 'ag' } });
    expect(optionIds()).toEqual(['antigravity']);

    fireEvent.change(screen.getByPlaceholderText('guid.agentPicker.search'), { target: { value: 'zzz' } });
    expect(screen.getByText('guid.agentPicker.noMatch')).toBeInTheDocument();
  });

  it('flags a runtime whose preflight is not a pass', () => {
    const preflight: AgentPreflight = {
      id: 'agent-claude',
      name: 'Claude',
      backend: 'claude',
      level: 'fail',
      ready: false,
      checks: [],
    } as unknown as AgentPreflight;
    renderPicker({
      assistants: [mk('cowork', 'Cowork', 'builtin', 20, { agent_id: 'agent-claude' })],
      preflightByAgent: new Map([['agent-claude', preflight]]),
    });
    expect(screen.getByTestId('guid-agent-picker-preflight-dot')).toBeInTheDocument();
  });

  it('renders nothing for an empty catalog and recovers on re-render', () => {
    const { rerender, container } = render(
      <GuidAgentPicker assistants={[]} selectedAssistantId={null} localeKey='en-US' onSelectAssistant={vi.fn()} />
    );
    expect(container).toBeEmptyDOMElement();
    expect(() =>
      rerender(
        <GuidAgentPicker
          assistants={[mk('cowork', 'Cowork', 'builtin', 20)]}
          selectedAssistantId='cowork'
          localeKey='en-US'
          onSelectAssistant={vi.fn()}
        />
      )
    ).not.toThrow();
    expect(screen.getByTestId('assistant-more-btn')).toBeInTheDocument();
  });
});
