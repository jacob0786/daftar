import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

import { emitChange, getDb, getMeta, setMeta, toNote, type NoteRow } from '@/db/database';
import type { ChecklistItem } from '@/db/types';
import { secureDelete, secureGet, secureSet } from '@/lib/secure';
import { foldForSearch } from '@/lib/text';
import { isUnlocked, keyStillFits, lockedNoteCount, lockNow } from '@/lib/vault';

// --- Credentials: typed in Settings, kept in the device's secure storage ---
const URL_KEY = 'turso.url';
const TOKEN_KEY = 'turso.token';

export async function getCredentials() {
  const url = await secureGet(URL_KEY);
  const token = await secureGet(TOKEN_KEY);
  return url && token ? { url, token } : null;
}

export async function saveCredentials(url: string, token: string) {
  await secureSet(URL_KEY, url.trim());
  await secureSet(TOKEN_KEY, token.trim());
}

export async function clearCredentials() {
  await secureDelete(URL_KEY);
  await secureDelete(TOKEN_KEY);
}

// Accept the address in any form people paste it:
// libsql://name-org.turso.io, https://..., or just name-org.turso.io -> https://name-org.turso.io
export function httpBase(url: string) {
  const host = url
    .replace(/\s+/g, '') // stray spaces or line breaks from copy-paste
    .replace(/^(libsql|wss?|https?):\/\//i, '') // drop whatever prefix was typed
    .replace(/\/.*$/, ''); // drop any path after the address
  return `https://${host}`;
}

// --- Minimal client for Turso's HTTP API (Hrana v2 pipeline) ---
type Value = string | number | null;
type Stmt = { sql: string; args?: Value[] };
type Rows = Record<string, Value>[] & { affected: number };

function encodeArg(v: Value) {
  if (v === null || v === undefined) return { type: 'null' };
  if (typeof v === 'number') return Number.isInteger(v) ? { type: 'integer', value: String(v) } : { type: 'float', value: v };
  return { type: 'text', value: v };
}

function decodeCell(c: { type: string; value?: string | number }): Value {
  if (c.type === 'null') return null;
  if (c.type === 'integer') return Number(c.value);
  if (c.type === 'float') return Number(c.value);
  return (c.value as string) ?? null;
}

async function pipeline(creds: { url: string; token: string }, stmts: Stmt[]): Promise<Rows[]> {
  let res: Response;
  try {
    res = await fetch(`${httpBase(creds.url)}/v2/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${creds.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requests: [
          ...stmts.map((s) => ({ type: 'execute', stmt: { sql: s.sql, args: (s.args ?? []).map(encodeArg) } })),
          { type: 'close' },
        ],
      }),
    });
  } catch {
    throw new SyncError("Couldn't reach Turso. Check your connection and the database address.");
  }
  if (res.status === 401 || res.status === 403) throw new SyncError('Turso rejected the token. Check it in Settings.');
  if (!res.ok) throw new SyncError(`Turso returned ${res.status}.`);
  const json = await res.json();
  return (json.results as any[]).slice(0, stmts.length).map((r) => {
    if (r.type === 'error') throw new SyncError(r.error?.message ?? 'Turso query failed.');
    const result = r.response.result;
    const cols: string[] = result.cols.map((c: { name: string }) => c.name);
    const rows = (result.rows as any[][]).map((row) => Object.fromEntries(row.map((cell, i) => [cols[i], decodeCell(cell)]))) as Rows;
    rows.affected = Number(result.affected_row_count ?? 0);
    return rows;
  });
}

export class SyncError extends Error {}

// Server clock in ms, so pull order never depends on device clocks
const SERVER_NOW = "CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)";

const REMOTE_SCHEMA: Stmt[] = [
  { sql: `CREATE TABLE IF NOT EXISTS notes (id TEXT PRIMARY KEY, title TEXT, body TEXT, kind TEXT, items TEXT,
      color INTEGER, labels TEXT, status TEXT, pinned INTEGER, locked INTEGER, cipher TEXT,
      created_at INTEGER, updated_at INTEGER, deleted INTEGER, synced_at INTEGER)` },
  { sql: 'CREATE INDEX IF NOT EXISTS notes_synced ON notes (synced_at)' },
  { sql: 'CREATE TABLE IF NOT EXISTS labels (id TEXT PRIMARY KEY, name TEXT, updated_at INTEGER, deleted INTEGER, synced_at INTEGER)' },
  { sql: 'CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT, updated_at INTEGER, synced_at INTEGER)' },
];
// Columns added in version 2. Each runs on its own: another device may have added it already.
const REMOTE_V2 = ['edited_at INTEGER', 'date_at INTEGER', 'format TEXT'];

const NOTE_COLS = ['id', 'title', 'body', 'kind', 'items', 'color', 'labels', 'status', 'pinned', 'locked', 'cipher',
  'format', 'date_at', 'created_at', 'edited_at', 'updated_at', 'deleted'];

// Newest version wins on the server: the row only changes when the incoming copy is newer
function upsertSql(table: string, cols: string[], key: string) {
  const sets = cols.filter((c) => c !== key).map((c) => `${c} = excluded.${c}`).join(', ');
  return `INSERT INTO ${table} (${cols.join(', ')}, synced_at) VALUES (${cols.map(() => '?').join(', ')}, ${SERVER_NOW})
    ON CONFLICT(${key}) DO UPDATE SET ${sets}, synced_at = ${SERVER_NOW} WHERE excluded.updated_at > ${table}.updated_at`;
}

// Do not overwrite a note that changed after our pull, even if the local clock is ahead.
const notePushSql = `INSERT INTO notes (${NOTE_COLS.join(', ')}, synced_at)
  VALUES (${NOTE_COLS.map(() => '?').join(', ')}, ${SERVER_NOW})
  ON CONFLICT(id) DO UPDATE SET ${NOTE_COLS.slice(1).map((c) => `${c} = excluded.${c}`).join(', ')}, synced_at = ${SERVER_NOW}
  WHERE notes.updated_at = ? AND excluded.updated_at > notes.updated_at`;

// --- One full sync: pull first (so clashes are caught), then push local changes ---
let running: Promise<SyncResult> | null = null;
export type SyncResult = { pushed: number; pulled: number; conflicts: number };

export function syncNow(): Promise<SyncResult> {
  if (!running) running = doSync().finally(() => (running = null));
  return running;
}

async function ensureSchema(creds: { url: string; token: string }) {
  const v = await getMeta('sync.schema');
  if (v === '2') return;
  if (v !== '1') await pipeline(creds, REMOTE_SCHEMA);
  for (const col of REMOTE_V2) {
    await pipeline(creds, [{ sql: `ALTER TABLE notes ADD COLUMN ${col}` }]).catch(() => {}); // already there
  }
  await setMeta('sync.schema', '2');
}

async function doSync(): Promise<SyncResult> {
  const creds = await getCredentials();
  if (!creds) throw new SyncError('Add your Turso database in Settings to sync.');
  const db = await getDb();
  await ensureSchema(creds);

  // 1. Pull anything the server saw after our last pull (5 s overlap; applying is idempotent)
  let pulled = 0;
  let conflicts = 0;
  const since = Number((await getMeta('sync.cursor')) ?? '0');
  let cursor = since;
  // Several rows can have the same server-millisecond timestamp. Continue
  // from the last id within that timestamp rather than skipping the rest.
  let cursorId: string | null = null;
  // On a device's very first sync, an existing synced lock beats one just set up here (see below)
  const firstSync = !(await getMeta('sync.last'));
  const lockedHere = await lockedNoteCount();
  const checkBefore = await getMeta('vault.check');
  for (;;) {
    const [rows, lbls, mts] = await pipeline(creds, [
      { sql: `SELECT ${NOTE_COLS.join(', ')}, synced_at FROM notes WHERE (synced_at, id) > (?, ?) ORDER BY synced_at, id LIMIT 300`, args: [cursor, cursorId] },
      { sql: 'SELECT id, name, updated_at, deleted, synced_at FROM labels WHERE synced_at > ?', args: [since] },
      { sql: 'SELECT key, value, updated_at, synced_at FROM meta WHERE synced_at > ?', args: [since] },
    ]);
    // First sync and the server has a different lock: keep the server's, or newest-wins would overwrite
    // it and the synced locked notes could never be opened again
    if (firstSync && cursor === since) {
      const localSalt = await getMeta('vault.salt');
      const serverLock = mts.filter((m) => m.key === 'vault.salt' || m.key === 'vault.check');
      const serverSalt = serverLock.find((m) => m.key === 'vault.salt')?.value;
      if (localSalt && serverSalt && serverSalt !== localSalt) {
        if (lockedHere) throw new SyncError("This device's lock is different from your synced one. Sync is paused to protect your locked notes.");
        for (const m of serverLock) {
          await db.runAsync('UPDATE meta SET value = ?, updated_at = ?, dirty = 0 WHERE key = ?', [m.value, m.updated_at, m.key]);
        }
        lockNow();
      }
    }
    await db.withTransactionAsync(async () => {
      for (const r of rows) {
        const outcome = await applyRemoteNote(r);
        if (outcome !== 'same') pulled += 1;
        if (outcome === 'conflict') conflicts += 1;
      }
      if (cursor === since) {
        for (const l of lbls) {
          await db.runAsync(
            `INSERT INTO labels (id, name, updated_at, deleted, dirty) VALUES (?, ?, ?, ?, 0)
             ON CONFLICT(id) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at, deleted = excluded.deleted
             WHERE excluded.updated_at > labels.updated_at`,
            [l.id, l.name, l.updated_at, l.deleted],
          );
        }
        for (const m of mts) {
          await db.runAsync(
            `INSERT INTO meta (key, value, updated_at, dirty) VALUES (?, ?, ?, 0)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
             WHERE excluded.updated_at > meta.updated_at`,
            [m.key, m.value, m.updated_at],
          );
        }
      }
    });
    if (rows.length) {
      cursor = Number(rows[rows.length - 1].synced_at);
      cursorId = rows[rows.length - 1].id as string;
    }
    if (rows.length < 300) break;
  }

  // Another device changed the passphrase: forget the old key, so nothing is locked with it again
  if (isUnlocked() && (await getMeta('vault.check')) !== checkBefore && !(await keyStillFits())) lockNow();

  // 2. Push notes. If the server refused some (another device saved a newer copy a moment ago),
  //    fetch those, settle the clash the same way as a pull, and push once more.
  let { pushed, refused } = await pushNotes(creds);
  if (refused.length) {
    const [server] = await pipeline(creds, [
      { sql: `SELECT ${NOTE_COLS.join(', ')} FROM notes WHERE id IN (${refused.map(() => '?').join(', ')})`, args: refused },
    ]);
    await db.withTransactionAsync(async () => {
      for (const r of server) if ((await applyRemoteNote(r)) === 'conflict') conflicts += 1;
    });
    pulled += server.length;
    pushed += (await pushNotes(creds)).pushed;
  }

  // 3. Push labels and synced settings
  const labels = await db.getAllAsync<Record<string, Value>>('SELECT id, name, updated_at, deleted FROM labels WHERE dirty = 1');
  const metas = await db.getAllAsync<Record<string, Value>>('SELECT key, value, updated_at FROM meta WHERE dirty = 1');
  if (labels.length || metas.length) {
    await pipeline(creds, [
      ...labels.map((r) => ({ sql: upsertSql('labels', ['id', 'name', 'updated_at', 'deleted'], 'id'), args: [r.id, r.name, r.updated_at, r.deleted] })),
      ...metas.map((r) => ({ sql: upsertSql('meta', ['key', 'value', 'updated_at'], 'key'), args: [r.key, r.value, r.updated_at] })),
    ]);
    await db.runAsync('UPDATE labels SET dirty = 0 WHERE dirty = 1');
    await db.runAsync('UPDATE meta SET dirty = 0 WHERE dirty = 1');
  }

  await setMeta('sync.cursor', String(Math.max(since, cursor - 5000)));
  await setMeta('sync.last', String(Date.now()));
  if (pulled) emitChange();
  return { pushed, pulled, conflicts };
}

// Push every note waiting to sync, in batches of roughly 400 KB
async function pushNotes(creds: { url: string; token: string }) {
  const db = await getDb();
  let pushed = 0;
  const refused: string[] = [];
  const dirty = await db.getAllAsync<Record<string, Value>>(`SELECT ${NOTE_COLS.join(', ')}, sync_base_at FROM notes WHERE dirty = 1`);
  for (let i = 0; i < dirty.length; ) {
    const batch: Record<string, Value>[] = [];
    let size = 0;
    while (i < dirty.length && (batch.length === 0 || size < 400_000)) {
      const row = dirty[i++];
      size += String(row.body ?? '').length + String(row.items ?? '').length + String(row.cipher ?? '').length;
      batch.push(row);
    }
    const results = await pipeline(creds, batch.map((r) => ({ sql: notePushSql, args: [...NOTE_COLS.map((c) => r[c]), r.sync_base_at] })));
    for (let k = 0; k < batch.length; k++) {
      if (results[k].affected === 0) {
        refused.push(batch[k].id as string);
        continue;
      }
      const { id, updated_at } = batch[k];
      // An edit made during upload still needs to go up, but starts from the just-accepted version.
      await db.runAsync('UPDATE notes SET sync_base_at = ?, dirty = CASE WHEN updated_at = ? THEN 0 ELSE dirty END WHERE id = ?', [updated_at, updated_at, id]);
      pushed += 1;
    }
  }
  return { pushed, refused };
}

// --- Applying one server row ---
// No local edits waiting: the newer copy wins.
// Local edits waiting AND the server changed too (both edited while apart):
//   - same words on both sides: keep the newer one, nothing lost
//   - two checklists: merge them, so items added on either device are all kept
//   - anything else: the newer version stays, the other is saved beside it as "(conflict copy)"
async function applyRemoteNote(r: Record<string, Value>): Promise<'same' | 'applied' | 'conflict'> {
  const db = await getDb();
  const local = await db.getFirstAsync<NoteRow>('SELECT * FROM notes WHERE id = ?', [r.id as string]);
  const remote = rowFromRemote(r);
  const remoteUpdated = remote.updated_at;

  if (!local) {
    await writeRemote(r);
    return 'applied';
  }

  const base = local.sync_base_at;
  if (base != null && remoteUpdated < base) return 'same';
  if (local.updated_at === remoteUpdated && samePayload(local, remote)) {
    await db.runAsync('UPDATE notes SET dirty = 0, sync_base_at = ? WHERE id = ? AND updated_at = ?', [remoteUpdated, local.id, local.updated_at]);
    return 'same';
  }
  if (!local.dirty) {
    if (local.updated_at > remoteUpdated) return 'same';
    await writeRemote(r);
    return 'applied';
  }

  // The same conflict may have been saved by the other device first. Adopt its copy
  // (including a deletion) only if this device hasn't changed its generated snapshot.
  const generated = /^conflict-[a-f0-9]{64}-([a-f0-9]{64})$/.exec(local.id);
  if (base == null && generated && generated[1] === fingerprint(local)) {
    await writeRemote(r);
    return 'applied';
  }

  const bump = Math.max(local.updated_at, remoteUpdated) + 1;
  const keepLocal = () => db.runAsync('UPDATE notes SET updated_at = ?, sync_base_at = ? WHERE id = ?', [bump, remoteUpdated, local.id]);

  // Pull deliberately overlaps. Seeing the version we edited from again is not a conflict.
  if (base != null && remoteUpdated === base) {
    if (local.updated_at <= remoteUpdated) await keepLocal();
    return 'same';
  }

  // Both sides changed (or an older install has an unknown starting version). Edits beat deletes.
  if (remote.deleted && !local.deleted) {
    await keepLocal();
    return 'conflict';
  }
  if (local.deleted && !remote.deleted) {
    await writeRemote(r);
    return 'applied';
  }
  if (sameWords(local, remote) || (local.deleted && remote.deleted)) {
    if (remoteUpdated >= local.updated_at) {
      await writeRemote(r);
      return 'applied';
    }
    await keepLocal();
    return 'same';
  }

  // Keep the same winner on both devices even if their timestamps match.
  const remoteNewer = remoteUpdated > local.updated_at ||
    (remoteUpdated === local.updated_at && fingerprint(remote) > fingerprint(local));

  // Two open checklists: merge items by id, newer side's wording and order first
  if (local.kind === 'checklist' && remote.kind === 'checklist' && !local.locked && !remote.locked) {
    const localItems = JSON.parse(local.items || '[]') as ChecklistItem[];
    const remoteItems = JSON.parse(remote.items || '[]') as ChecklistItem[];
    const [first, second] = remoteNewer ? [remoteItems, localItems] : [localItems, remoteItems];
    const ids = new Set(first.map((i) => i.id));
    const merged = [...first, ...second.filter((i) => !ids.has(i.id))];
    const winner = remoteNewer ? remote : local;
    await writeRow({ ...winner, items: JSON.stringify(merged), updated_at: bump, edited_at: Math.max(local.edited_at, remote.edited_at) }, 1, 0, remoteUpdated);
    return 'conflict';
  }

  const older = remoteNewer ? local : remote;
  if (remoteNewer) await writeRemote(r);
  else await keepLocal();
  const now = Date.now();
  const copy = { ...older, title: `${older.title || 'Untitled'} (conflict copy)`, created_at: now, updated_at: now, deleted: 0 };
  // Ignore repeats rather than overwriting a previously edited or deleted conflict copy.
  await writeRow({ ...copy, id: `conflict-${digest(local.id)}-${fingerprint(copy)}` }, 1, 0, null, true);
  return 'conflict';
}

function sameWords(local: NoteRow, remote: NoteRow) {
  return local.title === remote.title && local.body === remote.body && local.items === remote.items
    && local.cipher === remote.cipher && local.kind === remote.kind && local.locked === remote.locked
    && !!local.deleted === !!remote.deleted;
}

function payload(row: NoteRow) {
  return JSON.stringify([row.title, row.body, row.items, row.cipher, row.kind, row.locked,
    row.format, row.color, row.labels, row.status, row.pinned, row.date_at, !!row.deleted]);
}
const samePayload = (a: NoteRow, b: NoteRow) => payload(a) === payload(b);
const digest = (value: string) => bytesToHex(sha256(utf8ToBytes(value)));
const fingerprint = (row: NoteRow) => digest(payload(row));

// Server row -> local row shape (older app versions don't send the newer columns)
function rowFromRemote(r: Record<string, Value>): NoteRow {
  return {
    id: r.id as string, title: (r.title as string) ?? '', body: (r.body as string) ?? '', kind: (r.kind as string) ?? 'text',
    items: (r.items as string) || '[]', color: (r.color as number | null) ?? null, labels: (r.labels as string) || '[]',
    status: (r.status as string) ?? 'active', pinned: Number(r.pinned ?? 0), locked: Number(r.locked ?? 0),
    cipher: (r.cipher as string | null) ?? null, format: (r.format as string) || 'plain', date_at: (r.date_at as number | null) ?? null,
    created_at: Number(r.created_at), edited_at: Number(r.edited_at ?? r.updated_at), updated_at: Number(r.updated_at),
    deleted: Number(r.deleted ?? 0), seen: 0, dirty: 0,
  };
}

async function writeRemote(r: Record<string, Value>) {
  const row = rowFromRemote(r);
  await writeRow(row, 0, 0, row.updated_at);
}

async function writeRow(row: NoteRow, dirty: 0 | 1, seen: 0 | 1, base: number | null, insertOnly = false) {
  const db = await getDb();
  const n = toNote(row);
  const search = row.deleted ? '' : foldForSearch(`${n.title}\n${n.locked ? '' : [n.body, ...n.items.map((i) => i.text)].join('\n')}`);
  await db.runAsync(
    `INSERT INTO notes (${NOTE_COLS.join(', ')}, search, dirty, seen, sync_base_at)
     VALUES (${NOTE_COLS.map(() => '?').join(', ')}, ?, ?, ?, ?)
     ON CONFLICT(id) ${insertOnly ? 'DO NOTHING' : `DO UPDATE SET ${NOTE_COLS.slice(1).map((c) => `${c} = excluded.${c}`).join(', ')},
       search = excluded.search, dirty = excluded.dirty, seen = excluded.seen, sync_base_at = excluded.sync_base_at`}`,
    [...NOTE_COLS.map((c) => (row as unknown as Record<string, Value>)[c] ?? null), search, dirty, seen, base],
  );
}

// Quick check used by the Settings screen before saving credentials
export async function testConnection(url: string, token: string) {
  await pipeline({ url, token }, [{ sql: 'SELECT 1' }]);
}
