/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Message } from '@arco-design/web-react';
import { ProviderAccountsSettingsContent } from '@/renderer/pages/settings/ProviderAccountsSettings';
import {
  restartRequiredSessionCount,
  supportsQuotaAutoFailover,
} from '@/renderer/pages/settings/ProviderAccountsSettings/providerFailoverHelpers';
import { providerAccounts } from '@/common/adapter/ipcBridge';
import type {
  ActivateProviderAccountResponse,
  ProviderAccountsListResponse,
} from '@/common/types/provider/providerAccountApi';

vi.mock('@/common/adapter/ipcBridge', () => ({
  providerAccounts: {
    list: { invoke: vi.fn() },
    create: { invoke: vi.fn() },
    update: { invoke: vi.fn() },
    remove: { invoke: vi.fn() },
    refresh: { invoke: vi.fn() },
    activate: { invoke: vi.fn() },
    login: { invoke: vi.fn() },
    cancelLogin: { invoke: vi.fn() },
    logout: { invoke: vi.fn() },
    test: { invoke: vi.fn() },
    updatePolicy: { invoke: vi.fn() },
  },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      if (!opts) return key;
      const parts = ['label', 'provider', 'count'].filter((k) => k in opts).map((k) => String(opts[k]));
      return parts.length ? `${key}:${parts.join('|')}` : key;
    },
  }),
}));

const caps = (canSwitch: boolean) => ({
  can_add_managed: canSwitch,
  can_add_api_key: canSwitch,
  can_login: true,
  can_logout: true,
  can_switch: canSwitch,
  can_test: true,
  multi_account_mode: canSwitch ? ('isolated_home' as const) : ('single_machine' as const),
});

function account(id: string, provider: string, active: boolean) {
  return {
    id,
    provider,
    kind: 'cli_managed' as const,
    label: id,
    auth_state: 'signed_in' as const,
    models_available: [],
    is_active: active,
    warnings: [],
    supported_actions: ['refresh', 'activate', 'test'],
  };
}

/** Core #337 shape: multi-account groups carry the policy flag; single-account groups report false. */
function core337Fixture(): ProviderAccountsListResponse {
  return {
    active_selections: {},
    priority_notes: [],
    groups: [
      {
        provider: 'openai',
        display_name: 'ChatGPT / OpenAI',
        capabilities: caps(true),
        auto_switch_on_quota_exhausted: false,
        accounts: [account('oa-system', 'openai', true), account('oa-work', 'openai', false)],
      },
      {
        provider: 'anthropic',
        display_name: 'Claude',
        capabilities: caps(true),
        auto_switch_on_quota_exhausted: true,
        accounts: [account('cl-work', 'anthropic', true)],
      },
      {
        provider: 'google_antigravity',
        display_name: 'Antigravity',
        capabilities: caps(false),
        auto_switch_on_quota_exhausted: false,
        accounts: [account('agy', 'google_antigravity', true)],
      },
    ],
  };
}

/** Older Core: no policy field at all. */
function legacyFixture(): ProviderAccountsListResponse {
  const data = core337Fixture();
  for (const g of data.groups) delete g.auto_switch_on_quota_exhausted;
  return data;
}

const switchOf = (provider: string) =>
  screen.getByTestId(`provider-failover-switch-${provider}`).querySelector('button') ??
  screen.getByTestId(`provider-failover-switch-${provider}`);

const isChecked = (provider: string) =>
  screen.getByTestId(`provider-failover-switch-${provider}`).className.includes('arco-switch-checked');

