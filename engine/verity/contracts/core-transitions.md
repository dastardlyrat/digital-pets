# Core transition contract — descriptive baseline

This document describes and tests selected existing 0.5 engine behavior; it is not a replacement specification or proof of all invariants. The original core bytes remain unchanged.

| Operation | Preconditions / effect |
|---|---|
| createState | schema 1, session-1, medium influences, empty evidence/candidate/memory/audit collections |
| setContext | known fields only, changes current question/scope and resets expression focus |
| setInfluence | known span and axis, low/medium/high; stronger session/persistent level wins |
| recordEvent | known event and origin, scoped report, deduplicated evidence references |
| addCandidate | explicit reported assessment; supported requires a reported evidence ID |
| updateCandidate | changed status/disposition requires rationale; reactivation requires revisit |
| rememberCandidate | retain without changing support; link persistent memory |
| revisitCandidate | meaningful named trigger; scope change requires explicit scope-change trigger; support unchanged |
| newSession | retained candidates only, active ones deferred, inherited boundaries remain unconfirmed |
| settle | expression only, not evidence or clearance |
| serialize / deserialize | bounded JSON and structural validation; not authentication |
| advanceTemporal | finite elapsed 0..60000 ms, clone runtime; no logical-state mutation |
| startWorkDemo / startReconDemo | ambient or another demo; protected or held contexts refuse |
| cancel demo | reset demonstration, derive next context |

Temporal precedence: manual (when disabled) -> protected boundary/concern -> pending acknowledgment -> held inquiry -> demonstration -> ambient. Logical boundary is still visible in manual mode. Hardwall clearance is a same-scope, explicit user-report in the prototype record, not an OS grant. Concerns resolve by later success from the same origin in current session/scope. Acknowledgment occurs once per runtime acknowledgment history, not a persisted presentation clock. Logical and temporal views differ: ordinary temporal display changes the stage to `ambient`; projection must examine both views. A completed acknowledgment still has a logical acknowledgment stage until another core transition. Tests cover selected invariants, invalid inputs and capacity; not exhaustive formal verification.
