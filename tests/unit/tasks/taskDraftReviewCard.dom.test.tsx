/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TaskDraftReviewCard from '@/renderer/pages/tasks/TaskDraftReviewCard';
import { formatDraftForClipboard, type TaskDraftReviewItem } from '@/renderer/pages/tasks/taskDraftReview.types';
import en from '@/renderer/services/i18n/locales/en-US/conversation.json';
import config from '@/common/config/i18n-config.json';

const copyTextMock = vi.hoisted(() => vi.fn<(text: string) => Promise<void>>());

vi.mock('@/renderer/utils/ui/clipboard', () => {
  return { copyText: copyTextMock };
});

vi.mock('react-i18next', async () => {
  const locale = await import('@/renderer/services/i18n/locales/en-US/conversation.json');
  const translate = (key: string, options?: Record<string, unknown>) => {
    let value: unknown = { conversation: locale.default };
    for (const part of key.split('.')) {
      value = value && typeof value === 'object' ? (value as Record<string, unknown>)[part] : undefined;
    }
    if (typeof value !== 'string') return key;
    return value.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => {
      return String(options?.[name] ?? '');
    });
  };
  return {
    useTranslation: () => {
      return { t: translate, i18n: { language: 'en-US' } };
    },
  };
});

const draft: TaskDraftReviewItem = {
  id: 'draft-1',
  channel: 'email',
  recipient: 'alex@example.com',
  subject: 'Release schedule',
  body: 'Hello Alex,\nThe release is ready for review.',
  copy_only: true,
  tone_applied: true,
  edited: true,
  updated_at: '2026-12-30T08:00:00.000Z',
};

const el = (name: string) => {
  return screen.getByTestId(`task-draft-review-${name}`);
};
const maybe = (name: string) => {
  return screen.queryByTestId(`task-draft-review-${name}`);
};
const click = (name: string) => {
  fireEvent.click(el(name));
};
const change = (name: 'subject' | 'body', value: string) => {
  fireEvent.change(el(`${name}-input`), { target: { value } });
};

