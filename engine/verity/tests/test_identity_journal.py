import copy, hashlib, json, subprocess, sys, tempfile, unittest, uuid, concurrent.futures, time
from pathlib import Path
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1]; sys.path.insert(0,str(ROOT/'transport'))
import identity_journal as I, journal

class IdentityJournal(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.p=Path(self.tmp.name)/I.NAME; self.epoch=I.initialize(self.p)
    def request(self):
        return {'schema':I.REQUEST,'epoch':self.epoch,'observation_id':uuid.uuid4().hex,'attempt_id':uuid.uuid4().hex,'observation':{'schema':journal.SCHEMA,'host':'codex','provenance':'unverified','session':'a'*64,'event':'tool-start','received_at':'2026-12-01T12:00:00.000Z'}}
    def test_exact_retry(self):
        q=self.request(); a=I.append(self.p,q); raw=self.p.read_bytes()
        b=I.append(self.p,copy.deepcopy(q)); self.assertEqual(b['disposition'],'already-committed'); self.assertEqual(a['disposition'],'committed'); self.assertEqual({k:v for k,v in a.items() if k!='disposition'},{k:v for k,v in b.items() if k!='disposition'}); self.assertEqual(raw,self.p.read_bytes())
    def test_payload_not_identity(self):
        a,b=self.request(),self.request(); self.assertEqual(a['observation'],b['observation']); I.append(self.p,a); self.assertEqual(I.append(self.p,b)['sequence'],2)
    def test_conflicts(self):
        q=self.request(); I.append(self.p,q); raw=self.p.read_bytes()
        for field in ('attempt_id','observation_id','event','received_at','session','swap'):
            bad=copy.deepcopy(q)
            if field=='swap': bad['attempt_id'],bad['observation_id']=bad['observation_id'],bad['attempt_id']
            elif field in ('attempt_id','observation_id'): bad[field]=uuid.uuid4().hex
            else: bad['observation'][field]={'event':'tool-end','received_at':'2026-12-01T12:00:01.000Z','session':'b'*64}[field]
            with self.subTest(field=field), self.assertRaises(I.ConflictError): I.append(self.p,bad)
            self.assertEqual(raw,self.p.read_bytes())
    def test_epoch_guard(self):
        q=self.request(); q['epoch']=uuid.uuid4().hex; raw=self.p.read_bytes()
        with self.assertRaises(I.EpochError): I.append(self.p,q)
        self.assertEqual(raw,self.p.read_bytes())
    def test_full_partition_retry(self):
        first=self.request(); I.append(self.p,first)
        for _ in range(63): I.append(self.p,self.request())
        raw=self.p.read_bytes(); self.assertEqual(I.append(self.p,first)['disposition'],'already-committed')
        with self.assertRaises(journal.CapacityError): I.append(self.p,self.request())
        self.assertEqual(raw,self.p.read_bytes())
    def test_post_replace_uncertainty(self):
        q=self.request(); replace=I.os.replace
        def fail_after(a,b): replace(a,b); raise OSError('injected after replace')
        with patch.object(I.os,'replace',side_effect=fail_after),self.assertRaises(journal.CommitUncertainError): I.append(self.p,q)
        raw=self.p.read_bytes(); self.assertEqual(I.append(self.p,q)['disposition'],'already-committed'); self.assertEqual(raw,self.p.read_bytes())
    def test_pre_replace_uncertainty(self):
        q=self.request(); raw=self.p.read_bytes()
        with patch.object(I.os,'replace',side_effect=OSError('injected before replace')),self.assertRaises(journal.CommitUncertainError): I.append(self.p,q)
        self.assertEqual(raw,self.p.read_bytes()); self.assertEqual(I.append(self.p,q)['disposition'],'committed')
    def test_concurrent_retry(self):
        q=self.request()
        def run(_):
            for _ in range(200):
                try: return I.append(self.p,q)['disposition']
                except journal.BusyError: time.sleep(.002)
            raise AssertionError('busy')
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool: result=list(pool.map(run,range(16)))
        self.assertEqual(result.count('committed'),1); self.assertEqual(result.count('already-committed'),15); self.assertEqual(I.validate(I.read(self.p)),1)
    def test_migrate(self):
        legacy=self.p.parent/'journal.json'; q=self.request(); r=journal.append(legacy,q['observation']); raw=legacy.read_bytes(); self.p.unlink(); self.epoch=I.initialize(self.p,raw); j=I.read(self.p)
        self.assertEqual(j['origin']['sha256'],hashlib.sha256(raw).hexdigest()); self.assertEqual(j['sessions'][0]['records'][0],{'record':r,'linkage':I.LEGACY}); self.assertEqual(I.append(self.p,self.request())['sequence'],2); self.assertEqual(legacy.read_bytes(),raw)
        with self.assertRaises(FileExistsError): I.initialize(self.p,raw)
    def test_missing_corrupt_and_busy(self):
        q=self.request(); self.p.unlink()
        with self.assertRaises(FileNotFoundError): I.append(self.p,q)
        self.assertFalse(self.p.exists()); self.p.write_bytes(b'bad')
        with self.assertRaises(ValueError): I.append(self.p,q)
        self.assertEqual(self.p.read_bytes(),b'bad'); (self.p.parent/'.verity-identity.lock').mkdir()
        with self.assertRaises(journal.BusyError): I.append(self.p,q)
        self.assertEqual(self.p.read_bytes(),b'bad')
    def test_read_only_reconciliation(self):
        q=self.request(); old=self.p.read_bytes(); self.assertEqual(I.inspect_request(old,q)['status'],'not-in-snapshot'); I.append(self.p,q); raw=self.p.read_bytes()
        self.assertEqual(I.inspect_request(raw,q)['status'],'matching-record')
        self.assertEqual(I.inspect_request(old,q)['status'],'not-in-snapshot')
        bad=copy.deepcopy(q); bad['observation']['event']='tool-end'; self.assertEqual(I.inspect_request(raw,bad)['status'],'identity-conflict')
        bad['epoch']=uuid.uuid4().hex; self.assertEqual(I.inspect_request(raw,bad)['status'],'epoch-mismatch')
        self.assertEqual(raw,self.p.read_bytes())
    def test_wire_parity(self):
        I.append(self.p,self.request()); I.append(self.p,self.request()); raw=self.p.read_bytes(); j=I.read(self.p)
        def wire(x): return (json.dumps(x,separators=(',',':'))+'\n').encode()
        cases=[(raw,True),(raw.rstrip(),False),(raw.replace(b'"sequence":1',b'"sequence":1.0'),False),(raw.replace(b'"sequence":1',b'"sequence":1,"sequence":1'),False)]
        for mode in ('duplicate','cross-role','legacy','gap','extra','bad-origin'):
            x=copy.deepcopy(j); es=x['sessions'][0]['records']
            if mode=='duplicate': es[1]['linkage']=es[0]['linkage']
            elif mode=='cross-role': es[1]['linkage']['attempt_id']=es[0]['linkage']['observation_id']
            elif mode=='legacy': es[0]['linkage']=I.LEGACY
            elif mode=='gap': es[1]['record']['sequence']=3
            elif mode=='extra': es[0]['linkage']['extra']='private'
            else: x['origin']={'epoch':uuid.uuid4().hex,'sha256':'a'*64,'count':1}
            cases.append((wire(x),False))
        # Valid migrated snapshot and attempted invented historical linkage.
        legacy=self.p.parent/'journal.json'; journal.append(legacy,self.request()['observation']); self.p.unlink(); I.initialize(self.p,legacy.read_bytes()); m=I.read(self.p); cases.append((self.p.read_bytes(),True)); m['sessions'][0]['records'][0]['linkage']=j['sessions'][0]['records'][0]['linkage']; cases.append((wire(m),False))
        runner="const P=require(process.argv[1]),fs=require('fs');console.log(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(x=>{try{P.parse(Buffer.from(x,'hex').toString('utf8'));return true}catch(e){return false}})))"
        results=json.loads(subprocess.run(['node','-e',runner,str(ROOT/'transport/identity-journal-reader.js')],input=json.dumps([b.hex() for b,_ in cases]),capture_output=True,text=True,check=True).stdout)
        self.assertEqual(len(results),len(cases))
        for (b,expected),js in zip(cases,results):
            try: I.parse_wire(b); py=True
            except (ValueError,UnicodeError): py=False
            self.assertEqual(py,expected); self.assertEqual(js,expected)
if __name__=='__main__': unittest.main(verbosity=2)
