import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TaskBoardItem, TaskSession } from '@/common/types/agent/taskSession';
import TaskResultsPanel from '@/renderer/pages/tasks/TaskResultsPanel';
import { parseTaskResults, taskResultsCount } from '@/renderer/pages/tasks/taskResultsModel';
import TaskBoardCard from '@/renderer/pages/tasks/TaskBoardCard';
import TaskBoardDetailDrawer from '@/renderer/pages/tasks/TaskBoardDetailDrawer';
import { needsYouReasonForItem } from '@/renderer/pages/tasks/laneModel';
import { mergeNeedsYou, NEEDS_YOU_REASON_LABEL } from '@/renderer/hooks/system/needsYou/needsYouModel';

const mocks = vi.hoisted(() => ({ get: vi.fn(), copyText: vi.fn(), openExternalUrl: vi.fn() }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en-US' } }),
}));
vi.mock('@/common', () => ({
  ipcBridge: {
    taskSession: {
      get: { invoke: mocks.get },
      board: {
        comments: {
          list: { invoke: vi.fn().mockResolvedValue([]) },
          created: { on: () => () => undefined },
          updated: { on: () => () => undefined },
        },
      },
      run: { list: { invoke: vi.fn().mockResolvedValue([]) } },
    },
    fanout: { list: { invoke: vi.fn().mockResolvedValue([]) } },
  },
}));
vi.mock('@/renderer/utils/ui/clipboard', () => ({ copyText: mocks.copyText }));
vi.mock('@arco-design/web-react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@arco-design/web-react')>();
  return { ...actual, Message: { success: vi.fn(), error: vi.fn() } };
});

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

