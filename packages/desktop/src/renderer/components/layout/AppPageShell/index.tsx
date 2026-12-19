/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Shared page chrome for primary app surfaces (Agents, Automations siblings,
 * Skills evolution, etc.). Matches Settings / Tasks padding and type scale so
 * every remaining screen shares one header, spacing, and content width rhythm.
 */

import classNames from 'classnames';
import React from 'react';
import { useLayoutContext } from '@/renderer/hooks/context/LayoutContext';

export type AppPageShellProps = {
  children: React.ReactNode;
  /** Extra classes on the outer scroll/fill container. */
  className?: string;
  /** Extra classes on the inner content column. */
  contentClassName?: string;
  /** Cap content width (settings-like). Default uncapped full width like Tasks. */
  maxWidthClassName?: string;
  /** When false, omit vertical padding on the outer shell (header owns spacing). */
  padded?: boolean;
  'data-testid'?: string;
};

const AppPageShell: React.FC<AppPageShellProps> = ({
  children,
  className,
  contentClassName,
  maxWidthClassName,
  padded = true,
  'data-testid': testId,
}) => {
  const layout = useLayoutContext();
  const isMobile = layout?.isMobile ?? false;

  return (
    <div
      data-testid={testId}
      className={classNames('w-full h-full min-h-0 box-border bg-1 flex flex-col overflow-hidden', className)}
    >
      <div
        className={classNames(
          'flex-1 min-h-0 overflow-y-auto overflow-x-hidden',
          padded && (isMobile ? 'px-16px py-14px' : 'px-12px py-14px md:px-40px md:py-32px'),
          contentClassName
        )}
      >
        <div className={classNames('mx-auto w-full', maxWidthClassName)}>{children}</div>
      </div>
    </div>
  );
};

export default AppPageShell;
