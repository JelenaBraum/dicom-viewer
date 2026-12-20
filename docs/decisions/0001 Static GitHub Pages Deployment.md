---
status: Accepted
date: 2026-12-20
---

# Static GitHub Pages deployment

## Context and Problem Statement

Users need a viewer that runs without a server processing their medical images. The project will be distributed through GitHub Pages.

## Decision Outcome

Build a static client application with Vite and deploy its reviewed public build to GitHub Pages. Bundle dependencies with the application and support the repository base path. Local image processing occurs in the browser. The public deployment contains no private datasets.
