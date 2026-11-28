/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { ipcBridge } from '@/common';
import { Message, Input, Modal, Typography } from '@arco-design/web-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import KeyHint from '@/renderer/components/design/KeyHint';
import { useConversationContextSafe } from '@/renderer/hooks/context/ConversationContext';
import { useThemeContextSafe } from '@/renderer/hooks/context/ThemeContext';
import { usePreviewLauncher } from '@/renderer/hooks/file/usePreviewLauncher';
import { useExtensionPanelSession } from '@/renderer/hooks/system/ExtensionPanelSessionContext';
import {
  DYNAMIC_GROUPS,
  PALETTE_GROUP_ORDER,
  STATIC_PALETTE_COMMANDS,
  buildCreateCommands,
  buildPaletteSections,
  type CommandGroup,
  type PaletteCommand,
} from './commandRegistry';
import type { DynamicSourceKey } from './dynamicCommands';
import { runPaletteCommand } from './runPaletteCommand';
import { usePaletteDynamicCommands } from './usePaletteDynamicCommands';
import { usePaletteMessageSearch } from './usePaletteMessageSearch';

const { Text } = Typography;

export type CommandPaletteProps = {
  open: boolean;
  onClose: () => void;
  /** Static commands (navigation / agents / settings). */
  commands?: readonly PaletteCommand[];
  /** Load Sessions / Work items / Agents from existing bridges when opened. */
  dynamic?: boolean;
};

const GROUP_LABEL_DEFAULTS: Record<CommandGroup, string> = {
  needsYou: 'Needs you',
  navigation: 'Navigation',
  sessions: 'Sessions',
  workItems: 'Tasks',
  actions: 'Actions',
  files: 'Files',
  agents: 'Agents',
  messages: 'Messages',
  commands: 'Commands',
  settings: 'Settings',
  create: 'Create',
};

