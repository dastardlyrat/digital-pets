"""Local identity, compatibility and read-only snapshot reconciliation."""
import copy, json, subprocess, sys, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'adapters/codex'))
import journal_observer as observer
import journal, reconciliation as rec

class ReconciliationTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory(); self.addCleanup(tmp.cleanup)
        self.p=Path(tmp.name)/'journal.json'
        self.raw=b'{"hook_event_name":"PreToolUse","session_id":"PRIVATE","prompt":"SECRET"}'
    def receive(self):
        d=observer.receive_details(self.raw,self.p); rec.validate_diagnostic(d); return d
    def status(self,d,raw): return rec.reconcile(d,raw)['status']
    def test_matching_and_append_preserves_match(self):
        d=self.receive(); before=self.p.read_bytes()
        self.assertEqual(d['outcome'],'accepted');self.assertEqual(d['append_attempts'],1)
        self.assertEqual(self.status(d,before),'matching-record')
        self.receive();self.assertEqual(self.status(d,self.p.read_bytes()),'matching-record')
    def test_distinct_identical_observations(self):
        with patch.object(journal,'now',return_value='2026-12-01T00:00:00.000Z'):
            a,b=self.receive(),self.receive()
        self.assertNotEqual(a['attempt_id'],b['attempt_id']);self.assertNotEqual(a['observation_id'],b['observation_id'])
        self.assertEqual(a['receipt']['epoch'],b['receipt']['epoch'])
        self.assertNotEqual(a['receipt']['sequence'],b['receipt']['sequence'])
        self.assertNotEqual(a['receipt']['record_sha256'],b['receipt']['record_sha256'])
        self.assertEqual(journal.validate(journal.parse_wire(self.p.read_bytes())),2)
    def test_retry_identity_count(self):
        actual=journal.append_with_receipt; calls=[]
        def append(p,o):
            calls.append(copy.deepcopy(o))
            if len(calls)<3: raise journal.BusyError('busy')
            return actual(p,o)
        with patch.object(journal,'append_with_receipt',side_effect=append),patch.object(observer.time,'sleep'):
            d=self.receive()
        self.assertEqual(d['append_attempts'],3);self.assertEqual(d['outcome'],'accepted');self.assertEqual(calls,[calls[0]]*3)
    def test_rejected_and_busy(self):
        d=observer.receive_details(b'{}',self.p);rec.validate_diagnostic(d)
        self.assertEqual((d['observation_id'],d['append_attempts'],d['receipt']),('unassigned',0,'unassigned'))
        (self.p.parent/'.verity-journal.lock').mkdir()
        with patch.object(observer.time,'sleep'): d=self.receive()
        self.assertEqual((d['outcome'],d['append_attempts'],d['receipt']),('transport-busy',10,'unassigned'))
    def test_uncertain_commit_never_claims_match(self):
        with patch.object(Path,'rmdir',side_effect=OSError('cleanup')): d=self.receive()
        self.assertEqual(d['outcome'],'delivery-unknown');self.assertEqual(d['append_attempts'],1)
        self.assertEqual(journal.validate(journal.parse_wire(self.p.read_bytes())),1)
        self.assertEqual(self.status(d,self.p.read_bytes()),'unresolved-no-locator')
    def test_post_commit_locator_failure(self):
        with patch.object(rec,'locator',side_effect=ValueError('locator')): d=self.receive()
        self.assertEqual(d['outcome'],'delivery-unknown');self.assertEqual(d['receipt'],'unassigned')
        self.assertEqual(journal.validate(journal.parse_wire(self.p.read_bytes())),1)
    def test_epoch_absence_conflict(self):
        a=self.receive();old=self.p.read_bytes();b=self.receive();raw=self.p.read_bytes()
        self.assertEqual(self.status(b,old),'not-in-snapshot')
        j=journal.parse_wire(raw);j['epoch']='0'*32
        self.assertEqual(self.status(a,journal.encode(j)),'epoch-mismatch')
        j=journal.parse_wire(raw);j['sessions'][0]['records'][0]['event']='turn-stop'
        self.assertEqual(self.status(a,journal.encode(j)),'record-conflict')
    def test_malformed_diagnostics_and_snapshot(self):
        d=self.receive();raw=self.p.read_bytes()
        for delta in [{'host_delivery':'verified'},{'attempt_id':'bad'},{'observation_id':d['attempt_id']},{'append_attempts':True},{'outcome':'delivery-unknown'},{'receipt':{**d['receipt'],'sequence':True}},{'extra':'x'}]:
            with self.subTest(delta=delta),self.assertRaises(ValueError):rec.reconcile({**d,**delta},raw)
        with self.assertRaises(ValueError):rec.reconcile(d,b'{}')
    def test_cli_opt_in_and_read_only(self):
        run=subprocess.run([sys.executable,str(ROOT/'adapters/codex/journal_observer.py'),'--output',str(self.p),'--report-identity'],input=self.raw,capture_output=True,check=True)
        self.assertEqual(run.stdout,b'');self.assertNotIn(b'PRIVATE',run.stderr);self.assertNotIn(b'SECRET',run.stderr)
        d=json.loads(run.stderr);rec.validate_diagnostic(d);before=self.p.read_bytes()
        report=self.p.parent/'receipt.json';report.write_bytes(run.stderr)
        args=[sys.executable,str(ROOT/'transport/reconciliation.py'),str(report),str(self.p)]
        run=subprocess.run(args,capture_output=True,check=True)
        self.assertEqual(json.loads(run.stdout)['status'],'matching-record');self.assertEqual(self.p.read_bytes(),before)
        self.assertEqual(set(x.name for x in self.p.parent.iterdir()),{'journal.json','receipt.json'})
        report.write_bytes(b' '*4097);run=subprocess.run(args,capture_output=True)
        self.assertEqual(run.returncode,1);self.assertEqual(run.stdout,b'');self.assertEqual(self.p.read_bytes(),before)
    def test_forged_report_not_authentication(self):
        d=self.receive();raw=self.p.read_bytes();d['attempt_id']='f'*32
        result=rec.reconcile(d,raw)
        self.assertEqual(result['status'],'matching-record');self.assertEqual(result['provenance'],'unverified');self.assertEqual(result['host_delivery'],'unknown')

if __name__=='__main__':unittest.main(verbosity=2)
