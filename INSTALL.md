# Installation

Only install a package when its download is published and its checksum can be verified.

1. Download the pet archive from its published release.
2. Verify its SHA-256 against the published checksum.
3. Extract the pet directory containing its manifest and sprite atlas.
4. In a standard Codex installation, copy that directory into `~/.codex/pets/` (Windows: `%USERPROFILE%\.codex\pets\`). If CODEX_HOME is customized, use the corresponding pets directory instead.
5. Select the pet in Codex's pet settings, where supported by your installed version.

If the destination already contains byte-identical files, no change is necessary. If any existing files differ, stop and inspect them; do not overwrite automatically. This is a manual procedure, not an automated installer.

No hooks, scripts, or private runtime dependencies are required for native artwork packages. Actual installation compatibility must be confirmed in the target Codex version.
