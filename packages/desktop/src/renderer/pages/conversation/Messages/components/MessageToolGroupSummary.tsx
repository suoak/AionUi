import { Button, Message, Spin, Tooltip } from '@arco-design/web-react';
import {
  Brain,
  Delete,
  Download,
  Earth,
  Edit,
  FileAddition,
  FileText,
  Plug,
  Right,
  Search,
  Terminal,
  Tool,
} from '@icon-park/react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ipcBridge } from '@/common';
import { getAcpImageFileName } from '@/common/chat/acpToolCallOutput';
import type { NormalizedToolCall, ToolMessage } from '@/common/chat/normalizeToolCall';
import { normalizeToolMessages, hasRunningToolMessages } from '@/common/chat/normalizeToolCall';
import { toToolStep, type ToolStepVerb } from '@/common/chat/toolStep';
import LocalImageView from '@/renderer/components/media/LocalImageView';
import { downloadFileFromPath } from '@/renderer/utils/file/download';
import './MessageToolGroupSummary.css';

const VERB_ICON: Record<ToolStepVerb, React.ComponentType<{ theme?: 'outline'; size?: string | number }>> = {
  read: FileText,
  edit: Edit,
  write: FileAddition,
  delete: Delete,
  execute: Terminal,
  search: Search,
  fetch: Earth,
  think: Brain,
  mcp: Plug,
  other: Tool,
};

/**
 * 3.0 V8: one tool call on one line — icon, verb, what it acted on, and how it
 * ended (「读取 src/auth.ts」, 「运行 npm test · 失败」). Click to see input/output.
 */
const ToolStepLine: React.FC<{
  item: NormalizedToolCall;
  status: NormalizedToolCall['status'];
  expanded: boolean;
  onToggle?: () => void;
}> = ({ item, status, expanded, onToggle }) => {
  const { t } = useTranslation();
  const step = toToolStep(item);
  const Icon = VERB_ICON[step.verb];
  const verbText =
    step.verb === 'other' ? step.label || t('messages.toolStep.verb.other') : t(`messages.toolStep.verb.${step.verb}`);
  const statusText =
    status === 'error' ? t('messages.toolStep.failed') : status === 'canceled' ? t('messages.toolStep.canceled') : null;
  const fullText = [item.name, item.description || item.target].filter(Boolean).join(' · ');
  const interactive = Boolean(onToggle);
  return (
    <div
      className={`tool-step-line${interactive ? ' tool-step-line--interactive' : ''}${expanded ? ' tool-step-line--expanded' : ''}`}
      data-testid='tool-step-line'
      data-verb={step.verb}
      data-status={status}
      title={fullText}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-expanded={interactive ? expanded : undefined}
      onClick={onToggle}
      onKeyDown={
        interactive
          ? (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onToggle?.();
              }
            }
          : undefined
      }
    >
      <span className='tool-step-line__icon'>
        {status === 'running' ? <Spin size={12} /> : <Icon theme='outline' size='14' />}
      </span>
      <span className='tool-step-line__verb'>{verbText}</span>
      {step.object && <span className='tool-step-line__object'>{step.object}</span>}
      {statusText && (
        <span className={`tool-step-line__status tool-step-line__status--${status}`} data-testid='tool-step-status'>
          · {statusText}
        </span>
      )}
      {interactive && (
        <span className={`tool-step-line__arrow${expanded ? ' tool-step-line__arrow--open' : ''}`}>
          <Right theme='outline' size='12' />
        </span>
      )}
    </div>
  );
};

