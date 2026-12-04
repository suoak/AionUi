/**
 * @license
 * Copyright 2026 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import WmIcon from '@/renderer/components/design/WmIcon';
import { NEEDS_YOU_REASON_LABEL, type NeedsYouEntry } from '@/renderer/hooks/system/needsYou/needsYouModel';
import { Button } from '@arco-design/web-react';
import { History, Right } from '@icon-park/react';
import React, { type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

const QUICK_ACCESS_LIMIT = 3;

type RecentConversation = { id: string; name: string; modified_at: number };

/** Select the newest conversations without reordering the shared history snapshot. */
export function selectRecentConversations(conversations: readonly RecentConversation[]): RecentConversation[] {
  const newest: RecentConversation[] = [];
  for (const conversation of conversations) {
    const earlier = newest.findIndex((item) => item.modified_at < conversation.modified_at);
    if (earlier !== -1) newest.splice(earlier, 0, conversation);
    else if (newest.length < QUICK_ACCESS_LIMIT) newest.push(conversation);
    if (newest.length > QUICK_ACCESS_LIMIT) newest.pop();
  }
  return newest;
}

type GuidQuickAccessProps = {
  recent: readonly RecentConversation[];
  needsYou: readonly NeedsYouEntry[];
  onOpen: (path: string) => void;
};

const SECTION_CLASS = 'min-w-0 rd-[var(--wm-radius-card)] border border-solid border-wm-border-subtle p-8px';

const GuidQuickAccess = ({ recent, needsYou, onOpen }: GuidQuickAccessProps) => {
  const { t } = useTranslation();
  if (!recent.length && !needsYou.length) return null;

  const recentLabel = t('common.commandPalette.groups.sessions');
  const needsYouLabel = t('common.commandPalette.groups.needsYou');
  const untitled = t('common.commandPalette.untitled');

  const renderRow = (title: string, path: string, testId: string, detail?: string, icon?: ReactNode) => (
    <Button
      type='text'
      className='w-full min-w-0 h-auto min-h-34px px-8px py-6px text-wm-text-primary'
      onClick={() => onOpen(path)}
      data-testid={testId}
      title={detail ? `${title} · ${detail}` : title}
    >
      <span className='flex w-full min-w-0 items-center gap-8px text-start'>
        {icon}
        <span className='min-w-0 flex-1'>
          <span className='block truncate text-13px'>{title}</span>
          {detail && <span className='block truncate text-12px text-wm-text-secondary'>{detail}</span>}
        </span>
        <WmIcon icon={Right} size={14} className='shrink-0 text-wm-text-tertiary rtl:rotate-180' />
      </span>
    </Button>
  );

  return (
    <div className='mt-16px grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-8px'>
      {needsYou.length > 0 && (
        <section aria-label={needsYouLabel} className={SECTION_CLASS}>
          <h2 className='m-0 px-8px pb-4px text-12px font-medium text-wm-text-secondary'>{needsYouLabel}</h2>
          {needsYou.slice(0, QUICK_ACCESS_LIMIT).map((entry) => (
            <div key={entry.key}>
              {renderRow(
                entry.title.trim() || untitled,
                entry.path,
                'guid-quick-needs-you',
                t(NEEDS_YOU_REASON_LABEL[entry.reason])
              )}
            </div>
          ))}
        </section>
      )}
      {recent.length > 0 && (
        <section aria-label={recentLabel} className={SECTION_CLASS}>
          <h2 className='m-0 px-8px pb-4px text-12px font-medium text-wm-text-secondary'>{recentLabel}</h2>
          {recent.slice(0, QUICK_ACCESS_LIMIT).map(({ id, name }) => (
            <div key={id}>
              {renderRow(
                name.trim() || untitled,
                `/conversation/${encodeURIComponent(id)}`,
                'guid-starter-recent',
                undefined,
                <WmIcon icon={History} size={14} className='shrink-0 text-wm-text-tertiary' />
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
};

export default GuidQuickAccess;
