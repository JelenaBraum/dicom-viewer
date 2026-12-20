---
status: Accepted
date: 2026-12-20
---

# Local static server

## Context and Problem Statement

Users need to open a built viewer or private dataset package on their computer with a simple command. Browser restrictions can prevent static assets from loading from file URLs.

## Decision Outcome

Provide Windows and Unix launchers using uv and a projectless Python script. Serve the selected built directory on a fixed loopback port 8765 and open the browser. Disable directory listings and prevent resolved paths from leaving the selected directory. Dataset packages open in dataset mode. The server stops when the launcher exits.
