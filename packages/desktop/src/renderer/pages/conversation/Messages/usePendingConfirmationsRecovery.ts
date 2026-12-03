/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { ipcBridge } from '@/common';
import {
  transformMessage,
  type IConfirmation,
  type IMessageAcpPermission,
  type IMessageAsk,
  type IMessagePermission,
  type TMessage,
} from '@/common/chat/chatLib';
import type { AcpPermissionOption } from '@/common/types/platform/acpTypes';
import { useEffect } from 'react';
import { useUpdateMessageList } from './hooks';

export const pendingConfirmationMsgId = (confirmationId: string) => `confirmation:${confirmationId}`;

function isAcpKind(kind: unknown): kind is AcpPermissionOption['kind'] {
  return kind === 'allow_once' || kind === 'allow_always' || kind === 'reject_once' || kind === 'reject_always';
}

export function buildPendingConfirmationMessage(
  conversation_id: string,
  confirmation: IConfirmation<unknown>
): IMessagePermission | IMessageAsk | IMessageAcpPermission {
  const id = pendingConfirmationMsgId(confirmation.id);
  const base = { id, msg_id: id, position: 'left' as const, conversation_id, created_at: Date.now() };

  // A pending AskUserQuestion carries its questions[] payload — rebuild the
  // REAL question card (title/multi-question/multiSelect/Other), answered via
  // the ask confirm contract keyed on call_id = request_id. Without this the
  // recovery degraded to a title-less permission card that could only show
  // flattened labels (user report, 2026-08-05).
  if (Array.isArray(confirmation.questions) && confirmation.questions.length > 0) {
    return {
      ...base,
      type: 'ask',
      content: {
        session_id: conversation_id,
        request_id: confirmation.call_id,
        questions: confirmation.questions,
      },
    };
  }
  const rawOptions = Array.isArray(confirmation.options) ? confirmation.options : [];
  if (rawOptions.some((option) => option?.params?.acp_kind !== undefined)) {
    const options = rawOptions.flatMap((option): AcpPermissionOption[] => {
      const kind = option?.params?.acp_kind;
      if (!isAcpKind(kind) || typeof option.value !== 'string' || !option.value) return [];
      return [{ option_id: option.value, name: option.label, kind }];
    });
    return {
      ...base,
      type: 'acp_permission',
      content: {
        session_id: conversation_id,
        tool_call: {
          tool_call_id: confirmation.call_id,
          title: confirmation.title,
          kind: confirmation.command_type,
          raw_input: { description: confirmation.description },
        },
        options,
      },
    };
  }
  return {
    ...base,
    type: 'permission',
    content: confirmation,
  };
}

function permissionCallId(message: TMessage): string | undefined {
  if (message.type === 'permission') return message.content?.call_id;
  if (message.type === 'ask') return message.content?.request_id;
  if (message.type === 'acp_permission') return message.content?.tool_call?.tool_call_id;
  return undefined;
}

export function hasPermissionMessageForCallId(list: TMessage[], callId: string, conversationId?: string): boolean {
  return list.some(
    (message) => (!conversationId || message.conversation_id === conversationId) && permissionCallId(message) === callId
  );
}

export function removePermissionMessage(
  list: TMessage[],
  target: { id?: string; call_id?: string; conversation_id?: string }
): TMessage[] {
  return list.filter((message) => {
    if (target.conversation_id && message.conversation_id !== target.conversation_id) return true;
    const callId = permissionCallId(message);
    if (callId && (target.id === callId || target.call_id === callId)) return false;
    if (message.type === 'permission' && target.id && target.id === message.content?.id) return false;
    return true;
  });
}

export function reconcilePendingConfirmations(
  list: TMessage[],
  conversationId: string,
  confirmations: IConfirmation<unknown>[],
  liveDuringRead: ReadonlySet<string>,
  removedDuringRead: ReadonlySet<string>
): TMessage[] {
  const active = confirmations.filter(
    ({ id, call_id }) => call_id && !removedDuringRead.has(id) && !removedDuringRead.has(call_id)
  );
  const pendingIds = new Set(active.map(({ call_id }) => call_id));
  let next = list.filter((message) => {
    if (message.conversation_id !== conversationId) return true;
    const callId = permissionCallId(message);
    return !callId || pendingIds.has(callId) || liveDuringRead.has(callId);
  });
  if (next.length === list.length) next = list;
  for (const confirmation of active) {
    if (!hasPermissionMessageForCallId(next, confirmation.call_id, conversationId)) {
      next = next.concat(buildPendingConfirmationMessage(conversationId, confirmation));
    }
  }
  return next;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function usePendingConfirmationsRecovery(conversation_id: string) {
  const updateMessageList = useUpdateMessageList();

  useEffect(() => {
    if (!conversation_id) return;
    let currentRead: { live: Set<string>; removed: Set<string> } | undefined;

    const recover = () => {
      const read = { live: new Set<string>(), removed: new Set<string>() };
      currentRead = read;
      void ipcBridge.conversation.confirmation.list
        .invoke({ conversation_id })
        .then((confirmations) => {
          if (currentRead !== read) return;
          currentRead = undefined;
          updateMessageList((list) =>
            reconcilePendingConfirmations(list, conversation_id, confirmations ?? [], read.live, read.removed)
          );
        })
        .catch((error) => {
          if (currentRead !== read) return;
          currentRead = undefined;
          console.warn('[pending-confirmations] failed to recover pending confirmations', {
            conversation_id,
            error: errorMessage(error),
          });
        });
    };

    const offRemove = ipcBridge.conversation.confirmation.remove.on((event) => {
      if (event.conversation_id !== conversation_id) return;
      currentRead?.live.delete(event.id);
      currentRead?.removed.add(event.id);
      updateMessageList((list) => removePermissionMessage(list, { id: event.id, conversation_id }));
    });
    const offStream = ipcBridge.conversation.responseStream.on((event) => {
      if (!currentRead || event.conversation_id !== conversation_id) return;
      let callId: string | undefined;
      if (event.type === 'acp_permission' || event.type === 'permission' || event.type === 'ask') {
        const message = transformMessage(event);
        if (message) {
          callId = permissionCallId(message);
          // Native aionrs can use acp_permission for a generic Confirmation payload.
          if (!callId && message.type === 'acp_permission') {
            callId = (event.data as Partial<IConfirmation> | undefined)?.call_id;
          }
        }
      }
      if (callId && !currentRead.removed.has(callId)) currentRead.live.add(callId);
    });
    const offReconnect = ipcBridge.realtime.reconnected.on(recover);
    // Reconcile again after retained frames have been replayed, so a replayed
    // request cannot leave a card for a tool that is no longer waiting.
    const offReplay = ipcBridge.realtime.resumeComplete.on(recover);
    recover();

    return () => {
      currentRead = undefined;
      offRemove();
      offStream();
      offReconnect();
      offReplay();
    };
  }, [conversation_id, updateMessageList]);
}
