/**
 * @license
 * Copyright 2026 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { CLASSIC_DARK_THEME_ID, CLASSIC_LIGHT_THEME_ID, CLASSIC_SYSTEM_THEME_ID } from '@/common/theme/constants';
import { WorkMateModal } from '@/renderer/components/base';
import WmIcon from '@/renderer/components/design/WmIcon';
import LanguageSwitcher from '@/renderer/components/settings/LanguageSwitcher';
import { useThemeContext } from '@/renderer/hooks/context/ThemeContext';
import PreflightBadge from '@/renderer/pages/agent-center/PreflightBadge';
import { useAgentPreflight } from '@/renderer/pages/agent-center/useAgentPreflight';
import { Button } from '@arco-design/web-react';
import { CloudStorage, FolderOpen, Moon, Refresh, Sun, System } from '@icon-park/react';
import type { Icon } from '@icon-park/react/es/runtime';
import classNames from 'classnames';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { anyAgentReady } from './firstRunModel';

const THEME_CHOICES: Array<{ id: string; icon: Icon; labelKey: string }> = [
  { id: CLASSIC_SYSTEM_THEME_ID, icon: System, labelKey: 'settings.cssTheme.classicFollowSystem' },
  { id: CLASSIC_LIGHT_THEME_ID, icon: Sun, labelKey: 'settings.cssTheme.builtinNames.classicLight' },
  { id: CLASSIC_DARK_THEME_ID, icon: Moon, labelKey: 'settings.cssTheme.builtinNames.classicDark' },
];

const STEPS = 3;

export type FirstRunGuideProps = {
  visible: boolean;
  /** Project folder already set on the home, if any. */
  folder?: string;
  onPickFolder: () => void;
  onClearFolder: () => void;
  /** Close and never show again (Start, Skip, or leaving for another page). */
  onFinish: () => void;
};

/**
 * 3.0 V6 first-run guide, a dialog over the home: language and look, agent
 * check (C5 preflight), then where to work. Closing lands on the home, whose
 * starters already put Code first when the chosen folder is a repository.
 */
