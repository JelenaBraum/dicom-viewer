---
status: Accepted
date: 2026-12-20
---

# Private dataset packages

## Context and Problem Statement

A user may need a standalone viewer containing selected images for deployment on a server with restricted access.

## Decision Outcome

Provide a local command that builds a static package from an explicitly selected input directory. Store the resulting dataset in an ignored output directory. The package uses a relative manifest and loads it in dataset mode. The server operator must protect every package URL with authentication. Public builds and CI artifacts must exclude private packages.
