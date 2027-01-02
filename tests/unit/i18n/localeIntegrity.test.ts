/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * 3.0 V10 locale integrity:
 *  - no literal-dot key is shadowed by a nested key with the same path
 *    (i18next always reads the nested one, so the literal copy is dead and
 *    silently diverges);
 *  - guarded locales do not ship English copy: a value identical to en-US
 *    must be a product, protocol or credential name listed below, or a
 *    reviewed cognate for that locale in localeCognates.ts. Every shipped
 *    locale except en-US is guarded, and a new locale directory must be added
 *    to GUARDED_LOCALES.
 */

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOCALE_COGNATES } from './localeCognates';

const localesDir = path.resolve(__dirname, '../../../packages/desktop/src/renderer/services/i18n/locales');
const LOCALES = fs.readdirSync(localesDir).filter((entry) => fs.statSync(path.join(localesDir, entry)).isDirectory());

const GUARDED_LOCALES = [
  'zh-CN',
  'zh-TW',
  'ja-JP',
  'ko-KR',
  'de-DE',
  'fr-FR',
  'es-ES',
  'pt-BR',
  'ru-RU',
  'uk-UA',
  'tr-TR',
  'fa-IR',
];

/** Keys whose value may equal en-US in a guarded locale. */
const SAME_AS_ENGLISH: Record<string, string[]> = {
  'product and brand names': [
    'login.brand',
    'presentation.catalog.theme.csbu-workmate',
    'presentation.catalog.theme.csbu-workmate-night',
    'settings.agentManagement.internalCliName',
    'conversation.explorer.scm.managedWorktree',
    'settings.usage.channelWorkmate',
    'settings.skillsHub.officialOnline.sourceLabel',
    'settings.platformCsbuApi',
    'settings.platformRuiqingApi',
    'settings.platformBedrock',
    'conversation.workspace.openWith.vscode',
    'conversation.taskBoard.detail3.sources.github',
    'settings.channels.telegramTitle',
    'settings.channels.larkTitle',
    'settings.channels.discordTitle',
    'settings.channels.slackTitle',
    'settings.usage.channelTelegram',
    'settings.usage.channelSlack',
    'conversation.draftReviewCard.channels.slack',
    'settings.usage.channelDiscord',
    'settings.channels.dingtalkTitle',
    'settings.channels.weixinTitle',
    'settings.usage.channelDingtalk',
    'settings.usage.channelLark',
    'settings.usage.channelWecom',
    'settings.imageGenSupportedTooltipAntigravity',
    'settings.devices.platform.ios',
    'settings.devices.platform.android',
    'settings.devices.platform.web',
    'common.inbox.origin.autopilot',
    'cron.autopilot.title',
    'common.beta',
    'settings.cdp.title',
    'settings.usage.channelWeixin',
    'agentMode.yolo',
    'agentMode.bypassPermissions',
  ],
  'protocol, format and API names': [
    'mcp.label',
    'conversation.toolSurface.groupMcp',
    'settings.assistantDefaultMcpLabel',
    'agent.agentCenter.wizard.mcpPrefix',
    'agent.agentCenter.wizard.mcpReviewPrefix',
    'settings.wecom.callbackLan',
    'agent.agentCenter.workflow.outputFormats.json',
    'agent.agentCenter.playbook.outputFormats.json',
    'settings.fontRegionMarkdown',
    'settings.skillsHub.review.import.kindUrl',
    'settings.assistantSourceCli',
    'conversation.taskBoard.remote.where.im',
    'settings.openAiApiModeChatCompletions',
    'settings.openAiApiModeResponses',
    'settings.sessionImport.sizeKb',
  ],
  'credential field names as the provider console shows them': [
    'settings.apiKey',
    'settings.apiKeyCount',
    'settings.speechToTextApiKey',
    'settings.speechToTextBaseUrl',
    'settings.assistant.botToken',
    'settings.assistant.slackBotToken',
    'settings.assistant.slackAppToken',
    'settings.assistant.discordBotToken',
    'settings.dingtalk.clientId',
    'settings.dingtalk.clientSecret',
    'settings.lark.appId',
    'settings.lark.appSecret',
    'settings.lark.verificationToken',
    'settings.lark.encryptKey',
    'settings.bedrock.profile',
    'settings.bedrock.authMethodProfile',
  ],
  'key names and sample values': [
    'conversation.commandQueue.enterShortcut',
    'conversation.commandQueue.addToQueueShortcut',
    'messages.export.fileNamePlaceholder',
    'settings.speechToTextBaseUrlPlaceholder',
  ],
};
const ALLOWED = new Set(Object.values(SAME_AS_ENGLISH).flat());

