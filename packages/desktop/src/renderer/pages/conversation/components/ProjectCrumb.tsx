/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { FolderClose } from '@icon-park/react';
import React from 'react';
import useSWR from 'swr';
import { ipcBridge } from '@/common';

/**
 * 3.0 V4 header breadcrumb: the project a conversation belongs to. Shares the
 * explorer's SWR key, so it costs no extra request when the explorer is open.
 */
const ProjectCrumb: React.FC<{ projectId: string }> = ({ projectId }) => {
  const { data } = useSWR(`explorer-project/${projectId}`, (key: string) =>
    ipcBridge.project.get.invoke({ project_id: key.slice('explorer-project/'.length) })
  );
  const name = data && data.project_id === projectId ? data.name?.trim() : '';
  if (!name) return null;
  return (
    <span className='min-w-0 flex items-center gap-4px' data-testid='conversation-breadcrumb-project' title={name}>
      <FolderClose theme='outline' size='13' fill='currentColor' className='shrink-0 inline-flex' />
      <span className='truncate'>{name}</span>
    </span>
  );
};

export default ProjectCrumb;
