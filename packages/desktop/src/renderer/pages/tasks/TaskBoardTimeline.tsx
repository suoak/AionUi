/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Input, Message, Spin, Tag } from '@arco-design/web-react';
import { ipcBridge } from '@/common';
import type { TaskComment, TaskCommentEvent, TaskTraceEvent } from '@/common/types/agent/taskSession';
import { isBackendHttpError } from '@/common/adapter/httpBridge';
import {
  canEditComment,
  interruptedRunConversation,
  mergeBoardTimeline,
  parseTimelineEntry,
  upsertComment,
  type BoardTimelineRow,
  type InterruptedRunConversation,
} from './boardModel';
import { isLeaderEvalComment, isWorktreeKeptComment } from './workItemWorktreeModel';
import {
  LeaderResilienceNoticeCard,
  MemberDeliveryFailureCard,
} from '@/renderer/pages/team/resilience/TeamResilienceCards';
import {
  parseLeaderResilienceNotice,
  parseMemberDeliveryFailure,
} from '@/renderer/pages/team/resilience/teamResilienceSignals';

type TaskBoardTimelineProps = {
  taskId: string;
  /** Bumped by the parent to reload (realtime fallback, stale conflict). */
  refreshKey: number;
  onOpenConversation: (conversationId: string) => void;
};

const formatTime = (ms: number, locale: string): string => {
  try {
    return new Date(ms).toLocaleString(locale);
  } catch {
    return new Date(ms).toISOString();
  }
};

type LatestTrace = { events: TaskTraceEvent[]; interruptedConversation: InterruptedRunConversation | null };
const EMPTY_TRACE: LatestTrace = { events: [], interruptedConversation: null };

/** Load the latest run's replay page; older cores degrade to comments only. */
const loadLatestTrace = async (taskId: string): Promise<LatestTrace> => {
  try {
    const runs = await ipcBridge.taskSession.run.list.invoke({ id: taskId });
    if (!Array.isArray(runs) || runs.length === 0) return EMPTY_TRACE;
    const latest = [...runs].sort((a, b) => b.started_at - a.started_at)[0];
    if (!latest?.id) return EMPTY_TRACE;
    const result = (events: TaskTraceEvent[]): LatestTrace => ({
      events,
      interruptedConversation: interruptedRunConversation(taskId, latest, events),
    });
    const limit = 200;
    const params = { id: taskId, run_id: latest.id, limit };
    const first = await ipcBridge.taskSession.run.replay.invoke(params);
    const events = Array.isArray(first?.events) ? first.events : [];
    if (!first?.has_more || !Number.isSafeInteger(first.latest_sequence) || first.latest_sequence <= limit) {
      return result(events);
    }

    // The first page is forward-ordered. Fetch a bounded tail, so a restart at
    // the end of a long run is not hidden. Keep the early events, without overlap.
    const tail = await ipcBridge.taskSession.run.replay.invoke({
      ...params,
      after_sequence: first.latest_sequence - limit,
    });
    const combined = new Map(events.map((event) => [event.event_id, event]));
    for (const event of Array.isArray(tail?.events) ? tail.events : []) combined.set(event.event_id, event);
    return result([...combined.values()]);
  } catch (error) {
    // 404/405 on older cores — comments-only timeline is still useful.
    console.warn('[TasksBoard] Trace merge skipped:', error);
    if (isBackendHttpError(error) && (error.status === 404 || error.status === 405)) return EMPTY_TRACE;
    throw error;
  }
};

/**
 * E6-6: comments + status/assignment/review events + high-signal trace from the
 * latest run, oldest first, with a comment box.
 */
