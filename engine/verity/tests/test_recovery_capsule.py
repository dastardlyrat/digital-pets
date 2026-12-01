"""Synthetic recovery tests; no host or browser access."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'adapters/codex'))
import journal_observer as observer
import journal
import recovery_capsule as cap

class RecoveryTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(); self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name); self.j = self.root/'journal.json'; self.d = self.root/'receipt.json'; self.c = self.root/'capsule.json'
        self.payload = b'{"hook_event_name":"PreToolUse","session_id":"PRIVATE","prompt":"SECRET"}'
        self.details = observer.receive_details(self.payload, self.j)
        self.d.write_bytes((json.dumps(self.details, indent=2)+'\n').encode('ascii'))
    def make(self): return cap.build(self.d.read_bytes(), self.j.read_bytes())
    def test_exact_bytes(self):
        raw = self.make(); obj = json.loads(raw)
        self.assertEqual(obj['diagnostic_ascii'].encode('ascii'), self.d.read_bytes())
        self.assertEqual(obj['snapshot_ascii'].encode('ascii'), self.j.read_bytes())
        result = cap.verify(raw)
        self.assertEqual(result['reconciliation']['status'], 'matching-record')
        self.assertEqual(result['reconciliation']['provenance'], 'unverified')
        self.assertEqual(result['replay_authority'], 'denied')
        self.assertEqual(result['snapshot_freshness'], 'unknown')
        self.assertNotIn(b'PRIVATE', raw); self.assertNotIn(b'SECRET', raw)
    def test_capture_and_no_overwrite(self):
        d,j = self.d.read_bytes(),self.j.read_bytes()
        self.assertEqual(cap.capture(self.d,self.j,self.c),cap.verify(self.c.read_bytes()))
        before=self.c.read_bytes()
        with self.assertRaises(FileExistsError): cap.capture(self.d,self.j,self.c)
        self.assertEqual(before,self.c.read_bytes()); self.assertEqual(d,self.d.read_bytes());self.assertEqual(j,self.j.read_bytes())
    def test_uncertain_not_linked(self):
        self.details.update(outcome='delivery-unknown',receipt='unassigned')
        self.d.write_text(json.dumps(self.details),encoding='ascii')
        self.assertEqual(cap.verify(self.make())['reconciliation']['status'],'unresolved-no-locator')
    def test_conflict_preserved(self):
        self.details['receipt']['record_sha256']='0'*64
        self.d.write_text(json.dumps(self.details),encoding='ascii')
        self.assertEqual(cap.verify(self.make())['reconciliation']['status'],'record-conflict')
    def test_old_snapshot_not_loss(self):
        old=self.j.read_bytes(); d=observer.receive_details(self.payload,self.j)
        result=cap.verify(cap.build(json.dumps(d).encode('ascii'),old))
        self.assertEqual(result['reconciliation']['status'],'not-in-snapshot')
        self.assertEqual(result['reconciliation']['host_delivery'],'unknown')
    def test_epoch_mismatch(self):
        j=journal.parse_wire(self.j.read_bytes());j['epoch']='f'*32
        result=cap.verify(cap.build(self.d.read_bytes(),journal.encode(j)))
        self.assertEqual(result['reconciliation']['status'],'epoch-mismatch')
    def test_modified_fields_and_wire(self):
        raw=self.make(); obj=json.loads(raw)
        for k,v in [('diagnostic_sha256','0'*64),('snapshot_sha256','0'*64),('reconciliation',{}),('snapshot_ascii',obj['snapshot_ascii']+' '),('extra','x')]:
            with self.subTest(k=k), self.assertRaises(ValueError): cap.verify(cap.canonical({**obj,k:v}))
        for x in [raw[:-1],raw+b' ',b'{"schema":1,"schema":2}',b' '* (cap.MAX_CAPSULE+1)]:
            with self.assertRaises(ValueError): cap.verify(x)
    def test_invalid_sources_no_destination(self):
        self.d.write_bytes(b'{}')
        with self.assertRaises(ValueError): cap.capture(self.d,self.j,self.c)
        self.assertFalse(self.c.exists())
    def test_failed_flush_preserves_destination(self):
        before=self.j.read_bytes()
        with patch.object(cap.os,'fsync',side_effect=OSError('synthetic')):
            with self.assertRaises(OSError): cap.capture(self.d,self.j,self.c)
        self.assertTrue(self.c.exists());self.assertEqual(before,self.j.read_bytes())
        with self.assertRaises(FileExistsError):cap.capture(self.d,self.j,self.c)
    def test_consistent_forgery_not_authentication(self):
        self.details['attempt_id']='e'*32
        result=cap.verify(cap.build(json.dumps(self.details).encode('ascii'),self.j.read_bytes()))
        self.assertEqual(result['reconciliation']['status'],'matching-record')
        self.assertEqual(result['reconciliation']['provenance'],'unverified')
    def test_cli_and_no_mutation(self):
        cmd=[sys.executable,str(ROOT/'transport/recovery_capsule.py')]
        a=subprocess.run(cmd+['capture',str(self.d),str(self.j),str(self.c)],capture_output=True,check=True)
        b=subprocess.run(cmd+['verify',str(self.c)],capture_output=True,check=True)
        self.assertEqual(a.stdout,b.stdout); self.assertNotIn(b'PRIVATE',a.stdout)
        raw=self.c.read_bytes(); self.c.write_bytes(raw[:-2]); before=self.c.read_bytes()
        failed=subprocess.run(cmd+['verify',str(self.c)],capture_output=True)
        self.assertEqual(failed.returncode,1);self.assertEqual(failed.stdout,b'');self.assertEqual(before,self.c.read_bytes())

if __name__=='__main__': unittest.main(verbosity=2)
