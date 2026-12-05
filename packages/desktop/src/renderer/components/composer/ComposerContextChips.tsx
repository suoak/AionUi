/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { Tooltip } from '@arco-design/web-react';
import { BranchOne, Computer, FolderClose, Server } from '@icon-park/react';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import useSWR from 'swr';

import { ipcBridge } from '@/common';
import type { WorktreeInfo } from '@/common/types/worktree';
import WmIcon from '@/renderer/components/design/WmIcon';
import { useHostSignal } from '@/renderer/components/layout/StatusBar/useStatusBarSignals';
import { conversationWorktreeId, repoDisplayName } from '@/renderer/pages/conversation/fanout/worktreeModel';

const ChipText: React.FC<{
  icon: React.ComponentProps<typeof WmIcon>['icon'];
  label: string;
  title: string;
  testId: string;
}> = ({ icon, label, title, testId }) => (
  <Tooltip content={title} position='top' mini>
    <span
      className='inline-flex items-center gap-4px min-w-0 max-w-200px text-12px text-t-secondary'
      data-testid={testId}
    >
      <WmIcon icon={icon} size={12} />
      <span className='truncate'>{label}</span>
    </span>
  </Tooltip>
);

/**
 * Below the box: where this conversation runs — its folder, the managed working
 * copy (branch) when it has one, and the Host. Read-only: these are fixed once
 * the conversation exists.
 */
const ComposerContextChips: React.FC<{ conversationId: string }> = ({ conversationId }) => {
  const { t } = useTranslation();
  const { data: conversation } = useSWR(conversationId ? `conversation/${conversationId}` : null, () =>
    ipcBridge.conversation.get.invoke({ id: conversationId })
  );
  const extra = conversation?.extra as { workspace?: string; is_temporary_workspace?: boolean } | undefined;
  const worktreeId = conversationWorktreeId(conversation?.extra);
  const [worktree, setWorktree] = useState<WorktreeInfo | null>(null);
  const host = useHostSignal();

  useEffect(() => {
    setWorktree(null);
    if (!worktreeId) return undefined;
    let cancelled = false;
    const load = () =>
      ipcBridge.worktree.get
        .invoke({ id: worktreeId })
        .then((info) => {
          if (!cancelled) setWorktree(info);
        })
        .catch((): void => {});
    void load();
    const off = ipcBridge.worktree.changed.on((event) => {
      if (event.worktree_id === worktreeId) void load();
    });
    return () => {
      cancelled = true;
      off();
    };
  }, [worktreeId]);

  const folder = extra?.workspace && !extra.is_temporary_workspace ? extra.workspace : null;
  const folderPath = worktree?.source_repo_path ?? folder;
  if (!folderPath && !worktree && !host) return null;

  return (
    <div
      className='flex flex-wrap items-center gap-x-12px gap-y-2px px-12px pt-6px min-w-0'
      data-testid='composer-context-chips'
    >
      {folderPath ? (
        <ChipText
          icon={FolderClose}
          label={repoDisplayName(folderPath)}
          title={folderPath}
          testId='composer-chip-folder'
        />
      ) : null}
      {worktree ? (
        <ChipText
          icon={BranchOne}
          label={`${worktree.branch} · ${t('conversation.composer.chips.worktree')}`}
          title={worktree.path}
          testId='composer-chip-worktree'
        />
      ) : null}
      {host ? (
        <ChipText
          icon={host.mode === 'remote' ? Server : Computer}
          label={host.mode === 'remote' ? host.host : t('conversation.composer.chips.local')}
          title={host.mode === 'remote' ? host.host : t('conversation.composer.chips.local')}
          testId='composer-chip-host'
        />
      ) : null}
    </div>
  );
};

/** A folder chip on its own (new-task box: the repository the task will run in). */
export const ComposerFolderChip: React.FC<{ path: string }> = ({ path }) => (
  <ChipText icon={FolderClose} label={repoDisplayName(path)} title={path} testId='composer-chip-folder' />
);

/** The Host on its own, for boxes that start a new conversation (home). Hidden in WebUI. */
export const ComposerHostChip: React.FC = () => {
  const { t } = useTranslation();
  const host = useHostSignal();
  if (!host) return null;
  const label = host.mode === 'remote' ? host.host : t('conversation.composer.chips.local');
  return (
    <ChipText
      icon={host.mode === 'remote' ? Server : Computer}
      label={label}
      title={label}
      testId='composer-chip-host'
    />
  );
};

export default ComposerContextChips;
