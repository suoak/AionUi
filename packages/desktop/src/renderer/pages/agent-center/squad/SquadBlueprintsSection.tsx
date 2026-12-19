/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import useSWR from 'swr';
import { Button, Drawer, Message, Tag, Tooltip, Typography } from '@arco-design/web-react';
import { ipcBridge } from '@/common';
import type { SquadBlueprint, SquadBlueprintCategory } from '@/common/types/agent/squad';
import SquadBlueprintLaunchModal from './SquadBlueprintLaunchModal';
import {
  isSquadBlueprintsUnavailable,
  resolveAssistantLabel,
  squadBlueprintReadiness,
  squadErrorKey,
} from './squadModel';

const { Title, Text } = Typography;

export const SQUAD_BLUEPRINTS_SWR_KEY = 'squads.blueprints.list';

const CATEGORIES: Array<'all' | SquadBlueprintCategory> = ['all', 'engineering', 'quality', 'operations', 'release'];

type Props = {
  assistants?: Array<{ id: string; name: string }>;
  onTemplateCreated: () => void;
};

/** Enterprise Squad workflow blueprints gallery wired to Core /api/squads/blueprints*. */
const SquadBlueprintsSection: React.FC<Props> = ({ assistants, onTemplateCreated }) => {
  const { t } = useTranslation();
  const {
    data: blueprints,
    error,
    isLoading,
    mutate,
  } = useSWR(SQUAD_BLUEPRINTS_SWR_KEY, () => ipcBridge.squads.listBlueprints.invoke(), {
    shouldRetryOnError: false,
  });

  const [category, setCategory] = useState<'all' | SquadBlueprintCategory>('all');
  const [launchingBlueprint, setLaunchingBlueprint] = useState<SquadBlueprint | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);

  const {
    data: detailBlueprint,
    isLoading: detailLoading,
    error: detailError,
  } = useSWR(
    detailId ? ['squads.blueprints.detail', detailId] : null,
    ([, id]) => ipcBridge.squads.getBlueprint.invoke({ id }),
    { shouldRetryOnError: false }
  );

  const assistantNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of assistants ?? []) {
      map.set(a.id, a.name);
    }
    return map;
  }, [assistants]);

  const filteredBlueprints = useMemo(() => {
    if (!blueprints) return [];
    if (category === 'all') return blueprints;
    return blueprints.filter((bp) => bp.category === category);
  }, [blueprints, category]);

  const unavailable = error ? isSquadBlueprintsUnavailable(error) : false;

  const saveAsTemplate = async (blueprint: SquadBlueprint) => {
    if (!blueprint.ready || savingId) return;
    setSavingId(blueprint.id);
    try {
      const created = await ipcBridge.squads.createFromBlueprint.invoke({ id: blueprint.id });
      Message.success(t('agent.agentCenter.squad.blueprints.savedAsTemplate', { name: created.name }));
      onTemplateCreated();
    } catch (err) {
      console.error('[SquadBlueprints] Save as template failed:', err);
      Message.error(t(squadErrorKey(err)));
    } finally {
      setSavingId(null);
    }
  };

  const renderReadinessBadge = (blueprint: SquadBlueprint) => {
    const readiness = squadBlueprintReadiness(blueprint);
    if (readiness === 'ready') {
      return (
        <Tag size='small' color='green' data-testid='squad-blueprint-readiness'>
          {t('agent.agentCenter.squad.blueprints.readiness.ready')}
        </Tag>
      );
    }
    if (readiness === 'fallback') {
      return (
        <Tooltip content={t('agent.agentCenter.squad.blueprints.fallbackDetail')}>
          <Tag size='small' color='gold' data-testid='squad-blueprint-readiness'>
            {t('agent.agentCenter.squad.blueprints.readiness.fallback')}
          </Tag>
        </Tooltip>
      );
    }
    return (
      <Tag size='small' color='red' data-testid='squad-blueprint-readiness'>
        {t('agent.agentCenter.squad.blueprints.readiness.missing', { count: blueprint.missing_assistants })}
      </Tag>
    );
  };

  const activeDetail = detailBlueprint ?? blueprints?.find((bp) => bp.id === detailId) ?? null;

  return (
    <section className='mb-24px' data-testid='squad-blueprints-section'>
      <div className='flex items-start justify-between gap-12px flex-wrap mb-12px'>
        <div className='min-w-0'>
          <Title heading={5} className='!mb-2px'>
            {t('agent.agentCenter.squad.blueprints.title')}
          </Title>
          <Text type='secondary' className='text-12px'>
            {t('agent.agentCenter.squad.blueprints.description')}
          </Text>
        </div>

        {!isLoading && !error && (blueprints?.length ?? 0) > 0 ? (
          <div className='flex items-center gap-6px flex-wrap' data-testid='squad-blueprints-filters'>
            {CATEGORIES.map((cat) => (
              <Button
                key={cat}
                size='mini'
                type={category === cat ? 'primary' : 'secondary'}
                onClick={() => setCategory(cat)}
                data-testid={`squad-blueprint-filter-${cat}`}
              >
                {t(`agent.agentCenter.squad.blueprints.categories.${cat}`)}
              </Button>
            ))}
          </div>
        ) : null}
      </div>

      {isLoading ? (
        <Text type='secondary' className='text-13px'>
          {t('agent.agentCenter.squad.blueprints.loading')}
        </Text>
      ) : null}

      {unavailable ? (
        <div
          className='rounded-8px border border-[var(--color-border-2)] bg-[var(--color-fill-1)] p-16px'
          data-testid='squad-blueprints-unavailable'
        >
          <div className='text-13px font-medium text-[var(--color-text-1)]'>
            {t('agent.agentCenter.squad.blueprints.unavailableTitle')}
          </div>
          <Text type='secondary' className='text-12px mt-4px block'>
            {t('agent.agentCenter.squad.blueprints.unavailableDescription')}
          </Text>
        </div>
      ) : null}

      {error && !unavailable ? (
        <div
          className='flex items-center justify-between gap-12px rounded-8px border border-[var(--color-danger-light-3)] p-12px'
          data-testid='squad-blueprints-error'
        >
          <Text type='error'>{t(squadErrorKey(error))}</Text>
          <Button size='small' onClick={() => void mutate()}>
            {t('agent.agentCenter.squad.retry')}
          </Button>
        </div>
      ) : null}

      {!isLoading && !error && filteredBlueprints.length === 0 ? (
        <Text type='secondary' className='text-13px' data-testid='squad-blueprints-empty'>
          {t('agent.agentCenter.squad.blueprints.empty')}
        </Text>
      ) : null}

      {!isLoading && !error && filteredBlueprints.length > 0 ? (
        <div className='grid grid-cols-1 md:grid-cols-2 gap-12px'>
          {filteredBlueprints.map((blueprint) => {
            const leaderName = resolveAssistantLabel(blueprint.suggested_leader_assistant_id, assistantNames);
            const previewTasks = blueprint.starter_tasks.slice(0, 3);
            const extraTasks = blueprint.starter_tasks.length - previewTasks.length;

            return (
              <div
                key={blueprint.id}
                className='rounded-8px border border-[var(--color-border-2)] bg-[var(--color-bg-2)] p-16px flex flex-col justify-between gap-12px min-w-0'
                data-testid='squad-blueprint-card'
              >
                <div className='flex flex-col gap-10px min-w-0'>
                  <div className='flex items-start justify-between gap-8px flex-wrap'>
                    <div className='min-w-0 flex-1'>
                      <div className='font-medium text-14px text-[var(--color-text-1)] truncate'>{blueprint.name}</div>
                    </div>
                    <div className='flex items-center gap-6px shrink-0 flex-wrap'>
                      <Tag size='small'>{t(`agent.agentCenter.squad.blueprints.categories.${blueprint.category}`)}</Tag>
                      {renderReadinessBadge(blueprint)}
                    </div>
                  </div>

                  <div className='text-12px text-[var(--color-text-2)] line-clamp-2'>{blueprint.description}</div>

                  {/* Role roster preview */}
                  <div
                    className='rounded-6px bg-[var(--color-fill-1)] p-8px flex flex-col gap-4px'
                    data-testid='squad-blueprint-roles'
                  >
                    <div className='text-11px font-medium text-[var(--color-text-3)] uppercase tracking-wide'>
                      {t('agent.agentCenter.squad.blueprints.rolesHeading', {
                        count: blueprint.roles.length + 1,
                      })}
                    </div>
                    <div className='flex flex-wrap gap-6px'>
                      <span className='inline-flex items-center gap-4px text-12px rounded-4px border border-[var(--color-border-2)] bg-[var(--color-bg-2)] px-6px py-2px'>
                        <span className='font-medium'>{t('agent.agentCenter.squad.blueprints.leaderRole')}</span>
                        <span className='text-[var(--color-text-3)]'>·</span>
                        <span className={leaderName ? 'text-[var(--color-text-2)]' : 'text-[rgb(var(--danger-6))]'}>
                          {leaderName ?? t('agent.agentCenter.squad.blueprints.unassigned')}
                        </span>
                      </span>
                      {blueprint.roles.map((role) => {
                        const matchedName = resolveAssistantLabel(role.suggested_assistant_id, assistantNames);
                        return (
                          <span
                            key={role.role_title}
                            className='inline-flex items-center gap-4px text-12px rounded-4px border border-[var(--color-border-2)] bg-[var(--color-bg-2)] px-6px py-2px'
                          >
                            <span className='font-medium'>{role.role_title}</span>
                            {role.max_parallel > 1 ? (
                              <span className='text-11px text-[var(--color-text-3)]'>×{role.max_parallel}</span>
                            ) : null}
                            <span className='text-[var(--color-text-3)]'>·</span>
                            <span
                              className={matchedName ? 'text-[var(--color-text-2)]' : 'text-[rgb(var(--danger-6))]'}
                            >
                              {matchedName ?? t('agent.agentCenter.squad.blueprints.unassigned')}
                            </span>
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  {/* Starter task DAG preview */}
                  {blueprint.starter_tasks.length > 0 ? (
                    <div className='flex flex-col gap-4px' data-testid='squad-blueprint-tasks'>
                      <div className='text-11px font-medium text-[var(--color-text-3)] uppercase tracking-wide'>
                        {t('agent.agentCenter.squad.blueprints.tasksHeading', {
                          count: blueprint.starter_tasks.length,
                        })}
                      </div>
                      <ol className='m-0 pl-0 list-none flex flex-col gap-4px'>
                        {previewTasks.map((task, idx) => (
                          <li
                            key={`${idx}-${task.subject}`}
                            className='flex items-baseline justify-between gap-8px text-12px min-w-0'
                          >
                            <span className='truncate text-[var(--color-text-1)]'>
                              <span className='text-[var(--color-text-3)] mr-4px'>#{idx + 1}</span>
                              {task.subject}
                            </span>
                            <span className='shrink-0 text-11px text-[var(--color-text-3)]'>
                              {task.owner_role}
                              {task.depends_on.length > 0
                                ? ` · ← ${task.depends_on.map((d) => `#${d + 1}`).join(', ')}`
                                : ''}
                            </span>
                          </li>
                        ))}
                      </ol>
                      {extraTasks > 0 ? (
                        <Text type='secondary' className='text-11px'>
                          {t('agent.agentCenter.squad.blueprints.moreTasks', { count: extraTasks })}
                        </Text>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {/* Actions */}
                <div className='flex items-center justify-between gap-8px flex-wrap pt-8px border-t border-[var(--color-border-1)]'>
                  <div className='flex items-center gap-8px flex-wrap'>
                    <Tooltip
                      content={
                        blueprint.ready
                          ? undefined
                          : t('agent.agentCenter.squad.blueprints.missingTooltip', {
                              count: blueprint.missing_assistants,
                            })
                      }
                    >
                      <Button
                        size='small'
                        type='primary'
                        disabled={!blueprint.ready}
                        onClick={() => setLaunchingBlueprint(blueprint)}
                        data-testid='squad-blueprint-launch-btn'
                      >
                        {t('agent.agentCenter.squad.blueprints.launchAction')}
                      </Button>
                    </Tooltip>
                    <Button
                      size='small'
                      disabled={!blueprint.ready}
                      loading={savingId === blueprint.id}
                      onClick={() => void saveAsTemplate(blueprint)}
                      data-testid='squad-blueprint-save-btn'
                    >
                      {t('agent.agentCenter.squad.blueprints.saveTemplateAction')}
                    </Button>
                  </div>
                  <Button
                    size='small'
                    type='text'
                    onClick={() => setDetailId(blueprint.id)}
                    data-testid='squad-blueprint-detail-btn'
                  >
                    {t('agent.agentCenter.squad.blueprints.viewDetails')}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      <SquadBlueprintLaunchModal
        blueprint={launchingBlueprint}
        visible={launchingBlueprint !== null}
        onClose={() => setLaunchingBlueprint(null)}
        onLaunched={() => {
          onTemplateCreated();
          void mutate();
        }}
      />

      <Drawer
        width={520}
        visible={detailId !== null}
        title={activeDetail?.name ?? t('agent.agentCenter.squad.blueprints.detailTitle')}
        onCancel={() => setDetailId(null)}
        unmountOnExit
        footer={
          activeDetail ? (
            <div className='flex justify-end gap-8px flex-wrap'>
              <Button onClick={() => setDetailId(null)}>{t('common.close')}</Button>
              <Button
                disabled={!activeDetail.ready}
                loading={savingId === activeDetail.id}
                onClick={() => void saveAsTemplate(activeDetail)}
                data-testid='squad-blueprint-detail-save'
              >
                {t('agent.agentCenter.squad.blueprints.saveTemplateAction')}
              </Button>
              <Button
                type='primary'
                disabled={!activeDetail.ready}
                onClick={() => {
                  const target = activeDetail;
                  setDetailId(null);
                  setLaunchingBlueprint(target);
                }}
                data-testid='squad-blueprint-detail-launch'
              >
                {t('agent.agentCenter.squad.blueprints.launchAction')}
              </Button>
            </div>
          ) : null
        }
      >
        <div className='flex flex-col gap-16px' data-testid='squad-blueprint-detail-drawer'>
          {detailLoading && !activeDetail ? (
            <Text type='secondary'>{t('agent.agentCenter.squad.blueprints.loading')}</Text>
          ) : null}
          {detailError && !activeDetail ? <Text type='error'>{t(squadErrorKey(detailError))}</Text> : null}
          {activeDetail ? (
            <>
              <div className='flex items-center gap-8px flex-wrap'>
                <Tag size='small'>{t(`agent.agentCenter.squad.blueprints.categories.${activeDetail.category}`)}</Tag>
                {renderReadinessBadge(activeDetail)}
                <Tag size='small'>{t(`agent.agentCenter.squad.leaderMode.${activeDetail.suggested_leader_mode}`)}</Tag>
              </div>
              <Text type='secondary' className='text-13px'>
                {activeDetail.description}
              </Text>

              <div className='flex flex-col gap-8px'>
                <div className='text-13px font-medium'>
                  {t('agent.agentCenter.squad.blueprints.rolesHeading', {
                    count: activeDetail.roles.length + 1,
                  })}
                </div>
                <div className='rounded-6px border border-[var(--color-border-2)] p-10px'>
                  <div className='flex items-center justify-between gap-8px'>
                    <span className='font-medium text-13px'>{t('agent.agentCenter.squad.blueprints.leaderRole')}</span>
                    <Text type='secondary' className='text-12px'>
                      {resolveAssistantLabel(activeDetail.suggested_leader_assistant_id, assistantNames) ??
                        t('agent.agentCenter.squad.blueprints.unassigned')}
                    </Text>
                  </div>
                </div>
                {activeDetail.roles.map((role) => (
                  <div
                    key={role.role_title}
                    className='rounded-6px border border-[var(--color-border-2)] p-10px flex flex-col gap-4px'
                  >
                    <div className='flex items-center justify-between gap-8px flex-wrap'>
                      <span className='font-medium text-13px'>
                        {role.role_title}
                        {role.max_parallel > 1 ? ` (×${role.max_parallel})` : ''}
                      </span>
                      <Text type='secondary' className='text-12px'>
                        {resolveAssistantLabel(role.suggested_assistant_id, assistantNames) ??
                          t('agent.agentCenter.squad.blueprints.unassigned')}
                      </Text>
                    </div>
                    {role.role_description ? (
                      <div className='text-12px text-[var(--color-text-2)]'>{role.role_description}</div>
                    ) : null}
                  </div>
                ))}
              </div>

              <div className='flex flex-col gap-8px'>
                <div className='text-13px font-medium'>
                  {t('agent.agentCenter.squad.blueprints.tasksHeading', {
                    count: activeDetail.starter_tasks.length,
                  })}
                </div>
                {activeDetail.starter_tasks.map((task, idx) => (
                  <div
                    key={`detail-${idx}-${task.subject}`}
                    className='rounded-6px border border-[var(--color-border-2)] p-10px flex flex-col gap-4px'
                  >
                    <div className='flex items-center justify-between gap-8px flex-wrap'>
                      <span className='font-medium text-13px'>
                        #{idx + 1} {task.subject}
                      </span>
                      <Tag size='small'>{task.owner_role}</Tag>
                    </div>
                    {task.description ? (
                      <div className='text-12px text-[var(--color-text-2)]'>{task.description}</div>
                    ) : null}
                    {task.depends_on.length > 0 ? (
                      <Text type='secondary' className='text-11px'>
                        {t('agent.agentCenter.squad.blueprints.dependsOn', {
                          deps: task.depends_on.map((d) => `#${d + 1}`).join(', '),
                        })}
                      </Text>
                    ) : null}
                  </div>
                ))}
              </div>
            </>
          ) : null}
        </div>
      </Drawer>
    </section>
  );
};

export default SquadBlueprintsSection;
