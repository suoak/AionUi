/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type { IProvider, TProviderWithModel } from '@/common/config/storage';
import type { AcpModelInfo } from '@/common/types/platform/acpTypes';
import type { RuntimeSection } from '@/renderer/components/composer/ComposerRuntimeButton';
import type { AgentModeOption } from '@/renderer/utils/model/agentTypes';
import type { AgentRuntimeDerivedOption } from '@/renderer/utils/model/agentRuntimeCatalog';
import { getAvailableModels } from './modelUtils';

const providerKey = (providerId: string, model: string): string => `${providerId}::${model}`;

export type GuidRuntimeInput = {
  /** Provider-based agents (aionrs) pick from configured providers; ACP agents from what the agent reported. */
  providerBased: boolean;
  modelList: IProvider[];
  currentModel: TProviderWithModel | undefined;
  onSelectProviderModel: (model: TProviderWithModel) => void | Promise<void>;
  acpModelInfo: AcpModelInfo | null;
  selectedAcpModel: string | null;
  onSelectAcpModel: (id: string) => void;
  thoughtLevel: AgentRuntimeDerivedOption | null | undefined;
  onSelectThoughtLevel: (value: string) => void;
  modes: AgentModeOption[];
  selectedMode: string;
  onSelectMode: (mode: string) => void;
  onAddModel: () => void;
  labels: {
    model: string;
    tier: string;
    permission: string;
    addModel: string;
    modeLabel: (mode: AgentModeOption) => string;
  };
};

export type GuidRuntime = { sections: RuntimeSection[]; summary: string };

/**
 * The home 「模型 · 档位 · 权限」 sections, from the same state the old
 * model selector and mode switch read. Nothing here is invented: each section
 * appears only when the selected agent really offers it.
 */
export const buildGuidRuntimeSections = (input: GuidRuntimeInput): GuidRuntime => {
  const sections: RuntimeSection[] = [];
  const summaryParts: string[] = [];

  if (input.providerBased) {
    const lookup = new Map<string, { provider: IProvider; model: string }>();
    const options = input.modelList
      .filter((provider) => provider.enabled !== false)
      .flatMap((provider) =>
        getAvailableModels(provider).map((model) => {
          const value = providerKey(provider.id, model);
          lookup.set(value, { provider, model });
          return { value, label: model, group: provider.name };
        })
      );
    const current = input.currentModel?.use_model
      ? providerKey(input.currentModel.id, input.currentModel.use_model)
      : null;
    sections.push({
      key: 'model',
      title: input.labels.model,
      current,
      currentLabel: input.currentModel?.use_model ?? null,
      options,
      onSelect: (value) => {
        const hit = lookup.get(value);
        if (hit) {
          return input.onSelectProviderModel({
            ...(hit.provider as unknown as TProviderWithModel),
            use_model: hit.model,
          });
        }
      },
      action: { label: input.labels.addModel, onSelect: input.onAddModel },
    });
    if (input.currentModel?.use_model) summaryParts.push(input.currentModel.use_model);
  } else if (input.acpModelInfo && input.acpModelInfo.available_models.length > 0) {
    const info = input.acpModelInfo;
    const current = input.selectedAcpModel ?? info.current_model_id;
    sections.push({
      key: 'model',
      title: input.labels.model,
      current,
      currentLabel: info.current_model_label,
      options: info.available_models.map((model) => ({
        value: model.id,
        label: model.label,
        description: model.description,
      })),
      onSelect: (value) => input.onSelectAcpModel(value),
    });
    const label = info.available_models.find((model) => model.id === current)?.label ?? info.current_model_label;
    if (label) summaryParts.push(label);
  }

  const tier = input.providerBased ? null : input.thoughtLevel;
  if (tier && tier.options.length > 0) {
    const current = tier.currentValue || tier.options[0]?.value || null;
    sections.push({
      key: 'tier',
      title: input.labels.tier,
      current,
      options: tier.options.map((option) => ({ ...option })),
      onSelect: (value) => input.onSelectThoughtLevel(value),
    });
    const label = tier.options.find((option) => option.value === current)?.label;
    if (label) summaryParts.push(label);
  }

  if (input.modes.length > 0) {
    sections.push({
      key: 'permission',
      title: input.labels.permission,
      current: input.selectedMode,
      options: input.modes.map((mode) => ({
        value: mode.value,
        label: input.labels.modeLabel(mode),
        description: mode.description,
      })),
      onSelect: (value) => input.onSelectMode(value),
    });
    const mode = input.modes.find((item) => item.value === input.selectedMode);
    if (mode) summaryParts.push(input.labels.modeLabel(mode));
  }

  return { sections, summary: summaryParts.join(' · ') };
};
