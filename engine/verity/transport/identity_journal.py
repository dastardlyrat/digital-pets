"""Opt-in journal/2 laboratory. Explicit initialization; no host hook or replay service."""
import hashlib, json, os, stat, tempfile, uuid
from pathlib import Path
import journal

SCHEMA='verity.journal/2'
REQUEST='verity.identity-request/1'
LEGACY='legacy-unassigned'
FRESH='fresh'
NAME='identity-journal.json'
class ConflictError(ValueError): pass
class EpochError(ValueError): pass
class RollbackError(ValueError): pass

def ishex(v,p): return type(v) is str and p.fullmatch(v) is not None

def validate(j):
    if not journal.exact(j,'schema epoch origin sessions') or j['schema']!=SCHEMA or not ishex(j['epoch'],journal.EPOCH) or type(j['sessions']) is not list: raise ValueError('identity journal envelope')
    origin=j['origin']; count=0
    if origin!=FRESH:
        if not journal.exact(origin,'epoch sha256 count') or not ishex(origin['epoch'],journal.EPOCH) or origin['epoch']==j['epoch'] or not ishex(origin['sha256'],journal.HEX) or type(origin['count']) is not int or not 0<=origin['count']<=1024: raise ValueError('legacy origin')
        count=origin['count']
    base={'schema':journal.JOURNAL,'epoch':j['epoch'],'sessions':[]}; ids=set()
    for s in j['sessions']:
        if not journal.exact(s,'host session records') or type(s['records']) is not list: raise ValueError('partition')
        part={'host':s['host'],'session':s['session'],'records':[]}; base['sessions'].append(part)
        for e in s['records']:
            if not journal.exact(e,'record linkage'): raise ValueError('entry')
            r=e['record']; journal.validate_record(r); part['records'].append(r)
            link=e['linkage']
            if r['sequence']<=count:
                if link!=LEGACY: raise ValueError('invented legacy identity')
            else:
                if not journal.exact(link,'observation_id attempt_id'): raise ValueError('linkage')
                a,b=link['observation_id'],link['attempt_id']
                if not ishex(a,journal.EPOCH) or not ishex(b,journal.EPOCH) or a==b or a in ids or b in ids: raise ValueError('identity collision')
                ids.update((a,b))
    n=journal.validate(base)
    if count>n: raise ValueError('missing legacy prefix')
    return n

def encode(j):
    validate(j); raw=(json.dumps(j,ensure_ascii=True,separators=(',',':'))+'\n').encode('ascii')
    if len(raw)>journal.MAX_BYTES: raise journal.CapacityError('byte capacity')
    return raw

def parse_wire(raw):
    if type(raw) is not bytes or len(raw)>journal.MAX_BYTES: raise ValueError('wire size')
    j=journal.decode(raw.decode('ascii'))
    if encode(j)!=raw: raise ValueError('noncanonical identity journal')
    return j

def validate_request(q):
    if not journal.exact(q,'schema epoch observation_id attempt_id observation') or q['schema']!=REQUEST or not all(ishex(q[k],journal.EPOCH) for k in ('epoch','observation_id','attempt_id')) or q['observation_id']==q['attempt_id']: raise ValueError('request identity')
    if not journal.exact(q['observation'],'schema host provenance session event received_at'): raise ValueError('request observation')
    journal.validate_record({**q['observation'],'sequence':1})

def path_check(destination):
    p=Path(destination)
    if p.name!=NAME or not p.parent.is_dir() or p.parent.is_symlink() or p.is_symlink(): raise ValueError('destination')
    return p

def read(p):
    if p.is_symlink() or not stat.S_ISREG(p.stat().st_mode): raise ValueError('not regular')
    with p.open('rb') as f: return parse_wire(f.read(journal.MAX_BYTES+1))

def publish(p,data,create=False):
    # Cooperating writers only. A publish failure is conservatively uncertain.
    temp='unassigned'
    try:
        with tempfile.NamedTemporaryFile(dir=p.parent,prefix='.verity-id-',delete=False) as f:
            temp=Path(f.name); f.write(data); f.flush(); os.fsync(f.fileno())
        try:
            if create: os.link(temp,p)  # exclusive publication, no overwrite
            else: os.replace(temp,p)
        except OSError as exc: raise journal.CommitUncertainError('publication uncertain') from exc
    finally:
        if temp!='unassigned':
            try: temp.unlink(missing_ok=True)
            except OSError as exc: raise journal.CommitUncertainError('temporary cleanup uncertain') from exc

