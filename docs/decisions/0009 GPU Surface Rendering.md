# GPU surface rendering

Status: accepted for isolated development preview

Use the pinned MIT-licensed Three.js WebGL2 renderer for existing surface meshes.
Load its module only when a surface is first requested. Keep rendering in the
volume worker with OffscreenCanvas; transfer the completed RGBA image through
the existing display/export path. Never send image data to another service.

Preserve the existing mesh generation, physical coordinates, lighting, colours,
STL/GLB export and mask selection. Reuse GPU geometry for camera changes. Keep
at most one GPU mesh with a 64 MiB vertex-buffer budget, dispose obsolete meshes
and release the worker/context on closing the view. Unsupported contexts, context
loss, allocation or shader failures fall back to CPU. Provide an explicit CPU
choice. Do not retry failed contexts repeatedly within one viewer session.

Picking uses the existing CPU projection on demand, in the coordinates of the
last displayed frame. It must not depend on a stale framebuffer after switching
renderer, colour, camera or geometry. Both renderers feed the same PNG path.
The initial 0.22.0-dev.1 scope leaves volume rendering on CPU. The extension in
[0010 GPU Volume Rendering](0010%20GPU%20Volume%20Rendering.md) adds volume rendering
without database or image-format changes.

Readback has a performance cost but keeps existing PNG and UI behaviour and
avoids a second visible canvas. A future direct GPU canvas/ImageBitmap path,
asynchronous readback, indexed geometry or volume shaders need separate evidence
and audits. Preserve CPU fallbacks and compare pixels, masks, picking, exports,
resource cleanup, and behaviour after context loss on synthetic data.

References: https://threejs.org/docs/pages/WebGLRenderer.html and the installed
Three.js LICENSE. Notices and exact dependency versions are checked at build time.
