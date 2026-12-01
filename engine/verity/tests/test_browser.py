"""Optional headless Chromium UI regression. Picker is a synthetic read-only test double."""
import json, os, tempfile
from datetime import datetime, timezone, timedelta
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
A='a'*64;B='b'*64

def stamp(delta=0):return (datetime.now(timezone.utc)+timedelta(seconds=delta)).isoformat(timespec='milliseconds').replace('+00:00','Z')
def record(session,seq,event='tool-start',delta=0):return dict(schema='verity.observation/2',host='codex',provenance='unverified',session=session,event=event,received_at=stamp(delta),sequence=seq)
def payload(a,b):return json.dumps(dict(schema='verity.journal/1',epoch='1'*32,sessions=[dict(host='codex',session=A,records=a),dict(host='codex',session=B,records=b)]),separators=(',',':'))+'\n'
with sync_playwright() as p:
 # Use Playwright's installed Chromium unless an approved executable is explicitly supplied.
 launch_options=dict(headless=True,chromium_sandbox=True,args=['--disable-background-networking'])
 if os.environ.get('VERITY_CHROMIUM'):launch_options['executable_path']=os.environ['VERITY_CHROMIUM']
 browser=p.chromium.launch(**launch_options)
 page=browser.new_page(reduced_motion='reduce');errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
 page.route('**/*',lambda r:r.continue_() if r.request.url.startswith('file:') else r.abort())
 page.add_init_script('''window.showDirectoryPicker=async()=>({getFileHandle:async(name,opts)=>{if(name!=="journal.json"||opts.create!==false)throw Error("Unexpected file operation");return {getFile:async()=>new File([window.testJournal],"journal.json",{type:"application/json"})}}});''')
 page.goto((ROOT/'browser/index.html').as_uri());preview=page.locator('#expression-preview');status=page.locator('#codex-observation-status');select=page.locator('#codex-session-select')
 expect(preview).to_have_value('follow-state')
 page.locator('#codex-observation-file').set_input_files(str(ROOT/'examples/sample-observation.json'));expect(preview).to_have_value('work');expect(status).to_contain_text('historical-observation');page.locator('#codex-observation-clear').click();expect(preview).to_have_value('follow-state');print('PASS historical import and detach')
 page.locator('#codex-observation-file').set_input_files(str(ROOT/'examples/sample-observation.json'));expect(preview).to_have_value('work');preview.select_option('wave');expect(preview).to_have_value('wave');expect(status).to_contain_text('Detached');preview.select_option('follow-state');print('PASS manual expression overrides attachment')
 a=[record(A,1)];b=[record(B,2,'turn-stop')];page.evaluate('(x)=>window.testJournal=x',payload(a,b));page.locator('#codex-observation-watch').click();expect(select).to_be_enabled();expect(preview).to_have_value('follow-state');select.select_option(A);expect(preview).to_have_value('work');select.select_option(B);expect(preview).to_have_value('review');print('PASS watch explicit selection and partition switching')
 # Stale receipt on selected session must clear expression; previous accepted bytes remain intact.
 b.append(record(B,3,'tool-start',-60));page.evaluate('(x)=>window.testJournal=x',payload(a,b));expect(preview).to_have_value('follow-state',timeout=4000);expect(status).to_contain_text('unknown');print('PASS expiry on selected session')
 b.append(record(B,4,'tool-start'));page.evaluate('(x)=>window.testJournal=x',payload(a,b));expect(preview).to_have_value('work',timeout=4000)
 page.locator('#event-kind').select_option('hardwall');page.locator('#event-text').fill('Synthetic boundary');page.locator('#event-form button[type=submit]').click();expect(preview).to_have_value('follow-state');expect(page.locator('#boundary-notice')).to_be_visible();expect(status).to_contain_text('core-precedence');print('PASS real boundary overrides watched pose')
 page.evaluate('(x)=>window.testJournal=x',payload(a,b[:2]));expect(status).to_contain_text('Detached',timeout=4000);expect(select).to_be_disabled();print('PASS rollback detaches')
 assert not errors,errors
 browser.close()
