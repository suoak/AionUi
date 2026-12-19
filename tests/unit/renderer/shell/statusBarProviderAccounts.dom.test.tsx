/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ProviderAccountView,
  ProviderAccountsListResponse,
  ProviderGroupView,
} from '@/common/types/provider/providerAccountApi';

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  list: vi.fn(),
  activate: vi.fn(),
  refresh: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
}));

vi.mock('react-router-dom', () => ({ useNavigate: () => mocks.navigate }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options ? `${key}:${Object.values(options).map(String).join(',')}` : key,
    i18n: { language: 'en-US' },
  }),
}));
vi.mock('@/common/adapter/ipcBridge', () => ({
  providerAccounts: {
    list: { invoke: mocks.list },
    activate: { invoke: mocks.activate },
    refresh: { invoke: mocks.refresh },
  },
}));
vi.mock('@arco-design/web-react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@arco-design/web-react')>();
  return {
    ...actual,
    Message: { ...actual.Message, success: mocks.success, warning: mocks.warning, error: mocks.error },
  };
});

import StatusBarProviderAccountsPill from '@/renderer/components/layout/StatusBar/StatusBarProviderAccountsPill';
import {
  quotaLevel,
  readRestartRequirement,
  summarizeForPill,
} from '@/renderer/components/layout/StatusBar/providerAccountStatus';

function account(overrides: Partial<ProviderAccountView> & { id: string }): ProviderAccountView {
  return {
    provider: 'openai',
    kind: 'cli_managed',
    label: overrides.id,
    auth_state: 'signed_in',
    models_available: [],
    is_active: false,
    warnings: [],
    supported_actions: ['refresh', 'activate'],
    ...overrides,
  };
}

function group(overrides: Partial<ProviderGroupView> & { provider: string }): ProviderGroupView {
  return {
    display_name: overrides.provider,
    accounts: [],
    capabilities: {
      can_add_managed: true,
      can_add_api_key: true,
      can_login: true,
      can_logout: true,
      can_switch: true,
      can_test: true,
      multi_account_mode: 'isolated_home',
    },
    ...overrides,
  };
}

function fixture(): ProviderAccountsListResponse {
  return {
    active_selections: { codex: 'oa-work', claude: 'cl-main' },
    priority_notes: [],
    groups: [
      group({
        provider: 'openai',
        display_name: 'ChatGPT / OpenAI',
        accounts: [
          account({
            id: 'oa-work',
            label: 'Work Plus',
            is_active: true,
            quota: { windows: [{ label: '5h', used_percent: 42, resets_at: 1797667200 }] },
          }),
          account({
            id: 'oa-personal',
            label: 'Personal',
            quota: { windows: [{ label: '5h', used_percent: 10 }] },
          }),
        ],
      }),
      group({
        provider: 'anthropic',
        display_name: 'Claude',
        accounts: [
          account({
            id: 'cl-main',
            provider: 'anthropic',
            label: 'Claude Main',
            is_active: true,
            quota: { windows: [{ label: 'weekly', used_percent: 83 }] },
          }),
        ],
      }),
    ],
  };
}

function httpError(status: number): Error {
  return Object.assign(new Error(`Backend GET /api/provider-accounts failed (${status})`), {
    name: 'BackendHttpError',
    status,
    code: 'HTTP_ERROR',
  });
}

async function openPopover() {
  const pill = await screen.findByTestId('status-bar-provider-accounts');
  fireEvent.click(pill);
  return screen.findByTestId('status-bar-provider-accounts-popover');
}

