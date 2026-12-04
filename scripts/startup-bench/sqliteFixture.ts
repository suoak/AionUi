/**
 * @license
 * Copyright 2026 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { lstatSync, realpathSync } from 'node:fs';
import path from 'node:path';

export const SQLITE_FIXTURE_TITLE = 'WorkMate synthetic SQLite history benchmark';

export function sqliteFixtureMessageId(conversationId: string, index: number): string {
  return `benchmark-${conversationId}-${String(index).padStart(4, '0')}`;
}

/** Populate only a new synthetic conversation in the runner's disposable Core database. */
export async function seedSqliteHistory(
  profile: string,
  conversationId: string,
  messages: readonly string[]
): Promise<void> {
  const root = realpathSync(profile);
  const candidate = path.join(root, 'csbu-workmate', 'aionui-backend.db');
  if (!lstatSync(candidate).isFile() || realpathSync(candidate) !== candidate) {
    throw new Error('SQLite history benchmark: refusing to write through a diverted database path.');
  }
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(candidate);
  let inTransaction = false;
  try {
    db.exec('PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE;');
    inTransaction = true;
    const conversation = db.prepare('SELECT name FROM conversations WHERE id = ?').get(conversationId);
    const existing = db.prepare('SELECT COUNT(*) AS count FROM messages WHERE conversation_id = ?').get(conversationId);
    if (conversation?.name !== SQLITE_FIXTURE_TITLE || existing?.count !== 0) {
      throw new Error('SQLite history benchmark: refusing to modify a nonempty or non-fixture conversation.');
    }

    const insert = db.prepare(
      "INSERT INTO messages (id, conversation_id, msg_id, type, content, position, status, hidden, created_at) VALUES (?, ?, ?, 'text', ?, ?, 'finish', 0, ?)"
    );
    const start = Date.now() - messages.length * 1000;
    for (const [index, message] of messages.entries()) {
      const id = sqliteFixtureMessageId(conversationId, index);
      insert.run(
        id,
        conversationId,
        id,
        JSON.stringify({ content: message }),
        index % 2 ? 'left' : 'right',
        start + index * 1000
      );
    }
    db.exec('COMMIT');
    inTransaction = false;
  } finally {
    if (inTransaction) db.exec('ROLLBACK');
    db.close();
  }
}
