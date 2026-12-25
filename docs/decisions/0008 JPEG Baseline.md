# Local decoding of DICOM JPEG Baseline

Status: accepted for development preview

Follow DICOM PS3.5 [8.2](https://dicom.nema.org/Medical/dicom/2026c/output/chtml/part05/sect_8.2.html)
and [A.4](https://dicom.nema.org/medical/dicom/current/output/chtml/part05/sect_A.4.html).
Use jpeg-js 0.4.4 (BSD-3-Clause with Apache-2.0 decoder code).
Native bitmaps would be smaller but leave colour conversion and error recovery to the browser.
WASM would need further CSP and distribution review. This decoder exposes colour transforms,
strict decoding, typed arrays and allocation limits. Its age and memory cost warrant
bounded frames, a worker timeout and review at Audit A. Load it via local ES modules only.
Ship notices with each build. Preserve the original encapsulated file with a frame index.
No schema change. Previous viewers cannot display the new syntax.

Validate each frame's structure, decode the first at import and the others on demand.
Accept one sequential scan per frame. Check each test frame against independent
Pillow/libjpeg samples. Allow at most 3 levels per channel on smooth ramps and solid
colours using the same bitstream for rounding and integer IDCT differences.
This is not a bound for arbitrary chroma edges. Subsampled chroma uses nearest replication.
Keep JPEG Lossless, Extended, JPEG-LS and JPEG 2000 out of this release.
