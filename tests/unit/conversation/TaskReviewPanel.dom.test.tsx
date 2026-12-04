import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  listRuns: vi.fn(),
  getReview: vi.fn(),
  checkReviewFile: vi.fn(),
  previewReviewFile: vi.fn(),
  recordReviewFile: vi.fn(),
  search: vi.fn(),
  cancelSearch: vi.fn(),
  getRetainedOutput: vi.fn(),
  listDeliveries: vi.fn(),
  openExternalUrl: vi.fn(),
  replay: vi.fn(),
}));

vi.mock('@/common', () => ({
  ipcBridge: {
    taskSession: {
      run: {
        list: { invoke: mocks.listRuns },
        review: { invoke: mocks.getReview },
        replay: { invoke: mocks.replay },
        checkReviewFile: { invoke: mocks.checkReviewFile },
        previewReviewFile: { invoke: mocks.previewReviewFile },
        recordReviewFile: { invoke: mocks.recordReviewFile },
      },
    },
    conversation: { getRetainedOutput: { invoke: mocks.getRetainedOutput } },
    scmDelivery: { list: { invoke: mocks.listDeliveries } },
  },
}));

vi.mock('@/renderer/pages/conversation/components/TaskRetryPolicyControl', () => ({
  default: () => <span>Retry policy control</span>,
}));

vi.mock('@/renderer/utils/platform', () => ({ openExternalUrl: mocks.openExternalUrl }));

vi.mock('@/renderer/pages/conversation/explorer/search/useFileSearch', () => ({
  useFileSearch: (owner: string, roots: unknown[]) => {
    const [query, setQuery] = React.useState('');
    return {
      view: {
        owner: query ? owner : null,
        query,
        status: 'done',
        hits: [
          { pe_id: 'main-pe', relative_path: 'reports/release.xlsx' },
          { pe_id: 'other-pe', relative_path: 'release.docx' },
          { pe_id: 'main-pe', relative_path: '../release.docx' },
          { pe_id: 'main-pe', relative_path: '/release.docx' },
          { pe_id: 'main-pe', relative_path: 'release.txt' },
        ],
      },
      runSearch: (name: string) => {
        mocks.search(roots, name);
        setQuery(name);
      },
      cancel: React.useCallback(() => {
        mocks.cancelSearch();
        setQuery('');
      }, []),
    };
  },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { time: string; size: string }) =>
      options?.time ? `${options.time} · ${options.size}` : key,
    i18n: { language: 'en-US' },
  }),
}));

vi.mock('@arco-design/web-react', () => {
  const Tabs = Object.assign(({ children }: { children?: React.ReactNode }) => <div>{children}</div>, {
    TabPane: ({ title, children }: { title: React.ReactNode; children?: React.ReactNode }) => (
      <section>
        <h2>{title}</h2>
        {children}
      </section>
    ),
  });
  const Typography = {
    Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
    Paragraph: ({ children }: { children?: React.ReactNode }) => <pre>{children}</pre>,
  };
  return {
    Alert: ({ content }: { content: React.ReactNode }) => <div>{content}</div>,
    Button: ({
      children,
      onClick,
      disabled,
    }: {
      children?: React.ReactNode;
      onClick?: () => void;
      disabled?: boolean;
    }) => (
      <button onClick={onClick} disabled={disabled}>
        {children}
      </button>
    ),
    Input: ({
      value,
      onChange,
      'aria-label': label,
    }: {
      value: string;
      onChange: (text: string) => void;
      'aria-label': string;
    }) => <input aria-label={label} value={value} onChange={(event) => onChange(event.currentTarget.value)} />,
    Descriptions: ({ data }: { data: Array<{ label: React.ReactNode; value: React.ReactNode }> }) => (
      <dl>
        {data.map((item, index) => (
          <React.Fragment key={index}>
            <dt>{item.label}</dt>
            <dd>{item.value}</dd>
          </React.Fragment>
        ))}
      </dl>
    ),
    List: Object.assign(
      ({
        dataSource = [],
        render: renderItem,
      }: {
        dataSource?: unknown[];
        render: (item: never) => React.ReactNode;
      }) => <div>{dataSource.map((item) => renderItem(item as never))}</div>,
      {
        Item: ({ children, actions }: { children?: React.ReactNode; actions?: React.ReactNode[] }) => (
          <div>
            {children}
            {actions}
          </div>
        ),
      }
    ),
    Message: { error: vi.fn() },
    Modal: ({ visible, children }: { visible: boolean; children?: React.ReactNode }) =>
      visible ? <div>{children}</div> : null,
    Select: Object.assign(
      ({
        children,
        value,
        onChange,
        placeholder,
      }: {
        children?: React.ReactNode;
        value?: string;
        onChange?: (id: string) => void;
        placeholder?: string;
      }) => (
        <select
          aria-label={placeholder || 'Run'}
          value={value ?? ''}
          onChange={(event) => onChange?.(event.currentTarget.value)}
        >
          {placeholder ? <option value=''>{placeholder}</option> : null}
          {children}
        </select>
      ),
      {
        Option: ({ children, value }: { children?: React.ReactNode; value: string }) => (
          <option value={value}>{children}</option>
        ),
      }
    ),
    Space: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
    Spin: () => <div>loading</div>,
    Tabs,
    Tag: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
    Typography,
  };
});

