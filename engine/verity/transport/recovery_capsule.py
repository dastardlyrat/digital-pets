"""Operator-only receipt recovery capsule. No automatic ledger, replay or repair."""
import argparse
import hashlib
import json
import os
import sys
from pathlib import Path
import journal
import reconciliation as rec

SCHEMA = 'verity.recovery-capsule/1'
MAX_CAPSULE = 2 * 1024 * 1024


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def canonical(obj):
    return (json.dumps(obj, sort_keys=True, ensure_ascii=True, separators=(',', ':')) + '\n').encode('ascii')


def build(diagnostic, snapshot):
    if type(diagnostic) is not bytes or len(diagnostic) > rec.MAX_DIAGNOSTIC:
        raise ValueError('diagnostic size or type')
    if type(snapshot) is not bytes or len(snapshot) > journal.MAX_BYTES:
        raise ValueError('snapshot size or type')
    d = rec.validate_diagnostic(journal.decode(diagnostic.decode('ascii')))
    result = rec.reconcile(d, snapshot)
    obj = {'schema': SCHEMA, 'diagnostic_ascii': diagnostic.decode('ascii'),
           'snapshot_ascii': snapshot.decode('ascii'), 'diagnostic_sha256': digest(diagnostic),
           'snapshot_sha256': digest(snapshot), 'reconciliation': result}
    raw = canonical(obj)
    if len(raw) > MAX_CAPSULE:
        raise ValueError('capsule size')
    return raw


def verify(raw):
    if type(raw) is not bytes or len(raw) > MAX_CAPSULE:
        raise ValueError('capsule size or type')
    obj = journal.decode(raw.decode('ascii'))
    if not journal.exact(obj, 'schema diagnostic_ascii snapshot_ascii diagnostic_sha256 snapshot_sha256 reconciliation') or obj['schema'] != SCHEMA:
        raise ValueError('capsule schema')
    if type(obj['diagnostic_ascii']) is not str or type(obj['snapshot_ascii']) is not str:
        raise ValueError('capsule source type')
    # Reconstruct from original bytes, not from claimed hashes or disposition.
    expected = build(obj['diagnostic_ascii'].encode('ascii'), obj['snapshot_ascii'].encode('ascii'))
    if raw != expected:
        raise ValueError('capsule integrity or wire form')
    return {'schema': 'verity.recovery-assessment/1', 'capsule_sha256': digest(raw),
            'reconciliation': obj['reconciliation'], 'snapshot_freshness': 'unknown',
            'replay_authority': 'denied', 'crash_durability': 'unconfirmed'}


def capture(diagnostic_path, snapshot_path, destination):
    """Explicit exclusive write; preserve incomplete output if a write fails."""
    dest = Path(destination)
    if dest.suffix != '.json' or dest.name == 'journal.json' or not dest.parent.is_dir() or dest.parent.is_symlink() or dest.is_symlink():
        raise ValueError('invalid capsule destination')
    raw = build(rec.read_snapshot(diagnostic_path, rec.MAX_DIAGNOSTIC),
                rec.read_snapshot(snapshot_path, journal.MAX_BYTES))
    with dest.open('xb') as f:
        if f.write(raw) != len(raw):
            raise OSError('short write')
        f.flush()
        os.fsync(f.fileno())
    captured = rec.read_snapshot(dest, MAX_CAPSULE)
    if captured != raw:
        raise OSError('capture comparison failed')
    return verify(captured)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    sub = p.add_subparsers(dest='operation', required=True)
    create = sub.add_parser('capture'); create.add_argument('diagnostic'); create.add_argument('snapshot'); create.add_argument('destination')
    check = sub.add_parser('verify'); check.add_argument('capsule')
    a = p.parse_args()
    try:
        result = capture(a.diagnostic, a.snapshot, a.destination) if a.operation == 'capture' else verify(rec.read_snapshot(a.capsule, MAX_CAPSULE))
        print(json.dumps(result, separators=(',', ':')))
        return 0
    except (OSError, ValueError, UnicodeError, RecursionError):
        print('Recovery refused or incomplete; preserve sources and any destination for inspection.', file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
