/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Message } from '@arco-design/web-react';
import { ProviderAccountsSettingsContent } from '@/renderer/pages/settings/ProviderAccountsSettings';
import { providerAccounts } from '@/common/adapter/ipcBridge';
import type { ProviderAccountsListResponse } from '@/common/types/provider/providerAccountApi';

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
  },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      if (opts && 'count' in opts) return `${key}:${String(opts.count)}`;
      if (opts && 'label' in opts) return `${key}:${String(opts.label)}`;
      if (opts && 'provider' in opts) return `${key}:${String(opts.provider)}`;
      return key;
    },
  }),
}));

function makeFixture(): ProviderAccountsListResponse {
  return {
    active_selections: {
      codex: 'sys-codex',
      claude: 'sys-claude',
    },
    priority_notes: ['Managed Claude account overrides cc-switch when active.'],
    groups: [
      {
        provider: 'openai',
        display_name: 'ChatGPT / OpenAI',
        capabilities: {
          can_add_managed: true,
          can_add_api_key: true,
          can_login: true,
          can_logout: true,
          can_switch: true,
          can_test: true,
          multi_account_mode: 'isolated_home',
        },
        accounts: [
          {
            id: 'sys-codex',
            provider: 'openai',
            kind: 'cli_system',
            backend: 'codex',
            label: 'System Codex',
            auth_state: 'signed_in',
            identity_hint: 'a***@example.com',
            plan: 'Plus',
            cli_installed: true,
            cli_version: '0.18.0',
            models_available: ['gpt-5'],
            quota: {
              windows: [{ label: '5h window', used_percent: 42, resets_at: 1797667200 }],
            },
            is_active: true,
            warnings: [],
            supported_actions: ['refresh', 'activate', 'test', 'logout'],
          },
          {
            id: 'managed-codex-1',
            provider: 'openai',
            kind: 'cli_managed',
            backend: 'codex',
            label: 'Work Codex',
            auth_state: 'signed_out',
            models_available: [],
            is_active: false,
            warnings: [],
            supported_actions: ['refresh', 'activate', 'test', 'login', 'login_cancel', 'rename', 'delete'],
          },
          {
            id: 'apikey-openai-1',
            provider: 'openai',
            kind: 'api_key',
            label: 'OpenAI Key',
            auth_state: 'configured',
            identity_hint: 'sk-…9876',
            masked_api_key: 'sk-…9876',
            provider_ref_id: 'prov-1',
            base_url: 'https://api.openai.com/v1',
            models_available: ['gpt-4o', 'o3'],
            is_active: false,
            warnings: [],
            supported_actions: ['refresh', 'activate', 'test', 'rename', 'delete'],
          },
        ],
      },
      {
        provider: 'xai',
        display_name: 'Grok / xAI',
        capabilities: {
          can_add_managed: true,
          can_add_api_key: true,
          can_login: true,
          can_logout: true,
          can_switch: true,
          can_test: true,
          multi_account_mode: 'isolated_home',
        },
        accounts: [
          {
            id: 'sys-grok',
            provider: 'xai',
            kind: 'cli_system',
            backend: 'grok',
            label: 'System Grok',
            auth_state: 'unknown',
            models_available: [],
            is_active: true,
            warnings: ['Grok CLI does not expose non-interactive auth status.'],
            supported_actions: ['refresh', 'test', 'login'],
          },
        ],
      },
      {
        provider: 'google_antigravity',
        display_name: 'Antigravity',
        capabilities: {
          can_add_managed: false,
          can_add_api_key: false,
          can_login: true,
          can_logout: true,
          can_switch: false,
          can_test: true,
          multi_account_mode: 'single_machine',
        },
        accounts: [
          {
            id: 'sys-antigravity',
            provider: 'google_antigravity',
            kind: 'cli_system',
            backend: 'antigravity',
            label: 'System Antigravity',
            auth_state: 'cli_not_installed',
            cli_installed: false,
            models_available: [],
            is_active: true,
            warnings: [],
            supported_actions: ['refresh', 'test'],
          },
        ],
      },
    ],
  };
}

