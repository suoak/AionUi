import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AgentPlaybookFields from '@/renderer/pages/agent-center/AgentPlaybookFields';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const baseProps = {
  inputPlaceholder: '',
  onInputPlaceholderChange: vi.fn(),
  outputFormat: 'json' as const,
  onOutputFormatChange: vi.fn(),
  outputSchema: [],
  onOutputSchemaChange: vi.fn(),
  requireReview: false,
  onRequireReviewChange: vi.fn(),
};

describe('Agent playbook fields', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('adds a valid required string field from the empty state', () => {
    render(<AgentPlaybookFields {...baseProps} />);

    fireEvent.click(screen.getByTestId('agent-playbook-add-field'));

    expect(baseProps.onOutputSchemaChange).toHaveBeenCalledWith([{ name: 'field_1', type: 'string', required: true }]);
  });

  it('hides schema controls for non-JSON output formats', () => {
    render(<AgentPlaybookFields {...baseProps} outputFormat='markdown' />);

    expect(screen.queryByTestId('agent-playbook-add-field')).not.toBeInTheDocument();
  });

  it('toggles require review', () => {
    render(<AgentPlaybookFields {...baseProps} />);
    fireEvent.click(screen.getByTestId('agent-playbook-require-review'));
    expect(baseProps.onRequireReviewChange).toHaveBeenCalled();
  });

  it('shows advanced warning when requested', () => {
    render(<AgentPlaybookFields {...baseProps} showAdvancedWarning />);
    expect(screen.getByTestId('agent-playbook-advanced-warning')).toBeInTheDocument();
  });
});
