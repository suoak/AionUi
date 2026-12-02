import { ipcBridge } from '@/common';
import type { TaskEvidence } from '@/common/types/agent/taskSession';
import { projectFileRef } from '@/common/types/chatFile';
import { Alert, Button, Input, Select, Space, Typography } from '@arco-design/web-react';
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useFileSearch } from '../../explorer/search/useFileSearch';

const utf8 = new TextEncoder();
const isOfficePath = (rel: string) =>
  utf8.encode(rel).length <= 1024 &&
  !/[\p{Cc}\\:]/u.test(rel) &&
  !rel.split('/').some((part) => !part || part === '.' || part === '..') &&
  /[^/]\.(?:docx|xlsx)$/i.test(rel);

type Props = {
  taskId: string;
  runId: string;
  workspacePeId: string;
  onRecorded: (evidence: TaskEvidence) => void;
  onUnconfirmed: () => Promise<unknown>;
};

const ReviewFileRegistration: React.FC<Props> = ({ taskId, runId, workspacePeId, onRecorded, onUnconfirmed }) => {
  const { t } = useTranslation();
  const instance = useId();
  const owner = `task-review-file:${instance}`;
  const roots = useMemo(() => [{ pe_id: workspacePeId, relative_path: '' }], [workspacePeId]);
  const { view, runSearch, cancel } = useFileSearch(owner, roots);
  useEffect(() => cancel, [cancel]);
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [selected, setSelected] = useState<string>();
  const [state, setState] = useState<'saving' | 'saved' | 'error'>();
  const locked = useRef(false);
  const active = submitted !== '' && view.owner === owner && view.query === submitted;
  const paths = active
    ? view.hits.flatMap((hit) =>
        hit.pe_id === workspacePeId && isOfficePath(hit.relative_path) ? [hit.relative_path] : []
      )
    : [];
  const eligible = selected !== undefined && paths.includes(selected);

  const search = () => {
    const name = query.trim();
    if (!name || locked.current) return;
    cancel();
    setSubmitted(name);
    setSelected(undefined);
    setState(undefined);
    runSearch(name);
  };

  const register = async () => {
    if (locked.current || !eligible || selected === undefined || state === 'saved') return;
    locked.current = true;
    setState('saving');
    try {
      const evidence = await ipcBridge.taskSession.run.recordReviewFile.invoke({
        id: taskId,
        run_id: runId,
        file: projectFileRef(workspacePeId, selected),
      });
      onRecorded(evidence);
      setState('saved');
    } catch {
      // The request may have committed even if its response was lost. Never retry the write automatically.
      await onUnconfirmed().catch((): void => {});
      setState('error');
    } finally {
      locked.current = false;
    }
  };

  return (
    <section className='flex flex-col gap-8px min-w-0' data-testid='task-review-file-registration'>
      <Typography.Text className='font-medium'>
        {t('conversation.taskSession.review.recordedFiles.registerTitle')}
      </Typography.Text>
      <Typography.Text type='secondary'>
        {t('conversation.taskSession.review.recordedFiles.registerNotice')}
      </Typography.Text>
      <Space wrap>
        <Input
          aria-label={t('conversation.taskSession.review.recordedFiles.searchName')}
          placeholder={t('conversation.taskSession.review.recordedFiles.searchName')}
          value={query}
          maxLength={128}
          disabled={state === 'saving'}
          onChange={(next) => {
            cancel();
            setQuery(next);
            setSubmitted('');
            setSelected(undefined);
            setState(undefined);
          }}
          onPressEnter={search}
        />
        <Button disabled={!query.trim() || state === 'saving'} onClick={search}>
          {t('conversation.taskSession.review.recordedFiles.search')}
        </Button>
      </Space>
      {paths.length ? (
        <Select
          className='w-full'
          aria-label={t('conversation.taskSession.review.recordedFiles.chooseFile')}
          placeholder={t('conversation.taskSession.review.recordedFiles.chooseFile')}
          value={selected}
          disabled={state === 'saving'}
          onChange={(next: string) => {
            setSelected(next);
            setState(undefined);
          }}
        >
          {paths.map((rel) => (
            <Select.Option key={rel} value={rel}>
              {rel}
            </Select.Option>
          ))}
        </Select>
      ) : null}
      {submitted && (!active || view.status === 'searching') ? (
        <Typography.Text role='status' type='secondary'>
          {t('conversation.taskSession.review.recordedFiles.searching')}
        </Typography.Text>
      ) : null}
      {active && view.status === 'error' ? (
        <Alert type='error' content={t('conversation.taskSession.review.recordedFiles.searchFailed')} />
      ) : null}
      {active && view.status === 'done' && (view.limitReached || !paths.length) ? (
        <Typography.Text role='status' type='secondary'>
          {t(
            view.limitReached
              ? 'conversation.taskSession.review.recordedFiles.refineSearch'
              : 'conversation.taskSession.review.recordedFiles.noMatchingFiles'
          )}
        </Typography.Text>
      ) : null}
      <Space wrap>
        <Button
          type='primary'
          size='small'
          loading={state === 'saving'}
          disabled={!eligible || state === 'saved' || state === 'saving'}
          onClick={() => void register()}
        >
          {t('conversation.taskSession.review.recordedFiles.register')}
        </Button>
        {state === 'saved' ? (
          <Typography.Text role='status'>
            {t('conversation.taskSession.review.recordedFiles.registered')}
          </Typography.Text>
        ) : null}
      </Space>
      {state === 'error' ? (
        <Alert type='error' content={t('conversation.taskSession.review.recordedFiles.registerFailed')} />
      ) : null}
    </section>
  );
};

export default ReviewFileRegistration;
