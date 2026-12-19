/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { Alert, Button, Message, Skeleton } from '@arco-design/web-react';
import { Info, Refresh } from '@icon-park/react';
import { useTranslation } from 'react-i18next';
import type {
  CreateProviderAccountRequest,
  ProviderAccountView,
  ProviderGroupView,
} from '@/common/types/provider/providerAccountApi';
import SettingsPageHeader from '../components/SettingsPageHeader';
import SettingsPageWrapper from '../components/SettingsPageWrapper';
import AddAccountModal from './AddAccountModal';
import DeleteAccountModal from './DeleteAccountModal';
import ProviderGroupCard from './ProviderGroupCard';
import RenameAccountModal from './RenameAccountModal';
import { extractErrorMessage, orderProviderGroups } from './providerAccountHelpers';
import { isPolicyUnsupportedError, restartRequiredSessionCount } from './providerFailoverHelpers';
import { useProviderAccounts } from './useProviderAccounts';

export const ProviderAccountsSettingsContent: React.FC = () => {
  const { t } = useTranslation();
  const {
    data,
    loading,
    refreshing,
    error,
    busyByAccount,
    loginSessions,
    testResults,
    reload,
    createAccount,
    renameAccount,
    deleteAccount,
    refreshAccount,
    activateAccount,
    policyBusyProviders,
    policyUnsupportedProviders,
    updateFailoverPolicy,
    startLogin,
    cancelLogin,
    logoutAccount,
    testAccount,
  } = useProviderAccounts();

  const [addingGroup, setAddingGroup] = useState<ProviderGroupView | null>(null);
  const [renamingAccount, setRenamingAccount] = useState<ProviderAccountView | null>(null);
  const [deletingAccount, setDeletingAccount] = useState<ProviderAccountView | null>(null);
  const [restartNotice, setRestartNotice] = useState<{ label: string; count: number } | null>(null);

  const orderedGroups = useMemo(() => orderProviderGroups(data?.groups ?? []), [data?.groups]);
  const priorityNotes = data?.priority_notes ?? [];

  const handleActivate = async (account: ProviderAccountView) => {
    try {
      const result = await activateAccount(account.id);
      const restartCount = restartRequiredSessionCount(result);
      if (restartCount > 0) {
        setRestartNotice({ label: account.label, count: restartCount });
        Message.warning(
          t('settings.providerAccounts.messages.activatedRestartRequired', {
            label: account.label,
            count: restartCount,
          })
        );
      } else {
        setRestartNotice(null);
        Message.success(t('settings.providerAccounts.messages.activated', { label: account.label }));
      }
    } catch (err) {
      Message.error(extractErrorMessage(err, t('settings.providerAccounts.messages.actionFailed')));
    }
  };

  const handleFailoverPolicyChange = async (group: ProviderGroupView, enabled: boolean) => {
    try {
      await updateFailoverPolicy(group.provider, enabled);
      Message.success(
        enabled
          ? t('settings.providerAccounts.failover.enabled', { provider: group.display_name })
          : t('settings.providerAccounts.failover.disabled', { provider: group.display_name })
      );
    } catch (err) {
      if (isPolicyUnsupportedError(err)) {
        Message.error(t('settings.providerAccounts.failover.unsupported'));
      } else {
        Message.error(extractErrorMessage(err, t('settings.providerAccounts.failover.updateFailed')));
      }
    }
  };

  const handleRefresh = async (account: ProviderAccountView) => {
    try {
      await refreshAccount(account.id);
      Message.success(t('settings.providerAccounts.messages.refreshed', { label: account.label }));
    } catch (err) {
      Message.error(extractErrorMessage(err, t('settings.providerAccounts.messages.actionFailed')));
    }
  };

  const handleTest = async (account: ProviderAccountView) => {
    try {
      const result = await testAccount(account.id);
      if (result.ok) {
        Message.success(t('settings.providerAccounts.messages.testOk', { label: account.label }));
      } else {
        Message.warning(result.message || t('settings.providerAccounts.messages.testFailed'));
      }
    } catch (err) {
      Message.error(extractErrorMessage(err, t('settings.providerAccounts.messages.testFailed')));
    }
  };

  const handleLogin = async (account: ProviderAccountView) => {
    try {
      await startLogin(account.id);
      Message.info(t('settings.providerAccounts.messages.loginStarted', { label: account.label }));
    } catch (err) {
      Message.error(extractErrorMessage(err, t('settings.providerAccounts.messages.actionFailed')));
    }
  };

  const handleCancelLogin = async (account: ProviderAccountView) => {
    try {
      await cancelLogin(account.id);
      Message.info(t('settings.providerAccounts.messages.loginCancelled'));
    } catch (err) {
      Message.error(extractErrorMessage(err, t('settings.providerAccounts.messages.actionFailed')));
    }
  };

  const handleLogout = async (account: ProviderAccountView) => {
    try {
      await logoutAccount(account.id);
      Message.success(t('settings.providerAccounts.messages.loggedOut', { label: account.label }));
    } catch (err) {
      Message.error(extractErrorMessage(err, t('settings.providerAccounts.messages.actionFailed')));
    }
  };

  const handleCreateSubmit = async (req: CreateProviderAccountRequest, options: { startLoginAfterCreate: boolean }) => {
    const created = await createAccount(req);
    Message.success(t('settings.providerAccounts.messages.created', { label: created.label }));
    if (options.startLoginAfterCreate) {
      try {
        await startLogin(created.id);
      } catch (err) {
        Message.warning(extractErrorMessage(err, t('settings.providerAccounts.messages.actionFailed')));
      }
    }
  };

  const handleRenameSubmit = async (id: string, label: string) => {
    await renameAccount(id, label);
    Message.success(t('settings.providerAccounts.messages.renamed'));
  };

  const handleDeleteConfirm = async (id: string, deleteProvider: boolean) => {
    await deleteAccount(id, deleteProvider);
    Message.success(t('settings.providerAccounts.messages.deleted'));
  };

  return (
    <div className='flex flex-col gap-16px pb-24px' data-testid='provider-accounts-settings'>
      <SettingsPageHeader
        title={t('settings.providerAccounts.title')}
        description={t('settings.providerAccounts.description')}
        actions={
          <Button
            size='small'
            type='secondary'
            icon={<Refresh theme='outline' size='14' />}
            loading={refreshing}
            data-testid='provider-accounts-refresh-all'
            onClick={() => void reload({ silent: true })}
          >
            {t('settings.providerAccounts.actions.refreshAll')}
          </Button>
        }
      />

      {/* Non-intrusive notice: new sessions + Claude cc-switch precedence */}
      <div
        data-testid='provider-accounts-notice'
        className='flex items-start gap-10px rounded-8px border border-border-2 bg-2/60 px-12px py-10px text-12px leading-relaxed text-t-secondary'
      >
        <Info theme='outline' size='15' className='mt-2px flex-shrink-0 text-t-secondary' />
        <div className='flex min-w-0 flex-1 flex-col gap-4px'>
          <div>{t('settings.providerAccounts.notices.newSessionsOnly')}</div>
          <div>{t('settings.providerAccounts.notices.claudeCcSwitch')}</div>
          {priorityNotes.map((note, idx) => (
            <div key={idx} className='text-t-tertiary'>
              {note}
            </div>
          ))}
        </div>
      </div>

      {restartNotice ? (
        <Alert
          type='warning'
          closable
          data-testid='provider-accounts-restart-notice'
          content={t('settings.providerAccounts.notices.restartRequiredSessions', {
            label: restartNotice.label,
            count: restartNotice.count,
          })}
          onClose={() => setRestartNotice(null)}
        />
      ) : null}

      {error ? (
        <Alert
          type='error'
          data-testid='provider-accounts-error'
          content={error}
          action={
            <Button size='mini' onClick={() => void reload()}>
              {t('common.retry', { defaultValue: 'Retry' })}
            </Button>
          }
        />
      ) : null}

      {loading && !data ? (
        <div className='flex flex-col gap-12px' data-testid='provider-accounts-loading'>
          <Skeleton text={{ rows: 3 }} animation />
          <Skeleton text={{ rows: 3 }} animation />
        </div>
      ) : orderedGroups.length === 0 ? (
        <div
          data-testid='provider-accounts-empty'
          className='rounded-10px border border-dashed border-border-2 bg-1 px-16px py-28px text-center text-13px text-t-secondary'
        >
          {t('settings.providerAccounts.emptyState')}
        </div>
      ) : (
        <div className='flex flex-col gap-14px'>
          {orderedGroups.map((group) => (
            <ProviderGroupCard
              key={group.provider}
              group={group}
              busyByAccount={busyByAccount}
              loginSessions={loginSessions}
              testResults={testResults}
              onAddAccount={setAddingGroup}
              onActivate={(account) => void handleActivate(account)}
              onRefresh={(account) => void handleRefresh(account)}
              onTest={(account) => void handleTest(account)}
              onLogin={(account) => void handleLogin(account)}
              onCancelLogin={(account) => void handleCancelLogin(account)}
              onLogout={(account) => void handleLogout(account)}
              onRename={setRenamingAccount}
              onDelete={setDeletingAccount}
              policyBusy={Boolean(policyBusyProviders[group.provider])}
              policyUnsupported={Boolean(policyUnsupportedProviders[group.provider])}
              onFailoverPolicyChange={(g, enabled) => void handleFailoverPolicyChange(g, enabled)}
            />
          ))}
        </div>
      )}

      <AddAccountModal
        group={addingGroup}
        visible={Boolean(addingGroup)}
        onCancel={() => setAddingGroup(null)}
        onSubmit={handleCreateSubmit}
      />

      <RenameAccountModal
        account={renamingAccount}
        visible={Boolean(renamingAccount)}
        onCancel={() => setRenamingAccount(null)}
        onSubmit={handleRenameSubmit}
      />

      <DeleteAccountModal
        account={deletingAccount}
        visible={Boolean(deletingAccount)}
        onCancel={() => setDeletingAccount(null)}
        onConfirm={handleDeleteConfirm}
      />
    </div>
  );
};

const ProviderAccountsSettings: React.FC = () => (
  <SettingsPageWrapper>
    <ProviderAccountsSettingsContent />
  </SettingsPageWrapper>
);

export default ProviderAccountsSettings;
