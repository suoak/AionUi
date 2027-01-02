import { cleanup, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SteeringHint from '@/renderer/pages/conversation/components/SteeringHint/SteeringHint';
import { steeringModes } from '@/renderer/pages/conversation/components/SteeringHint/steeringHintModel';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en-US' } }),
}));

afterEach(cleanup);

const caps = (steering?: Record<string, boolean>) => ({
  followup: true,
  steer: false,
  inject: false,
  tool_enforcement: 'observe-only',
  ...(steering ? { steering } : {}),
});

describe('steeringModes', () => {
  it('lists exactly the modes Core reports, in steer / queue / interrupt order', () => {
    expect(
      steeringModes(caps({ queue_while_running: true, steer_while_running: false, interrupt_then_send: true }))
    ).toEqual(['queue', 'interrupt']);
    expect(
      steeringModes(caps({ queue_while_running: true, steer_while_running: true, interrupt_then_send: true }))
    ).toEqual(['steer', 'queue', 'interrupt']);
  });

  it('is empty for older Core without steering and for malformed values', () => {
    expect(steeringModes(caps())).toEqual([]);
    expect(steeringModes(null)).toEqual([]);
    expect(steeringModes({ steering: 'yes' })).toEqual([]);
    expect(steeringModes({ steering: { queue_while_running: 'true' } })).toEqual([]);
  });
});

describe('SteeringHint', () => {
  it('shows the real modes while a turn runs', () => {
    render(
      <SteeringHint
        running
        capabilities={caps({ queue_while_running: true, steer_while_running: false, interrupt_then_send: true })}
      />
    );
    const hint = screen.getByTestId('steering-hint');
    expect(hint).toHaveAttribute('data-modes', 'queue,interrupt');
    expect(hint).toHaveTextContent('conversation.steeringHint.queue');
    expect(hint).toHaveTextContent('conversation.steeringHint.interrupt');
    expect(hint).not.toHaveTextContent('conversation.steeringHint.steer');
  });

  it('stays silent when idle, on older Core, or when no mode is supported', () => {
    const steering = { queue_while_running: true, steer_while_running: true, interrupt_then_send: true };
    const { rerender } = render(<SteeringHint running={false} capabilities={caps(steering)} />);
    expect(screen.queryByTestId('steering-hint')).toBeNull();
    rerender(<SteeringHint running capabilities={caps()} />);
    expect(screen.queryByTestId('steering-hint')).toBeNull();
    rerender(<SteeringHint running capabilities={null} />);
    expect(screen.queryByTestId('steering-hint')).toBeNull();
    rerender(
      <SteeringHint
        running
        capabilities={caps({ queue_while_running: false, steer_while_running: false, interrupt_then_send: false })}
      />
    );
    expect(screen.queryByTestId('steering-hint')).toBeNull();
  });
});
