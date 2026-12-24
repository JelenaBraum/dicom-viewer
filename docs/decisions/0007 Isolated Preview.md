---
status: Accepted
date: 2026-12-24
---

# Isolated preview

## Context and Problem Statement

Public users keep medical studies in [browser storage](0002%20Browser%20Storage%20for%20Studies.md).
A second project path under the same Pages hostname shares that storage.
A separate database name would prevent accidental collisions but would still allow access from preview scripts.

## Decision Outcome

Keep [production Pages](0001%20Static%20GitHub%20Pages%20Deployment.md) on its existing origin.
Work on develop. Publish a reviewed copy of that branch in an opted-in repository owned by a separate GitHub organization with its own Pages hostname.
Use the same Pages build mode, a visible test label, a revision and a noindex directive.
The preview is public. Use synthetic data only. Reuse the [local server](0006%20Local%20Static%20Server.md) on a dedicated port for local previews.

Production deployment requires a manual workflow run on main in the original repository and a version-matched stable tag reachable from main.
This allows intentional rollback after storage compatibility checks.
The preview uses a second Git remote to avoid cross-repository deployment credentials in CI.
The mirrors need an explicit push of the tested commit. No production data is migrated.
