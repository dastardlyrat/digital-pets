"""Synthetic receipt-outcome tests. No actual host hooks or browser."""
import json, subprocess, sys, tempfile, unittest
from unittest.mock import patch
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'adapters/codex'))
import journal_observer as observer
import journal

class ReceiptHealth(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory(); self.addCleanup(tmp.cleanup)
        self.p=Path(tmp.name)/'journal.json'
        self.raw=b'{"hook_event_name":"PreToolUse","session_id":"PRIVATE","prompt":"SECRET"}'
    def receive(self): return observer.receive(self.raw,self.p)
    def test_accept(self):
        self.assertEqual(self.receive(),'accepted')
        self.assertEqual(journal.validate(journal.parse_wire(self.p.read_bytes())),1)
    def test_bad_input(self):
        for raw in [b'{}',b'[]',b'{',b' '*262145,b'{"hook_event_name":"Stop","session_id":"\\ud800"}']:
            self.assertEqual(observer.receive(raw,self.p),'rejected-input')
        self.assertFalse(self.p.exists())
    def test_unavailable(self):
        self.assertEqual(observer.receive(self.raw,self.p.parent/'missing'/'journal.json'),'transport-unavailable')
    def test_busy(self):
        (self.p.parent/'.verity-journal.lock').mkdir()
        with patch.object(observer.time,'sleep') as sleep:
            self.assertEqual(self.receive(),'transport-busy'); self.assertEqual(sleep.call_count,9)
        self.assertFalse(self.p.exists())
        self.assertTrue((self.p.parent/'.verity-journal.lock').is_dir())
    def test_integrity(self):
        self.p.write_bytes(b'{}'); self.assertEqual(self.receive(),'integrity-failure');self.assertEqual(self.p.read_bytes(),b'{}')
    def test_capacity(self):
        for _ in range(64): self.assertEqual(self.receive(),'accepted')
        before=self.p.read_bytes();self.assertEqual(self.receive(),'capacity-reached');self.assertEqual(self.p.read_bytes(),before)
    def test_total_capacity(self):
        # Create a valid fully occupied fixture without executing 1024 writes.
        observation=observer.normalize(journal.decode(self.raw))
        sessions=[]
        for i in range(16):
            session=f'{i:064x}';records=[{**observation,'session':session,'sequence':i*64+k+1} for k in range(64)]
            sessions.append({'host':'codex','session':session,'records':records})
        before=journal.encode({'schema':journal.JOURNAL,'epoch':'a'*32,'sessions':sessions});self.p.write_bytes(before)
        self.assertEqual(self.receive(),'capacity-reached');self.assertEqual(self.p.read_bytes(),before)
    def test_commit_unknown_no_retry(self):
        with patch.object(journal.os,'replace',side_effect=OSError('private path')) as replace:
            self.assertEqual(self.receive(),'delivery-unknown');self.assertEqual(replace.call_count,1)
        self.assertFalse(self.p.exists())
    def test_cleanup_failure_no_retry(self):
        with patch.object(Path,'rmdir',side_effect=OSError('private path')):
            self.assertEqual(self.receive(),'delivery-unknown')
        self.assertEqual(journal.validate(journal.parse_wire(self.p.read_bytes())),1)
        self.assertTrue((self.p.parent/'.verity-journal.lock').is_dir())
    def test_nonlock_fileexists_no_retry(self):
        with patch.object(journal.tempfile,'NamedTemporaryFile',side_effect=FileExistsError('not a lock')) as create:
            self.assertEqual(self.receive(),'transport-unavailable');self.assertEqual(create.call_count,1)
    def test_cli_privacy_and_no_authority(self):
        cmd=[sys.executable,str(ROOT/'adapters/codex/journal_observer.py'),'--output',str(self.p),'--report-outcome']
        for raw,expected in [(self.raw,'accepted'),(b'{}','rejected-input')]:
            run=subprocess.run(cmd,input=raw,capture_output=True,check=True)
            self.assertEqual(run.stdout,b'');self.assertEqual(json.loads(run.stderr),{'schema':'verity.receipt-outcome/1','outcome':expected,'host_delivery':'unknown'})
        self.assertEqual(journal.validate(journal.parse_wire(self.p.read_bytes())),1)
if __name__=='__main__': unittest.main(verbosity=2)
