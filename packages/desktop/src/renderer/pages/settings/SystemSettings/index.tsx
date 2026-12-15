/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import SystemModalContent from '@/renderer/components/settings/SettingsModal/contents/SystemModalContent';
import AboutModalContent from '@/renderer/components/settings/SettingsModal/contents/AboutModalContent';
import SettingsPageHeader from '../components/SettingsPageHeader';
import SettingsPageWrapper from '../components/SettingsPageWrapper';

const SystemSettings: React.FC = () => {
  const { t } = useTranslation();

  return (
    <SettingsPageWrapper>
      <div className='flex flex-col gap-16px'>
        <SettingsPageHeader
          title={t('settings.system')}
          description={t('settings.pageIntro.system')}
          data-testid='settings-page-header-system'
        />
        <SystemModalContent />
        <div className='mt-8px border-t border-border-2 pt-16px' data-testid='settings-system-about'>
          <h2 className='m-0 mb-12px text-16px font-semibold leading-24px text-t-primary'>
            {t('settings.about', { defaultValue: 'About' })}
          </h2>
          <AboutModalContent />
        </div>
      </div>
    </SettingsPageWrapper>
  );
};

export default SystemSettings;