describe('Provider accounts quota auto-failover policy (Core #337)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Message, 'success').mockImplementation(() => undefined as never);
    vi.spyOn(Message, 'error').mockImplementation(() => undefined as never);
    vi.spyOn(Message, 'info').mockImplementation(() => undefined as never);
    vi.spyOn(Message, 'warning').mockImplementation(() => undefined as never);
  });

  it('renders the toggle for switchable providers and reflects the stored policy', async () => {
    vi.mocked(providerAccounts.list.invoke).mockResolvedValue(core337Fixture());
    render(<ProviderAccountsSettingsContent />);
    await screen.findByTestId('provider-failover-policy-openai');
    expect(screen.getByTestId('provider-failover-policy-anthropic')).toHaveTextContent(
      'settings.providerAccounts.failover.label'
    );
    expect(screen.getByTestId('provider-failover-policy-openai')).toHaveTextContent(
      'settings.providerAccounts.failover.description'
    );
    expect(isChecked('openai')).toBe(false);
    expect(isChecked('anthropic')).toBe(true);
  });

  it('hides the toggle for single-account providers such as Antigravity', async () => {
    vi.mocked(providerAccounts.list.invoke).mockResolvedValue(core337Fixture());
    render(<ProviderAccountsSettingsContent />);
    await screen.findByTestId('provider-failover-policy-openai');
    expect(screen.queryByTestId('provider-failover-policy-google_antigravity')).not.toBeInTheDocument();
  });

  it('hides the toggle on older Core builds that omit auto_switch_on_quota_exhausted', async () => {
    vi.mocked(providerAccounts.list.invoke).mockResolvedValue(legacyFixture());
    render(<ProviderAccountsSettingsContent />);
    await screen.findByTestId('provider-group-openai');
    expect(screen.queryByTestId('provider-failover-policy-openai')).not.toBeInTheDocument();
    expect(screen.queryByTestId('provider-failover-policy-anthropic')).not.toBeInTheDocument();
  });

  it('calls updatePolicy when toggled and keeps the confirmed value', async () => {
    const user = userEvent.setup();
    vi.mocked(providerAccounts.list.invoke).mockResolvedValue(core337Fixture());
    vi.mocked(providerAccounts.updatePolicy.invoke).mockResolvedValue({
      provider: 'openai',
      auto_switch_on_quota_exhausted: true,
    });
    render(<ProviderAccountsSettingsContent />);
    await screen.findByTestId('provider-failover-policy-openai');
    await user.click(switchOf('openai'));
    await waitFor(() =>
      expect(providerAccounts.updatePolicy.invoke).toHaveBeenCalledWith({
        provider: 'openai',
        auto_switch_on_quota_exhausted: true,
      })
    );
    await waitFor(() => expect(isChecked('openai')).toBe(true));
    expect(Message.success).toHaveBeenCalledWith('settings.providerAccounts.failover.enabled:ChatGPT / OpenAI');
  });

  it('rolls back and shows the real error message when the policy update fails', async () => {
    const user = userEvent.setup();
    vi.mocked(providerAccounts.list.invoke).mockResolvedValue(core337Fixture());
    vi.mocked(providerAccounts.updatePolicy.invoke).mockRejectedValue(
      Object.assign(new Error('Backend PATCH failed (500)'), {
        status: 500,
        body: { error: 'policy store unavailable' },
      })
    );
    render(<ProviderAccountsSettingsContent />);
    await screen.findByTestId('provider-failover-policy-anthropic');
    expect(isChecked('anthropic')).toBe(true);
    await user.click(switchOf('anthropic'));
    await waitFor(() => expect(Message.error).toHaveBeenCalledWith('policy store unavailable'));
    await waitFor(() => expect(isChecked('anthropic')).toBe(true));
  });

  it('hides the toggle when Core answers 404 for the policy endpoint', async () => {
    const user = userEvent.setup();
    vi.mocked(providerAccounts.list.invoke).mockResolvedValue(core337Fixture());
    vi.mocked(providerAccounts.updatePolicy.invoke).mockRejectedValue(
      Object.assign(new Error('not found'), { status: 404 })
    );
    render(<ProviderAccountsSettingsContent />);
    await screen.findByTestId('provider-failover-policy-openai');
    await user.click(switchOf('openai'));
    await waitFor(() => expect(Message.error).toHaveBeenCalledWith('settings.providerAccounts.failover.unsupported'));
    await waitFor(() => expect(screen.queryByTestId('provider-failover-policy-openai')).not.toBeInTheDocument());
  });

  it('shows the restart-required session notice when activation reports running sessions', async () => {
    const user = userEvent.setup();
    vi.mocked(providerAccounts.list.invoke).mockResolvedValue(core337Fixture());
    const activated: ActivateProviderAccountResponse = {
      ...account('oa-work', 'openai', true),
      restart_required_session_ids: ['conv-a', 'conv-b'],
      restart_required_session_count: 2,
    };
    vi.mocked(providerAccounts.activate.invoke).mockResolvedValue(activated);
    render(<ProviderAccountsSettingsContent />);
    await user.click(await screen.findByTestId('action-activate-oa-work'));
    const notice = await screen.findByTestId('provider-accounts-restart-notice');
    expect(notice).toHaveTextContent('settings.providerAccounts.notices.restartRequiredSessions:oa-work|2');
    expect(Message.warning).toHaveBeenCalledWith(
      'settings.providerAccounts.messages.activatedRestartRequired:oa-work|2'
    );
    expect(Message.success).not.toHaveBeenCalled();
  });

  it('shows the normal success message when no running session needs a restart', async () => {
    const user = userEvent.setup();
    vi.mocked(providerAccounts.list.invoke).mockResolvedValue(core337Fixture());
    vi.mocked(providerAccounts.activate.invoke).mockResolvedValue({
      ...account('oa-work', 'openai', true),
      restart_required_session_ids: [],
      restart_required_session_count: 0,
    });
    render(<ProviderAccountsSettingsContent />);
    await user.click(await screen.findByTestId('action-activate-oa-work'));
    await waitFor(() =>
      expect(Message.success).toHaveBeenCalledWith('settings.providerAccounts.messages.activated:oa-work')
    );
    expect(screen.queryByTestId('provider-accounts-restart-notice')).not.toBeInTheDocument();
    expect(Message.warning).not.toHaveBeenCalled();
  });

  it('shows the normal success message for older Core activation responses without restart fields', async () => {
    const user = userEvent.setup();
    vi.mocked(providerAccounts.list.invoke).mockResolvedValue(legacyFixture());
    vi.mocked(providerAccounts.activate.invoke).mockResolvedValue(account('oa-work', 'openai', true));
    render(<ProviderAccountsSettingsContent />);
    await user.click(await screen.findByTestId('action-activate-oa-work'));
    await waitFor(() =>
      expect(Message.success).toHaveBeenCalledWith('settings.providerAccounts.messages.activated:oa-work')
    );
    expect(screen.queryByTestId('provider-accounts-restart-notice')).not.toBeInTheDocument();
  });
});

describe('provider failover helpers', () => {
  it('decides toggle visibility from capabilities and the policy field', () => {
    const [openai, , agy] = core337Fixture().groups;
    expect(supportsQuotaAutoFailover(openai)).toBe(true);
    expect(supportsQuotaAutoFailover(agy)).toBe(false);
    expect(supportsQuotaAutoFailover({ ...agy, capabilities: { ...agy.capabilities, can_switch: true } })).toBe(false);
    expect(supportsQuotaAutoFailover(legacyFixture().groups[0])).toBe(false);
  });

  it('reads Core #337 restart fields exactly', () => {
    const base = account('x', 'openai', true);
    expect(restartRequiredSessionCount(base)).toBe(0);
    expect(
      restartRequiredSessionCount({ ...base, restart_required_session_ids: [], restart_required_session_count: 0 })
    ).toBe(0);
    expect(
      restartRequiredSessionCount({
        ...base,
        restart_required_session_ids: ['a', 'b', 'c'],
        restart_required_session_count: 3,
      })
    ).toBe(3);
    expect(restartRequiredSessionCount({ ...base, restart_required_session_ids: ['a'] })).toBe(1);
    expect(restartRequiredSessionCount(null)).toBe(0);
  });
});
