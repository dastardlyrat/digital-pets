# verity.receipt-identity/1 — provisional local identity contract

Three identities are separate:

- `attempt_id`: random UUID4 hex identifying one local collector invocation; contention retries remain within this invocation. `append_attempts` counts calls to the journal append API (0..10), not host retries.
- `observation_id`: independently generated UUID4 hex identifying the normalized observation in this invocation, or `unassigned` if normalization did not complete. This is NOT a source event ID; it is not persisted in journal/1. Two invocations of the same raw host payload receive separate IDs and can create separate records.
- `receipt`: `unassigned` unless the append and cleanup returned normally and a locator was constructed; otherwise exact {epoch, sequence, record_sha256}. The epoch and record are returned by the same locked transaction, never a second lookup. Digest is SHA-256 of the ASCII compact JSON record with lexicographically sorted keys, no final LF. It binds record content, not the producer identity. Epoch and sequence locate a record only within a journal lineage; no cryptographic lineage is established.

Exact diagnostic keys: schema (`verity.receipt-identity/1`), attempt_id, observation_id, append_attempts, outcome (receipt-outcome-v1 vocabulary), host_delivery (`unknown`), receipt. IDs are 32 lowercase hex; record digest 64 lowercase hex. The explicit sentinel is `unassigned`. An accepted outcome requires a locator. No locator is emitted for uncertain commit, even if a record exists. A post-commit locator construction failure is also delivery-unknown. No automatic replay or deduplication. Existing `--report-outcome` and default stderr/empty stdout semantics remain compatible; `--report-identity` is explicit opt-in and mutually exclusive with `--report-outcome`. No raw prompt, path, host session ID or command in the diagnostic. Record digests and receipt locators are linkable metadata, not anonymity.

## Reconciliation

`transport/reconciliation.py` validates a single saved identity diagnostic (max 4096 bytes) and a canonical journal/1 snapshot (max 512 KiB). Exact report schema: `verity.reconciliation/1`, attempt_id, status, host_delivery (`unknown`), provenance (`unverified`).

- `matching-record`: same epoch, sequence and record digest in the supplied snapshot.
- `record-conflict`: same epoch and sequence, different record digest.
- `not-in-snapshot`: same epoch, sequence not present in this snapshot.
- `epoch-mismatch`: different epoch, no cross-epoch comparison.
- `unresolved-no-locator`: no accepted locator; cannot attribute any candidate record to this invocation.

Invalid/unavailable inputs are refused with nonzero status and generic stderr, not recast as missing events. Matching does not prove authentic receipt, causal identity, journal freshness, durable commit, complete delivery or origin. An old snapshot can legitimately omit a newer receipt. The utility only reads files in trusted operator-owned directories; it does not take a write lock, modify, rotate, replay, or remove stale locks. Under cooperating atomic replacement it reads a snapshot, not a guarantee of the newest state. No protection against hostile filesystem races is claimed.

No persistent identity ledger is introduced. Stable source identity, authentic producer identity, durable linkage of uncertain attempts and replay safety require an explicitly reviewed future wire/retention protocol. Do not infer identity from payload equality, timestamp or proximity.
