(function(root){
'use strict';
const poses=Object.freeze({'session-start':'wave','prompt-submitted':'careful-curiosity','model-request':'review','tool-start':'work','tool-end':'review','permission-request':'waiting','worker-start':'look-around','worker-end':'review','interrupted':'waiting','turn-stop':'review','session-end':'idle'});
const exact=(o,keys)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const hex=(x,n)=>typeof x==='string'&&x.length===n&&/^[a-f0-9]+$/.test(x);
function inspect(j){
 if(!exact(j,['schema','epoch','sessions'])||j.schema!=='verity.journal/1'||!hex(j.epoch,32)||!Array.isArray(j.sessions)||j.sessions.length>16)throw Error('Journal contract');
 const keys=new Set(),seqs=new Set(),sessions=[];
 for(const s of j.sessions){
  if(!exact(s,['host','session','records'])||s.host!=='codex'||!hex(s.session,64)||!Array.isArray(s.records)||!s.records.length||s.records.length>64||keys.has(s.session))throw Error('Session contract');
  keys.add(s.session);let prev=0;const records=[];
  for(const r of s.records){
   if(!exact(r,['schema','host','provenance','session','event','received_at','sequence'])||r.schema!=='verity.observation/2'||r.host!==s.host||r.provenance!=='unverified'||r.session!==s.session||typeof r.event!=='string'||!Object.hasOwn(poses,r.event)||!Number.isSafeInteger(r.sequence)||r.sequence<=prev||r.sequence>1024||seqs.has(r.sequence)||typeof r.received_at!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(r.received_at)||r.received_at.startsWith("0000-")||!Number.isFinite(Date.parse(r.received_at))||new Date(r.received_at).toISOString()!==r.received_at)throw Error('Record contract');
   prev=r.sequence;seqs.add(prev);records.push(Object.freeze({...r,pose:poses[r.event]}));
  }
  sessions.push(Object.freeze({host:s.host,session:s.session,records:Object.freeze(records)}));
 }
 for(let i=1;i<=seqs.size;i++)if(!seqs.has(i))throw Error('Sequence gap');
 return Object.freeze({epoch:j.epoch,count:seqs.size,sessions:Object.freeze(sessions)});
}
// The producer emits compact ASCII JSON plus one newline. Exact round-trip
// rejects duplicate keys and noncanonical wire forms before inspecting records.
function parse(text){
 if(typeof text!=='string'||text.length>524288)throw Error('Journal size');
 const raw=JSON.parse(text);
 if(JSON.stringify(raw)+'\n'!==text)throw Error('Noncanonical journal wire form');
 return inspect(raw);
}
function advance(previous,next){
 if(previous){
  if(previous.epoch!==next.epoch||next.count<previous.count)throw Error('Journal reset or rollback: detach and reselect');
  for(const s of previous.sessions){const n=next.sessions.find(x=>x.session===s.session);if(!n||s.records.some((r,i)=>JSON.stringify(r)!==JSON.stringify(n.records[i])))throw Error('Journal history changed');}
 }
 return next;
}
function latest(j,session){return j?.sessions.find(s=>s.session===session)?.records.at(-1);}
function select(r,v){if(!r||!v||v.boundary||v.temporal?.kind!=='ambient'||!['resting','exploration'].includes(v.stage))return 'follow-state';return Object.hasOwn(poses,r.event)?poses[r.event]:'follow-state';}
function freshness(r,now){
 if(!r)return 'not-observed';
 const age=now-Date.parse(r.received_at);
 if(!Number.isFinite(age)||age< -2000)return 'time-unconfirmed';
 return age>15000?'expired':'recent';
}
function fresh(r,now){return freshness(r,now)==='recent';}
const api=Object.freeze({inspect,parse,advance,latest,select,fresh,freshness});if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.VerityJournalObserver=api;
})(globalThis);
