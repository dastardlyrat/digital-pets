# Independent witness chain — 0.6.10

## Scope and authority
Opt-in journal/2 laboratory only. Witness is an operator-invoked separate local module. It never calls append, clears locks, modifies the live journal, authorizes replay or authenticates a producer. The live journal writer is unchanged and does not enforce witness participation; the operator must serialize the workflow and exclude other journal writers. Logical separation is not process or media isolation. Host delivery is unknown. This is a preservation protocol, not a distributed atomic commit protocol.

## Storage and state machine
Use an existing dedicated private directory (initially empty), separate from the live journal and retained request files. Entries are immutable by convention: compact sorted-key ASCII JSON plus LF, sequential `0001.json` through `0033.json`. Each entry carries `verity.witness/1`, index, previous SHA-256, phase and exact snapshot bytes as ASCII. Genesis uses `unassigned` as previous digest. Pending adds canonical request bytes; witnessed adds the recomputed receipt. Every scan validates every entry and transition; unknown artifacts, gaps, invalid encoding, conflicts and stale pins fail closed. No auto-deletion or repair. Max 33 entries (genesis + 16 pairs), each at most 2 MiB; source bounds remain 512 KiB journal and 4 KiB request. Space for both phases is reserved before pending. No rotation or cancellation yet.

- Genesis preserves a selected pinned checkpoint, not proof of freshness.
- Pending preserves exact request identity and the preceding witnessed snapshot before any manual journal submission. Existing operation in baseline is rejected. No second pending allowed.
- Witnessed requires a pinned selected snapshot extending the baseline by exactly one record, which must match the request's complete identity and observation. Extra or unrelated records, wrong epoch or changed history refuse closure. The receipt is derived from the selected bytes, not a supplied success claim.
- Inspect compares a pinned selected snapshot against the latest externally pinned witness head. With pending intent, an unchanged baseline means `pending` (never proof of noncommit); a single matching extension means `committed-unwitnessed`; conflicting or unexpected history means `conflicted`. A closed head with unchanged logical history means `baseline` or `committed-witnessed`; additional valid history means `recovery-required`, and rollback/fork means `conflicted`.

## Operator procedure
From project root, with existing private witness directory, independently stored checkpoint, request and pins:

```
python transport/witness.py initialize witness-dir checkpoint.json CHECKPOINT_SHA256
python transport/witness.py begin witness-dir GENESIS_HEAD_SHA256 request.json REQUEST_SHA256
```

Record the returned head digest independently before considering the explicit guarded submit in `transport/retained_operations.py`. The checkpoint used for guarded submit must match the witness baseline; inspect current live history first. Do not submit if it differs or the head is unresolved from a previous attempt. The witness module never performs that submit. After a known or uncertain submission, separately preserve a validated snapshot using the retained-operations checkpoint utility and hold its digest independently. Inspect, then finish only if the matching single extension is established:

```
python transport/witness.py inspect witness-dir PENDING_HEAD_SHA256 after.json AFTER_SHA256
python transport/witness.py finish witness-dir PENDING_HEAD_SHA256 after.json AFTER_SHA256
```

Hold the new head pin independently. Use the witnessed snapshot as the next checkpoint. Never rerun a journal submission merely because the witness remains pending. An exact witness publication retry from the immediately preceding pin returns the same current entry without writing another entry. Stale pins do not authorize new transitions in an intact chain. Initialization is exact-retry only when genesis is still the head. A busy lock is not removed by this tool. A publication/cleanup failure requires inspection; an exact publication retry can recover the existing entry if its bytes survive, but no automated retries are performed. Inspect takes and releases the witness lock (no entry or journal writes). Source paths and pins are operator-supplied. Selected snapshots are not acquired atomically with witness entries.

## Negative guarantees
The chain detects rollback relative to the latest independently protected pin, not arbitrary rollback. A commit lost before witnessing remains indistinguishable from a commit that never occurred. If the witness directory and external pin are both rolled back, the protocol cannot establish the missing history. It cannot verify that a supplied pin is the latest one ever held, or prevent reuse of an old pin after truncation. There is no automatic advancement of independent pins, physical witness device, authenticated identity, crash-durable directory publication, or power-loss testing. Unwitnessed or divergent histories require separate operator recovery; no abandonment, rollback, repair, rotation or replay interface is supplied. The implementation uses cooperating writers and trusted directories, not hostile filesystem race protection. Windows hard-link behavior remains untested. No browser navigation, hook activation or native pet changes.
