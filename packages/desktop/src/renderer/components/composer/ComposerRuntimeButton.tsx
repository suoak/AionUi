/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { Button, Popover, Spin } from '@arco-design/web-react';
import { Check, Down, Plus, SettingConfig } from '@icon-park/react';
import classNames from 'classnames';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

import WmIcon from '@/renderer/components/design/WmIcon';

export type RuntimeChoice = { value: string; label: string; description?: string; group?: string };

export type RuntimeSection = {
  key: 'model' | 'tier' | 'permission';
  title: string;
  current?: string | null;
  /** How `current` reads when it is not one of the options (e.g. a model no longer listed). */
  currentLabel?: string | null;
  options: RuntimeChoice[];
  onSelect: (value: string) => void | Promise<void>;
  /** The agent is applying a change or refuses one right now. */
  disabled?: boolean;
  /** A real follow-up below the choices, e.g. "Add model" → model settings. */
  action?: { label: string; onSelect: () => void };
};

type Props = {
  sections: RuntimeSection[];
  /** 「模型 · 档位 · 权限」 as the agent reports them. */
  summary: string;
  loading?: boolean;
};

/**
 * One button for model, effort tier and permission mode. The panel lists only
 * what the agent reports; a section with a single fixed value is shown read-only.
 */
const ComposerRuntimeButton: React.FC<Props> = ({ sections, summary, loading }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const visible = sections.filter((section) => section.options.length > 0 || section.current || section.action);
  if (visible.length === 0 && !loading) return null;
  const label = t('conversation.composer.runtime.button');

  const panel = (
    <div
      className='w-280px max-w-[80vw] max-h-[60vh] overflow-y-auto flex flex-col gap-10px py-4px'
      data-testid='composer-runtime-panel'
    >
      {visible.map((section) => {
        let lastGroup: string | undefined;
        return (
          <section key={section.key} data-testid={`composer-runtime-${section.key}`}>
            <div className='px-8px pb-4px text-12px font-medium text-t-secondary'>{section.title}</div>
            {section.options.length === 0 ? (
              section.current ? (
                <div className='px-8px py-4px text-13px text-t-primary'>{section.currentLabel ?? section.current}</div>
              ) : null
            ) : (
              <div role='listbox' aria-label={section.title} className='flex flex-col'>
                {section.options.map((option) => {
                  const selected = option.value === section.current;
                  const groupHeader =
                    option.group && option.group !== lastGroup ? (
                      <div className='px-8px pt-6px pb-2px text-11px text-t-tertiary truncate'>{option.group}</div>
                    ) : null;
                  lastGroup = option.group;
                  return (
                    <React.Fragment key={`${option.group ?? ''}:${option.value}`}>
                      {groupHeader}
                      <button
                        type='button'
                        role='option'
                        aria-selected={selected}
                        disabled={section.disabled}
                        data-testid={`composer-runtime-option-${section.key}`}
                        className={classNames(
                          'w-full flex items-start gap-8px px-8px py-6px rd-[var(--wm-radius-control)] border-none bg-transparent text-start cursor-pointer text-13px',
                          'hover:bg-fill-2 disabled:cursor-not-allowed disabled:opacity-60',
                          selected ? 'text-wm-accent' : 'text-t-primary'
                        )}
                        onClick={() => {
                          if (selected) return;
                          void Promise.resolve(section.onSelect(option.value)).catch((): void => undefined);
                        }}
                      >
                        <span className='w-14px shrink-0 pt-2px'>
                          {selected ? <WmIcon icon={Check} size={14} /> : null}
                        </span>
                        <span className='flex-1 min-w-0'>
                          <span className='block truncate'>{option.label}</span>
                          {option.description ? (
                            <span className='block text-12px text-t-secondary line-clamp-2'>{option.description}</span>
                          ) : null}
                        </span>
                      </button>
                    </React.Fragment>
                  );
                })}
              </div>
            )}
            {section.action ? (
              <button
                type='button'
                data-testid={`composer-runtime-action-${section.key}`}
                className='w-full flex items-center gap-8px px-8px py-6px rd-[var(--wm-radius-control)] border-none bg-transparent text-start cursor-pointer text-13px text-t-secondary hover:bg-fill-2 hover:text-t-primary'
                onClick={() => {
                  setOpen(false);
                  section.action?.onSelect();
                }}
              >
                <span className='w-14px shrink-0'>
                  <WmIcon icon={Plus} size={14} />
                </span>
                <span className='flex-1 min-w-0 truncate'>{section.action.label}</span>
              </button>
            ) : null}
          </section>
        );
      })}
    </div>
  );

  return (
    <Popover
      trigger='click'
      position='top'
      popupVisible={open}
      onVisibleChange={setOpen}
      content={loading && visible.length === 0 ? <Spin size={14} /> : panel}
    >
      <Button
        size='small'
        type='text'
        aria-label={label}
        aria-expanded={open}
        data-testid='composer-runtime-button'
        className='!px-8px !text-t-secondary hover:!text-t-primary max-w-260px min-w-0'
      >
        <span className='flex items-center gap-4px min-w-0'>
          {loading ? <Spin size={12} /> : <WmIcon icon={SettingConfig} size={14} />}
          <span className='truncate text-12px'>{summary || label}</span>
          <WmIcon icon={Down} size={12} />
        </span>
      </Button>
    </Popover>
  );
};

export default ComposerRuntimeButton;
