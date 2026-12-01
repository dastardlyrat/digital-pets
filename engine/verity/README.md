# Verity — independent companion engine

Public source preview 0.6.10. Verity is a deterministic, state-driven illustrated companion. Her expressions are separate from evidence, machine activity and operational permission. No AI service is needed for the standalone demonstration.

## Start locally

Extract the source tree and open `browser/index.html` in an approved desktop browser. Choose an expression or a synthetic scenario. The browser application uses local assets and does not require an external service. Memory import/export is explicit; do not use sensitive data in public demonstrations.

## Structure

- `browser/`: behavioral core, temporal engine, renderer and observation projection.
- `adapters/codex/`: optional, observation-only adapter and inactive example hook configurations.
- `transport/`: bounded journals, local receipt accounting, recovery, retained requests and independent witness laboratory.
- `contracts/` and `governance/`: interfaces and limitations.
- `examples/` and `tests/`: synthetic fixtures and regression tests.

The normal browser path uses journal/1. The idempotent journal/2, checkpoint and witness utilities are separate offline laboratories, not live integration. Preserve operation identity on retry, reject conflicting identity reuse and never infer a host event's identity from matching payloads. No automatic replay, authenticated producer, automatic rotation or cross-media atomicity is claimed. A matching record does not establish host authenticity.

## Validation

Use Python 3 and Node.js in a private test environment. Run `python -m unittest discover -s tests -p 'test_*.py'` only if the optional browser test is intentionally configured; otherwise run the individual Python test files excluding `test_browser.py`. Run the JavaScript test files with Node.js. Read `governance/BOUNDARIES.md` and `transport/README.md` before considering host attachment. Do not enable hooks, alter host policies or attach real operational data merely to run a demonstration.

## Publication scope

This source release excludes personal identifiers, duplicate baseline/native-pet copies, private development history, and live operational records. All included sample observations are synthetic. No runtime service, host attachment or automated installation is provided. Browser and Windows integration are unverified. Public repository ownership and commit metadata remain visible. No redistribution or modification license is granted by this README.
