/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { SWRConfig } from 'swr';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendHttpError } from '@/common/adapter/httpBridge';
import type { SquadBlueprint } from '@/common/types/agent/squad';

const bridge = vi.hoisted(() => ({
  squads: {
    listBlueprints: { invoke: vi.fn() },
    getBlueprint: { invoke: vi.fn() },
    createFromBlueprint: { invoke: vi.fn() },
    launchBlueprint: { invoke: vi.fn() },
  },
  application: {
    systemInfo: { invoke: vi.fn() },
  },
  dialog: {
    showOpen: { invoke: vi.fn() },
  },
}));
const arco = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn(), warning: vi.fn() }));
const navigate = vi.hoisted(() => vi.fn());

vi.mock('@/common', () => ({ ipcBridge: bridge }));
vi.mock('@renderer/hooks/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key}:${JSON.stringify(opts)}` : key),
  }),
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }));
vi.mock('@arco-design/web-react', async (orig) => {
  const actual = await orig<typeof import('@arco-design/web-react')>();
  return {
    ...actual,
    Message: { ...actual.Message, error: arco.error, success: arco.success, warning: arco.warning },
  };
});

import SquadBlueprintsSection from '@/renderer/pages/agent-center/squad/SquadBlueprintsSection';

const readyBlueprint = (): SquadBlueprint => ({
  id: 'feature-delivery',
  name: 'Feature Delivery Squad',
  description: 'Plan, implement, review, and verify a feature end-to-end.',
  category: 'engineering',
  recommended_leader_mode: 'route_only',
  suggested_leader_mode: 'route_only',
  suggested_leader_assistant_id: 'lead-1',
  roles: [
    {
      role_title: 'Implementer',
      role_description: 'Writes production code and unit tests.',
      max_parallel: 2,
      suggested_assistant_id: 'eng-1',
    },
    {
      role_title: 'Reviewer',
      role_description: 'Reviews diff and checks regressions.',
      max_parallel: 1,
      suggested_assistant_id: 'rev-1',
    },
  ],
  starter_tasks: [
    { subject: 'Scope & plan', description: 'Break down work', owner_role: 'Leader', depends_on: [] },
    { subject: 'Implement changes', description: 'Build feature', owner_role: 'Implementer', depends_on: [0] },
    { subject: 'Code review', description: 'Verify quality', owner_role: 'Reviewer', depends_on: [1] },
  ],
  ready: true,
  missing_assistants: 0,
});

const fallbackBlueprint = (): SquadBlueprint => ({
  ...readyBlueprint(),
  id: 'incident-response',
  name: 'Incident Response Squad',
  category: 'operations',
  recommended_leader_mode: 'route_only',
  suggested_leader_mode: 'route_and_work',
});

const missingBlueprint = (): SquadBlueprint => ({
  ...readyBlueprint(),
  id: 'release-train',
  name: 'Release Train Squad',
  category: 'release',
  suggested_leader_assistant_id: 'lead-1',
  roles: [
    {
      role_title: 'Release Manager',
      role_description: 'Coordinates cut',
      max_parallel: 1,
      suggested_assistant_id: null,
    },
  ],
  ready: false,
  missing_assistants: 1,
});

const assistants = [
  { id: 'lead-1', name: 'Claude Lead' },
  { id: 'eng-1', name: 'Codex Builder' },
  { id: 'rev-1', name: 'Gemini Reviewer' },
];

const renderSection = (onTemplateCreated = vi.fn()) =>
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <SquadBlueprintsSection assistants={assistants} onTemplateCreated={onTemplateCreated} />
    </SWRConfig>
  );

