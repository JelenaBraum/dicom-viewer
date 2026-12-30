# GPU volume rendering

Status: accepted for isolated development preview 0.22.0-dev.2

Extend the existing Three.js worker renderer with a full-screen volume pass in
one shared WebGL2 context. The CPU volume renderer stays the independent reference
and fallback. Keep its orthographic camera, physical crop planes, sample step,
2048-step cap, nearest preview / trilinear final sampling, gain/bias, alpha table,
gradient lighting and mask projection through occluding anatomy.

Upload native unsigned 8/16-bit or signed 16-bit integer textures without a full
float copy. Interpolate explicitly to preserve the established scalar values.
Keep one volume and mask, with a combined 192 MiB texture-data budget and a device
3D-texture dimension check. This budget does not bound total browser/GPU memory.
Reuse textures across camera, threshold, palette, opacity and overlay changes.
Release obsolete textures on data or mode changes, CPU selection and closure.
A smaller volume can use GPU after a capacity fallback; actual context/shader or
allocation failure disables GPU for the remaining session. Keep the CPU selector
available for both volume and surface modes.

Keep the original volume opacity table as 256 float entries rather than changing
the transfer function. Use the same native mask samples and composite ordering,
including CPU rounding before overlay. No new interpolation, gradient caches,
empty-space approximations or medical-detail smoothing is introduced.

Render both passes in readback row order and read directly into the transferred
RGBA buffer. Remove the duplicate full-frame buffer and CPU row flip. Cache separate
frame/navigator render targets, so each overview does not resize the main drawing
buffer. Release both targets on closing the worker. Test this
orientation change against the independent CPU renderer, picking, navigators and
PNG. Synchronous readback remains; ImageBitmap/direct canvas needs a later audit.
For expensive volume views, scissor stripes bound estimated work per draw to
32 million ray samples, each followed by readback. This is a work budget, not a
guaranteed duration or VRAM limit. All samples and pixel coordinates stay intact.
Volume interaction uses up to 256 samples per image side budget, with the selected
full quality after interaction; avoid forcing a costly full-volume frame on every
pointer move. Surface interaction retains full selected quality.

Gate preview on comparisons of synthetic anisotropic, signed/unsigned, single-slice,
cropped, masked, transparent, opaque and off-screen cases; context-loss and capacity
fallbacks; texture reuse/disposal; surface regressions; exports and storage upgrades.
Compare completed worker frames including readback at identical resolution. Report
first-frame compilation/upload separately and never treat CPU fallback as GPU evidence.
Actual Safari and Samsung Internet remain an explicit coverage gap until available.

No new dependencies. Three.js remains pinned and MIT notices are unchanged.
References: https://threejs.org/docs/pages/Data3DTexture.html and
https://threejs.org/docs/pages/Texture.html (texture lifetime and disposal).
