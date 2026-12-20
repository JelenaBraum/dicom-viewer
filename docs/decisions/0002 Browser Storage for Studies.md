---
status: Accepted
date: 2026-12-20
---

# Browser storage for studies

## Context and Problem Statement

Users need to reopen imported studies without transferring their images to a server. DICOM studies can exceed the capacity of localStorage.

## Decision Outcome

Store imported files in IndexedDB and restore them when the application opens. Provide controls to remove studies and all stored data. Explain capacity and browser data removal limits. Report storage errors to the user.
