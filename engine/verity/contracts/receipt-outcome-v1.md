# Receipt outcome v1 (prototype)

One collector invocation can report a local result on stderr. Successful receipt reports are opt-in (`--report-outcome`); failures are always reported. stdout is empty and the normal invocation returns zero irrespective of the receipt outcome, maintaining the passive hook convention. Exit zero is not a delivery acknowledgment. The inactive hook templates are unchanged; actual host handling of stderr is untested.

Exact envelope: `{"schema":"verity.receipt-outcome/1","outcome":"accepted","host_delivery":"unknown"}`. `outcome` is one of:

| Outcome | Local meaning |
|---|---|
| accepted | Append, replacement and cleanup returned normally. Not a durability or authenticity guarantee. |
| rejected-input | Received input failed size, decoding or normalization validation. |
| transport-busy | Cooperating writer lock remained occupied across ten attempts. |
| capacity-reached | A session, partition count, total record count or output byte bound prevents append. |
| integrity-failure | Existing journal fails bounded wire validation. |
| transport-unavailable | Other destination, filesystem or precommit failure prevents normal append. |
| delivery-unknown | Input read failed, replacement returned an error, or post-replacement cleanup failed; do not retry automatically. |

Only lock acquisition contention is retried. Uncertain replacement or cleanup may leave an accepted record or a stale lock; inspect with the existing operator-only procedures. No automated replay, repair, lock removal, or rotation. Failure diagnostics include no session identifiers, source content, paths, or exception messages. Journal sequence counts stored receipts, not unique host events. No receipt can establish that an invocation that never arrived was absent from the host. This protocol is transient diagnostic reporting, not a durable loss ledger or authenticated receipt. Diagnostics can themselves be lost.

Browser reader health is separate: unavailable, integrity failure, no report observed, expired, time unconfirmed, recent unverified report, and detached/history change. Freshness accepts receipt ages in [-2000, 15000] ms inclusively; local clocks are not trusted host timestamps. A recent report does not establish current host activity or successful delivery of every event. No report does not establish inactivity. Reader failures clear the observed expression; core precedence still holds. The browser does not consume stderr or infer producer health from journal contents.
