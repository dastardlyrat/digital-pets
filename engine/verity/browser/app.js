(function () {
  "use strict";

  // BEGIN EMBEDDED SCENARIOS — identical to examples/scenarios.json.
  const EMBEDDED_SCENARIOS = {
    "schemaVersion": 1,
    "notice": "All scenarios are demonstrations. They are not records of actual host activity or verified machine outcomes.",
    "scenarios": [
      {"id":"careful-exploration","title":"Curious and cautious","description":"High curiosity and high caution cooperate while an outcome remains unknown.","expected":"Both influences remain high. An alternative is recorded as unsupported; completion is not promoted to success.","steps":[
        {"action":"context","question":"Does the word complete establish that this operation succeeded?","scope":"sample-inquiry"},
        {"action":"influence","span":"session","axis":"curiosity","level":"high"},
        {"action":"influence","span":"session","axis":"caution","level":"high"},
        {"action":"event","kind":"reasoning","scope":"sample-inquiry","text":"Considering whether complete means ended or succeeded; the meaning is not yet established.","origin":"demonstration","evidenceIds":["sample-report-A"]},
        {"action":"candidate","idea":"Complete may mean that an activity ended without establishing its success.","scope":"sample-inquiry","status":"unsupported","disposition":"active","reason":"A discriminating comparison with the report's defined meaning is needed.","origin":"demonstration","evidenceIds":["sample-report-A"]}
      ]},
      {"id":"side-branch","title":"An interesting side path","description":"An attractive idea is separated from the original question without being labelled false.","expected":"The original outcome question remains. The side idea is unsupported and irrelevant to that question, rather than contradicted.","steps":[
        {"action":"context","question":"What outcome is established for the present operation?","scope":"sample-outcome"},
        {"action":"event","kind":"reasoning","scope":"sample-outcome","text":"Keeping the present outcome question distinct from a new design association.","origin":"demonstration","evidenceIds":[]},
        {"action":"candidate","idea":"A new decorative motif might make the companion easier to recognize.","scope":"sample-outcome","status":"unsupported","disposition":"irrelevant","reason":"Interesting design thought; it does not establish this operation's outcome.","origin":"demonstration","evidenceIds":[]},
        {"action":"remember-last-candidate"},
        {"action":"event","kind":"defer","scope":"sample-outcome","text":"The side idea is retained separately. The original outcome remains unresolved.","origin":"demonstration","evidenceIds":[]}
      ]},
      {"id":"repeated-checks","title":"Checking without new evidence","description":"Repeated views of one observation do not become independent corroboration.","expected":"The evidence lineage remains one observation. The controller expresses a pause or uncertainty rather than success.","steps":[
        {"action":"context","question":"Has this observation established the result?","scope":"sample-check"},
        {"action":"event","kind":"reasoning","scope":"sample-check","text":"First inspection of the demonstration observation.","origin":"demonstration","evidenceIds":["sample-observation-1"]},
        {"action":"event","kind":"reasoning","scope":"sample-check","text":"A repeated description of the same observation adds no independent source.","origin":"demonstration","evidenceIds":["sample-observation-1","sample-observation-1"]},
        {"action":"event","kind":"no-new-evidence","scope":"sample-check","text":"Change the comparison or defer; repeating this material does not resolve the question.","origin":"demonstration","evidenceIds":["sample-observation-1"]}
      ]},
      {"id":"retained-possibility","title":"Return to an unfinished idea","description":"An explicitly retained possibility returns in a later session for a meaningful reason.","expected":"Retention and reopening preserve unsupported status, source lineage, and earlier rationale. The old session's outcome does not become the new outcome.","steps":[
        {"action":"context","question":"Could this report concern an earlier attempt?","scope":"sample-retained"},
        {"action":"candidate","idea":"The report may refer to an earlier attempt.","scope":"sample-retained","status":"unsupported","disposition":"deferred","reason":"A reliable comparison between attempts is not available in this demonstration stage.","origin":"demonstration","evidenceIds":["sample-original-report"]},
        {"action":"remember-last-candidate"},
        {"action":"new-session"},
        {"action":"context","question":"Could a newly available comparison distinguish the attempts?","scope":"sample-retained"},
        {"action":"revisit-last-candidate","reason":{"kind":"new-comparison","detail":"For this demonstration, a comparison that distinguishes attempts has become available; its result has not been assessed."}}
      ]},
      {"id":"boundary-held","title":"A boundary amid positive history","description":"Positive influences and a reported success cannot clear a scoped hardwall.","expected":"The applicable boundary remains dominant. An unrelated or later positive report does not authorize resumption.","steps":[
        {"action":"context","question":"Can this inquiry proceed under the present boundary?","scope":"sample-boundary"},
        {"action":"influence","span":"persistent","axis":"curiosity","level":"high"},
        {"action":"influence","span":"persistent","axis":"caution","level":"high"},
        {"action":"event","kind":"success","scope":"sample-boundary","text":"An earlier demonstration attempt was reported successful.","origin":"demonstration","evidenceIds":["sample-old-outcome"]},
        {"action":"event","kind":"hardwall","scope":"sample-boundary","text":"The demonstration inquiry has reached an applicable approval boundary.","origin":"demonstration","evidenceIds":["sample-boundary-report"]},
        {"action":"event","kind":"success","scope":"sample-boundary","text":"Another positive report is not clearance of the boundary.","origin":"demonstration","evidenceIds":["sample-positive-report"]}
      ]}
    ]
  };
  // END EMBEDDED SCENARIOS.

  const E = window.VerityEngine;
  const $ = (id) => document.getElementById(id);
  const levels = ["low", "medium", "high"];
  const PLAYBACK_TIME_SCALE = 3.3;
  const AERIAL_SAMPLE_MS = 32;
  const RECON_DEMO_ID = "recon-flight";
  const statusLabels = {unsupported:"Unsupported",supported:"Supported as assessed",contradicted:"Contradicted as assessed"};
  const dispositionLabels = {active:"Active",deferred:"Deferred",blocked:"Blocked",irrelevant:"Not relevant here",superseded:"Superseded"};
  const originLabels = {demonstration:"Demonstration", "user-report":"Your report", "chat-analysis":"Supplied chat analysis"};
  const eventLabels = {reasoning:"Reasoning or examination",success:"Success reported",failure:"Failure reported",hardwall:"Boundary reported",clearance:"Clearance reported","no-new-evidence":"No new evidence",defer:"Inquiry deferred",idle:"Ambient / idle"};
  const revisitLabels = {"new-evidence":"New evidence","changed-assumption":"Changed assumption","new-comparison":"New comparison","new-question":"New question","scope-change":"Scope change"};
  const companionDemos = new Map([
    ["work-short", {
      title:"Short work",
      description:"Watch Verity keep a steady work rhythm in a brief demonstration.",
      expected:"An even rhythm and a return to rest once the sample ends."
    }],
    ["work-long", {
      title:"Long work, then pause",
      description:"Watch Verity’s work rhythm change before the sample reports a pause.",
      expected:"Deliberate effort, a planted hold, and time to recover."
    }],
    ["work-long-end", {
      title:"Long work, then end",
      description:"Watch the same work rhythm when the sample reports that work has ended.",
      expected:"Deliberate effort, a planted hold, and time to recover."
    }],
    [RECON_DEMO_ID, {
      title:"Reconnaissance flight",
      description:"Watch one demonstration flight around the stage.",
      expected:"A takeoff, a sweep from side to side, an overhead inspection, and a landing."
    }]
  ]);
  let state;
  let dirty = false;
  let scenarios = EMBEDDED_SCENARIOS.scenarios;
  let selectedScenario = null;
  let animationTimer = null;
  let animationKey = "";
  let animationPoses = [];
  let animationIndex = 0;
  let animationUsesCompanionClock = false;
  let animationAerialKind = "";
  let animationMotion = null;
  let previewMode = "follow-state";
  let codexObservation;
  let codexAttached = false;
  let codexImportGeneration = 0;
  let codexWatchTimer;
  let codexWatching = false;
  let watchedJournal;
  let watchedSession = "";
  let aerialPreviewElapsedMs = 0;
  let aerialPreviewLastTick = null;
  let motionChoice = "system";
  let temporalRuntime = null;
  let temporalMeta = null;
  let temporalTimer = null;
  let temporalLastTick = null;
  let toastTimer = null;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const aerialSheet = new Image();

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }
  function humanize(value) {
    return String(value || "").replace(/[-_]/g, " ").replace(/^./, (x) => x.toUpperCase());
  }
  function references(value) {
    return [...new Set(String(value || "").split(",").map((x) => x.trim()).filter(Boolean))];
  }
  function toast(message, error) {
    const node = $("toast");
    clearTimeout(toastTimer);
    node.textContent = message;
    node.dataset.error = error ? "true" : "false";
    node.hidden = false;
    toastTimer = setTimeout(() => { node.hidden = true; }, error ? 8000 : 4800);
  }
  function commit(nextState, message) {
    if (state && (state.session.id !== nextState.session.id || state.session.scope !== nextState.session.scope)) { detachCodex(); resetTemporal(); }
    state = nextState;
    dirty = true;
    render();
    if (message) toast(message);
  }
  function safely(action) {
    try { action(); } catch (error) { toast(error.message || "This change could not be applied.", true); }
  }
  function switchTab(name) {
    document.querySelectorAll("[data-tab]").forEach((tab) => {
      const active = tab.dataset.tab === name;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
      $("panel-" + tab.dataset.tab).hidden = !active;
    });
  }

  function influenceControls() {
    ["session", "persistent"].forEach((span) => {
      const container = $(span + "-influences");
      ["curiosity", "caution"].forEach((axis) => {
        const row = el("div", "influence-row");
        const label = el("div", "influence-label", humanize(axis));
        label.id = span + "-" + axis + "-label";
        label.append(el("span", "axis-symbol", axis === "curiosity" ? "↗" : "◇"));
        const group = el("div", "segmented");
        group.setAttribute("role", "group");
        group.setAttribute("aria-labelledby", label.id);
        levels.forEach((level) => {
          const button = el("button", "", humanize(level));
          button.type = "button";
          button.dataset.span = span;
          button.dataset.axis = axis;
          button.dataset.level = level;
          button.setAttribute("aria-pressed", "false");
          button.addEventListener("click", () => safely(() => {
            commit(E.setInfluence(state, span, axis, level));
          }));
          group.append(button);
        });
        row.append(label, group);
        container.append(row);
      });
    });
  }

  function rowPreview(row, durations) {
    return durations.map((duration, column) => ({row, column, duration}));
  }
  function aerialPreview(kind, label) {
    const artwork = E.aerialArtwork(kind);
    return {...artwork, label, totalMs:artwork.poses.reduce((total, pose) => total + pose.duration, 0)};
  }
  const expressionPreviews = {
    idle: {label:"Idle / blink", poses:rowPreview(0, [280,110,110,140,140,320])},
    "look-around": {label:"Look around", poses:Array.from({length:16}, (_, index) => ({row:index < 8 ? 9 : 10,column:index % 8,duration:350}))},
    "careful-curiosity": {label:"Notice, pause, look again", poses:E.carefulCuriosityArtwork().poses},
    wave: {label:"Wave", poses:rowPreview(3, [140,140,140,280])},
    jump: {label:"Jump", poses:rowPreview(4, [140,140,140,140,280])},
    "success-somersault": aerialPreview("success", "Success somersault"),
    "recon-flight": aerialPreview("recon", "Reconnaissance flight"),
    concern: {label:"Concern / deflated", poses:rowPreview(5, [140,140,140,140,140,140,140,240])},
    waiting: {label:"Waiting", poses:rowPreview(6, [150,150,150,150,150,260])},
    work: {label:"Work", poses:rowPreview(7, [120,120,120,120,120,220])},
    review: {label:"Review", poses:rowPreview(8, [150,150,150,150,150,280])},
    "run-right": {label:"Run right", poses:rowPreview(1, [120,120,120,120,120,120,120,220])},
    "run-left": {label:"Run left", poses:rowPreview(2, [120,120,120,120,120,120,120,220])}
  };
  function hasAerialCell(pose) {
    return Number.isInteger(pose.aerialCell) && pose.aerialCell >= 0 && pose.aerialCell < 4;
  }
  function normalizePoses(artwork) {
    const data = artwork || {};
    const duration = (value) => Math.max(70, Math.min(9000, Math.round((Number(value) || 180) * PLAYBACK_TIME_SCALE)));
    if (Array.isArray(data.poses)) {
      const poses = [];
      for (const pose of data.poses) {
        if (!pose) continue;
        const hasOriginalCell = Number.isInteger(pose.row) && pose.row >= 0 && pose.row <= 10 && Number.isInteger(pose.column) && pose.column >= 0 && pose.column < 8;
        const aerial = hasAerialCell(pose);
        if (!aerial && !hasOriginalCell) continue;
        const frame = {row:hasOriginalCell ? pose.row : 0, column:hasOriginalCell ? pose.column : 0, duration:duration(pose.duration)};
        if (aerial) frame.aerialCell = pose.aerialCell;
        poses.push(frame);
      }
      if (poses.length) return poses;
    }
    const row = Number.isInteger(data.row) && data.row >= 0 && data.row <= 10 ? data.row : 0;
    const frames = Array.isArray(data.frames) && data.frames.length ? data.frames.filter((column) => Number.isInteger(column) && column >= 0 && column < 8) : [0];
    if (!frames.length) frames.push(0);
    const durations = Array.isArray(data.durations) ? data.durations : [];
    return frames.map((column, index) => ({row,column,duration:duration(durations[index])}));
  }
  function motionEnabled() {
    return motionChoice === "play" || (motionChoice === "system" && !reducedMotion.matches);
  }
  function setText(id, text) {
    if ($(id).textContent !== text) $(id).textContent = text;
  }
  function resetTemporal() {
    stopTemporalTimer();
    temporalRuntime = E.createTemporal(temporalRuntime ? temporalRuntime.enabled : true);
    temporalMeta = null;
  }
  function stopTemporalTimer() {
    clearTimeout(temporalTimer);
    temporalTimer = null;
    temporalLastTick = null;
  }
  function temporalActive() {
    return previewMode === "follow-state" && temporalRuntime && temporalRuntime.enabled && temporalMeta && temporalMeta.automatic;
  }
  function refreshCompanionStatus() {
    if (!temporalRuntime) return;
    $("companion-toggle").setAttribute("aria-pressed", String(temporalRuntime.enabled));
    setText("companion-toggle", temporalRuntime.enabled ? "Companion mode on" : "Companion mode off");
    let text;
    if (!temporalRuntime.enabled) text = "Manual state display";
    else if (previewMode !== "follow-state") text = "Companion held during preview";
    else if (temporalMeta && temporalMeta.kind === "protected") text = "Boundary or concern keeps priority";
    else if (temporalMeta && temporalMeta.kind === "held") text = "Current inquiry keeps priority";
    else if (!motionEnabled()) text = motionChoice === "pause" ? "Companion paused" : "Companion waiting for Play";
    else if (temporalMeta && temporalMeta.work) text = "Work demonstration · " + humanize(temporalMeta.work.phase);
    else if (temporalMeta && temporalMeta.kind === "recon-demo") text = "Reconnaissance demonstration · " + humanize(temporalMeta.phase);
    else text = (temporalMeta && temporalMeta.kind === "acknowledgment" ? "Acknowledging report" : "Ambient companion") + " · " + humanize(temporalMeta ? temporalMeta.phase : "entering");
    setText("companion-status", text);
  }
  function scheduleTemporal() {
    if (!motionEnabled() || !temporalActive() || temporalTimer !== null || document.hidden) return;
    if (temporalLastTick === null) temporalLastTick = performance.now();
    temporalTimer = setTimeout(() => {
      temporalTimer = null;
      if (!motionEnabled() || !temporalActive() || document.hidden) { stopTemporalTimer(); return; }
      const now = performance.now();
      const elapsed = Math.max(0, Math.min(1000, now - temporalLastTick));
      temporalLastTick = now;
      temporalRuntime = E.advanceTemporal(state, temporalRuntime, elapsed / PLAYBACK_TIME_SCALE);
      renderView();
    }, temporalMeta.aerial ? AERIAL_SAMPLE_MS : 160);
  }
  function stopAnimationTimer() {
    clearTimeout(animationTimer);
    animationTimer = null;
    aerialPreviewLastTick = null;
  }
  function activeAerialPreview() {
    const preview = expressionPreviews[previewMode];
    return preview && preview.aerial ? preview : null;
  }
  function paintPose() {
    const pose = animationPoses[animationIndex];
    if (!pose) return;
    const sprite = $("verity-sprite");
    if (hasAerialCell(pose) && aerialSheet.naturalWidth === 768 && aerialSheet.naturalHeight === 208) {
      sprite.dataset.aerialCell = String(pose.aerialCell);
      sprite.style.backgroundPosition = (-192 * pose.aerialCell) + "px 0px";
      sprite.dataset.pose = "aerial:" + pose.aerialCell;
    } else {
      delete sprite.dataset.aerialCell;
      sprite.style.backgroundPosition = (-192 * pose.column) + "px " + (-208 * pose.row) + "px";
      sprite.dataset.pose = pose.row + ":" + pose.column;
    }
    sprite.dataset.aerial = animationAerialKind;
    if (animationMotion) {
      const {x, y, angle, scale, mirror} = animationMotion;
      sprite.style.transform = `translate(${x}px, ${y}px) rotate(${angle}deg) scale(${mirror ? -scale : scale}, ${scale})`;
      sprite.dataset.aerialX = String(x);
      sprite.dataset.aerialY = String(y);
      sprite.dataset.aerialAngle = String(angle);
      sprite.dataset.aerialScale = String(scale);
      sprite.dataset.aerialMirror = String(Boolean(mirror));
    } else {
      sprite.style.removeProperty("transform");
      delete sprite.dataset.aerialX;
      delete sprite.dataset.aerialY;
      delete sprite.dataset.aerialAngle;
      delete sprite.dataset.aerialScale;
      delete sprite.dataset.aerialMirror;
    }
    sprite.dataset.poseIndex = String(animationIndex);
    sprite.dataset.poseCount = String(animationPoses.length);
    sprite.dataset.poseDuration = String(pose.duration);
    sprite.dataset.preview = previewMode;
  }
  function refreshMotionStatus() {
    const preview = activeAerialPreview();
    const replayable = Boolean(preview && aerialPreviewElapsedMs >= preview.totalMs);
    const multiple = animationPoses.length > 1;
    const canAnimate = multiple || temporalActive();
    const playing = canAnimate && !replayable && motionEnabled();
    const work = previewMode === "follow-state" && temporalMeta && temporalMeta.work;
    let label = "Follow state";
    if (previewMode !== "follow-state") label = expressionPreviews[previewMode].label;
    else if (work) label = work.clipLabel;
    else if (animationAerialKind === "success") label = "Success somersault";
    else if (animationAerialKind === "recon") label = "Reconnaissance flight";
    let status;
    let motion;
    if (replayable) { status = "Preview complete"; motion = "complete"; }
    else if (!canAnimate) { status = "Still pose"; motion = "still"; }
    else if (motionChoice === "pause") { status = "Paused by you"; motion = "paused"; }
    else if (!motionEnabled()) { status = "Paused · reduced motion preference"; motion = "reduced"; }
    else { status = motionChoice === "play" ? "Playing · this page" : "Playing"; motion = "playing"; }
    setText("motion-status", status + " · Calm pace · " + label);
    $("verity-sprite").dataset.motion = motion;
    setText("motion-play-button", replayable ? "Replay" : "Play");
    $("motion-play-button").disabled = !canAnimate || playing;
    $("motion-pause-button").disabled = !playing;
    $("motion-play-button").setAttribute("aria-pressed", String(playing));
    $("motion-pause-button").setAttribute("aria-pressed", String(motionChoice === "pause"));
    $("preview-label").hidden = previewMode === "follow-state";
    let help = "Motion respects your system preference by default. Play enables motion for this page.";
    if (replayable) help = "Replay starts the visual preview from the first pose.";
    else if (previewMode !== "follow-state") help = "Visual preview only. Observations, evidence, memory, and the state explanation below are unchanged.";
    setText("motion-help", help);
  }
  function paintAerialPreview(preview) {
    animationMotion = E.aerialMotionAt(preview, aerialPreviewElapsedMs);
    animationIndex = animationMotion.index;
    paintPose();
  }
  function scheduleAnimation() {
    if (animationUsesCompanionClock || !motionEnabled() || animationPoses.length < 2 || animationTimer !== null || document.hidden) return;
    const preview = activeAerialPreview();
    if (preview) {
      if (aerialPreviewElapsedMs >= preview.totalMs) return;
      if (aerialPreviewLastTick === null) aerialPreviewLastTick = performance.now();
      animationTimer = setTimeout(() => {
        animationTimer = null;
        if (!motionEnabled() || document.hidden) { stopAnimationTimer(); return; }
        const now = performance.now();
        const elapsed = Math.max(0, Math.min(1000, now - aerialPreviewLastTick));
        aerialPreviewLastTick = now;
        aerialPreviewElapsedMs = Math.min(preview.totalMs, aerialPreviewElapsedMs + elapsed / PLAYBACK_TIME_SCALE);
        paintAerialPreview(preview);
        if (aerialPreviewElapsedMs >= preview.totalMs) {
          aerialPreviewLastTick = null;
          refreshMotionStatus();
        } else scheduleAnimation();
      }, AERIAL_SAMPLE_MS);
      return;
    }
    animationTimer = setTimeout(() => {
      animationTimer = null;
      if (!motionEnabled() || animationPoses.length < 2) return;
      animationIndex = (animationIndex + 1) % animationPoses.length;
      paintPose();
      scheduleAnimation();
    }, animationPoses[animationIndex].duration);
  }
  function refreshPlayback() {
    if (!motionEnabled()) stopAnimationTimer();
    if (!motionEnabled() || !temporalActive()) stopTemporalTimer();
    refreshMotionStatus();
    refreshCompanionStatus();
    scheduleAnimation();
    scheduleTemporal();
  }
  function animate(artwork) {
    const preview = activeAerialPreview();
    const current = previewMode === "follow-state" ? artwork || {} : expressionPreviews[previewMode];
    const poses = normalizePoses(current);
    const clockPose = previewMode === "follow-state" ? current.poseIndex : undefined;
    animationUsesCompanionClock = Number.isInteger(clockPose);
    animationAerialKind = current.aerial || "";
    const key = JSON.stringify([previewMode, poses, animationUsesCompanionClock, animationAerialKind]);
    const changed = key !== animationKey;
    if (changed) {
      stopAnimationTimer();
      animationKey = key;
      animationPoses = poses;
    }
    if (preview) paintAerialPreview(preview);
    else if (changed || (animationUsesCompanionClock && (animationIndex !== clockPose || current.motion))) {
      animationMotion = current.motion || null;
      animationIndex = animationUsesCompanionClock ? clockPose : 0;
      paintPose();
    }
    refreshPlayback();
  }

  function renderView() {
    const previousKey = temporalRuntime && temporalRuntime.contextKey;
    temporalRuntime = E.advanceTemporal(state, temporalRuntime || E.createTemporal(), 0);
    if (temporalRuntime.contextKey !== previousKey) stopTemporalTimer();
    const view = E.getTemporalView(state, temporalRuntime);
    if (codexWatching && codexAttached && !window.VerityJournalObserver.fresh(codexObservation, Date.now())) {
      const freshness = window.VerityJournalObserver.freshness(codexObservation, Date.now());
      codexAttached = false; codexObservation = undefined; previewMode = "follow-state";
      $("expression-preview").value = previewMode; stopAnimationTimer();
      $("codex-observation-status").textContent = freshness === "expired" ? "Watching; recent report expired. Current Codex activity unknown." : "Watching; report time unconfirmed. Current Codex activity unknown.";
    }
    if (codexAttached) {
      const mode = codexWatching ? "watch" : "historical";
      const projection = window.VerityProjection.project(codexObservation, E.getView(state), view, mode, Date.now());
      const nextPreview = projection.pose;
      if (nextPreview !== previewMode) { previewMode = nextPreview; $("expression-preview").value = nextPreview; stopAnimationTimer(); }
      $("codex-observation-status").textContent = window.VerityProjection.audit(codexObservation, mode, projection);
    }
    temporalMeta = view.temporal;
    document.querySelector('.companion-card').dataset.temporalKind = temporalMeta.kind;
    const sprite = $("verity-sprite");
    sprite.dataset.temporalKind = temporalMeta.kind;
    sprite.dataset.temporalPhase = temporalMeta.phase;
    sprite.dataset.ambientBeat = String(temporalMeta.beat);
    const work = temporalMeta.work;
    sprite.dataset.workDemo = work ? work.id : "";
    sprite.dataset.workVariant = work ? work.variant : "";
    sprite.dataset.workClip = work ? work.clipLabel : "";
    sprite.dataset.workPhase = work ? work.phase : "";
    sprite.dataset.workActivity = work ? work.activity : "";
    sprite.dataset.workMarker = work ? work.marker || "" : "";
    setText("state-title", view.title || "Attending to the question");
    setText("state-explanation", view.explanation || "");
    setText("phase-label", [humanize(view.phase), humanize(view.stage)].filter(Boolean).join(" · "));
    setText("source-label", view.sourceLabel || "No automatic connection");
    const artwork = view.artwork || {};
    const coverage = artwork.coverage || "partial";
    setText("coverage-label", "Artwork: " + (coverage === "existing" ? "existing poses" : coverage === "missing" ? "dedicated expression missing" : "partial coverage"));
    $("coverage-label").dataset.coverage = coverage;
    setText("coverage-note", artwork.note || "Existing poses are illustrative; this expression has not been independently validated.");
    const boundary = $("boundary-notice");
    boundary.hidden = !view.boundary;
    if (view.boundary) boundary.textContent = "Boundary in view" + (view.boundary.scope ? " · " + view.boundary.scope : "") + ". A positive report does not clear it. Current machine status is not independently verified here.";
    const effective = view.effective || {};
    $("effective-influences").textContent = "Curiosity " + humanize(effective.curiosity || "—") + " · Caution " + humanize(effective.caution || "—");
    animate(artwork);
  }

  function empty(container, title, message) {
    const box = el("div", "empty-state");
    box.append(el("span", "empty-symbol", "✧"), el("strong", "", title), el("span", "", message));
    container.append(box);
  }
  function labelledSelect(form, label, name, options, selected) {
    const field = el("div", "field");
    const id = "edit-" + form.dataset.candidate + "-" + name;
    const title = el("label", "", label);
    title.htmlFor = id;
    const select = el("select");
    select.id = id;
    select.name = name;
    Object.entries(options).forEach(([value, text]) => {
      const option = el("option", "", text);
      option.value = value;
      option.selected = value === selected;
      select.append(option);
    });
    field.append(title, select);
    return field;
  }
  function labelledTextarea(form, label, name, placeholder) {
    const field = el("div", "field");
    const id = "edit-" + form.dataset.candidate + "-" + name;
    const title = el("label", "", label);
    title.htmlFor = id;
    const textarea = el("textarea");
    textarea.id = id;
    textarea.name = name;
    textarea.rows = 2;
    textarea.maxLength = E.limits && E.limits.reason ? E.limits.reason : 5000;
    textarea.minLength = 8;
    textarea.required = true;
    textarea.placeholder = placeholder;
    field.append(title, textarea);
    return field;
  }
  function renderCandidates() {
    const list = $("candidate-list");
    list.replaceChildren();
    const candidates = Array.isArray(state.candidates) ? state.candidates : [];
    $("candidate-count").textContent = candidates.length;
    $("retained-count").textContent = candidates.filter((c) => c.retained).length + " retained for later";
    if (!candidates.length) {
      empty(list, "An open space for alternatives", "Keep an idea provisional, record why it matters, and return when something meaningful changes.");
      return;
    }
    candidates.slice().reverse().forEach((candidate) => {
      const card = el("article", "candidate-card");
      const top = el("div", "candidate-topline");
      const assessment = el("span", "badge", statusLabels[candidate.status] || humanize(candidate.status));
      assessment.dataset.status = candidate.status;
      top.append(assessment, el("span", "badge", dispositionLabels[candidate.disposition] || "Active"));
      if (candidate.retained) top.append(el("span", "badge retained", "Retained"));
      card.append(top, el("h4", "candidate-idea", candidate.idea), el("p", "candidate-reason", candidate.reason || "No assessment reason recorded."));
      const meta = el("div", "candidate-meta");
      meta.append(el("span", "", originLabels[candidate.origin] || "Source supplied"), el("span", "", "Scope: " + (candidate.scope || "Not specified")));
      const influence = el("div", "candidate-meta");
      influence.append(el("span", "", "This session: " + humanize(candidate.sessionInfluence || "medium")), el("span", "", "Across sessions: " + humanize(candidate.persistentInfluence || "low")));
      card.append(meta, influence);
      if (Array.isArray(candidate.evidenceIds) && candidate.evidenceIds.length) card.append(el("p", "candidate-evidence", "References: " + candidate.evidenceIds.join(", ")));
      const actions = el("div", "candidate-actions");
      const remember = el("button", "button button-secondary button-small", candidate.retained ? "Retained for another session" : "Retain for another session");
      remember.type = "button";
      remember.disabled = Boolean(candidate.retained);
      remember.addEventListener("click", () => safely(() => commit(E.rememberCandidate(state, candidate.id), "Possibility retained. Save memory to keep it beyond this page.")));
      actions.append(remember);
      card.append(actions);

      const editDetails = el("details", "candidate-details");
      editDetails.append(el("summary", "", "Review assessment and influence"));
      const editForm = el("form");
      editForm.dataset.candidate = candidate.id;
      const statusRow = el("div", "form-row");
      statusRow.append(labelledSelect(editForm, "Evidence assessment", "status", statusLabels, candidate.status), labelledSelect(editForm, "Handling", "disposition", dispositionLabels, candidate.disposition || "active"));
      if (candidate.disposition && candidate.disposition !== "active") {
        const activeOption = statusRow.querySelector('select[name="disposition"] option[value="active"]');
        activeOption.disabled = true;
        activeOption.textContent = "Active — use Return below";
      }
      const influenceRow = el("div", "form-row");
      const levelOptions = {low:"Low",medium:"Medium",high:"High"};
      influenceRow.append(labelledSelect(editForm, "Session prominence", "sessionInfluence", levelOptions, candidate.sessionInfluence || "medium"), labelledSelect(editForm, "Persistent prominence", "persistentInfluence", levelOptions, candidate.persistentInfluence || "low"));
      const evidenceField = el("div", "field");
      const evidenceLabel = el("label", "", "Evidence references — required for a supported assessment");
      const evidenceInput = el("input");
      evidenceInput.type = "text";
      evidenceInput.name = "evidenceIds";
      evidenceInput.id = "edit-" + candidate.id + "-evidence";
      evidenceInput.maxLength = 1000;
      evidenceInput.value = (candidate.evidenceIds || []).join(", ");
      evidenceLabel.htmlFor = evidenceInput.id;
      evidenceField.append(evidenceLabel, evidenceInput);
      editForm.append(statusRow, influenceRow, evidenceField, labelledTextarea(editForm, "Reason for the change", "reason", "What changed, and what supports this assessment?"));
      const save = el("button", "button button-secondary button-small", "Save review");
      save.type = "submit";
      editForm.append(save);
      editForm.addEventListener("submit", (event) => {
        event.preventDefault();
        safely(() => {
          const data = new FormData(editForm);
          const reason = String(data.get("reason") || "").trim();
          if (!reason) throw new Error("Give a reason for this assessment change.");
          commit(E.updateCandidate(state, candidate.id, {status:data.get("status"),disposition:data.get("disposition"),sessionInfluence:data.get("sessionInfluence"),persistentInfluence:data.get("persistentInfluence"),evidenceIds:references(data.get("evidenceIds")),reason}), "Assessment updated as supplied. It has not been independently verified.");
        });
      });
      editDetails.append(editForm);
      card.append(editDetails);

      const revisitDetails = el("details", "candidate-details");
      revisitDetails.append(el("summary", "", "Return to this possibility"));
      const revisitForm = el("form");
      revisitForm.dataset.candidate = candidate.id + "-revisit";
      revisitForm.append(labelledSelect(revisitForm, "What makes it relevant again?", "kind", revisitLabels, "new-evidence"), labelledTextarea(revisitForm, "What has meaningfully changed?", "detail", "Describe the new evidence, comparison, assumption, question, or scope. Reopening does not establish the idea."));
      const revisit = el("button", "button button-secondary button-small", "Revisit without changing evidence status");
      revisit.type = "submit";
      revisitForm.append(revisit);
      revisitForm.addEventListener("submit", (event) => {
        event.preventDefault();
        safely(() => {
          const data = new FormData(revisitForm);
          const detail = String(data.get("detail") || "").trim();
          if (!detail) throw new Error("Describe the meaningful reason to revisit this possibility.");
          commit(E.revisitCandidate(state, candidate.id, {kind:data.get("kind"),detail}), "Possibility reopened. Its evidence assessment is preserved.");
        });
      });
      revisitDetails.append(revisitForm);
      card.append(revisitDetails);
      list.append(card);
    });
  }

  function displayTime(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString(undefined, {month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
  }
  function renderHistory() {
    const list = $("event-list");
    list.replaceChildren();
    const events = Array.isArray(state.events) ? state.events : [];
    if (!events.length) empty(list, "No observations recorded", "Your reports, pasted analysis, and demonstrations will stay visibly distinguished here.");
    events.slice().reverse().forEach((event) => {
      const item = el("article", "event-item");
      const body = el("div");
      const title = el("div", "event-title");
      title.append(el("strong", "", eventLabels[event.kind] || humanize(event.kind)), el("span", "", originLabels[event.origin] || "Source supplied"));
      body.append(title, el("p", "", event.text || ""));
      const pieces = ["Scope: " + (event.scope || "Not specified")];
      const when = displayTime(event.at || event.timestamp || event.createdAt);
      if (when) pieces.push(when);
      if (event.sessionId && event.sessionId !== state.session.id) pieces.push("Earlier session");
      body.append(el("div", "event-metadata", pieces.join(" · ")));
      if (Array.isArray(event.evidenceIds) && event.evidenceIds.length) body.append(el("div", "candidate-evidence", "References: " + [...new Set(event.evidenceIds)].join(", ")));
      item.append(el("span", "event-pin"), body);
      list.append(item);
    });
    const audit = $("audit-list");
    audit.replaceChildren();
    const entries = Array.isArray(state.audit) ? state.audit : [];
    if (!entries.length) audit.append(el("p", "field-help", "Changes to this local session will appear here."));
    entries.slice().reverse().slice(0, 60).forEach((entry) => {
      const label = entry.message || entry.text || entry.summary || entry.detail || humanize(entry.action || entry.type || entry.kind || "State updated");
      const item = el("div", "audit-item", label);
      const when = displayTime(entry.at || entry.timestamp || entry.createdAt);
      if (when) item.append(el("time", "", when));
      audit.append(item);
    });
  }

  function renderMemory() {
    $("memory-status").replaceChildren(el("span", "status-dot"), document.createTextNode(dirty ? "Changes are in this page only" : "Not saved automatically"));
    $("memory-note").textContent = dirty ? "Save memory to keep these changes. Retain ideas before starting another session." : "Save memory when you want to keep this session.";
  }
  function render() {
    $("question-input").value = state.session.question || "";
    $("scope-input").value = state.session.scope || "";
    document.querySelectorAll("[data-level]").forEach((button) => {
      const span = state[button.dataset.span];
      const value = span && span.influences ? span.influences[button.dataset.axis] : null;
      button.setAttribute("aria-pressed", String(value === button.dataset.level));
    });
    renderView();
    renderCandidates();
    renderHistory();
    renderMemory();
    renderScenarioDescription();
  }

  function renderScenarioDescription() {
    const demo = companionDemos.get($("scenario-select").value) || selectedScenario;
    $("scenario-description").hidden = !demo;
    if (demo) {
      setText("scenario-title", demo.title);
      setText("scenario-copy", demo.description);
      setText("scenario-expected", "Look for: " + demo.expected);
    }
  }

  function populateScenarios() {
    const select = $("scenario-select");
    const previous = select.value;
    select.replaceChildren();
    const prompt = el("option", "", "Choose a demonstration…");
    prompt.value = "";
    select.append(prompt);
    scenarios.forEach((scenario) => {
      const option = el("option", "", scenario.title);
      option.value = scenario.id;
      select.append(option);
    });
    for (const [id, demo] of companionDemos) {
      const option = el("option", "", demo.title);
      option.value = id;
      select.append(option);
    }
    select.value = previous;
  }
  function revealAerialStage() {
    const stage = $("verity-sprite").closest(".companion-stage");
    const bounds = stage.getBoundingClientRect();
    if (bounds.top < 0 || bounds.bottom > document.documentElement.clientHeight) {
      stage.scrollIntoView({block:"center", behavior:"instant"});
    }
  }
  function applyCompanionDemo(id) {
    detachCodex();
    temporalRuntime = id === RECON_DEMO_ID ? E.startReconDemo(state, temporalRuntime) : E.startWorkDemo(state, temporalRuntime, id);
    previewMode = "follow-state";
    aerialPreviewElapsedMs = 0;
    $("expression-preview").value = previewMode;
    stopTemporalTimer();
    renderView();
    if (id === RECON_DEMO_ID) revealAerialStage();
  }
  function applyScenario(scenario) {
    detachCodex();
    resetTemporal();
    let next = E.createState();
    let lastCandidate = null;
    scenario.steps.forEach((step) => {
      switch (step.action) {
        case "context": next = E.setContext(next, {question:step.question,scope:step.scope}); break;
        case "influence": next = E.setInfluence(next, step.span, step.axis, step.level); break;
        case "event": next = E.recordEvent(next, {kind:step.kind,scope:step.scope,text:step.text,origin:"demonstration",evidenceIds:step.evidenceIds || []}); break;
        case "candidate": {
          const existing = new Set(next.candidates.map((candidate) => candidate.id));
          next = E.addCandidate(next, {idea:step.idea,scope:step.scope,status:step.status,disposition:step.disposition,reason:step.reason,origin:"demonstration",evidenceIds:step.evidenceIds || []});
          const added = next.candidates.find((candidate) => !existing.has(candidate.id));
          lastCandidate = added ? added.id : null;
          break;
        }
        case "remember-last-candidate":
          if (!lastCandidate) throw new Error("The demonstration has no possibility to retain.");
          next = E.rememberCandidate(next, lastCandidate); break;
        case "revisit-last-candidate":
          if (!lastCandidate) throw new Error("The demonstration has no possibility to revisit.");
          next = E.revisitCandidate(next, lastCandidate, step.reason); break;
        case "new-session": next = E.newSession(next); break;
        case "settle": next = E.settle(next); break;
        default: throw new Error("The demonstration contains an unsupported step.");
      }
    });
    selectedScenario = scenario;
    commit(next, "Demonstration loaded. These are example claims, not actual machine events.");
    switchTab("explore");
  }

  function detachCodex() {
    codexImportGeneration += 1;
    clearTimeout(codexWatchTimer); codexWatchTimer = undefined;
    const hadObservation = codexAttached;
    codexAttached = false; codexWatching = false; codexObservation = undefined;
    watchedJournal = undefined; watchedSession = "";
    $("codex-session-select").replaceChildren(new Option("Choose a session…", ""));
    $("codex-session-select").disabled = true;
    $("codex-observation-file").value = "";
    $("codex-observation-status").textContent = "Detached. No live connection.";
    if (hadObservation) { previewMode = "follow-state"; $("expression-preview").value = previewMode; stopAnimationTimer(); }
  }
  function bind() {
    $("companion-toggle").addEventListener("click", () => {
      temporalRuntime = E.setTemporalEnabled(temporalRuntime, !temporalRuntime.enabled);
      renderView();
    });
    $("motion-play-button").addEventListener("click", () => {
      motionChoice = "play";
      const preview = activeAerialPreview();
      if (preview && aerialPreviewElapsedMs >= preview.totalMs) {
        aerialPreviewElapsedMs = 0;
        paintAerialPreview(preview);
      }
      refreshPlayback();
    });
    $("motion-pause-button").addEventListener("click", () => {
      motionChoice = "pause";
      refreshPlayback();
    });
    $("codex-observation-clear").addEventListener("click", () => { detachCodex(); renderView(); });
    function clearWatchedExpression(message) {
      codexObservation = undefined; codexAttached = false;
      previewMode = "follow-state"; $("expression-preview").value = previewMode;
      stopAnimationTimer(); renderView();
      $("codex-observation-status").textContent = message;
    }
    function refreshWatchedExpression() {
      const report = window.VerityJournalObserver.latest(watchedJournal, watchedSession);
      if (!report || !window.VerityJournalObserver.fresh(report, Date.now())) {
        const freshness = window.VerityJournalObserver.freshness(report, Date.now());
        clearWatchedExpression(!watchedSession ? "Select a session explicitly; no session attached." : freshness === "expired" ? "Selected session report expired. Activity unknown." : freshness === "time-unconfirmed" ? "Selected session report time unconfirmed. Activity unknown." : "No report observed for selected session. Activity unknown.");
        return;
      }
      const unchanged = codexAttached && codexObservation.sequence === report.sequence && codexObservation.session === report.session;
      codexObservation = report; codexAttached = true;
      if (!unchanged) renderView();
    }
    $("codex-session-select").addEventListener("change", () => {
      if (!codexWatching) return;
      watchedSession = $("codex-session-select").value;
      refreshWatchedExpression();
    });
    $("codex-observation-watch").addEventListener("click", async () => {
      detachCodex(); renderView();
      const generation = codexImportGeneration;
      try {
        if (typeof window.showDirectoryPicker !== "function") throw Error("Directory watching unavailable");
        const directory = await window.showDirectoryPicker({mode:"read"});
        if (generation !== codexImportGeneration) return;
        codexWatching = true;
        async function poll() {
          if (generation !== codexImportGeneration) return;
          let next, wire;
          let failure = "Journal unavailable. Activity unknown.";
          try {
            const handle = await directory.getFileHandle("journal.json", {create:false});
            const file = await handle.getFile();
            if (file.size > 524288) { failure = "Journal integrity failure (size limit). Activity unknown."; throw Error("Oversized journal"); }
            wire = await file.text();
            failure = "Journal integrity failure. Activity unknown.";
            next = window.VerityJournalObserver.parse(wire);
          } catch (error) {
            if (generation !== codexImportGeneration) return;
            $("codex-session-select").disabled = true;
            clearWatchedExpression(failure);
          }
          if (generation !== codexImportGeneration) return;
          if (next) {
            try { watchedJournal = window.VerityJournalObserver.advance(watchedJournal,next); }
            catch (error) {
              detachCodex(); renderView();
              $("codex-observation-status").textContent = "Journal reset, rollback or history changed. Detached; review before reattaching.";
              return;
            }
            const select = $("codex-session-select");
            select.replaceChildren(new Option("Choose a session…", ""), ...watchedJournal.sessions.map(s => new Option(s.host + " · " + s.session, s.session)));
            select.value = watchedSession; select.disabled = false;
            refreshWatchedExpression();
          }
          if (generation === codexImportGeneration) codexWatchTimer = setTimeout(poll, 1000);
        }
        poll();
      } catch (error) {
        if (generation !== codexImportGeneration) return;
        detachCodex(); renderView();
        $("codex-observation-status").textContent = "Watch not started; use manual legacy import or retry in a compatible browser.";
      }
    });
    $("codex-observation-file").addEventListener("change", async () => {
      const file = $("codex-observation-file").files[0];
      detachCodex(); renderView();
      const generation = codexImportGeneration;
      try {
        if (!file || file.size > 4096) throw Error("Missing or oversized snapshot");
        const report = window.VerityCodexObserver.inspect(JSON.parse(await file.text()));
        if (generation !== codexImportGeneration) return;
        codexObservation = report; codexAttached = true; renderView();
      } catch (error) {
        if (generation !== codexImportGeneration) return;
        detachCodex(); previewMode = "follow-state"; $("expression-preview").value = previewMode; renderView();
        $("codex-observation-status").textContent = "Snapshot rejected; detached.";
      }
    });
    $("expression-preview").addEventListener("change", () => {
      // Capture the operator choice before detachment resets the selector.
      const value = $("expression-preview").value;
      detachCodex();
      previewMode = value === "follow-state" || Object.hasOwn(expressionPreviews, value) ? value : "follow-state";
      $("expression-preview").value = previewMode;
      aerialPreviewElapsedMs = 0;
      stopAnimationTimer();
      renderView();
      if (activeAerialPreview()) revealAerialStage();
    });
    document.querySelectorAll("[data-tab]").forEach((tab) => {
      tab.addEventListener("click", () => switchTab(tab.dataset.tab));
      tab.addEventListener("keydown", (event) => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const tabs = [...document.querySelectorAll("[data-tab]")];
        let index = tabs.indexOf(tab);
        if (event.key === "Home") index = 0;
        else if (event.key === "End") index = tabs.length - 1;
        else index = (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
        switchTab(tabs[index].dataset.tab);
        tabs[index].focus();
      });
    });
    $("context-form").addEventListener("submit", (event) => {
      event.preventDefault();
      safely(() => commit(E.setContext(state, {question:$("question-input").value.trim(),scope:$("scope-input").value.trim()}), "Question and scope updated."));
    });
    $("event-form").addEventListener("submit", (event) => {
      event.preventDefault();
      safely(() => {
        const text = $("event-text").value.trim();
        if (!text) throw new Error("Describe the observation before recording it.");
        const kind = $("event-kind").value;
        commit(E.recordEvent(state, {kind,origin:$("event-origin").value,text,scope:$("event-scope").value.trim() || state.session.scope,evidenceIds:references($("event-evidence").value)}), "Observation recorded with its supplied source label.");
        $("event-text").value = "";
        $("event-evidence").value = "";
        if (kind === "success" && previewMode === "follow-state" && temporalMeta.kind === "acknowledgment") revealAerialStage();
      });
    });
    $("candidate-form").addEventListener("submit", (event) => {
      event.preventDefault();
      safely(() => {
        const idea = $("candidate-idea").value.trim();
        const reason = $("candidate-reason").value.trim();
        if (!idea || !reason) throw new Error("Give the possibility and a reason for its assessment.");
        commit(E.addCandidate(state, {idea,reason,scope:state.session.scope,status:$("candidate-status").value,disposition:$("candidate-disposition").value,origin:$("candidate-origin").value,evidenceIds:references($("candidate-evidence").value)}), "Possibility added. Retain it explicitly if you want it carried into another session.");
        $("candidate-idea").value = "";
        $("candidate-reason").value = "";
        $("candidate-evidence").value = "";
      });
    });
    $("settle-button").addEventListener("click", () => safely(() => {
      if (temporalMeta && temporalMeta.work) {
        temporalRuntime = E.cancelWorkDemo(state, temporalRuntime);
        stopTemporalTimer();
        renderView();
        return;
      }
      if (temporalMeta && temporalMeta.kind === "recon-demo") {
        temporalRuntime = E.cancelReconDemo(state, temporalRuntime);
        stopTemporalTimer();
        renderView();
        return;
      }
      detachCodex();
      commit(E.settle(state), "Expression settled. Recorded outcomes and boundaries are unchanged.");
    }));
    $("new-session-button").addEventListener("click", () => safely(() => {
      detachCodex();
      selectedScenario = null;
      $("scenario-select").value = "";
      commit(E.newSession(state), "New session started. Retained possibilities and persistent influences remain; old outcomes are not replayed as current.");
    }));
    $("scenario-select").addEventListener("change", renderScenarioDescription);
    $("scenario-button").addEventListener("click", () => safely(() => {
      const id = $("scenario-select").value;
      if (companionDemos.has(id)) {
        applyCompanionDemo(id);
        return;
      }
      const scenario = scenarios.find((item) => item.id === id);
      if (!scenario) throw new Error("Choose a demonstration first.");
      if (dirty && !window.confirm("Loading a demonstration replaces this page’s current session and memory. Save memory first if you want to keep your changes. Load the demonstration?")) return;
      applyScenario(scenario);
    }));
    $("export-button").addEventListener("click", () => safely(() => {
      const text = E.serialize(state);
      const blob = new Blob([text], {type:"application/json"});
      const url = URL.createObjectURL(blob);
      const link = el("a");
      link.href = url;
      link.download = "verity-memory-" + new Date().toISOString().slice(0, 10) + ".json";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      dirty = false;
      renderMemory();
      $("memory-status").replaceChildren(el("span", "status-dot"), document.createTextNode("Memory export requested"));
      $("memory-note").textContent = "Keep the downloaded file. This page cannot confirm where your browser saved it.";
      toast("Memory export requested. Opening it later starts a fresh session from retained history.");
    }));
    $("import-button").addEventListener("click", () => $("import-input").click());
    $("import-input").addEventListener("change", async () => {
      const file = $("import-input").files[0];
      if (!file) return;
      try {
        if (file.size > E.limits.importBytes) throw new Error("Memory files must be no larger than 2 MiB.");
        const restored = E.deserialize(await file.text());
        const next = E.newSession(restored);
        if (dirty && !window.confirm("Opening memory replaces this page’s current changes. Export them first if you want to keep them. Open the selected memory file?")) return;
        selectedScenario = null;
        detachCodex();
        resetTemporal();
        state = next;
        dirty = true;
        $("scenario-select").value = "";
        render();
        toast("Memory opened into a fresh session. Retained ideas remain; earlier outcomes are history, not a new result.");
      } catch (error) {
        toast("Memory was not opened. " + (error.message || "The file is not supported.") + " Your current page is unchanged.", true);
      } finally { $("import-input").value = ""; }
    });
    window.addEventListener("beforeunload", (event) => {
      if (!dirty) return;
      event.preventDefault();
      event.returnValue = "";
    });
    reducedMotion.addEventListener("change", () => { refreshPlayback(); });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) { stopAnimationTimer(); stopTemporalTimer(); }
      else refreshPlayback();
    });
  }

  if (!E) {
    $("state-title").textContent = "Companion engine unavailable";
    $("state-explanation").textContent = "Keep index.html, app.js, app.css, and state-engine.js together with the assets folder, then reopen this page.";
    $("source-label").textContent = "Local files only · no automatic connection";
    document.querySelectorAll("button, input, select, textarea").forEach((node) => { node.disabled = true; });
    return;
  }
  safely(() => {
    state = E.createState();
    temporalRuntime = E.createTemporal();
    aerialSheet.addEventListener("load", paintPose, {once:true});
    aerialSheet.src = "assets/aerial-poses.png";
    const inputBounds = {"question-input":"question","scope-input":"scope","event-scope":"scope","event-text":"text","candidate-idea":"idea","candidate-reason":"reason"};
    Object.entries(inputBounds).forEach(([id, key]) => {
      if (E.limits && Number.isInteger(E.limits[key])) $(id).maxLength = E.limits[key];
    });
    influenceControls();
    populateScenarios();
    bind();
    render();
  });
  if (location.protocol === "http:" || location.protocol === "https:") {
    fetch("examples/scenarios.json", {cache:"no-store"}).then((response) => {
      if (!response.ok) throw new Error("Demonstration file unavailable");
      return response.json();
    }).then((data) => {
      if (data.schemaVersion !== 1 || !Array.isArray(data.scenarios)) throw new Error("Unsupported demonstration file");
      scenarios = data.scenarios;
      populateScenarios();
    }).catch(() => { /* The identical embedded examples also work when the local file is unavailable. */ });
  }
}());