const TaskBoardTimeline: React.FC<TaskBoardTimelineProps> = ({ taskId, refreshKey, onOpenConversation }) => {
  const { t, i18n } = useTranslation();
  const locale = i18n?.language ?? 'en-US';
  const [entries, setEntries] = useState<TaskComment[]>([]);
  const [{ events: traces, interruptedConversation }, setTrace] = useState<LatestTrace>(EMPTY_TRACE);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const commentRead = useRef(0);
  const traceRead = useRef(0);
  const commentsDuringRead = useRef<Map<string, TaskComment> | null>(null);
  const applyComment = useCallback((comment: TaskComment) => {
    const pending = commentsDuringRead.current;
    const current = pending?.get(comment.id);
    if (!current || (comment.edited_at ?? comment.created_at) >= (current.edited_at ?? current.created_at)) {
      pending?.set(comment.id, comment);
    }
    setEntries((prev) => upsertComment(prev, comment));
  }, []);
  const refreshTrace = useCallback(() => {
    const read = ++traceRead.current;
    // Keep history visible, but a stale or failed read is not a current navigation binding.
    setTrace((previous) =>
      previous.interruptedConversation ? { ...previous, interruptedConversation: null } : previous
    );
    void loadLatestTrace(taskId)
      .then((next) => {
        if (read === traceRead.current) setTrace(next);
      })
      .catch(() => {
        // A reconnect or older response must not blank out already shown trace.
      });
  }, [taskId]);
  const load = useCallback(() => {
    const read = ++commentRead.current;
    const liveComments = new Map(commentsDuringRead.current ?? []);
    commentsDuringRead.current = liveComments;
    setState('loading');
    refreshTrace();
    ipcBridge.taskSession.board.comments.list
      .invoke({ id: taskId })
      .then((list) => {
        if (read !== commentRead.current) return;
        commentsDuringRead.current = null;
        let next = Array.isArray(list) ? list : [];
        for (const comment of liveComments.values()) next = upsertComment(next, comment);
        setEntries(next);
        setState('ready');
      })
      .catch((error) => {
        if (read !== commentRead.current) return;
        commentsDuringRead.current = null;
        console.error('[TasksBoard] Failed to load comments:', error);
        setState('failed');
      });
  }, [refreshTrace, taskId]);

  useEffect(() => {
    load();
    return () => {
      commentRead.current += 1;
      traceRead.current += 1;
      // Do not drop pushes received during a read about to be replaced.
    };
  }, [load, refreshKey]);

  // Realtime: comments and timeline events of this item (deduped by id).
  useEffect(() => {
    const apply = (event: TaskCommentEvent) => {
      const comment = event?.comment;
      if (!comment?.id || (event.task_session_id ?? comment.task_session_id) !== taskId) return;
      applyComment(comment);
    };
    const offCreated = ipcBridge.taskSession.board.comments.created.on(apply);
    const offUpdated = ipcBridge.taskSession.board.comments.updated.on(apply);
    return () => {
      offCreated();
      offUpdated();
    };
  }, [applyComment, taskId]);

  // Realtime: metadata-only push → refetch the latest run slice.
  useEffect(
    () =>
      ipcBridge.taskTrace?.appended?.on?.((event) => {
        if (event?.task_session_id === taskId) refreshTrace();
      }),
    [refreshTrace, taskId]
  );

  const rows: BoardTimelineRow[] = useMemo(() => mergeBoardTimeline(entries, traces), [entries, traces]);

  const post = () => {
    const body = draft.trim();
    if (!body) return;
    setPosting(true);
    ipcBridge.taskSession.board.comments.create
      .invoke({ id: taskId, body })
      .then((created) => {
        setDraft('');
        applyComment(created);
      })
      .catch((error) => {
        console.error('[TasksBoard] Failed to post comment:', error);
        Message.error(t('conversation.taskBoard.errors.generic'));
      })
      .finally(() => setPosting(false));
  };

  const saveEdit = () => {
    if (!editing) return;
    const body = editing.body.trim();
    if (!body) return;
    setSavingEdit(true);
    ipcBridge.taskSession.board.comments.edit
      .invoke({ id: taskId, comment_id: editing.id, body })
      .then((updated) => {
        setEditing(null);
        applyComment(updated);
      })
      .catch((error) => {
        console.error('[TasksBoard] Failed to edit comment:', error);
        Message.error(
          t(
            isBackendHttpError(error) && error.status === 409
              ? 'conversation.taskBoard.errors.commentEditWindow'
              : 'conversation.taskBoard.errors.generic'
          )
        );
      })
      .finally(() => setSavingEdit(false));
  };

  // Core #330 / #336 / #338 write teammate delivery failures and leader resilience notices as agent comments.
  const resilienceOf = (entry: TaskComment): React.ReactNode => {
    if (entry.kind !== 'comment' || entry.author_kind !== 'agent') return null;
    const failure = parseMemberDeliveryFailure(entry.body);
    if (failure) return <MemberDeliveryFailureCard failure={failure} testId={'member-delivery-failure-' + entry.id} />;
    const notice = parseLeaderResilienceNotice(entry.body);
    if (notice) return <LeaderResilienceNoticeCard notice={notice} compact testId={'leader-resilience-' + entry.id} />;
    return null;
  };

  const describeComment = (entry: TaskComment): string => {
    const event = parseTimelineEntry(entry);
    switch (event.kind) {
      case 'comment':
      case 'unknown':
        return event.text;
      case 'status_change':
        return t('conversation.taskBoard.timeline.statusChange', {
          from: t(`conversation.taskBoard.columns.${event.from}`, { defaultValue: event.from }),
          to: t(`conversation.taskBoard.columns.${event.to}`, { defaultValue: event.to }),
        });
      case 'assignment':
        return event.assignee
          ? t('conversation.taskBoard.timeline.assigned', {
              assignee: `${t(`conversation.taskBoard.assignee.kind.${event.assignee.kind}`)}: ${event.assignee.id}`,
            })
          : t('conversation.taskBoard.timeline.unassigned');
      case 'review_decision': {
        const head = t(
          event.decision === 'approve'
            ? 'conversation.taskBoard.timeline.approved'
            : 'conversation.taskBoard.timeline.rejected'
        );
        return event.comment ? `${head}: ${event.comment}` : head;
      }
    }
  };

  const describeTrace = (row: Extract<BoardTimelineRow, { source: 'trace' }>): string => {
    const { summary } = row.trace;
    switch (summary.kind) {
      case 'run_interrupted':
        return summary.restarted
          ? t('conversation.taskBoard.timeline.traceInterruptedByRestart')
          : t('conversation.taskBoard.timeline.traceInterrupted');
      case 'file_changed':
        return t('conversation.taskBoard.timeline.traceFileChanged', {
          path: summary.path || row.trace.event_type,
        });
      case 'tool_denied':
        return t('conversation.taskBoard.timeline.traceToolDenied', {
          tool: summary.tool || row.trace.event_type,
        });
      default:
        return t('conversation.taskBoard.timeline.traceGeneric', {
          type: summary.event_type,
        });
    }
  };

  const now = Date.now();

  return (
    <section className='flex flex-col gap-8px' data-testid='task-board-timeline'>
      <div className='text-13px font-medium text-t-primary'>{t('conversation.taskBoard.timeline.title')}</div>
      {state === 'failed' && (
        <div className='flex items-center gap-8px text-12px text-t-secondary' role='status'>
          {t('conversation.taskBoard.timeline.loadFailed')}
          <Button size='mini' onClick={load}>
            {t('conversation.taskBoard.retry')}
          </Button>
        </div>
      )}
      {rows.length === 0 && state === 'loading' && <Spin size={16} />}
      {rows.length === 0 && state === 'ready' && (
        <div className='text-12px text-t-tertiary'>{t('conversation.taskBoard.timeline.empty')}</div>
      )}
      {rows.length > 0 && (
        <ol className='m-0 p-0 list-none flex flex-col gap-8px'>
          {rows.map((row) =>
            row.source === 'comment' ? (
              <li
                key={row.id}
                data-testid={`task-board-timeline-entry-${row.comment.id}`}
                data-kind={row.comment.kind}
                data-leader-eval={isLeaderEvalComment(row.comment) ? 'true' : undefined}
                data-delivery-failure={
                  row.comment.kind === 'comment' &&
                  row.comment.author_kind === 'agent' &&
                  parseMemberDeliveryFailure(row.comment.body)
                    ? 'true'
                    : undefined
                }
                data-worktree-note={isWorktreeKeptComment(row.comment) ? 'true' : undefined}
                className={
                  row.comment.kind === 'comment'
                    ? 'rd-6px bg-fill-1 p-8px flex flex-col gap-4px'
                    : 'text-12px text-t-secondary flex flex-col gap-2px'
                }
              >
                <div className='flex items-center justify-between gap-8px text-12px text-t-tertiary'>
                  <span>
                    {isLeaderEvalComment(row.comment) ? (
                      <Tag size='small' color='arcoblue' className='me-4px'>
                        {t('conversation.taskBoard.timeline.leaderEval')}
                      </Tag>
                    ) : null}
                    {t(`conversation.taskBoard.timeline.author.${row.comment.author_kind}`)}
                    {row.comment.author_kind === 'system' ? '' : ` · ${row.comment.author_id}`}
                    {' · '}
                    {formatTime(row.comment.created_at, locale)}
                    {row.comment.edited_at ? ` · ${t('conversation.taskBoard.timeline.edited')}` : ''}
                  </span>
                  {canEditComment(row.comment, now) && editing?.id !== row.comment.id ? (
                    <Button
                      size='mini'
                      type='text'
                      onClick={() => setEditing({ id: row.comment.id, body: row.comment.body })}
                      data-testid={`task-board-timeline-edit-${row.comment.id}`}
                    >
                      {t('conversation.taskBoard.timeline.edit')}
                    </Button>
                  ) : null}
                </div>
                {editing?.id !== row.comment.id && resilienceOf(row.comment) ? (
                  resilienceOf(row.comment)
                ) : editing?.id === row.comment.id ? (
                  <div className='flex flex-col gap-6px'>
                    <Input.TextArea
                      value={editing.body}
                      onChange={(body) => setEditing({ id: row.comment.id, body })}
                      maxLength={10000}
                      autoSize={{ minRows: 2, maxRows: 6 }}
                      data-testid='task-board-timeline-edit-input'
                    />
                    <div className='flex justify-end gap-6px'>
                      <Button size='mini' onClick={() => setEditing(null)}>
                        {t('conversation.taskBoard.timeline.cancel')}
                      </Button>
                      <Button
                        size='mini'
                        type='primary'
                        loading={savingEdit}
                        disabled={!editing.body.trim()}
                        onClick={saveEdit}
                        data-testid='task-board-timeline-edit-save'
                      >
                        {t('conversation.taskBoard.timeline.save')}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div
                    className={
                      row.comment.kind === 'comment'
                        ? 'text-13px text-t-primary whitespace-pre-wrap break-words'
                        : 'break-words'
                    }
                  >
                    {describeComment(row.comment)}
                  </div>
                )}
              </li>
            ) : (
              <li
                key={row.id}
                data-testid={`task-board-timeline-trace-${row.trace.event_id}`}
                data-kind='trace'
                data-event-type={row.trace.event_type}
                className='text-12px text-t-secondary flex flex-col gap-2px'
              >
                <div className='flex items-center justify-between gap-8px text-12px text-t-tertiary'>
                  <span>
                    {t('conversation.taskBoard.timeline.trace')}
                    {' · '}
                    {formatTime(row.trace.timestamp, locale)}
                  </span>
                </div>
                <div className='break-words'>{describeTrace(row)}</div>
                {interruptedConversation && row.trace.event_id === interruptedConversation.eventId ? (
                  <div className='flex flex-col items-start gap-4px'>
                    <div>{t('conversation.taskBoard.timeline.traceReviewBeforeResubmitting')}</div>
                    <Button
                      size='mini'
                      type='secondary'
                      data-testid='task-board-open-interrupted-conversation'
                      onClick={() => onOpenConversation(interruptedConversation.conversationId)}
                    >
                      {t('conversation.taskBoard.timeline.traceOpenInterruptedConversation')}
                    </Button>
                  </div>
                ) : null}
              </li>
            )
          )}
        </ol>
      )}
      <Input.TextArea
        value={draft}
        onChange={setDraft}
        maxLength={10000}
        autoSize={{ minRows: 2, maxRows: 6 }}
        placeholder={t('conversation.taskBoard.timeline.placeholder')}
        data-testid='task-board-timeline-input'
      />
      <div className='flex justify-end'>
        <Button
          size='small'
          type='primary'
          loading={posting}
          disabled={!draft.trim()}
          onClick={post}
          data-testid='task-board-timeline-submit'
        >
          {t('conversation.taskBoard.timeline.submit')}
        </Button>
      </div>
    </section>
  );
};

export default TaskBoardTimeline;
