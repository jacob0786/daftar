# Historical sync recovery — draft for review

PR #5 fixed paging when multiple server note rows share one millisecond. It
does not recover rows already skipped before a device advanced its saved sync
cursor. This is a possible historical gap, not evidence any actual user's
notes are affected. Normal sync is not a diagnostic: it also pushes local
changes.

## Proposed Settings flow (not implemented)

1. **Check for missing synced notes** — explicit tap; use only the device's
   existing configured Turso database. Page an inventory by unique ID,
   selecting ID, version, deleted/locked flags only. Compare against *all*
   local IDs, including tombstones; show aggregate counts only. Do not
   fetch note contents or write to either database. Distinguish missing
   active, deleted, and locked records; optionally report newer server
   versions of the same IDs separately, never as missing notes.
2. If active, unlocked notes are missing, show the count and offer
   **Recover missing notes** as a separate explicit confirmation. Explain
   that it downloads only absent records and neither uploads nor replaces
   existing local edits. Keep the candidate IDs/versions only in memory.
3. Recovery must use the same database/profile and an exclusive operation
   relative to automatic sync. Revalidate the preview against current ID,
   version and active/unlocked status at fetch time; skip changed, deleted
   or locked candidates and anything now present locally. Use the existing
   application row parsing and search indexing with insert-only semantics,
   clean state and the observed remote version as the local base. Do not
   change the normal cursor, last-sync marker, labels, vault or settings;
   do not push. Refresh the list after successful local inserts.
4. On interruption, report the actual number inserted, preserve completed
   inserts, and require a new count-only check before resuming. Never clear
   the local DB or reset the cursor. If database credentials/profile change
   after preview, cancel. Locked notes, existing stale rows and inconsistent
   versions require a separate reviewed recovery design, not a guessed merge.

The recovered notes may reference labels missing from the device; the UI
must not change or invent labels in this operation. Clearly identify the
limited scope. Before any production implementation/release, verify the
exclusive operation, same-profile checks, parse/index behavior, failure
and cancellation UI, locked-note handling, count-only data exposure, and
normal sync compatibility on synthetic test profiles on Android and Windows.

## Synthetic evidence

The actual pre-fix module (PR #5 base) pulled 301 of 602 remote IDs (601
rows sharing timestamp 10,000, one timestamp 20,000). The same local
database retained a cursor of 15,000. The patched module could not recover
301 old IDs even after a successful retry. A later real edit conflict was
preserved as one conflict copy; an interrupted sync did not lose a dirty
local-only edit. No actual Turso connection, device data, cursor reset or
installed-device test was involved.

The additional in-memory regression emulates the old paging SELECT and
then uses current sync logic against the same local SQLite database. It
also contains a test-only proof of an inventory and insert-only recovery:
300 missing live and one deleted row, including one locked live row;
the inventory reads only metadata, and inserts skip an intervening remote
edit/delete and a new local edit. Existing local entries, including dirty
edits and tombstones, and the remote contents and cursor stay unchanged.
An interrupted partial restore and repeat preview recover only eligible
missing rows; locked and deleted records stay excluded.

This is a proposed workflow and synthetic proof, not a production recovery
feature. No Settings control exists yet, and no app or OTA release is
requested by this draft.
