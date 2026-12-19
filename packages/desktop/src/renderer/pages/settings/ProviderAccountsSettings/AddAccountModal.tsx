/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { Alert, Button, Checkbox, Input, Modal, Radio } from '@arco-design/web-react';
import { useTranslation } from 'react-i18next';
import type {
  CreateProviderAccountRequest,
  ProviderAccountKind,
  ProviderGroupView,
} from '@/common/types/provider/providerAccountApi';
import {
  extractErrorMessage,
  getDefaultApiKeyBaseUrl,
  getDefaultApiKeyPlatform,
  getDefaultManagedBackend,
} from './providerAccountHelpers';

export interface AddAccountModalProps {
  group: ProviderGroupView | null;
  visible: boolean;
  onCancel: () => void;
  onSubmit: (req: CreateProviderAccountRequest, options: { startLoginAfterCreate: boolean }) => Promise<void>;
}

const AddAccountModal: React.FC<AddAccountModalProps> = ({ group, visible, onCancel, onSubmit }) => {
  const { t } = useTranslation();
  const canAddManaged = Boolean(group?.capabilities.can_add_managed);
  const canAddApiKey = Boolean(group?.capabilities.can_add_api_key);

  const [kind, setKind] = useState<ProviderAccountKind>('cli_managed');
  const [label, setLabel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [modelsText, setModelsText] = useState('');
  const [startLoginAfterCreate, setStartLoginAfterCreate] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible && group) {
      const defaultKind: ProviderAccountKind = group.capabilities.can_add_managed ? 'cli_managed' : 'api_key';
      setKind(defaultKind);
      setLabel('');
      setApiKey('');
      setBaseUrl(getDefaultApiKeyBaseUrl(group.provider));
      setModelsText('');
      setStartLoginAfterCreate(true);
      setError(null);
    } else if (!visible) {
      // Ensure plaintext key never lingers in memory after modal closes
      setApiKey('');
      setError(null);
    }
  }, [visible, group]);

  if (!group) return null;

  const handleOk = async () => {
    const trimmedLabel = label.trim();
    if (!trimmedLabel) {
      setError(t('settings.providerAccounts.addModal.labelRequired'));
      return;
    }

    let req: CreateProviderAccountRequest;
    if (kind === 'cli_managed') {
      req = {
        provider: group.provider,
        kind: 'cli_managed',
        backend: getDefaultManagedBackend(group.provider),
        label: trimmedLabel,
      };
    } else {
      const trimmedKey = apiKey.trim();
      if (!trimmedKey) {
        setError(t('settings.providerAccounts.addModal.apiKeyRequired'));
        return;
      }
      const trimmedBaseUrl = baseUrl.trim() || getDefaultApiKeyBaseUrl(group.provider);
      if (!trimmedBaseUrl) {
        setError(t('settings.providerAccounts.addModal.baseUrlRequired'));
        return;
      }
      const models = modelsText
        .split(/[\n,]+/)
        .map((m) => m.trim())
        .filter(Boolean);
      req = {
        provider: group.provider,
        kind: 'api_key',
        label: trimmedLabel,
        api_key_config: {
          platform: getDefaultApiKeyPlatform(group.provider),
          name: trimmedLabel,
          base_url: trimmedBaseUrl,
          api_key: trimmedKey,
          models,
          enabled: true,
        },
      };
    }

    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(req, {
        startLoginAfterCreate: kind === 'cli_managed' && group.capabilities.can_login && startLoginAfterCreate,
      });
      setApiKey('');
      onCancel();
    } catch (err) {
      setError(extractErrorMessage(err, t('settings.providerAccounts.addModal.createFailed')));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      title={t('settings.providerAccounts.addModal.title', { provider: group.display_name })}
      onCancel={onCancel}
      unmountOnExit
      footer={
        <div className='flex justify-end gap-8px'>
          <Button onClick={onCancel} disabled={submitting}>
            {t('common.cancel', { defaultValue: 'Cancel' })}
          </Button>
          <Button type='primary' loading={submitting} data-testid='add-account-submit' onClick={() => void handleOk()}>
            {t('settings.providerAccounts.addModal.submit')}
          </Button>
        </div>
      }
    >
      <div className='flex flex-col gap-14px'>
        {error ? <Alert type='error' content={error} /> : null}

        {canAddManaged && canAddApiKey ? (
          <div className='flex flex-col gap-6px'>
            <span className='text-13px font-medium text-t-primary'>
              {t('settings.providerAccounts.addModal.typeLabel')}
            </span>
            <Radio.Group
              type='button'
              value={kind}
              onChange={(val) => {
                setKind(val as ProviderAccountKind);
                setError(null);
              }}
            >
              <Radio value='cli_managed' data-testid='add-account-kind-managed'>
                {t('settings.providerAccounts.kind.cliManaged')}
              </Radio>
              <Radio value='api_key' data-testid='add-account-kind-apikey'>
                {t('settings.providerAccounts.kind.apiKey')}
              </Radio>
            </Radio.Group>
          </div>
        ) : null}

        <div className='flex flex-col gap-6px'>
          <label className='text-13px font-medium text-t-primary' htmlFor='pa-add-label'>
            {t('settings.providerAccounts.addModal.labelField')}
          </label>
          <Input
            id='pa-add-label'
            data-testid='add-account-label-input'
            placeholder={t('settings.providerAccounts.addModal.labelPlaceholder')}
            value={label}
            onChange={setLabel}
            maxLength={64}
          />
        </div>

        {kind === 'cli_managed' ? (
          <div className='flex flex-col gap-8px rounded-8px border border-border-2 bg-2 p-10px text-12px text-t-secondary'>
            <div>{t('settings.providerAccounts.addModal.managedHint')}</div>
            {group.capabilities.can_login ? (
              <Checkbox checked={startLoginAfterCreate} onChange={setStartLoginAfterCreate}>
                {t('settings.providerAccounts.addModal.startLoginAfterCreate')}
              </Checkbox>
            ) : null}
          </div>
        ) : (
          <>
            <div className='flex flex-col gap-6px'>
              <label className='text-13px font-medium text-t-primary' htmlFor='pa-add-apikey'>
                {t('settings.providerAccounts.addModal.apiKeyField')}
              </label>
              <Input.Password
                id='pa-add-apikey'
                data-testid='add-account-apikey-input'
                placeholder={t('settings.providerAccounts.addModal.apiKeyPlaceholder')}
                value={apiKey}
                onChange={setApiKey}
                autoComplete='off'
              />
            </div>

            <div className='flex flex-col gap-6px'>
              <label className='text-13px font-medium text-t-primary' htmlFor='pa-add-baseurl'>
                {t('settings.providerAccounts.addModal.baseUrlField')}
              </label>
              <Input
                id='pa-add-baseurl'
                data-testid='add-account-baseurl-input'
                placeholder='https://api.openai.com/v1'
                value={baseUrl}
                onChange={setBaseUrl}
              />
            </div>

            <div className='flex flex-col gap-6px'>
              <label className='text-13px font-medium text-t-primary' htmlFor='pa-add-models'>
                {t('settings.providerAccounts.addModal.modelsField')}
              </label>
              <Input
                id='pa-add-models'
                data-testid='add-account-models-input'
                placeholder={t('settings.providerAccounts.addModal.modelsPlaceholder')}
                value={modelsText}
                onChange={setModelsText}
              />
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};

export default AddAccountModal;
