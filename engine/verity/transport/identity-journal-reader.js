/* Standalone validation preview, not attached to the live browser. */
'use strict';
const legacy=require('../browser/journal-observer.js');
const exact=(o,ks)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
const hex=(v,n)=>typeof v==='string'&&v.length===n&&/^[a-f0-9]+$/.test(v);
function parse(text){
 if(typeof text!=='string'||text.length>524288||/[^\x00-\x7f]/.test(text))throw Error('wire size or alphabet');
 const j=JSON.parse(text);
 if(JSON.stringify(j)+'\n'!==text||!exact(j,['schema','epoch','origin','sessions'])||j.schema!=='verity.journal/2'||!hex(j.epoch,32)||!Array.isArray(j.sessions))throw Error('journal envelope');
 let count=0;
 if(j.origin!=='fresh'){
  const o=j.origin;
  if(!exact(o,['epoch','sha256','count'])||!hex(o.epoch,32)||o.epoch===j.epoch||!hex(o.sha256,64)||!Number.isSafeInteger(o.count)||o.count<0||o.count>1024)throw Error('legacy origin');
  count=o.count;
 }
 const ids=new Set();
 const sessions=j.sessions.map(s=>{
  if(!exact(s,['host','session','records'])||!Array.isArray(s.records))throw Error('partition');
  return {host:s.host,session:s.session,records:s.records.map(e=>{
   if(!exact(e,['record','linkage'])||!e.record||typeof e.record!=='object')throw Error('entry');
   const l=e.linkage;
   if(e.record.sequence<=count){if(l!=='legacy-unassigned')throw Error('invented legacy identity');}
   else {
    if(!exact(l,['observation_id','attempt_id'])||!hex(l.observation_id,32)||!hex(l.attempt_id,32)||l.observation_id===l.attempt_id||ids.has(l.observation_id)||ids.has(l.attempt_id))throw Error('identity collision');
    ids.add(l.observation_id);ids.add(l.attempt_id);
   }
   return e.record;
  })};
 });
 const result=legacy.inspect({schema:'verity.journal/1',epoch:j.epoch,sessions});
 if(count>result.count)throw Error('missing legacy prefix');
 return j;
}
module.exports=Object.freeze({parse});
