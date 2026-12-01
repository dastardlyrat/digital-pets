import concurrent.futures, json, subprocess, sys, tempfile, unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'adapters/codex'))
import journal_observer as adapter
import journal
class JournalTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup); self.p=Path(self.tmp.name)/'journal.json'
 def record(self,session='a',event='PreToolUse'):
  return adapter.normalize({'session_id':session,'hook_event_name':event,'prompt':'PRIVATE','tool_input':{'command':'SECRET'}})
 def read(self): return journal.decode(self.p.read_bytes())
 def test_partition_and_order(self):
  for s in ['a','b','a']: journal.append(self.p,self.record(s))
  j=self.read(); self.assertEqual(journal.validate(j),3); self.assertEqual([[r['sequence'] for r in s['records']] for s in j['sessions']],[[1,3],[2]])
  self.assertNotIn('PRIVATE',self.p.read_text()); self.assertNotIn('SECRET',self.p.read_text())
 def test_capacity_no_eviction(self):
  for i in range(64): journal.append(self.p,self.record())
  old=self.p.read_bytes()
  with self.assertRaises(ValueError): journal.append(self.p,self.record())
  self.assertEqual(old,self.p.read_bytes()); journal.append(self.p,self.record('b'))
 def test_session_capacity(self):
  for i in range(16): journal.append(self.p,self.record(str(i)))
  old=self.p.read_bytes()
  with self.assertRaises(ValueError): journal.append(self.p,self.record('17'))
  self.assertEqual(old,self.p.read_bytes())
 def test_busy_lock(self):
  journal.append(self.p,self.record()); old=self.p.read_bytes(); (self.p.parent/'.verity-journal.lock').mkdir()
  with self.assertRaises(FileExistsError): journal.append(self.p,self.record())
  self.assertEqual(old,self.p.read_bytes())
 def test_corrupt_no_repair(self):
  self.p.write_text('{"schema":"wrong"}'); old=self.p.read_bytes()
  with self.assertRaises(ValueError): journal.append(self.p,self.record())
  self.assertEqual(old,self.p.read_bytes())
 def test_concurrent_processes(self):
  def run(i): return subprocess.run([sys.executable,str(ROOT/'adapters/codex/journal_observer.py'),'--output',str(self.p)],input=json.dumps({'session_id':str(i%2),'hook_event_name':'Stop'}),text=True,capture_output=True,check=True)
  with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool: results=list(pool.map(run,range(12)))
  self.assertTrue(all(not r.stdout and not r.stderr for r in results)); self.assertEqual(journal.validate(self.read()),12)
 def test_contract_rejects_unknown(self):
  with self.assertRaises(ValueError): adapter.normalize({'session_id':'a','hook_event_name':'NoSuchEvent'})
  with self.assertRaises(ValueError): journal.append(self.p,{**self.record(),'host':'unregistered'})
  with self.assertRaises(ValueError): journal.decode('{"a":1,"a":2}')
 def test_symlink(self):
  target=self.p.parent/'target'; target.write_text('original'); self.p.symlink_to(target)
  with self.assertRaises(ValueError): journal.append(self.p,self.record())
  self.assertEqual(target.read_text(),'original')
 def test_timestamp_and_sequence(self):
  journal.append(self.p,self.record()); j=self.read(); j['sessions'][0]['records'][0]['received_at']='2026-02-30T00:00:00.000Z'
  with self.assertRaises(ValueError): journal.validate(j)
  j=self.read(); j['sessions'][0]['records'][0]['sequence']=2
  with self.assertRaises(ValueError): journal.validate(j)
if __name__=='__main__': unittest.main()
