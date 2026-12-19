/**
 * @license
 * Copyright 2026 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentPreflight } from '@/common/types/agent/agentPreflight';
import { anyAgentReady, decideFirstRunMode } from '@/renderer/pages/guid/firstRun/firstRunModel';

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  selectTheme: vi.fn(() => Promise.resolve()),
  activeId: 'classic-light' as string | null,
  preflight: {
    byAgentId: new Map<string, AgentPreflight>(),
    reload: vi.fn(),
    loaded: true,
  },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options && Object.keys(options).length ? `${key}:${JSON.stringify(options)}` : key,
    i18n: { language: 'en-US' },
  }),
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => mocks.navigate }));
vi.mock('@/renderer/hooks/context/ThemeContext', () => ({
  useThemeContext: () => ({ activeId: mocks.activeId, selectTheme: mocks.selectTheme }),
}));
vi.mock('@/renderer/pages/agent-center/useAgentPreflight', () => ({
  useAgentPreflight: () => mocks.preflight,
  problemChecks: () => [],
}));
vi.mock('@/renderer/components/settings/LanguageSwitcher', () => ({
  default: () => <div data-testid='language-switcher' />,
}));

import FirstRunGuide from '@/renderer/pages/guid/firstRun/FirstRunGuide';
import WhatsNewDialog from '@/renderer/pages/guid/firstRun/WhatsNewDialog';

const agent = (id: string, ready: boolean): AgentPreflight => ({
  id,
  name: id,
  level: ready ? 'pass' : 'fail',
  ready,
  checks: [],
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.activeId = 'classic-light';
  mocks.preflight.byAgentId = new Map();
  mocks.preflight.loaded = true;
});

describe('decideFirstRunMode', () => {
  const base = { shown: false, conversationCount: 0, themeNoticeShown: false, hasLastAssistant: false };
  it('guides a brand-new install', () => {
    expect(decideFirstRunMode(base)).toBe('onboarding');
  });
  it("shows What's new to anyone who used the app before", () => {
    expect(decideFirstRunMode({ ...base, conversationCount: 1 })).toBe('whatsNew');
    expect(decideFirstRunMode({ ...base, themeNoticeShown: true })).toBe('whatsNew');
    expect(decideFirstRunMode({ ...base, hasLastAssistant: true })).toBe('whatsNew');
  });
  it('shows nothing once shown, or when the history probe failed', () => {
    expect(decideFirstRunMode({ ...base, shown: true })).toBeNull();
    expect(decideFirstRunMode({ ...base, conversationCount: null })).toBeNull();
  });
  it('knows when any agent is ready', () => {
    expect(anyAgentReady([])).toBe(false);
    expect(anyAgentReady([agent('a', false), agent('b', true)])).toBe(true);
  });
});

const renderGuide = (props: Partial<React.ComponentProps<typeof FirstRunGuide>> = {}) => {
  const handlers = { onPickFolder: vi.fn(), onClearFolder: vi.fn(), onFinish: vi.fn() };
  render(<FirstRunGuide visible {...handlers} {...props} />);
  return handlers;
};

describe('FirstRunGuide', () => {
  it('step 1 sets language and applies the chosen theme right away', () => {
    renderGuide();
    expect(screen.getByTestId('language-switcher')).toBeInTheDocument();
    expect(screen.getByTestId('first-run-theme-classic-light')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTestId('first-run-theme-system-classic'));
    expect(mocks.selectTheme).toHaveBeenCalledWith('system-classic');
  });

  it('step 2 lists real preflight rows, rechecks, and offers "later" when none is ready', () => {
    mocks.preflight.byAgentId = new Map([['claude', agent('claude', false)]]);
    renderGuide();
    fireEvent.click(screen.getByTestId('first-run-next'));
    expect(screen.getByTestId('first-run-agent-claude')).toBeInTheDocument();
    expect(screen.getByTestId('first-run-next')).toHaveTextContent('guid.firstRun.agents.later');
    fireEvent.click(screen.getByTestId('first-run-recheck'));
    expect(mocks.preflight.reload).toHaveBeenCalled();
  });

  it('step 2 continues normally once an agent is ready, and ends the guide on Fix', () => {
    mocks.preflight.byAgentId = new Map([
      ['claude', agent('claude', true)],
      ['codex', agent('codex', false)],
    ]);
    const { onFinish } = renderGuide();
    fireEvent.click(screen.getByTestId('first-run-next'));
    expect(screen.getByTestId('first-run-next')).toHaveTextContent('guid.firstRun.next');
    fireEvent.click(screen.getByTestId('agent-preflight-fix'));
    expect(onFinish).toHaveBeenCalled();
    expect(mocks.navigate).toHaveBeenCalledWith('/settings/agent/codex/repair');
  });

  it('step 2 says so when the core has no agent checks', () => {
    renderGuide();
    fireEvent.click(screen.getByTestId('first-run-next'));
    expect(screen.getByText('guid.firstRun.agents.none')).toBeInTheDocument();
  });

  it('step 3 picks a folder or just chat, links remote Host, and Start finishes', () => {
    const { onPickFolder, onClearFolder, onFinish } = renderGuide({ folder: '/work/repo' });
    fireEvent.click(screen.getByTestId('first-run-next'));
    fireEvent.click(screen.getByTestId('first-run-next'));
    expect(screen.getByTestId('first-run-guide')).toHaveAttribute('data-step', '3');
    expect(screen.getByText('/work/repo')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('first-run-pick-folder'));
    expect(onPickFolder).toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('first-run-just-chat'));
    expect(onClearFolder).toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('first-run-remote-host'));
    expect(mocks.navigate).toHaveBeenCalledWith('/settings/remote-host');
    expect(screen.getByTestId('first-run-next')).toHaveTextContent('guid.firstRun.start');
    fireEvent.click(screen.getByTestId('first-run-next'));
    expect(onFinish).toHaveBeenCalledTimes(2);
  });

  it('can be skipped from any step and walked back', () => {
    const { onFinish } = renderGuide();
    fireEvent.click(screen.getByTestId('first-run-next'));
    fireEvent.click(screen.getByTestId('first-run-back'));
    expect(screen.getByTestId('first-run-guide')).toHaveAttribute('data-step', '1');
    fireEvent.click(screen.getByTestId('first-run-skip'));
    expect(onFinish).toHaveBeenCalled();
  });
});

describe('WhatsNewDialog', () => {
  it('walks three screens with real links and can be skipped', () => {
    const onFinish = vi.fn();
    render(<WhatsNewDialog visible onFinish={onFinish} />);
    expect(screen.getByTestId('whats-new')).toHaveAttribute('data-screen', 'tasks');
    fireEvent.click(screen.getByTestId('whats-new-open-tasks'));
    expect(mocks.navigate).toHaveBeenCalledWith('/tasks');
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it('offers the classic palette on the last screen for new-default themes', () => {
    const onFinish = vi.fn();
    mocks.activeId = 'light';
    render(<WhatsNewDialog visible onFinish={onFinish} />);
    fireEvent.click(screen.getByTestId('whats-new-next'));
    expect(screen.getByTestId('whats-new')).toHaveAttribute('data-screen', 'agents');
    fireEvent.click(screen.getByTestId('whats-new-next'));
    expect(screen.getByTestId('whats-new')).toHaveAttribute('data-screen', 'theme');
    fireEvent.click(screen.getByTestId('theme-refresh-restore-classic'));
    expect(mocks.selectTheme).toHaveBeenCalledWith('classic-light');
    expect(onFinish).toHaveBeenCalled();
  });

  it('just says Done for users already on a classic or custom theme', () => {
    mocks.activeId = 'classic-dark';
    render(<WhatsNewDialog visible onFinish={vi.fn()} />);
    fireEvent.click(screen.getByTestId('whats-new-next'));
    fireEvent.click(screen.getByTestId('whats-new-next'));
    expect(screen.queryByTestId('theme-refresh-restore-classic')).not.toBeInTheDocument();
    expect(screen.getByTestId('whats-new-next')).toHaveTextContent('guid.whatsNew.done');
  });

  it('skip ends it', () => {
    const onFinish = vi.fn();
    render(<WhatsNewDialog visible onFinish={onFinish} />);
    fireEvent.click(screen.getByTestId('whats-new-skip'));
    expect(onFinish).toHaveBeenCalled();
  });
});
