/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { Button, Checkbox, Input, Select, Switch, Tag, Typography } from '@arco-design/web-react';
import React from 'react';
import { useTranslation } from 'react-i18next';
import type {
  AgentWorkflowNodeKind,
  AgentWorkflowOutputFieldDefinition,
  AgentWorkflowOutputFieldType,
  AgentWorkflowOutputFormat,
} from '@/common/types/agent/agentCenterTypes';
import { PIPELINE_STAGE_ORDER } from '@/common/types/agent/agentWorkflow';

const { Text } = Typography;

export type AgentPlaybookFieldsProps = {
  inputPlaceholder: string;
  onInputPlaceholderChange: (value: string) => void;
  outputFormat: AgentWorkflowOutputFormat;
  onOutputFormatChange: (value: AgentWorkflowOutputFormat) => void;
  outputSchema: AgentWorkflowOutputFieldDefinition[];
  onOutputSchemaChange: (value: AgentWorkflowOutputFieldDefinition[]) => void;
  requireReview: boolean;
  onRequireReviewChange: (value: boolean) => void;
  showAdvancedWarning?: boolean;
  onReplaceAdvancedNodes?: () => void;
  onKeepAdvancedNodes?: () => void;
  advancedKept?: boolean;
  /** Node kinds of a kept legacy tool/condition graph, shown instead of the simple pipeline. */
  legacyNodeKinds?: AgentWorkflowNodeKind[];
};