// The annotatable diff itself is covered by its own DOM test; here it is a stub
// that exposes the scope the panel hands it (the model helpers stay real).
vi.mock('@/renderer/pages/conversation/Preview/components/annotate', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  AnnotatableDiff: ({ patch, scope }: { patch: string; scope: unknown }) => (
    <pre data-annotatable-stub={JSON.stringify(scope)}>{patch}</pre>
  ),
}));

import TaskReviewPanel from '@/renderer/pages/conversation/components/taskReview/TaskReviewPanel';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const captureCopy = (key: string) => 'conversation.taskSession.review.recordedFiles.' + key;
const captureReview = (taskId: string, id: string, run_kind = 'execution', status = 'completed') => ({
  task: { id: taskId, project_id: 'project-a' },
  run: { id, task_session_id: taskId, run_kind, status, started_at: 100 },
  approvals: [],
  artifacts: [],
  evidence: [],
  acceptance_criteria: [],
  trace: [],
  review_file_capture_workspace_pe_id: 'main-pe',
});

describe('TaskReviewPanel', () => {
  it('registers only an explicitly selected workspace result once and isolates run changes', async () => {
    const taskId = 'capture-interactive-task';
    const first = captureReview(taskId, 'capture-first-run');
    const second = captureReview(taskId, 'capture-second-run');
    mocks.getReview.mockImplementation(({ run_id }) => Promise.resolve(run_id === first.run.id ? first : second));
    mocks.listRuns.mockResolvedValue([first.run, second.run]);
    mocks.replay.mockResolvedValue(undefined);
    let finish!: (value: unknown) => void;
    mocks.recordReviewFile.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );

    render(<TaskReviewPanel visible taskId={taskId} onCancel={() => {}} />);
    const search = await screen.findByRole('textbox', { name: captureCopy('searchName') });
    const register = screen.getByRole('button', { name: captureCopy('register') });
    expect((register as HTMLButtonElement).disabled).toBe(true);
    expect(mocks.search).not.toHaveBeenCalled();
    fireEvent.change(search, { target: { value: 'release' } });
    fireEvent.click(screen.getByRole('button', { name: captureCopy('search') }));
    expect(mocks.search).toHaveBeenCalledWith([{ pe_id: 'main-pe', relative_path: '' }], 'release');
    const picker = await screen.findByRole('combobox', { name: captureCopy('chooseFile') });
    expect(Array.from((picker as HTMLSelectElement).options).map((o) => o.value)).toEqual(['', 'reports/release.xlsx']);
    fireEvent.change(picker, { target: { value: 'reports/release.xlsx' } });
    expect(mocks.recordReviewFile).not.toHaveBeenCalled();
    fireEvent.click(register);
    fireEvent.click(register);
    expect(mocks.recordReviewFile).toHaveBeenCalledTimes(1);
    const file = { kind: 'project', pe_id: 'main-pe', relative_path: 'reports/release.xlsx' };
    expect(mocks.recordReviewFile).toHaveBeenCalledWith({ id: taskId, run_id: first.run.id, file });

    fireEvent.change(screen.getByRole('combobox', { name: 'Run' }), { target: { value: second.run.id } });
    await waitFor(() => expect(mocks.getReview).toHaveBeenCalledWith({ id: taskId, run_id: second.run.id }));
    await screen.findByRole('textbox', { name: captureCopy('searchName') });
    expect(screen.queryByRole('combobox', { name: captureCopy('chooseFile') })).toBeNull();
    await act(async () => {
      finish({
        id: 'saved',
        task_id: taskId,
        run_id: first.run.id,
        kind: 'review_file_version',
        created_at: 100,
        metadata: {
          schema_version: 1,
          project_id: 'project-a',
          folder_id: 'folder-a',
          file,
          sha256: 'a'.repeat(64),
          size_bytes: 8,
        },
      });
    });
    expect(screen.queryByText('reports/release.xlsx')).toBeNull();
    expect(screen.queryByText(captureCopy('registered'))).toBeNull();
  });

  it('refetches only the selected run after an unconfirmed save without retrying the POST', async () => {
    const taskId = 'capture-failed-task';
    const review = captureReview(taskId, 'capture-failed-run');
    mocks.getReview.mockResolvedValue(review);
    mocks.listRuns.mockResolvedValue([review.run]);
    mocks.replay.mockResolvedValue(undefined);
    mocks.recordReviewFile.mockRejectedValueOnce(new Error('response lost'));

    render(<TaskReviewPanel visible taskId={taskId} onCancel={() => {}} />);
    const input = await screen.findByRole('textbox', { name: captureCopy('searchName') });
    fireEvent.change(input, { target: { value: 'release' } });
    fireEvent.click(screen.getByRole('button', { name: captureCopy('search') }));
    fireEvent.change(await screen.findByRole('combobox', { name: captureCopy('chooseFile') }), {
      target: { value: 'reports/release.xlsx' },
    });
    fireEvent.click(screen.getByRole('button', { name: captureCopy('register') }));
    await screen.findByText(captureCopy('registerFailed'));
    expect(mocks.getReview.mock.calls).toEqual(Array(2).fill([{ id: taskId, run_id: review.run.id }]));
    expect(mocks.recordReviewFile).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(captureCopy('registered'))).toBeNull();
  });

  it.each([
    { readOnly: true, runKind: 'execution', status: 'completed', dropCapability: false },
    { readOnly: false, runKind: 'planning', status: 'completed', dropCapability: false },
    { readOnly: false, runKind: 'execution', status: 'running', dropCapability: false },
    { readOnly: false, runKind: 'execution', status: 'completed', dropCapability: true },
  ])(
    'does not offer registration without an eligible writable run: %j',
    async ({ readOnly, runKind, status, dropCapability }) => {
      const taskId = `capture-${readOnly}-${runKind}-${status}-${dropCapability}`;
      const review = captureReview(taskId, taskId + '-run', runKind, status);
      mocks.getReview.mockResolvedValue(
        dropCapability ? { ...review, review_file_capture_workspace_pe_id: undefined } : review
      );
      mocks.listRuns.mockResolvedValue([review.run]);
      mocks.replay.mockResolvedValue(undefined);
      render(<TaskReviewPanel visible readOnly={readOnly} taskId={taskId} onCancel={() => {}} />);
      await screen.findByText('conversation.taskSession.review.overview');
      expect(screen.queryByRole('textbox', { name: captureCopy('searchName') })).toBeNull();
      expect(mocks.recordReviewFile).not.toHaveBeenCalled();
    }
  );

  it('shows only typed file versions for the selected run and never opens a live path', async () => {
    const taskId = 'file-versions-task';
    const projectId = 'project-a';
    const oldRun = {
      id: 'file-versions-old',
      task_session_id: taskId,
      run_kind: 'execution',
      status: 'completed',
      started_at: 100,
    };
    const nextRun = { ...oldRun, id: 'file-versions-next', started_at: 200 };
    const legacyRun = { ...oldRun, id: 'file-versions-old-core', started_at: 50 };
    const planningRun = { ...oldRun, id: 'file-versions-planning', started_at: 300, run_kind: 'planning' };
    const base = {
      schema_version: 1,
      project_id: projectId,
      folder_id: 'folder-a',
      file: { kind: 'project', pe_id: 'workspace-a', relative_path: 'reports/<b>report</b>.docx' },
      sha256: 'a'.repeat(64),
      size_bytes: 2048,
    };
    const item = (id: string, attrs: Record<string, unknown> = {}) => ({
      id,
      task_id: taskId,
      run_id: oldRun.id,
      kind: 'review_file_version',
      created_at: 1_782_000_000_000,
      metadata: base,
      ...attrs,
    });
    const key = 'conversation.taskSession.review.recordedFiles';
    mocks.listRuns.mockResolvedValue([oldRun, nextRun, legacyRun, planningRun]);
    mocks.replay.mockResolvedValue(undefined);
    mocks.getReview.mockImplementation(async ({ run_id }) => ({
      task: { id: taskId, project_id: projectId },
      run: [oldRun, nextRun, legacyRun, planningRun].find((run) => run.id === run_id),
      evidence:
        run_id === oldRun.id
          ? [
              item('good'),
              item('legacy-diff', { kind: 'diff', reference: '/not/a/preview.docx' }),
              item('wrong-run', { run_id: nextRun.id }),
              item('wrong-task', { task_id: 'task-b' }),
              item('wrong-project', { metadata: { ...base, project_id: 'project-b' } }),
              item('future-schema', { metadata: { ...base, schema_version: 2 } }),
              item('local-ref', { metadata: { ...base, file: { kind: 'local', path: '/private/foo.docx' } } }),
              item('absolute-project-ref', {
                metadata: { ...base, file: { ...base.file, relative_path: '/private/malformed.xlsx' } },
              }),
              item('bad-hash', { metadata: { ...base, sha256: 'invalid-digest' } }),
              item('bad-size', { metadata: { ...base, size_bytes: -1 } }),
              item('bad-time', { created_at: 9_000_000_000_000_000 }),
            ]
          : run_id === legacyRun.id
            ? []
            : [item('new-proof', { run_id, metadata: { ...base, sha256: 'b'.repeat(64) } })],
      artifacts: [],
      trace: [],
      approvals: [],
      acceptance_criteria: [],
    }));
    render(<TaskReviewPanel visible readOnly taskId={taskId} onCancel={vi.fn()} />);

    const path = await screen.findByText(base.file.relative_path);
    expect(path.querySelector('b, a')).toBeNull();
    expect(screen.getByText(key + '.notice')).toBeTruthy();
    expect(screen.getByText(/2 (KB|kB|KiB)/)).toBeTruthy();
    expect(screen.getAllByText('SHA-256')).toHaveLength(1);
    expect(screen.getByText(base.sha256)).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByText('/not/a/preview.docx')).toBeNull();

    const select = screen.getByRole('combobox', { name: 'Run' });
    fireEvent.change(select, { target: { value: nextRun.id } });
    expect(await screen.findByText('b'.repeat(64))).toBeTruthy();
    expect(screen.queryByText(base.sha256)).toBeNull();

    const expectNoRecordedFiles = async (run: typeof legacyRun) => {
      fireEvent.change(select, { target: { value: run.id } });
      await waitFor(() => expect(mocks.getReview).toHaveBeenCalledWith({ id: taskId, run_id: run.id }));
      await waitFor(() => expect(screen.getByText('conversation.taskSession.review.overview')).toBeTruthy());
      expect(screen.queryByText(key + '.title')).toBeNull();
    };
    await expectNoRecordedFiles(legacyRun);
    await expectNoRecordedFiles(planningRun);
    expect(mocks.getRetainedOutput).not.toHaveBeenCalled();
    expect(mocks.openExternalUrl).not.toHaveBeenCalled();
  });

  it('shows only run-bound artifacts and reads the diff from the run conversation in read-only mode', async () => {
    const taskId = 'read-only-task';
    const run = {
      id: 'read-only-run',
      run_kind: 'execution',
      status: 'completed',
      started_at: 1,
      task_session_id: taskId,
      conversation_id: 'run-conversation',
      plan_artifact_id: 'plan-bound',
    };
    mocks.listRuns.mockResolvedValue([run]);
    mocks.replay.mockResolvedValue(undefined);
    mocks.getReview.mockResolvedValue({
      task: { id: taskId, mode: 'plan' },
      run,
      artifacts: [
        { id: 'plan-bound', task_session_id: taskId, kind: 'plan', version: 2, content: '<b>Bound plan</b>' },
        { id: 'plan-newer', task_session_id: taskId, kind: 'plan', version: 3, content: 'Unbound newer plan' },
        { id: 'plan-bound', task_session_id: 'another-task', kind: 'plan', version: 2, content: 'Wrong task' },
      ],
      approvals: [],
      trace: [],
      acceptance_criteria: [],
      evidence: [
        { id: 'f1', kind: 'file', trace_event_id: 'event-1', metadata: { path: 'bound.ts' } },
        { id: 'd1', kind: 'diff', trace_event_id: 'event-1', reference: 'bound-output', metadata: {} },
        { id: 'f2', kind: 'file', metadata: { path: 'unlinked.ts' } },
        { id: 'd2', kind: 'diff', reference: 'unlinked-output', metadata: {} },
      ],
    });
    mocks.getRetainedOutput.mockResolvedValue({ content: 'Synthetic patch body' });

    render(<TaskReviewPanel visible readOnly taskId={taskId} conversationId='board-conversation' onCancel={vi.fn()} />);

    const literal = await screen.findByText('<b>Bound plan</b>');
    expect(literal.querySelector('b')).toBeNull();
    expect(screen.queryByText(/Unbound newer plan|Wrong task/)).toBeNull();
    expect(screen.queryByText('Retry policy control')).toBeNull();
    expect(mocks.listDeliveries).not.toHaveBeenCalled();
    expect(screen.getAllByText('conversation.taskSession.review.viewDiff')).toHaveLength(1);
    fireEvent.click(screen.getByText('conversation.taskSession.review.viewDiff'));
    expect(await screen.findByText('Synthetic patch body')).toBeTruthy();
    expect(mocks.getRetainedOutput).toHaveBeenCalledWith({
      conversation_id: 'run-conversation',
      reference: 'bound-output',
    });
    expect(document.querySelector('[data-annotatable-stub]')).toBeNull();
  });

  it('checks on demand once per record and leaves older Core runs read-only', async () => {
    const taskId = 'check-task';
    const run = {
      id: 'check-run',
      task_session_id: taskId,
      run_kind: 'execution',
      status: 'completed',
      started_at: 1,
    };
    const older = { ...run, id: 'check-older-run' };
    const key = 'conversation.taskSession.review.recordedFiles';
    mocks.listRuns.mockResolvedValue([run, older]);
    mocks.replay.mockResolvedValue(undefined);
    mocks.getReview.mockImplementation(async ({ run_id }) => ({
      task: { id: taskId, project_id: 'project' },
      run: run_id === run.id ? run : older,
      ...(run_id === run.id ? { review_file_check_supported: true } : {}),
      evidence: [
        {
          id: 'evidence-1',
          task_id: taskId,
          run_id,
          kind: 'review_file_version',
          created_at: 1_782_000_000_000,
          metadata: {
            schema_version: 1,
            project_id: 'project',
            folder_id: 'folder',
            file: { kind: 'project', pe_id: 'workspace', relative_path: 'report.xlsx' },
            sha256: 'c'.repeat(64),
            size_bytes: 25,
          },
        },
      ],
      artifacts: [],
      trace: [],
      approvals: [],
      acceptance_criteria: [],
    }));
    let finishCheck!: (result: { status: string }) => void;
    const pending = new Promise<{ status: string }>((resolve) => {
      finishCheck = resolve;
    });
    mocks.checkReviewFile
      .mockReturnValueOnce(pending)
      .mockResolvedValueOnce({ status: 'matches' })
      .mockResolvedValueOnce({ status: 'unavailable' })
      .mockRejectedValueOnce(new Error('Transport failed'));
    render(<TaskReviewPanel visible readOnly taskId={taskId} onCancel={vi.fn()} />);

    const check = await screen.findByRole('button', { name: key + '.check' });
    expect(mocks.checkReviewFile).not.toHaveBeenCalled();
    fireEvent.click(check);
    fireEvent.click(check);
    expect(mocks.checkReviewFile).toHaveBeenCalledTimes(1);
    expect(mocks.checkReviewFile).toHaveBeenCalledWith({ id: taskId, run_id: run.id, evidence_id: 'evidence-1' });
    finishCheck({ status: 'differs' });
    expect(await screen.findByText(key + '.differs')).toBeTruthy();

    fireEvent.click(check);
    expect(await screen.findByText(key + '.matches')).toBeTruthy();
    fireEvent.click(check);
    expect(await screen.findByText(key + '.unavailable')).toBeTruthy();
    fireEvent.click(check);
    expect(await screen.findByText(key + '.checkFailed')).toBeTruthy();
    expect(screen.queryByText(key + '.unavailable')).toBeNull();

    fireEvent.change(screen.getByRole('combobox', { name: 'Run' }), { target: { value: older.id } });
    await waitFor(() => expect(mocks.getReview).toHaveBeenCalledWith({ id: taskId, run_id: older.id }));
    expect(await screen.findByText('report.xlsx')).toBeTruthy();
    expect(screen.queryByRole('button', { name: key + '.check' })).toBeNull();
    expect(screen.queryByText(key + '.checkFailed')).toBeNull();
  });

  it('lazily previews matched DOCX as literal text and never reuses it on reopen', async () => {
    const taskId = 'preview-task';
    const run = {
      id: 'preview-run',
      task_session_id: taskId,
      run_kind: 'execution',
      status: 'completed',
      started_at: 1,
    };
    const oldRun = { ...run, id: 'preview-old-core' };
    const key = 'conversation.taskSession.review.recordedFiles';
    mocks.listRuns.mockResolvedValue([run, oldRun]);
    mocks.replay.mockResolvedValue(undefined);
    mocks.getReview.mockImplementation(async ({ run_id }) => ({
      task: { id: taskId, project_id: 'project' },
      run: run_id === run.id ? run : oldRun,
      ...(run_id === run.id ? { review_docx_preview_supported: true } : {}),
      evidence: ['report.DOCX', 'sheet.xlsx'].map((relative_path, idx) => ({
        id: 'version-' + idx,
        task_id: taskId,
        run_id,
        kind: 'review_file_version',
        created_at: 1_782_000_000_000,
        metadata: {
          schema_version: 1,
          project_id: 'project',
          folder_id: 'folder',
          file: { kind: 'project', pe_id: 'workspace', relative_path },
          sha256: 'c'.repeat(64),
          size_bytes: 25,
        },
      })),
      artifacts: [],
      trace: [],
      approvals: [],
      acceptance_criteria: [],
    }));
    const mark = '<b>Literal DOCX body, not an HTML element</b>';
    mocks.previewReviewFile
      .mockResolvedValueOnce({ status: 'ready', text: mark, truncated: true })
      .mockResolvedValueOnce({ status: 'differs' });
    render(<TaskReviewPanel visible readOnly taskId={taskId} onCancel={vi.fn()} />);

    const open = await screen.findByRole('button', { name: key + '.preview' });
    expect(screen.getAllByRole('button', { name: key + '.preview' })).toHaveLength(1);
    expect(mocks.previewReviewFile).not.toHaveBeenCalled();
    fireEvent.click(open);
    const literal = await screen.findByText(mark);
    expect(literal).toBeInstanceOf(HTMLPreElement);
    expect(literal.querySelector('b')).toBeNull();
    expect(screen.getByText(key + '.previewTruncated')).toBeTruthy();
    expect(mocks.previewReviewFile).toHaveBeenCalledWith({ id: taskId, run_id: run.id, evidence_id: 'version-0' });

    fireEvent.click(screen.getByRole('button', { name: key + '.closePreview' }));
    expect(screen.queryByText(mark)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: key + '.preview' }));
    expect(await screen.findByText(key + '.previewDiffers')).toBeTruthy();
    expect(screen.queryByText(mark)).toBeNull();
    expect(mocks.previewReviewFile).toHaveBeenCalledTimes(2);
    fireEvent.change(screen.getByRole('combobox', { name: 'Run' }), { target: { value: oldRun.id } });
    await waitFor(() => expect(mocks.getReview).toHaveBeenCalledWith({ id: taskId, run_id: oldRun.id }));
    expect(await screen.findByText('report.DOCX')).toBeTruthy();
    expect(screen.queryByRole('button', { name: key + '.preview' })).toBeNull();
  });

  it('shows the verified worksheet grid as literal data only and checks again after closing', async () => {
    const taskId = 'sheet-preview-task';
    const run = {
      id: 'sheet-preview-run',
      task_session_id: taskId,
      run_kind: 'execution',
      status: 'completed',
      started_at: 1,
    };
    const key = 'conversation.taskSession.review.recordedFiles';
    mocks.listRuns.mockResolvedValue([run]);
    mocks.replay.mockResolvedValue(undefined);
    mocks.getReview.mockResolvedValue({
      task: { id: taskId, project_id: 'project' },
      run,
      review_xlsx_preview_supported: true,
      evidence: [
        {
          id: 'sheet-proof',
          task_id: taskId,
          run_id: run.id,
          kind: 'review_file_version',
          created_at: 1_782_000_000_000,
          metadata: {
            schema_version: 1,
            project_id: 'project',
            folder_id: 'folder',
            file: { kind: 'project', pe_id: 'workspace', relative_path: 'report.XLSX' },
            sha256: 'd'.repeat(64),
            size_bytes: 89,
          },
        },
      ],
      artifacts: [],
      trace: [],
      approvals: [],
      acceptance_criteria: [],
    });
    const literal = '<b>cell</b>';
    mocks.previewReviewFile
      .mockResolvedValueOnce({
        status: 'table',
        sheet: 'Summary & data',
        rows: [
          [literal, '42'],
          ['', 'C'],
        ],
        truncated: true,
      })
      .mockResolvedValueOnce({ status: 'differs' });
    render(<TaskReviewPanel visible readOnly taskId={taskId} onCancel={vi.fn()} />);

    fireEvent.click(await screen.findByRole('button', { name: key + '.previewSheet' }));
    const table = await screen.findByRole('table', { name: 'Summary & data' });
    const dataCell = screen.getByRole('cell', { name: literal });
    expect(dataCell.querySelector('b')).toBeNull();
    expect(table.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(screen.getByRole('columnheader', { name: 'B' })).toBeTruthy();
    expect(screen.getByRole('rowheader', { name: '2' })).toBeTruthy();
    expect(screen.getByText(key + '.sheetTruncated')).toBeTruthy();
    expect(mocks.previewReviewFile).toHaveBeenCalledWith({ id: taskId, run_id: run.id, evidence_id: 'sheet-proof' });

    fireEvent.click(screen.getByRole('button', { name: key + '.closePreview' }));
    fireEvent.click(screen.getByRole('button', { name: key + '.previewSheet' }));
    expect(await screen.findByText(key + '.previewDiffers')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(mocks.previewReviewFile).toHaveBeenCalledTimes(2);
  });

  it('shows an empty state when no run exists, without requesting run details', async () => {
    mocks.listRuns.mockResolvedValue([]);
    render(<TaskReviewPanel visible readOnly taskId='empty-task' onCancel={vi.fn()} />);
    expect(await screen.findByText('conversation.taskSession.review.noRuns')).toBeTruthy();
    expect(mocks.getReview).not.toHaveBeenCalled();
  });

  it('renders authoritative review sections and retrieves retained diff evidence', async () => {
    mocks.listRuns.mockResolvedValue([
      {
        id: 'run-1',
        run_kind: 'execution',
        status: 'completed',
        started_at: 1,
        task_session_id: 'task-1',
        conversation_id: 'conversation-1',
      },
    ]);
    mocks.getReview.mockResolvedValue({
      task: { id: 'task-1', mode: 'goal', status: 'completed' },
      run: { id: 'run-1', run_kind: 'execution', status: 'completed', started_at: 1, finished_at: 5 },
      artifacts: [],
      approvals: [
        { id: 'approval-1', approval_type: 'plan', status: 'approved', artifact_hash: 'sha256-plan', requested_at: 1 },
      ],
      acceptance_criteria: [{ id: 'criterion-1', status: 'passed', description: 'Tests pass' }],
      trace: [
        {
          event_id: 'event-1',
          sequence: 1,
          event_type: 'tool.allowed',
          payload: { decision: 'allow', tool: 'Edit', capability: 'filesystem.write', reason: 'approved plan' },
        },
      ],
      checkpoints: [],
      evidence: [
        {
          id: 'file-1',
          trace_event_id: 'event-file',
          kind: 'file',
          metadata: { path: 'src/auth.ts', change_type: 'modified', added_lines: 2, deleted_lines: 1 },
        },
        { id: 'diff-1', trace_event_id: 'event-file', kind: 'diff', reference: 'output-ref', metadata: {} },
        { id: 'test-1', criterion_id: 'criterion-1', kind: 'command', summary: 'cargo test passed', metadata: {} },
      ],
      summary: {
        status: 'completed',
        files_changed: 1,
        tool_calls: 1,
        policy_decisions: 1,
        denied_decisions: 0,
        criteria_passed: 1,
        criteria_total: 1,
      },
    });
    mocks.getRetainedOutput.mockResolvedValue({
      content: '--- a/src/auth.ts\n+++ b/src/auth.ts\n@@ -1,1 +1,2 @@\n const a = 1;\n+const b = 2;\n',
    });

    render(<TaskReviewPanel visible taskId='task-1' conversationId='conversation-1' onCancel={vi.fn()} />);

    await screen.findByText('src/auth.ts');
    expect(screen.getByText('conversation.taskSession.review.overview')).toBeTruthy();
    expect(screen.getByText('ALLOW')).toBeTruthy();
    expect(screen.getByText('sha256-plan')).toBeTruthy();
    expect(screen.getByText('cargo test passed', { exact: false })).toBeTruthy();

    fireEvent.click(screen.getByText('conversation.taskSession.review.viewDiff'));
    await waitFor(() =>
      expect(mocks.getRetainedOutput).toHaveBeenCalledWith({
        conversation_id: 'conversation-1',
        reference: 'output-ref',
      })
    );
    expect(await screen.findByText('--- a/src/auth.ts', { exact: false })).toBeTruthy();
    // The retained diff is annotatable in the task_run scope, keyed by the
    // patch's own repo-relative path.
    const stub = document.querySelector('[data-annotatable-stub]') as HTMLElement;
    expect(JSON.parse(stub.dataset.annotatableStub ?? '{}')).toEqual({
      scope_kind: 'task_run',
      scope_id: 'run-1',
      file_path: 'src/auth.ts',
      run_id: 'run-1',
      task_session_id: 'task-1',
      conversation_id: 'conversation-1',
    });
  });

  it('lists pull requests recorded as run evidence (M7 E4-5)', async () => {
    mocks.listDeliveries.mockResolvedValue([]);
    mocks.listRuns.mockResolvedValue([
      { id: 'run-2', run_kind: 'execution', status: 'completed', started_at: 1, task_session_id: 'task-2' },
    ]);
    mocks.getReview.mockResolvedValue({
      task: { id: 'task-2', mode: 'goal', status: 'completed' },
      run: { id: 'run-2', run_kind: 'execution', status: 'completed', started_at: 1, finished_at: 5 },
      artifacts: [],
      approvals: [],
      acceptance_criteria: [],
      trace: [],
      checkpoints: [],
      evidence: [
        {
          id: 'pr-1',
          kind: 'artifact',
          summary: 'Pull request: Add login',
          reference: 'https://github.com/o/r/pull/12',
          metadata: {
            type: 'pull_request',
            url: 'https://github.com/o/r/pull/12',
            number: '12',
            provider: 'github',
            branch: 'feat/login',
            base: 'main',
            draft: true,
          },
          created_at: 1,
        },
      ],
      summary: {
        status: 'completed',
        files_changed: 0,
        tool_calls: 0,
        policy_decisions: 0,
        denied_decisions: 0,
        criteria_passed: 0,
        criteria_total: 0,
      },
    });

    render(<TaskReviewPanel visible taskId='task-2' conversationId='conversation-2' onCancel={vi.fn()} />);

    expect(await screen.findByText('Add login')).toBeTruthy();
    expect(screen.getByText('conversation.explorer.scm.delivery.draftTag')).toBeTruthy();
    fireEvent.click(screen.getByText('#12 · https://github.com/o/r/pull/12'));
    expect(mocks.openExternalUrl).toHaveBeenCalledWith('https://github.com/o/r/pull/12');
    // A Core with the delivery API offers the task-linked dialog; with no
    // project repository loaded it explains why it is unavailable.
    expect(await screen.findByText('conversation.explorer.scm.delivery.open')).toBeTruthy();
    expect(screen.getByText('conversation.explorer.scm.delivery.noRepository')).toBeTruthy();
  });

  it('shows the replay tab with cursor paging and retention gaps (M7 E5-6)', async () => {
    mocks.listDeliveries.mockResolvedValue([]);
    mocks.listRuns.mockResolvedValue([
      { id: 'run-3', run_kind: 'execution', status: 'failed', started_at: 1, task_session_id: 'task-3' },
    ]);
    mocks.getReview.mockResolvedValue({
      task: { id: 'task-3', mode: 'goal', status: 'failed' },
      run: { id: 'run-3', run_kind: 'execution', status: 'failed', started_at: 1 },
      artifacts: [],
      approvals: [],
      acceptance_criteria: [],
      trace: [],
      checkpoints: [],
      evidence: [],
      summary: {
        status: 'failed',
        files_changed: 0,
        tool_calls: 0,
        policy_decisions: 0,
        denied_decisions: 0,
        criteria_passed: 0,
        criteria_total: 0,
      },
    });
    const event = (sequence: number, event_type: string) => ({
      event_id: `e${sequence}`,
      task_id: 'task-3',
      run_id: 'run-3',
      sequence,
      timestamp: 1000 * sequence,
      event_type,
      payload: { n: sequence },
    });
    mocks.replay
      .mockResolvedValueOnce({
        run: { id: 'run-3' },
        events: [event(3, 'tool.requested')],
        next_after_sequence: 3,
        has_more: true,
        latest_sequence: 4,
        retention_gap: true,
      })
      .mockResolvedValueOnce({
        run: { id: 'run-3' },
        events: [event(4, 'tool.failed')],
        next_after_sequence: 4,
        has_more: false,
        latest_sequence: 4,
        retention_gap: false,
      });

    render(<TaskReviewPanel visible taskId='task-3' conversationId='conversation-3' onCancel={vi.fn()} />);

    expect(await screen.findByText('conversation.taskSession.replay.tab')).toBeTruthy();
    expect(mocks.replay).toHaveBeenCalledWith({ id: 'task-3', run_id: 'run-3', after_sequence: 0, limit: 200 });
    expect(screen.getByText('conversation.taskSession.replay.retentionGap')).toBeTruthy();
    // Sequences 1-2 were pruned before the first retained event.
    expect(screen.getByText('conversation.taskSession.replay.removed')).toBeTruthy();

    fireEvent.click(screen.getByText('conversation.taskSession.replay.loadMore'));
    expect(await screen.findByText('tool.failed')).toBeTruthy();
    expect(mocks.replay).toHaveBeenLastCalledWith({ id: 'task-3', run_id: 'run-3', after_sequence: 3, limit: 200 });
    expect(screen.queryByText('conversation.taskSession.replay.loadMore')).toBeNull();
    fireEvent.click(screen.getByText('conversation.taskSession.replay.jumpToError'));
    expect(screen.getByText('"n": 4', { exact: false })).toBeTruthy();
  });

  it('hides the replay tab when the core has no replay endpoint', async () => {
    mocks.listDeliveries.mockResolvedValue([]);
    mocks.listRuns.mockResolvedValue([
      { id: 'run-4', run_kind: 'execution', status: 'completed', started_at: 1, task_session_id: 'task-4' },
    ]);
    mocks.getReview.mockResolvedValue({
      task: { id: 'task-4', mode: 'goal', status: 'completed' },
      run: { id: 'run-4', run_kind: 'execution', status: 'completed', started_at: 1 },
      artifacts: [],
      approvals: [],
      acceptance_criteria: [],
      trace: [],
      checkpoints: [],
      evidence: [],
      summary: {
        status: 'completed',
        files_changed: 0,
        tool_calls: 0,
        policy_decisions: 0,
        denied_decisions: 0,
        criteria_passed: 0,
        criteria_total: 0,
      },
    });
    mocks.replay.mockRejectedValue(Object.assign(new Error('Not Found'), { status: 404 }));

    render(<TaskReviewPanel visible taskId='task-4' conversationId='conversation-4' onCancel={vi.fn()} />);

    expect(await screen.findByText('conversation.taskSession.review.overview')).toBeTruthy();
    await waitFor(() => expect(mocks.replay).toHaveBeenCalled());
    expect(screen.queryByText('conversation.taskSession.replay.tab')).toBeNull();
  });
});
