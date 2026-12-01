"""Operator-only journal inspection and verified copy. Never rotates or repairs."""
import argparse, hashlib, json, os, stat
from pathlib import Path
import journal

def inspect_bytes(raw):
    if len(raw)>journal.MAX_BYTES: raise ValueError('oversized journal')
    obj=journal.parse_wire(raw)
    count=journal.validate(obj)
    return {'schema':'verity.audit-summary/1','epoch':obj['epoch'],'sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw),'accepted_receipts':count,'session_count':len(obj['sessions']),'full_partitions':sum(len(s['records'])==journal.MAX_EVENTS for s in obj['sessions']),'session_capacity_reached':len(obj['sessions'])==journal.MAX_SESSIONS,'delivery_health':'unknown','provenance':'unverified'}

def examine(source, archive=None):
    p=Path(source)
    if p.name!='journal.json' or not p.parent.is_dir() or p.is_symlink() or p.parent.is_symlink(): raise ValueError('invalid source')
    lock=p.parent/'.verity-journal.lock'
    lock.mkdir(mode=0o700)  # refuse busy or stale lock; cooperating writers only
    try:
        if p.is_symlink() or not stat.S_ISREG(p.stat().st_mode): raise ValueError('not a regular journal')
        with p.open('rb') as f: raw=f.read(journal.MAX_BYTES+1)
        summary=inspect_bytes(raw)
        if archive is not None:
            dest=Path(archive)
            if dest.suffix!='.json' or dest.name=='journal.json' or not dest.parent.is_dir() or dest.parent.is_symlink() or dest.is_symlink(): raise ValueError('invalid archive destination')
            # Exclusive creation; never overwrites. Explicit copy only; source remains untouched.
            created=False
            try:
                with dest.open('xb') as f:
                    created=True; f.write(raw); f.flush(); os.fsync(f.fileno())
                with dest.open('rb') as f: archived=f.read(journal.MAX_BYTES+1)
                if archived!=raw: raise OSError('archive verification failed')
            except Exception:
                if created: dest.unlink(missing_ok=True)
                raise
        return summary
    finally:
        lock.rmdir()

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source');parser.add_argument('--copy-to',help='explicit new .json archive path; never overwrites')
    args=parser.parse_args()
    try: print(json.dumps(examine(args.source,args.copy_to),indent=2));return 0
    except (ValueError,OSError,UnicodeError,RecursionError):
        print('Journal audit refused: unavailable, busy, invalid or destination already exists.',file=__import__('sys').stderr);return 1
if __name__=='__main__': raise SystemExit(main())
