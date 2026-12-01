"""Cross-language wire checks using real Python and JavaScript validators; no browser."""
import copy, json, shutil, subprocess, sys, tempfile, unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'transport'))
import journal, audit

class WireParity(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.p=Path(self.tmp.name)/'journal.json'
        self.obs={'schema':journal.SCHEMA,'host':'codex','provenance':'unverified','session':'a'*64,'event':'tool-start','received_at':'2026-12-01T12:00:00.000Z'}
        journal.append(self.p,self.obs)
        self.raw=self.p.read_bytes(); self.obj=journal.decode(self.raw)
    def test_parity(self):
        node=shutil.which('node')
        self.assertIsNotNone(node,'Node.js required for parity suite')
        def modified(**patch):
            j=copy.deepcopy(self.obj); j['sessions'][0]['records'][0].update(patch)
            return (json.dumps(j,separators=(',',':'))+'\n').encode()
        cases={
          'valid':(self.raw,True),
          'pretty':(json.dumps(self.obj,indent=2).encode()+b'\n',False),
          'missing newline':(self.raw.rstrip(b'\n'),False),
          'crlf':(self.raw.rstrip(b'\n')+b'\r\n',False),
          'bom':(b'\xef\xbb\xbf'+self.raw,False),
          'duplicate key':(self.raw.replace(b'"sequence":1',b'"sequence":1,"sequence":1'),False),
          'float sequence':(self.raw.replace(b'"sequence":1',b'"sequence":1.0'),False),
          'escaped letter':(self.raw.replace(b'tool-start',b'tool-\\u0073tart'),False),
          'unicode digit':(modified(received_at='2026-12-01T12:00:00.00١Z'),False),
          'invalid date':(modified(received_at='2026-02-30T12:00:00.000Z'),False),
          'year zero':(modified(received_at='0000-01-01T12:00:00.000Z'),False),
          'gap':(modified(sequence=2),False),
          'unknown event':(modified(event='success'),False),
          'unknown field':(modified(extra='secret'),False),
        }
        runner="const O=require(process.argv[1]);const fs=require('node:fs');const cases=JSON.parse(fs.readFileSync(0,'utf8'));console.log(JSON.stringify(cases.map(x=>{try{O.parse(Buffer.from(x,'hex').toString('utf8'));return true;}catch(e){return false;}})));"
        results=json.loads(subprocess.run([node,'-e',runner,str(ROOT/'browser/journal-observer.js')],input=json.dumps([raw.hex() for raw,_ in cases.values()]),text=True,capture_output=True,check=True).stdout)
        for (name,(raw,expected)),actual in zip(cases.items(),results):
            with self.subTest(name=name):
                try: journal.parse_wire(raw); accepted=True
                except (ValueError,UnicodeError): accepted=False
                self.assertEqual(accepted,expected); self.assertEqual(actual,expected)
        self.assertEqual(len(results),len(cases))
    def test_noncanonical_never_rewritten(self):
        raw=json.dumps(self.obj,indent=2).encode(); self.p.write_bytes(raw)
        with self.assertRaises(ValueError): journal.append(self.p,self.obs)
        with self.assertRaises(ValueError): audit.examine(self.p)
        self.assertEqual(self.p.read_bytes(),raw)
        self.assertFalse((self.p.parent/'.verity-journal.lock').exists())
    def test_nonregular_destination(self):
        self.p.unlink(); self.p.mkdir()
        with self.assertRaises(ValueError): journal.append(self.p,self.obs)
        self.assertTrue(self.p.is_dir())
    def test_parent_symlink(self):
        with tempfile.TemporaryDirectory() as parent:
            link=Path(parent)/'link'
            try: link.symlink_to(self.p.parent,target_is_directory=True)
            except (OSError,NotImplementedError): self.skipTest('directory symlinks unavailable')
            with self.assertRaises(ValueError): journal.append(link/'journal.json',self.obs)
            self.assertEqual(self.p.read_bytes(),self.raw)
if __name__=='__main__': unittest.main(verbosity=2)