def initialize(destination,legacy_bytes='unassigned'):
    """New epoch only; migration copies validated supplied v1 bytes, never rewrites source."""
    p=path_check(destination); lock=p.parent/'.verity-identity.lock'
    try: lock.mkdir(mode=0o700)
    except FileExistsError as exc: raise journal.BusyError('identity lock busy') from exc
    try:
        if p.exists() or p.is_symlink(): raise FileExistsError('existing identity journal')
        j={'schema':SCHEMA,'epoch':uuid.uuid4().hex,'origin':FRESH,'sessions':[]}
        if legacy_bytes!='unassigned':
            old=journal.parse_wire(legacy_bytes)
            j['origin']={'epoch':old['epoch'],'sha256':hashlib.sha256(legacy_bytes).hexdigest(),'count':journal.validate(old)}
            j['sessions']=[{'host':s['host'],'session':s['session'],'records':[{'record':r,'linkage':LEGACY} for r in s['records']]} for s in old['sessions']]
        publish(p,encode(j),create=True)
        return j['epoch']
    finally:
        try: lock.rmdir()
        except OSError as exc: raise journal.CommitUncertainError('lock cleanup uncertain') from exc

def receipt(j,e,disposition):
    raw=json.dumps(e,sort_keys=True,ensure_ascii=True,separators=(',',':')).encode('ascii')
    return {'schema':'verity.identity-receipt/1','disposition':disposition,'epoch':j['epoch'],'sequence':e['record']['sequence'],'record_sha256':hashlib.sha256(raw).hexdigest(),'host_delivery':'unknown'}

def find_request(j,q):
    if q['epoch']!=j['epoch']: raise EpochError('epoch mismatch')
    link={k:q[k] for k in ('observation_id','attempt_id')}; ids=set(link.values())
    for s in j['sessions']:
        for e in s['records']:
            old=e['linkage']
            if old==LEGACY or not ids.intersection(old.values()): continue
            r={k:v for k,v in e['record'].items() if k!='sequence'}
            if old==link and r==q['observation']: return e
            raise ConflictError('identity reuse conflict')
    return 'not-in-snapshot'

def inspect_request(raw,q):
    """Read-only comparison with selected snapshot; not proof of latest state."""
    validate_request(q); j=parse_wire(raw)
    try: e=find_request(j,q)
    except EpochError: status='epoch-mismatch'
    except ConflictError: status='identity-conflict'
    else:
        if e!='not-in-snapshot':
            return {'status':'matching-record','receipt':receipt(j,e,'already-committed'),'host_delivery':'unknown','provenance':'unverified'}
        status='not-in-snapshot'
    return {'status':status,'receipt':'unassigned','host_delivery':'unknown','provenance':'unverified'}

def require_extension(checkpoint,current):
    """Logical append-only prefix, not freshness or authentication proof."""
    n=validate(checkpoint); validate(current)
    if checkpoint['epoch']!=current['epoch'] or checkpoint['origin']!=current['origin']:
        raise RollbackError('checkpoint epoch or origin mismatch')
    old,new=checkpoint['sessions'],current['sessions']
    if len(new)<len(old): raise RollbackError('missing partition')
    for i,s in enumerate(new):
        prefix=old[i]['records'] if i<len(old) else []
        if i<len(old) and (s['host'],s['session'])!=(old[i]['host'],old[i]['session']):
            raise RollbackError('partition changed')
        if s['records'][:len(prefix)]!=prefix:
            raise RollbackError('checkpoint history changed')
        if any(e['record']['sequence']<=n for e in s['records'][len(prefix):]):
            raise RollbackError('checkpoint sequence changed')


def append(destination,q,*,checkpoint='unassigned'):
    """Exact logical request retry returns original receipt without journal mutation."""
    validate_request(q); p=path_check(destination); lock=p.parent/'.verity-identity.lock'
    try: lock.mkdir(mode=0o700)
    except FileExistsError as exc: raise journal.BusyError('identity lock busy') from exc
    try:
        j=read(p)
        if checkpoint!='unassigned': require_extension(checkpoint,j)
        e=find_request(j,q)
        if e!='not-in-snapshot': return receipt(j,e,'already-committed')
        link={k:q[k] for k in ('observation_id','attempt_id')}
        seq=validate(j)+1
        if seq>1024: raise journal.CapacityError('total capacity')
        r={**q['observation'],'sequence':seq}; e={'record':r,'linkage':link}
        s=next((s for s in j['sessions'] if (s['host'],s['session'])==(r['host'],r['session'])),None)
        if s is None:
            if len(j['sessions'])>=journal.MAX_SESSIONS: raise journal.CapacityError('session capacity')
            s={'host':r['host'],'session':r['session'],'records':[]}; j['sessions'].append(s)
        if len(s['records'])>=journal.MAX_EVENTS: raise journal.CapacityError('partition capacity')
        s['records'].append(e); data=encode(j); result=receipt(j,e,'committed'); publish(p,data)
        return result
    finally:
        try: lock.rmdir()
        except OSError as exc: raise journal.CommitUncertainError('lock cleanup uncertain') from exc
