/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { STEERING_MODE_LABEL, steeringModes } from './steeringHintModel';

type Props = {
  /** True while a turn of this conversation is running. */
  running: boolean;
  /** Conversation capabilities as Core reported them (`steering` is absent on older cores). */
  capabilities: unknown;
};

/**
 * Batch 3 PR-8: a subtle line above the input bar, shown only while a turn runs and
 * only when Core reports its real steering capabilities. Lists exactly the modes
 * Core flagged as supported; silent otherwise.
 */
const SteeringHint: React.FC<Props> = ({ running, capabilities }) => {
  const { t } = useTranslation();
  if (!running) return null;
  const modes = steeringModes(capabilities);
  if (modes.length === 0) return null;
  return (
    <div
      className='flex flex-wrap items-baseline gap-x-6px gap-y-2px px-4px pb-4px text-12px leading-18px text-t-tertiary min-w-0'
      data-testid='steering-hint'
      data-modes={modes.join(',')}
      role='status'
    >
      <span className='shrink-0'>{t('conversation.steeringHint.label')}</span>
      <span className='min-w-0 break-words text-t-secondary'>
        {modes.map((mode) => t(STEERING_MODE_LABEL[mode])).join(' · ')}
      </span>
    </div>
  );
};

export default SteeringHint;
