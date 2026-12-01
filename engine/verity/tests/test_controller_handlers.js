'use strict';
// Unit-test actual attachment handlers extracted from app.js. No DOM/browser runtime,
// navigation, filesystem permission grant, or policy change. Rendering is stubbed.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'browser/app.js'),'utf8');
const J=require('../browser/journal-observer.js'),L=require('../browser/codex-observer.js');
const begin=source.indexOf('  function detachCodex() {');
const end=source.indexOf('    document.querySelectorAll("[data-tab]").forEach',begin);
assert(begin>=0&&end>begin,'controller unit boundaries changed');
const code=source.slice(begin,end)+'\n}\nbind();';
const A='a'.repeat(64),B='b'.repeat(64),stamp=new Date().toISOString();
const rec=(session,sequence,event='tool-start')=>({schema:'verity.observation/2',host:'codex',provenance:'unverified',session,event,received_at:stamp,sequence});
const wire=(a,b)=>JSON.stringify({schema:'verity.journal/1',epoch:'1'.repeat(32),sessions:[{host:'codex',session:A,records:a},{host:'codex',session:B,records:b}]})+'\n';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
 const elements=new Map(),timers=new Map();let timerId=0;
 const $=id=>{if(!elements.has(id))elements.set(id,{value:'',disabled:false,files:[],textContent:'',handlers:{},addEventListener(k,f){this.handlers[k]=f},replaceChildren(...children){this.children=children;this.value=children[0]?.value||''}});return elements.get(id)};
 let journalText=wire([rec(A,1)],[rec(B,2,'turn-stop')]);let pickError=false,readError=false,pendingRead;
 const directory={async getFileHandle(name,opts){assert.equal(name,'journal.json');assert.equal(opts.create,false);if(readError)throw Error('unavailable');return{async getFile(){return{size:Buffer.byteLength(journalText),text:()=>pendingRead||Promise.resolve(journalText)}}}}};
 const c={$,Option:function(text,value){this.text=text;this.value=value},window:{VerityJournalObserver:J,VerityCodexObserver:L,async showDirectoryPicker(opts){assert.equal(opts.mode,'read');if(pickError)throw Error('cancelled');return directory}},Date,clearTimeout:id=>timers.delete(id),setTimeout:f=>{timers.set(++timerId,f);return timerId},E:{},temporalRuntime:{},codexImportGeneration:0,codexWatchTimer:undefined,codexAttached:false,codexWatching:false,codexObservation:undefined,watchedJournal:undefined,watchedSession:'',previewMode:'follow-state',expressionPreviews:{wave:true,work:true},aerialPreviewElapsedMs:0,stopAnimationTimer(){},renderView(){},activeAerialPreview(){return false},revealAerialStage(){}};
 vm.createContext(c);vm.runInContext(code,c);
 const dispatch=(id,event)=>$(id).handlers[event]();
 const poll=async()=>{assert.equal(timers.size,1);const [id,f]=timers.entries().next().value;timers.delete(id);await f()};
 return {c,$,timers,dispatch,poll,setText:t=>journalText=t,failPicker:()=>pickError=true,failRead:v=>readError=v,holdRead:p=>pendingRead=p};
}
async function main(){
 let n=0;const test=async(name,f)=>{await f();console.log('PASS '+name);n++};
 await test('manual choice survives detachment',async()=>{const f=fixture();Object.assign(f.c,{codexAttached:true,codexWatching:true,previewMode:'work'});f.$('expression-preview').value='wave';f.dispatch('expression-preview','change');assert.equal(f.c.previewMode,'wave');assert.equal(f.$('expression-preview').value,'wave');assert.equal(f.c.codexAttached,false);assert.equal(f.c.codexWatching,false)});
 await test('unknown manual choice returns to follow-state',async()=>{const f=fixture();f.$('expression-preview').value='toString';f.dispatch('expression-preview','change');assert.equal(f.c.previewMode,'follow-state');assert.equal(f.$('expression-preview').value,'follow-state')});
 await test('picker cancel is detached with no polling',async()=>{const f=fixture();f.failPicker();await f.dispatch('codex-observation-watch','click');assert.equal(f.c.codexWatching,false);assert.equal(f.timers.size,0);assert.match(f.$('codex-observation-status').textContent,/Watch not started/)});
 await test('explicit session selection and switch',async()=>{const f=fixture();await f.dispatch('codex-observation-watch','click');await flush();assert.equal(f.c.codexAttached,false);assert.equal(f.$('codex-session-select').disabled,false);f.$('codex-session-select').value=A;f.dispatch('codex-session-select','change');assert.equal(f.c.codexObservation.session,A);f.$('codex-session-select').value=B;f.dispatch('codex-session-select','change');assert.equal(f.c.codexObservation.session,B)});
 await test('read failure clears attachment; validated recovery stays in selected session',async()=>{const f=fixture();await f.dispatch('codex-observation-watch','click');await flush();f.$('codex-session-select').value=A;f.dispatch('codex-session-select','change');f.failRead(true);await f.poll();assert.equal(f.c.codexAttached,false);assert.equal(f.$('codex-session-select').disabled,true);f.failRead(false);await f.poll();assert.equal(f.c.codexObservation.session,A)});
 await test('unavailable versus integrity failure',async()=>{const f=fixture();await f.dispatch('codex-observation-watch','click');await flush();f.$('codex-session-select').value=A;f.dispatch('codex-session-select','change');f.failRead(true);await f.poll();assert.match(f.$('codex-observation-status').textContent,/Journal unavailable/);f.failRead(false);f.setText('{}');await f.poll();assert.match(f.$('codex-observation-status').textContent,/integrity failure/);assert.equal(f.c.codexAttached,false);f.setText(wire([rec(A,1)],[rec(B,2,'turn-stop')]));await f.poll();assert.equal(f.c.codexObservation.session,A)});
 await test('expired versus unconfirmed time',async()=>{for(const [offset,label] of [[-60000,/expired/],[60000,/time unconfirmed/]]){const f=fixture();f.setText(wire([{...rec(A,1),received_at:new Date(Date.now()+offset).toISOString()}],[rec(B,2)]));await f.dispatch('codex-observation-watch','click');await flush();f.$('codex-session-select').value=A;f.dispatch('codex-session-select','change');assert.equal(f.c.codexAttached,false);assert.match(f.$('codex-observation-status').textContent,label);assert.match(f.$('codex-observation-status').textContent,/Activity unknown/)}});
 await test('freshness boundaries',async()=>{const now=Date.parse(stamp);assert.equal(J.freshness(undefined,now),'not-observed');assert.equal(J.freshness(rec(A,1),now-2001),'time-unconfirmed');assert.equal(J.freshness(rec(A,1),now-2000),'recent');assert.equal(J.freshness(rec(A,1),now+15000),'recent');assert.equal(J.freshness(rec(A,1),now+15001),'expired');assert.equal(J.freshness({...rec(A,1),received_at:'bad'},now),'time-unconfirmed')});
 await test('rollback detaches and stops polling',async()=>{const f=fixture();await f.dispatch('codex-observation-watch','click');await flush();f.setText(wire([rec(A,1)],[rec(B,2),rec(B,3)]));await f.poll(); // changed history is also a rollback-class rejection
 assert.equal(f.c.codexWatching,false);assert.equal(f.timers.size,0);assert.match(f.$('codex-observation-status').textContent,/Detached/)});
 await test('late read after explicit detach cannot reattach',async()=>{const f=fixture();let resolve;f.holdRead(new Promise(r=>resolve=r));await f.dispatch('codex-observation-watch','click');await flush();f.dispatch('codex-observation-clear','click');resolve(wire([rec(A,1)],[rec(B,2,'turn-stop')]));await flush();assert.equal(f.c.codexWatching,false);assert.equal(f.c.codexAttached,false);assert.equal(f.timers.size,0)});
 await test('late legacy import after detach cannot reattach',async()=>{const f=fixture();let resolve;f.$('codex-observation-file').files=[{size:200,text:()=>new Promise(r=>resolve=r)}];const pending=f.dispatch('codex-observation-file','change');f.dispatch('codex-observation-clear','click');resolve(fs.readFileSync(path.join(root,'examples/sample-observation.json'),'utf8'));await pending;assert.equal(f.c.codexAttached,false)});
 console.log(n+' controller handler unit groups passed (rendering stubbed)');
}
main().catch(e=>{console.error(e);process.exitCode=1});
