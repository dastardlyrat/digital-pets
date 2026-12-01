'use strict';
const assert=require('node:assert/strict'),O=require('../browser/journal-observer.js');
const a='a'.repeat(64),b='b'.repeat(64),stamp='2026-12-01T12:00:00.000Z';
const rec=(session,sequence,event='tool-start')=>({schema:'verity.observation/2',host:'codex',provenance:'unverified',session,event,received_at:stamp,sequence});
const raw={schema:'verity.journal/1',epoch:'1'.repeat(32),sessions:[{host:'codex',session:a,records:[rec(a,1)]},{host:'codex',session:b,records:[rec(b,2,'turn-stop')]}]};
const j=O.inspect(raw),ambient={stage:'resting',temporal:{kind:'ambient'}};
assert.equal(O.latest(j,''),undefined);assert.equal(O.latest(j,a).sequence,1);assert.equal(O.latest(j,b).sequence,2);assert.equal(O.select(O.latest(j,a),ambient),'work');assert.equal(O.select(O.latest(j,b),ambient),'review');
for(const kind of ['protected','held','manual','acknowledgment','work-demo','recon-demo'])assert.equal(O.select(O.latest(j,a),{...ambient,temporal:{kind}}),'follow-state');
assert.equal(O.select(O.latest(j,a),{...ambient,boundary:{}}),'follow-state');
for(const stage of ['boundary','concern','acknowledgment','possibility','paused','uncertain'])assert.equal(O.select(O.latest(j,a),{...ambient,stage}),'follow-state');
const t=Date.parse(stamp);assert.equal(O.fresh(O.latest(j,a),t+15000),true);assert.equal(O.fresh(O.latest(j,a),t+15001),false);assert.equal(O.fresh(O.latest(j,a),t-2001),false);
const next=structuredClone(raw);next.sessions[0].records.push(rec(a,3,'tool-end'));const n=O.inspect(next);assert.equal(O.advance(j,n),n);assert.throws(()=>O.advance(n,j));assert.throws(()=>O.advance(j,O.inspect({...raw,epoch:'2'.repeat(32)})));
const changed=structuredClone(raw);changed.sessions[0].records[0].event='tool-end';assert.throws(()=>O.advance(j,O.inspect(changed)));
for(const patch of [{sequence:2},{host:'other'},{session:b},{received_at:'2026-02-30T00:00:00.000Z'},{extra:'private'}]){const bad=structuredClone(raw);Object.assign(bad.sessions[0].records[0],patch);assert.throws(()=>O.inspect(bad));}
console.log('Journal presentation assertions passed');
