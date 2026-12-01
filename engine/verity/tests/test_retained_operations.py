import copy, sys, tempfile, unittest, uuid, concurrent.futures
from pathlib import Path
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1]; sys.path.insert(0,str(ROOT/'transport'))
import identity_journal as I, journal, retained_operations as R

class Retained(unittest.TestCase):
    def setUp(self):
        t=tempfile.TemporaryDirectory(); self.addCleanup(t.cleanup); self.root=Path(t.name)
        self.p=self.root/I.NAME; self.epoch=I.initialize(self.p); self.cp=self.root/'cp0.json'; self.pin=R.capture_checkpoint(self.p,self.cp)['sha256']
    def request(self,session='a'):
        return {'schema':I.REQUEST,'epoch':self.epoch,'observation_id':uuid.uuid4().hex,'attempt_id':uuid.uuid4().hex,'observation':{'schema':journal.SCHEMA,'host':'codex','provenance':'unverified','session':session*64,'event':'tool-start','received_at':'2026-12-01T12:00:00.000Z'}}
    def retain(self,q,name='request.json'):
        path=self.root/name; return path,R.retain_request(q,path)['sha256']
    def submit(self,r,pin,cp='unassigned',cp_pin='unassigned'):
        return R.guarded_append(self.p,r,pin,self.cp if cp=='unassigned' else cp,self.pin if cp_pin=='unassigned' else cp_pin)
    def test_retention_idempotent(self):
        q=self.request(); r,pin=self.retain(q); before=r.read_bytes(); q=dict(reversed(list(q.items())))
        self.assertEqual(R.retain_request(q,r),{'disposition':'already-retained','sha256':pin}); self.assertEqual(before,r.read_bytes()); self.assertEqual(R.load_request(r,pin),q)
        q['observation']['event']='tool-end'
        with self.assertRaises(I.ConflictError): R.retain_request(q,r)
        self.assertEqual(before,r.read_bytes())
    def test_concurrent_retention(self):
        q=self.request(); r=self.root/'r.json'
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool: results=list(pool.map(lambda _:R.retain_request(q,r),range(16)))
        self.assertEqual(sum(x['disposition']=='retained' for x in results),1); self.assertEqual(len(set(x['sha256'] for x in results)),1)
    def test_guarded_retry(self):
        r,pin=self.retain(self.request()); a=self.submit(r,pin); raw=self.p.read_bytes(); b=self.submit(r,pin)
        self.assertEqual(a['sequence'],b['sequence']); self.assertEqual(b['disposition'],'already-committed'); self.assertEqual(raw,self.p.read_bytes())
    def test_checkpoint_advance(self):
        r,pin=self.retain(self.request()); self.submit(r,pin); cp1=self.root/'cp1.json'
        a=R.capture_checkpoint(self.p,cp1,previous=self.cp,previous_pin=self.pin)
        b=R.capture_checkpoint(self.p,cp1,previous=self.cp,previous_pin=self.pin)
        self.assertEqual(a['count'],1); self.assertEqual(a['sha256'],b['sha256']); self.assertEqual(b['disposition'],'already-retained')
        r,pin=self.retain(self.request('b'),'r2.json'); self.submit(r,pin,cp1,a['sha256']); self.assertEqual(I.validate(I.read(self.p)),2)
    def test_rollback_blocked_before_retry(self):
        raw=self.p.read_bytes(); r,pin=self.retain(self.request()); self.submit(r,pin); cp1=self.root/'cp1.json'; c=R.capture_checkpoint(self.p,cp1)['sha256']; self.p.write_bytes(raw)
        with self.assertRaises(I.RollbackError): self.submit(r,pin,cp1,c)
        self.assertEqual(raw,self.p.read_bytes())
        with self.assertRaises(I.RollbackError): R.capture_checkpoint(self.p,self.root/'older.json',previous=cp1,previous_pin=c)
        self.assertFalse((self.root/'older.json').exists())
    def test_fork_rejected(self):
        r,pin=self.retain(self.request()); self.submit(r,pin); cp1=self.root/'cp1.json'; c=R.capture_checkpoint(self.p,cp1)['sha256']; j=I.read(self.p); j['sessions'][0]['records'][0]['record']['event']='tool-end'; self.p.write_bytes(I.encode(j)); raw=self.p.read_bytes()
        with self.assertRaises(I.RollbackError): self.submit(r,pin,cp1,c)
        self.assertEqual(raw,self.p.read_bytes())
    def test_pins_required(self):
        r,pin=self.retain(self.request()); before=self.p.read_bytes()
        for rp,cp in [('0'*64,self.pin),(pin,'0'*64)]:
            with self.assertRaises(ValueError): self.submit(r,rp,self.cp,cp)
        self.assertEqual(before,self.p.read_bytes())
    def test_epoch_mismatch(self):
        r,pin=self.retain(self.request()); j=I.read(self.p); j['epoch']=uuid.uuid4().hex; self.p.write_bytes(I.encode(j)); before=self.p.read_bytes()
        with self.assertRaises(I.RollbackError): self.submit(r,pin)
        self.assertEqual(before,self.p.read_bytes())
    def test_guard_inside_lock(self):
        r,pin=self.retain(self.request()); original=I.require_extension
        def check(a,b):
            self.assertTrue((self.root/'.verity-identity.lock').is_dir()); return original(a,b)
        with patch.object(I,'require_extension',side_effect=check): self.submit(r,pin)
    def test_uncertain_commit_retry(self):
        r,pin=self.retain(self.request()); replace=I.os.replace
        def fail(a,b): replace(a,b); raise OSError('injected')
        with patch.object(I.os,'replace',side_effect=fail),self.assertRaises(journal.CommitUncertainError): self.submit(r,pin)
        self.assertEqual(self.submit(r,pin)['disposition'],'already-committed'); self.assertEqual(I.validate(I.read(self.p)),1)
    def test_old_pin_limitation(self):
        # A checkpoint cannot protect events committed after it was captured.
        raw=self.p.read_bytes(); r,pin=self.retain(self.request()); self.submit(r,pin); self.p.write_bytes(raw)
        self.assertEqual(self.submit(r,pin)['disposition'],'committed')
    def test_invalid_retained_wire(self):
        r,pin=self.retain(self.request()); raw=r.read_bytes()+b' '; r.write_bytes(raw)
        with self.assertRaises(ValueError): self.submit(r,R.digest(raw))
    def test_checkpoint_no_overwrite_or_alias(self):
        with self.assertRaises(ValueError): R.capture_checkpoint(self.p,self.p)
        r,pin=self.retain(self.request()); self.submit(r,pin); before=self.cp.read_bytes()
        with self.assertRaises(I.ConflictError): R.capture_checkpoint(self.p,self.cp)
        self.assertEqual(before,self.cp.read_bytes())
    def test_live_journal_cannot_be_its_own_checkpoint(self):
        r,pin=self.retain(self.request()); raw=self.p.read_bytes()
        with self.assertRaises(ValueError): self.submit(r,pin,self.p,R.digest(raw))
        alias=self.root/'alias.json'; alias.hardlink_to(self.p)
        with self.assertRaises(ValueError): self.submit(r,pin,alias,R.digest(raw))
        self.assertEqual(raw,self.p.read_bytes())
    def test_interleaved_partitions(self):
        for i,s in enumerate('ab'):
            r,pin=self.retain(self.request(s),f'r{i}.json'); self.submit(r,pin)
        cp1=self.root/'cp1.json'; c=R.capture_checkpoint(self.p,cp1)['sha256']
        r,pin=self.retain(self.request('a'),'r3.json'); self.submit(r,pin,cp1,c)
        self.assertEqual(R.capture_checkpoint(self.p,self.root/'cp2.json',previous=cp1,previous_pin=c)['count'],3)

if __name__=='__main__': unittest.main(verbosity=2)
