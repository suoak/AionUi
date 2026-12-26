/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Preview 模块统一导出
 * Preview module unified exports
 *
 * 这是一个独立的、可复用的文档预览模块
 * This is an independent, reusable document preview module
 *
 * @example
 * ```typescript
 * // 使用Context
 * import { PreviewProvider, usePreviewContext } from '@/renderer/pages/conversation/Preview';
 *
 * // 使用组件
 * import PreviewPanel from '@/renderer/pages/conversation/Preview/components/PreviewPanel/PreviewPanel';
 *
 * // 使用类型
 * import type { PreviewContentType } from '@/renderer/pages/conversation/Preview';
 * ```
 */

// Context
export * from './context';

// Types
export type * from './types';

// Hooks
export * from './hooks';

// Components are intentionally NOT re-exported here. The barrel is imported by the
// app shell and chat surfaces only for `usePreviewContext`; re-exporting the
// viewers/editors would statically pull CodeMirror, diff2html and every previewer
// into the first-paint bundle. Import components from their own modules, or load
// the panel on demand via `./components/PreviewPanel/LazyPreviewPanel`.

// Constants
export * from './constants';

// Utils
export * from './fileUtils';
