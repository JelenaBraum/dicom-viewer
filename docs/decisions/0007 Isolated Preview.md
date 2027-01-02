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

## Version labels and numbering

The package version identifies the application, not the host. A stable version on
the isolated host is labelled as a preview of a released version, never as new
unreleased development. A prerelease is labelled as development; the revision is
shown separately. Production and private builds use the same release number.

Use X.Y.Z-dev.N for development toward exactly X.Y.Z, then X.Y.Z-rc.N if needed
and X.Y.Z for the audited release. Increment N; never reuse an existing version
or retag history. Patch releases fix the current version; new feature milestones
increment the minor version. If a feature must ship before its planned milestone,
choose its real release target and renumber the remaining plan before publishing
another preview. Do not assign a completed higher-target prerelease to a lower
stable number again. Historical exceptions remain documented without rewriting
their tags. Planned versions do not appear as the running application version.
