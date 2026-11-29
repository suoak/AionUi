import { useEffect } from 'react';
import type { NavigateFunction } from 'react-router-dom';
import { useLocation } from 'react-router-dom';
import { useVisibleConversationIds } from '@/renderer/pages/conversation/GroupedHistory/hooks/useVisibleConversationIds';
import { isElectronDesktop } from '@/renderer/utils/platform';
import { isPlatformPrimaryModifier, isPrimaryApplicationShortcut } from '@/renderer/utils/ui/keyboardShortcuts';
import { dispatchWorkspaceToggleEvent } from '@/renderer/utils/workspace/workspaceEvents';
import {
  isTerminalDrawerChord,
  toggleTerminalDrawer,
} from '@/renderer/components/worktree-terminal/terminalDrawerStore';

const isInTerminalDrawer = (target: EventTarget | null): boolean =>
  target instanceof Element && Boolean(target.closest('[data-terminal-drawer]'));

type UseConversationShortcutsParams = {
  navigate: NavigateFunction;
  toggleSider: () => void;
};

const getCycledConversationId = (
  visibleConversationIds: string[],
  activeConversationId: string | null,
  direction: 1 | -1
): string | null => {
  if (visibleConversationIds.length < 2 || !activeConversationId) {
    return null;
  }

  const activeIndex = visibleConversationIds.findIndex((conversation_id) => conversation_id === activeConversationId);
  if (activeIndex === -1) {
    return null;
  }

  const nextIndex = (activeIndex + direction + visibleConversationIds.length) % visibleConversationIds.length;
  return visibleConversationIds[nextIndex] ?? null;
};

const isConversationTabShortcut = (event: KeyboardEvent): boolean => {
  return event.ctrlKey && !event.metaKey && !event.altKey && event.key === 'Tab';
};

const isNewConversationShortcut = (event: KeyboardEvent): boolean => {
  return isPlatformPrimaryModifier(event) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 't';
};

export const useConversationShortcuts = ({ navigate, toggleSider }: UseConversationShortcutsParams): void => {
  const location = useLocation();
  const visibleConversationIds = useVisibleConversationIds();

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) {
        return;
      }

      if (!isElectronDesktop()) {
        return;
      }

      if (isConversationTabShortcut(event)) {
        event.preventDefault();
        const currentConversationId = location.pathname.match(/^\/conversation\/([^/]+)/)?.[1] ?? null;
        const targetConversationId = getCycledConversationId(
          visibleConversationIds,
          currentConversationId,
          event.shiftKey ? -1 : 1
        );

        if (targetConversationId) {
          void navigate(`/conversation/${targetConversationId}`);
        }
        return;
      }

      if (isNewConversationShortcut(event)) {
        event.preventDefault();
        void navigate('/guid');
        return;
      }

      if (isPrimaryApplicationShortcut(event, { key: 'b', targetGuard: 'embedded-editor' })) {
        event.preventDefault();
        toggleSider();
        return;
      }

      // Cmd/Ctrl+E (3.0 V4) and the older Cmd/Ctrl+L both show or hide the right workspace panel.
      if (
        isPrimaryApplicationShortcut(event, { key: 'e', targetGuard: 'embedded-editor' }) ||
        isPrimaryApplicationShortcut(event, { key: 'l', targetGuard: 'embedded-editor' })
      ) {
        const handled = dispatchWorkspaceToggleEvent();
        if (handled) {
          event.preventDefault();
        }
        return;
      }

      // Cmd/Ctrl+J: bottom terminal drawer. Also works while the shell itself has
      // focus (xterm lets this chord through), unlike the editor-guarded chords.
      if (
        isPrimaryApplicationShortcut(event, { key: 'j', targetGuard: 'embedded-editor' }) ||
        (isTerminalDrawerChord(event) && isInTerminalDrawer(event.target))
      ) {
        event.preventDefault();
        toggleTerminalDrawer();
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [location.pathname, navigate, toggleSider, visibleConversationIds]);
};
