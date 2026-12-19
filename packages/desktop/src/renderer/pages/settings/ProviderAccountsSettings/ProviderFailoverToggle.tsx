/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Switch } from '@arco-design/web-react';
import { useTranslation } from 'react-i18next';
import type { ProviderGroupView } from '@/common/types/provider/providerAccountApi';

export interface ProviderFailoverToggleProps {
  group: ProviderGroupView;
  busy?: boolean;
  onChange: (group: ProviderGroupView, enabled: boolean) => void;
}

/**
 * Opt-in quota auto-failover policy row for multi-account providers (Core #337).
 */
const ProviderFailoverToggle: React.FC<ProviderFailoverToggleProps> = ({ group, busy = false, onChange }) => {
  const { t } = useTranslation();
  const checked = group.auto_switch_on_quota_exhausted === true;
  const labelId = 'provider-failover-label-' + group.provider;

  return (
    <div
      data-testid={'provider-failover-policy-' + group.provider}
      className='flex flex-wrap items-center justify-between gap-10px rounded-8px border border-border-2 bg-2/40 px-12px py-10px'
    >
      <div className='flex min-w-0 flex-1 flex-col gap-2px' style={{ minWidth: 180 }}>
        <span id={labelId} className='text-13px font-medium text-t-primary'>
          {t('settings.providerAccounts.failover.label')}
        </span>
        <span className='text-12px leading-relaxed text-t-secondary'>
          {t('settings.providerAccounts.failover.description')}
        </span>
      </div>
      <Switch
        size='small'
        checked={checked}
        loading={busy}
        disabled={busy}
        aria-labelledby={labelId}
        data-testid={'provider-failover-switch-' + group.provider}
        onChange={(value) => onChange(group, value)}
      />
    </div>
  );
};

export default ProviderFailoverToggle;
