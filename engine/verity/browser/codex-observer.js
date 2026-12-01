(function(root){
  'use strict';
  const mapping = Object.freeze({SessionStart:'wave',UserPromptSubmit:'careful-curiosity',PreModelRequest:'review',PreToolUse:'work',PostToolUse:'review',PermissionRequest:'waiting',SubagentStart:'look-around',SubagentStop:'review',Interrupt:'waiting',Stop:'review',SessionEnd:'idle'});
  const fields = ['schema','source','event','session','received_at'];
  function inspect(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length !== fields.length || fields.some(k=>!Object.hasOwn(raw,k))) throw Error('Invalid observation fields');
    if (raw.schema !== 'verity.codex.observation/1' || raw.source !== 'codex-hook-unverified' || typeof raw.event !== 'string' || !Object.hasOwn(mapping,raw.event) || typeof raw.session !== 'string' || !/^[a-f0-9]{64}$/.test(raw.session) || typeof raw.received_at !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(raw.received_at) || !Number.isFinite(Date.parse(raw.received_at))) throw Error('Invalid observation values');
    return Object.freeze({event:raw.event,session:raw.session,received_at:raw.received_at,pose:mapping[raw.event]});
  }
  function select(observation,view) {
    if (!observation || !view || view.boundary || !view.temporal || view.temporal.kind !== 'ambient' || !['resting','exploration'].includes(view.stage)) return 'follow-state';
    return Object.hasOwn(mapping,observation.event) ? mapping[observation.event] : 'follow-state';
  }
  function fresh(observation, nowMs) {
    const age = nowMs - Date.parse(observation.received_at);
    return Number.isFinite(age) && age >= -2000 && age <= 15000;
  }
  const api = Object.freeze({inspect,select,fresh});
  if(typeof module === 'object' && module.exports) module.exports=api;
  if(root) root.VerityCodexObserver=api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
