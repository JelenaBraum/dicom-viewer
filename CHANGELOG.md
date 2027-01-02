# Changelog

All notable changes to this project will be documented in this file. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed

- Distinguish released versions, previews of released versions and unreleased development in the viewer header.
- Count image frames separately from files, reports and technical objects in self-hosted catalogs.

## [0.21.3] - 2027-01-01

### Added

- Colour volumes and surfaces by display intensity, with blue/yellow and rainbow palettes and a legend in PNG exports.
- Adjust volume transparency at five intensity points; save the curve with the view and include its graph in PNG.

## [0.21.2] - 2027-01-01

### Added

- Accelerate 3D surfaces and volumes with local GPU rendering, automatic CPU fallback and a manual renderer choice.

### Changed

- Reuse GPU geometry, volume textures and render buffers, reduce image copying and bound rendering work while preserving masks and exports.

## [0.21.1] - 2026-12-30

### Fixed

- Include complete application and third-party licences in every build, with links to the licences and matching source code in Help.

## [0.21.0] - 2026-12-28

### Added

- Show dates from available DICOM metadata and save custom series names and notes locally, with a downloadable JSON catalog.
- Download 2D images, three MPR planes and 3D views as PNG, including visible masks; download series or studies as ZIP archives of PNG images.
- Export computed 3D surfaces as STL in millimetres or GLB in metres.
- Move the 3D camera using dragging, arrows or a full-model overview; fit the model and save the camera position.

### Changed

- Improve text readability and name series downloads after the user's title or the original series label.

### Fixed

- Use the full rectangular 3D viewport instead of clipping the image to an internal square.

## [0.20.0] - 2026-12-25

### Added

- Open NIfTI-1 and NIfTI-2 scans (.nii and .nii.gz), with separate series for each 4D volume.
- Find series by thumbnail or name, filter technical images, resume the last slice and play multiframe images.
- Draw masks on CT, MR and NIfTI slices or start from a 3D surface. Edit three layers, check them in MPR and 3D, and save masks locally.
- Read illustrated mask instructions and release highlights inside the viewer.

### Changed

- Simplified the toolbar and narrow layouts, improved keyboard navigation and made scrolling and mask saving more responsive.

### Fixed

- Reject duplicate slice identifiers in reconstructions and protect replaced studies from stale tabs.

## [0.16.0] - 2026-12-25

### Added

- Open files and ZIP archives in a temporary session without saving studies in the browser.
- View 8-bit grayscale and colour JPEG Baseline images inside DICOM files, including multiframe images.
- Navigate 3D views with a clickable orientation cube and six preset directions.
- Review skipped files and copy technical error codes to help troubleshoot imports.

### Changed

- Adjust 3D intensity on a wider slider with hints about density and surface complexity. If reconstruction fails, the last successful view stays visible with its original threshold.
- Show frame counts during import and explain the limitations of 3D reconstructions in the viewer.

### Fixed

- Preserve stored images when another file has the same identifier but different content.
- Clear stale frame numbers when switching series.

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