const AgentPlaybookFields: React.FC<AgentPlaybookFieldsProps> = ({
  inputPlaceholder,
  onInputPlaceholderChange,
  outputFormat,
  onOutputFormatChange,
  outputSchema,
  onOutputSchemaChange,
  requireReview,
  onRequireReviewChange,
  showAdvancedWarning = false,
  onReplaceAdvancedNodes,
  onKeepAdvancedNodes,
  advancedKept = true,
  legacyNodeKinds,
}) => {
  const { t } = useTranslation();
  const showLegacyPath = showAdvancedWarning && advancedKept && Boolean(legacyNodeKinds?.length);

  const addOutputField = () => {
    let sequence = outputSchema.length + 1;
    while (outputSchema.some((field) => field.name === `field_${sequence}`)) sequence += 1;
    onOutputSchemaChange([...outputSchema, { name: `field_${sequence}`, type: 'string', required: true }]);
  };

  const updateOutputField = (index: number, patch: Partial<AgentWorkflowOutputFieldDefinition>) => {
    onOutputSchemaChange(
      outputSchema.map((field, fieldIndex) => (fieldIndex === index ? { ...field, ...patch } : field))
    );
  };

  return (
    <div className='flex flex-col gap-16px' data-testid='agent-playbook-fields'>
      <Text type='secondary'>{t('agent.agentCenter.playbook.description')}</Text>

      <div className='rounded-8px border border-[var(--color-border-2)] p-12px'>
        <Text bold className='text-12px block mb-8px'>
          {t('agent.agentCenter.pipeline.title')}
        </Text>
        <div className='flex items-center gap-6px flex-wrap' data-testid='agent-playbook-pipeline'>
          {showLegacyPath
            ? legacyNodeKinds!.map((kind, index) => (
                <React.Fragment key={kind + '-' + index}>
                  {index > 0 ? <Text type='secondary'>→</Text> : null}
                  <Tag size='small' bordered>
                    {t(`agent.agentCenter.workflow.nodes.${kind}`)}
                  </Tag>
                </React.Fragment>
              ))
            : PIPELINE_STAGE_ORDER.map((stage, index) => (
                <React.Fragment key={stage}>
                  {index > 0 ? <Text type='secondary'>→</Text> : null}
                  <Tag
                    size='small'
                    bordered
                    className={stage === 'review' && !requireReview ? 'opacity-60' : undefined}
                  >
                    {t(`agent.agentCenter.pipeline.stages.${stage}`)}
                    {stage === 'review' && !requireReview ? ` · ${t('agent.agentCenter.pipeline.reviewSkipped')}` : ''}
                  </Tag>
                </React.Fragment>
              ))}
        </div>
        <Text type='secondary' className='text-12px block mt-8px'>
          {t('agent.agentCenter.pipeline.hint')}
        </Text>
      </div>

      {showAdvancedWarning ? (
        <div
          className='rounded-8px border border-[var(--color-warning-light-2)] bg-[var(--color-warning-light-1)] p-12px'
          data-testid='agent-playbook-advanced-warning'
        >
          <Text className='text-12px block'>
            {advancedKept
              ? t('agent.agentCenter.playbook.advancedKept')
              : t('agent.agentCenter.playbook.advancedWarning')}
          </Text>
          <div className='mt-8px flex justify-end gap-8px flex-wrap'>
            {advancedKept && onReplaceAdvancedNodes ? (
              <Button size='mini' onClick={onReplaceAdvancedNodes} data-testid='agent-playbook-replace-advanced'>
                {t('agent.agentCenter.playbook.replaceAdvanced')}
              </Button>
            ) : null}
            {!advancedKept && onKeepAdvancedNodes ? (
              <Button size='mini' onClick={onKeepAdvancedNodes} data-testid='agent-playbook-keep-advanced'>
                {t('agent.agentCenter.playbook.keepAdvanced')}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      <label className='flex flex-col gap-6px'>
        <Text bold>{t('agent.agentCenter.playbook.inputLabel')}</Text>
        <Input.TextArea
          value={inputPlaceholder}
          onChange={onInputPlaceholderChange}
          placeholder={t('agent.agentCenter.playbook.inputPlaceholder')}
          autoSize={{ minRows: 2, maxRows: 4 }}
          data-testid='agent-playbook-input'
        />
      </label>

      <label className='flex flex-col gap-6px'>
        <Text bold>{t('agent.agentCenter.playbook.outputLabel')}</Text>
        <Select
          value={outputFormat}
          onChange={(value) => onOutputFormatChange(value as AgentWorkflowOutputFormat)}
          data-testid='agent-playbook-output-format'
        >
          <Select.Option value='markdown'>{t('agent.agentCenter.playbook.outputFormats.markdown')}</Select.Option>
          <Select.Option value='plain_text'>{t('agent.agentCenter.playbook.outputFormats.plainText')}</Select.Option>
          <Select.Option value='json'>{t('agent.agentCenter.playbook.outputFormats.json')}</Select.Option>
        </Select>
      </label>

      {outputFormat === 'json' ? (
        <div className='rounded-8px border border-[var(--color-border-2)] p-12px flex flex-col gap-8px'>
          <div className='flex items-start justify-between gap-8px flex-wrap'>
            <div className='min-w-0'>
              <Text bold>{t('agent.agentCenter.playbook.outputSchema.title')}</Text>
              <Text type='secondary' className='block text-12px'>
                {t('agent.agentCenter.playbook.outputSchema.description')}
              </Text>
            </div>
            <Button size='mini' onClick={addOutputField} data-testid='agent-playbook-add-field'>
              {t('agent.agentCenter.playbook.outputSchema.addField')}
            </Button>
          </div>
          {outputSchema.length === 0 ? (
            <Text type='secondary' className='text-12px'>
              {t('agent.agentCenter.playbook.outputSchema.empty')}
            </Text>
          ) : (
            outputSchema.map((field, index) => (
              <div
                key={`${field.name}-${index}`}
                className='rounded-6px bg-[var(--color-fill-1)] p-10px flex flex-col gap-8px'
                data-testid={`agent-playbook-field-${index}`}
              >
                <div className='flex gap-8px flex-wrap'>
                  <Input
                    className='min-w-120px flex-1'
                    value={field.name}
                    placeholder={t('agent.agentCenter.playbook.outputSchema.namePlaceholder')}
                    onChange={(value) => updateOutputField(index, { name: value })}
                  />
                  <Select
                    className='w-120px'
                    value={field.type}
                    onChange={(value) => updateOutputField(index, { type: value as AgentWorkflowOutputFieldType })}
                  >
                    {(['string', 'number', 'integer', 'boolean'] as const).map((type) => (
                      <Select.Option key={type} value={type}>
                        {t(`agent.agentCenter.playbook.outputSchema.types.${type}`)}
                      </Select.Option>
                    ))}
                  </Select>
                  <Button
                    size='mini'
                    status='danger'
                    onClick={() => onOutputSchemaChange(outputSchema.filter((_, fieldIndex) => fieldIndex !== index))}
                  >
                    {t('common.remove')}
                  </Button>
                </div>
                <Input
                  value={field.description ?? ''}
                  placeholder={t('agent.agentCenter.playbook.outputSchema.descriptionPlaceholder')}
                  onChange={(value) => updateOutputField(index, { description: value || undefined })}
                />
                <Checkbox
                  checked={field.required}
                  onChange={(checked) => updateOutputField(index, { required: checked })}
                >
                  {t('agent.agentCenter.playbook.outputSchema.required')}
                </Checkbox>
              </div>
            ))
          )}
        </div>
      ) : null}

      <div className='rounded-8px border border-[var(--color-border-2)] p-12px flex items-start justify-between gap-12px'>
        <div className='min-w-0'>
          <Text bold className='block'>
            {t('agent.agentCenter.playbook.requireReview')}
          </Text>
          <Text type='secondary' className='text-12px block'>
            {t('agent.agentCenter.playbook.requireReviewHint')}
          </Text>
        </div>
        <Switch
          checked={requireReview}
          disabled={showAdvancedWarning && advancedKept}
          onChange={onRequireReviewChange}
          data-testid='agent-playbook-require-review'
        />
      </div>
    </div>
  );
};

export default AgentPlaybookFields;