const ToolItemDetail: React.FC<{ item: NormalizedToolCall }> = ({ item }) => {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [fullItem, setFullItem] = useState<NormalizedToolCall | null>(null);
  const [loadingFull, setLoadingFull] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const displayItem = fullItem ?? item;
  const hasDetail = displayItem.input || displayItem.output || item.truncated || item.imagePath;
  const [messageApi, messageContext] = Message.useMessage();
  const handleDownloadImage = useCallback(
    async (path: string) => {
      try {
        await downloadFileFromPath(path, getAcpImageFileName(path));
        messageApi.success(t('acp.image.download_success'));
      } catch (error) {
        console.error('[MessageToolGroupSummary] Failed to download image:', error);
        messageApi.error(t('acp.image.download_error'));
      }
    },
    [messageApi, t]
  );

  const loadFullItem = async () => {
    // Image tools already have a durable path. Fetching the full record would
    // reintroduce the inline base64 that compact history intentionally removed.
    if (item.imagePath || !item.truncated || fullItem || loadingFull || !item.conversationId || !item.messageId) return;
    setLoadingFull(true);
    setLoadError(false);
    try {
      const message = await ipcBridge.database.getConversationMessage.invoke({
        conversation_id: item.conversationId,
        message_id: item.messageId,
      });
      const next = normalizeToolMessages([message as ToolMessage]).find((candidate) => candidate.key === item.key);
      if (next) setFullItem(next);
    } catch {
      setLoadError(true);
    } finally {
      setLoadingFull(false);
    }
  };

  const toggleExpanded = () => {
    const nextExpanded = !expanded;
    setExpanded(nextExpanded);
    if (nextExpanded) void loadFullItem();
  };

  return (
    <div className='flex flex-col'>
      {messageContext}
      <ToolStepLine
        item={displayItem}
        status={item.status}
        expanded={expanded}
        onToggle={hasDetail ? toggleExpanded : undefined}
      />
      {expanded && hasDetail && (
        <div className='tool-detail-panel ms-22px m-t-4px'>
          {loadingFull && <div className='tool-detail-label'>{t('messages.toolStep.loading')}</div>}
          {loadError && <div className='tool-detail-label'>{t('messages.toolStep.loadFailed')}</div>}
          {displayItem.input && (
            <div className='tool-detail-section'>
              <div className='tool-detail-label'>{t('messages.toolStep.input')}</div>
              <pre className='tool-detail-content'>{displayItem.input}</pre>
            </div>
          )}
          {displayItem.output && (
            <div className='tool-detail-section'>
              <div className='tool-detail-label'>{t('messages.toolStep.output')}</div>
              <pre className='tool-detail-content'>{displayItem.output}</pre>
            </div>
          )}
        </div>
      )}
      {item.imagePath && (
        <div className='group relative ms-22px m-t-8px overflow-hidden rounded border bg-1 p-2 max-w-280px'>
          <LocalImageView
            src={item.imagePath}
            alt={getAcpImageFileName(item.imagePath)}
            className='max-w-full max-h-320px object-contain rounded'
          />
          <Tooltip content={t('acp.image.download')}>
            <Button
              aria-label={t('acp.image.download_aria')}
              className='!absolute end-10px top-10px !h-28px !w-28px !p-0 opacity-0 shadow-sm transition-opacity group-hover:opacity-90 focus:opacity-100'
              type='secondary'
              size='mini'
              shape='circle'
              icon={<Download theme='outline' size='14' />}
              onClick={() => void handleDownloadImage(item.imagePath)}
            />
          </Tooltip>
        </div>
      )}
    </div>
  );
};

const MessageToolGroupSummary: React.FC<{ messages: ToolMessage[] }> = ({ messages }) => {
  const { t } = useTranslation();
  const hasRunning = hasRunningToolMessages(messages);
  const [showMore, setShowMore] = useState(hasRunning);

  useEffect(() => {
    if (hasRunning) setShowMore(true);
  }, [hasRunning]);

  const tools = useMemo(() => normalizeToolMessages(messages), [messages]);
  const failedCount = tools.filter((tool) => tool.status === 'error').length;
  const unconfirmed = tools.some((tool) => tool.outcomeUnconfirmed) && (
    <div className='text-12px text-t-secondary break-words' data-testid='tool-recovery-unconfirmed'>
      {t('messages.toolOutcomeUnconfirmed')}
    </div>
  );

  // A lone tool call is just its line; only a run of steps folds.
  if (tools.length <= 1) {
    return (
      <div className='tool-group-summary tool-group-summary--single'>
        {tools.map((item) => (
          <ToolItemDetail key={item.key} item={item} />
        ))}
        {unconfirmed}
      </div>
    );
  }

  return (
    <div className='tool-group-summary'>
      <button
        type='button'
        className='tool-group-summary__header'
        data-testid='tool-steps-toggle'
        aria-expanded={showMore}
        onClick={() => setShowMore(!showMore)}
      >
        <span className='tool-group-summary__icon'>
          {hasRunning ? <Spin size={12} /> : <Tool theme='outline' size='14' />}
        </span>
        <span className='tool-group-summary__label'>{t('messages.toolStep.steps', { count: tools.length })}</span>
        {failedCount > 0 && (
          <span className='tool-step-line__status tool-step-line__status--error' data-testid='tool-steps-failed'>
            · {t('messages.toolStep.failedCount', { count: failedCount })}
          </span>
        )}
        <span className={`tool-group-summary__arrow${showMore ? ' tool-group-summary__arrow--open' : ''}`}>
          <Right theme='outline' size='12' />
        </span>
      </button>
      {unconfirmed}
      {showMore && (
        <div className='tool-group-summary__body'>
          {tools.map((item) => (
            <ToolItemDetail key={item.key} item={item} />
          ))}
        </div>
      )}
    </div>
  );
};

export default React.memo(MessageToolGroupSummary);
