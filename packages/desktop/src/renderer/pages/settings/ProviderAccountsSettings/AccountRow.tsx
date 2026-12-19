/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Button, Dropdown, Menu, Message, Progress, Tag, Typography } from '@arco-design/web-react';
import { CheckOne, CloseOne, Copy, Delete, Edit, Link, Login, Logout, More, Refresh, Speed } from '@icon-park/react';
import classNames from 'classnames';
import { useTranslation } from 'react-i18next';
import type {
  ProviderAccountAuthState,
  ProviderAccountKind,
  ProviderAccountLoginResponse,
  ProviderAccountView,
  ProviderCapabilitiesView,
  TestProviderAccountResponse,
} from '@/common/types/provider/providerAccountApi';
import type { AccountBusyAction } from './useProviderAccounts';
import { authStateTagColor, formatResetTimestamp, getAccountAllowedActions } from './providerAccountHelpers';

export interface AccountRowProps {
  account: ProviderAccountView;
  capabilities: ProviderCapabilitiesView;
  busyAction?: AccountBusyAction;
  loginSession?: ProviderAccountLoginResponse;
  testResult?: TestProviderAccountResponse;
  onActivate: (account: ProviderAccountView) => void;
  onRefresh: (account: ProviderAccountView) => void;
  onTest: (account: ProviderAccountView) => void;
  onLogin: (account: ProviderAccountView) => void;
  onCancelLogin: (account: ProviderAccountView) => void;
  onLogout: (account: ProviderAccountView) => void;
  onRename: (account: ProviderAccountView) => void;
  onDelete: (account: ProviderAccountView) => void;
}

const KIND_LABEL_KEY: Record<ProviderAccountKind, string> = {
  cli_system: 'settings.providerAccounts.kind.cliSystem',
  cli_managed: 'settings.providerAccounts.kind.cliManaged',
  api_key: 'settings.providerAccounts.kind.apiKey',
};

const AUTH_STATE_LABEL_KEY: Record<ProviderAccountAuthState, string> = {
  signed_in: 'settings.providerAccounts.authState.signedIn',
  signed_out: 'settings.providerAccounts.authState.signedOut',
  authenticating: 'settings.providerAccounts.authState.authenticating',
  configured: 'settings.providerAccounts.authState.configured',
  cli_not_installed: 'settings.providerAccounts.authState.cliNotInstalled',
  unknown: 'settings.providerAccounts.authState.unknown',
  error: 'settings.providerAccounts.authState.error',
};

