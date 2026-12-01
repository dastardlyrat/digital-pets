import sys,tempfile,unittest,hashlib
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'transport'))
import audit,journal
class AuditTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup);self.d=Path(self.tmp.name);self.p=self.d/'journal.json';self.dest=self.d/'archive.json'
  journal.append(self.p,{'schema':journal.SCHEMA,'host':'codex','provenance':'unverified','session':'a'*64,'event':'tool-start','received_at':journal.now()})
 def test_summary(self):
  raw=self.p.read_bytes();s=audit.examine(self.p);self.assertEqual(s['sha256'],hashlib.sha256(raw).hexdigest());self.assertEqual(s['accepted_receipts'],1);self.assertEqual(s['delivery_health'],'unknown');self.assertEqual(raw,self.p.read_bytes());self.assertNotIn('a'*64,str(s))
 def test_archive(self):
  raw=self.p.read_bytes();audit.examine(self.p,self.dest);self.assertEqual(raw,self.dest.read_bytes());self.assertEqual(raw,self.p.read_bytes());self.assertRaises(FileExistsError,audit.examine,self.p,self.dest)
 def test_busy(self):
  (self.d/'.verity-journal.lock').mkdir();self.assertRaises(FileExistsError,audit.examine,self.p,self.dest);self.assertFalse(self.dest.exists());self.assertTrue((self.d/'.verity-journal.lock').is_dir())
 def test_invalid(self):
  self.p.write_text('{}');self.assertRaises(ValueError,audit.examine,self.p,self.dest);self.assertFalse(self.dest.exists());self.assertEqual(self.p.read_text(),'{}')
 def test_no_overwrite(self):
  self.dest.write_text('original');self.assertRaises(FileExistsError,audit.examine,self.p,self.dest);self.assertEqual(self.dest.read_text(),'original')
if __name__=='__main__':unittest.main()
