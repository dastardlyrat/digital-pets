"""Operator-controlled witness chain for journal/2. Never writes the live journal.
Private directories and independently retained latest head pins are required.
"""
import argparse
import json
import re
from pathlib import Path
from contextlib import contextmanager
import identity_journal as I
import journal
import retained_operations as R

SCHEMA = 'verity.witness/1'
MAX_ENTRIES = 33  # genesis plus 16 pairs; no eviction
MAX_ENTRY = 2 * 1024 * 1024
NAME = re.compile(r'([0-9]{4})\.json')
LOCK = '.verity-witness.lock'


def encode(entry):
    raw = (json.dumps(entry, ensure_ascii=True, sort_keys=True,
                      separators=(',', ':')) + '\n').encode('ascii')
    if len(raw) > MAX_ENTRY:
        raise journal.CapacityError('witness entry capacity')
    return raw


def parse(raw):
    entry = journal.decode(raw.decode('ascii'))
    if type(entry) is not dict or encode(entry) != raw:
        raise ValueError('noncanonical witness')
    return entry


def directory(path):
    p = Path(path)
    if p.is_symlink() or p.parent.is_symlink() or not p.is_dir():
        raise ValueError('private witness directory required')
    return p


@contextmanager
def locked(path):
    p = directory(path)
    lock = p / LOCK
    try:
        lock.mkdir(mode=0o700)
    except FileExistsError as exc:
        raise journal.BusyError('witness lock occupied') from exc
    try:
        yield p
    finally:
        try:
            lock.rmdir()
        except OSError as exc:
            raise journal.CommitUncertainError('witness cleanup uncertain') from exc


def snapshot(entry):
    return I.parse_wire(entry['snapshot_ascii'].encode('ascii'))


def request(entry):
    return R.parse_request(entry['request_ascii'].encode('ascii'))


def assess_pending(pending, raw):
    """Compare selected snapshot; never infer absence of commit or authorize replay."""
    before = snapshot(pending)
    q = request(pending)
    after = I.parse_wire(raw)
    try:
        I.require_extension(before, after)
    except I.RollbackError:
        return 'conflicted', 'unassigned'
    result = I.inspect_request(raw, q)
    n = I.validate(after) - I.validate(before)
    if result['status'] == 'matching-record' and n == 1:
        return 'committed-unwitnessed', result['receipt']
    if result['status'] == 'not-in-snapshot' and n == 0:
        return 'pending', 'unassigned'
    return 'conflicted', 'unassigned'


def validate_entry(e, idx, previous, prior_pin):
    if (type(e) is not dict or e.get('schema') != SCHEMA or
            type(e.get('index')) is not int or e['index'] != idx or
            e.get('previous_sha256') != prior_pin):
        raise ValueError('witness chain linkage')
    base = 'schema index previous_sha256 phase snapshot_ascii'
    phase = e.get('phase')
    if phase == 'genesis' and idx == 1:
        if not journal.exact(e, base): raise ValueError('genesis fields')
        snapshot(e)
    elif phase == 'pending' and previous.get('phase') in ('genesis', 'witnessed'):
        if not journal.exact(e, base + ' request_ascii'): raise ValueError('pending fields')
        if e['snapshot_ascii'] != previous['snapshot_ascii']:
            raise I.RollbackError('pending must start at witnessed head')
        if I.find_request(snapshot(e), request(e)) != 'not-in-snapshot':
            raise I.ConflictError('operation already present at witness baseline')
    elif phase == 'witnessed' and previous.get('phase') == 'pending':
        if not journal.exact(e, base + ' receipt'): raise ValueError('witnessed fields')
        state, receipt = assess_pending(previous, e['snapshot_ascii'].encode('ascii'))
        if state != 'committed-unwitnessed' or e['receipt'] != receipt:
            raise I.ConflictError('witness does not establish the single expected extension')
    else:
        raise ValueError('invalid witness transition')


def scan(p):
    """Called under witness lock; verify every entry, refuse gaps and unknown files."""
    paths = []
    for f in p.iterdir():
        if f.name == LOCK: continue
        if not NAME.fullmatch(f.name): raise ValueError('unexpected witness artifact; inspect externally')
        paths.append(f)
        if len(paths) > MAX_ENTRIES: raise journal.CapacityError('witness capacity')
    previous = {}; prior_pin = 'unassigned'; entries = []
    for idx, f in enumerate(sorted(paths), 1):
        if f.name != f'{idx:04d}.json': raise ValueError('witness sequence gap')
        raw = R.read_bounded(f, MAX_ENTRY); e = parse(raw)
        validate_entry(e, idx, previous, prior_pin)
        prior_pin = R.digest(raw); previous = e; entries.append((e, prior_pin))
    return entries


def result(entry, pin, disposition):
    return {'disposition': disposition, 'index': entry['index'], 'head_sha256': pin,
            'phase': entry['phase'], 'host_delivery': 'unknown', 'provenance': 'unverified',
            'replay_authority': 'denied'}


