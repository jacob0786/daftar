// Node 24+: node --test tests/turso-sync.test.mjs
// Use the real Daftar database and sync modules; SQLite stands in for both Expo's
// adapter and the remote Hrana service. No network or credentials are needed.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, test } from 'node:test';

const local = new DatabaseSync(':memory:');
let remote;
let beforePush;
const binding = (x) => x == null ? { type: 'null' } :
  typeof x === 'number' ? { type: 'integer', value: String(x) } : { type: 'text', value: x };

globalThis.daftarTestDb = {
  execAsync: async (sql) => local.exec(sql),
  getFirstAsync: async (sql, args = []) => local.prepare(sql).get(...args) ?? null,
  getAllAsync: async (sql, args = []) => local.prepare(sql).all(...args),
  runAsync: async (sql, args = []) => local.prepare(sql).run(...args),
  withTransactionAsync: async (fn) => {
    local.exec('BEGIN');
    try { await fn(); local.exec('COMMIT'); }
    catch (e) { local.exec('ROLLBACK'); throw e; }
  },
};

const root = new URL('../src/', import.meta.url);
const modules = {
  'expo-crypto': 'export const randomUUID = () => globalThis.crypto.randomUUID()',
  'expo-sqlite': 'export const openDatabaseAsync = async () => globalThis.daftarTestDb',
  '@/lib/secure': 'export const secureGet = async key => key; export const secureDelete = async () => {}; export const secureSet = async () => {};',
  '@/lib/vault': 'export const isUnlocked = () => false; export const keyStillFits = async () => true; export const lockedNoteCount = async () => 0; export const lockNow = () => {};',
};
registerHooks({
  resolve(name, ctx, next) {
    if (Object.hasOwn(modules, name)) return { url: 'data:text/javascript,' + encodeURIComponent(modules[name]), shortCircuit: true };
    if (name.startsWith('@/')) return next(new URL(name.slice(2) + '.ts', root).href, ctx);
    return next(name, ctx);
  },
});
const { getDb } = await import('../src/db/database.ts');
const { syncNow } = await import('../src/sync/turso.ts');
await getDb();

function note(db, fields = {}) {
  const isRemote = db === remote;
  const row = { id: 'original', title: 'Synthetic note', body: 'Base', updated_at: 10, created_at: 1, edited_at: 10,
    kind: 'text', items: '[]', labels: '[]', format: 'plain', status: 'active', pinned: 0, locked: 0, deleted: 0,
    ...(isRemote ? { synced_at: Date.now() } : { dirty: 0, sync_base_at: 10 }), ...fields };
  db.prepare(`INSERT OR REPLACE INTO notes (${Object.keys(row).join(',')}) VALUES (${Object.keys(row).map(() => '?').join(',')})`).run(...Object.values(row));
}
const all = (db) => db.prepare('SELECT * FROM notes ORDER BY id').all();
const original = (db) => all(db).find((r) => r.id === 'original');
const copies = (db) => all(db).filter((r) => r.id.startsWith('conflict-'));
const remoteClock = () => Date.now() + 2000;

beforeEach(async () => {
  local.exec('DELETE FROM notes; DELETE FROM meta; DELETE FROM labels');
  remote?.close();
  remote = new DatabaseSync(':memory:');
  beforePush = undefined;
  globalThis.fetch = async (_url, opts) => {
    const results = JSON.parse(opts.body).requests.map(({ type, stmt }) => {
      if (type === 'close') return { type: 'ok' };
      try {
        if (beforePush && stmt.sql.startsWith('INSERT INTO notes')) {
          const callback = beforePush;
          beforePush = undefined;
          callback();
        }
        const query = remote.prepare(stmt.sql);
        const args = (stmt.args ?? []).map(({ type, value }) => type === 'null' ? null : type === 'integer' ? Number(value) : value);
        const cols = query.columns().map(({ name }) => ({ name }));
        const rows = cols.length ? query.all(...args).map(row => cols.map(({ name }) => binding(row[name]))) : [];
        const affected_row_count = cols.length ? 0 : Number(query.run(...args).changes);
        return { type: 'ok', response: { result: { cols, rows, affected_row_count } } };
      } catch (e) { return { type: 'error', error: { message: e.message } }; }
    });
    return { ok: true, json: async () => ({ results }) };
  };
  await syncNow(); // Create the real remote schema against in-memory SQLite.
});

test('the overlapping pull does not fork a note edited only on this device', async () => {
  note(remote);
  await syncNow();
  local.prepare("UPDATE notes SET body = 'Local edit', updated_at = 11, dirty = 1 WHERE id = 'original'").run();
  assert.equal((await syncNow()).conflicts, 0);
  assert.equal((await syncNow()).conflicts, 0);
  assert.equal(original(remote).body, 'Local edit');
  assert.equal(original(local).sync_base_at, 11);
  assert.equal(copies(remote).length, 0);
});

test('an unknown legacy base preserves one copy without multiplying it', async () => {
  note(local, { body: 'Local draft', updated_at: 20, dirty: 1, sync_base_at: null });
  note(remote, { body: 'Remote version' });
  assert.equal((await syncNow()).conflicts, 1);
  assert.equal((await syncNow()).conflicts, 0);
  assert.equal(original(remote).body, 'Local draft');
  assert.deepEqual(copies(remote).map(x => x.body), ['Remote version']);
});

