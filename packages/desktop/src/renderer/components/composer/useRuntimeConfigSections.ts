/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { Message } from '@arco-design/web-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import {
  classifyConfigSetError,
  type AcpDerivedOption,
  type useAcpConfigOptions,
} from '@/renderer/hooks/agent/useAcpConfigOptions';
import type { RuntimeSection } from './ComposerRuntimeButton';

type RuntimeConfig = ReturnType<typeof useAcpConfigOptions>;

export const configErrorMessageKey = (error: unknown): string => {
  const kind = classifyConfigSetError(error);
  if (kind === 'command_ack') return 'agent.config.commandAck';
  if (kind === 'confirmation_timeout') return 'agent.config.timeout';
  if (kind === 'config_update_in_progress') return 'agent.config.busy';
  if (kind === 'config_persistence_failed') return 'agent.config.persistenceFailed';
  return 'agent.config.failed';
};

export const optionLabel = (option: AcpDerivedOption | null | undefined): string | null => {
  if (!option?.currentValue) return null;
  return option.options.find((item) => item.value === option.currentValue)?.label || option.currentValue;
};

/**
 * Effort tier and permission mode, straight from the agent's ACP config options
 * (the same source the header selector and `AgentModeSelector` used). A section
 * is left out when the agent does not report the option.
 */
export const useRuntimeConfigSections = (runtimeConfig: RuntimeConfig): RuntimeSection[] => {
  const { t } = useTranslation();
  const { thoughtLevel, mode, setConfigOption, setStatus } = runtimeConfig;
  const isBlocked = runtimeConfig.isConfigOptionBlocked ?? (() => false);
  const setting = setStatus?.state === 'setting';

  return useMemo(() => {
    const sections: RuntimeSection[] = [];
    if (thoughtLevel && thoughtLevel.options.length > 0) {
      sections.push({
        key: 'tier',
        title: t('conversation.composer.runtime.tier'),
        current: thoughtLevel.currentValue,
        options: thoughtLevel.options.map((item) => ({
          value: item.value,
          label: item.label,
          description: item.description ?? undefined,
        })),
        disabled: setting || isBlocked(thoughtLevel.id),
        onSelect: async (value) => {
          try {
            await setConfigOption(thoughtLevel.id, value);
            Message.success(t('agent.thoughtLevel.switchSuccess'));
          } catch (error) {
            Message.error(t(configErrorMessageKey(error)));
          }
        },
      });
    }
    if (mode && mode.options.length > 0) {
      sections.push({
        key: 'permission',
        title: t('conversation.composer.runtime.permission'),
        current: mode.currentValue,
        options: mode.options.map((item) => ({
          value: item.value,
          label: t(`agentMode.${item.value}`, { defaultValue: item.label }),
          description: item.description ?? undefined,
        })),
        disabled: setting || isBlocked(mode.id),
        onSelect: async (value) => {
          try {
            const applied = await setConfigOption(mode.id, value);
            const landed = applied?.find((option) => option.id === mode.id)?.current_value === value;
            if (!landed) {
              Message.info(t('agentMode.switchPendingNextTurn'));
              return;
            }
            Message.success(t('agentMode.switchSuccess'));
          } catch (error) {
            Message.error(t(configErrorMessageKey(error)));
          }
        },
      });
    }
    return sections;
  }, [isBlocked, mode, setConfigOption, setting, t, thoughtLevel]);
};
