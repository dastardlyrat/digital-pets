import sys, tempfile, unittest, uuid, concurrent.futures
from pathlib import Path
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1]; sys.path.insert(0,str(ROOT/'transport'))
import witness as W, identity_journal as I, journal, retained_operations as R

class Witness(unittest.TestCase):
    def setUp(self):
        t=tempfile.TemporaryDirectory(); self.addCleanup(t.cleanup); self.root=Path(t.name)
        self.live=self.root/I.NAME; self.epoch=I.initialize(self.live)
        self.base=self.root/'base.json'; self.basepin=R.capture_checkpoint(self.live,self.base)['sha256']
        self.store=self.root/'witness'; self.store.mkdir()
        self.gen=W.initialize(self.store,self.base,self.basepin)['head_sha256']
        self.q=self.new_request(); self.req,self.rpin=self.retain(self.q,'request.json')
    def new_request(self):
        return {'schema':I.REQUEST,'epoch':self.epoch,'observation_id':uuid.uuid4().hex,'attempt_id':uuid.uuid4().hex,'observation':{'schema':journal.SCHEMA,'host':'codex','provenance':'unverified','session':'a'*64,'event':'tool-start','received_at':'2026-12-01T12:00:00.000Z'}}
    def retain(self,q,name):
        p=self.root/name; return p,R.retain_request(q,p)['sha256']
    def begin(self): return W.begin(self.store,self.gen,self.req,self.rpin)['head_sha256']
    def selected(self): return R.digest(self.live.read_bytes())
    def inspect(self,pin): return W.inspect(self.store,pin,self.live,self.selected())['state']
    def finish(self,pin): return W.finish(self.store,pin,self.live,self.selected())['head_sha256']
    def commit(self): return R.guarded_append(self.live,self.req,self.rpin,self.base,self.basepin)
    def test_genesis_and_pending_retry(self):
        self.assertEqual(W.initialize(self.store,self.base,self.basepin)['head_sha256'],self.gen)
        p=self.begin(); self.assertEqual(self.begin(),p); self.assertEqual(self.inspect(p),'pending')
        self.assertEqual(len(list(self.store.glob('*.json'))),2)
    def test_complete_and_repeat(self):
        p=self.begin(); self.commit(); self.assertEqual(self.inspect(p),'committed-unwitnessed')
        f=self.finish(p); self.assertEqual(self.finish(p),f); self.assertEqual(self.inspect(f),'committed-witnessed')
        self.assertEqual(self.commit()['disposition'],'already-committed')
        self.assertEqual(I.validate(I.read(self.live)),1)
    def test_pending_blocks_new_intent(self):
        p=self.begin(); q,r=self.retain(self.new_request(),'other.json')
        for pin in (self.gen,p):
            with self.assertRaises(I.ConflictError): W.begin(self.store,pin,q,r)
    def test_missing_record_not_closed(self):
        p=self.begin(); before=self.live.read_bytes()
        with self.assertRaises(I.ConflictError): self.finish(p)
        self.assertEqual(self.inspect(p),'pending'); self.assertEqual(self.live.read_bytes(),before)
    def test_unrelated_commit_conflict(self):
        p=self.begin(); I.append(self.live,self.new_request()); self.assertEqual(self.inspect(p),'conflicted')
        with self.assertRaises(I.ConflictError): self.finish(p)
    def test_additional_commit_conflict(self):
        p=self.begin(); self.commit(); I.append(self.live,self.new_request()); self.assertEqual(self.inspect(p),'conflicted')
        with self.assertRaises(I.ConflictError): self.finish(p)
    def test_rollback_after_witness(self):
        p=self.begin(); self.commit(); f=self.finish(p); self.live.write_bytes(self.base.read_bytes())
        self.assertEqual(self.inspect(f),'conflicted')
    def test_rollback_before_witness_unresolved(self):
        p=self.begin(); self.commit(); self.live.write_bytes(self.base.read_bytes())
        self.assertEqual(self.inspect(p),'pending')
    def test_chain_head_pin_rejects_truncation(self):
        p=self.begin(); self.commit(); f=self.finish(p); (self.store/'0003.json').unlink()
        with self.assertRaises(I.ConflictError): self.inspect(f)
    def test_tamper_and_gap(self):
        p=self.begin(); f=self.store/'0002.json'; raw=f.read_bytes(); f.write_bytes(raw.replace(b'pending',b'changed'))
        with self.assertRaises(ValueError): self.inspect(p)
        f.write_bytes(raw); (self.store/'0001.json').unlink()
        with self.assertRaises(ValueError): self.inspect(p)
    def test_pin_mismatch(self):
        with self.assertRaises(ValueError): W.begin(self.store,self.gen,self.req,'0'*64)
        with self.assertRaises(ValueError): W.inspect(self.store,self.gen,self.live,'0'*64)
        with self.assertRaises(I.ConflictError): W.begin(self.store,'0'*64,self.req,self.rpin)
    def test_chain_advance_and_stale_rejection(self):
        p=self.begin(); self.commit(); f=self.finish(p)
        q,r=self.retain(self.new_request(),'next.json'); p2=W.begin(self.store,f,q,r)['head_sha256']
        I.append(self.live,R.load_request(q,r)); f2=self.finish(p2)
        self.assertEqual(self.inspect(f2),'committed-witnessed')
        with self.assertRaises(I.ConflictError): self.begin()
        with self.assertRaises(I.ConflictError): self.inspect(f)
    def test_capacity_reserves_pair(self):
        with patch.object(W,'MAX_ENTRIES',2),self.assertRaises(journal.CapacityError): self.begin()
        self.assertEqual(len(list(self.store.glob('*.json'))),1)
    def test_concurrent_pending(self):
        def try_begin(_):
            try: return self.begin()
            except journal.BusyError: return 'busy'
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool: out=list(pool.map(try_begin,range(16)))
        pins=set(out)-{'busy'}; self.assertEqual(len(pins),1); self.assertEqual(len(list(self.store.glob('*.json'))),2)
    def test_publication_uncertainty_exact_retry(self):
        original=R.preserve
        def uncertain(*a): original(*a); raise journal.CommitUncertainError('injected after publication')
        with patch.object(R,'preserve',side_effect=uncertain),self.assertRaises(journal.CommitUncertainError): self.begin()
        p=self.begin(); self.assertEqual(self.inspect(p),'pending')
    def test_no_live_write_by_witness(self):
        raw=self.live.read_bytes(); p=self.begin(); self.inspect(p)
        self.assertEqual(self.live.read_bytes(),raw)
        self.commit(); raw=self.live.read_bytes(); self.finish(p)
        self.assertEqual(self.live.read_bytes(),raw)
    def test_unknown_artifact_blocks(self):
        (self.store/'unexpected').write_text('preserve')
        with self.assertRaises(ValueError): self.begin()
    def test_unwitnessed_extension_after_closed(self):
        p=self.begin(); self.commit(); f=self.finish(p); I.append(self.live,self.new_request())
        self.assertEqual(self.inspect(f),'recovery-required')

if __name__=='__main__': unittest.main(verbosity=2)