const FirstRunGuide: React.FC<FirstRunGuideProps> = ({ visible, folder, onPickFolder, onClearFolder, onFinish }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { activeId, selectTheme } = useThemeContext();
  const { byAgentId, reload, loaded } = useAgentPreflight();
  const [step, setStep] = useState(0);
  const agents = useMemo(() => [...byAgentId.values()], [byAgentId]);
  const ready = anyAgentReady(agents);

  const leaveTo = (path: string) => {
    onFinish();
    navigate(path);
  };

  const title = [t('guid.firstRun.welcome.title'), t('guid.firstRun.agents.title'), t('guid.firstRun.folder.title')][
    step
  ];
  const desc = [t('guid.firstRun.welcome.desc'), t('guid.firstRun.agents.desc'), t('guid.firstRun.folder.desc')][step];

  const welcome = (
    <div className='flex flex-col gap-16px'>
      <div className='flex items-center justify-between gap-12px'>
        <span className='text-13px text-wm-text-secondary'>{t('settings.language')}</span>
        <LanguageSwitcher />
      </div>
      <div className='flex flex-col gap-8px'>
        <span className='text-13px text-wm-text-secondary'>{t('guid.firstRun.welcome.theme')}</span>
        <div className='grid gap-8px' style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))' }}>
          {THEME_CHOICES.map((choice) => {
            const selected = activeId === choice.id;
            return (
              <button
                key={choice.id}
                type='button'
                data-testid={`first-run-theme-${choice.id}`}
                aria-pressed={selected}
                onClick={() => void selectTheme(choice.id)}
                className={classNames(
                  'flex items-center gap-8px px-12px py-10px rd-[var(--wm-radius-card)] border border-solid cursor-pointer text-13px text-start transition-colors duration-120',
                  selected
                    ? 'border-wm-accent bg-wm-accent-subtle text-wm-text-primary'
                    : 'border-wm-border-default bg-wm-raised text-wm-text-secondary hover:text-wm-text-primary'
                )}
              >
                <WmIcon icon={choice.icon} className={selected ? 'text-wm-accent shrink-0' : 'shrink-0'} />
                <span className='min-w-0 truncate'>{t(choice.labelKey)}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  const agentCheck = (
    <div className='flex flex-col gap-8px' data-testid='first-run-agents'>
      {!loaded ? (
        <div className='py-12px text-13px text-wm-text-tertiary'>{t('guid.firstRun.agents.checking')}</div>
      ) : agents.length === 0 ? (
        <div className='py-12px text-13px text-wm-text-tertiary'>{t('guid.firstRun.agents.none')}</div>
      ) : (
        <div className='max-h-240px overflow-y-auto flex flex-col gap-4px'>
          {agents.map((agent) => (
            <div
              key={agent.id}
              data-testid={`first-run-agent-${agent.id}`}
              className='flex items-center justify-between gap-12px px-12px py-8px rd-[var(--wm-radius-control)] bg-wm-raised'
            >
              <span className='min-w-0 truncate text-13px text-wm-text-primary'>{agent.name}</span>
              {/* The Fix button leaves for the repair page: the guide is done then. */}
              <span
                onClickCapture={(event) => {
                  if ((event.target as HTMLElement).closest('[data-testid="agent-preflight-fix"]')) onFinish();
                }}
              >
                <PreflightBadge preflight={agent} />
              </span>
            </div>
          ))}
        </div>
      )}
      <div>
        <Button size='small' type='text' className='!px-0' onClick={reload} data-testid='first-run-recheck'>
          <span className='inline-flex items-center gap-6px'>
            <WmIcon icon={Refresh} size={14} />
            {t('guid.firstRun.agents.recheck')}
          </span>
        </Button>
      </div>
    </div>
  );

  const where = (
    <div className='flex flex-col gap-8px'>
      <button
        type='button'
        data-testid='first-run-pick-folder'
        onClick={onPickFolder}
        className={classNames(
          'flex items-center gap-10px px-12px py-10px rd-[var(--wm-radius-card)] border border-solid cursor-pointer text-start transition-colors duration-120',
          folder
            ? 'border-wm-accent bg-wm-accent-subtle'
            : 'border-wm-border-default bg-wm-raised hover:border-wm-border-strong'
        )}
      >
        <WmIcon icon={FolderOpen} className='shrink-0 text-wm-text-secondary' />
        <span className='min-w-0 flex-1'>
          <span className='block text-13px text-wm-text-primary'>
            {folder ? t('guid.firstRun.folder.change') : t('guid.firstRun.folder.pick')}
          </span>
          {folder ? (
            <span className='block text-12px text-wm-text-tertiary truncate' title={folder} dir='ltr'>
              {folder}
            </span>
          ) : null}
        </span>
      </button>
      <button
        type='button'
        data-testid='first-run-just-chat'
        onClick={onClearFolder}
        className={classNames(
          'px-12px py-10px rd-[var(--wm-radius-card)] border border-solid cursor-pointer text-start text-13px transition-colors duration-120',
          folder
            ? 'border-wm-border-default bg-wm-raised text-wm-text-secondary hover:text-wm-text-primary'
            : 'border-wm-accent bg-wm-accent-subtle text-wm-text-primary'
        )}
      >
        {t('guid.firstRun.folder.chat')}
      </button>
      <div>
        <Button
          size='small'
          type='text'
          className='!px-0'
          onClick={() => leaveTo('/settings/remote-host')}
          data-testid='first-run-remote-host'
        >
          <span className='inline-flex items-center gap-6px'>
            <WmIcon icon={CloudStorage} size={14} />
            {t('guid.firstRun.folder.remote')}
          </span>
        </Button>
      </div>
    </div>
  );

  const last = step === STEPS - 1;
  const nextLabel = last
    ? t('guid.firstRun.start')
    : step === 1 && loaded && agents.length > 0 && !ready
      ? t('guid.firstRun.agents.later')
      : t('guid.firstRun.next');

  return (
    <WorkMateModal
      variant='standard'
      visible={visible}
      onCancel={onFinish}
      maskClosable={false}
      unmountOnExit
      className='w-[min(520px,calc(100vw-32px))] max-w-520px'
      header={{ title, subtitle: desc, showClose: false }}
      footer={
        <div className='flex items-center justify-between gap-12px'>
          <span className='text-12px text-wm-text-tertiary' data-testid='first-run-step'>
            {t('guid.firstRun.step', { current: step + 1, total: STEPS })}
          </span>
          <span className='flex items-center gap-8px'>
            <Button type='text' size='small' onClick={onFinish} data-testid='first-run-skip'>
              {t('guid.firstRun.skip')}
            </Button>
            {step > 0 ? (
              <Button size='small' onClick={() => setStep(step - 1)} data-testid='first-run-back'>
                {t('guid.firstRun.back')}
              </Button>
            ) : null}
            <Button
              type='primary'
              size='small'
              data-testid='first-run-next'
              onClick={() => (last ? onFinish() : setStep(step + 1))}
            >
              {nextLabel}
            </Button>
          </span>
        </div>
      }
    >
      <div data-testid='first-run-guide' data-step={step + 1}>
        {step === 0 ? welcome : step === 1 ? agentCheck : where}
      </div>
    </WorkMateModal>
  );
};

export default FirstRunGuide;
