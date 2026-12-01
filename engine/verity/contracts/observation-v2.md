# verity.observation/2 — provisional contract
An observation is data, never a command, capability, proof of success, or permission. The envelope is independent of host hook spelling. Only the registered host `codex` is currently allowed; additional hosts require an explicit contract and validator revision. `provenance` is always `unverified`. `session` is a SHA-256 pseudonym, not anonymity. `received_at` is UTC adapter receipt time (millisecond ISO 8601); it is not authoritative host event time. `sequence` is assigned by the journal under exclusive lock and describes accepted journal order, not causal ordering.

Exact fields: schema (`verity.observation/2`), host (`codex`), provenance (`unverified`), session (64 lowercase hex), event (enumeration), received_at (timestamp), sequence (integer 1..1024). Producer input has the same fields except sequence. No extra fields permitted in normalized records.

| Host event | Normalized event |
|---|---|
| SessionStart | session-start |
| UserPromptSubmit | prompt-submitted |
| PreModelRequest | model-request |
| PreToolUse | tool-start |
| PostToolUse | tool-end |
| PermissionRequest | permission-request |
| SubagentStart | worker-start |
| SubagentStop | worker-end |
| Interrupt | interrupted |
| Stop | turn-stop |
| SessionEnd | session-end |

Only the existing four hook template entries are prepared. Other event names are recognized but not configured or verified against the installed host in this pass.

`verity.journal/1` envelope: schema, epoch (32 hex), sessions (array of exact {host, session, records}). Every record must match its partition. Sequences must be contiguous globally and strictly increasing per session. Limits: 16 sessions, 64 records per session, 512 KiB serialized journal. No eviction. A full partition rejects new observations; other available partitions may continue. A new epoch requires an explicit reader reattachment. The reader rejects rollback or changed accepted history during a watch; this is not cryptographic authentication. Identical hook receipts may legitimately appear multiple times with different sequence numbers because no trusted unique host event ID is established. Reader re-polling is not an additional receipt. No delivery or exactly-once guarantee; bounded retries may drop reports. No persistent reader checkpoint.

## 0.6.4 wire refinement
Journal wire is compact ASCII JSON followed by exactly one LF, with no duplicate keys, BOM, insignificant whitespace, escaped equivalent ASCII characters or noninteger numeric spelling. Key ordering is not prescribed; validation re-encodes in parsed order. Writer, audit and browser require their exact compact round trip and validated record fields. Raw incoming host hook JSON is not subject to this journal wire rule. The test suite compares 14 representative accepted/rejected encodings; this is not a proof of equivalence for all inputs.
