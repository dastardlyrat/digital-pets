# verity.presentation/1 — provisional presentation junction

The new `browser/presentation-projection.js` receives an already validated observation, the original engine's logical and temporal views, explicit attachment mode, and a caller-supplied clock. The adapter is not itself a raw record validator; use the journal or legacy ingress validators first. It returns exactly `{schema, pose, reason}`, with no session, evidence, memory, paths, commands or timestamps. This is a logical module boundary, not process-level confidentiality. The browser controller retains the observation for a separate audit status line.

- `schema`: `verity.presentation/1`.
- `pose`: `follow-state`, `wave`, `careful-curiosity`, `review`, `work`, `waiting`, `look-around`, `idle`.
- `reason`: `detached`, `expired`, `core-precedence`, `unrecognized`, `unverified-observation`, `historical-observation`.

Watch mode allows receipt age from -2 s to +15 s inclusive. Historical imports are explicitly historical and do not imply present activity. An overlay requires no boundary, ambient temporal mode, temporal stage `ambient`, and logical stage `resting` or `exploration`. Other stages/modes follow the original core. In particular, success acknowledgment is not a lifecycle consequence; a core acknowledgment retained after animation also prevents overlay until the logical stage changes. Explicitly settled expression may permit overlay if core has returned to resting; settling does not resolve evidence. No host observation initiates a demonstration or changes the core.

Prior v1/v2 `select` helpers are retained for compatibility with old synthetic tests; the application now uses this projection instead. The journal watcher accepts the producer's compact ASCII JSON wire form with one trailing newline; exact JSON round-trip rejects duplicate keys, whitespace variants and other noncanonical encodings. Other raw import paths retain their existing validation. The producer emits this wire form; manually reformatted journal files will not load in the watcher. No persistent anti-rollback, authenticated host identity or exactly-once delivery is claimed.
