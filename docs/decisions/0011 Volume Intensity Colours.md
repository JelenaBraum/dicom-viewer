# Intensity colours for volume views

Status: accepted for isolated development preview 0.22.0-dev.3

Offer optional volume-only intensity colour maps, independent of lighting.
Keep the existing single-colour view as the default. Generate our own sequential
blue/yellow palette along a Lab D65 path (L 25–90, a -5, b -15–45) and an optional
HSV rainbow. No external palette data, library, model or service is added.
Test increasing luminance of the quantized sequential palette. Rainbow is not
perceptually uniform and can suggest false boundaries; explain this in Help.

Use a shared 256-entry RGBA lookup table in CPU and GPU compositing. Index the
same display intensity used by the existing opacity table, before lighting.
Preserve alpha, sampling, crop, masks and geometry. The GPU uses a tiny cached
2D texture; changing colours must not re-upload the volume. Colours mix along
the ray and lighting modulates their brightness. This is not tissue classification.

Label the legend as a display scale 0–255, not HU or a tissue label. Display it
only for the last completed coloured view; include that same legend in PNG.
Persist the optional colour mode separately from the legacy base colour so older
builds can still load saved views. Unknown/missing modes default to single colour.
Surface and mask meshes retain their existing colours and STL/GLB data.

Audit CPU/GPU colours with masks, signed data and crop; PNG including legend;
view save/load; old single-colour images; surface export and browser storage.
Transfer-function editing, colour ranges, calibrated units, coloured surfaces and
anatomical segmentation are separate subsequent work.