vi.mock('@/renderer/utils/platform', () => ({ openExternalUrl: mocks.openExternalUrl }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const populated = {
  changed_files: [
    {
      path: 'src/lib.rs',
      change_type: 'modified',
      added_lines: 12,
      deleted_lines: 3,
      run_id: 'run_1',
      diff_evidence_id: 'ev_diff',
    },
  ],
  deliverables: [
    { id: 'art_1', kind: 'plan', title: 'plan v1', status: 'approved', size_bytes: 2048, updated_at: 10 },
    { id: 'art_2', kind: 'review_file', title: 'report.md', reference: 'docs/report.md', updated_at: 11 },
  ],
  verification: { status: 'partial', passed: 1, failed: 0, pending: 1, needs_verification: 0, total: 2 },
  delivery: {
    adopt: { status: 'adopted', branch: 'task/x' },
    pull_request: { url: 'https://github.com/o/r/pull/7', number: 7 },
  },
  drafts: [
    {
      id: 'd1',
      kind: 'issue_comment',
      title: 'GitHub Issue o/r#3 comment',
      preview: 'Fixed in #7',
      posted_url: 'https://github.com/o/r/issues/3#c1',
    },
  ],
};

const boardItem = (extra: Partial<TaskBoardItem> = {}): TaskBoardItem => ({
  id: 'task_1',
  title: 'Gate task',
  project_id: null,
  conversation_id: 'conv_1',
  mode: 'agent',
  status: 'paused',
  board_status: 'in_progress',
  assignee: null,
  priority: 0,
  labels: [],
  board_rank: null,
  external_ref: null,
  created_at: 1,
  updated_at: 2,
  lane: 'needs_you',
  ...extra,
});

const session = (extra: Record<string, unknown> = {}): TaskSession =>
  ({
    id: 'task_1',
    title: 'Gate task',
    mode: 'agent',
    objective: 'Do it',
    acceptance_criteria: [],
    status: 'paused',
    agent_type: 'acp',
    created_at: 1,
    updated_at: 2,
    ...extra,
  }) as TaskSession;

describe('parseTaskResults (Core #342 wire contract)', () => {
  it('keeps every persisted field with Core field names', () => {
    const results = parseTaskResults({ results: populated });
    expect(results).not.toBeNull();
    expect(results!.changed_files[0]).toEqual(populated.changed_files[0]);
    expect(results!.deliverables).toHaveLength(2);
    expect(results!.verification?.status).toBe('partial');
    expect(results!.delivery).toEqual(populated.delivery);
    expect(results!.drafts[0].posted_url).toBe('https://github.com/o/r/issues/3#c1');
    expect(taskResultsCount(results!)).toBe(1 + 2 + 1 + 1 + 1);
  });

  it('returns null for older Core (no results), empty results and malformed payloads', () => {
    expect(parseTaskResults(session())).toBeNull();
    expect(parseTaskResults(null)).toBeNull();
    expect(parseTaskResults({ results: null })).toBeNull();
    expect(parseTaskResults({ results: { changed_files: [], deliverables: [], drafts: [] } })).toBeNull();
    expect(parseTaskResults({ results: { changed_files: 'nope', verification: { status: 'weird' } } })).toBeNull();
  });

  it('drops malformed entries but keeps valid ones', () => {
    const results = parseTaskResults({
      results: { changed_files: [{ path: '' }, { path: 'a.ts', added_lines: 'x' }, 3], drafts: [{ id: 'd' }] },
    });
    expect(results!.changed_files).toEqual([{ path: 'a.ts' }]);
    expect(results!.drafts).toEqual([]);
  });
});

describe('TaskResultsPanel', () => {
  it('renders every persisted section with real actions', async () => {
    mocks.copyText.mockResolvedValue(undefined);
    mocks.openExternalUrl.mockResolvedValue(undefined);
    const onOpenReview = vi.fn();
    render(<TaskResultsPanel results={parseTaskResults({ results: populated })!} onOpenReview={onOpenReview} />);
    expect(screen.getByTestId('task-results-changed-files')).toHaveTextContent('src/lib.rs');
    expect(screen.getByTestId('task-results-changed-files')).toHaveTextContent('+12 −3');
    expect(screen.getByTestId('task-results-deliverables')).toHaveTextContent('plan v1');
    expect(screen.getByTestId('task-results-deliverables')).toHaveTextContent('2.0 KB');
    expect(screen.getByTestId('task-results-verification')).toHaveTextContent(
      'conversation.taskBoard.results.verificationStatus.partial'
    );
    expect(screen.getByTestId('task-results-delivery')).toHaveTextContent('conversation.taskBoard.results.adopted');
    expect(screen.getByTestId('task-results-drafts')).toHaveTextContent('Fixed in #7');

    fireEvent.click(screen.getByTestId('task-results-open-review'));
    expect(onOpenReview).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getAllByTestId('task-results-copy-path')[0]);
    await waitFor(() => expect(mocks.copyText).toHaveBeenCalledWith('src/lib.rs'));
    fireEvent.click(screen.getByTestId('task-results-pr-link'));
    expect(mocks.openExternalUrl).toHaveBeenCalledWith('https://github.com/o/r/pull/7');
    fireEvent.click(screen.getByTestId('task-results-draft-posted'));
    expect(mocks.openExternalUrl).toHaveBeenCalledWith('https://github.com/o/r/issues/3#c1');

    fireEvent.click(screen.getByTestId('task-results-toggle'));
    expect(screen.queryByTestId('task-results-body')).toBeNull();
  });

  it('omits sections that have no persisted entries', () => {
    render(<TaskResultsPanel results={parseTaskResults({ results: { drafts: populated.drafts } })!} />);
    expect(screen.getByTestId('task-results-drafts')).toBeInTheDocument();
    expect(screen.queryByTestId('task-results-changed-files')).toBeNull();
    expect(screen.queryByTestId('task-results-deliverables')).toBeNull();
    expect(screen.queryByTestId('task-results-verification')).toBeNull();
    expect(screen.queryByTestId('task-results-delivery')).toBeNull();
  });
});

describe('Task detail results integration', () => {
  const renderDetail = () =>
    render(
      <TaskBoardDetailDrawer
        task={boardItem()}
        interactive
        onClose={() => undefined}
        onOpenConversation={() => undefined}
      />
    );

  it('shows the results panel from the real detail response', async () => {
    mocks.get.mockResolvedValue(session({ results: populated }));
    renderDetail();
    expect(await screen.findByTestId('task-results-panel')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('task-results-open-review'));
    // Inactive panes stay mounted (lazyload=false); the Review tab becomes the active one.
    await waitFor(() =>
      expect(
        screen.getByText('conversation.taskBoard.detail3.tabs.review').closest('.arco-tabs-header-title')
      ).toHaveClass('arco-tabs-header-title-active')
    );
  });

  it('stays clean on older Core that omits results', async () => {
    mocks.get.mockResolvedValue(session());
    renderDetail();
    await waitFor(() => expect(mocks.get).toHaveBeenCalled());
    await screen.findByTestId('task-board-detail-objective');
    expect(screen.queryByTestId('task-results-panel')).toBeNull();
  });

  it('stays clean when Core returns empty results', async () => {
    mocks.get.mockResolvedValue(session({ results: { changed_files: [], deliverables: [], drafts: [] } }));
    renderDetail();
    await waitFor(() => expect(mocks.get).toHaveBeenCalled());
    await screen.findByTestId('task-board-detail-objective');
    expect(screen.queryByTestId('task-results-panel')).toBeNull();
  });
});

describe('decision_gate needs-you reason', () => {
  it('is surfaced on the board card badge next to the existing reasons', () => {
    const item = boardItem({ needs_you_reason: 'decision_gate' });
    expect(needsYouReasonForItem(item)).toBe('decision_gate');
    render(<TaskBoardCard task={item} />);
    expect(screen.getByTestId('task-board-card-needs-you')).toHaveTextContent(
      'conversation.taskBoard.needsYou.decision_gate'
    );
    cleanup();
    render(<TaskBoardCard task={boardItem({ needs_you_reason: 'plan_approval' })} />);
    expect(screen.getByTestId('task-board-card-needs-you')).toHaveTextContent(
      'conversation.taskBoard.needsYou.plan_approval'
    );
  });

  it('has a label in the shared needs-you list', () => {
    expect(NEEDS_YOU_REASON_LABEL.decision_gate).toBe('conversation.taskBoard.needsYou.decision_gate');
    const entries = mergeNeedsYou({
      boardItems: [boardItem({ needs_you_reason: 'decision_gate' })],
      inboxItems: [],
      waitingConversationIds: [],
    });
    expect(entries[0].reason).toBe('decision_gate');
  });

  it('shows in the task detail lane row', async () => {
    mocks.get.mockResolvedValue(session());
    render(
      <TaskBoardDetailDrawer
        task={boardItem({ needs_you_reason: 'decision_gate' })}
        onClose={() => undefined}
        onOpenConversation={() => undefined}
      />
    );
    expect(await screen.findByTestId('task-detail-lane')).toHaveTextContent(
      'conversation.taskBoard.needsYou.decision_gate'
    );
  });
});
