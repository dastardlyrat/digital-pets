"""Explicit request retention and pinned checkpoints; no automatic replay.
Trusted private directories, cooperating writers, external pin custody required.
"""
import argparse, hashlib, json, os, stat, tempfile
from pathlib import Path
import identity_journal as I
import journal

MAX_REQUEST=4096

def digest(raw):
    return hashlib.sha256(raw).hexdigest()

def read_bounded(path,limit):
    p=Path(path)
    if p.is_symlink() or p.parent.is_symlink() or not stat.S_ISREG(p.stat().st_mode):
        raise ValueError('regular file required')
    with p.open('rb') as f: raw=f.read(limit+1)
    if len(raw)>limit: raise ValueError('artifact exceeds limit')
    return raw

def require_pin(raw,pin):
    if not I.ishex(pin,journal.HEX) or digest(raw)!=pin:
        raise ValueError('external digest mismatch')

def request_bytes(q):
    I.validate_request(q)
    raw=(json.dumps(q,sort_keys=True,ensure_ascii=True,separators=(',',':'))+'\n').encode('ascii')
    if len(raw)>MAX_REQUEST: raise ValueError('request exceeds limit')
    return raw

def parse_request(raw):
    if type(raw) is not bytes or len(raw)>MAX_REQUEST: raise ValueError('request size')
    q=journal.decode(raw.decode('ascii'))
    if request_bytes(q)!=raw: raise ValueError('noncanonical retained request')
    return q

def preserve(path,raw,limit):
    """Exclusive publication or exact existing artifact; no overwrite or repair."""
    p=Path(path)
    if not p.parent.is_dir() or p.parent.is_symlink() or p.is_symlink(): raise ValueError('artifact destination')
    if p.exists():
        if read_bounded(p,limit)!=raw: raise I.ConflictError('existing artifact differs')
        return 'already-retained'
    temp='unassigned'
    try:
        with tempfile.NamedTemporaryFile(dir=p.parent,prefix='.verity-retain-',delete=False) as f:
            temp=Path(f.name); f.write(raw); f.flush(); os.fsync(f.fileno())
        try: os.link(temp,p)
        except FileExistsError:
            if read_bounded(p,limit)!=raw: raise I.ConflictError('existing artifact differs')
            return 'already-retained'
        except OSError as exc: raise journal.CommitUncertainError('artifact publication uncertain') from exc
        if read_bounded(p,limit)!=raw: raise journal.CommitUncertainError('artifact verification failed')
        return 'retained'
    finally:
        if temp!='unassigned':
            try: temp.unlink(missing_ok=True)
            except OSError as exc: raise journal.CommitUncertainError('artifact cleanup uncertain') from exc

def retain_request(q,destination):
    raw=request_bytes(q)
    return {'disposition':preserve(destination,raw,MAX_REQUEST),'sha256':digest(raw)}

def load_request(path,pin):
    raw=read_bounded(path,MAX_REQUEST); require_pin(raw,pin); return parse_request(raw)

def load_checkpoint(path,pin):
    raw=read_bounded(path,journal.MAX_BYTES); require_pin(raw,pin); return I.parse_wire(raw)

def capture_checkpoint(snapshot,destination,*,previous='unassigned',previous_pin='unassigned'):
    if (previous=='unassigned')!=(previous_pin=='unassigned'): raise ValueError('previous checkpoint and pin required together')
    # Never permit a checkpoint to be the source or previous artifact itself.
    out=Path(destination).resolve()
    if out==Path(snapshot).resolve() or (previous!='unassigned' and out==Path(previous).resolve()):
        raise ValueError('checkpoint destination must be independent')
    raw=read_bounded(snapshot,journal.MAX_BYTES); current=I.parse_wire(raw)
    if previous!='unassigned': I.require_extension(load_checkpoint(previous,previous_pin),current)
    return {'disposition':preserve(destination,raw,journal.MAX_BYTES),'sha256':digest(raw),'epoch':current['epoch'],'count':I.validate(current)}

def guarded_append(destination,request,request_pin,checkpoint,checkpoint_pin):
    if Path(destination).resolve()==Path(checkpoint).resolve() or Path(destination).samefile(checkpoint):
        raise ValueError('checkpoint must be independent of live journal')
    q=load_request(request,request_pin); cp=load_checkpoint(checkpoint,checkpoint_pin)
    # Read and compare current journal under the same lock as the append.
    return I.append(destination,q,checkpoint=cp)

def main():
    ap=argparse.ArgumentParser(description=__doc__); sub=ap.add_subparsers(dest='command',required=True)
    p=sub.add_parser('retain'); p.add_argument('source'); p.add_argument('destination')
    p=sub.add_parser('checkpoint'); p.add_argument('snapshot'); p.add_argument('destination'); p.add_argument('--previous',default='unassigned'); p.add_argument('--previous-pin',default='unassigned')
    p=sub.add_parser('submit'); p.add_argument('journal'); p.add_argument('request'); p.add_argument('request_pin'); p.add_argument('checkpoint'); p.add_argument('checkpoint_pin')
    args=ap.parse_args()
    if args.command=='retain': result=retain_request(journal.decode(read_bounded(args.source,MAX_REQUEST).decode('ascii')),args.destination)
    elif args.command=='checkpoint': result=capture_checkpoint(args.snapshot,args.destination,previous=args.previous,previous_pin=args.previous_pin)
    else: result=guarded_append(args.journal,args.request,args.request_pin,args.checkpoint,args.checkpoint_pin)
    print(json.dumps(result,separators=(',',':')))

if __name__=='__main__': main()
