import Database from 'better-sqlite3';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = process.env.DB_PATH || path.join(__dirname, 'commute.db');
const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    telegram_user_id TEXT UNIQUE NOT NULL,
    telegram_username TEXT,
    session_token TEXT UNIQUE,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS commute_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    title TEXT NOT NULL,
    url TEXT,
    type TEXT NOT NULL DEFAULT 'link',
    telegram_update_id INTEGER UNIQUE,
    mix_position INTEGER,
    mix_date TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_items_user_mix
    ON commute_items(user_id, mix_date, mix_position);

  CREATE TABLE IF NOT EXISTS playlist_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    commute_item_id INTEGER NOT NULL REFERENCES commute_items(id) ON DELETE CASCADE,
    idx INTEGER NOT NULL,
    video_id TEXT NOT NULL,
    UNIQUE(commute_item_id, idx)
  );
  CREATE INDEX IF NOT EXISTS idx_playlist_entries_item ON playlist_entries(commute_item_id);
`);

const migrations = [
  'ALTER TABLE commute_items ADD COLUMN provider TEXT',
  'ALTER TABLE commute_items ADD COLUMN provider_id TEXT',
  'ALTER TABLE commute_items ADD COLUMN progress_seconds REAL NOT NULL DEFAULT 0',
  'ALTER TABLE commute_items ADD COLUMN duration_seconds REAL',
  'ALTER TABLE commute_items ADD COLUMN completed_at TEXT',
  'ALTER TABLE commute_items ADD COLUMN last_played_at TEXT',
  'ALTER TABLE commute_items ADD COLUMN playlist_current_index INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE commute_items ADD COLUMN playlist_count INTEGER',
  'ALTER TABLE commute_items ADD COLUMN playlist_title TEXT',
  'ALTER TABLE commute_items ADD COLUMN playlist_fetched_at TEXT',
];

for (const sql of migrations) {
  try {
    db.exec(sql);
  } catch (e) {
    if (!e.message.includes('duplicate column')) throw e;
  }
}

export function getOrCreateUser(telegramUserId, username) {
  const existing = db.prepare('SELECT * FROM users WHERE telegram_user_id = ?').get(telegramUserId);
  if (existing) return existing;

  const sessionToken = crypto.randomBytes(32).toString('hex');
  const info = db.prepare(
    'INSERT INTO users (telegram_user_id, telegram_username, session_token) VALUES (?, ?, ?)'
  ).run(telegramUserId, username, sessionToken);
  return db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
}

export function getUserBySession(sessionToken) {
  return db.prepare('SELECT * FROM users WHERE session_token = ?').get(sessionToken);
}

export function createLoginToken(telegramUserId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('UPDATE users SET session_token = ? WHERE telegram_user_id = ?').run(token, telegramUserId);
  return token;
}

export function addItem(userId, { title, url, type, telegramUpdateId, provider, providerId }) {
  if (telegramUpdateId) {
    const existing = db.prepare('SELECT id FROM commute_items WHERE telegram_update_id = ?').get(telegramUpdateId);
    if (existing) return existing;
  }

  const info = db.prepare(
    'INSERT INTO commute_items (user_id, title, url, type, telegram_update_id, provider, provider_id) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(userId, title, url || null, type, telegramUpdateId || null, provider || null, providerId || null);
  return db.prepare('SELECT * FROM commute_items WHERE id = ?').get(info.lastInsertRowid);
}

export function getItems(userId) {
  const today = new Date().toISOString().split('T')[0];
  return db.prepare(
    `SELECT * FROM commute_items
     WHERE user_id = ? AND completed_at IS NULL
     ORDER BY
       CASE WHEN mix_date = ? THEN mix_position ELSE 999999 END,
       created_at DESC`
  ).all(userId, today);
}

export function deleteItem(userId, itemId) {
  db.prepare('DELETE FROM commute_items WHERE id = ? AND user_id = ?').run(itemId, userId);
}

export function updateProgress(userId, itemId, progressSeconds, durationSeconds) {
  db.prepare(
    `UPDATE commute_items
     SET progress_seconds = ?, duration_seconds = ?, last_played_at = datetime('now')
     WHERE id = ? AND user_id = ?`
  ).run(progressSeconds, durationSeconds ?? null, itemId, userId);
}

export function markComplete(userId, itemId) {
  db.prepare(
    `UPDATE commute_items SET completed_at = datetime('now') WHERE id = ? AND user_id = ?`
  ).run(itemId, userId);
}

export function shuffleItems(userId) {
  const today = new Date().toISOString().split('T')[0];
  const items = db.prepare('SELECT id FROM commute_items WHERE user_id = ? AND completed_at IS NULL').all(userId);

  const shuffled = items.map(i => i.id).sort(() => Math.random() - 0.5);

  const update = db.prepare('UPDATE commute_items SET mix_position = ?, mix_date = ? WHERE id = ?');
  const tx = db.transaction(() => {
    shuffled.forEach((id, i) => update.run(i, today, id));
  });
  tx();
}

export function getFirstItem(userId) {
  const today = new Date().toISOString().split('T')[0];
  return db.prepare(
    `SELECT * FROM commute_items
     WHERE user_id = ? AND completed_at IS NULL
     ORDER BY
       CASE WHEN mix_date = ? THEN mix_position ELSE 999999 END,
       created_at DESC
     LIMIT 1`
  ).get(userId, today);
}

export function getPlaylistEntries(itemId) {
  return db.prepare('SELECT idx, video_id FROM playlist_entries WHERE commute_item_id = ? ORDER BY idx').all(itemId);
}

export function getPlaylistEntryAt(itemId, idx) {
  return db.prepare('SELECT video_id FROM playlist_entries WHERE commute_item_id = ? AND idx = ?').get(itemId, idx);
}

export function savePlaylistEntries(itemId, entries) {
  const insert = db.prepare('INSERT OR REPLACE INTO playlist_entries (commute_item_id, idx, video_id) VALUES (?, ?, ?)');
  const tx = db.transaction(() => {
    for (const entry of entries) {
      insert.run(itemId, entry.idx, entry.videoId);
    }
  });
  tx();
}

export function updatePlaylistProgress(userId, itemId, playlistIndex, progressSeconds, durationSeconds) {
  db.prepare(
    `UPDATE commute_items
     SET playlist_current_index = ?, progress_seconds = ?, duration_seconds = ?, last_played_at = datetime('now')
     WHERE id = ? AND user_id = ?`
  ).run(playlistIndex, progressSeconds, durationSeconds ?? null, itemId, userId);
}

export function updatePlaylistMeta(itemId, title, count) {
  db.prepare(
    `UPDATE commute_items SET playlist_title = ?, playlist_count = ?, playlist_fetched_at = datetime('now') WHERE id = ?`
  ).run(title, count, itemId);
}

export default db;
