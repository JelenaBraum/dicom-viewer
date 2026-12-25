# Changelog

All notable changes to this project will be documented in this file. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Explore 3D thresholds on a wide slider with a sampled continuity estimate, a clickable orientation cube and six patient views. Keep the last successful image labelled when rendering fails.
- Open unsigned 8-bit DICOM JPEG Baseline in grayscale and colour, including multiframe and fragmented images. Decode locally on demand and preserve the original compressed file.
- Open files and ZIP entries in a temporary session without loading or saving studies in IndexedDB.
- Show indexed frame counts and explain skipped files, unsupported encodings, incomplete images, limits, archives and storage failures. Offer a manual copy of fixed technical codes without source metadata.
- Exercise upgrades from 0.13.1 and rollback on one local origin using synthetic studies, a stored view, simultaneous tabs and simulated storage failures.

### Changed

- Retire the experimental demo from both builds. Old links open a blank temporary session without loading stored studies.
- Shorten Czech controls and help, including the technical codes label.

### Fixed

- Clarify that sparse samples can still form a connected structure in the threshold guide.
- Warn about incomplete 3D reconstructions and approximate orientation of oblique slices. Make older viewers skip newly saved JPEG frames instead of interpreting them as RLE after rollback.
- Account for smoothing and voxel spacing in surface estimates, show limit risk separately and flag loss of dense CT detail earlier.
- Estimate surface mesh cost separately from volume continuity. Flag lower-density contributions relative to the CT bone preset. Mark thresholds that exceed the triangle limit and remember actual results for the current settings.
- Compare matching instance identifiers against the stored original in the import worker. Preserve the existing record on conflicting contents and concurrent inserts.
- Clear the previous frame number while switching series.

## Project workflow — 2026-12-24

- Include Czech manual testing steps, expected results and warning signs in each update report.

## [0.13.2] - 2026-12-24

### Added

- Offer a discreet, optional link to support development in the viewer and repository.

## Deployment changes — 2026-12-24

- Separate development previews from the stable GitHub Pages site. Label preview builds and use a separate browser origin. Publishing production now requires an explicit stable tag selected from main history. This does not change the released viewer.

## [0.13.1] - 2026-12-24

### Changed

- Explain local storage, deletion, viewing controls and format limitations on the start screen and in Czech in-app help. Clarify the release history and README.

### Fixed

- Refresh navigation when importing more slices into the open series, keeping the current frame selected.

### Security

- Limit individual DICOM files to 256 MiB and frames to 16,777,216 pixels. Reject unsupported deflated datasets before inflation and malformed frame counts before decoding.

## [0.13.0] - 2026-12-24

### Added

- Experimental 2D, MPR and 3D viewing of the CT-like channel in a specific Philips SBI 6.1 container. Keep unsupported SBI variants in the information view.
- Recheck previously imported SBI files locally, including packed records. Preserve original containers and distinguish experimental results from conventional CT.

## [0.12.0] - 2026-12-24

### Changed

- Use native CT and MR samples for the refined 3D grid, applying rescale and window settings at render time. Display grid dimensions and indicate downsampling.
- Allocate the grid by total voxel count. Use trilinear interpolation and physical gradients for volume shading.
- Locate surface crossings from intensity differences, adapt smoothing to slice spacing and add fill lighting and highlights.

## [0.11.0] - 2026-12-24

### Added

- Switch between volume rendering and a shaded Marching Cubes surface with adjustable smoothing and intensity bounds.
- Apply a bone preset to CT series with a known HU scale, filter small components and click to isolate a connected region.
- Retain surface display settings in saved views without storing the selected region or image data.

## [0.10.0] - 2026-12-24

### Added

- Explore CT and MR volumes in 3D with rotation, zoom, color, opacity, intensity threshold and six clipping planes.
- Render a small preview and refine it locally with bounded sampling and a background worker. Keep 2D available when reconstruction fails.
- Save three reusable camera and display presets locally without images or study identifiers.

## [0.9.0] - 2026-12-24

### Added

- Explore regular single-frame CT and MR series in three linked orthogonal views with physical aspect ratios, a draggable crosshair, sliders and wheel navigation.
- Group phases and sequences separately. Check spatial metadata, slice alignment, gaps, duplicate positions and memory limits before reconstruction.

## [0.8.0] - 2026-12-23

### Added

- Read uncompressed Explicit VR Big Endian images with 16-bit grayscale or 8-bit OB pixel data.
- Display native interleaved 8-bit YBR_FULL and YBR_FULL_422 color images, including multi-frame data.

## [0.7.0] - 2026-12-23

### Added

