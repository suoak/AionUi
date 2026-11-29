/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { Badge, Button, Tooltip } from '@arco-design/web-react';
import type { Icon } from '@icon-park/react/es/runtime';
import React from 'react';
import WmIcon from './WmIcon';

export type RailItem = {
  key: string;
  icon: Icon;
  label: string;
  /** Count badge (0 hides it). */
  badge?: number;
  /** Overrides the default `wm-rail-item-<key>` test id. */
  testId?: string;
};

export type RailNavProps = {
  items: RailItem[];
  /** Highlighted item, or null when none is shown as open. */
  activeKey: string | null;
  /** Raw click; the host decides whether that opens, switches or collapses. */
  onSelect: (key: string) => void;
  label?: string;
  className?: string;
  /** Pinned to the bottom of the strip (e.g. a toggle that is not a panel). */
  footer?: React.ReactNode;
};

/** The vertical icon strip on its own, for hosts that keep their panels mounted. */
export const RailNav: React.FC<RailNavProps> = ({ items, activeKey, onSelect, label, className, footer }) => (
  <nav
    role='tablist'
    aria-orientation='vertical'
    aria-label={label}
    className={[
      'flex flex-col items-center gap-4px w-40px py-8px bg-wm-panel border-0 border-solid border-s border-wm-border-subtle',
      className,
    ]
      .filter(Boolean)
      .join(' ')}
  >
    {items.map((item) => {
      const active = item.key === activeKey;
      return (
        <Tooltip key={item.key} content={item.label} position='left' mini>
          <Badge count={item.badge ?? 0} dot={false} maxCount={99} offset={[-2, 2]}>
            <Button
              type='text'
              size='small'
              role='tab'
              aria-selected={active}
              aria-label={item.label}
              data-testid={item.testId ?? `wm-rail-item-${item.key}`}
              onClick={() => onSelect(item.key)}
              className={active ? '!bg-wm-accent-subtle !text-wm-accent' : '!text-t-secondary'}
              icon={<WmIcon icon={item.icon} />}
            />
          </Badge>
        </Tooltip>
      );
    })}
    {footer ? <div className='mt-auto flex flex-col items-center gap-4px'>{footer}</div> : null}
  </nav>
);

export type RailPanelProps = {
  items: RailItem[];
  /** The open panel, or null when collapsed to the rail. */
  activeKey: string | null;
  /** Clicking the active item collapses the panel (null). */
  onChange: (key: string | null) => void;
  /** Panel content for `activeKey`. */
  children?: React.ReactNode;
  /** Panel width in px when open. */
  width?: number;
  className?: string;
};

/**
 * Right-hand icon rail with one collapsible panel (files, diff, preview, terminal…).
 * Uses logical borders so it mirrors correctly in RTL locales.
 */
const RailPanel: React.FC<RailPanelProps> = ({ items, activeKey, onChange, children, width = 320, className }) => {
  const open = activeKey !== null && items.some((item) => item.key === activeKey);
  return (
    <aside data-testid='wm-rail-panel' className={['flex h-full min-h-0', className].filter(Boolean).join(' ')}>
      {open && (
        <section
          data-testid='wm-rail-panel-content'
          className='h-full min-h-0 overflow-hidden bg-wm-panel border-0 border-solid border-s border-wm-border-subtle'
          style={{ width }}
        >
          {children}
        </section>
      )}
      <RailNav items={items} activeKey={activeKey} onSelect={(key) => onChange(key === activeKey ? null : key)} />
    </aside>
  );
};

export default RailPanel;
