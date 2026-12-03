# Verity

This directory contains the [original manifest](pet.json) and the [Verity sprite atlas](verity-spritesheet.webp), staged as source assets. The atlas is 3,370,562 bytes. Both files match the recorded SHA-256 digests in [SHA256SUMS.txt](SHA256SUMS.txt).

The manifest names the atlas `spritesheet.webp`; this checkout stores those same bytes as `verity-spritesheet.webp`. If separately preparing a native package, put a copy under the manifest's expected name in the package. Leave the staged source files unchanged.

Source staging only. This directory is not an installable native package, and the checksum match establishes byte identity, not host playback. Keep private runtime files and this README out of the asset package.
