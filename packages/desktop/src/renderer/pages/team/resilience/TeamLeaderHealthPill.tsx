/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { ipcBridge } from '@/common';
import { loadLatestConversationMessages } from '@/renderer/utils/chat/messagePagination';
import { Popover } from '@arco-design/web-react';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import StatusGlyph from '@/renderer/components/design/StatusGlyph';
import { LeaderResilienceNoticeCard, leaderResilienceStatus } from './TeamResilienceCards';
import {
  LEADER_RESILIENCE_TITLE_KEYS,
  latestLeaderResilienceNotice,
  type LeaderResilienceNotice,
} from './teamResilienceSignals';

const REFRESH_MS = 15000;
const PAGE_LIMIT = 50;

type LatestNotice = { notice: LeaderResilienceNotice; createdAt: number | null };

/**
 * Leader slot header pill: shows the latest Core leader resilience notice
 * (truncation warning / host-side continuation / continuation failure, and the
 * #338 context compaction / mailbox deferral notices) persisted
 * in the leader conversation. Renders nothing until Core has written one.
 */
const TeamLeaderHealthPill: React.FC<{ conversationId: string }> = ({ conversationId }) => {
  const { t, i18n } = useTranslation();
  const [latest, setLatest] = useState<LatestNotice | null>(null);

  useEffect(() => {
    let disposed = false;
    setLatest(null);
    const load = async () => {
      try {
        const page = await loadLatestConversationMessages(conversationId, { limit: PAGE_LIMIT });
        if (disposed) return;
        setLatest(latestLeaderResilienceNotice(page.items ?? []));
      } catch (error) {
        // Older cores or unavailable history: keep the header usable without the pill.
        console.warn('[Team] Leader resilience notices unavailable:', error);
      }
    };
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    const offTurn = ipcBridge.conversation?.turnCompleted?.on((payload: { session_id?: string }) => {
      if (payload?.session_id === conversationId) void load();
    });
    return () => {
      disposed = true;
      clearInterval(timer);
      offTurn?.();
    };
  }, [conversationId]);

  if (!latest) return null;
  const { notice, createdAt } = latest;
  const status = leaderResilienceStatus(notice.kind);
  const title = t(LEADER_RESILIENCE_TITLE_KEYS[notice.kind]);
  const label = t('team.resilience.headerPill', { status: title });
  const time =
    createdAt !== null
      ? new Intl.DateTimeFormat(i18n.language, {
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        }).format(new Date(createdAt))
      : null;

  return (
    <Popover
      trigger='click'
      position='br'
      content={
        <div className='flex flex-col gap-6px w-320px max-w-[calc(100vw-32px)]' data-testid='team-leader-health-panel'>
          <div className='flex items-center justify-between gap-8px text-12px text-t-tertiary'>
            <span>{t('team.resilience.headerTitle')}</span>
            {time && <span data-testid='team-leader-health-time'>{time}</span>}
          </div>
          <LeaderResilienceNoticeCard notice={notice} compact testId='team-leader-health-card' />
        </div>
      }
    >
      <button
        type='button'
        data-testid='team-leader-health-pill'
        data-kind={notice.kind}
        aria-label={label}
        title={label}
        className='min-w-0 shrink max-w-200px flex items-center gap-6px h-24px px-8px rd-12px border border-solid cursor-pointer text-12px'
        style={{
          background: 'var(--wm-surface-raised, var(--color-fill-1))',
          borderColor: 'var(--wm-border-default, var(--color-border-2))',
          color: 'var(--wm-text-secondary, var(--text-secondary))',
        }}
      >
        <StatusGlyph status={status} size={12} label={title} />
        <span className='truncate'>{title}</span>
      </button>
    </Popover>
  );
};

export default TeamLeaderHealthPill;