def make(phase, idx, pin, raw, **extra):
    return {'schema': SCHEMA, 'index': idx, 'previous_sha256': pin,
            'phase': phase, 'snapshot_ascii': raw.decode('ascii'), **extra}


def publish(p, entries, e):
    idx = e['index']; raw = encode(e); pin = R.digest(raw)
    # Exact retry at current head, even at capacity. Never rewrite history.
    if entries and entries[-1] == (e, pin):
        return result(e, pin, 'already-retained')
    if idx != len(entries) + 1: raise I.ConflictError('stale witness head')
    if idx > MAX_ENTRIES: raise journal.CapacityError('witness capacity')
    previous, prior_pin = entries[-1] if entries else ({}, 'unassigned')
    validate_entry(e, idx, previous, prior_pin)
    disposition = R.preserve(p / f'{idx:04d}.json', raw, MAX_ENTRY)
    return result(e, pin, disposition)


def initialize(path, checkpoint, checkpoint_pin):
    raw = R.read_bounded(checkpoint, journal.MAX_BYTES); R.require_pin(raw, checkpoint_pin)
    I.parse_wire(raw)
    with locked(path) as p:
        entries = scan(p)
        return publish(p, entries, make('genesis', 1, 'unassigned', raw))


def predecessor(entries, pin):
    if not I.ishex(pin, journal.HEX): raise ValueError('external head pin required')
    # Allow exact retry from immediately prior head only; publish verifies exact bytes.
    for i in range(len(entries)-1, max(-1, len(entries)-3), -1):
        if entries[i][1] == pin: return entries[i][0], i+2
    raise I.ConflictError('external head pin not current or immediate predecessor')


def begin(path, head_pin, retained, request_pin):
    q = R.load_request(retained, request_pin)
    with locked(path) as p:
        entries = scan(p); prior, idx = predecessor(entries, head_pin)
        if prior['phase'] not in ('genesis', 'witnessed'):
            raise I.ConflictError('pending witness requires resolution')
        # Reserve space for both phases before publishing pending intent.
        if idx + 1 > MAX_ENTRIES: raise journal.CapacityError('no space for witness pair')
        e = make('pending', idx, head_pin, prior['snapshot_ascii'].encode('ascii'),
                 request_ascii=R.request_bytes(q).decode('ascii'))
        return publish(p, entries, e)


def finish(path, head_pin, selected_snapshot, snapshot_pin):
    raw = R.read_bounded(selected_snapshot, journal.MAX_BYTES); R.require_pin(raw, snapshot_pin)
    with locked(path) as p:
        entries = scan(p); prior, idx = predecessor(entries, head_pin)
        if prior['phase'] != 'pending': raise I.ConflictError('pending witness required')
        state, receipt = assess_pending(prior, raw)
        if state != 'committed-unwitnessed':
            raise I.ConflictError('cannot close witness: ' + state)
        return publish(p, entries, make('witnessed', idx, head_pin, raw, receipt=receipt))


def inspect(path, head_pin, selected_snapshot, snapshot_pin):
    raw = R.read_bounded(selected_snapshot, journal.MAX_BYTES); R.require_pin(raw, snapshot_pin)
    current = I.parse_wire(raw)
    with locked(path) as p:
        entries = scan(p)
        if not entries or entries[-1][1] != head_pin:
            raise I.ConflictError('selected head pin does not match witness head')
        head, pin = entries[-1]
        if head['phase'] == 'pending': state, _ = assess_pending(head, raw)
        else:
            try: I.require_extension(snapshot(head), current)
            except I.RollbackError: state = 'conflicted'
            else:
                state = ('committed-witnessed' if head['phase'] == 'witnessed' else 'baseline') if I.validate(current) == I.validate(snapshot(head)) else 'recovery-required'
        return {**result(head, pin, 'inspected'), 'state': state}


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    sub = ap.add_subparsers(dest='action', required=True)
    for action, names in [('initialize', ('directory','checkpoint','checkpoint_pin')),
                          ('begin', ('directory','head_pin','retained','request_pin')),
                          ('finish', ('directory','head_pin','snapshot','snapshot_pin')),
                          ('inspect', ('directory','head_pin','snapshot','snapshot_pin'))]:
        parser = sub.add_parser(action)
        for name in names: parser.add_argument(name)
    a = ap.parse_args()
    if a.action == 'initialize': out = initialize(a.directory,a.checkpoint,a.checkpoint_pin)
    elif a.action == 'begin': out = begin(a.directory,a.head_pin,a.retained,a.request_pin)
    elif a.action == 'finish': out = finish(a.directory,a.head_pin,a.snapshot,a.snapshot_pin)
    else: out = inspect(a.directory,a.head_pin,a.snapshot,a.snapshot_pin)
    print(json.dumps(out, separators=(',', ':')))


if __name__ == '__main__': main()
