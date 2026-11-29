/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { Button, Dropdown, Menu, Tooltip } from '@arco-design/web-react';
import { More } from '@icon-park/react';
import classNames from 'classnames';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * 3.0 V4: the conversation header keeps at most three controls (task pill,
 * model, `⋯`). Secondary actions — review, contract, trajectory, tools,
 * schedule, runtime restart — register here and show up in the `⋯` menu;
 * each component still owns its own drawer / dialog.
 */
export type HeaderMenuItem = {
  key: string;
  label: string;
  icon?: React.ReactNode;
  /** Lower first. Items at 90+ are shown after a divider (runtime actions). */
  order: number;
  disabled?: boolean;
  /** Status dot after the label. */
  tone?: 'success' | 'warning' | 'danger';
  testId?: string;
  onSelect: () => void;
};

type Registry = { register: (item: HeaderMenuItem) => () => void };

const HeaderMenuContext = createContext<Registry | null>(null);
const HeaderMenuItemsContext = createContext<HeaderMenuItem[]>([]);

/** True inside a conversation header that has a `⋯` menu. */
export const useInHeaderMenu = (): boolean => useContext(HeaderMenuContext) !== null;

/** Register (or update) one `⋯` item while mounted; `null` removes it. No-op outside a header. */
export function useHeaderMenuItem(item: HeaderMenuItem | null): void {
  const registry = useContext(HeaderMenuContext);
  const latest = useRef(item);
  latest.current = item;
  const present = item !== null;
  const { key, label, order, disabled, tone, testId } = item ?? ({} as Partial<HeaderMenuItem>);
  useEffect(() => {
    if (!registry || !present || !key) return;
    return registry.register({
      key,
      label: label ?? '',
      order: order ?? 50,
      disabled,
      tone,
      testId,
      icon: latest.current?.icon,
      onSelect: () => latest.current?.onSelect(),
    });
  }, [registry, present, key, label, order, disabled, tone, testId]);
}

export const HeaderMenuProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<Map<string, HeaderMenuItem>>(() => new Map());
  const register = useCallback((item: HeaderMenuItem) => {
    setItems((prev) => new Map(prev).set(item.key, item));
    return () =>
      setItems((prev) => {
        if (prev.get(item.key) !== item) return prev;
        const next = new Map(prev);
        next.delete(item.key);
        return next;
      });
  }, []);
  const registry = useMemo(() => ({ register }), [register]);
  const sorted = useMemo(() => [...items.values()].toSorted((a, b) => a.order - b.order), [items]);
  return (
    <HeaderMenuContext.Provider value={registry}>
      <HeaderMenuItemsContext.Provider value={sorted}>{children}</HeaderMenuItemsContext.Provider>
    </HeaderMenuContext.Provider>
  );
};

const TONE_CLASS: Record<NonNullable<HeaderMenuItem['tone']>, string> = {
  success: 'bg-[rgb(var(--success-6))]',
  warning: 'bg-[rgb(var(--warning-6))]',
  danger: 'bg-[rgb(var(--danger-6))]',
};

/** The `⋯` button; renders nothing when no item is registered. */
export const HeaderMenuButton: React.FC = () => {
  const { t } = useTranslation();
  const items = useContext(HeaderMenuItemsContext);
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  const label = t('conversation.header.more');
  const primary = items.filter((item) => item.order < 90);
  const runtime = items.filter((item) => item.order >= 90);
  const renderItem = (item: HeaderMenuItem) => (
    <Menu.Item key={item.key} disabled={item.disabled} data-testid={item.testId}>
      <span className='flex items-center gap-8px min-w-0'>
        {item.icon ? <span className='shrink-0 inline-flex text-t-secondary'>{item.icon}</span> : null}
        <span className='truncate'>{item.label}</span>
        {item.tone ? (
          <span aria-hidden className={classNames('shrink-0 w-6px h-6px rd-full', TONE_CLASS[item.tone])} />
        ) : null}
      </span>
    </Menu.Item>
  );
  const droplist = (
    <Menu
      className='min-w-200px max-w-280px'
      onClickMenuItem={(key) => {
        setOpen(false);
        items.find((item) => item.key === key)?.onSelect();
      }}
    >
      {primary.map(renderItem)}
      {primary.length > 0 && runtime.length > 0 ? (
        <div role='separator' className='my-4px mx-8px h-1px bg-[var(--color-border-2)]' />
      ) : null}
      {runtime.map(renderItem)}
    </Menu>
  );
  return (
    <Dropdown droplist={droplist} trigger='click' position='br' popupVisible={open} onVisibleChange={setOpen}>
      <span className='inline-flex'>
        <Tooltip content={label} disabled={open} mini>
          <Button
            type='text'
            size='mini'
            className='!w-28px !h-28px !p-0 shrink-0'
            aria-label={label}
            aria-haspopup='menu'
            data-testid='conversation-header-more'
            icon={<More theme='outline' size='16' fill='currentColor' />}
          />
        </Tooltip>
      </span>
    </Dropdown>
  );
};
