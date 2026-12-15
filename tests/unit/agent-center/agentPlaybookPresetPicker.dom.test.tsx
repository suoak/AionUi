import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import AgentPlaybookPresetPicker from '@/renderer/pages/agent-center/AgentPlaybookPresetPicker';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en-US' } }),
}));

describe('Agent playbook preset picker', () => {
  it('renders presets and selects one', () => {
    const onSelect = vi.fn();
    render(<AgentPlaybookPresetPicker onSelect={onSelect} />);
    expect(screen.getByTestId('agent-playbook-preset-picker')).toBeInTheDocument();
    const first = screen.getByTestId('agent-playbook-preset-codeReview');
    fireEvent.click(first);
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'codeReview' }));
  });
});
