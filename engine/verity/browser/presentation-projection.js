(function(root){
'use strict';
// Only a pose and its provenance class cross the presentation junction.
const poses=Object.freeze({'session-start':'wave','prompt-submitted':'careful-curiosity','model-request':'review','tool-start':'work','tool-end':'review','permission-request':'waiting','worker-start':'look-around','worker-end':'review','interrupted':'waiting','turn-stop':'review','session-end':'idle'});
const legacy=Object.freeze({SessionStart:'session-start',UserPromptSubmit:'prompt-submitted',PreModelRequest:'model-request',PreToolUse:'tool-start',PostToolUse:'tool-end',PermissionRequest:'permission-request',SubagentStart:'worker-start',SubagentStop:'worker-end',Interrupt:'interrupted',Stop:'turn-stop',SessionEnd:'session-end'});
const result=(pose,reason)=>Object.freeze({schema:'verity.presentation/1',pose,reason});
function project(record,base,view,mode,now){
 if(!record||!['watch','historical'].includes(mode))return result('follow-state','detached');
 if(mode==='watch'){
  const age=now-Date.parse(record.received_at);
  if(!Number.isFinite(age)||age< -2000||age>15000)return result('follow-state','expired');
 }
 // Both views are from the original engine. Ambient animation can mask the logical stage.
 if(!base||!view||base.boundary||view.boundary||view.temporal?.kind!=='ambient'||!['resting','exploration'].includes(base.stage)||view.stage!=='ambient')return result('follow-state','core-precedence');
 const event=mode==='historical'?(Object.hasOwn(legacy,record.event)?legacy[record.event]:'unrecognized'):record.event;
 if(typeof event!=='string'||!Object.hasOwn(poses,event))return result('follow-state','unrecognized');
 return result(poses[event],mode==='watch'?'unverified-observation':'historical-observation');
}
function audit(record,mode,projection){
 if(!record)return 'No observation attached. Activity unknown.';
 return (mode==='watch'?'Watched report: ':'Imported historical report: ')+record.event+' · '+record.received_at+' · session '+record.session.slice(0,12)+' · '+projection.reason;
}
const api=Object.freeze({project,audit});if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.VerityProjection=api;
})(globalThis);
