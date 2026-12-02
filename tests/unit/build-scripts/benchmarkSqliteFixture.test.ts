/**
 * @license
 * Copyright 2026 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { seedSqliteHistory, SQLITE_FIXTURE_TITLE } from '../../../scripts/startup-bench/sqliteFixture';

async function withSandbox(run: (profile: string, db: DatabaseSync) => Promise<void>) {
  const root = mkdtempSync(join(tmpdir(), 'workmate-sqlite-fixture-'));
  const dir = join(root, 'csbu-workmate');
  mkdirSync(dir);
  const db = new DatabaseSync(join(dir, 'aionui-backend.db'));
  try {
    db.exec(`
      CREATE TABLE conversations (id TEXT PRIMARY KEY, name TEXT);
      CREATE TABLE messages (
        id TEXT PRIMARY KEY, conversation_id TEXT, msg_id TEXT, type TEXT, content TEXT,
        position TEXT, status TEXT, hidden INTEGER, created_at INTEGER
      );
    `);
    db.prepare('INSERT INTO conversations VALUES (?, ?)').run('safe', SQLITE_FIXTURE_TITLE);
    db.prepare('INSERT INTO conversations VALUES (?, ?)').run('other', 'Normal conversation');
    await run(root, db);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
}

const count = (db: DatabaseSync) => db.prepare('SELECT COUNT(*) AS count FROM messages').get()?.count;

describe('SQLite history benchmark fixture', () => {
  it('writes normal ordered message rows for Core pagination', async () => {
    await withSandbox(async (profile, db) => {
      await seedSqliteHistory(profile, 'safe', ['synthetic prompt', 'synthetic reply']);
      const rows = db.prepare('SELECT content, position FROM messages ORDER BY created_at').all();
      expect(rows).toEqual([
        { content: '{"content":"synthetic prompt"}', position: 'right' },
        { content: '{"content":"synthetic reply"}', position: 'left' },
      ]);
    });
  });

  it('leaves non-fixture conversations unchanged', async () => {
    await withSandbox(async (profile, db) => {
      await expect(seedSqliteHistory(profile, 'other', ['overwrite'])).rejects.toThrow('non-fixture');
      expect(count(db)).toBe(0);
    });
  });

  it('refuses a second seed and keeps the existing rows', async () => {
    await withSandbox(async (profile, db) => {
      await seedSqliteHistory(profile, 'safe', ['first']);
      await expect(seedSqliteHistory(profile, 'safe', ['second'])).rejects.toThrow('nonempty');
      expect(count(db)).toBe(1);
    });
  });
});
