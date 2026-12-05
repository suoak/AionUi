/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it, vi } from 'vitest';

import { buildGuidRuntimeSections, type GuidRuntimeInput } from '@/renderer/pages/guid/utils/guidRuntimeSections';

const base = (over: Partial<GuidRuntimeInput> = {}): GuidRuntimeInput => ({
  providerBased: false,
  modelList: [],
  currentModel: undefined,
  onSelectProviderModel: vi.fn(),
  acpModelInfo: null,
  selectedAcpModel: null,
  onSelectAcpModel: vi.fn(),
  thoughtLevel: null,
  onSelectThoughtLevel: vi.fn(),
  modes: [],
  selectedMode: '',
  onSelectMode: vi.fn(),
  onAddModel: vi.fn(),
  labels: {
    model: 'Model',
    tier: 'Effort',
    permission: 'Permission',
    addModel: 'Add model',
    modeLabel: (m) => m.label,
  },
  ...over,
});

describe('buildGuidRuntimeSections', () => {
  it('offers nothing an agent does not report', () => {
    expect(buildGuidRuntimeSections(base())).toEqual({ sections: [], summary: '' });
  });

  it('ACP: models, effort and permission from what the agent reported', () => {
    const input = base({
      acpModelInfo: {
        current_model_id: 'opus',
        current_model_label: 'Opus',
        available_models: [
          { id: 'opus', label: 'Opus' },
          { id: 'sonnet', label: 'Sonnet' },
        ],
      },
      thoughtLevel: {
        id: 'effort',
        category: 'thought_level',
        currentValue: 'high',
        options: [
          { value: 'low', label: 'Low' },
          { value: 'high', label: 'High' },
        ],
      },
      modes: [
        { value: 'default', label: 'Ask every time' },
        { value: 'yolo', label: 'Full access' },
      ],
      selectedMode: 'default',
    });
    const { sections, summary } = buildGuidRuntimeSections(input);
    expect(sections.map((section) => section.key)).toEqual(['model', 'tier', 'permission']);
    expect(summary).toBe('Opus · High · Ask every time');
    void sections[0].onSelect('sonnet');
    expect(input.onSelectAcpModel).toHaveBeenCalledWith('sonnet');
    void sections[1].onSelect('low');
    expect(input.onSelectThoughtLevel).toHaveBeenCalledWith('low');
    void sections[2].onSelect('yolo');
    expect(input.onSelectMode).toHaveBeenCalledWith('yolo');
  });

  it('a picked ACP model leads the summary', () => {
    const { summary, sections } = buildGuidRuntimeSections(
      base({
        acpModelInfo: {
          current_model_id: 'opus',
          current_model_label: 'Opus',
          available_models: [
            { id: 'opus', label: 'Opus' },
            { id: 'sonnet', label: 'Sonnet' },
          ],
        },
        selectedAcpModel: 'sonnet',
      })
    );
    expect(sections[0].current).toBe('sonnet');
    expect(summary).toBe('Sonnet');
  });

  it('provider-based agents pick from enabled providers, always with Add model, and no effort tier', () => {
    const provider = { id: 'p1', name: 'Local', platform: 'custom', base_url: '', api_key: '', models: ['m1', 'm2'] };
    const off = { ...provider, id: 'p2', name: 'Off', enabled: false, models: ['x'] };
    const input = base({
      providerBased: true,
      modelList: [provider, off] as never,
      currentModel: { ...provider, use_model: 'm1' } as never,
      thoughtLevel: { id: 'e', category: 'thought_level', options: [{ value: 'low', label: 'Low' }] },
    });
    const { sections, summary } = buildGuidRuntimeSections(input);
    expect(sections.map((section) => section.key)).toEqual(['model']);
    expect(sections[0].options.map((option) => option.value)).toEqual(['p1::m1', 'p1::m2']);
    expect(sections[0].current).toBe('p1::m1');
    expect(summary).toBe('m1');
    void sections[0].onSelect('p1::m2');
    expect(input.onSelectProviderModel).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1', use_model: 'm2' }));
    sections[0].action?.onSelect();
    expect(input.onAddModel).toHaveBeenCalled();
  });

  it('provider-based with no providers still offers Add model', () => {
    const { sections } = buildGuidRuntimeSections(base({ providerBased: true }));
    expect(sections).toHaveLength(1);
    expect(sections[0].options).toEqual([]);
    expect(sections[0].action?.label).toBe('Add model');
  });
});
