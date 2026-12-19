/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { Button, Message, Popover, Tooltip } from '@arco-design/web-react';
import { Peoples, Refresh, Setting } from '@icon-park/react';
import classNames from 'classnames';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { providerAccounts } from '@/common/adapter/ipcBridge';
import type {
  ProviderAccountView,
  ProviderAccountsListResponse,
  ProviderGroupView,
} from '@/common/types/provider/providerAccountApi';
import {
  extractErrorMessage,
  formatResetTimestamp,
  getAccountAllowedActions,
  orderProviderGroups,
} from '@/renderer/pages/settings/ProviderAccountsSettings/providerAccountHelpers';
import {
  accountQuotaPercent,
  clampPercent,
  quotaLevel,
  readRestartRequirement,
  summarizeForPill,
  type QuotaLevel,
} from './providerAccountStatus';

const MANAGE_PATH = '/settings/provider-accounts';
/** Background reload of the account list while the status bar is mounted. */
const POLL_INTERVAL_MS = 60_000;
const ICON_PROPS = { theme: 'outline', size: 12, fill: 'currentColor', strokeWidth: 3 } as const;

const LEVEL_TEXT: Record<QuotaLevel, string> = {
  normal: 'text-wm-text-secondary',
  warning: 'text-wm-status-needs-you font-600',
  danger: 'text-wm-status-failed font-600',
};

const LEVEL_BAR: Record<QuotaLevel, string> = {
  normal: 'bg-wm-accent',
  warning: 'bg-wm-status-needs-you',
  danger: 'bg-wm-status-failed',
};

const LEVEL_DOT: Record<QuotaLevel, string> = {
  normal: 'bg-wm-status-done',
  warning: 'bg-wm-status-needs-you',
  danger: 'bg-wm-status-failed',
};

type Support = 'unknown' | 'supported' | 'unavailable';

function isUnsupportedError(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  return status === 404 || status === 405 || status === 501;
}

const QuotaBar: React.FC<{ percent: number; level: QuotaLevel }> = ({ percent, level }) => (
  <div
    role='progressbar'
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={percent}
    className='h-4px w-full overflow-hidden rd-2px bg-fill-3'
  >
    <div className={classNames('h-full rd-2px', LEVEL_BAR[level])} style={{ width: `${percent}%` }} />
  </div>
);

const AccountQuota: React.FC<{ account: ProviderAccountView }> = ({ account }) => {
  const { t } = useTranslation();
  const windows = account.quota?.windows ?? [];
  const credits = account.quota && (account.quota.credits_unlimited || account.quota.credits_balance);
  if (windows.length === 0 && !credits) {
    return (
      <div
        className='text-11px text-wm-text-tertiary'
        data-testid={`status-bar-provider-quota-unavailable-${account.id}`}
      >
        {t('common.statusBar.providerAccounts.quotaUnavailable')}
      </div>
    );
  }
  return (
    <div className='flex flex-col gap-4px'>
      {windows.map((win, idx) => {
        const pct = clampPercent(win.used_percent);
        const level = quotaLevel(pct);
        const reset = formatResetTimestamp(win.resets_at);
        return (
          <div key={(win.label ?? 'window') + '-' + idx} className='flex flex-col gap-2px'>
            <div className='flex min-w-0 items-center justify-between gap-8px text-11px text-wm-text-secondary'>
              <span className='min-w-0 truncate'>
                {win.label ?? t('common.statusBar.providerAccounts.quotaWindow')} ·{' '}
                <span className={classNames(level === 'normal' ? 'text-wm-text-primary' : LEVEL_TEXT[level])}>
                  {t('common.statusBar.providerAccounts.usedPercent', { percent: pct })}
                </span>
              </span>
              {reset ? (
                <span className='shrink-0'>{t('common.statusBar.providerAccounts.resetsAt', { time: reset })}</span>
              ) : null}
            </div>
            <QuotaBar percent={pct} level={level} />
          </div>
        );
      })}
      {credits ? (
        <div className='text-11px text-wm-text-secondary'>
          {t('common.statusBar.providerAccounts.credits')}:{' '}
          <span className='text-wm-text-primary'>
            {account.quota?.credits_unlimited
              ? t('common.statusBar.providerAccounts.unlimited')
              : account.quota?.credits_balance}
          </span>
        </div>
      ) : null}
    </div>
  );
};

type GroupSectionProps = {
  group: ProviderGroupView;
  busyId: string | null;
  onSwitch: (account: ProviderAccountView) => void;
};

