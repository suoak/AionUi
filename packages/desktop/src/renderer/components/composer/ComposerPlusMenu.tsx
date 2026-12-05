/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { Button, Dropdown, Menu, Message } from '@arco-design/web-react';
import { Command, FolderOpen, MagicHat, Paperclip, Plus, Shield, Upload } from '@icon-park/react';
import React, { useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import type { IConversationMcpStatus } from '@/common/config/storage';
import WmIcon from '@/renderer/components/design/WmIcon';
import { FileService, type FileMetadata } from '@/renderer/services/FileService';
import { isElectronDesktop } from '@/renderer/utils/platform';

type Props = {
  conversationId: string;
  /** Pick files on the machine the agent runs on (native dialog / server browser). */
  onAddHostFiles: () => void;
  /** Files uploaded from this device (WebUI). */
  onUploaded: (files: FileMetadata[]) => void;
  skills: string[];
  onUseSkill: (name: string) => void;
  /** Present only when the agent reports slash commands. */
  onOpenCommands?: () => void;
  mcpStatuses: IConversationMcpStatus[];
};

const Item: React.FC<{ icon: React.ComponentProps<typeof WmIcon>['icon']; label: string }> = ({ icon, label }) => (
  <span className='flex items-center gap-8px min-w-0'>
    <WmIcon icon={icon} size={14} />
    <span className='truncate'>{label}</span>
  </span>
);

/**
 * The composer's `+`: the attachment and context entries the send boxes already
 * offered (files, device upload, skills, slash commands, MCP status) in one menu.
 */
const ComposerPlusMenu: React.FC<Props> = ({
  conversationId,
  onAddHostFiles,
  onUploaded,
  skills,
  onUseSkill,
  onOpenCommands,
  mcpStatuses,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const isDesktop = isElectronDesktop();

  const handleDeviceFiles = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const list = event.target.files;
      if (!list || list.length === 0) return;
      try {
        const processed = await FileService.processDroppedFiles(list, conversationId);
        if (processed.length > 0) onUploaded(processed);
      } catch {
        Message.error(t('common.fileAttach.failed'));
      } finally {
        event.target.value = '';
      }
    },
    [conversationId, onUploaded, t]
  );

  const onClickMenuItem = (key: string) => {
    if (key === 'files') onAddHostFiles();
    else if (key === 'device') inputRef.current?.click();
    else if (key === 'commands') onOpenCommands?.();
    else if (key === 'mcp-settings') void navigate('/settings/tools');
    else if (key.startsWith('skill:')) onUseSkill(key.slice('skill:'.length));
  };

  const droplist = (
    <Menu onClickMenuItem={onClickMenuItem} data-testid='composer-plus-menu' className='min-w-200px'>
      <Menu.Item key='files' data-testid='composer-plus-files'>
        <Item icon={isDesktop ? Paperclip : FolderOpen} label={t('common.fileAttach.addFiles')} />
      </Menu.Item>
      {!isDesktop ? (
        <Menu.Item key='device' data-testid='composer-plus-device'>
          <Item icon={Upload} label={t('common.fileAttach.myDevice')} />
        </Menu.Item>
      ) : null}
      {onOpenCommands ? (
        <Menu.Item key='commands' data-testid='composer-plus-commands'>
          <Item icon={Command} label={t('conversation.composer.commands')} />
        </Menu.Item>
      ) : null}
      {skills.length > 0 ? (
        <Menu.SubMenu
          key='skills'
          title={<Item icon={MagicHat} label={`${t('common.selectedSkills')} · ${skills.length}`} />}
          data-testid='composer-plus-skills'
        >
          {skills.map((name) => (
            <Menu.Item key={`skill:${name}`}>/{name}</Menu.Item>
          ))}
        </Menu.SubMenu>
      ) : null}
      {mcpStatuses.length > 0 ? (
        <Menu.SubMenu
          key='mcp'
          title={<Item icon={Shield} label={`${t('conversation.mcp.selected')} · ${mcpStatuses.length}`} />}
          data-testid='composer-plus-mcp'
        >
          {mcpStatuses.map((item) => (
            <Menu.Item key={`mcp:${item.id}`} disabled>
              <span className='flex items-center justify-between gap-8px'>
                <span className='truncate'>{item.name}</span>
                <span className='text-12px text-t-secondary'>
                  {t(`conversation.mcp.status.${item.status}` as const)}
                </span>
              </span>
            </Menu.Item>
          ))}
          <Menu.Item key='mcp-settings'>{t('conversation.mcp.openSettings')}</Menu.Item>
        </Menu.SubMenu>
      ) : null}
    </Menu>
  );

  return (
    <>
      <Dropdown droplist={droplist} trigger='click' position='tl'>
        <Button
          shape='circle'
          type='secondary'
          size='small'
          aria-label={t('conversation.composer.plus')}
          data-testid='composer-plus'
          icon={<WmIcon icon={Plus} size={14} />}
        />
      </Dropdown>
      {!isDesktop ? (
        <input
          ref={inputRef}
          type='file'
          multiple
          hidden
          data-testid='composer-device-input'
          onChange={(event) => void handleDeviceFiles(event)}
        />
      ) : null}
    </>
  );
};

export default ComposerPlusMenu;