describe('StatusBarProviderAccountsPill', () => {
  beforeEach(() => {
    mocks.navigate.mockReset();
    mocks.list.mockReset();
    mocks.activate.mockReset();
    mocks.refresh.mockReset();
    mocks.success.mockReset();
    mocks.warning.mockReset();
    mocks.error.mockReset();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('renders real provider groups, the active account and quota windows from providerAccounts.list', async () => {
    mocks.list.mockResolvedValue(fixture());
    render(<StatusBarProviderAccountsPill />);
    const pill = await screen.findByTestId('status-bar-provider-accounts');
    expect(mocks.list).toHaveBeenCalled();
    // Highest usage across active accounts: Claude 83% (warning), OpenAI active 42%.
    expect(screen.getByTestId('status-bar-provider-accounts-primary').textContent).toBe(
      'common.statusBar.providerAccounts.usedPercent:83'
    );
    expect(pill).toHaveAttribute('data-quota-level', 'warning');

    const popover = await openPopover();
    const openai = within(popover).getByTestId('status-bar-provider-group-openai');
    expect(openai.textContent).toContain('ChatGPT / OpenAI');
    expect(within(openai).getByTestId('status-bar-provider-active-openai').textContent).toContain('Work Plus');
    expect(openai.textContent).toContain('common.statusBar.providerAccounts.usedPercent:42');
    expect(openai.textContent).toContain('common.statusBar.providerAccounts.resetsAt');
    expect(within(openai).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '42');
    const claude = within(popover).getByTestId('status-bar-provider-group-anthropic');
    expect(within(claude).getByTestId('status-bar-provider-active-anthropic').textContent).toContain('Claude Main');
    expect(within(popover).getByTestId('status-bar-provider-account-oa-personal')).toBeTruthy();
  });

  it('highlights danger at >= 95% and stays normal below 80%', async () => {
    const data = fixture();
    data.groups[1].accounts[0].quota = { windows: [{ used_percent: 96 }] };
    mocks.list.mockResolvedValue(data);
    const { unmount } = render(<StatusBarProviderAccountsPill />);
    await screen.findByTestId('status-bar-provider-accounts');
    expect(screen.getByTestId('status-bar-provider-accounts')).toHaveAttribute('data-quota-level', 'danger');
    unmount();

    const calm = fixture();
    calm.groups[1].accounts[0].quota = { windows: [{ used_percent: 79 }] };
    mocks.list.mockResolvedValue(calm);
    render(<StatusBarProviderAccountsPill />);
    await screen.findByTestId('status-bar-provider-accounts');
    expect(screen.getByTestId('status-bar-provider-accounts')).toHaveAttribute('data-quota-level', 'normal');
    expect(screen.getByTestId('status-bar-provider-accounts-primary').textContent).toBe(
      'common.statusBar.providerAccounts.usedPercent:79'
    );
  });

  it('shows the active account label honestly when quota is unavailable, never a fabricated 0%', async () => {
    const data = fixture();
    data.groups = [
      group({
        provider: 'openai',
        display_name: 'ChatGPT / OpenAI',
        accounts: [account({ id: 'oa-work', label: 'Work Plus', is_active: true })],
      }),
    ];
    mocks.list.mockResolvedValue(data);
    render(<StatusBarProviderAccountsPill />);
    await screen.findByTestId('status-bar-provider-accounts');
    expect(screen.getByTestId('status-bar-provider-accounts-primary').textContent).toBe('Work Plus');
    expect(screen.getByTestId('status-bar-provider-accounts').textContent).not.toContain('0%');

    const popover = await openPopover();
    expect(within(popover).getByTestId('status-bar-provider-quota-unavailable-oa-work').textContent).toBe(
      'common.statusBar.providerAccounts.quotaUnavailable'
    );
    expect(within(popover).queryByRole('progressbar')).toBeNull();
  });

  it('switches the active account through providerAccounts.activate and reloads the list', async () => {
    const data = fixture();
    const switched = fixture();
    switched.groups[0].accounts[0].is_active = false;
    switched.groups[0].accounts[1].is_active = true;
    let activated = false;
    mocks.list.mockImplementation(() => Promise.resolve(activated ? switched : data));
    mocks.activate.mockImplementation(() => {
      activated = true;
      return Promise.resolve(switched.groups[0].accounts[1]);
    });
    render(<StatusBarProviderAccountsPill />);
    const popover = await openPopover();
    const before = mocks.list.mock.calls.length;
    fireEvent.click(within(popover).getByTestId('status-bar-provider-switch-oa-personal'));
    await waitFor(() => expect(mocks.activate).toHaveBeenCalledWith({ id: 'oa-personal' }));
    await waitFor(() => expect(mocks.list.mock.calls.length).toBeGreaterThan(before));
    await waitFor(() =>
      expect(
        within(screen.getByTestId('status-bar-provider-accounts-popover')).getByTestId(
          'status-bar-provider-active-openai'
        ).textContent
      ).toContain('Personal')
    );
    expect(mocks.success).toHaveBeenCalledWith('common.statusBar.providerAccounts.switched:Personal');
    expect(screen.getByTestId('status-bar-provider-accounts-feedback').textContent).toContain(
      'common.statusBar.providerAccounts.switched:Personal'
    );
  });

  it('reports restart-required feedback when activate returns restart metadata', async () => {
    mocks.list.mockResolvedValue(fixture());
    mocks.activate.mockResolvedValue({ ...fixture().groups[0].accounts[1], restart_required: true });
    render(<StatusBarProviderAccountsPill />);
    const popover = await openPopover();
    fireEvent.click(within(popover).getByTestId('status-bar-provider-switch-oa-personal'));
    await waitFor(() =>
      expect(mocks.warning).toHaveBeenCalledWith('common.statusBar.providerAccounts.switchedRestart:Personal')
    );
  });

  it('reads Core #337 restart_required_session_count and reports the session count', async () => {
    mocks.list.mockResolvedValue(fixture());
    mocks.activate.mockResolvedValue({
      ...fixture().groups[0].accounts[1],
      restart_required_session_ids: ['conv-a', 'conv-b'],
      restart_required_session_count: 2,
    });
    render(<StatusBarProviderAccountsPill />);
    const popover = await openPopover();
    fireEvent.click(within(popover).getByTestId('status-bar-provider-switch-oa-personal'));
    await waitFor(() =>
      expect(mocks.warning).toHaveBeenCalledWith('common.statusBar.providerAccounts.switchedRestartCount:Personal,2')
    );
  });

  it('treats a Core #337 zero restart count as a normal switch', async () => {
    mocks.list.mockResolvedValue(fixture());
    mocks.activate.mockResolvedValue({
      ...fixture().groups[0].accounts[1],
      restart_required_session_ids: [],
      restart_required_session_count: 0,
    });
    render(<StatusBarProviderAccountsPill />);
    const popover = await openPopover();
    fireEvent.click(within(popover).getByTestId('status-bar-provider-switch-oa-personal'));
    await waitFor(() =>
      expect(mocks.success).toHaveBeenCalledWith('common.statusBar.providerAccounts.switched:Personal')
    );
    expect(mocks.warning).not.toHaveBeenCalled();
  });

  it('shows an honest error when activate fails', async () => {
    mocks.list.mockResolvedValue(fixture());
    mocks.activate.mockRejectedValue(Object.assign(new Error('switch rejected'), { status: 409 }));
    render(<StatusBarProviderAccountsPill />);
    const popover = await openPopover();
    fireEvent.click(within(popover).getByTestId('status-bar-provider-switch-oa-personal'));
    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith('switch rejected'));
    expect(screen.getByTestId('status-bar-provider-accounts-feedback').textContent).toBe('switch rejected');
  });

  it('offers no switch when the provider cannot switch accounts', async () => {
    const data = fixture();
    data.groups[0].capabilities.can_switch = false;
    mocks.list.mockResolvedValue(data);
    render(<StatusBarProviderAccountsPill />);
    const popover = await openPopover();
    expect(within(popover).getByTestId('status-bar-provider-account-oa-personal')).toBeTruthy();
    expect(within(popover).queryByTestId('status-bar-provider-switch-oa-personal')).toBeNull();
  });

  it('refreshes active account quotas through providerAccounts.refresh and reloads', async () => {
    mocks.list.mockResolvedValue(fixture());
    mocks.refresh.mockResolvedValue({});
    render(<StatusBarProviderAccountsPill />);
    const popover = await openPopover();
    fireEvent.click(within(popover).getByTestId('status-bar-provider-accounts-refresh'));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(2));
    expect(mocks.refresh).toHaveBeenCalledWith({ id: 'oa-work' });
    expect(mocks.refresh).toHaveBeenCalledWith({ id: 'cl-main' });
  });

  it('navigates to the provider accounts settings page from the footer', async () => {
    mocks.list.mockResolvedValue(fixture());
    render(<StatusBarProviderAccountsPill />);
    const popover = await openPopover();
    fireEvent.click(within(popover).getByTestId('status-bar-provider-accounts-manage'));
    expect(mocks.navigate).toHaveBeenCalledWith('/settings/provider-accounts');
  });

  it.each([404, 405, 501])('hides the pill cleanly when the endpoint answers %i (older Core)', async (status) => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.list.mockRejectedValue(httpError(status));
    const { container } = render(<StatusBarProviderAccountsPill />);
    await waitFor(() => expect(mocks.list).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByTestId('status-bar-provider-accounts')).toBeNull();
    expect(container.textContent).toBe('');
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('hides the pill when the list request fails for another reason', async () => {
    mocks.list.mockRejectedValue(new Error('network down'));
    render(<StatusBarProviderAccountsPill />);
    await waitFor(() => expect(mocks.list).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByTestId('status-bar-provider-accounts')).toBeNull();
  });

  it('keeps a narrow-window friendly compact layout: secondary label hidden on small widths, truncated text', async () => {
    mocks.list.mockResolvedValue(fixture());
    render(
      <div style={{ width: 320 }}>
        <StatusBarProviderAccountsPill />
      </div>
    );
    await screen.findByTestId('status-bar-provider-accounts');
    const secondary = screen.getByTestId('status-bar-provider-accounts-secondary');
    expect(secondary.className).toContain('hidden');
    expect(secondary.className).toContain('md:inline');
    expect(secondary.className).toContain('truncate');
    expect(screen.getByTestId('status-bar-provider-accounts-primary').className).toContain('truncate');
    expect(screen.getByTestId('status-bar-provider-accounts').className).toContain('max-w-200px');
  });
});

describe('providerAccountStatus helpers', () => {
  it('classifies quota levels at the 80% and 95% thresholds', () => {
    expect(quotaLevel(79)).toBe('normal');
    expect(quotaLevel(80)).toBe('warning');
    expect(quotaLevel(94)).toBe('warning');
    expect(quotaLevel(95)).toBe('danger');
  });

  it('never fabricates quota for accounts without windows', () => {
    const data = fixture();
    for (const g of data.groups) for (const a of g.accounts) a.quota = undefined;
    expect(summarizeForPill(data)).toEqual({ kind: 'account', activeCount: 2, activeLabel: null });
    expect(summarizeForPill(null)).toEqual({ kind: 'none' });
  });

  it('reads restart metadata defensively', () => {
    expect(readRestartRequirement({ id: 'x' })).toEqual({ required: false, sessionCount: null });
    expect(readRestartRequirement({ sessions_requiring_restart: ['c1', 'c2'] })).toEqual({
      required: true,
      sessionCount: 2,
    });
    expect(readRestartRequirement(null)).toEqual({ required: false, sessionCount: null });
    expect(
      readRestartRequirement({ id: 'x', restart_required_session_ids: ['c1', 'c2'], restart_required_session_count: 2 })
    ).toEqual({ required: true, sessionCount: 2 });
    expect(
      readRestartRequirement({ id: 'x', restart_required_session_ids: [], restart_required_session_count: 0 })
    ).toEqual({ required: false, sessionCount: 0 });
    expect(readRestartRequirement({ id: 'x', restart_required_session_ids: ['c1'] })).toEqual({
      required: true,
      sessionCount: 1,
    });
  });
});
