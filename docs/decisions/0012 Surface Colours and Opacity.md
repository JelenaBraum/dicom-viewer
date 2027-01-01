# Surface intensity colours and volume transparency

Status: accepted for isolated development preview 0.22.0-dev.4

Extend the original palettes from decision 0011 to surface and mask meshes.
Sample display intensity from the original volume at mesh vertices using its
physical extent, gain/bias and trilinear interpolation. Clamp to 0–255 and use
the same lookup table on CPU and GPU. Interpolate shaded vertex colours across
triangles on both paths. This colours data, not anatomy labels. Isosurfaces can
be almost uniform; smoothing changes where the original data is sampled.

Cache one byte of intensity and one RGB palette per mesh. GPU colours use a
normalized three-byte attribute and count towards the existing 64 MiB vertex
budget (27 instead of 24 bytes per vertex). Reuse it for camera changes and
update it for palette changes. The worker's mesh lifetime bounds this cache;
GPU disposal releases its attribute with the geometry. Geometry, picking,
STL and GLB remain unchanged. PNG includes the intensity legend. Model files
do not yet carry these colours, and Help states this explicitly.

Add an opt-in five-point volume transparency curve at display values
0, 64, 128, 192, 255. Values are extra transparency percentages: 0 preserves
the existing extinction and 100 removes it. Linearly interpolate the curve,
multiply extinction before the existing exponential step correction, and
share the resulting 256-entry float alpha table between CPU and GPU. Existing
threshold and global opacity remain in effect. Mask overlays retain their
independent opacity; the curve does not modify masks, meshes or source data.

Missing or invalid curves use the old behaviour. Save the optional curve with
the view, without changing the existing slider array or storage schema. Older
viewers ignore it. PNG appends the curve from the completed frame, including
when intensity colouring is off. Surface mode hides the curve controls.

No new third-party components, palettes, assets or licences. Compare original
and coloured/transparent paths on synthetic data, including masks, signed
samples, crop, picking, exports, persistence, context loss and cleanup. Measure
completed CPU/GPU frames and cold initialization separately, against dev.3
and new modes at identical dimensions. Keep production and private sites intact.