type Json = { [key: string]: Json | string };

const readLocale = (locale: string): Record<string, Json> =>
  Object.fromEntries(
    fs
      .readdirSync(path.join(localesDir, locale))
      .filter((file) => file.endsWith('.json'))
      .map((file) => [file.slice(0, -5), JSON.parse(fs.readFileSync(path.join(localesDir, locale, file), 'utf8'))])
  );

const flatten = (node: Json, prefix: string, out: Record<string, string> = {}): Record<string, string> => {
  for (const [key, value] of Object.entries(node)) {
    const full = `${prefix}.${key}`;
    if (typeof value === 'string') out[full] = value;
    else flatten(value, full, out);
  }
  return out;
};

const flatLocale = (locale: string): Record<string, string> =>
  Object.entries(readLocale(locale)).reduce<Record<string, string>>(
    (out, [module, data]) => flatten(data, module, out),
    {}
  );

/** Text an untranslated value would show, without interpolation tokens. */
const hasWords = (value: string): boolean => /[A-Za-z]{2,}/.test(value.replace(/\{\{[^}]+\}\}/g, ''));

describe('locale integrity (3.0 V10)', () => {
  it('no literal-dot key is shadowed by a nested key', () => {
    const shadowed: string[] = [];
    const visit = (node: Json, trail: string) => {
      for (const [key, value] of Object.entries(node)) {
        if (key.includes('.')) {
          let target: Json | string | undefined = node;
          for (const part of key.split('.')) {
            target = typeof target === 'object' ? target[part] : undefined;
          }
          if (target !== undefined) shadowed.push(`${trail}.${key}`);
        }
        if (typeof value === 'object') visit(value, `${trail}.${key}`);
      }
    };
    for (const locale of LOCALES) {
      for (const [module, data] of Object.entries(readLocale(locale))) visit(data, `${locale}/${module}`);
    }
    expect(shadowed).toEqual([]);
  });

  const english = flatLocale('en-US');
  const sameAsEnglish = Object.fromEntries(
    GUARDED_LOCALES.map((locale) => {
      const values = flatLocale(locale);
      return [locale, Object.keys(english).filter((key) => values[key] === english[key] && hasWords(english[key]))];
    })
  );

  it.each(GUARDED_LOCALES)('%s has no untranslated English values', (locale) => {
    const cognates = new Set(LOCALE_COGNATES[locale] ?? []);
    expect(sameAsEnglish[locale].filter((key) => !ALLOWED.has(key) && !cognates.has(key))).toEqual([]);
  });

  it('every non-English locale is guarded', () => {
    expect(LOCALES.filter((locale) => locale !== 'en-US').toSorted()).toEqual(GUARDED_LOCALES.toSorted());
  });

  it('every locale with cognates is guarded', () => {
    expect(Object.keys(LOCALE_COGNATES).filter((locale) => !GUARDED_LOCALES.includes(locale))).toEqual([]);
  });

  it.each(Object.keys(LOCALE_COGNATES))('%s cognate list has no stale or duplicate entries', (locale) => {
    const same = new Set(sameAsEnglish[locale]);
    const listed = LOCALE_COGNATES[locale];
    expect(listed.filter((key) => !same.has(key) || ALLOWED.has(key))).toEqual([]);
    expect(listed.length).toBe(new Set(listed).size);
  });

  it('the same-as-English allowlist has no stale entries', () => {
    const used = new Set(Object.values(sameAsEnglish).flat());
    expect([...ALLOWED].filter((key) => !used.has(key))).toEqual([]);
  });
});