const deferred = () => {
  let resolve!: () => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const expectNoSend = () => {
  for (const button of screen.getAllByRole('button')) {
    expect(`${button.textContent ?? ''} ${button.getAttribute('aria-label') ?? ''}`).not.toMatch(/send|post|publish/i);
    expect(button.getAttribute('type')).toBe('button');
  }
};

beforeEach(() => {
  copyTextMock.mockReset();
  copyTextMock.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('formatDraftForClipboard', () => {
  it('includes the subject when present and otherwise returns the body', () => {
    expect(formatDraftForClipboard(draft)).toBe(`Subject: Release schedule\n\n${draft.body}`);
    expect(formatDraftForClipboard({ body: 'Hello' })).toBe('Hello');
    expect(formatDraftForClipboard({ subject: '   ', body: 'Hello' })).toBe('Hello');
  });
});

describe('TaskDraftReviewCard', () => {
  it('shows the copy-only safety badge and never offers a send action', () => {
    render(<TaskDraftReviewCard draft={draft} onSave={vi.fn()} onDiscard={vi.fn()} />);
    expect(el('safety')).toHaveTextContent('Copy only · Never auto-sent');
    expect(el('safety')).toHaveAttribute('title', en.draftReviewCard.copyOnlyHint);
    expectNoSend();
    click('edit');
    expect(el('safety')).toHaveTextContent('Copy only · Never auto-sent');
    expectNoSend();
  });

  it('renders metadata and preserves the body as plain text', () => {
    const body = '<img src="x" onerror="alert(1)">\n  Second line';
    const { container } = render(<TaskDraftReviewCard draft={{ ...draft, body }} />);
    expect(el('channel')).toHaveTextContent('Email');
    expect(el('recipient')).toHaveTextContent('alex@example.com');
    expect(el('subject')).toHaveTextContent('Release schedule');
    expect(el('tone')).toHaveTextContent('Tone adapted');
    expect(el('edited')).toHaveTextContent('Edited');
    expect(el('updated')).toHaveAttribute('datetime', '2026-12-30T08:00:00.000Z');
    expect(el('body').textContent).toBe(body);
    expect(container.querySelector('img')).toBeNull();
  });

  it('hides optional metadata when absent', () => {
    render(
      <TaskDraftReviewCard
        draft={{
          id: 'd2',
          channel: 'slack',
          body: 'Hello',
          copy_only: true,
          tone_applied: false,
          updated_at: 'invalid',
        }}
      />
    );
    expect(el('channel')).toHaveTextContent('Slack');
    for (const name of ['recipient', 'subject', 'tone', 'edited', 'updated', 'edit', 'discard']) {
      expect(maybe(name)).toBeNull();
    }
  });

  it.each([
    ['email', 'Email'],
    ['slack', 'Slack'],
    ['im', 'Instant message'],
    ['pr_comment', 'PR comment'],
    ['github', 'PR comment'],
    ['other', 'Other'],
    ['Teams', 'Teams'],
  ])('renders channel %s as %s', (channel, label) => {
    render(<TaskDraftReviewCard draft={{ ...draft, channel }} />);
    expect(el('channel')).toHaveTextContent(label);
  });

  it.each(['', '   ', '\n\t '])('renders nothing for an empty body (%j)', (body) => {
    const { container } = render(<TaskDraftReviewCard draft={{ ...draft, body }} onSave={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('copies the formatted draft and reports success after the clipboard write', async () => {
    const write = deferred();
    copyTextMock.mockReturnValueOnce(write.promise);
    const onCopy = vi.fn();
    render(<TaskDraftReviewCard draft={draft} onCopy={onCopy} />);

    click('copy');
    expect(copyTextMock).toHaveBeenCalledWith(formatDraftForClipboard(draft));
    expect(onCopy).not.toHaveBeenCalled();
    expect(el('copy')).toBeDisabled();

    await act(async () => {
      write.resolve();
      await write.promise;
    });
    expect(el('copy-status')).toHaveTextContent(/^Copied$/);
    expect(onCopy).toHaveBeenCalledTimes(1);
    expect(onCopy).toHaveBeenCalledWith(draft, formatDraftForClipboard(draft));
    expect(el('copy')).toBeEnabled();
  });

  it('clears successful copy feedback after a short delay', async () => {
    vi.useFakeTimers();
    render(<TaskDraftReviewCard draft={{ ...draft, subject: undefined }} />);
    await act(async () => {
      click('copy');
    });
    expect(copyTextMock).toHaveBeenLastCalledWith(draft.body);
    expect(el('copy-status')).toHaveTextContent('Copied');
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(el('copy-status')).toHaveTextContent('');
  });

  it('shows a copy failure, skips onCopy, and allows retrying', async () => {
    copyTextMock.mockRejectedValueOnce(new Error('clipboard denied'));
    const onCopy = vi.fn();
    render(<TaskDraftReviewCard draft={draft} onCopy={onCopy} />);
    click('copy');
    await waitFor(() => {
      expect(el('copy-status')).toHaveTextContent('Copy failed. Try again.');
    });
    expect(onCopy).not.toHaveBeenCalled();

    click('copy');
    await waitFor(() => {
      expect(el('copy-status')).toHaveTextContent(/^Copied$/);
    });
    expect(onCopy).toHaveBeenCalledTimes(1);
  });

  it('distinguishes a notification failure from a clipboard failure', async () => {
    const onCopy = vi.fn().mockRejectedValue(new Error('record failed'));
    render(<TaskDraftReviewCard draft={draft} onCopy={onCopy} />);
    click('copy');
    expect(await screen.findByRole('alert')).toHaveTextContent(en.draftReviewCard.copyNotifyFailed);
    expect(el('copy-status')).toHaveAttribute('data-copy-state', 'copied');
  });

  it('saves trimmed edits and copies the saved content', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<TaskDraftReviewCard draft={{ ...draft, edited: false }} onSave={onSave} />);
    click('edit');

    expect(screen.getByLabelText('Subject')).toHaveValue(draft.subject);
    expect(screen.getByLabelText('Message')).toHaveValue(draft.body);
    expect(el('save')).toBeDisabled();

    change('body', `  ${draft.body}  `);
    expect(el('save')).toBeDisabled();

    change('body', '   ');
    expect(el('save')).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('The message cannot be empty.');
    click('save');
    expect(onSave).not.toHaveBeenCalled();

    change('subject', '  New subject  ');
    change('body', '  Updated message.\nSecond line.  ');
    expect(el('save')).toBeEnabled();
    click('save');

    await waitFor(() => {
      expect(maybe('body-input')).toBeNull();
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith({
      id: 'draft-1',
      subject: 'New subject',
      body: 'Updated message.\nSecond line.',
    });
    expect(el('body').textContent).toBe('Updated message.\nSecond line.');
    expect(el('edited')).toHaveTextContent('Edited');

    click('copy');
    await waitFor(() => {
      expect(copyTextMock).toHaveBeenCalledWith('Subject: New subject\n\nUpdated message.\nSecond line.');
    });
  });

  it('allows clearing only the subject and then follows newer host content', async () => {
    const onSave = vi.fn();
    const { rerender } = render(<TaskDraftReviewCard draft={draft} onSave={onSave} />);
    click('edit');
    change('subject', '');
    expect(el('save')).toBeEnabled();
    click('save');
    await waitFor(() => {
      expect(maybe('body-input')).toBeNull();
    });
    expect(onSave).toHaveBeenCalledWith({ id: draft.id, subject: '', body: draft.body });
    expect(maybe('subject')).toBeNull();

    const next = { ...draft, subject: 'From host', body: 'Updated by host' };
    rerender(<TaskDraftReviewCard draft={next} onSave={onSave} />);
    expect(el('subject')).toHaveTextContent('From host');
    expect(el('body')).toHaveTextContent('Updated by host');

    rerender(<TaskDraftReviewCard draft={draft} onSave={onSave} />);
    expect(el('body').textContent).toBe(draft.body);
  });

  it('edits only the body for channels without a subject', async () => {
    const onSave = vi.fn();
    const slack: TaskDraftReviewItem = { id: 's1', channel: 'slack', body: 'Original', copy_only: true };
    render(<TaskDraftReviewCard draft={slack} onSave={onSave} />);
    click('edit');
    expect(maybe('subject-input')).toBeNull();
    change('body', ' Changed ');
    click('save');
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith({ id: 's1', subject: '', body: 'Changed' });
    });
  });

  it('cancels edits and starts again from the original content', () => {
    const onSave = vi.fn();
    render(<TaskDraftReviewCard draft={draft} onSave={onSave} />);
    click('edit');
    change('subject', 'Discard this subject');
    change('body', 'Discard this body');
    click('cancel');

    expect(onSave).not.toHaveBeenCalled();
    expect(el('body').textContent).toBe(draft.body);
    expect(el('subject')).toHaveTextContent('Release schedule');

    click('edit');
    expect(el('subject-input')).toHaveValue(draft.subject);
    expect(el('body-input')).toHaveValue(draft.body);
  });

  it('stays visible and can be cancelled if the host clears the body during editing', () => {
    const onSave = vi.fn();
    const { container, rerender } = render(<TaskDraftReviewCard draft={draft} onSave={onSave} />);
    click('edit');
    rerender(<TaskDraftReviewCard draft={{ ...draft, body: '' }} onSave={onSave} />);
    expect(el('body-input')).toHaveValue(draft.body);
    click('cancel');
    expect(container).toBeEmptyDOMElement();
  });

  it('locks controls during an asynchronous save and retains edits after failure', async () => {
    const saving = deferred();
    const onSave = vi.fn().mockReturnValueOnce(saving.promise).mockResolvedValueOnce(undefined);
    render(<TaskDraftReviewCard draft={draft} onSave={onSave} />);
    click('edit');
    change('body', 'Changed body');
    click('save');
    click('save');

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(el('save')).toBeDisabled();
    expect(el('cancel')).toBeDisabled();
    expect(screen.getByLabelText('Subject')).toBeDisabled();
    expect(screen.getByLabelText('Message')).toBeDisabled();

    await act(async () => {
      saving.reject(new Error('offline'));
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(en.draftReviewCard.saveFailed);
    expect(el('body-input')).toHaveValue('Changed body');
    expect(el('save')).toBeEnabled();

    click('save');
    await waitFor(() => {
      expect(maybe('body-input')).toBeNull();
    });
    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it('discards the draft through onDiscard', async () => {
    const onDiscard = vi.fn().mockResolvedValue(undefined);
    const { container } = render(<TaskDraftReviewCard draft={draft} onDiscard={onDiscard} />);
    click('discard');
    expect(onDiscard).toHaveBeenCalledWith('draft-1');
    await waitFor(() => {
      expect(container).toBeEmptyDOMElement();
    });
    expect(copyTextMock).not.toHaveBeenCalled();
  });

  it('keeps the draft when discarding fails', async () => {
    const onDiscard = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined);
    render(<TaskDraftReviewCard draft={draft} onDiscard={onDiscard} />);
    click('discard');
    expect(await screen.findByRole('alert')).toHaveTextContent(en.draftReviewCard.discardFailed);
    expect(el('body').textContent).toBe(draft.body);
    expect(el('discard')).toBeEnabled();
    click('discard');
    await waitFor(() => {
      expect(maybe('card')).toBeNull();
    });
  });

  it.each(['disabled', 'submitting'] as const)('locks all controls when %s', (state) => {
    const onSave = vi.fn();
    const onDiscard = vi.fn();
    const props = {
      draft,
      onSave,
      onDiscard,
    };
    const lockProps = state === 'disabled' ? { disabled: true } : { submitting: true };
    const { rerender } = render(<TaskDraftReviewCard {...props} {...lockProps} />);

    for (const name of ['copy', 'edit', 'discard']) {
      expect(el(name)).toBeDisabled();
      click(name);
    }
    expect(copyTextMock).not.toHaveBeenCalled();
    expect(onDiscard).not.toHaveBeenCalled();
    expect(maybe('body-input')).toBeNull();

    rerender(<TaskDraftReviewCard {...props} />);
    click('edit');
    change('body', 'Changed');

    rerender(<TaskDraftReviewCard {...props} {...lockProps} />);
    expect(screen.getByLabelText('Subject')).toBeDisabled();
    expect(screen.getByLabelText('Message')).toBeDisabled();
    for (const name of ['save', 'cancel']) {
      expect(el(name)).toBeDisabled();
      click(name);
    }
    expect(onSave).not.toHaveBeenCalled();
    expect(el('body-input')).toHaveValue('Changed');

    rerender(<TaskDraftReviewCard {...props} />);
    expect(el('save')).toBeEnabled();
  });

  it('resets editing state when a different draft is shown', () => {
    const onSave = vi.fn();
    const { rerender } = render(<TaskDraftReviewCard draft={draft} onSave={onSave} />);
    click('edit');
    change('body', 'Unsaved change');
    rerender(<TaskDraftReviewCard draft={{ ...draft, id: 'draft-2', body: 'Another draft' }} onSave={onSave} />);
    expect(maybe('body-input')).toBeNull();
    expect(el('body')).toHaveTextContent('Another draft');
  });
});

const flatten = (value: Record<string, unknown>, prefix = ''): Record<string, unknown> => {
  const result: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    if (child && typeof child === 'object') {
      Object.assign(result, flatten(child as Record<string, unknown>, `${prefix}${key}.`));
    } else {
      result[`${prefix}${key}`] = child;
    }
  }
  return result;
};

describe('draft review card translations', () => {
  const modules = import.meta.glob('../../../packages/desktop/src/renderer/services/i18n/locales/*/conversation.json', {
    eager: true,
    import: 'default',
  }) as Record<string, { draftReviewCard?: Record<string, unknown> }>;

  it('provides every key in all supported languages', () => {
    const expected = Object.keys(flatten(en.draftReviewCard)).toSorted();
    expect(Object.keys(modules)).toHaveLength(config.supportedLanguages.length);
    for (const language of config.supportedLanguages) {
      const path = `../../../packages/desktop/src/renderer/services/i18n/locales/${language}/conversation.json`;
      const block = modules[path]?.draftReviewCard;
      expect(block, language).toBeDefined();
      const translated = flatten(block ?? {});
      expect(Object.keys(translated).toSorted(), language).toEqual(expected);
      for (const value of Object.values(translated)) {
        expect(typeof value === 'string' && value.trim().length > 0, language).toBe(true);
      }
      expect(translated.updatedAt, language).toContain('{{time}}');
    }
  });
});
