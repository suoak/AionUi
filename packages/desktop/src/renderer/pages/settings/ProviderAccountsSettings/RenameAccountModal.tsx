/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { Alert, Button, Input, Modal } from '@arco-design/web-react';
import { useTranslation } from 'react-i18next';
import type { ProviderAccountView } from '@/common/types/provider/providerAccountApi';
import { extractErrorMessage } from './providerAccountHelpers';

export interface RenameAccountModalProps {
  account: ProviderAccountView | null;
  visible: boolean;
  onCancel: () => void;
  onSubmit: (id: string, label: string) => Promise<void>;
}

const RenameAccountModal: React.FC<RenameAccountModalProps> = ({ account, visible, onCancel, onSubmit }) => {
  const { t } = useTranslation();
  const [label, setLabel] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible && account) {
      setLabel(account.label);
      setError(null);
    }
  }, [visible, account]);

  if (!account) return null;

  const handleOk = async () => {
    const trimmed = label.trim();
    if (!trimmed) {
      setError(t('settings.providerAccounts.addModal.labelRequired'));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(account.id, trimmed);
      onCancel();
    } catch (err) {
      setError(extractErrorMessage(err, t('settings.providerAccounts.renameModal.failed')));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      title={t('settings.providerAccounts.renameModal.title')}
      onCancel={onCancel}
      unmountOnExit
      footer={
        <div className='flex justify-end gap-8px'>
          <Button onClick={onCancel} disabled={submitting}>
            {t('common.cancel', { defaultValue: 'Cancel' })}
          </Button>
          <Button
            type='primary'
            loading={submitting}
            data-testid='rename-account-submit'
            onClick={() => void handleOk()}
          >
            {t('common.save', { defaultValue: 'Save' })}
          </Button>
        </div>
      }
    >
      <div className='flex flex-col gap-12px'>
        {error ? <Alert type='error' content={error} /> : null}
        <Input
          data-testid='rename-account-input'
          value={label}
          onChange={setLabel}
          maxLength={64}
          onPressEnter={() => void handleOk()}
        />
      </div>
    </Modal>
  );
};

export default RenameAccountModal;
