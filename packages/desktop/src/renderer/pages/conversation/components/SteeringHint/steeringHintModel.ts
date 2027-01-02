/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ConversationSteeringCapabilities } from '@/common/types/agent/taskSession';

/** Runtime input modes Core reports, in the order the hint lists them. */
export type SteeringMode = 'steer' | 'queue' | 'interrupt';

export const STEERING_MODE_LABEL: Record<SteeringMode, string> = {
  steer: 'conversation.steeringHint.steer',
  queue: 'conversation.steeringHint.queue',
  interrupt: 'conversation.steeringHint.interrupt',
};

/**
 * Modes Core (#342) says this backend really supports while a turn runs.
 * `null`/absent (older Core, legacy snapshot) or malformed → `[]`, so the hint stays silent.
 */
export const steeringModes = (capabilities: unknown): SteeringMode[] => {
  if (typeof capabilities !== 'object' || capabilities === null) return [];
  const steering = (capabilities as { steering?: unknown }).steering;
  if (typeof steering !== 'object' || steering === null) return [];
  const flags = steering as Partial<Record<keyof ConversationSteeringCapabilities, unknown>>;
  const modes: SteeringMode[] = [];
  if (flags.steer_while_running === true) modes.push('steer');
  if (flags.queue_while_running === true) modes.push('queue');
  if (flags.interrupt_then_send === true) modes.push('interrupt');
  return modes;
};
