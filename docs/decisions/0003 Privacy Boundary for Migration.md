---
status: Accepted
date: 2026-12-20
---

# Privacy boundary for migration

## Context and Problem Statement

The existing archive contains patient information and credentials mixed with application code. The project needs a repository suitable for eventual public release.

## Decision Outcome

Keep the original archive unchanged and ignored. Review files individually before adding them to Git. Ignore private data, local configuration and generated private packages. Use synthetic data for tests and inspect Git history, CI logs and build artifacts before publication.