- Choose a cache budget and neighbor prefetch distance. View local study sizes and change lossless compression with a byte-for-byte check before replacing each file.
- Import bounded ZIP archives, check DICOMDIR references and decode DICOM RLE Lossless frames.

### Changed

- Locate frames by binary search and decode them in a dedicated local worker. Clear cached pixels on series and profile changes.

## [0.6.0] - 2026-12-22

### Added

- Adjust window center and width with sliders, numbers or a right-button drag. Choose CT presets or automatic windowing and inspect a sampled intensity histogram.
- Rotate and mirror images with visible transform indicators. Use a 2× magnifier, full screen, keyboard shortcuts, Ctrl + wheel and pinch zoom.

### Changed

- Use a grayscale lookup table for window adjustments. Keep image adjustments separate from viewport reset.

## [0.5.0] - 2026-12-21

### Added

- Choose original size, medium lossless compression (default) or strong lossless compression for local imports. Show the resulting storage savings.

### Changed

- Keep only metadata in the study list. Load individual frames on demand and skip superseded requests during rapid navigation.

## [0.4.1] - 2026-12-21

### Changed

- Document the required five-browser tests, security and privacy reviews, changelog updates and immediate Pages deployment for every change.

## [0.4.0] - 2026-12-21

### Added

- Drag images with a mouse, pen or finger. Keep the chosen point centered while zooming and browsing a series.

### Fixed

- Fit the entire image to the available space when opening a series or resizing the window. The Fit button also resets panning.

## [0.3.0] - 2026-12-21

### Added

- Browse frames with the mouse wheel and drop local folders including subfolders.
- Recognize spectral CT base data (SBI), explain reconstruction requirements and prioritize available axial and MPR images.

## [0.2.0] - 2026-12-21

### Added

- Show X-Ray Radiation Dose SR documents as nested text with measurements and units.
- Display uncompressed 8-bit RGB DICOM frames in interleaved or planar order.
- Import folders in a background worker with progress, cancellation and duplicate reporting.
- Cache display settings and study metadata in IndexedDB. Group by modality and photometric interpretation within each series and read individual frames on demand.

### Changed

- Lead the README with the hosted viewer, first steps, supported formats and browser storage limits.
- Deploy the tagged commit to GitHub Pages on each tag push. Keep manual deployment from main available.
- Update GitHub Actions for checkout, Node setup, Pages artifact upload and deployment. Pin each action to its release commit.

### Security

- Upgrade Vite from 7.3.1 to 8.4.4 and refresh the lockfile to address development server advisories in Vite and esbuild.
- Exclude local launchers and dataset loading from Pages. Block browser connections with `connect-src 'none'` and validate the Pages build in CI before deployment.

## Initial development before v0.2.0 (no v0.1.0 tag)

### Added

- Czech static viewer with multiple-file import, study and series grouping, and navigation between slices and frames.
- Support for uncompressed monochrome DICOM images with implicit and explicit little-endian transfer syntaxes, 8-bit and 16-bit pixel data, signed samples, and multiple frames.
- Image display controls for window center and width, magnification, reset, and grayscale inversion. Apply DICOM rescale values and window metadata when available.
- IndexedDB storage for imported files, restoration of saved studies when reopening the viewer, deletion of individual studies, and removal of all stored files.
- Clear feedback for unsupported image formats, damaged pixel data, and local storage failures.
- Local command to build a standalone private dataset package from a selected directory. Validate supported images, generate a relative dataset manifest, and load the packaged study automatically.
- Windows, Linux, and macOS launchers for built applications and private packages. Install uv when needed, run a dependency-free Python HTTP server, and open the default browser.
- Stable localhost port with an optional override, relative asset paths, and self-contained production builds suitable for static hosting.
- Automated tests with synthetic DICOM data covering signed pixel rendering, frame navigation, inversion, invalid input, and private package creation.
- GitHub Actions validation for tests, production builds, and public file and artifact checks. Provide a manual GitHub Pages deployment workflow for the public repository.
- EUPL 1.2 license, author and code owner information, Czech user documentation, English agent instructions, and six numbered architecture decision records.
- Self-hosting guide with Apache and Nginx authentication configuration, HTTPS requirements, and direct image URL access checks.
- Cross-platform line ending rules and an executable Bash launcher.

### Security

- Keep imported images and metadata on the user's device. Bundle application dependencies and restrict network requests with a Content Security Policy.
- Keep the legacy archive, handover documents, local configuration, patient images, and private package outputs outside version control. Check public source and build paths against a list of permitted files.
- Write private packages only to new directories under the ignored `exports/` directory, use numbered image filenames, and reject symbolic links in dataset inputs.
- Bind the local server to the loopback interface, validate the HTTP host and requested paths, restrict available files, and disable directory listings and HTTP caching.
