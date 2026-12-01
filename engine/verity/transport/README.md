# Local journal transport
Use an existing private, operator-owned local directory (not a shared, network, attacker-writable or symlinked directory). `journal.py` takes an exclusive directory lock, validates the old journal, appends one observation, validates the result and replaces `journal.json` atomically via a temporary file in the same directory. The file is flushed before replacement. Filesystem crash durability and hostile filesystem behavior are not guaranteed; no directory fsync is implemented. The hook retries lock contention for about 225 ms, then drops the report with a generic stderr diagnostic. Never clears a stale lock automatically. No stdout instructions are emitted.

When capacity is reached, or a stale lock is found: disable only these hooks, detach the reader, verify all writers are stopped, preserve a copy of the journal and inspect its integrity. If a stale lock is confirmed with no writers, remove the empty `.verity-journal.lock` directory manually. To start a new journal epoch, move the old journal to an explicitly selected archive path while writers remain stopped; never overwrite prior history. Restart only after review and reselect the session. Do not automate rotation or lock deletion. This is a controlled prototype; 64 receipts per session can be exhausted quickly by active coding. No daemon, network, auto-start or automatic rotation.

## 0.6.2 audit and recovery staging
Run `python transport/audit.py inbox/journal.json` to validate and inspect a bounded journal without exposing session identifiers or changing journal bytes. For a verified, exclusive copy to a NEW explicit path in an existing private directory: `python transport/audit.py inbox/journal.json --copy-to archive/epoch-copy.json`. The directory must exist. The copy uses the same cooperating writer lock, flushes and rereads the archive, and refuses overwrite or invalid input. It does not rotate, remove or repair the source. Its SHA-256 is an integrity comparison, not proof of provenance. Delivery health remains `unknown`. Stop writers and detach before actual rotation; existing manual procedure remains in force. A crash can still leave an incomplete destination or stale lock; inspect manually. No directory fsync, hostile-directory defense, or automatic cleanup of crashed writers is supplied.

## 0.6.4
Writer and audit reject noncanonical existing journal bytes, consistent with the browser watcher. Do not repair or rewrite the rejected source automatically. Writer checks for a regular file and rejects an immediate parent symlink; the private trusted directory requirement still applies. Delivery health remains unknown.

## 0.6.5 receipt health
See `contracts/receipt-outcome-v1.md`. The v2 collector now emits structured failure diagnostics on stderr; `--report-outcome` additionally reports successful local receipts. The old generic diagnostic description above is historical. No stdout instructions or new persistent sidecar. Retry only exclusive lock acquisition contention; report uncertain replacement or post-commit cleanup as `delivery-unknown` without automatic replay. Audit still reports host delivery health as unknown. Inspect manually if the result is uncertain. No guarantees of complete host delivery or durable diagnostics.

## Local receipt reconciliation (0.6.6)
See `contracts/receipt-identity-v1.md`. The optional `--report-identity` diagnostic is distinct from journal data. Save it explicitly if needed; the collector does not create a sidecar. `python transport/reconciliation.py <diagnostic.json> <journal-or-archive.json>` reads a bounded snapshot and reports match, conflict, absent sequence, epoch mismatch or unresolved locator. No replay, repair, lock removal or host-delivery inference. Local identifiers are not persisted in the journal; uncertain attempts remain unresolved even when a plausible record exists.

## 0.6.7 recovery capsule
`python transport/recovery_capsule.py capture <receipt.json> <journal-or-archive.json> <new-capsule.json>` and `python transport/recovery_capsule.py verify <capsule.json>` preserve and validate the exact input bytes, their digests and the recomputed disposition. Explicit new file only, no source changes, no replay. A failed capture may leave an incomplete destination; preserve it. Private storage only. See `contracts/recovery-capsule-v1.md` for bounds, retention and remaining identity-linkage gate.

## Optional identity journal/2 lab
`identity_journal.py` and `identity-journal-reader.js` are independent of existing runtime. See `../contracts/identity-journal-v2.md`. Stable normalized request with expected epoch and original identity pair may be explicitly submitted again; matching retained record returned without rewriting. No automatic replay. Use read-only `inspect_request` on selected snapshots. Original v1 files never modified by migration.

## 0.6.9 retained operations
`retained_operations.py` offers explicit `retain`, `checkpoint`, and `submit` commands for journal/2 only. Save the returned SHA-256 pins independently; they are not generated trust anchors. `submit` checks both pins and the selected checkpoint prefix under the identity writer lock. No automatic replay or pin advancement. See `contracts/retained-operations-v1.md` for limitations.

## 0.6.10 witness laboratory
`witness.py` provides `initialize`, `begin`, `inspect`, `finish` for a dedicated witness directory and external head pins. No runtime integration or automatic replay. See `contracts/witness-v1.md` for full procedure, idempotency and unresolved commit semantics.
