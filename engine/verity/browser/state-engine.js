(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.VerityEngine = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = 1;
  var LEVELS = ['low', 'medium', 'high'];
  var ORIGINS = ['demonstration', 'user-report', 'chat-analysis'];
  var KINDS = ['reasoning', 'success', 'failure', 'hardwall', 'clearance', 'no-new-evidence', 'defer', 'idle'];
  var STATUSES = ['unsupported', 'supported', 'contradicted'];
  var DISPOSITIONS = ['active', 'deferred', 'blocked', 'irrelevant', 'superseded'];
  var REVISITS = ['new-evidence', 'changed-assumption', 'new-comparison', 'new-question', 'scope-change'];
  var HISTORY_KINDS = ['created', 'updated', 'deferred', 'revisited', 'remembered', 'restored'];
  var LIMITS = Object.freeze({ candidates: 60, events: 300, memories: 360, audit: 700, history: 50, evidence: 30, text: 20000, question: 5000, scope: 240, idea: 10000, reason: 5000, importBytes: 2097152 });
  var SOURCE_LABELS = {
    demonstration: 'Demonstration / sample — not system-verified',
    'user-report': 'User-reported — not system-verified',
    'chat-analysis': 'Chat analysis — not system-verified'
  };

  function fail(message) { throw new Error('Verity state: ' + message); }
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function utf8Length(text) {
    var length = 0;
    for (var index = 0; index < text.length; index += 1) {
      var code = text.charCodeAt(index);
      if (code < 128) length += 1;
      else if (code < 2048) length += 2;
      else if (code >= 55296 && code <= 56319 && index + 1 < text.length && text.charCodeAt(index + 1) >= 56320 && text.charCodeAt(index + 1) <= 57343) { length += 4; index += 1; }
      else length += 3;
    }
    return length;
  }
  function object(value, name) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)) fail(name + ' must be an object');
  }
  function keys(value, expected, name) {
    object(value, name);
    var actual = Object.keys(value);
    if (actual.length !== expected.length || actual.some(function (key) { return expected.indexOf(key) < 0; })) fail(name + ' has unexpected or missing fields');
  }
  function string(value, name, max, empty) {
    if (typeof value !== 'string' || value.length > (max || LIMITS.text) || (!empty && !value.trim())) fail(name + ' must be a bounded ' + (empty ? '' : 'nonempty ') + 'string');
  }
  function member(value, allowed, name) { if (allowed.indexOf(value) < 0) fail(name + ' is invalid'); }
  function bool(value, name) { if (typeof value !== 'boolean') fail(name + ' must be boolean'); }
  function array(value, max, name) { if (!Array.isArray(value) || value.length > max) fail(name + ' exceeds its limit or is not an array'); }
  function integer(value, name, minimum) { if (!Number.isSafeInteger(value) || value < minimum || value > 1000000) fail(name + ' must be a bounded integer'); }
  function unique(values, name) { if (new Set(values).size !== values.length) fail(name + ' contains duplicate IDs'); }
  function sessionId(value, counters, name) {
    string(value, name, 40);
    if (!/^session-[1-9][0-9]*$/.test(value) || Number(value.slice(8)) > counters.session) fail(name + ' references an unknown session');
  }
  function identifier(value, prefix, maximum, name) {
    string(value, name, 40);
    var match = new RegExp('^' + prefix + '-([1-9][0-9]*)$').exec(value);
    if (!match || Number(match[1]) > maximum) fail(name + ' is invalid');
  }
  function evidence(value, name) {
    array(value, LIMITS.evidence, name);
    value.forEach(function (id) { string(id, name + ' item', 160); });
    unique(value, name);
  }
  function normalizeEvidence(value) {
    if (value === undefined) return [];
    array(value, LIMITS.evidence, 'evidenceIds');
    value.forEach(function (id) { string(id, 'evidence ID', 160); });
    return Array.from(new Set(value.map(function (id) { return id.trim(); })));
  }
  function meaningful(value, name) {
    string(value, name, LIMITS.reason);
    var trimmed = value.trim();
    if (trimmed.length < 8 || /^(again|retry|revisit|same again|no reason|nothing|because|test|n\/?a|none)[.!?\s]*$/i.test(trimmed)) fail(name + ' must describe a substantive reason');
    return trimmed;
  }
  function clean(value, name, fallback, max) {
    if (value === undefined) return fallback;
    string(value, name, max);
    return value.trim();
  }
  function influences(value, name) {
    keys(value, ['curiosity', 'caution'], name);
    member(value.curiosity, LEVELS, name + '.curiosity');
    member(value.caution, LEVELS, name + '.caution');
  }
  function checkHistory(item, counters) {
    keys(item, ['kind', 'detail', 'sessionId', 'origin', 'evidenceIds', 'status', 'reason', 'disposition', 'sessionInfluence', 'persistentInfluence', 'previousStatus', 'previousReason', 'previousDisposition'], 'candidate history');
    member(item.kind, HISTORY_KINDS, 'history.kind');
    string(item.detail, 'history.detail', LIMITS.text);
    sessionId(item.sessionId, counters, 'history.sessionId');
    member(item.origin, ORIGINS, 'history.origin');
    evidence(item.evidenceIds, 'history.evidenceIds');
    member(item.status, STATUSES, 'history.status');
    string(item.reason, 'history.reason', LIMITS.reason);
    member(item.disposition, DISPOSITIONS, 'history.disposition');
    member(item.sessionInfluence, LEVELS, 'history.sessionInfluence');
    member(item.persistentInfluence, LEVELS, 'history.persistentInfluence');
    if (item.previousStatus !== null) member(item.previousStatus, STATUSES, 'history.previousStatus');
    if (item.previousReason !== null) string(item.previousReason, 'history.previousReason', LIMITS.reason);
    if (item.previousDisposition !== null) member(item.previousDisposition, DISPOSITIONS, 'history.previousDisposition');
  }
  function validateState(state) {
    keys(state, ['schemaVersion', 'session', 'persistent', 'candidates', 'events', 'audit', 'counters', 'presentation'], 'state');
    if (state.schemaVersion !== VERSION) fail('unsupported schema version');
    keys(state.counters, ['session', 'candidate', 'event', 'memory', 'audit'], 'counters');
    Object.keys(state.counters).forEach(function (key) { integer(state.counters[key], 'counter ' + key, key === 'session' ? 1 : 0); });
    keys(state.session, ['id', 'question', 'scope', 'influences'], 'session');
    sessionId(state.session.id, state.counters, 'session.id');
    if (state.session.id !== 'session-' + state.counters.session) fail('current session ID does not match its counter');
    string(state.session.question, 'session.question', LIMITS.question, true);
    string(state.session.scope, 'session.scope', LIMITS.scope);
    influences(state.session.influences, 'session.influences');
    keys(state.persistent, ['influences', 'memories'], 'persistent');
    influences(state.persistent.influences, 'persistent.influences');
    array(state.candidates, LIMITS.candidates, 'candidates');
    array(state.events, LIMITS.events, 'events');
    array(state.persistent.memories, LIMITS.memories, 'memories');
    array(state.audit, LIMITS.audit, 'audit');
    unique(state.candidates.map(function (item) { return item && item.id; }), 'candidate IDs');
    unique(state.events.map(function (item) { return item && item.id; }), 'event IDs');
    unique(state.persistent.memories.map(function (item) { return item && item.id; }), 'memory IDs');
    unique(state.audit.map(function (item) { return item && item.id; }), 'audit IDs');
    state.candidates.forEach(function (candidate) {
      keys(candidate, ['id', 'idea', 'scope', 'status', 'reason', 'origin', 'evidenceIds', 'retained', 'sessionId', 'history', 'disposition', 'active', 'sessionInfluence', 'persistentInfluence'], 'candidate');
      identifier(candidate.id, 'candidate', state.counters.candidate, 'candidate.id');
      string(candidate.idea, 'candidate.idea', LIMITS.idea);
      string(candidate.scope, 'candidate.scope', LIMITS.scope);
      member(candidate.status, STATUSES, 'candidate.status');
      string(candidate.reason, 'candidate.reason', LIMITS.reason);
      member(candidate.origin, ORIGINS, 'candidate.origin');
      evidence(candidate.evidenceIds, 'candidate.evidenceIds');
      if (candidate.status === 'supported' && !candidate.evidenceIds.length) fail('supported candidate requires reported evidence IDs');
      bool(candidate.retained, 'candidate.retained');
      member(candidate.disposition, DISPOSITIONS, 'candidate.disposition');
      member(candidate.sessionInfluence, LEVELS, 'candidate.sessionInfluence');
      member(candidate.persistentInfluence, LEVELS, 'candidate.persistentInfluence');
      bool(candidate.active, 'candidate.active');
      if (candidate.active !== (candidate.disposition === 'active')) fail('candidate activity disagrees with disposition');
      sessionId(candidate.sessionId, state.counters, 'candidate.sessionId');
      array(candidate.history, LIMITS.history, 'candidate.history');
      if (!candidate.history.length) fail('candidate history is required');
      candidate.history.forEach(function (item) { checkHistory(item, state.counters); });
      var last = candidate.history[candidate.history.length - 1];
      if (last.status !== candidate.status || last.reason !== candidate.reason || last.disposition !== candidate.disposition || last.sessionInfluence !== candidate.sessionInfluence || last.persistentInfluence !== candidate.persistentInfluence) fail('candidate disagrees with its latest history');
    });
    state.events.forEach(function (event) {
      keys(event, ['id', 'kind', 'scope', 'text', 'origin', 'evidenceIds', 'sessionId'], 'event');
      identifier(event.id, 'event', state.counters.event, 'event.id');
      member(event.kind, KINDS, 'event.kind');
      string(event.scope, 'event.scope', LIMITS.scope);
      string(event.text, 'event.text');
      member(event.origin, ORIGINS, 'event.origin');
      evidence(event.evidenceIds, 'event.evidenceIds');
      sessionId(event.sessionId, state.counters, 'event.sessionId');
    });
    var references = new Set();
    state.persistent.memories.forEach(function (memory) {
      keys(memory, ['id', 'kind', 'refId', 'scope', 'text', 'origin', 'sessionId', 'resolved', 'sessionInfluence', 'persistentInfluence'], 'memory');
      identifier(memory.id, 'memory', state.counters.memory, 'memory.id');
      member(memory.kind, ['candidate', 'boundary', 'outcome'], 'memory.kind');
      string(memory.refId, 'memory.refId', 40);
      string(memory.scope, 'memory.scope', LIMITS.scope);
      string(memory.text, 'memory.text');
      member(memory.origin, ORIGINS, 'memory.origin');
      member(memory.sessionInfluence, LEVELS, 'memory.sessionInfluence');
      member(memory.persistentInfluence, LEVELS, 'memory.persistentInfluence');
      sessionId(memory.sessionId, state.counters, 'memory.sessionId');
      bool(memory.resolved, 'memory.resolved');
      var referenceKey = memory.kind + ':' + memory.refId;
      if (references.has(referenceKey)) fail('duplicate memory reference');
      references.add(referenceKey);
      var source = memory.kind === 'candidate' ? state.candidates.find(function (candidate) { return candidate.id === memory.refId; }) : state.events.find(function (event) { return event.id === memory.refId; });
      if (!source || source.scope !== memory.scope || source.origin !== memory.origin || source.sessionId !== memory.sessionId) fail('memory has a broken source reference');
      if (memory.kind === 'candidate' && (!source.retained || memory.resolved)) fail('candidate memory must reference a retained candidate');
      if (memory.kind === 'candidate' && (memory.sessionInfluence !== source.sessionInfluence || memory.persistentInfluence !== source.persistentInfluence)) fail('candidate memory influence disagrees with its source');
      if (memory.kind === 'boundary' && source.kind !== 'hardwall') fail('boundary memory references a non-boundary event');
      if (memory.kind === 'outcome' && ['success', 'failure'].indexOf(source.kind) < 0) fail('outcome memory references a non-outcome event');
      if (memory.kind === 'outcome' && memory.resolved) fail('outcome memories cannot be marked resolved');
      if (memory.kind === 'boundary') {
        var sourceIndex = state.events.indexOf(source);
        var actuallyResolved = state.events.slice(sourceIndex + 1).some(function (event) { return event.kind === 'clearance' && event.origin === 'user-report' && event.scope === memory.scope; });
        if (memory.resolved !== actuallyResolved) fail('boundary resolution lacks a matching user-reported clearance');
      }
    });
    state.candidates.forEach(function (candidate) {
      if (candidate.retained !== references.has('candidate:' + candidate.id)) fail('retained candidate and memory disagree');
    });
    state.events.forEach(function (event) {
      var kind = event.kind === 'hardwall' ? 'boundary' : (['success', 'failure'].indexOf(event.kind) >= 0 ? 'outcome' : null);
      if (kind && !references.has(kind + ':' + event.id)) fail('retained event memory is missing');
    });
    state.audit.forEach(function (entry) {
      keys(entry, ['id', 'action', 'sessionId', 'scope', 'detail'], 'audit entry');
      identifier(entry.id, 'audit', state.counters.audit, 'audit.id');
      string(entry.action, 'audit.action', 80);
      sessionId(entry.sessionId, state.counters, 'audit.sessionId');
      string(entry.scope, 'audit.scope', LIMITS.scope);
      string(entry.detail, 'audit.detail', 25000);
    });
    keys(state.presentation, ['settled', 'focusCandidateId'], 'presentation');
    bool(state.presentation.settled, 'presentation.settled');
    if (state.presentation.focusCandidateId !== null && !state.candidates.some(function (candidate) { return candidate.id === state.presentation.focusCandidateId && candidate.scope === state.session.scope && candidate.active; })) fail('presentation references an unavailable candidate');
    if (utf8Length(JSON.stringify(state)) > LIMITS.importBytes) fail('state exceeds the bounded memory size');
    return state;
  }
  function addAudit(state, action, detail) {
    state.counters.audit += 1;
    state.audit.push({ id: 'audit-' + state.counters.audit, action: action, sessionId: state.session.id, scope: state.session.scope, detail: detail });
  }
  function mutate(state, action, change) {
    validateState(state);
    var next = clone(state);
    var detail = change(next);
    addAudit(next, action, detail);
    validateState(next);
    return next;
  }
  function createState() {
    return {
      schemaVersion: VERSION,
      session: { id: 'session-1', question: '', scope: 'general', influences: { curiosity: 'medium', caution: 'medium' } },
      persistent: { influences: { curiosity: 'medium', caution: 'medium' }, memories: [] },
      candidates: [], events: [], audit: [],
      counters: { session: 1, candidate: 0, event: 0, memory: 0, audit: 0 },
      presentation: { settled: false, focusCandidateId: null }
    };
  }
  function setContext(state, context) {
    object(context, 'context');
    if (Object.keys(context).some(function (key) { return ['question', 'scope'].indexOf(key) < 0; })) fail('context contains an unknown field');
    return mutate(state, 'context', function (next) {
      if (context.question !== undefined) { string(context.question, 'question', LIMITS.question, true); next.session.question = context.question.trim(); }
      if (context.scope !== undefined) next.session.scope = clean(context.scope, 'scope', next.session.scope, LIMITS.scope);
      next.presentation = { settled: false, focusCandidateId: null };
      return 'Context selected. Question: ' + next.session.question + '; scope: ' + next.session.scope + '.';
    });
  }
  function setInfluence(state, span, axis, level) {
    member(span, ['session', 'persistent'], 'influence span');
    member(axis, ['curiosity', 'caution'], 'influence axis');
    member(level, LEVELS, 'influence level');
    return mutate(state, 'influence', function (next) {
      next[span].influences[axis] = level;
      next.presentation.settled = false;
      return span + ' ' + axis + ' set to ' + level + '; qualitative influence, not confidence or permission.';
    });
  }
  function rememberEvent(next, event, kind) {
    next.counters.memory += 1;
    next.persistent.memories.push({ id: 'memory-' + next.counters.memory, kind: kind, refId: event.id, scope: event.scope, text: event.text, origin: event.origin, sessionId: event.sessionId, resolved: false, sessionInfluence: 'high', persistentInfluence: 'low' });
  }
  function recordEvent(state, input) {
    object(input, 'event input');
    if (Object.keys(input).some(function (key) { return ['kind', 'scope', 'text', 'origin', 'evidenceIds'].indexOf(key) < 0; })) fail('event input contains an unknown field');
    member(input.kind, KINDS, 'event kind');
    var origin = input.origin === undefined ? 'demonstration' : input.origin;
    member(origin, ORIGINS, 'event origin');
    var ids = normalizeEvidence(input.evidenceIds);
    return mutate(state, 'event', function (next) {
      next.counters.event += 1;
      var event = { id: 'event-' + next.counters.event, kind: input.kind, scope: clean(input.scope, 'event scope', next.session.scope, LIMITS.scope), text: clean(input.text, 'event text', 'Sample ' + input.kind + ' event.', LIMITS.text), origin: origin, evidenceIds: ids, sessionId: next.session.id };
      next.events.push(event);
      if (event.kind === 'hardwall') rememberEvent(next, event, 'boundary');
      if (event.kind === 'success' || event.kind === 'failure') rememberEvent(next, event, 'outcome');
      if (event.kind === 'clearance' && event.origin === 'user-report') next.persistent.memories.forEach(function (memory) { if (memory.kind === 'boundary' && memory.scope === event.scope) memory.resolved = true; });
      if (event.scope === next.session.scope) next.presentation = { settled: false, focusCandidateId: null };
      return SOURCE_LABELS[origin] + ': ' + input.kind + ' in ' + event.scope + '. ' + (event.kind === 'clearance' && origin !== 'user-report' ? 'This origin cannot clear a boundary.' : event.text);
    });
  }
  function history(next, candidate, kind, detail, previous) {
    candidate.history.push({ kind: kind, detail: detail, sessionId: next.session.id, origin: candidate.origin, evidenceIds: candidate.evidenceIds.slice(), status: candidate.status, reason: candidate.reason, disposition: candidate.disposition, sessionInfluence: candidate.sessionInfluence, persistentInfluence: candidate.persistentInfluence, previousStatus: previous ? previous.status : null, previousReason: previous ? previous.reason : null, previousDisposition: previous ? previous.disposition : null });
  }
  function candidateById(next, id) {
    string(id, 'candidate ID', 40);
    var candidate = next.candidates.find(function (item) { return item.id === id; });
    if (!candidate) fail('unknown candidate ID');
    return candidate;
  }
  function syncCandidateMemory(next, candidate) {
    var memory = next.persistent.memories.find(function (item) { return item.kind === 'candidate' && item.refId === candidate.id; });
    if (!memory) return;
    memory.scope = candidate.scope; memory.text = candidate.idea; memory.origin = candidate.origin; memory.sessionId = candidate.sessionId; memory.sessionInfluence = candidate.sessionInfluence; memory.persistentInfluence = candidate.persistentInfluence;
  }
  function addCandidate(state, input) {
    object(input, 'candidate input');
    if (Object.keys(input).some(function (key) { return ['idea', 'scope', 'status', 'reason', 'origin', 'evidenceIds', 'disposition', 'sessionInfluence', 'persistentInfluence'].indexOf(key) < 0; })) fail('candidate input contains an unknown field');
    var status = input.status === undefined ? 'unsupported' : input.status;
    var disposition = input.disposition === undefined ? 'active' : input.disposition;
    var origin = input.origin === undefined ? 'demonstration' : input.origin;
    member(status, STATUSES, 'candidate status'); member(disposition, DISPOSITIONS, 'candidate disposition'); member(origin, ORIGINS, 'candidate origin');
    var sessionInfluence = input.sessionInfluence === undefined ? 'medium' : input.sessionInfluence;
    var persistentInfluence = input.persistentInfluence === undefined ? 'low' : input.persistentInfluence;
    member(sessionInfluence, LEVELS, 'candidate session influence'); member(persistentInfluence, LEVELS, 'candidate persistent influence');
    if (disposition === 'deferred') sessionInfluence = 'low';
    var ids = normalizeEvidence(input.evidenceIds);
    if (status === 'supported' && !ids.length) fail('supported candidate requires reported evidence IDs');
    return mutate(state, 'candidate-added', function (next) {
      next.counters.candidate += 1;
      var candidate = { id: 'candidate-' + next.counters.candidate, idea: clean(input.idea, 'candidate idea', undefined, LIMITS.idea), scope: clean(input.scope, 'candidate scope', next.session.scope, LIMITS.scope), status: status, reason: clean(input.reason, 'candidate reason', 'A possibility awaiting relevant evidence.', LIMITS.reason), origin: origin, evidenceIds: ids, retained: false, sessionId: next.session.id, history: [], disposition: disposition, active: disposition === 'active', sessionInfluence: sessionInfluence, persistentInfluence: persistentInfluence };
      history(next, candidate, 'created', 'Candidate supplied by ' + SOURCE_LABELS[origin] + '.', null);
      next.candidates.push(candidate);
      if (candidate.active && candidate.scope === next.session.scope) next.presentation = { settled: false, focusCandidateId: candidate.id };
      return 'Added ' + candidate.id + ' as ' + status + ' / ' + disposition + '. An idea is not an outcome.';
    });
  }
  function updateCandidate(state, id, changes) {
    object(changes, 'candidate changes');
    var allowed = ['idea', 'scope', 'status', 'reason', 'evidenceIds', 'disposition', 'sessionInfluence', 'persistentInfluence'];
    if (!Object.keys(changes).length || Object.keys(changes).some(function (key) { return allowed.indexOf(key) < 0; })) fail('candidate changes contain unknown fields or are empty');
    return mutate(state, 'candidate-updated', function (next) {
      var candidate = candidateById(next, id); var previous = clone(candidate);
      if (changes.status !== undefined) {
        member(changes.status, STATUSES, 'candidate status');
        if (changes.status !== candidate.status) meaningful(changes.reason, 'status-change rationale');
        candidate.status = changes.status;
      }
      if (changes.disposition !== undefined) {
        member(changes.disposition, DISPOSITIONS, 'candidate disposition');
        if (changes.disposition === 'active' && !candidate.active) fail('reactivation requires revisitCandidate and a meaningful trigger');
        if (changes.disposition !== candidate.disposition) meaningful(changes.reason, 'disposition-change rationale');
        candidate.disposition = changes.disposition;
      }
      if (changes.idea !== undefined) candidate.idea = clean(changes.idea, 'candidate idea', undefined, LIMITS.idea);
      if (changes.scope !== undefined) { meaningful(changes.reason, 'scope-change rationale'); candidate.scope = clean(changes.scope, 'candidate scope', candidate.scope, LIMITS.scope); }
      if (changes.reason !== undefined) candidate.reason = clean(changes.reason, 'candidate reason', undefined, LIMITS.reason);
      if (changes.evidenceIds !== undefined) candidate.evidenceIds = normalizeEvidence(changes.evidenceIds);
      if (changes.sessionInfluence !== undefined) { member(changes.sessionInfluence, LEVELS, 'candidate session influence'); candidate.sessionInfluence = changes.sessionInfluence; }
      if (changes.persistentInfluence !== undefined) { member(changes.persistentInfluence, LEVELS, 'candidate persistent influence'); candidate.persistentInfluence = changes.persistentInfluence; }
      if (candidate.disposition === 'deferred') candidate.sessionInfluence = 'low';
      if (candidate.status === 'supported' && !candidate.evidenceIds.length) fail('supported candidate requires reported evidence IDs');
      candidate.active = candidate.disposition === 'active';
      history(next, candidate, candidate.disposition === 'deferred' ? 'deferred' : 'updated', 'Manual change; any support status is reported, not system-verified.', previous);
      syncCandidateMemory(next, candidate);
      if (next.presentation.focusCandidateId === candidate.id && (!candidate.active || candidate.scope !== next.session.scope)) next.presentation.focusCandidateId = null;
      return candidate.id + ': ' + previous.status + ' / ' + previous.disposition + ' → ' + candidate.status + ' / ' + candidate.disposition + '. Previous reason: ' + previous.reason;
    });
  }
  function revisitCandidate(state, id, trigger) {
    object(trigger, 'revisit trigger');
    if (Object.keys(trigger).some(function (key) { return ['kind', 'detail'].indexOf(key) < 0; })) fail('revisit trigger contains an unknown field');
    member(trigger.kind, REVISITS, 'revisit kind');
    var detail = meaningful(trigger.detail, 'revisit rationale');
    return mutate(state, 'candidate-revisited', function (next) {
      var candidate = candidateById(next, id); var previous = clone(candidate);
      if (candidate.scope !== next.session.scope && trigger.kind !== 'scope-change') fail('a different scope requires an explicit scope-change revisit');
      if (trigger.kind === 'scope-change') candidate.scope = next.session.scope;
      candidate.disposition = 'active'; candidate.active = true; candidate.sessionInfluence = 'medium';
      history(next, candidate, 'revisited', trigger.kind + ': ' + detail + ' Evidence status is unchanged.', previous);
      syncCandidateMemory(next, candidate);
      next.presentation = { settled: false, focusCandidateId: candidate.id };
      return 'Reopened ' + id + ' via ' + trigger.kind + '. Prior status: ' + previous.status + '; prior reason: ' + previous.reason + '; prior disposition: ' + previous.disposition + '. New rationale: ' + detail + '. Status remains ' + candidate.status + '.';
    });
  }
  function rememberCandidate(state, id) {
    return mutate(state, 'candidate-remembered', function (next) {
      var candidate = candidateById(next, id); var previous = clone(candidate);
      if (!candidate.retained) {
        candidate.retained = true; next.counters.memory += 1;
        next.persistent.memories.push({ id: 'memory-' + next.counters.memory, kind: 'candidate', refId: candidate.id, scope: candidate.scope, text: candidate.idea, origin: candidate.origin, sessionId: candidate.sessionId, resolved: false, sessionInfluence: candidate.sessionInfluence, persistentInfluence: candidate.persistentInfluence });
      }
      history(next, candidate, 'remembered', 'Retained for later relevance; retention does not add support.', previous);
      return 'Remembered ' + id + ' without changing its evidence status.';
    });
  }
  function newSession(state) {
    return mutate(state, 'new-session', function (next) {
      var scope = next.session.scope;
      next.counters.session += 1;
      next.session = { id: 'session-' + next.counters.session, question: '', scope: scope, influences: { curiosity: 'medium', caution: 'medium' } };
      next.candidates = next.candidates.filter(function (candidate) { return candidate.retained; });
      next.candidates.forEach(function (candidate) {
        var previous = clone(candidate);
        if (candidate.active) { candidate.disposition = 'deferred'; candidate.active = false; }
        candidate.sessionInfluence = 'low';
        history(next, candidate, 'restored', 'Retained in a new session; a meaningful revisit is required before renewed pursuit.', previous);
        syncCandidateMemory(next, candidate);
      });
      next.persistent.memories.forEach(function (memory) { if (memory.kind !== 'candidate') memory.sessionInfluence = 'low'; });
      next.presentation = { settled: false, focusCandidateId: null };
      return 'New session at the selected scope. Old outcomes are historical only; last-known boundaries are unconfirmed, never implicitly cleared.';
    });
  }
  function settle(state) {
    return mutate(state, 'settle', function (next) {
      next.presentation = { settled: true, focusCandidateId: null };
      return 'Settled the expression only. Concerns, evidence, and boundaries were not resolved.';
    });
  }
  function stronger(left, right) { return LEVELS.indexOf(left) >= LEVELS.indexOf(right) ? left : right; }
  function artwork(row, count, coverage, note, durations) {
    return { row: row, frames: Array.from({ length: count }, function (_, index) { return index; }), durations: durations || Array.from({ length: count }, function () { return 180; }), coverage: coverage, note: note };
  }
  function poseClip(poses, note) {
    var first = poses[0];
    return { row: first.row, frames: [first.column], durations: [first.duration], coverage: 'partial', note: note, poses: poses };
  }
  function carefulCuriosityArtwork() {
    return poseClip([
      { row: 0, column: 6, duration: 200 },
      { row: 9, column: 4, duration: 260 },
      { row: 0, column: 6, duration: 520 },
      { row: 9, column: 4, duration: 170 },
      { row: 0, column: 1, duration: 120 },
      { row: 0, column: 6, duration: 380 }
    ], 'Verity notices, pauses, looks again at the same spot, and settles. The glance is an ambient mannerism.');
  }
  function expressiveArtwork(effective) {
    if (effective.curiosity === 'high' && effective.caution === 'high') {
      return poseClip([
        { row: 0, column: 6, duration: 500 },
        { row: 9, column: 4, duration: 500 },
        { row: 0, column: 6, duration: 350 },
        { row: 10, column: 4, duration: 500 },
        { row: 8, column: 1, duration: 550 },
        { row: 8, column: 2, duration: 550 },
        { row: 0, column: 6, duration: 900 }
      ], 'Provisional careful-exploration expression: neutral, right/left attention, focused poses, then a pause. Existing artwork illustrates curiosity with caution; it does not demonstrate actual reasoning.');
    }
    if (effective.curiosity === 'high') {
      var looks = [];
      for (var direction = 0; direction < 16; direction += 1) looks.push({ row: direction < 8 ? 9 : 10, column: direction % 8, duration: direction % 4 === 0 ? 320 : 230 });
      return poseClip(looks, 'Provisional lateral-curiosity expression using all sixteen existing look directions. The change is head/attention orientation, not new artwork or proof of alternative generation.');
    }
    if (effective.caution === 'high') {
      return poseClip([
        { row: 0, column: 6, duration: 1000 },
        { row: 10, column: 0, duration: 850 },
        { row: 0, column: 6, duration: 600 },
        { row: 9, column: 4, duration: 650 },
        { row: 8, column: 1, duration: 900 },
        { row: 8, column: 2, duration: 800 },
        { row: 0, column: 6, duration: 1200 }
      ], 'Provisional restrained-caution expression: a slow down/side look, focused check, and neutral pauses. This illustrates a manner; it does not establish that checking occurred.');
    }
    if (effective.curiosity === 'low' && effective.caution === 'low') return artwork(0, 6, 'existing', 'Existing calm idle poses. Low expressive engagement does not establish any operational outcome.', [280, 110, 110, 140, 140, 320]);
    return artwork(8, 6, 'partial', 'Existing review poses provide ordinary attentive expression. They do not establish actual reasoning or validation.', [150, 150, 150, 150, 150, 280]);
  }
  function boundaryFor(state) {
    var boundary = null;
    state.events.forEach(function (event) {
      if (event.scope !== state.session.scope) return;
      if (event.kind === 'hardwall') boundary = event;
      if (event.kind === 'clearance' && event.origin === 'user-report') boundary = null;
    });
    if (!boundary) return null;
    return { scope: boundary.scope, status: boundary.sessionId === state.session.id ? 'active' : 'last-known-unconfirmed', origin: boundary.origin, sourceLabel: SOURCE_LABELS[boundary.origin], eventId: boundary.id, detail: boundary.text, clearanceRequired: true };
  }
  function getView(state) {
    validateState(state);
    var effective = { curiosity: stronger(state.session.influences.curiosity, state.persistent.influences.curiosity), caution: stronger(state.session.influences.caution, state.persistent.influences.caution) };
    var boundary = boundaryFor(state);
    var view = { title: 'At rest', explanation: 'No current outcome is established. Ambient expression does not imply machine activity.', phase: 'settling', stage: 'resting', sourceLabel: 'Prototype expression — no live host connection', artwork: artwork(0, 6, 'existing', 'Existing idle poses; no operational claim.', [280, 110, 110, 140, 140, 320]), effective: effective, boundary: boundary };
    if (boundary) {
      view.title = boundary.status === 'active' ? 'Boundary held' : 'Last-known boundary — unconfirmed';
      view.explanation = (boundary.status === 'active' ? 'The reported boundary remains applicable in this scope. ' : 'A boundary was reported in an earlier session. Its current status has not been confirmed; this is not clearance. ') + 'Success, curiosity, settling, or elapsed time cannot clear it. Only an explicit user-reported clearance changes this prototype record.';
      view.phase = boundary.status === 'active' ? 'interrupted' : 'retained'; view.stage = 'boundary'; view.sourceLabel = boundary.sourceLabel;
      view.artwork = { row: 0, frames: [6], durations: [800], coverage: 'partial', note: 'Neutral pose accompanies the boundary text. No dedicated hardwall animation is established.' };
      return view;
    }
    var events = state.events.filter(function (event) { return event.scope === state.session.scope && event.sessionId === state.session.id; });
    var last = events.length ? events[events.length - 1] : null;
    var unresolved = {};
    events.forEach(function (event) {
      if (event.kind === 'failure') unresolved[event.origin] = event;
      if (event.kind === 'success') delete unresolved[event.origin];
    });
    var concern = unresolved['user-report'] || unresolved['chat-analysis'] || unresolved.demonstration || null;
    var familiar = state.persistent.memories.some(function (memory) { return memory.scope === state.session.scope && memory.sessionId !== state.session.id && memory.kind === 'outcome'; });
    if (state.presentation.settled) {
      if (concern) { view.title = 'Settled, concern unresolved'; view.explanation = 'The expression has settled, but the ' + (concern.origin === 'demonstration' ? 'sample' : 'reported') + ' failure has not been resolved by a later reported success in this scope.'; view.sourceLabel = SOURCE_LABELS[concern.origin]; view.stage = 'concern'; }
      else { view.title = 'Settled expression'; view.explanation = 'Only the expression has settled. This does not establish success, erase a concern, or authorize an action.'; }
      return view;
    }
    if (last && (last.kind === 'no-new-evidence' || last.kind === 'defer')) {
      view.title = last.kind === 'no-new-evidence' ? 'Pause: no new evidence' : 'Exploration deferred';
      view.explanation = 'Repeated presentation does not create independent support. Preserve the original question and the unresolved evidence status; reconsider only for a meaningful new reason.' + (concern ? ' The reported concern remains unresolved.' : '');
      view.phase = 'interrupted'; view.stage = 'paused'; view.sourceLabel = SOURCE_LABELS[last.origin]; view.artwork = artwork(6, 6, 'partial', 'Existing waiting poses suggest a pause, not completed investigation.', [150, 150, 150, 150, 150, 260]); return view;
    }
    var candidate = state.candidates.find(function (item) { return item.id === state.presentation.focusCandidateId; });
    if (candidate) {
      var latestHistory = candidate.history[candidate.history.length - 1];
      view.title = latestHistory.kind === 'revisited' ? 'Possibility reconsidered' : 'Possibility under consideration';
      view.explanation = candidate.idea + ' Evidence status: ' + candidate.status + '. ' + (latestHistory.kind === 'revisited' ? latestHistory.detail + ' Original rationale: ' + candidate.reason : candidate.reason) + ' Relevance and retention do not establish truth. Session prominence: ' + candidate.sessionInfluence + '. Persistent influence remains metadata for explicit future reconsideration; it does not automatically select an idea.';
      if (concern) {
        view.title += ' — concern unresolved';
        view.explanation += ' Unresolved concern in this scope (' + SOURCE_LABELS[concern.origin] + '): ' + concern.text + ' Considering an alternative does not resolve it.';
      }
      view.phase = latestHistory.kind === 'revisited' ? 'resuming' : 'entering'; view.stage = 'possibility'; view.sourceLabel = SOURCE_LABELS[candidate.origin]; view.artwork = artwork(8, 6, 'partial', 'Existing focused poses illustrate consideration; they do not generate or verify ideas.', [150, 150, 150, 150, 150, 280]);
      if (candidate.sessionInfluence === 'low') {
        view.title = 'Possibility held quietly' + (concern ? ' — concern unresolved' : '');
        view.phase = 'retained';
        view.artwork = { row: 0, frames: [6], durations: [800], coverage: 'partial', note: 'The existing neutral pose gives this explicitly selected possibility a quiet presence; its evidence status is unchanged.' };
      }
      return view;
    }
    if (last && last.kind === 'success' && !concern) {
      view.title = last.origin === 'demonstration' ? 'Sample success acknowledged' : 'Reported success acknowledged';
      view.explanation = last.text + ' This concerns only scope “' + last.scope + '”. The somersault acknowledges the report. It cannot predict another attempt or clear a boundary.';
      view.phase = 'resolving'; view.stage = 'acknowledgment'; view.sourceLabel = SOURCE_LABELS[last.origin];
      view.artwork = poseClip([{row:0,column:6,duration:800}], 'Companion mode plays the success somersault once.');
      return view;
    }
    if (concern) {
      view.title = familiar ? 'Familiar, but cautious' : 'Reported concern';
      view.explanation = concern.text + ' Current caution remains relevant. Familiarity does not override this reported result, and repeated sources do not provide additional corroboration.';
      if (last && last.kind === 'success' && last.origin !== concern.origin) view.explanation += ' The later ' + SOURCE_LABELS[last.origin] + ' success does not resolve the ' + SOURCE_LABELS[concern.origin] + ' concern.';
      view.phase = 'sustaining'; view.stage = 'concern'; view.sourceLabel = SOURCE_LABELS[concern.origin]; view.artwork = artwork(5, 8, 'existing', 'Existing failed poses represent a reported/sample concern; motion quality remains a review item.', [140, 140, 140, 140, 140, 140, 140, 240]); return view;
    }
    if (last && last.kind === 'clearance' && last.origin !== 'user-report') {
      view.title = 'Clearance claim not authoritative'; view.explanation = 'This source cannot authorize clearance. No new operational outcome is established.'; view.phase = 'sustaining'; view.stage = 'uncertain'; view.sourceLabel = SOURCE_LABELS[last.origin]; return view;
    }
    if (last && last.kind === 'idle') return view;
    if (last || state.session.question || effective.curiosity === 'high' || effective.caution === 'high') {
      if (effective.curiosity === 'high' && effective.caution === 'high') { view.title = 'Careful exploration'; view.explanation = 'Curiosity opens alternative interpretations while caution checks assumptions and permitted scope. Neither cancels the other. Different wording alone is not a useful distinction.'; }
      else if (effective.curiosity === 'high') { view.title = 'Lateral curiosity'; view.explanation = 'Consider relevant alternatives without converting an interesting possibility into a supported result or a new authorized task.'; }
      else if (effective.caution === 'high') { view.title = 'Cautious attention'; view.explanation = 'Check the relevant distinctions without treating repeated checking as new evidence or ongoing machine work.'; }
      else { view.title = familiar ? 'Familiar attention' : 'Attentive consideration'; view.explanation = 'Attend to the current question. Retained experience can shape manner; no current successful outcome follows from familiarity.'; }
      view.phase = 'sustaining'; view.stage = 'exploration'; view.sourceLabel = last ? SOURCE_LABELS[last.origin] : 'Prototype influence settings — no observed reasoning result'; view.artwork = expressiveArtwork(effective);
      if (effective.curiosity === 'low' && effective.caution === 'low') {
        view.title = 'Quiet rest'; view.explanation = 'Curiosity and caution are both low in this expression. Verity rests without claiming that a question is resolved or that machine work has occurred.'; view.phase = 'settling'; view.stage = 'resting';
      }
    }
    return view;
  }
  // Work duration is supplied by the sample report. The playback clock only
  // schedules when that report arrives and when poses are shown.
  var LONG_WORK_REPORT = { stopAtMs: 2180, reportedDurationMs: 90000 };
  var WORK_DEMOS = {
    'work-short': { stopAtMs: 650, reportedDurationMs: 8000, activity: 'ended' },
    'work-long': Object.assign({ activity: 'paused' }, LONG_WORK_REPORT),
    'work-long-end': Object.assign({ activity: 'ended' }, LONG_WORK_REPORT)
  };
  var EXHAUSTION_THRESHOLD_MS = 60000;
  var WORK_ENDING_ORDER = ['lowering', 'resting', 'recovering'];

  function workClip(label, frames) {
    var poses = frames.map(function (frame) {
      return { row: frame[0], column: frame[1], duration: frame[2], marker: frame[3] || null };
    });
    return { label: label, poses: poses, duration: poses.reduce(function (total, pose) { return total + pose.duration; }, 0) };
  }

  var WORK_VARIANTS = {
    steady: workClip('Steady work', [
      [7, 0, 180], [7, 1, 140], [7, 2, 140], [7, 3, 140], [7, 4, 140], [7, 5, 140],
      [7, 0, 220, 'planted']
    ]),
    methodical: workClip('Methodical work', [
      [7, 0, 180], [7, 1, 130], [7, 2, 150], [0, 6, 170], [9, 4, 250], [0, 6, 140],
      [7, 4, 130], [7, 5, 130], [7, 0, 220, 'planted']
    ])
  };
  var WORK_ENDINGS = {
    lowering: workClip('Lowering', [[7, 0, 180, 'planted'], [9, 6, 170], [10, 0, 280], [0, 0, 330]]),
    resting: workClip('Resting', [[0, 0, 450], [0, 1, 120], [0, 0, 450]]),
    recovering: workClip('Recovering', [[0, 0, 300], [0, 2, 150], [0, 6, 380]]),
    settling: workClip('Settling', [[7, 0, 180, 'planted'], [0, 6, 450], [0, 1, 120], [0, 6, 380]])
  };

  function workDemoClip(work) {
    return work.phase === 'working' ? WORK_VARIANTS[work.variant] : WORK_ENDINGS[work.phase];
  }
  function exhaustionQueued(work) {
    return work.phase === 'working' && work.activity !== 'active' &&
      WORK_DEMOS[work.id].reportedDurationMs >= EXHAUSTION_THRESHOLD_MS;
  }
  function validateWorkDemo(work) {
    keys(work, ['id', 'sessionId', 'scope', 'activity', 'variant', 'phase', 'scriptMs', 'clipMs'], 'work demonstration');
    member(work.id, Object.keys(WORK_DEMOS), 'work demonstration ID');
    string(work.sessionId, 'work demonstration session', 40);
    string(work.scope, 'work demonstration scope', LIMITS.scope);
    member(work.activity, ['active', WORK_DEMOS[work.id].activity], 'work demonstration activity');
    member(work.variant, Object.keys(WORK_VARIANTS), 'work variant');
    member(work.phase, ['working', 'settling'].concat(WORK_ENDING_ORDER), 'work phase');
    if (!Number.isFinite(work.scriptMs) || work.scriptMs < 0 || work.scriptMs > WORK_DEMOS[work.id].stopAtMs ||
        !Number.isFinite(work.clipMs) || work.clipMs < 0 || work.clipMs >= workDemoClip(work).duration) {
      fail('invalid work demonstration clock');
    }
    if (work.activity === 'active' ? work.phase !== 'working' || work.scriptMs === WORK_DEMOS[work.id].stopAtMs :
        work.scriptMs !== WORK_DEMOS[work.id].stopAtMs) fail('work demonstration report does not match its clock');
  }

  function startWorkDemo(state, runtime, id) {
    member(id, Object.keys(WORK_DEMOS), 'work demonstration ID');
    var synced = syncTemporal(state, runtime);
    if (synced.context.kind === 'manual') fail('turn Companion mode on to run a work demonstration');
    if (['ambient', 'work-demo', 'recon-demo'].indexOf(synced.context.kind) < 0) {
      fail('the current report or inquiry takes priority over this demonstration');
    }
    synced.runtime.recon = null;
    synced.runtime.work = {
      id: id, sessionId: state.session.id, scope: state.session.scope,
      activity: 'active', variant: 'steady', phase: 'working', scriptMs: 0, clipMs: 0
    };
    return syncTemporal(state, synced.runtime).runtime;
  }
  function cancelWorkDemo(state, runtime) {
    var next = temporalRuntime(runtime);
    next.work = null;
    return syncTemporal(state, next).runtime;
  }
  function advanceWorkDemo(work, remaining) {
    var profile = WORK_DEMOS[work.id];
    while (work && remaining > 0) {
      var clip = workDemoClip(work);
      var clipLeft = clip.duration - work.clipMs;
      var reportIn = work.activity === 'active' ? profile.stopAtMs - work.scriptMs : Infinity;
      var step = Math.min(remaining, clipLeft, reportIn);
      remaining -= step;
      work.clipMs += step;
      if (work.activity === 'active') {
        if (step === reportIn) {
          work.scriptMs = profile.stopAtMs;
          work.activity = profile.activity;
        } else work.scriptMs += step;
      }
      if (step !== clipLeft) continue;
      work.clipMs = 0;
      if (work.phase === 'working') {
        // Both work variants end at the planted pose. An eligible cue takes
        // this exit once. Each finishing sequence begins in the same pose.
        if (work.activity === 'active') work.variant = work.variant === 'steady' ? 'methodical' : 'steady';
        else work.phase = exhaustionQueued(work) ? 'lowering' : 'settling';
      } else {
        var endingIndex = WORK_ENDING_ORDER.indexOf(work.phase);
        var nextPhase = endingIndex >= 0 ? WORK_ENDING_ORDER[endingIndex + 1] : null;
        if (nextPhase) work.phase = nextPhase;
        else work = null;
      }
    }
    return { work: work, remaining: remaining };
  }
  function poseIndexAt(poses, elapsedMs) {
    var poseIndex = 0;
    while (poseIndex < poses.length - 1 && elapsedMs >= poses[poseIndex].duration) {
      elapsedMs -= poses[poseIndex].duration;
      poseIndex += 1;
    }
    return poseIndex;
  }
  function applyWorkDemoView(view, work) {
    var clip = workDemoClip(work);
    var index = poseIndexAt(clip.poses, work.clipMs);
    var queued = exhaustionQueued(work);
    var reportedDuration = work.activity === 'active' ? null : WORK_DEMOS[work.id].reportedDurationMs;
    view.temporal = {
      kind: 'work-demo', phase: work.phase, beat: 0, automatic: true, remainingMs: clip.duration - work.clipMs,
      work: {
        id: work.id, variant: work.variant, clipLabel: clip.label, phase: work.phase,
        marker: clip.poses[index].marker, activity: work.activity,
        reportedDurationMs: reportedDuration, exhaustionQueued: queued
      }
    };
    view.sourceLabel = SOURCE_LABELS.demonstration;
    view.title = work.activity === 'active' ? 'Working' : work.activity === 'paused' ? 'Work paused' : 'Work ended';
    view.explanation = reportedDuration === null ? 'Verity varies her movement during the sample work bout.' :
      'The demonstration reported ' + reportedDuration / 1000 + ' seconds of work.';
    if (work.phase === 'lowering') view.title = 'Exhaustion after work';
    if (work.phase === 'resting') view.title = 'Resting after work';
    if (work.phase === 'recovering') view.title = 'Recovering after work';
    view.phase = queued ? 'waiting for planted pose' : clip.label;
    view.stage = work.activity === 'active' ? 'work demonstration' : 'after work';
    var poses = clip.poses.map(function (pose) { return { row: pose.row, column: pose.column, duration: pose.duration }; });
    view.artwork = poseClip(poses, WORK_ENDING_ORDER.indexOf(work.phase) >= 0 ?
      'Exhaustion stand-in using existing gaze and idle poses. Dedicated collapse artwork is still needed.' :
      'Existing poses meet at a shared planted pose.');
    view.artwork.poseIndex = index;
    return view;
  }

  function aerialPose(row, column, duration, motion) {
    return Object.assign({row:row, column:column, duration:duration, x:0, y:0, angle:0, scale:1, mirror:false}, motion);
  }
  function tucked(duration, x, y, angle) {
    return aerialPose(4, 2, duration, {aerialCell:0,x:x,y:y,angle:angle,scale:0.67});
  }
  function flight(cell, duration, x, y, scale, mirror, angle) {
    return aerialPose(4, 2, duration, {aerialCell:cell,x:x,y:y,scale:scale,mirror:mirror,angle:angle || 0});
  }
  function aerialArtwork(kind) {
    var poses;
    var note;
    if (kind === 'success') {
      poses = [
        aerialPose(0, 6, 200),
        aerialPose(4, 0, 150),
        aerialPose(4, 1, 150, {x:-15,y:-10}),
        tucked(165, -19, -34, 0),
        tucked(145, -8, -49, 90),
        tucked(145, 10, -50, 180),
        tucked(145, 24, -41, 270),
        tucked(100, 28, -30, 360),
        aerialPose(4, 3, 130, {x:19,y:-24,angle:360,scale:0.84}),
        aerialPose(4, 4, 160, {x:6,y:-4,angle:360}),
        aerialPose(0, 6, 300, {angle:360})
      ];
      note = 'One tuck, forward rotation, and upright landing acknowledge the scoped success report.';
    } else if (kind === 'recon') {
      poses = [
        aerialPose(0, 6, 180),
        aerialPose(9, 0, 225),
        aerialPose(4, 1, 165, {y:-10}),
        flight(2, 150, -20, -28, 0.76, true, -12),
        flight(1, 165, -61, -42, 0.64, true, -5),
        flight(3, 130, -59, -53, 0.62, false, 0),
        flight(1, 180, -34, -55, 0.62, false, -7),
        flight(2, 175, 16, -55, 0.62, false, 3),
        flight(1, 190, 58, -51, 0.62, false, 9),
        flight(3, 290, 64, -43, 0.64, false, 0),
        flight(3, 130, 64, -43, 0.64, false, 0),
        flight(2, 175, 47, -34, 0.66, true, -8),
        flight(1, 150, 9, -24, 0.76, true, -3),
        aerialPose(4, 3, 150, {y:-10}),
        aerialPose(4, 4, 135),
        aerialPose(0, 6, 250)
      ];
      note = 'A bounded demonstration of flight and a hovering downward look.';
    } else fail('unknown aerial animation');
    var clip = poseClip(poses, note);
    clip.aerial = kind;
    return clip;
  }
  function aerialMotionAt(artwork, elapsedMs) {
    if (!Number.isFinite(elapsedMs)) fail('aerial elapsed time must be finite');
    var poses = artwork.poses;
    var remaining = Math.max(0, elapsedMs);
    var index = 0;
    while (index < poses.length - 1 && remaining >= poses[index].duration) {
      remaining -= poses[index].duration;
      index += 1;
    }
    var current = poses[index];
    var next = poses[Math.min(index + 1, poses.length - 1)];
    var fraction = Math.min(1, remaining / current.duration);
    function blend(key) { return current[key] + (next[key] - current[key]) * fraction; }
    return {index:index,x:blend('x'),y:blend('y'),angle:blend('angle'),scale:blend('scale'),mirror:current.mirror};
  }
  function startReconDemo(state, runtime) {
    var synced = syncTemporal(state, runtime);
    if (synced.context.kind === 'manual') fail('turn Companion mode on to run the reconnaissance demonstration');
    if (['ambient', 'work-demo', 'recon-demo'].indexOf(synced.context.kind) < 0) {
      fail('the current report or inquiry takes priority over this demonstration');
    }
    synced.runtime.work = null;
    synced.runtime.recon = {sessionId:state.session.id, scope:state.session.scope};
    synced.runtime.contextKey = null;
    return syncTemporal(state, synced.runtime).runtime;
  }
  function cancelReconDemo(state, runtime) {
    var next = temporalRuntime(runtime);
    next.recon = null;
    return syncTemporal(state, next).runtime;
  }

  // Page-local expression clock. It never becomes part of the saved state.
  function createTemporal(enabled) {
    return {
      enabled: enabled !== false, contextKey: null, kind: 'ambient', beat: 0, phase: 'entering',
      elapsedMs: 0, acknowledgmentId: null, completedAcknowledgments: [], work: null, recon: null
    };
  }
  function temporalRuntime(runtime) {
    object(runtime, 'temporal runtime');
    keys(runtime, ['enabled', 'contextKey', 'kind', 'beat', 'phase', 'elapsedMs', 'acknowledgmentId', 'completedAcknowledgments', 'work', 'recon'], 'temporal runtime');
    if (typeof runtime.enabled !== 'boolean' || (runtime.contextKey !== null && typeof runtime.contextKey !== 'string')) fail('invalid temporal mode');
    if (['ambient', 'acknowledgment', 'protected', 'held', 'manual', 'work-demo', 'recon-demo'].indexOf(runtime.kind) < 0) fail('invalid temporal kind');
    if (['entering', 'sustaining', 'settling', 'interrupted', 'manual'].indexOf(runtime.phase) < 0) fail('invalid temporal phase');
    if (!Number.isInteger(runtime.beat) || runtime.beat < 0 || runtime.beat > 10 || !Number.isFinite(runtime.elapsedMs) || runtime.elapsedMs < 0 || runtime.elapsedMs > 60000) fail('invalid temporal clock');
    if (!Array.isArray(runtime.completedAcknowledgments) || runtime.completedAcknowledgments.length > LIMITS.events || runtime.completedAcknowledgments.some(function (id) { return typeof id !== 'string' || id.length > 160; })) fail('invalid acknowledgment history');
    if (runtime.acknowledgmentId !== null) string(runtime.acknowledgmentId, 'acknowledgment ID', 160);
    if (runtime.work !== null) validateWorkDemo(runtime.work);
    if (runtime.recon !== null) {
      keys(runtime.recon, ['sessionId', 'scope'], 'reconnaissance demonstration');
      string(runtime.recon.sessionId, 'reconnaissance session', 40);
      string(runtime.recon.scope, 'reconnaissance scope', LIMITS.scope);
    }
    return clone(runtime);
  }
  function setTemporalEnabled(runtime, enabled) {
    var next = temporalRuntime(runtime);
    if (typeof enabled !== 'boolean') fail('temporal enabled must be boolean');
    next.enabled = enabled; next.contextKey = null; next.elapsedMs = 0;
    if (!enabled) { next.work = null; next.recon = null; }
    return next;
  }
  function temporalContext(state, runtime) {
    var base = getView(state);
    var events = state.events.filter(function (event) { return event.scope === state.session.scope && event.sessionId === state.session.id; });
    var last = events.length ? events[events.length - 1] : null;
    var concerns = {};
    events.forEach(function (event) { if (event.kind === 'failure') concerns[event.origin] = event; if (event.kind === 'success') delete concerns[event.origin]; });
    var concern = concerns['user-report'] || concerns['chat-analysis'] || concerns.demonstration;
    var prefix = state.session.id + ':' + state.session.scope + ':';
    if (!runtime.enabled) return { kind: 'manual', key: prefix + 'manual', base: base, last: last };
    if (base.boundary || concern) return { kind: 'protected', key: prefix + 'protected:' + (base.boundary ? base.boundary.eventId : concern.id), base: base, last: last };
    if (base.stage === 'acknowledgment' && last && runtime.completedAcknowledgments.indexOf(last.id) < 0) return { kind: 'acknowledgment', key: prefix + 'ack:' + last.id, base: base, last: last };
    if (state.presentation.focusCandidateId || (!state.presentation.settled && (base.stage === 'paused' || base.stage === 'uncertain' || (last && last.kind === 'reasoning')))) return { kind: 'held', key: prefix + 'held:' + (state.presentation.focusCandidateId || (last && last.id) || base.stage), base: base, last: last };
    if (runtime.work && runtime.work.sessionId === state.session.id && runtime.work.scope === state.session.scope) {
      return { kind: 'work-demo', key: prefix + 'work-demo:' + runtime.work.id, base: base, last: last };
    }
    if (runtime.recon && runtime.recon.sessionId === state.session.id && runtime.recon.scope === state.session.scope) {
      return { kind: 'recon-demo', key: prefix + 'recon-demo', base: base, last: last };
    }
    return { kind: 'ambient', key: prefix + 'ambient:' + base.effective.curiosity + ':' + base.effective.caution, base: base, last: last };
  }
  function syncTemporal(state, runtime) {
    var next = temporalRuntime(runtime);
    var context = temporalContext(state, next);
    if (context.kind !== 'work-demo') next.work = null;
    if (context.kind !== 'recon-demo') next.recon = null;
    var acknowledgmentId = context.kind === 'acknowledgment' ? context.last.id : null;
    if (next.acknowledgmentId && next.acknowledgmentId !== acknowledgmentId) {
      rememberAcknowledgment(next, next.acknowledgmentId);
    }
    next.acknowledgmentId = acknowledgmentId;
    if (next.contextKey !== context.key) {
      next.contextKey = context.key; next.kind = context.kind; next.beat = 0; next.elapsedMs = 0;
      next.phase = context.kind === 'work-demo' ? 'sustaining' :
        context.kind === 'manual' ? 'manual' : (automaticKind(context.kind) ? 'entering' : 'interrupted');
    }
    return { runtime: next, context: context };
  }
  function ambientBeats(effective) {
    var rest = { title: 'Quiet rest', description: 'Blinking and resting between moments of attention.', artwork: artwork(0, 6, 'existing', 'Original idle and blink poses used for ambient rest.', [500, 160, 160, 300, 220, 650]), hold: 2000 };
    var settle = { title: 'Comfortable pause', description: 'A quiet pause without a claim that a question has been resolved.', artwork: poseClip([{row:0,column:6,duration:1000},{row:0,column:1,duration:170},{row:0,column:6,duration:1000}], 'Existing neutral and blink poses; no inferred machine outcome.'), hold: 2200 };
    if (effective.curiosity === 'high' && effective.caution === 'high') {
      return [rest, {
        title: 'Notice, pause, look again',
        artwork: carefulCuriosityArtwork(),
        hold: 0,
        singlePass: true
      }, settle];
    }
    if (effective.curiosity === 'high') return [rest, {title:'Curious looking',description:'Attention moves around the surroundings represented by the artwork. No screen or environment is being inspected.',artwork:expressiveArtwork(effective),hold:0}, settle];
    if (effective.caution === 'high') return [rest, {title:'Watchful attention',description:'Restrained looks and longer pauses express a cautious manner, not an operational boundary.',artwork:expressiveArtwork(effective),hold:0}, settle];
    if (effective.curiosity === 'low' && effective.caution === 'low') return [rest, settle];
    return [rest, {title:'A passing curiosity',description:'A brief sideways glance and return, as an ambient mannerism.',artwork:poseClip([{row:0,column:6,duration:450},{row:9,column:2,duration:500},{row:9,column:4,duration:450},{row:0,column:6,duration:500}], 'Existing look poses provide a brief ambient glance.'),hold:0}, settle];
  }
  function clipPoses(clip) {
    if (clip.poses) return clip.poses;
    return clip.frames.map(function (column, index) { return { row: clip.row, column: column, duration: clip.durations[index] }; });
  }
  function temporalBeat(context, runtime) {
    if (context.kind === 'acknowledgment') return {artwork:aerialArtwork('success')};
    if (context.kind === 'recon-demo') return {artwork:aerialArtwork('recon')};
    var beats = ambientBeats(context.base.effective);
    return beats[runtime.beat % beats.length];
  }
  function automaticKind(kind) {
    return ['ambient', 'acknowledgment', 'recon-demo'].indexOf(kind) >= 0;
  }
  function rememberAcknowledgment(runtime, id) {
    if (runtime.completedAcknowledgments.indexOf(id) < 0) runtime.completedAcknowledgments.push(id);
  }
  function phaseDuration(context, runtime) {
    if (runtime.phase === 'entering') return 600;
    if (runtime.phase === 'settling') return 700;
    var beat = temporalBeat(context, runtime);
    return Math.max(1600, beat.hold || 0, clipPoses(beat.artwork).reduce(function (total, pose) { return total + pose.duration; }, 0));
  }
  function advanceTemporal(state, runtime, elapsedMs) {
    if (!Number.isFinite(elapsedMs) || elapsedMs < 0 || elapsedMs > 60000) fail('temporal elapsed must be between zero and 60000 ms');
    var synced = syncTemporal(state, runtime), next = synced.runtime, context = synced.context;
    if (context.kind === 'work-demo') {
      var advanced = advanceWorkDemo(next.work, elapsedMs);
      next.work = advanced.work;
      if (next.work) return next;
      synced = syncTemporal(state, next); next = synced.runtime; context = synced.context;
      elapsedMs = advanced.remaining;
    }
    if (!automaticKind(context.kind)) return next;
    var remaining = elapsedMs;
    while (remaining > 0 && automaticKind(context.kind)) {
      var duration = phaseDuration(context, next);
      var available = duration - next.elapsedMs;
      if (remaining < available) { next.elapsedMs += remaining; break; }
      remaining -= available; next.elapsedMs = 0;
      if (next.phase === 'entering') next.phase = 'sustaining';
      else if (next.phase === 'sustaining') next.phase = 'settling';
      else {
        if (context.kind === 'acknowledgment') {
          rememberAcknowledgment(next, context.last.id);
          synced = syncTemporal(state, next); next = synced.runtime; context = synced.context;
        } else if (context.kind === 'recon-demo') {
          next.recon = null;
          synced = syncTemporal(state, next); next = synced.runtime; context = synced.context;
        } else {
          next.beat = (next.beat + 1) % ambientBeats(context.base.effective).length;
          next.phase = 'entering';
        }
      }
    }
    return next;
  }
  function getTemporalView(state, runtime) {
    var synced = syncTemporal(state, runtime), clock = synced.runtime, context = synced.context;
    var view = context.base;
    if (context.kind === 'work-demo') return applyWorkDemoView(view, clock.work);
    view.temporal = {kind:context.kind,phase:clock.phase,beat:clock.beat,automatic:automaticKind(context.kind),remainingMs:0};
    if (!view.temporal.automatic) return view;
    var beat = temporalBeat(context, clock);
    var poses = clipPoses(beat.artwork);
    if (beat.artwork.aerial) view.temporal.aerial = beat.artwork.aerial;
    view.temporal.remainingMs = Math.max(0, phaseDuration(context, clock) - clock.elapsedMs);
    view.phase = clock.phase;
    if (clock.phase === 'entering') view.artwork = poseClip([{row:0,column:6,duration:200},{row:0,column:2,duration:200},{row:poses[0].row,column:poses[0].column,duration:200}], 'Entering the expression using existing neutral and attention poses.');
    else if (clock.phase === 'settling') view.artwork = poseClip([{row:poses[poses.length-1].row,column:poses[poses.length-1].column,duration:220},{row:0,column:1,duration:160},{row:0,column:6,duration:320}], 'Settling changes expression only; recorded evidence and outcomes are unchanged.');
    else {
      view.artwork = beat.artwork;
      if (beat.artwork.aerial) {
        var motion = aerialMotionAt(beat.artwork, clock.elapsedMs);
        view.artwork.poseIndex = motion.index;
        view.artwork.motion = motion;
      }
      // Use the phase clock so a pause or late tick cannot repeat the glance.
      if (beat.singlePass) view.artwork.poseIndex = poseIndexAt(poses, clock.elapsedMs);
    }
    if (context.kind === 'acknowledgment') {
      view.explanation += ' This acknowledgment is bounded; after it finishes, the reported outcome remains in history.';
      return view;
    }
    if (context.kind === 'recon-demo') {
      view.title = 'Reconnaissance flight';
      view.stage = 'reconnaissance';
      view.sourceLabel = SOURCE_LABELS.demonstration;
      view.explanation = 'Verity circles the stage, pauses to look down, and returns to her starting spot.';
      view.artwork.note = beat.artwork.note;
      return view;
    }
    view.title = beat.title; view.stage = 'ambient'; view.sourceLabel = 'Ambient companion — no machine activity';
    view.explanation = 'Curiosity and caution shape this ambient manner. No machine activity is being reported.';
    view.artwork.coverage = 'partial';
    view.artwork.note = 'Original idle and look poses provide ambient expression. Changes of posture do not indicate machine activity.';
    if (context.last && context.last.kind === 'success') view.explanation += ' The earlier ' + SOURCE_LABELS[context.last.origin] + ' success remains recorded for this scope.';
    if (context.last && (context.last.kind === 'defer' || context.last.kind === 'no-new-evidence')) view.explanation += ' The deferred inquiry remains unresolved.';
    return view;
  }
  function serialize(state) {
    validateState(state);
    var text = JSON.stringify(state, null, 2);
    if (utf8Length(text) > LIMITS.importBytes) fail('export exceeds the bounded state size');
    return text;
  }
  function deserialize(text) {
    if (typeof text !== 'string' || utf8Length(text) > LIMITS.importBytes) fail('import must be a bounded JSON string');
    var state;
    try { state = JSON.parse(text); } catch (error) { fail('import is not valid JSON'); }
    validateState(state);
    return clone(state);
  }

  return Object.freeze({ createState: createState, setContext: setContext, setInfluence: setInfluence, recordEvent: recordEvent, addCandidate: addCandidate, updateCandidate: updateCandidate, revisitCandidate: revisitCandidate, rememberCandidate: rememberCandidate, newSession: newSession, settle: settle, getView: getView, createTemporal:createTemporal, setTemporalEnabled:setTemporalEnabled, advanceTemporal:advanceTemporal, getTemporalView:getTemporalView, startWorkDemo:startWorkDemo, cancelWorkDemo:cancelWorkDemo, startReconDemo:startReconDemo, cancelReconDemo:cancelReconDemo, aerialArtwork:aerialArtwork, aerialMotionAt:aerialMotionAt, carefulCuriosityArtwork:carefulCuriosityArtwork, serialize: serialize, deserialize: deserialize, limits: LIMITS });
}));