const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  commands = STATIC_PALETTE_COMMANDS,
  dynamic = true,
}) => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const conversation = useConversationContextSafe();
  const { launchPreview } = usePreviewLauncher();
  const { openPanel } = useExtensionPanelSession();
  const themeContext = useThemeContextSafe();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const { commands: dynamicCommands, sources } = usePaletteDynamicCommands(open, dynamic, {
    workspace: conversation?.workspace,
  });

  // Static rows carry an i18n key: show the localized title, and keep the English
  // title searchable so typing either language finds the row.
  const localizedCommands = useMemo(
    () =>
      commands.map((cmd) => {
        if (!cmd.titleKey) return cmd;
        const title = t(cmd.titleKey, { defaultValue: cmd.title });
        return title === cmd.title ? cmd : { ...cmd, title, keywords: [...(cmd.keywords ?? []), cmd.title] };
      }),
    [commands, t]
  );
  const messageSearch = usePaletteMessageSearch(open && dynamic, query);
  const createCommands = useMemo(() => buildCreateCommands(query, t), [query, t]);
  const allCommands = useMemo(
    () =>
      dynamic
        ? [...localizedCommands, ...dynamicCommands, ...messageSearch.commands, ...createCommands]
        : [...localizedCommands, ...createCommands],
    [localizedCommands, dynamicCommands, messageSearch.commands, createCommands, dynamic]
  );
  const sections = useMemo(() => buildPaletteSections(allCommands, query), [allCommands, query]);
  const flat = useMemo(() => sections.flatMap((s) => s.commands), [sections]);

  const loadingGroups = useMemo(() => {
    if (!dynamic) return new Set<CommandGroup>();
    const out = new Set<CommandGroup>();
    for (const key of Object.keys(sources) as DynamicSourceKey[]) {
      if (sources[key].status === 'loading') out.add(key);
    }
    if (messageSearch.loading) out.add('messages');
    return out;
  }, [dynamic, sources, messageSearch.loading]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setActiveIndex(0);
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  // Dynamic groups arrive after open: keep the selection in range.
  useEffect(() => {
    setActiveIndex((i) => Math.min(i, Math.max(flat.length - 1, 0)));
  }, [flat.length]);

  useEffect(() => {
    const active = listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    active?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex]);

  const runCommand = (cmd: PaletteCommand) => {
    void runPaletteCommand(cmd, {
      navigate: (path, options) => {
        if (options) void navigate(path, options);
        else void navigate(path);
      },
      toggleTheme: themeContext
        ? () => themeContext.setTheme(themeContext.theme === 'dark' ? 'light' : 'dark')
        : undefined,
      launchPreview,
      invokeCommand: (req) => ipcBridge.extensions.invokeCommand.invoke(req),
      openPanel,
    })
      .then(() => {
        onClose();
      })
      .catch((error: unknown) => {
        console.warn('[command-palette] command failed', error);
        Message.error(t('common.commandPalette.actionFailed', { defaultValue: 'Could not run that command' }));
      });
  };

  const needsYouRows = sections.find((section) => section.group === 'needsYou')?.commands ?? [];

  const onKeyDown = (event: React.KeyboardEvent) => {
    // Empty query: 1–6 open the matching "Needs you" row.
    if (!query && !event.altKey && !event.ctrlKey && !event.metaKey && /^[1-6]$/.test(event.key)) {
      const cmd = needsYouRows[Number(event.key) - 1];
      if (cmd) {
        event.preventDefault();
        runCommand(cmd);
        return;
      }
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, Math.max(flat.length - 1, 0)));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const cmd = flat[activeIndex];
      if (cmd) runCommand(cmd);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
  };

  const groupLabel = (group: CommandGroup) =>
    t(`common.commandPalette.groups.${group}`, { defaultValue: GROUP_LABEL_DEFAULTS[group] });

  const pendingGroupsWithoutRows = PALETTE_GROUP_ORDER.filter(
    (g) => DYNAMIC_GROUPS.has(g) && loadingGroups.has(g) && !sections.some((s) => s.group === g)
  );

  let flatIndex = 0;

  return (
    <Modal
      visible={open}
      onCancel={onClose}
      footer={null}
      closable={false}
      unmountOnExit
      style={{ width: 'min(560px, calc(100vw - 24px))' }}
      className='workmate-command-palette'
      data-testid='command-palette'
    >
      <Input
        ref={inputRef as never}
        value={query}
        onChange={setQuery}
        onKeyDown={onKeyDown}
        placeholder={t('common.commandPalette.placeholder', {
          defaultValue: 'Search sessions, work items, files, agents, commands…',
        })}
        allowClear
        data-testid='command-palette-input'
        autoComplete='off'
      />
      <div ref={listRef} className='mt-12px max-h-360px overflow-auto flex flex-col gap-8px' role='listbox'>
        {flat.length === 0 && pendingGroupsWithoutRows.length === 0 ? (
          <Text type='secondary' data-testid='command-palette-empty'>
            {t('common.commandPalette.empty', { defaultValue: 'No matching commands' })}
          </Text>
        ) : null}
        {sections.map((section) => (
          <div
            key={section.group}
            role='group'
            aria-label={groupLabel(section.group)}
            data-testid={`command-palette-group-${section.group}`}
            className='flex flex-col gap-2px'
          >
            <Text type='secondary' className='px-12px text-11px uppercase tracking-wide'>
              {groupLabel(section.group)}
            </Text>
            {section.commands.map((cmd) => {
              const index = flatIndex++;
              const subtitle = cmd.subtitleKey ? t(cmd.subtitleKey, { defaultValue: '' }) : (cmd.subtitle ?? '');
              return (
                <button
                  key={cmd.id}
                  type='button'
                  role='option'
                  aria-selected={index === activeIndex}
                  data-testid={`command-palette-item-${cmd.id}`}
                  className={`text-start px-12px py-8px rounded-6px border-0 cursor-pointer ${
                    index === activeIndex ? 'bg-[var(--color-fill-2)]' : 'bg-transparent'
                  }`}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => runCommand(cmd)}
                >
                  <div className='flex items-center gap-8px'>
                    <span className='min-w-0 flex-1 font-medium text-13px truncate'>
                      {cmd.title || t('common.commandPalette.untitled', { defaultValue: 'Untitled' })}
                    </span>
                    {section.group === 'needsYou' && !query ? (
                      <KeyHint keys={[String(section.commands.indexOf(cmd) + 1)]} className='shrink-0' />
                    ) : null}
                  </div>
                  {/* Secondary line only when it says something; never a raw route. */}
                  {subtitle && (
                    <Text type='secondary' className='text-12px truncate'>
                      {subtitle}
                    </Text>
                  )}
                </button>
              );
            })}
          </div>
        ))}
        {pendingGroupsWithoutRows.map((group) => (
          <div key={group} data-testid={`command-palette-loading-${group}`} className='px-12px'>
            <Text type='secondary' className='text-12px'>
              {groupLabel(group)} · {t('common.commandPalette.loading', { defaultValue: 'Loading…' })}
            </Text>
          </div>
        ))}
      </div>
    </Modal>
  );
};

export default CommandPalette;
