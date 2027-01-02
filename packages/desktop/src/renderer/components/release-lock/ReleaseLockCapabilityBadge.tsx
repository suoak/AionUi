/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ReleaseLockSummary } from '@/common/types/releaseLock';
import { Tooltip } from '@arco-design/web-react';
import { Lock } from '@icon-park/react';
import classNames from 'classnames';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { resolveCapabilityView, type ReleaseLockCapabilityTone } from './releaseLockModel';

const TONE_DOT: Record<ReleaseLockCapabilityTone, string> = {
  success: 'bg-wm-status-done',
  warning: 'bg-wm-status-needs-you',
  unsupported: 'bg-wm-status-needs-you',
  muted: 'bg-fill-4',
};

const TONE_TEXT: Record<ReleaseLockCapabilityTone, string> = {
  success: 'text-t-primary',
  warning: 'text-[rgb(var(--warning-6))]',
  unsupported: 'text-[rgb(var(--warning-6))]',
  muted: 'text-t-secondary',
};

/**
 * Honest per-backend release-lock capability indicator.
 * Renders nothing when summary is absent (older Core <= v0.6.2).
 */
const ReleaseLockCapabilityBadge: React.FC<{
  summary: ReleaseLockSummary | null | undefined;
  variant?: 'inline' | 'detail';
}> = ({ summary, variant = 'detail' }) => {
  const { t } = useTranslation();
  const view = resolveCapabilityView(summary);
  if (!view) return null;

  const statusText = t(view.statusKey);
  const explanation = view.coreNote ?? t(view.hintKey);

  if (variant === 'inline') {
    return (
      <Tooltip content={explanation}>
        <div
          data-testid='release-lock-capability'
          data-support={view.support}
          data-enabled={String(view.enabled)}
          className='box-border flex flex-wrap items-center gap-6px px-10px py-6px rd-[var(--wm-radius-inner)] bg-wm-raised border border-solid border-wm-border-subtle text-12px min-w-0'
        >
          <span className={classNames('shrink-0 w-6px h-6px rd-full', TONE_DOT[view.tone])} aria-hidden />
          <Lock theme='outline' size='12' className='shrink-0 text-t-secondary' />
          <span className='text-t-secondary shrink-0'>{t('conversation.taskBoard.releaseLock.capability.label')}:</span>
          <span
            className={classNames('font-medium break-words', TONE_TEXT[view.tone])}
            data-testid='release-lock-capability-status'
          >
            {statusText}
          </span>
          {view.enabled && view.support === 'unsupported' ? (
            <span className='text-t-secondary break-words' data-testid='release-lock-capability-note'>
              · {explanation}
            </span>
          ) : null}
        </div>
      </Tooltip>
    );
  }

  return (
    <div
      data-testid='release-lock-capability'
      data-support={view.support}
      data-enabled={String(view.enabled)}
      className='box-border flex flex-col gap-4px px-10px py-8px rd-[var(--wm-radius-inner)] bg-wm-raised border border-solid border-wm-border-subtle text-12px min-w-0'
    >
      <div className='flex flex-wrap items-center justify-between gap-6px min-w-0'>
        <span className='flex items-center gap-6px min-w-0'>
          <span className={classNames('shrink-0 w-6px h-6px rd-full', TONE_DOT[view.tone])} aria-hidden />
          <Lock theme='outline' size='12' className='shrink-0 text-t-secondary' />
          <span
            className={classNames('font-medium break-words', TONE_TEXT[view.tone])}
            data-testid='release-lock-capability-status'
          >
            {statusText}
          </span>
        </span>
        <span className='text-t-tertiary font-mono truncate max-w-full' data-testid='release-lock-capability-backend'>
          {view.backend}
        </span>
      </div>
      <div className='text-t-secondary break-words leading-18px' data-testid='release-lock-capability-note'>
        {explanation}
      </div>
    </div>
  );
};

export default ReleaseLockCapabilityBadge;
