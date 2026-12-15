/**
 * @license
 * Copyright 2026 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { agentLibraryPath } from '@renderer/pages/agent-center/agentLibraryRoutes';
import { classicThemeIdFor } from '@/common/theme/resolveTheme';
import { WorkMateModal } from '@/renderer/components/base';
import WmIcon from '@/renderer/components/design/WmIcon';
import { useThemeContext } from '@/renderer/hooks/context/ThemeContext';
import { Button } from '@arco-design/web-react';
import { ListCheckbox, Platte, Robot } from '@icon-park/react';
import type { Icon } from '@icon-park/react/es/runtime';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

type Screen = { id: 'tasks' | 'agents' | 'theme'; icon: Icon; title: string; body: string; open?: string };

export type WhatsNewDialogProps = {
  visible: boolean;
  /** Close and never show again. */
  onFinish: () => void;
};

/**
 * 3.0 V6 "What's new" for people who used WorkMate before: three skippable
 * screens (tasks, agents in one place, the new look) with a real way into
 * each, including a one-click return to the classic palette.
 */
const WhatsNewDialog: React.FC<WhatsNewDialogProps> = ({ visible, onFinish }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { activeId, selectTheme } = useThemeContext();
  const [index, setIndex] = useState(0);
  const classicId = activeId ? classicThemeIdFor(activeId) : null;

  const screens: Screen[] = [
    {
      id: 'tasks',
      icon: ListCheckbox,
      title: t('guid.whatsNew.tasks.title'),
      body: t('guid.whatsNew.tasks.body'),
      open: '/tasks',
    },
    {
      id: 'agents',
      icon: Robot,
      title: t('guid.whatsNew.agents.title'),
      body: t('guid.whatsNew.agents.body'),
      open: agentLibraryPath.list,
    },
    {
      id: 'theme',
      icon: Platte,
      title: t('settings.cssTheme.refreshNotice.title'),
      body: t('settings.cssTheme.refreshNotice.content'),
    },
  ];
  const screen = screens[index];
  const last = index === screens.length - 1;

  return (
    <WorkMateModal
      variant='standard'
      visible={visible}
      onCancel={onFinish}
      maskClosable={false}
      unmountOnExit
      className='w-[min(480px,calc(100vw-32px))] max-w-480px'
      header={{ title: t('guid.whatsNew.title'), showClose: true }}
      footer={
        <div className='flex items-center justify-between gap-12px'>
          <span className='flex items-center gap-6px' aria-hidden='true'>
            {screens.map((item, i) => (
              <span
                key={item.id}
                className='inline-block w-6px h-6px rd-full'
                style={{ background: i === index ? 'var(--wm-accent)' : 'var(--wm-border-default)' }}
              />
            ))}
          </span>
          <span className='flex items-center gap-8px'>
            {!last ? (
              <Button type='text' size='small' onClick={onFinish} data-testid='whats-new-skip'>
                {t('guid.whatsNew.skip')}
              </Button>
            ) : null}
            {last && classicId ? (
              <Button
                size='small'
                data-testid='theme-refresh-restore-classic'
                onClick={() => {
                  void selectTheme(classicId);
                  onFinish();
                }}
              >
                {t('settings.cssTheme.refreshNotice.restoreClassic')}
              </Button>
            ) : null}
            <Button
              type='primary'
              size='small'
              data-testid='whats-new-next'
              onClick={() => (last ? onFinish() : setIndex(index + 1))}
            >
              {last
                ? classicId
                  ? t('settings.cssTheme.refreshNotice.keep')
                  : t('guid.whatsNew.done')
                : t('guid.firstRun.next')}
            </Button>
          </span>
        </div>
      }
    >
      <div className='flex gap-14px' data-testid='whats-new' data-screen={screen.id}>
        <span className='shrink-0 inline-flex items-center justify-center w-36px h-36px rd-[var(--wm-radius-card)] bg-wm-accent-subtle text-wm-accent'>
          <WmIcon icon={screen.icon} size={18} />
        </span>
        <div className='min-w-0 flex flex-col gap-6px'>
          <div className='text-15px font-medium text-wm-text-primary'>{screen.title}</div>
          <div className='text-13px leading-20px text-wm-text-secondary'>{screen.body}</div>
          {screen.open ? (
            <div>
              <Button
                type='text'
                size='small'
                className='!px-0'
                data-testid={`whats-new-open-${screen.id}`}
                onClick={() => {
                  onFinish();
                  navigate(screen.open!);
                }}
              >
                {t(`guid.whatsNew.${screen.id}.open`)}
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </WorkMateModal>
  );
};

export default WhatsNewDialog;