test('two actual edits preserve both, even when the remote changes after pull', async () => {
  note(local, { body: 'Local edit', updated_at: 30, dirty: 1 });
  note(remote);
  beforePush = () => note(remote, { body: 'Other device edit', updated_at: 20 });
  assert.equal((await syncNow()).conflicts, 1);
  assert.equal(original(remote).body, 'Local edit');
  assert.deepEqual(copies(remote).map(x => x.body), ['Other device edit']);
  assert.equal((await syncNow()).conflicts, 0);
});

test('a repeated losing snapshot does not overwrite or resurrect its deleted conflict copy', async () => {
  note(local, { body: 'Local edit', updated_at: 30, dirty: 1 });
  note(remote, { body: 'Other edit', updated_at: 20 });
  await syncNow();
  assert.equal(copies(remote).length, 1);
  const savedId = copies(remote)[0].id;
  remote.prepare("UPDATE notes SET deleted = 1, body = '', updated_at = updated_at + 1, synced_at = ? WHERE id = ?").run(remoteClock(), savedId);
  local.prepare('DELETE FROM notes WHERE id = ?').run(savedId);
  // A second device has not pulled the tombstone yet and reaches the same conflict.
  note(local, { body: 'Local edit', updated_at: 35, dirty: 1 });
  note(remote, { body: 'Other edit', updated_at: 20, synced_at: remoteClock() + 3000 });
  remote.prepare('UPDATE notes SET synced_at = 0 WHERE id = ?').run(savedId);
  await syncNow();
  assert.equal(copies(remote).length, 1);
  assert.equal(copies(remote)[0].deleted, 1);
  assert.equal(copies(local)[0].deleted, 1);
});

test('simultaneous text edits sharing a timestamp preserve both versions', async () => {
  note(remote, { body: 'Remote edit', updated_at: 20 });
  note(local, { body: 'Local edit', updated_at: 20, dirty: 1 });
  assert.equal((await syncNow()).conflicts, 1);
  assert.deepEqual(all(remote).map(x => x.body).sort(), ['Local edit', 'Remote edit']);
});

test('a stale encrypted version is recognised without decrypting any payload', async () => {
  note(remote, { body: '', locked: 1, cipher: 'older-sealed-content' });
  await syncNow();
  local.prepare("UPDATE notes SET cipher = 'new-sealed-content', updated_at = 11, dirty = 1 WHERE id = 'original'").run();
  assert.equal((await syncNow()).conflicts, 0);
  assert.equal(original(remote).cipher, 'new-sealed-content');
  assert.equal(copies(remote).length, 0);
});

test('two genuine checklist edits still merge', async () => {
  note(local, { kind: 'checklist', items: '[{"id":"local","text":"A","done":false}]', updated_at: 30, dirty: 1 });
  note(remote, { kind: 'checklist', items: '[{"id":"remote","text":"B","done":false}]', updated_at: 20 });
  await syncNow();
  assert.deepEqual(JSON.parse(original(remote).items).map(x => x.id), ['local', 'remote']);
  assert.equal(copies(remote).length, 0);
});

test('a second local edit made while uploading stays dirty on the new base', async () => {
  note(local, { body: 'First edit', updated_at: 11, dirty: 1 });
  note(remote);
  beforePush = () => local.prepare("UPDATE notes SET updated_at = 12, body = 'Second edit'").run();
  await syncNow();
  assert.equal(original(local).dirty, 1);
  assert.equal(original(local).sync_base_at, 11);
  assert.equal(original(remote).body, 'First edit');
  assert.equal((await syncNow()).conflicts, 0);
  assert.equal(original(remote).body, 'Second edit');
});

test('upgrading a v2 database preserves every existing note and conflict copy', async () => {
  note(local, { body: 'Saved' });
  note(local, { id: 'unsynced', body: 'Unsent changes', dirty: 1 });
  note(local, { id: 'old-copy', title: 'Synthetic note (conflict copy)', body: 'Kept for review' });
  local.exec('ALTER TABLE notes DROP COLUMN sync_base_at; PRAGMA user_version = 2;');
  await (await import('../src/db/database.ts?upgrade')).getDb();
  assert.deepEqual(all(local).map(x => [x.id, x.body, x.dirty, x.sync_base_at]), [
    ['old-copy', 'Kept for review', 0, 10],
    ['original', 'Saved', 0, 10],
    ['unsynced', 'Unsent changes', 1, null],
  ]);
});

test('initial sync fetches every note when a batch shares one server timestamp', async () => {
  const syncedAt = 10000;
  remote.exec('BEGIN');
  for (let i = 0; i < 601; i++) note(remote, { id: `bulk-${String(i).padStart(4, '0')}`, synced_at: syncedAt });
  remote.exec('COMMIT');
  assert.equal((await syncNow()).pulled, 601);
  assert.equal(all(local).length, 601);
  assert.equal((await syncNow()).pulled, 0);
  assert.equal(all(local).length, 601);
});

test('pulls later timestamps after a full page and a timestamp tie', async () => {
  remote.exec('BEGIN');
  for (let i = 0; i < 305; i++) note(remote, { id: `bulk-${String(i).padStart(4, '0')}`, synced_at: i < 299 ? 10000 : i < 303 ? 10001 : 16000 });
  remote.exec('COMMIT');
  assert.equal((await syncNow()).pulled, 305);
  assert.equal(all(local).length, 305);
  assert.equal((await syncNow()).pulled, 0);
});
