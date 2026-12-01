"""Bounded local observation journal. Trusted operator-owned directory only."""
import json, os, re, stat, tempfile, uuid
from pathlib import Path
from datetime import datetime, timezone

SCHEMA = 'verity.observation/2'
JOURNAL = 'verity.journal/1'
MAX_SESSIONS, MAX_EVENTS, MAX_BYTES = 16, 64, 524288
EVENTS = frozenset(('session-start','prompt-submitted','model-request','tool-start','tool-end','permission-request','worker-start','worker-end','interrupted','turn-stop','session-end'))
HEX = re.compile(r'[a-f0-9]{64}\Z')
EPOCH = re.compile(r'[a-f0-9]{32}\Z')
STAMP = re.compile(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z\Z', re.ASCII)

class BusyError(FileExistsError): pass
class CapacityError(ValueError): pass
class IntegrityError(ValueError): pass
class CommitUncertainError(OSError): pass


def now():
    return datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')

def exact(obj, keys):
    return type(obj) is dict and set(obj) == set(keys.split())

def validate_record(r):
    if not exact(r,'schema host provenance session event received_at sequence') or r['schema'] != SCHEMA or r['host'] != 'codex' or r['provenance'] != 'unverified':
        raise ValueError('record contract')
    if type(r['session']) is not str or not HEX.fullmatch(r['session']) or type(r['event']) is not str or r['event'] not in EVENTS or type(r['sequence']) is not int or not 1 <= r['sequence'] <= MAX_SESSIONS*MAX_EVENTS:
        raise ValueError('record values')
    if type(r['received_at']) is not str or not STAMP.fullmatch(r['received_at']): raise ValueError('timestamp')
    datetime.strptime(r['received_at'],'%Y-%m-%dT%H:%M:%S.%fZ')

def validate(j):
    if not exact(j,'schema epoch sessions') or j['schema'] != JOURNAL or type(j['epoch']) is not str or not EPOCH.fullmatch(j['epoch']) or type(j['sessions']) is not list or len(j['sessions']) > MAX_SESSIONS: raise ValueError('journal contract')
    keys, sequences = set(), []
    for s in j['sessions']:
        if not exact(s,'host session records') or s['host'] != 'codex' or type(s['session']) is not str or not HEX.fullmatch(s['session']) or type(s['records']) is not list or not 1 <= len(s['records']) <= MAX_EVENTS: raise ValueError('session contract')
        key=(s['host'],s['session'])
        if key in keys: raise ValueError('duplicate session')
        keys.add(key); prev=0
        for r in s['records']:
            validate_record(r)
            if (r['host'],r['session']) != key or r['sequence'] <= prev: raise ValueError('session order')
            prev=r['sequence']; sequences.append(prev)
    if sorted(sequences) != list(range(1,len(sequences)+1)): raise ValueError('global sequence gap or duplicate')
    return len(sequences)

def decode(raw):
    def pairs(items):
        result={}
        for k,v in items:
            if k in result: raise ValueError('duplicate JSON key')
            result[k]=v
        return result
    return json.loads(raw,object_pairs_hook=pairs)

def encode(j):
    validate(j)
    data=(json.dumps(j,ensure_ascii=True,separators=(',',':'))+'\n').encode('ascii')
    if len(data)>MAX_BYTES: raise CapacityError('byte capacity')
    return data

def parse_wire(raw):
    if type(raw) is not bytes or len(raw)>MAX_BYTES: raise ValueError('journal size or type')
    j=decode(raw.decode('ascii'))
    if encode(j)!=raw: raise ValueError('noncanonical journal wire form')
    return j

def append_with_receipt(destination, observation):
    """Return epoch and record from the same locked append, after cleanup."""
    p=Path(destination)
    if p.name != 'journal.json' or not p.parent.is_dir() or p.parent.is_symlink() or p.is_symlink(): raise ValueError('invalid destination')
    # mkdir is exclusive across cooperating processes. No automatic stale-lock removal.
    lock=p.parent/'.verity-journal.lock'
    try: lock.mkdir(mode=0o700)
    except FileExistsError as exc: raise BusyError('journal lock busy') from exc
    temp=None
    commit_attempted=False
    try:
        if p.is_symlink(): raise ValueError('symlink')
        if p.exists():
            if not stat.S_ISREG(p.stat().st_mode): raise ValueError('not a regular journal')
            with p.open('rb') as f: raw=f.read(MAX_BYTES+1)
            try: j=parse_wire(raw)
            except (ValueError,UnicodeError,RecursionError) as exc: raise IntegrityError('invalid existing journal') from exc
        else: j={'schema':JOURNAL,'epoch':uuid.uuid4().hex,'sessions':[]}
        seq=validate(j)+1
        if seq>MAX_SESSIONS*MAX_EVENTS: raise CapacityError('total capacity')
        if not exact(observation,'schema host provenance session event received_at'): raise ValueError('input contract')
        r={**observation,'sequence':seq}; validate_record(r)
        key=(r['host'],r['session'])
        s=next((s for s in j['sessions'] if (s['host'],s['session'])==key),None)
        if s is None:
            if len(j['sessions'])>=MAX_SESSIONS: raise CapacityError('session capacity')
            s={'host':key[0],'session':key[1],'records':[]}; j['sessions'].append(s)
        if len(s['records'])>=MAX_EVENTS: raise CapacityError('session capacity')
        s['records'].append(r); validate(j)
        data=encode(j)
        with tempfile.NamedTemporaryFile(dir=p.parent,prefix='.verity-',delete=False) as f:
            temp=Path(f.name); f.write(data); f.flush(); os.fsync(f.fileno())
        commit_attempted=True
        try: os.replace(temp,p)
        except OSError as exc: raise CommitUncertainError('replacement outcome unknown') from exc
        return j['epoch'], r
    finally:
        try:
            try:
                if temp is not None: temp.unlink(missing_ok=True)
            finally: lock.rmdir()
        except OSError as exc:
            if commit_attempted: raise CommitUncertainError('post-replacement cleanup failed') from exc
            raise


def append(destination, observation):
    """Compatibility API: return only the accepted record."""
    return append_with_receipt(destination, observation)[1]