const GroupSection: React.FC<GroupSectionProps> = ({ group, busyId, onSwitch }) => {
  const { t } = useTranslation();
  const active = group.accounts.find((a) => a.is_active) ?? null;
  const others = group.accounts.filter((a) => !a.is_active);
  return (
    <section
      data-testid={`status-bar-provider-group-${group.provider}`}
      className='flex flex-col gap-6px border-b border-b-solid border-wm-border-subtle px-12px py-8px last:border-b-0'
    >
      <div className='flex min-w-0 items-center justify-between gap-8px'>
        <span className='min-w-0 truncate text-12px font-600 text-wm-text-primary'>{group.display_name}</span>
        {active ? (
          <span
            data-testid={`status-bar-provider-active-${group.provider}`}
            className='inline-flex min-w-0 max-w-[60%] shrink items-center gap-4px rd-4px bg-wm-accent-subtle px-6px text-11px leading-18px text-wm-accent'
          >
            <span className='shrink-0'>{t('common.statusBar.providerAccounts.active')}</span>
            <span className='min-w-0 truncate font-600'>{active.label}</span>
          </span>
        ) : (
          <span className='shrink-0 text-11px text-wm-text-tertiary'>
            {t('common.statusBar.providerAccounts.noActive')}
          </span>
        )}
      </div>
      {active ? <AccountQuota account={active} /> : null}
      {others.length > 0 ? (
        <ul className='m-0 flex list-none flex-col gap-2px p-0'>
          {others.map((account) => {
            const canSwitch = getAccountAllowedActions(account, group.capabilities, false).canActivate;
            const pct = accountQuotaPercent(account);
            return (
              <li
                key={account.id}
                data-testid={`status-bar-provider-account-${account.id}`}
                className='flex min-w-0 items-center gap-8px rd-4px px-6px py-2px hover:bg-fill-2'
              >
                <span className='min-w-0 flex-1 truncate text-12px text-wm-text-secondary'>{account.label}</span>
                {pct !== null ? (
                  <span className={classNames('shrink-0 text-11px', LEVEL_TEXT[quotaLevel(pct)])}>
                    {t('common.statusBar.providerAccounts.usedPercent', { percent: pct })}
                  </span>
                ) : null}
                {canSwitch ? (
                  <Button
                    size='mini'
                    type='text'
                    data-testid={`status-bar-provider-switch-${account.id}`}
                    loading={busyId === account.id}
                    disabled={busyId !== null && busyId !== account.id}
                    onClick={() => onSwitch(account)}
                    className='!h-20px shrink-0 !px-6px !text-11px'
                  >
                    {t('common.statusBar.providerAccounts.switch')}
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
};

/**
 * Status bar pill + popover for AI provider accounts and quotas.
 *
 * Reads the real `/api/provider-accounts` list, switches with `activate`, and
 * refreshes quotas with per-account `refresh`. When the endpoint is missing
 * (older Core: 404/405/501) or fails, the pill renders nothing.
 */
const StatusBarProviderAccountsPill: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [support, setSupport] = useState<Support>('unknown');
  const [data, setData] = useState<ProviderAccountsListResponse | null>(null);
  const [open, setOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await providerAccounts.list.invoke();
      if (!mounted.current) return;
      if (!res || !Array.isArray(res.groups)) {
        setSupport('unavailable');
        return;
      }
      setData(res);
      setSupport('supported');
    } catch (error) {
      if (!mounted.current) return;
      // Older Core without the endpoint, or a transient failure: hide quietly.
      if (isUnsupportedError(error)) setSupport('unavailable');
      else setSupport((prev) => (prev === 'supported' ? prev : 'unavailable'));
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      void load();
    }, POLL_INTERVAL_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [load]);

  const groups = useMemo(() => orderProviderGroups(data?.groups ?? []), [data]);
  const summary = useMemo(() => summarizeForPill(data), [data]);

  const handleRefresh = useCallback(async () => {
    if (!data) return;
    setRefreshing(true);
    setFeedback(null);
    try {
      const targets = data.groups.flatMap((g) =>
        g.accounts.filter((a) => a.is_active && a.supported_actions.includes('refresh'))
      );
      const results = await Promise.allSettled(targets.map((a) => providerAccounts.refresh.invoke({ id: a.id })));
      await load();
      if (results.some((r) => r.status === 'rejected') && mounted.current) {
        setFeedback({ tone: 'error', text: t('common.statusBar.providerAccounts.refreshFailed') });
      }
    } finally {
      if (mounted.current) setRefreshing(false);
    }
  }, [data, load, t]);

  const handleSwitch = useCallback(
    async (account: ProviderAccountView) => {
      setBusyId(account.id);
      setFeedback(null);
      try {
        const result = await providerAccounts.activate.invoke({ id: account.id });
        await load();
        const restart = readRestartRequirement(result);
        const text = restart.required
          ? restart.sessionCount !== null && restart.sessionCount > 0
            ? t('common.statusBar.providerAccounts.switchedRestartCount', {
                label: account.label,
                count: restart.sessionCount,
              })
            : t('common.statusBar.providerAccounts.switchedRestart', { label: account.label })
          : t('common.statusBar.providerAccounts.switched', { label: account.label });
        if (mounted.current) setFeedback({ tone: 'success', text });
        if (restart.required) Message.warning(text);
        else Message.success(text);
      } catch (error) {
        const text = extractErrorMessage(error, t('common.statusBar.providerAccounts.switchFailed'));
        if (mounted.current) setFeedback({ tone: 'error', text });
        Message.error(text);
      } finally {
        if (mounted.current) setBusyId(null);
      }
    },
    [load, t]
  );

  const goManage = useCallback(() => {
    setOpen(false);
    Promise.resolve(navigate(MANAGE_PATH)).catch((error) => console.error('Navigation failed:', error));
  }, [navigate]);

  if (support !== 'supported' || !data || groups.length === 0) return null;

  const level: QuotaLevel = summary.kind === 'quota' ? summary.level : 'normal';
  const accountText =
    summary.kind !== 'none' && summary.activeLabel !== null
      ? summary.activeLabel
      : summary.kind !== 'none' && summary.activeCount > 0
        ? t('common.statusBar.providerAccounts.activeCount', { count: summary.activeCount })
        : t('common.statusBar.providerAccounts.noActive');
  const primary =
    summary.kind === 'quota'
      ? t('common.statusBar.providerAccounts.usedPercent', { percent: summary.percent })
      : accountText;
  const secondary = summary.kind === 'quota' ? accountText : t('common.statusBar.providerAccounts.quotaUnavailable');
  const tooltip = t('common.statusBar.providerAccounts.tooltip');

  const content = (
    <div
      data-testid='status-bar-provider-accounts-popover'
      className='flex max-h-[min(480px,calc(100vh-64px))] w-[min(360px,calc(100vw-16px))] flex-col'
    >
      <div className='flex items-center justify-between gap-8px border-b border-b-solid border-wm-border-subtle px-12px py-6px'>
        <span className='min-w-0 truncate text-12px font-600 text-wm-text-primary'>
          {t('common.statusBar.providerAccounts.title')}
        </span>
        <Tooltip content={t('common.statusBar.providerAccounts.refresh')} position='top' mini>
          <Button
            type='text'
            size='mini'
            data-testid='status-bar-provider-accounts-refresh'
            aria-label={t('common.statusBar.providerAccounts.refresh')}
            loading={refreshing}
            onClick={() => void handleRefresh()}
            icon={<Refresh theme='outline' size={13} />}
            className='!h-22px !w-22px !px-0 !text-wm-text-secondary'
          />
        </Tooltip>
      </div>
      <div className='min-h-0 flex-1 overflow-y-auto'>
        {groups.map((group) => (
          <GroupSection key={group.provider} group={group} busyId={busyId} onSwitch={(a) => void handleSwitch(a)} />
        ))}
      </div>
      {feedback ? (
        <div
          role='status'
          data-testid='status-bar-provider-accounts-feedback'
          className={classNames(
            'border-t border-t-solid border-wm-border-subtle px-12px py-6px text-11px',
            feedback.tone === 'error' ? 'text-wm-status-failed' : 'text-wm-text-secondary'
          )}
        >
          {feedback.text}
        </div>
      ) : null}
      <div className='flex items-center justify-between gap-8px border-t border-t-solid border-wm-border-subtle px-6px py-4px'>
        <Button
          type='text'
          size='mini'
          data-testid='status-bar-provider-accounts-manage'
          onClick={goManage}
          className='!h-22px !px-6px !text-11px !text-wm-text-secondary'
        >
          <span className='inline-flex items-center gap-4px'>
            <Setting theme='outline' size={12} />
            {t('common.statusBar.providerAccounts.manage')}
          </span>
        </Button>
      </div>
    </div>
  );

  return (
    <Popover
      trigger='click'
      position='tr'
      popupVisible={open}
      onVisibleChange={(visible) => {
        setOpen(visible);
        if (visible) {
          setFeedback(null);
          void load();
        }
      }}
      content={content}
      className='status-bar-provider-accounts-popover'
    >
      <span className='inline-flex min-w-0 max-w-full'>
        <Tooltip content={tooltip} position='top' mini disabled={open}>
          <Button
            type='text'
            size='mini'
            data-testid='status-bar-provider-accounts'
            data-quota-level={level}
            aria-label={tooltip}
            aria-haspopup='dialog'
            aria-expanded={open}
            className={classNames(
              'inline-flex !h-20px min-w-0 max-w-200px items-center gap-4px rd-4px !px-6px !text-11px leading-20px hover:!bg-fill-3',
              level === 'normal' ? '!text-wm-text-secondary' : '',
              level === 'warning' ? '!text-wm-status-needs-you !font-600' : '',
              level === 'danger' ? '!text-wm-status-failed !font-600' : ''
            )}
          >
            <span className='inline-flex min-w-0 items-center gap-4px'>
              {summary.kind === 'quota' ? (
                <span aria-hidden className={classNames('block size-6px shrink-0 rd-full', LEVEL_DOT[level])} />
              ) : (
                <Peoples {...ICON_PROPS} />
              )}
              <span className='min-w-0 truncate' data-testid='status-bar-provider-accounts-primary'>
                {primary}
              </span>
              <span
                className='hidden min-w-0 truncate text-wm-text-tertiary md:inline'
                data-testid='status-bar-provider-accounts-secondary'
              >
                · {secondary}
              </span>
            </span>
          </Button>
        </Tooltip>
      </span>
    </Popover>
  );
};

export default StatusBarProviderAccountsPill;
