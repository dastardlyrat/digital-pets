"""Read-only local receipt reconciliation. No replay, repair, or host proof."""
import argparse, hashlib, json, stat, sys
from pathlib import Path
import journal

RECEIPT_SCHEMA='verity.receipt-identity/1'
OUTCOMES=frozenset(('accepted','rejected-input','transport-busy','capacity-reached','integrity-failure','transport-unavailable','delivery-unknown'))
UNASSIGNED='unassigned'
MAX_DIAGNOSTIC=4096

def locator(epoch,record):
    journal.validate_record(record)
    if type(epoch) is not str or not journal.EPOCH.fullmatch(epoch): raise ValueError('epoch')
    payload=json.dumps(record,sort_keys=True,ensure_ascii=True,separators=(',',':')).encode('ascii')
    return {'epoch':epoch,'sequence':record['sequence'],'record_sha256':hashlib.sha256(payload).hexdigest()}

def hex_id(value,pattern):
    return type(value) is str and pattern.fullmatch(value) is not None

def validate_diagnostic(d):
    if not journal.exact(d,'schema attempt_id observation_id append_attempts outcome host_delivery receipt') or d['schema']!=RECEIPT_SCHEMA or d['host_delivery']!='unknown' or not hex_id(d['attempt_id'],journal.EPOCH): raise ValueError('diagnostic contract')
    n=d['append_attempts']; o=d['outcome']; obs=d['observation_id']; r=d['receipt']
    if type(n) is not int or not 0<=n<=10 or type(o) is not str or o not in OUTCOMES: raise ValueError('diagnostic values')
    if n==0:
        if obs!=UNASSIGNED or o not in ('rejected-input','delivery-unknown'): raise ValueError('unassigned observation')
    elif not hex_id(obs,journal.EPOCH) or obs==d['attempt_id'] or o=='rejected-input': raise ValueError('observation identity')
    if o=='transport-busy' and n!=10: raise ValueError('retry count')
    if o=='accepted':
        if n==0 or not journal.exact(r,'epoch sequence record_sha256') or not hex_id(r['epoch'],journal.EPOCH) or not hex_id(r['record_sha256'],journal.HEX) or type(r['sequence']) is not int or not 1<=r['sequence']<=journal.MAX_SESSIONS*journal.MAX_EVENTS: raise ValueError('receipt locator')
    elif r!=UNASSIGNED: raise ValueError('unconfirmed receipt locator')
    return d

def reconcile(d,raw):
    validate_diagnostic(d)
    j=journal.parse_wire(raw)
    r=d['receipt']
    if r==UNASSIGNED: status='unresolved-no-locator'
    elif r['epoch']!=j['epoch']: status='epoch-mismatch'
    else:
        record=next((x for s in j['sessions'] for x in s['records'] if x['sequence']==r['sequence']),UNASSIGNED)
        if record==UNASSIGNED: status='not-in-snapshot'
        elif locator(j['epoch'],record)==r: status='matching-record'
        else: status='record-conflict'
    return {'schema':'verity.reconciliation/1','attempt_id':d['attempt_id'],'status':status,
            'host_delivery':'unknown','provenance':'unverified'}

def read_snapshot(path,limit):
    # Trusted operator-owned directory only; no locks or writes. Atomic journal replacement
    # yields an old or new snapshot under cooperating writers, never proof of latest state.
    p=Path(path)
    if p.is_symlink() or p.parent.is_symlink() or not stat.S_ISREG(p.stat().st_mode): raise ValueError('not a regular file')
    with p.open('rb') as f: raw=f.read(limit+1)
    if len(raw)>limit: raise ValueError('size limit')
    return raw

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('diagnostic');p.add_argument('snapshot');args=p.parse_args()
    try:
        d=journal.decode(read_snapshot(args.diagnostic,MAX_DIAGNOSTIC).decode('ascii'))
        result=reconcile(d,read_snapshot(args.snapshot,journal.MAX_BYTES))
        print(json.dumps(result,separators=(',',':')));return 0
    except (ValueError,OSError,UnicodeError,RecursionError):
        print('Reconciliation refused: unavailable or invalid input.',file=sys.stderr);return 1
if __name__=='__main__': raise SystemExit(main())