describe('SquadBlueprintsSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    bridge.application.systemInfo.invoke.mockResolvedValue({ workDir: '/workspace/demo' });
  });

  it('renders blueprints with live readiness badges, role roster, and starter task DAG preview', async () => {
    bridge.squads.listBlueprints.invoke.mockResolvedValue([readyBlueprint(), fallbackBlueprint(), missingBlueprint()]);
    renderSection();

    const cards = await screen.findAllByTestId('squad-blueprint-card');
    expect(cards).toHaveLength(3);

    // Ready card
    expect(within(cards[0]).getByTestId('squad-blueprint-readiness').textContent).toBe(
      'agent.agentCenter.squad.blueprints.readiness.ready'
    );
    expect(within(cards[0]).getByTestId('squad-blueprint-roles').textContent).toContain('Claude Lead');
    expect(within(cards[0]).getByTestId('squad-blueprint-roles').textContent).toContain('Codex Builder');
    expect(within(cards[0]).getByTestId('squad-blueprint-tasks').textContent).toContain('#1');
    expect(within(cards[0]).getByTestId('squad-blueprint-tasks').textContent).toContain('Scope & plan');
    expect(within(cards[0]).getByTestId('squad-blueprint-tasks').textContent).toContain('← #1');

    // Fallback card
    expect(within(cards[1]).getByTestId('squad-blueprint-readiness').textContent).toBe(
      'agent.agentCenter.squad.blueprints.readiness.fallback'
    );

    // Missing card disables launch & save actions
    expect(within(cards[2]).getByTestId('squad-blueprint-readiness').textContent).toBe(
      'agent.agentCenter.squad.blueprints.readiness.missing:{"count":1}'
    );
    expect((within(cards[2]).getByTestId('squad-blueprint-launch-btn') as HTMLButtonElement).disabled).toBe(true);
    expect((within(cards[2]).getByTestId('squad-blueprint-save-btn') as HTMLButtonElement).disabled).toBe(true);

    // Category filter narrows cards
    fireEvent.click(screen.getByTestId('squad-blueprint-filter-operations'));
    expect(screen.getAllByTestId('squad-blueprint-card')).toHaveLength(1);
    expect(screen.getByText('Incident Response Squad')).toBeTruthy();
  });

  it('opens the detail drawer and fetches live blueprint details via GET /api/squads/blueprints/{id}', async () => {
    const bp = readyBlueprint();
    bridge.squads.listBlueprints.invoke.mockResolvedValue([bp]);
    bridge.squads.getBlueprint.invoke.mockResolvedValue(bp);
    renderSection();

    fireEvent.click(await screen.findByTestId('squad-blueprint-detail-btn'));
    await waitFor(() => expect(bridge.squads.getBlueprint.invoke).toHaveBeenCalledWith({ id: 'feature-delivery' }));
    const drawer = await screen.findByTestId('squad-blueprint-detail-drawer');
    expect(drawer.textContent).toContain('Writes production code and unit tests.');
    expect(drawer.textContent).toContain('Code review');
  });

  it('launches a workflow via POST /launch with default workspace and navigates to the spawned team', async () => {
    bridge.squads.listBlueprints.invoke.mockResolvedValue([readyBlueprint()]);
    bridge.squads.launchBlueprint.invoke.mockResolvedValue({
      blueprint_id: 'feature-delivery',
      squad_template: { id: 'sq-new', name: 'Feature Delivery Squad' },
      work_item_id: 'wi-42',
      team: { id: 'team-99', name: 'OAuth Rollout' },
      worktree: null,
      seeded_tasks: [{ id: 't1' }, { id: 't2' }, { id: 't3' }],
    });
    const onTemplateCreated = vi.fn();
    renderSection(onTemplateCreated);

    fireEvent.click(await screen.findByTestId('squad-blueprint-launch-btn'));
    const goalInput = await screen.findByTestId('squad-blueprint-launch-goal');
    await waitFor(() =>
      expect((screen.getByTestId('squad-blueprint-launch-workspace') as HTMLInputElement).value).toBe('/workspace/demo')
    );

    fireEvent.change(goalInput, { target: { value: 'Implement OAuth PKCE login' } });
    fireEvent.change(screen.getByTestId('squad-blueprint-launch-title'), { target: { value: 'OAuth Rollout' } });
    fireEvent.change(screen.getByTestId('squad-blueprint-launch-notes'), {
      target: { value: 'Keep legacy tokens valid' },
    });
    fireEvent.click(screen.getByTestId('squad-blueprint-launch-submit'));

    await waitFor(() =>
      expect(bridge.squads.launchBlueprint.invoke).toHaveBeenCalledWith({
        id: 'feature-delivery',
        input: {
          objective: 'Implement OAuth PKCE login\n\nKeep legacy tokens valid',
          title: 'OAuth Rollout',
          workspace: '/workspace/demo',
          create_work_item: true,
          seed_starter_tasks: true,
        },
      })
    );
    expect(arco.success).toHaveBeenCalledWith(
      'agent.agentCenter.squad.blueprints.launch.launchedWithWorkItem:{"team":"OAuth Rollout","tasks":3}'
    );
    expect(onTemplateCreated).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/team/team-99');
  });

  it('saves a blueprint as a Squad template via POST /create and refreshes the list', async () => {
    bridge.squads.listBlueprints.invoke.mockResolvedValue([readyBlueprint()]);
    bridge.squads.createFromBlueprint.invoke.mockResolvedValue({
      id: 'sq-created',
      name: 'Feature Delivery Squad',
    });
    const onTemplateCreated = vi.fn();
    renderSection(onTemplateCreated);

    fireEvent.click(await screen.findByTestId('squad-blueprint-save-btn'));
    await waitFor(() =>
      expect(bridge.squads.createFromBlueprint.invoke).toHaveBeenCalledWith({ id: 'feature-delivery' })
    );
    expect(arco.success).toHaveBeenCalledWith(
      'agent.agentCenter.squad.blueprints.savedAsTemplate:{"name":"Feature Delivery Squad"}'
    );
    expect(onTemplateCreated).toHaveBeenCalledTimes(1);
  });

  it('degrades gracefully on 404 or 501 from older Core builds without crashing', async () => {
    bridge.squads.listBlueprints.invoke.mockRejectedValue(
      new BackendHttpError({
        method: 'GET',
        path: '/api/squads/blueprints',
        status: 404,
        body: { success: false, error: 'Not Found' },
      })
    );
    renderSection();

    const unavailable = await screen.findByTestId('squad-blueprints-unavailable');
    expect(unavailable.textContent).toContain('agent.agentCenter.squad.blueprints.unavailableTitle');
    expect(screen.queryByTestId('squad-blueprints-error')).toBeNull();
  });
});