describe('ProviderAccountsSettingsContent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Message, 'success').mockImplementation(() => undefined as never);
    vi.spyOn(Message, 'error').mockImplementation(() => undefined as never);
    vi.spyOn(Message, 'info').mockImplementation(() => undefined as never);
    vi.spyOn(Message, 'warning').mockImplementation(() => undefined as never);
    vi.mocked(providerAccounts.list.invoke).mockResolvedValue(makeFixture());
  });

  it('renders provider groups, honest states, masked keys, quota, and capability-gated buttons', async () => {
    render(<ProviderAccountsSettingsContent />);

    await waitFor(() => {
      expect(screen.getByTestId('provider-group-openai')).toBeInTheDocument();
    });

    // Notice banner includes new-session notice and Core priority note
    expect(screen.getByTestId('provider-accounts-notice')).toHaveTextContent(
      'Managed Claude account overrides cc-switch when active.'
    );

    // Antigravity has can_add_managed=false and can_add_api_key=false -> NO Add account button
    expect(screen.getByTestId('provider-group-add-openai')).toBeInTheDocument();
    expect(screen.queryByTestId('provider-group-add-google_antigravity')).not.toBeInTheDocument();

    // Antigravity shows honest cli_not_installed badge and quota unavailable (never fabricated 0%)
    const agyRow = screen.getByTestId('provider-account-row-sys-antigravity');
    expect(within(agyRow).getByTestId('account-auth-badge')).toHaveTextContent(
      'settings.providerAccounts.authState.cliNotInstalled'
    );
    expect(within(agyRow).getByTestId('account-quota-unavailable')).toHaveTextContent(
      'settings.providerAccounts.quota.unavailable'
    );
    expect(within(agyRow).queryByTestId('action-activate-sys-antigravity')).not.toBeInTheDocument();

    // Grok shows honest unknown state and warning
    const grokRow = screen.getByTestId('provider-account-row-sys-grok');
    expect(within(grokRow).getByTestId('account-auth-badge')).toHaveTextContent(
      'settings.providerAccounts.authState.unknown'
    );
    expect(within(grokRow).getByTestId('account-warnings-sys-grok')).toHaveTextContent(
      'Grok CLI does not expose non-interactive auth status.'
    );

    // API key account displays only masked key
    const apiKeyRow = screen.getByTestId('provider-account-row-apikey-openai-1');
    expect(within(apiKeyRow).getByTestId('account-identity-hint')).toHaveTextContent('sk-…9876');
  });

  it('activates an account and tests connection with inline result', async () => {
    const user = userEvent.setup();
    vi.mocked(providerAccounts.activate.invoke).mockResolvedValue(makeFixture().groups[0].accounts[1]);
    vi.mocked(providerAccounts.test.invoke).mockResolvedValue({
      account_id: 'apikey-openai-1',
      ok: true,
      status: 'ok',
      latency_ms: 145,
      message: 'Reachable',
      model: 'gpt-4o',
    });

    render(<ProviderAccountsSettingsContent />);
    await waitFor(() => {
      expect(screen.getByTestId('action-activate-managed-codex-1')).toBeInTheDocument();
    });

    await user.click(screen.getByTestId('action-activate-managed-codex-1'));
    await waitFor(() => {
      expect(providerAccounts.activate.invoke).toHaveBeenCalledWith({ id: 'managed-codex-1' });
    });

    await user.click(screen.getByTestId('action-test-apikey-openai-1'));
    await waitFor(() => {
      expect(providerAccounts.test.invoke).toHaveBeenCalledWith({ id: 'apikey-openai-1', model: undefined });
      expect(screen.getByTestId('test-result-apikey-openai-1')).toHaveTextContent(
        'settings.providerAccounts.latencyValue'
      );
      expect(screen.getByTestId('test-result-apikey-openai-1')).toHaveTextContent('Reachable');
    });
  });

  it('starts login, displays auth_url and device_code, and supports cancel login', async () => {
    const user = userEvent.setup();
    vi.mocked(providerAccounts.login.invoke).mockResolvedValue({
      account_id: 'managed-codex-1',
      login_id: 'login-42',
      auth_url: 'https://auth.openai.com/device',
      device_code: 'ABCD-1234',
      status: 'pending',
    });
    vi.mocked(providerAccounts.cancelLogin.invoke).mockResolvedValue(makeFixture().groups[0].accounts[1]);

    render(<ProviderAccountsSettingsContent />);
    await waitFor(() => {
      expect(screen.getByTestId('action-login-managed-codex-1')).toBeInTheDocument();
    });

    await user.click(screen.getByTestId('action-login-managed-codex-1'));
    await waitFor(() => {
      expect(providerAccounts.login.invoke).toHaveBeenCalledWith({ id: 'managed-codex-1' });
      expect(screen.getByTestId('login-auth-url')).toHaveTextContent('https://auth.openai.com/device');
      expect(screen.getByTestId('login-device-code')).toHaveTextContent('ABCD-1234');
    });

    await user.click(screen.getByTestId('action-cancel-login-managed-codex-1'));
    await waitFor(() => {
      expect(providerAccounts.cancelLogin.invoke).toHaveBeenCalledWith({ id: 'managed-codex-1' });
      expect(screen.queryByTestId('login-session-panel-managed-codex-1')).not.toBeInTheDocument();
    });
  });

  it('creates an API key account via api_key_config contract', async () => {
    const user = userEvent.setup();
    vi.mocked(providerAccounts.create.invoke).mockResolvedValue(makeFixture().groups[0].accounts[2]);

    render(<ProviderAccountsSettingsContent />);
    await waitFor(() => {
      expect(screen.getByTestId('provider-group-add-openai')).toBeInTheDocument();
    });

    await user.click(screen.getByTestId('provider-group-add-openai'));
    await user.click(screen.getByTestId('add-account-kind-apikey'));
    await user.type(screen.getByTestId('add-account-label-input'), 'Team OpenAI Key');
    await user.type(screen.getByTestId('add-account-apikey-input'), 'sk-test-secret-1234');
    await user.click(screen.getByTestId('add-account-submit'));

    await waitFor(() => {
      expect(providerAccounts.create.invoke).toHaveBeenCalledWith({
        provider: 'openai',
        kind: 'api_key',
        label: 'Team OpenAI Key',
        api_key_config: {
          platform: 'openai',
          name: 'Team OpenAI Key',
          base_url: 'https://api.openai.com/v1',
          api_key: 'sk-test-secret-1234',
          models: [],
          enabled: true,
        },
      });
    });
  });

  it('supports renaming and deleting an api_key account with delete_provider option', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    vi.mocked(providerAccounts.update.invoke).mockResolvedValue({
      ...makeFixture().groups[0].accounts[2],
      label: 'Renamed Key',
    });
    vi.mocked(providerAccounts.remove.invoke).mockResolvedValue(undefined);

    render(<ProviderAccountsSettingsContent />);
    await waitFor(() => {
      expect(screen.getByTestId('action-more-apikey-openai-1')).toBeInTheDocument();
    });

    // Rename via overflow menu
    await user.click(screen.getByTestId('action-more-apikey-openai-1'));
    await user.click(await screen.findByText('settings.providerAccounts.actions.rename'));
    const renameInput = screen.getByTestId('rename-account-input');
    await user.clear(renameInput);
    await user.type(renameInput, 'Renamed Key');
    await user.click(screen.getByTestId('rename-account-submit'));

    await waitFor(() => {
      expect(providerAccounts.update.invoke).toHaveBeenCalledWith({ id: 'apikey-openai-1', label: 'Renamed Key' });
    });

    // Delete via overflow menu with delete_provider checked
    await user.click(screen.getByTestId('action-more-apikey-openai-1'));
    await user.click(await screen.findByText('settings.providerAccounts.actions.delete'));
    await user.click(screen.getByTestId('delete-underlying-provider-checkbox'));
    await user.click(screen.getByTestId('delete-account-confirm'));

    await waitFor(() => {
      expect(providerAccounts.remove.invoke).toHaveBeenCalledWith({ id: 'apikey-openai-1', delete_provider: true });
    });
  });
});
