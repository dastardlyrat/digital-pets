# Digital Pets

Custom digital companions and installable pet artwork. Codex is the first supported platform.

## Companion catalog

| Pet | Public preview | Distribution status |
| --- | --- | --- |
| Quill | [Simurgh](https://dastardlyrat.github.io/pets/codex-pets/quill/) | Native package pending |
| Verity | [Hypogryph](https://dastardlyrat.github.io/pets/codex-pets/verity/) | Manifest published; atlas upload pending |

See [installation](INSTALL.md), the [machine-readable catalog](CATALOG.json), and the [package contract](contracts/pet-package.md).

This repository is the distribution surface, not the private development environment. Native pet packages contain only the manifest and artwork. Private behavioral engines, hooks, observation journals, memory, and recovery components are excluded.

Installation must be explicit, repeatable, and non-destructive. Never silently replace an installed pet.

Public hosting does not grant a redistribution or modification license. Artwork reuse terms remain unspecified.
