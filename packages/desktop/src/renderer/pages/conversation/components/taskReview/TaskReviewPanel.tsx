import { ipcBridge } from '@/common';
import type {
  TaskReview,
  TaskReviewFileCheck,
  TaskReviewFilePreview,
  TaskRun,
  TaskTraceEvent,
} from '@/common/types/agent/taskSession';
import { isChatFileRef } from '@/common/types/chatFile';
import {
  Alert,
  Button,
  Descriptions,
  List,
  Message,
  Modal,
  Select,
  Space,
  Spin,
  Tabs,
  Tag,
  Typography,
} from '@arco-design/web-react';
import EmptyState from '@/renderer/components/design/EmptyState';
import { BranchOne, FileCode, Plan } from '@icon-park/react';
import React, { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import useSWR, { useSWRConfig } from 'swr';
import { formatByteSize, formatDateTime } from '@/renderer/services/i18n/format';
import { openExternalUrl } from '@/renderer/utils/platform';
import { AnnotatableDiff, parseDiffModel } from '../../Preview/components/annotate';
import { CreatePullRequestModal } from '../../SourceControl/delivery/CreatePullRequestModal';
import { pullRequestEvidence } from '../../SourceControl/delivery/prDeliveryModel';
import { repoOption, useDeliverySupported } from '../../SourceControl/delivery/useDeliverySupport';
import { useScm } from '../../SourceControl/scmStore';
import TaskRetryPolicyControl from '../TaskRetryPolicyControl';
import TaskRunReplayTimeline, { useFirstReplayPage } from '../TaskRunReplayTimeline';
import { runAttemptLabel } from '../taskRetryPolicyModel';
import ReviewFileRegistration from './ReviewFileRegistration';

type Props = {
  visible: boolean;
  taskId: string;
  conversationId?: string;
  readOnly?: boolean;
  onCancel: () => void;
};

const value = (input: unknown) => (input === undefined || input === null || input === '' ? '—' : String(input));
const formatTime = (timestamp?: number) => (timestamp ? new Date(timestamp).toLocaleString() : '—');
const payloadValue = (event: TaskTraceEvent, key: string) => value(event.payload[key]);

// Sprint 12 adds a versioned evidence kind. A generic change or diff is not a
// captured version, and none of these records is an address for opening a file.
const recordedFileVersions = (review: TaskReview | undefined, taskId: string, runId: string | undefined) => {
  if (
    !review?.task.project_id ||
    review.task.id !== taskId ||
    review.run.task_session_id !== taskId ||
    review.run.id !== runId ||
    review.run.run_kind !== 'execution' ||
    review.run.status !== 'completed'
  ) {
    return [];
  }
  const versions = [];
  for (const item of review.evidence) {
    if (item.kind !== 'review_file_version' || item.task_id !== taskId || item.run_id !== runId) continue;
    const { schema_version, project_id, folder_id, file, sha256, size_bytes } = item.metadata ?? {};
    if (
      schema_version !== 1 ||
      project_id !== review.task.project_id ||
      typeof folder_id !== 'string' ||
      !folder_id ||
      !isChatFileRef(file) ||
      file.kind !== 'project' ||
      !file.pe_id ||
      /[\p{Cc}\\:]/u.test(file.relative_path) ||
      file.relative_path.split('/').some((part) => !part || part === '.' || part === '..') ||
      typeof sha256 !== 'string' ||
      !/^[a-f0-9]{64}$/.test(sha256) ||
      typeof size_bytes !== 'number' ||
      !Number.isSafeInteger(size_bytes) ||
      size_bytes < 0 ||
      !Number.isSafeInteger(item.created_at) ||
      item.created_at <= 0 ||
      item.created_at > 8.64e15
    ) {
      continue;
    }
    versions.push({
      id: item.id,
      path: file.relative_path,
      sha256,
      sizeBytes: size_bytes,
      recordedAt: item.created_at,
    });
  }
  return versions;
};

const ReviewFileCheck: React.FC<{ taskId: string; runId: string; evidenceId: string }> = ({
  taskId,
  runId,
  evidenceId,
}) => {
  const { t } = useTranslation();
  const locked = useRef(false);
  const [state, setState] = useState<TaskReviewFileCheck['status'] | 'loading' | 'error'>();
  const check = async () => {
    if (locked.current) return;
    locked.current = true;
    setState('loading');
    try {
      const response = await ipcBridge.taskSession.run.checkReviewFile.invoke({
        id: taskId,
        run_id: runId,
        evidence_id: evidenceId,
      });
      setState(
        response?.status === 'matches' || response?.status === 'differs' || response?.status === 'unavailable'
          ? response.status
          : 'error'
      );
    } catch {
      setState('error');
    } finally {
      locked.current = false;
    }
  };

  return (
    <Space wrap>
      <Button size='mini' loading={state === 'loading'} onClick={() => void check()}>
        {t('conversation.taskSession.review.recordedFiles.check')}
      </Button>
      <span role='status'>
        {state === 'matches' ? (
          <Tag color='green'>{t('conversation.taskSession.review.recordedFiles.matches')}</Tag>
        ) : state === 'differs' ? (
          <Tag color='orange'>{t('conversation.taskSession.review.recordedFiles.differs')}</Tag>
        ) : state === 'unavailable' ? (
          <Tag>{t('conversation.taskSession.review.recordedFiles.unavailable')}</Tag>
        ) : state === 'error' ? (
          <Tag>{t('conversation.taskSession.review.recordedFiles.checkFailed')}</Tag>
        ) : null}
      </span>
    </Space>
  );
};

const ReviewOfficePreview: React.FC<{
  taskId: string;
  runId: string;
  evidenceId: string;
  format: 'docx' | 'xlsx';
}> = ({ taskId, runId, evidenceId, format }) => {
  const { t } = useTranslation();
  const requesting = useRef(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<TaskReviewFilePreview>();
  const preview = async () => {
    if (requesting.current) return;
    if (result) {
      setResult(undefined);
      return;
    }
    requesting.current = true;
    setLoading(true);
    try {
      const response = await ipcBridge.taskSession.run.previewReviewFile.invoke({
        id: taskId,
        run_id: runId,
        evidence_id: evidenceId,
      });
      if (
        (format === 'docx' &&
          response?.status === 'ready' &&
          typeof response.text === 'string' &&
          typeof response.truncated === 'boolean') ||
        (format === 'xlsx' &&
          response?.status === 'table' &&
          typeof response.sheet === 'string' &&
          typeof response.truncated === 'boolean' &&
          Array.isArray(response.rows) &&
          response.rows.length <= 20 &&
          response.rows.every(
            (row) => Array.isArray(row) && row.length <= 10 && row.every((cell) => typeof cell === 'string')
          )) ||
        response?.status === 'differs'
      ) {
        setResult(response);
      } else {
        setResult({ status: 'unavailable' });
      }
    } catch {
      setResult({ status: 'unavailable' });
    } finally {
      requesting.current = false;
      setLoading(false);
    }
  };
  return (
    <div className='flex flex-col items-start gap-4px'>
      <Button size='mini' loading={loading} aria-expanded={Boolean(result)} onClick={() => void preview()}>
        {result
          ? t('conversation.taskSession.review.recordedFiles.closePreview')
          : format === 'xlsx'
            ? t('conversation.taskSession.review.recordedFiles.previewSheet')
            : t('conversation.taskSession.review.recordedFiles.preview')}
      </Button>
      {result?.status === 'ready' ? (
        <div className='w-full min-w-0' data-testid='task-review-docx-preview'>
          <Typography.Text type='secondary'>
            {t('conversation.taskSession.review.recordedFiles.previewNotice')}
          </Typography.Text>
          {result.text ? (
            <pre
              dir='auto'
              tabIndex={0}
              aria-label={t('conversation.taskSession.review.recordedFiles.preview')}
              className='my-4px max-h-320px overflow-auto whitespace-pre-wrap break-words border border-solid border-color-border-2 rd-6px p-8px font-inherit'
            >
              {result.text}
            </pre>
          ) : (
            <div role='status'>{t('conversation.taskSession.review.recordedFiles.previewEmpty')}</div>
          )}
          {result.truncated ? (
            <div role='status'>{t('conversation.taskSession.review.recordedFiles.previewTruncated')}</div>
          ) : null}
        </div>
      ) : result?.status === 'table' ? (
        <div className='w-full min-w-0' data-testid='task-review-xlsx-preview'>
          <Typography.Text type='secondary'>
            {t('conversation.taskSession.review.recordedFiles.sheetNotice')}
          </Typography.Text>
          <Typography.Text className='block break-all' dir='auto'>
            {result.sheet}
          </Typography.Text>
          {result.rows.length ? (
            <div
              role='region'
              aria-label={t('conversation.taskSession.review.recordedFiles.previewSheet')}
              tabIndex={0}
              className='my-4px max-h-320px overflow-auto border border-solid border-color-border-2 rd-6px'
            >
              <table aria-label={result.sheet} className='border-collapse text-12px' dir='ltr'>
                <thead>
                  <tr>
                    <th />
                    {result.rows[0]?.map((_, index) => (
                      <th key={index} scope='col' className='px-8px py-4px'>
                        {String.fromCharCode(65 + index)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((row, index) => (
                    <tr key={index}>
                      <th scope='row' className='px-8px py-4px'>
                        {index + 1}
                      </th>
                      {row.map((cell, col) => (
                        <td
                          key={col}
                          dir='auto'
                          className='max-w-240px whitespace-pre-wrap break-words border border-solid border-color-border-2 px-8px py-4px'
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div role='status'>{t('conversation.taskSession.review.recordedFiles.sheetEmpty')}</div>
          )}
          {result.truncated ? (
            <div role='status'>{t('conversation.taskSession.review.recordedFiles.sheetTruncated')}</div>
          ) : null}
        </div>
      ) : result ? (
        <div role='status'>
          {result.status === 'differs'
            ? t('conversation.taskSession.review.recordedFiles.previewDiffers')
            : format === 'xlsx'
              ? t('conversation.taskSession.review.recordedFiles.sheetUnavailable')
              : t('conversation.taskSession.review.recordedFiles.previewUnavailable')}
        </div>
      ) : null}
    </div>
  );
};

/**
 * A retained (immutable) TaskRun diff, annotatable in the `task_run` scope
 * (M7 E4). The file path comes from the patch itself so it is repo-relative.
 */
const TaskRunDiff: React.FC<{ patch: string; runId: string; taskId: string; conversationId: string }> = ({
  patch,
  runId,
  taskId,
  conversationId,
}) => {
  const filePath = useMemo(() => parseDiffModel(patch)[0]?.filePath, [patch]);
  if (!filePath) {
    return <Typography.Paragraph code>{patch}</Typography.Paragraph>;
  }
  return (
    <div className='w-full max-h-480px overflow-hidden flex flex-col border border-solid border-[var(--border-base)] rd-6px'>
      <AnnotatableDiff
        patch={patch}
        scope={{
          scope_kind: 'task_run',
          scope_id: runId,
          file_path: filePath,
          run_id: runId,
          task_session_id: taskId,
          conversation_id: conversationId,
        }}
      />
    </div>
  );
};

const TaskReviewPanel: React.FC<Props> = ({ visible, taskId, conversationId, readOnly = false, onCancel }) => {
  const { t, i18n } = useTranslation();
  const [selectedRunId, setSelectedRunId] = useState<string>();
  const [diffs, setDiffs] = useState<Record<string, string>>({});
  const [loadingDiff, setLoadingDiff] = useState<string>();
  const { data: runs, error: runsError } = useSWR(visible ? ['taskReviewRuns', taskId] : null, () =>
    ipcBridge.taskSession.run.list.invoke({ id: taskId })
  );
  const runId = selectedRunId ?? runs?.[0]?.id;
  const [prOpen, setPrOpen] = useState(false);
  const { mutate: mutateCache } = useSWRConfig();
  const deliverySupported = useDeliverySupported(visible && !readOnly);
  const scm = useScm();
  const repoOptions = useMemo(
    () => scm.repositories.map((repo) => repoOption(repo, scm.statuses[repo.repo_id])),
    [scm.repositories, scm.statuses]
  );
  const {
    data: review,
    error: reviewError,
    mutate: mutateReview,
  } = useSWR(visible && runId ? ['taskReview', taskId, runId] : null, () =>
    ipcBridge.taskSession.run.review.invoke({ id: taskId, run_id: runId! })
  );
  // Older aioncore has no replay endpoint: the tab stays hidden.
  const replayFirstPage = useFirstReplayPage(taskId, runId, visible);
  const fileVersions = useMemo(() => recordedFileVersions(review, taskId, runId), [review, taskId, runId]);
  const captureWorkspace =
    !readOnly &&
    visible &&
    review?.task.project_id &&
    review.task.id === taskId &&
    review.run.id === runId &&
    review.run.task_session_id === taskId &&
    review.run.run_kind === 'execution' &&
    review.run.status === 'completed' &&
    typeof review.review_file_capture_workspace_pe_id === 'string'
      ? review.review_file_capture_workspace_pe_id
      : undefined;

  const changes = useMemo(() => review?.evidence.filter((item) => item.kind === 'file') ?? [], [review]);
  const artifacts = useMemo(
    () =>
      (review?.artifacts ?? []).filter(
        (item) =>
          item.task_session_id === taskId &&
          ((item.kind === 'plan' && item.id === review?.run.plan_artifact_id) ||
            (item.kind === 'goal' && item.id === review?.run.goal_artifact_id))
      ),
    [review, taskId]
  );
  const diffByTrace = useMemo(() => {
    const result = new Map<string, string>();
    for (const item of review?.evidence ?? []) {
      if (item.kind === 'diff' && item.trace_event_id && item.reference && !result.has(item.trace_event_id)) {
        result.set(item.trace_event_id, item.reference);
      }
    }
    return result;
  }, [review]);
  const retainedConversationId = review?.run.conversation_id || conversationId;
  const pullRequests = useMemo(() => pullRequestEvidence(review?.evidence ?? []), [review]);
  const tools = useMemo(() => review?.trace.filter((item) => item.event_type.startsWith('tool.')) ?? [], [review]);
  const policy = useMemo(
    () => review?.trace.filter((item) => item.event_type === 'tool.allowed' || item.event_type === 'tool.denied') ?? [],
    [review]
  );

  const loadDiff = async (reference: string, key: string) => {
    if (!retainedConversationId || loadingDiff) return;
    setLoadingDiff(key);
    try {
      const retained = await ipcBridge.conversation.getRetainedOutput.invoke({
        conversation_id: retainedConversationId,
        reference,
      });
      setDiffs((current) => ({ ...current, [key]: retained.content }));
    } catch (error) {
      console.error('[TaskReview] Failed to load diff:', error);
      Message.error(t('conversation.taskSession.review.loadFailed'));
    } finally {
      setLoadingDiff(undefined);
    }
  };

  const renderOverview = (data: TaskReview) => {
    const duration = data.run.finished_at ? Math.max(0, data.run.finished_at - data.run.started_at) : undefined;
    const binding = data.task.runtime_binding;
    return (
      <Descriptions
        column={2}
        border
        size='small'
        data={[
          { label: t('common.status'), value: <Tag>{data.run.status}</Tag> },
          { label: t('conversation.taskSession.review.mode'), value: value(data.run.mode ?? data.task.mode) },
          { label: t('conversation.taskSession.review.agent'), value: value(data.run.agent_id) },
          { label: t('conversation.taskSession.review.runtime'), value: value(data.run.agent_runtime) },
          {
            label: t('conversation.taskSession.review.runtimeSession'),
            value: binding ? (
              <Typography.Text code copyable>
                {binding.runtime_session_id}
              </Typography.Text>
            ) : (
              value(undefined)
            ),
          },
          {
            label: t('conversation.taskSession.review.runtimeState'),
            value: binding ? <Tag>{binding.state}</Tag> : value(undefined),
          },
          {
            label: t('conversation.taskSession.review.runtimeVersion'),
            value: value(binding?.runtime_version),
          },
          { label: t('common.model'), value: value(data.run.model) },
          { label: t('conversation.taskSession.review.isolation'), value: value(data.run.planning_isolation) },
          ...(typeof data.run.attempt === 'number'
            ? [
                {
                  label: t('conversation.taskSession.retry.attempt'),
                  value: data.run.retry_of_run_id
                    ? `#${data.run.attempt} · ${t('conversation.taskSession.retry.retryOf')} ${data.run.retry_of_run_id}`
                    : `#${data.run.attempt}`,
                },
                {
                  label: t('conversation.taskSession.retry.timeout'),
                  value: data.run.timeout_ms
                    ? `${Math.round(data.run.timeout_ms / 60_000)} min`
                    : t('conversation.taskSession.retry.noTimeout'),
                },
              ]
            : []),
          { label: t('conversation.taskSession.review.started'), value: formatTime(data.run.started_at) },
          { label: t('conversation.taskSession.review.finished'), value: formatTime(data.run.finished_at) },
          {
            label: t('conversation.taskSession.review.duration'),
            value: duration === undefined ? '—' : `${duration} ms`,
          },
          {
            label: t('conversation.taskSession.review.artifact'),
            value: value(data.run.plan_artifact_id ?? data.run.goal_artifact_id),
          },
          {
            label: t('conversation.taskSession.review.usage'),
            value: data.run.usage ? JSON.stringify(data.run.usage) : '—',
          },
          {
            label: t('conversation.taskSession.review.result'),
            value: value(data.run.result_summary ?? data.run.error_message),
          },
        ]}
      />
    );
  };

  return (
    <Modal
      visible={visible}
      title={t('conversation.taskSession.review.title')}
      footer={null}
      unmountOnExit
      onCancel={onCancel}
      className='w-920px max-w-[calc(100vw-32px)]'
    >
      <Space direction='vertical' className='w-full'>
        {readOnly ? null : <TaskRetryPolicyControl taskId={taskId} visible={visible} />}
        {runs?.length ? (
          <Select
            value={runId}
            onChange={setSelectedRunId}
            className='w-full'
            aria-label={t('conversation.taskSession.review.run')}
          >
            {runs.map((run: TaskRun) => (
              <Select.Option
                key={run.id}
                value={run.id}
              >{`${run.run_kind} · ${run.status} · ${formatTime(run.started_at)}${runAttemptLabel(run)}`}</Select.Option>
            ))}
          </Select>
        ) : null}
        {runsError || reviewError ? (
          <Alert type='error' content={t('conversation.taskSession.review.loadFailed')} />
        ) : null}
        {!runs && !runsError ? <Spin className='self-center' /> : null}
        {runs?.length === 0 ? (
          <EmptyState icon={Plan} size='compact' title={t('conversation.taskSession.review.noRuns')} />
        ) : null}
        {review ? (
          <Tabs key={review.run.id} defaultActiveTab='overview'>
            <Tabs.TabPane key='overview' title={t('conversation.taskSession.review.overview')}>
              {renderOverview(review)}
            </Tabs.TabPane>
            <Tabs.TabPane key='artifacts' title={t('conversation.taskSession.review.artifact')}>
              {artifacts.length ? (
                <div className='flex flex-col gap-12px' data-testid='task-run-artifacts'>
                  {artifacts.map((item) => (
                    <section key={item.id} className='min-w-0 border border-solid border-color-border-2 rd-6px p-12px'>
                      <Space wrap>
                        <Tag>{t(`conversation.taskSession.mode.${item.kind}`)}</Tag>
                        <Tag>{t('conversation.taskSession.contract.version', { version: item.version })}</Tag>
                      </Space>
                      <pre className='m-0 mt-8px max-h-320px overflow-auto whitespace-pre-wrap break-words font-inherit'>
                        {item.content}
                      </pre>
                    </section>
                  ))}
                </div>
              ) : (
                <EmptyState icon={Plan} size='compact' title={t('conversation.taskSession.review.noArtifacts')} />
              )}
            </Tabs.TabPane>
            {fileVersions.length || captureWorkspace ? (
              <Tabs.TabPane
                key='recordedFiles'
                destroyOnHide
                title={t('conversation.taskSession.review.recordedFiles.title')}
              >
                <div className='flex flex-col gap-12px' data-testid='task-run-file-versions'>
                  <Alert type='info' content={t('conversation.taskSession.review.recordedFiles.notice')} />
                  {captureWorkspace && runId ? (
                    <ReviewFileRegistration
                      key={JSON.stringify([taskId, runId, captureWorkspace])}
                      taskId={taskId}
                      runId={runId}
                      workspacePeId={captureWorkspace}
                      onUnconfirmed={() => mutateCache(['taskReview', taskId, runId])}
                      onRecorded={(evidence) => {
                        // Capture this run's cache key even if the user navigated while saving.
                        void mutateCache<TaskReview>(['taskReview', taskId, runId], (current) => {
                          if (
                            !current ||
                            evidence.task_id !== taskId ||
                            evidence.run_id !== runId ||
                            current.evidence.some((item) => item.id === evidence.id)
                          )
                            return current;
                          return { ...current, evidence: [...current.evidence, evidence] };
                        });
                      }}
                    />
                  ) : null}
                  <List
                    dataSource={fileVersions}
                    render={(item) => (
                      <List.Item key={item.id}>
                        <div className='min-w-0 flex flex-col gap-4px'>
                          <Typography.Text className='break-all' dir='auto'>
                            {item.path}
                          </Typography.Text>
                          <Typography.Text type='secondary'>
                            {t('conversation.taskSession.review.recordedFiles.details', {
                              time: formatDateTime(item.recordedAt, i18n?.language),
                              size: formatByteSize(item.sizeBytes, i18n?.language),
                            })}
                          </Typography.Text>
                          <div className='flex items-baseline flex-wrap gap-x-6px'>
                            <Typography.Text type='secondary'>SHA-256</Typography.Text>
                            <Typography.Text code copyable className='break-all' dir='ltr'>
                              {item.sha256}
                            </Typography.Text>
                          </div>
                          {review.review_file_check_supported === true ? (
                            <ReviewFileCheck taskId={taskId} runId={review.run.id} evidenceId={item.id} />
                          ) : null}
                          {review.review_docx_preview_supported === true && /\.docx$/i.test(item.path) ? (
                            <ReviewOfficePreview
                              taskId={taskId}
                              runId={review.run.id}
                              evidenceId={item.id}
                              format='docx'
                            />
                          ) : review.review_xlsx_preview_supported === true && /\.xlsx$/i.test(item.path) ? (
                            <ReviewOfficePreview
                              taskId={taskId}
                              runId={review.run.id}
                              evidenceId={item.id}
                              format='xlsx'
                            />
                          ) : null}
                        </div>
                      </List.Item>
                    )}
                  />
                </div>
              </Tabs.TabPane>
            ) : null}
            <Tabs.TabPane key='changes' title={t('conversation.taskSession.review.changes')}>
              {changes.length ? (
                <List
                  dataSource={changes}
                  render={(item) => {
                    const reference = item.trace_event_id ? diffByTrace.get(item.trace_event_id) : undefined;
                    const key = JSON.stringify([review.run.id, item.id, reference]);
                    const patch = diffs[key];
                    return (
                      <List.Item
                        key={item.id}
                        actions={
                          reference && retainedConversationId
                            ? [
                                <Button
                                  key='diff'
                                  size='mini'
                                  loading={loadingDiff === key}
                                  disabled={Boolean(loadingDiff && loadingDiff !== key)}
                                  onClick={() => void loadDiff(reference, key)}
                                >
                                  {t('conversation.taskSession.review.viewDiff')}
                                </Button>,
                              ]
                            : undefined
                        }
                      >
                        <Space direction='vertical'>
                          <Typography.Text>{value(item.metadata.path ?? item.reference)}</Typography.Text>
                          <Space>
                            <Tag>{value(item.metadata.change_type)}</Tag>
                            <Typography.Text type='secondary'>{`+${value(item.metadata.added_lines)} -${value(item.metadata.deleted_lines)}`}</Typography.Text>
                          </Space>
                          {patch && retainedConversationId ? (
                            readOnly ? (
                              <pre className='m-0 max-h-480px overflow-auto whitespace-pre-wrap break-words'>
                                {patch}
                              </pre>
                            ) : (
                              <TaskRunDiff
                                patch={patch}
                                runId={review.run.id}
                                taskId={taskId}
                                conversationId={retainedConversationId}
                              />
                            )
                          ) : null}
                        </Space>
                      </List.Item>
                    );
                  }}
                />
              ) : (
                <EmptyState icon={FileCode} size='compact' title={t('conversation.taskSession.review.noChanges')} />
              )}
            </Tabs.TabPane>
            <Tabs.TabPane key='delivery' title={t('conversation.explorer.scm.delivery.tab')}>
              <Space direction='vertical' className='w-full' data-task-pull-requests>
                {deliverySupported ? (
                  <Button
                    size='small'
                    data-task-create-pr
                    disabled={!repoOptions.length}
                    onClick={() => setPrOpen(true)}
                  >
                    {t('conversation.explorer.scm.delivery.open')}
                  </Button>
                ) : null}
                {deliverySupported && !repoOptions.length ? (
                  <Typography.Text type='secondary'>
                    {t('conversation.explorer.scm.delivery.noRepository')}
                  </Typography.Text>
                ) : null}
                {pullRequests.length ? (
                  <List
                    dataSource={pullRequests}
                    render={(item) => (
                      <List.Item key={item.id}>
                        <Space direction='vertical'>
                          <Space>
                            <Typography.Text>{item.title}</Typography.Text>
                            {item.draft ? <Tag>{t('conversation.explorer.scm.delivery.draftTag')}</Tag> : null}
                            {item.provider ? <Tag>{item.provider}</Tag> : null}
                          </Space>
                          <Button
                            type='text'
                            size='mini'
                            data-task-pr-link
                            onClick={() => void openExternalUrl(item.url)}
                          >
                            {item.number ? `#${item.number} · ${item.url}` : item.url}
                          </Button>
                          <Typography.Text type='secondary'>{`${value(item.branch)} → ${value(item.base)} · ${formatTime(item.createdAt)}`}</Typography.Text>
                        </Space>
                      </List.Item>
                    )}
                  />
                ) : (
                  <EmptyState
                    icon={BranchOne}
                    size='compact'
                    title={t('conversation.explorer.scm.delivery.noPullRequests')}
                  />
                )}
              </Space>
            </Tabs.TabPane>
            {replayFirstPage && runId ? (
              <Tabs.TabPane key='replay' title={t('conversation.taskSession.replay.tab')}>
                <TaskRunReplayTimeline taskId={taskId} runId={runId} firstPage={replayFirstPage} />
              </Tabs.TabPane>
            ) : null}
            <Tabs.TabPane key='tools' title={t('conversation.taskSession.review.tools')}>
              <List
                dataSource={tools}
                render={(item) => (
                  <List.Item key={item.event_id}>
                    <Space>
                      <Typography.Text>{item.sequence}</Typography.Text>
                      <Tag>{item.event_type}</Tag>
                      <Typography.Text>{payloadValue(item, 'tool')}</Typography.Text>
                      <Typography.Text type='secondary'>{payloadValue(item, 'capability')}</Typography.Text>
                    </Space>
                  </List.Item>
                )}
              />
            </Tabs.TabPane>
            <Tabs.TabPane key='policy' title={t('conversation.taskSession.review.policy')}>
              <List
                dataSource={policy}
                render={(item) => (
                  <List.Item key={item.event_id}>
                    <Space direction='vertical'>
                      <Space>
                        <Tag color={item.event_type === 'tool.denied' ? 'red' : 'green'}>
                          {payloadValue(item, 'decision').toUpperCase()}
                        </Tag>
                        <Typography.Text>{payloadValue(item, 'capability')}</Typography.Text>
                        <Typography.Text>{payloadValue(item, 'tool')}</Typography.Text>
                      </Space>
                      <Typography.Text type='secondary'>{payloadValue(item, 'reason')}</Typography.Text>
                    </Space>
                  </List.Item>
                )}
              />
            </Tabs.TabPane>
            <Tabs.TabPane key='approvals' title={t('conversation.taskSession.review.approvals')}>
              <List
                dataSource={review.approvals}
                render={(item) => (
                  <List.Item key={item.id}>
                    <Space direction='vertical'>
                      <Space>
                        <Tag>{item.approval_type}</Tag>
                        <Tag>{item.status}</Tag>
                      </Space>
                      <Typography.Text code>{item.artifact_hash}</Typography.Text>
                      <Typography.Text type='secondary'>{`${formatTime(item.requested_at)} · ${formatTime(item.resolved_at)} · ${value(item.resolved_by)}`}</Typography.Text>
                    </Space>
                  </List.Item>
                )}
              />
            </Tabs.TabPane>
            <Tabs.TabPane key='verification' title={t('conversation.taskSession.review.verification')}>
              <List
                dataSource={review.acceptance_criteria}
                render={(item) => (
                  <List.Item key={item.id}>
                    <Space direction='vertical'>
                      <Space>
                        <Tag>{item.status}</Tag>
                        <Typography.Text>{item.description}</Typography.Text>
                      </Space>
                      {review.evidence
                        .filter((e) => e.criterion_id === item.id)
                        .map((e) => (
                          <Typography.Text key={e.id} type='secondary'>{`${e.kind}: ${e.summary}`}</Typography.Text>
                        ))}
                    </Space>
                  </List.Item>
                )}
              />
            </Tabs.TabPane>
          </Tabs>
        ) : null}
        {!readOnly && prOpen && runId ? (
          <CreatePullRequestModal
            visible
            repos={repoOptions}
            task={{ taskSessionId: taskId, runId }}
            onClose={() => setPrOpen(false)}
            onCreated={() => void mutateReview()}
          />
        ) : null}
      </Space>
    </Modal>
  );
};

export default TaskReviewPanel;
