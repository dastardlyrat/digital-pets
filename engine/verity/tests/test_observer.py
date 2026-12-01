import json, subprocess, sys, tempfile, unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'adapters'/'codex'))
import observer
class ObserverTest(unittest.TestCase):
    def test_minimal(self):
        result=observer.normalize({'hook_event_name':'PreToolUse','session_id':'sample','prompt':'private','tool_input':{'command':'secret'}})
        self.assertEqual(set(result),{'schema','source','event','session','received_at'})
        self.assertNotIn('sample',json.dumps(result)); self.assertNotIn('secret',json.dumps(result))
    def test_reject(self):
        for v in [[],{}, {'hook_event_name':'unknown','session_id':'s'}, {'hook_event_name':'Stop','session_id':''}]:
            with self.assertRaises(ValueError): observer.normalize(v)
    def test_snapshot(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'latest.json'; raw={'hook_event_name':'Stop','session_id':'test'}
            cmd=[sys.executable,str(ROOT/'adapters/codex/observer.py'),'--output',str(p)]
            x=subprocess.run(cmd,input=json.dumps(raw),text=True,capture_output=True,check=True)
            self.assertEqual(x.stdout,''); self.assertEqual(json.loads(p.read_text())['event'],'Stop')
            old=p.read_bytes(); subprocess.run(cmd,input='{}',text=True,capture_output=True,check=True); self.assertEqual(p.read_bytes(),old)
    def test_path(self):
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaises(ValueError): observer.write_snapshot({},Path(d)/'wrong.json')
if __name__=='__main__': unittest.main()
