/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { Alert, Button, Checkbox, Modal } from '@arco-design/web-react';
import { useTranslation } from 'react-i18next';
import type { ProviderAccountView } from '@/common/types/provider/providerAccountApi';
import { extractErrorMessage } from './providerAccountHelpers';

export interface DeleteAccountModalProps {
  account: ProviderAccountView | null;
  visible: boolean;
  onCancel: () => void;
  onConfirm: (id: string, deleteProvider: boolean) => Promise<void>;
}

const DeleteAccountModal: React.FC<DeleteAccountModalProps> = ({ account, visible, onCancel, onConfirm }) => {
  const { t } = useTranslation();
  const [deleteProvider, setDeleteProvider] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setDeleteProvider(false);
      setError(null);
    }
  }, [visible, account]);

  if (!account) return null;

  const isApiKey = account.kind === 'api_key';

  const handleDelete = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm(account.id, isApiKey ? deleteProvider : false);
      onCancel();
    } catch (err) {
      setError(extractErrorMessage(err, t('settings.providerAccounts.deleteModal.failed')));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      title={t('settings.providerAccounts.deleteModal.title')}
      onCancel={onCancel}
      unmountOnExit
      footer={
        <div className='flex justify-end gap-8px'>
          <Button onClick={onCancel} disabled={submitting}>
            {t('common.cancel', { defaultValue: 'Cancel' })}
          </Button>
          <Button
            type='primary'
            status='danger'
            loading={submitting}
            data-testid='delete-account-confirm'
            onClick={() => void handleDelete()}
          >
            {t('settings.providerAccounts.actions.delete')}
          </Button>
        </div>
      }
    >
      <div className='flex flex-col gap-12px text-13px text-t-primary'>
        {error ? <Alert type='error' content={error} /> : null}
        <p className='m-0 leading-relaxed'>
          {t('settings.providerAccounts.deleteModal.description', { label: account.label })}
        </p>
        {isApiKey ? (
          <Checkbox
            checked={deleteProvider}
            onChange={setDeleteProvider}
            data-testid='delete-underlying-provider-checkbox'
          >
            {t('settings.providerAccounts.deleteModal.alsoDeleteProvider')}
          </Checkbox>
        ) : null}
      </div>
    </Modal>
  );
};

export default DeleteAccountModal;
