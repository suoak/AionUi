/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Button, Tag } from '@arco-design/web-react';
import { Down, Plus, Right } from '@icon-park/react';
import classNames from 'classnames';
import { useTranslation } from 'react-i18next';
import type {
  ProviderAccountLoginResponse,
  ProviderAccountView,
  ProviderGroupView,
  ProviderMultiAccountMode,
  TestProviderAccountResponse,
} from '@/common/types/provider/providerAccountApi';
import AccountRow from './AccountRow';
import ProviderFailoverToggle from './ProviderFailoverToggle';
import { supportsQuotaAutoFailover } from './providerFailoverHelpers';
import type { AccountBusyAction } from './useProviderAccounts';
import { getProviderVisual } from './providerAccountHelpers';

export interface ProviderGroupCardProps {
  group: ProviderGroupView;
  busyByAccount: Record<string, AccountBusyAction>;
  loginSessions: Record<string, ProviderAccountLoginResponse>;
  testResults: Record<string, TestProviderAccountResponse>;
  onAddAccount: (group: ProviderGroupView) => void;
  onActivate: (account: ProviderAccountView) => void;
  onRefresh: (account: ProviderAccountView) => void;
  onTest: (account: ProviderAccountView) => void;
  onLogin: (account: ProviderAccountView) => void;
  onCancelLogin: (account: ProviderAccountView) => void;
  onLogout: (account: ProviderAccountView) => void;
  onRename: (account: ProviderAccountView) => void;
  onDelete: (account: ProviderAccountView) => void;
  policyBusy?: boolean;
  /** Hide the failover toggle when Core reported the policy endpoint as unsupported. */
  policyUnsupported?: boolean;
  onFailoverPolicyChange?: (group: ProviderGroupView, enabled: boolean) => void;
}

const MODE_LABEL_KEY: Record<ProviderMultiAccountMode, string> = {
  isolated_home: 'settings.providerAccounts.mode.isolatedHome',
  single_machine: 'settings.providerAccounts.mode.singleMachine',
  multiple_keys: 'settings.providerAccounts.mode.multipleKeys',
};

const ProviderGroupCard: React.FC<ProviderGroupCardProps> = ({
  group,
  busyByAccount,
  loginSessions,
  testResults,
  onAddAccount,
  onActivate,
  onRefresh,
  onTest,
  onLogin,
  onCancelLogin,
  onLogout,
  onRename,
  onDelete,
  policyBusy = false,
  policyUnsupported = false,
  onFailoverPolicyChange,
}) => {
  const { t } = useTranslation();
  const [collapsed, setCollapsed] = useState(false);

  const visual = getProviderVisual(group.provider);
  const canAddAny = group.capabilities.can_add_managed || group.capabilities.can_add_api_key;
  const activeAccount = group.accounts.find((a) => a.is_active);
  const showFailoverPolicy = Boolean(onFailoverPolicyChange) && !policyUnsupported && supportsQuotaAutoFailover(group);

  return (
    <section
      data-testid={'provider-group-' + group.provider}
      className='rounded-10px border border-border-2 bg-1 overflow-hidden'
    >
      <div className='flex flex-wrap items-center justify-between gap-10px border-b border-border-2 bg-2/60 px-14px py-12px'>
        <button
          type='button'
          className='flex min-w-0 flex-1 items-center gap-10px border-0 bg-transparent p-0 text-left cursor-pointer'
          aria-expanded={!collapsed}
          data-testid={'provider-group-toggle-' + group.provider}
          onClick={() => setCollapsed((v) => !v)}
        >
          <span className='flex-shrink-0 text-t-secondary'>
            {collapsed ? <Right theme='outline' size='14' /> : <Down theme='outline' size='14' />}
          </span>
          <span
            className={classNames(
              'inline-flex h-28px w-28px flex-shrink-0 items-center justify-center rounded-6px border text-11px font-semibold tracking-tight',
              visual.badgeClassName
            )}
          >
            {visual.monogram}
          </span>
          <div className='min-w-0 flex-1'>
            <div className='flex flex-wrap items-center gap-6px'>
              <span className='text-14px font-semibold text-t-primary'>{group.display_name}</span>
              <Tag size='small' className='m-0'>
                {t(MODE_LABEL_KEY[group.capabilities.multi_account_mode])}
              </Tag>
              <span className='text-12px text-t-secondary'>
                {t('settings.providerAccounts.accountCount', { count: group.accounts.length })}
              </span>
            </div>
            {collapsed && activeAccount ? (
              <div className='mt-2px truncate text-12px text-t-secondary'>
                {t('settings.providerAccounts.activeSummary', { label: activeAccount.label })}
              </div>
            ) : null}
          </div>
        </button>

        {canAddAny ? (
          <Button
            size='small'
            type='secondary'
            icon={<Plus theme='outline' size='13' />}
            data-testid={'provider-group-add-' + group.provider}
            onClick={() => onAddAccount(group)}
          >
            {t('settings.providerAccounts.actions.addAccount')}
          </Button>
        ) : null}
      </div>

      {!collapsed ? (
        <div className='flex flex-col gap-10px p-12px'>
          {showFailoverPolicy && onFailoverPolicyChange ? (
            <ProviderFailoverToggle group={group} busy={policyBusy} onChange={onFailoverPolicyChange} />
          ) : null}
          {group.accounts.length === 0 ? (
            <div className='rounded-8px border border-dashed border-border-2 px-14px py-16px text-center text-13px text-t-secondary'>
              {t('settings.providerAccounts.emptyGroup')}
            </div>
          ) : (
            group.accounts.map((account) => (
              <AccountRow
                key={account.id}
                account={account}
                capabilities={group.capabilities}
                busyAction={busyByAccount[account.id]}
                loginSession={loginSessions[account.id]}
                testResult={testResults[account.id]}
                onActivate={onActivate}
                onRefresh={onRefresh}
                onTest={onTest}
                onLogin={onLogin}
                onCancelLogin={onCancelLogin}
                onLogout={onLogout}
                onRename={onRename}
                onDelete={onDelete}
              />
            ))
          )}
        </div>
      ) : null}
    </section>
  );
};

export default ProviderGroupCard;
