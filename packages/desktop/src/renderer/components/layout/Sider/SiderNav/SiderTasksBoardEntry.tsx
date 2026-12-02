/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Tooltip } from '@arco-design/web-react';
import { ViewGridCard } from '@icon-park/react';
import classNames from 'classnames';
import type { SiderTooltipProps } from '@renderer/utils/ui/siderTooltip';
import { useNeedsYou } from '@/renderer/hooks/system/needsYou/needsYouStore';

interface SiderTasksBoardEntryProps {
  isMobile: boolean;
  isActive: boolean;
  collapsed: boolean;
  siderTooltipProps: SiderTooltipProps;
  onClick: () => void;
}

const SiderTasksBoardEntry: React.FC<SiderTasksBoardEntryProps> = ({
  isMobile,
  isActive,
  collapsed,
  siderTooltipProps,
  onClick,
}) => {
  const { t } = useTranslation();
  const needsYou = useNeedsYou().count;
  const label = t('common.primaryNav.tasks');
  const tooltip =
    needsYou > 0 ? `${label} · ${t('conversation.taskBoard.flow.needsYouCount', { count: needsYou })}` : label;
  const badge =
    needsYou > 0 ? (
      <span
        data-testid='sider-tasks-needs-you'
        aria-hidden='true'
        className={classNames(
          'shrink-0 min-w-16px h-16px px-4px rd-8px bg-[rgb(var(--warning-6))] text-white text-11px leading-16px text-center',
          collapsed && 'absolute -top-2px -end-2px'
        )}
      >
        {needsYou > 99 ? '99+' : needsYou}
      </span>
    ) : null;

  return (
    <Tooltip {...siderTooltipProps} content={tooltip} position='right'>
      <Button
        type='text'
        className={classNames(
          'relative box-border h-34px w-full transition-colors rd-8px text-t-primary',
          collapsed ? 'p-0' : 'ps-10px pe-8px',
          isMobile && !collapsed && 'sider-action-btn-mobile',
          isActive ? 'bg-fill-3' : 'hover:bg-fill-3 active:bg-fill-4'
        )}
        onClick={onClick}
        aria-label={tooltip}
        aria-current={isActive ? 'page' : undefined}
        data-testid='sider-tasks-board-entry'
      >
        <span className={classNames('flex w-full items-center', collapsed ? 'justify-center' : 'gap-8px')}>
          <span className='size-22px flex items-center justify-center shrink-0' aria-hidden='true'>
            <ViewGridCard
              theme='outline'
              size={collapsed ? '20' : '16'}
              fill='currentColor'
              className='block leading-none'
              style={{ lineHeight: 0 }}
            />
          </span>
          {!collapsed && (
            <span className='collapsed-hidden min-w-0 flex-1 truncate text-start text-t-primary text-14px font-[500] leading-24px'>
              {label}
            </span>
          )}
          {badge}
        </span>
      </Button>
    </Tooltip>
  );
};

export default SiderTasksBoardEntry;
