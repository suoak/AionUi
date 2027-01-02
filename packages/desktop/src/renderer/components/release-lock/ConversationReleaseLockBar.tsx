/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { ipcBridge } from '@/common';
import type { ReleaseLockSummary } from '@/common/types/releaseLock';
import { useRemoteApprovalRequests } from '@/renderer/pages/tasks/useRemoteApprovalRequests';
import React from 'react';
import useSWR from 'swr';
import ReleaseLockApprovalCard from './ReleaseLockApprovalCard';
import ReleaseLockCapabilityBadge from './ReleaseLockCapabilityBadge';
import { pendingReleaseRequests } from './releaseLockModel';

/**
 * Conversation-level release-lock surface mounted above the sendbox/composer.
 * - Renders interactive approval cards for pending kind === 'release' requests.
 * - When release lock is enabled on an unsupported backend, shows an honest
 *   compact indicator so users are never misled into assuming protection is active.
 * - Degrades silently (renders nothing) on older Cores (<= v0.6.2).
 */
const ConversationReleaseLockBar: React.FC<{
  conversationId: string;
  releaseLock?: ReleaseLockSummary | null;
}> = ({ conversationId, releaseLock }) => {
  const { data: tasks } = useSWR(['taskSession', conversationId], () =>
    ipcBridge.taskSession.list.invoke({ conversation_id: conversationId })
  );
  const taskId = tasks?.[0]?.id;
  const { requests, reload } = useRemoteApprovalRequests(taskId);
  const pending = pendingReleaseRequests(requests);

  const showUnsupportedNotice =
    pending.length === 0 && Boolean(releaseLock?.enabled && releaseLock.capability.support === 'unsupported');

  if (pending.length === 0 && !showUnsupportedNotice) {
    return null;
  }

  return (
    <div className='flex flex-col gap-6px mb-8px min-w-0' data-testid='conversation-release-lock-bar'>
      {pending.map((req) => (
        <ReleaseLockApprovalCard key={req.id} request={req} summary={releaseLock} onDecided={() => reload()} />
      ))}
      {showUnsupportedNotice ? <ReleaseLockCapabilityBadge summary={releaseLock} variant='inline' /> : null}
    </div>
  );
};

export default ConversationReleaseLockBar;
