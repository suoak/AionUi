/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useSWRConfig } from 'swr';
import { Button, Input, Message, Modal, Tag, Typography } from '@arco-design/web-react';
import { ipcBridge } from '@/common';
import {
  SQUAD_BLUEPRINT_OBJECTIVE_MAX,
  type SquadBlueprint,
  type SquadBlueprintLaunchInput,
} from '@/common/types/agent/squad';
import { useAuth } from '@renderer/hooks/context/AuthContext';
import {
  composeBlueprintObjective,
  isValidBlueprintObjective,
  squadBlueprintReadiness,
  squadErrorKey,
} from './squadModel';

const { Text } = Typography;

type Props = {
  blueprint: SquadBlueprint | null;
  visible: boolean;
  onClose: () => void;
  onLaunched?: () => void;
};

/** Concise one-shot launch modal for an enterprise Squad workflow blueprint. */
const SquadBlueprintLaunchModal: React.FC<Props> = ({ blueprint, visible, onClose, onLaunched }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { mutate: globalMutate } = useSWRConfig();

  const [goal, setGoal] = useState('');
  const [title, setTitle] = useState('');
  const [workspace, setWorkspace] = useState('');
  const [workspaceTouched, setWorkspaceTouched] = useState(false);
  const [notes, setNotes] = useState('');
  const [launching, setLaunching] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setGoal('');
    setTitle('');
    setNotes('');
    setWorkspaceTouched(false);
    let cancelled = false;
    const loadDefaultWorkspace = async () => {
      try {
        const info = await ipcBridge.application?.systemInfo?.invoke?.();
        if (!cancelled && info?.workDir) {
          setWorkspace((prev) => (prev ? prev : info.workDir));
        }
      } catch {
        // Default workspace lookup is best-effort; user can still type or browse.
      }
    };
    void loadDefaultWorkspace();
    return () => {
      cancelled = true;
    };
  }, [visible, blueprint?.id]);

  const browseWorkspace = async () => {
    try {
      const selected = await ipcBridge.dialog?.showOpen?.invoke?.({
        properties: ['openDirectory', 'createDirectory'],
      });
      if (Array.isArray(selected) && selected[0]) {
        setWorkspace(selected[0]);
        setWorkspaceTouched(true);
      }
    } catch {
      // Directory dialog may be unavailable in WebUI environments.
    }
  };

  const composedObjective = composeBlueprintObjective(goal, notes);
  const canSubmit = Boolean(blueprint?.ready) && isValidBlueprintObjective(composedObjective) && !launching;

  const handleLaunch = async () => {
    if (!blueprint || !canSubmit) return;
    setLaunching(true);
    try {
      const trimmedTitle = title.trim();
      const trimmedWorkspace = workspace.trim();
      const input: SquadBlueprintLaunchInput = {
        objective: composedObjective,
        ...(trimmedTitle ? { title: trimmedTitle } : {}),
        ...(trimmedWorkspace ? { workspace: trimmedWorkspace } : {}),
        create_work_item: true,
        seed_starter_tasks: true,
      };
      const result = await ipcBridge.squads.launchBlueprint.invoke({
        id: blueprint.id,
        input,
      });
      const seededCount = result.seeded_tasks.length;
      Message.success(
        result.work_item_id
          ? t('agent.agentCenter.squad.blueprints.launch.launchedWithWorkItem', {
              team: result.team.name,
              tasks: seededCount,
            })
          : t('agent.agentCenter.squad.blueprints.launch.launched', {
              team: result.team.name,
              tasks: seededCount,
            })
      );
      void globalMutate(`teams/${user?.id ?? 'system_default_user'}`);
      void globalMutate((key) => typeof key === 'string' && key.startsWith('teams/'));
      onLaunched?.();
      onClose();
      Promise.resolve(navigate(`/team/${result.team.id}`)).catch(console.error);
    } catch (err) {
      console.error('[SquadBlueprints] Launch failed:', err);
      Message.error(t(squadErrorKey(err)));
    } finally {
      setLaunching(false);
    }
  };

  const readiness = blueprint ? squadBlueprintReadiness(blueprint) : null;

  return (
    <Modal
      visible={visible}
      title={t('agent.agentCenter.squad.blueprints.launch.title', { name: blueprint?.name ?? '' })}
      onCancel={onClose}
      unmountOnExit
      style={{ width: 'min(560px, calc(100vw - 32px))' }}
      footer={
        <div className='flex items-center justify-end gap-8px flex-wrap'>
          <Button onClick={onClose} disabled={launching}>
            {t('common.cancel')}
          </Button>
          <Button
            type='primary'
            loading={launching}
            disabled={!canSubmit}
            onClick={() => void handleLaunch()}
            data-testid='squad-blueprint-launch-submit'
          >
            {t('agent.agentCenter.squad.blueprints.launch.confirm')}
          </Button>
        </div>
      }
    >
      {blueprint ? (
        <div className='flex flex-col gap-12px' data-testid='squad-blueprint-launch-modal'>
          <div className='rounded-6px border border-[var(--color-border-2)] bg-[var(--color-fill-1)] p-10px flex flex-col gap-6px'>
            <div className='flex items-center gap-6px flex-wrap'>
              <Tag size='small'>{t(`agent.agentCenter.squad.blueprints.categories.${blueprint.category}`)}</Tag>
              <Text type='secondary' className='text-12px'>
                {t('agent.agentCenter.squad.blueprints.summaryCounts', {
                  roles: blueprint.roles.length + 1,
                  tasks: blueprint.starter_tasks.length,
                })}
              </Text>
            </div>
            {readiness === 'fallback' ? (
              <Text type='warning' className='text-12px' data-testid='squad-blueprint-launch-fallback-note'>
                {t('agent.agentCenter.squad.blueprints.fallbackDetail')}
              </Text>
            ) : null}
          </div>

          <div>
            <div className='text-13px font-medium mb-4px'>
              {t('agent.agentCenter.squad.blueprints.launch.goalLabel')}
              <span className='text-[rgb(var(--danger-6))] ml-2px'>*</span>
            </div>
            <Input.TextArea
              value={goal}
              onChange={setGoal}
              maxLength={SQUAD_BLUEPRINT_OBJECTIVE_MAX}
              autoSize={{ minRows: 3, maxRows: 6 }}
              placeholder={t('agent.agentCenter.squad.blueprints.launch.goalPlaceholder')}
              data-testid='squad-blueprint-launch-goal'
            />
          </div>

          <div>
            <div className='text-13px font-medium mb-4px'>
              {t('agent.agentCenter.squad.blueprints.launch.runTitleLabel')}
            </div>
            <Input
              value={title}
              onChange={setTitle}
              maxLength={120}
              placeholder={t('agent.agentCenter.squad.blueprints.launch.runTitlePlaceholder', {
                name: blueprint.name,
              })}
              data-testid='squad-blueprint-launch-title'
            />
          </div>

          <div>
            <div className='text-13px font-medium mb-4px'>
              {t('agent.agentCenter.squad.blueprints.launch.workspaceLabel')}
            </div>
            <div className='flex items-center gap-8px'>
              <Input
                value={workspace}
                onChange={(val) => {
                  setWorkspace(val);
                  setWorkspaceTouched(true);
                }}
                placeholder={t('agent.agentCenter.squad.blueprints.launch.workspacePlaceholder')}
                data-testid='squad-blueprint-launch-workspace'
              />
              <Button size='small' onClick={() => void browseWorkspace()} data-testid='squad-blueprint-launch-browse'>
                {t('agent.agentCenter.squad.blueprints.launch.browse')}
              </Button>
            </div>
            {workspace && !workspaceTouched ? (
              <Text type='secondary' className='text-11px mt-2px block'>
                {t('agent.agentCenter.squad.blueprints.launch.workspaceDefaultHint')}
              </Text>
            ) : null}
          </div>

          <div>
            <div className='text-13px font-medium mb-4px'>
              {t('agent.agentCenter.squad.blueprints.launch.notesLabel')}
            </div>
            <Input.TextArea
              value={notes}
              onChange={setNotes}
              maxLength={1000}
              autoSize={{ minRows: 2, maxRows: 4 }}
              placeholder={t('agent.agentCenter.squad.blueprints.launch.notesPlaceholder')}
              data-testid='squad-blueprint-launch-notes'
            />
          </div>

          <Text type='secondary' className='text-12px'>
            {t('agent.agentCenter.squad.blueprints.launch.provisionHint', {
              count: blueprint.starter_tasks.length,
            })}
          </Text>
        </div>
      ) : null}
    </Modal>
  );
};

export default SquadBlueprintLaunchModal;