const AccountRow: React.FC<AccountRowProps> = ({
  account,
  capabilities,
  busyAction,
  loginSession,
  testResult,
  onActivate,
  onRefresh,
  onTest,
  onLogin,
  onCancelLogin,
  onLogout,
  onRename,
  onDelete,
}) => {
  const { t } = useTranslation();
  const isBusy = Boolean(busyAction);
  const actions = getAccountAllowedActions(account, capabilities, Boolean(loginSession));

  const identityDisplay = account.identity_hint ?? account.masked_api_key ?? null;
  const hasQuotaWindows = Boolean(account.quota && account.quota.windows.length > 0);
  const hasQuotaCredits = Boolean(account.quota && (account.quota.credits_unlimited || account.quota.credits_balance));
  const hasQuotaData = hasQuotaWindows || hasQuotaCredits;

  const copyToClipboard = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      Message.success(t('settings.providerAccounts.copied', { item: label }));
    } catch {
      Message.warning(t('settings.providerAccounts.copyFailed'));
    }
  };

  const overflowItems: Array<{
    key: string;
    label: string;
    icon: React.ReactNode;
    danger?: boolean;
    mobileOnly?: boolean;
    onClick: () => void;
  }> = [];

  if (actions.canTest) {
    overflowItems.push({
      key: 'test',
      label: t('settings.providerAccounts.actions.test'),
      icon: <Speed theme='outline' size='14' />,
      mobileOnly: true,
      onClick: () => onTest(account),
    });
  }
  if (actions.canRefresh) {
    overflowItems.push({
      key: 'refresh',
      label: t('settings.providerAccounts.actions.refresh'),
      icon: <Refresh theme='outline' size='14' />,
      mobileOnly: true,
      onClick: () => onRefresh(account),
    });
  }
  if (actions.canLogout) {
    overflowItems.push({
      key: 'logout',
      label: t('settings.providerAccounts.actions.logout'),
      icon: <Logout theme='outline' size='14' />,
      onClick: () => onLogout(account),
    });
  }
  if (actions.canRename) {
    overflowItems.push({
      key: 'rename',
      label: t('settings.providerAccounts.actions.rename'),
      icon: <Edit theme='outline' size='14' />,
      onClick: () => onRename(account),
    });
  }
  if (actions.canDelete) {
    overflowItems.push({
      key: 'delete',
      label: t('settings.providerAccounts.actions.delete'),
      icon: <Delete theme='outline' size='14' />,
      danger: true,
      onClick: () => onDelete(account),
    });
  }

  const droplist = (
    <Menu
      onClickMenuItem={(key) => {
        const match = overflowItems.find((item) => item.key === key);
        match?.onClick();
      }}
    >
      {overflowItems.map((item) => (
        <Menu.Item
          key={item.key}
          disabled={isBusy}
          className={classNames(item.mobileOnly && 'md:hidden', item.danger && 'text-danger-6')}
        >
          <span className='inline-flex items-center gap-8px'>
            {item.icon}
            <span>{item.label}</span>
          </span>
        </Menu.Item>
      ))}
    </Menu>
  );

  const hasDesktopOverflow = overflowItems.some((item) => !item.mobileOnly);

  return (
    <div
      data-testid={'provider-account-row-' + account.id}
      className={classNames(
        'rounded-8px border px-14px py-12px transition-colors',
        account.is_active ? 'border-border-3 bg-2/70' : 'border-border-2 bg-1'
      )}
    >
      {/* Top responsive row: stacks cleanly into 2 lines at narrow widths (640px-760px) */}
      <div className='flex flex-col gap-10px md:flex-row md:items-start md:justify-between'>
        {/* Left: Identity, badges, metadata */}
        <div className='min-w-0 flex-1'>
          <div className='flex flex-wrap items-center gap-6px'>
            <span className='text-14px font-medium text-t-primary break-words' data-testid='account-label'>
              {account.label}
            </span>
            <Tag size='small' className='m-0' data-testid='account-kind-badge'>
              {t(KIND_LABEL_KEY[account.kind])}
            </Tag>
            <Tag
              size='small'
              color={authStateTagColor(account.auth_state)}
              className='m-0'
              data-testid='account-auth-badge'
            >
              {t(AUTH_STATE_LABEL_KEY[account.auth_state])}
            </Tag>
            {account.is_active ? (
              <Tag size='small' color='arcoblue' className='m-0' data-testid='account-active-badge'>
                <span className='inline-flex items-center gap-4px'>
                  <CheckOne theme='filled' size='12' />
                  {t('settings.providerAccounts.activeBadge')}
                </span>
              </Tag>
            ) : null}
          </div>

          {/* Metadata line */}
          <div className='mt-6px flex flex-wrap items-center gap-x-12px gap-y-4px text-12px text-t-secondary'>
            {identityDisplay ? (
              <span className='font-mono text-t-primary break-all' data-testid='account-identity-hint'>
                {identityDisplay}
              </span>
            ) : null}
            {account.plan ? (
              <span data-testid='account-plan'>
                {t('settings.providerAccounts.planLabel')}: <span className='text-t-primary'>{account.plan}</span>
              </span>
            ) : null}
            {account.cli_version ? (
              <span>
                {t('settings.assistantSourceCli')} <span className='font-mono'>{account.cli_version}</span>
              </span>
            ) : null}
            {account.base_url ? (
              <span className='max-w-full truncate font-mono' title={account.base_url}>
                {account.base_url}
              </span>
            ) : null}
            {account.models_available.length > 0 ? (
              <span>{t('settings.providerAccounts.modelsCount', { count: account.models_available.length })}</span>
            ) : null}
          </div>

          {/* Quota block */}
          <div className='mt-8px' data-testid='account-quota-section'>
            {hasQuotaData ? (
              <div className='flex flex-col gap-6px'>
                {account.quota?.windows.map((win, idx) => {
                  const pct = Math.max(0, Math.min(100, Math.round(win.used_percent)));
                  const resetStr = formatResetTimestamp(win.resets_at);
                  const status = pct >= 90 ? 'error' : pct >= 75 ? 'warning' : 'normal';
                  return (
                    <div key={(win.label ?? 'window') + '-' + idx} className='flex flex-col gap-2px'>
                      <div className='flex flex-wrap items-center justify-between gap-8px text-12px text-t-secondary'>
                        <span>
                          {win.label ?? t('settings.providerAccounts.quota.defaultWindow')} ·{' '}
                          <span className='text-t-primary'>{pct}%</span>
                        </span>
                        {resetStr ? (
                          <span>{t('settings.providerAccounts.quota.resetsAt', { time: resetStr })}</span>
                        ) : null}
                      </div>
                      <Progress percent={pct} status={status} showText={false} size='small' className='max-w-360px' />
                    </div>
                  );
                })}
                {hasQuotaCredits ? (
                  <div className='text-12px text-t-secondary'>
                    {t('settings.providerAccounts.quota.creditsLabel')}:{' '}
                    <span className='text-t-primary'>
                      {account.quota?.credits_unlimited
                        ? t('settings.providerAccounts.quota.unlimited')
                        : account.quota?.credits_balance}
                    </span>
                  </div>
                ) : null}
              </div>
            ) : (
              <span className='text-12px text-t-tertiary' data-testid='account-quota-unavailable'>
                {t('settings.providerAccounts.quota.unavailable')}
              </span>
            )}
          </div>
        </div>

        {/* Right: Actions (inline primary + desktop secondary + overflow menu) */}
        <div className='flex flex-wrap items-center gap-6px md:flex-shrink-0 md:justify-end'>
          {actions.canActivate ? (
            <Button
              size='small'
              type='primary'
              data-testid={'action-activate-' + account.id}
              loading={busyAction === 'activate'}
              disabled={isBusy}
              onClick={() => onActivate(account)}
            >
              {t('settings.providerAccounts.actions.setActive')}
            </Button>
          ) : null}

          {actions.canLogin ? (
            <Button
              size='small'
              type={actions.canActivate ? 'secondary' : 'primary'}
              icon={<Login theme='outline' size='13' />}
              data-testid={'action-login-' + account.id}
              loading={busyAction === 'login'}
              disabled={isBusy}
              onClick={() => onLogin(account)}
            >
              {t('settings.providerAccounts.actions.login')}
            </Button>
          ) : null}

          {actions.canCancelLogin ? (
            <Button
              size='small'
              status='warning'
              icon={<CloseOne theme='outline' size='13' />}
              data-testid={'action-cancel-login-' + account.id}
              loading={busyAction === 'login_cancel'}
              disabled={isBusy}
              onClick={() => onCancelLogin(account)}
            >
              {t('settings.providerAccounts.actions.cancelLogin')}
            </Button>
          ) : null}

          {actions.canTest ? (
            <Button
              size='small'
              type='secondary'
              className='hidden md:inline-flex'
              icon={<Speed theme='outline' size='13' />}
              data-testid={'action-test-' + account.id}
              loading={busyAction === 'test'}
              disabled={isBusy}
              onClick={() => onTest(account)}
            >
              {t('settings.providerAccounts.actions.test')}
            </Button>
          ) : null}

          {actions.canRefresh ? (
            <Button
              size='small'
              type='secondary'
              className='hidden md:inline-flex'
              icon={<Refresh theme='outline' size='13' />}
              data-testid={'action-refresh-' + account.id}
              loading={busyAction === 'refresh'}
              disabled={isBusy}
              onClick={() => onRefresh(account)}
            >
              {t('settings.providerAccounts.actions.refresh')}
            </Button>
          ) : null}

          {overflowItems.length > 0 ? (
            <Dropdown droplist={droplist} trigger='click' position='br'>
              <Button
                size='small'
                type='secondary'
                icon={<More theme='outline' size='14' />}
                aria-label={t('settings.providerAccounts.actions.more')}
                data-testid={'action-more-' + account.id}
                className={classNames(!hasDesktopOverflow && 'md:hidden')}
                disabled={isBusy}
              />
            </Dropdown>
          ) : null}
        </div>
      </div>

      {/* Active login session panel (authorization URL / device code) */}
      {loginSession && (loginSession.auth_url || loginSession.device_code) ? (
        <div
          data-testid={'login-session-panel-' + account.id}
          className='mt-10px rounded-6px border border-border-2 bg-2 px-12px py-10px text-12px'
        >
          <div className='font-medium text-t-primary'>{t('settings.providerAccounts.loginSession.title')}</div>
          {loginSession.auth_url ? (
            <div className='mt-6px flex flex-wrap items-center gap-8px'>
              <Link theme='outline' size='13' className='text-t-secondary flex-shrink-0' />
              <a
                href={loginSession.auth_url}
                target='_blank'
                rel='noreferrer'
                className='max-w-full break-all text-primary-6 underline'
                data-testid='login-auth-url'
              >
                {loginSession.auth_url}
              </a>
              <Button
                size='mini'
                type='secondary'
                icon={<Copy theme='outline' size='12' />}
                onClick={() =>
                  void copyToClipboard(loginSession.auth_url!, t('settings.providerAccounts.loginSession.authUrlLabel'))
                }
              >
                {t('common.copy', { defaultValue: 'Copy' })}
              </Button>
            </div>
          ) : null}
          {loginSession.device_code ? (
            <div className='mt-6px flex flex-wrap items-center gap-8px'>
              <span className='text-t-secondary'>{t('settings.providerAccounts.loginSession.deviceCodeLabel')}:</span>
              <code
                className='rounded-4px border border-border-2 bg-1 px-8px py-2px font-mono text-13px font-semibold text-t-primary'
                data-testid='login-device-code'
              >
                {loginSession.device_code}
              </code>
              <Button
                size='mini'
                type='secondary'
                icon={<Copy theme='outline' size='12' />}
                onClick={() =>
                  void copyToClipboard(
                    loginSession.device_code!,
                    t('settings.providerAccounts.loginSession.deviceCodeLabel')
                  )
                }
              >
                {t('common.copy', { defaultValue: 'Copy' })}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Inline test result or persisted health message */}
      {testResult ? (
        <div
          data-testid={'test-result-' + account.id}
          className={classNames(
            'mt-8px flex flex-wrap items-center gap-8px rounded-6px border px-10px py-6px text-12px',
            testResult.ok ? 'border-border-2 bg-2 text-t-primary' : 'border-danger-3 bg-danger-1/40 text-danger-6'
          )}
        >
          <Tag size='small' color={testResult.ok ? 'green' : 'red'} className='m-0'>
            {testResult.ok
              ? t('settings.providerAccounts.testResult.ok')
              : t('settings.providerAccounts.testResult.failed')}
          </Tag>
          <span className='break-words'>{testResult.message}</span>
          {testResult.latency_ms !== undefined ? (
            <span className='font-mono text-t-secondary'>
              {t('settings.providerAccounts.latencyValue', { value: testResult.latency_ms })}
            </span>
          ) : null}
          {testResult.model ? <span className='font-mono text-t-secondary'>{testResult.model}</span> : null}
        </div>
      ) : account.health?.message ? (
        <div className='mt-6px flex flex-wrap items-center gap-6px text-12px text-t-secondary'>
          <span>{account.health.message}</span>
          {account.health.latency_ms !== undefined ? (
            <span className='font-mono'>
              {t('settings.providerAccounts.latencyValue', { value: account.health.latency_ms })}
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Warnings from backend */}
      {account.warnings.length > 0 ? (
        <div className='mt-6px flex flex-col gap-2px' data-testid={'account-warnings-' + account.id}>
          {account.warnings.map((warning, i) => (
            <Typography.Text key={i} className='text-12px text-warning-6 break-words'>
              {warning}
            </Typography.Text>
          ))}
        </div>
      ) : null}
    </div>
  );
};

export default AccountRow;
