/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { Button, Dropdown, Menu, Tooltip } from '@arco-design/web-react';
import { ArrowUp, Down } from '@icon-park/react';
import React from 'react';
import { useTranslation } from 'react-i18next';

import type { SendBoxActionsApi } from '@/renderer/components/chat/SendBox';
import WmIcon from '@/renderer/components/design/WmIcon';
import { formatKeys } from '@/renderer/components/design/KeyHint';
import type { SendControlState } from './composerModel';

export type ComposerSendAction = { key: string; label: string; onSelect: () => void; disabled?: boolean };

type Props = {
  state: SendControlState;
  api: SendBoxActionsApi;
  /** Extra send ▾ actions (e.g. "Start as task"); the ▾ is hidden when empty. */
  actions: ComposerSendAction[];
  stopping?: boolean;
};

const StopButton: React.FC<{ onStop: () => void; label: string; loading?: boolean }> = ({ onStop, label, loading }) => (
  <Tooltip content={label} position='top' mini>
    <Button
      shape='circle'
      type='secondary'
      size='small'
      loading={loading}
      aria-label={label}
      data-testid='composer-stop'
      className='sendbox-stop-button'
      icon={<span className='block mx-auto size-10px rd-2px bg-[var(--wm-status-failed)]' />}
      onClick={onStop}
    />
  </Tooltip>
);

/**
 * The composer's send slot: send (with an optional ▾ for other ways to start),
 * stop while a run is in progress, and 「排队 / 立即插话」 once the user typed
 * more during a run.
 */
const ComposerSendControl: React.FC<Props> = ({ state, api, actions, stopping }) => {
  const { t } = useTranslation();
  const stopLabel = t('conversation.composer.stop');
  const onStop = (): void => {
    api.stop().catch((): void => {});
  };

  if (state.kind === 'stop') return <StopButton onStop={onStop} label={stopLabel} loading={stopping} />;

  if (state.kind === 'split') {
    const interjectButton = (
      <Button
        size='small'
        type='primary'
        disabled={!state.canInterject || api.sendDisabled}
        onClick={api.send}
        data-testid='composer-interject'
      >
        {t('conversation.composer.interject')}
      </Button>
    );
    return (
      <div className='flex items-center gap-6px' data-testid='composer-split'>
        <Tooltip
          content={`${t('conversation.composer.queueHint')} (${formatKeys(['Mod', 'Enter'])})`}
          position='top'
          mini
        >
          <Button size='small' disabled={api.queueDisabled} onClick={api.queue} data-testid='composer-queue'>
            {t('conversation.composer.queue')}
          </Button>
        </Tooltip>
        {state.canInterject ? (
          interjectButton
        ) : (
          <Tooltip content={t('conversation.composer.interjectUnsupported')} position='top'>
            <span className='inline-flex'>{interjectButton}</span>
          </Tooltip>
        )}
        <StopButton onStop={onStop} label={stopLabel} loading={stopping} />
      </div>
    );
  }

  const sendLabel = t('conversation.composer.send');
  const sendButton = (
    <Tooltip content={`${sendLabel} (${formatKeys(['Enter'])})`} position='top' mini>
      <Button
        shape='circle'
        type='primary'
        size='small'
        disabled={api.sendDisabled}
        loading={api.sending}
        aria-label={sendLabel}
        data-testid='composer-send'
        icon={<WmIcon icon={ArrowUp} size={16} />}
        onClick={api.send}
      />
    </Tooltip>
  );
  if (actions.length === 0) return sendButton;
  return (
    <div className='flex items-center gap-2px'>
      {sendButton}
      <Dropdown
        position='tr'
        trigger='click'
        droplist={
          <Menu
            onClickMenuItem={(key) => actions.find((action) => action.key === key)?.onSelect()}
            data-testid='composer-send-menu'
          >
            {actions.map((action) => (
              <Menu.Item key={action.key} disabled={action.disabled} data-testid={`composer-send-action-${action.key}`}>
                {action.label}
              </Menu.Item>
            ))}
          </Menu>
        }
      >
        <Button
          type='text'
          size='mini'
          aria-label={t('conversation.composer.sendMenu')}
          data-testid='composer-send-menu-trigger'
          icon={<WmIcon icon={Down} size={12} />}
        />
      </Dropdown>
    </div>
  );
};

export default ComposerSendControl;
