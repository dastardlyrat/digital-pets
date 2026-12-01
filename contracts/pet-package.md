# Native pet package contract — initial distribution

- An explicitly identified pet directory contains the native manifest and its referenced sprite atlas.
- Preserve reviewed artwork and manifest bytes; reject unexpected files, absolute paths and traversal entries.
- Validate the manifest, atlas format, dimensions and applicable host compatibility before marking a package released.
- Publish the archive SHA-256 with its version and download location.
- Identical reinstallation is a no-op. Conflicting existing destinations require explicit operator review.
- Never infer operation identity from matching payloads alone.
- No private runtime files, memory, journals, hooks, credentials, telemetry or automated execution.
- No release is marked downloadable before its actual artifact is uploaded and verified.
