# Agent instructions

The project is a static DICOM viewer by Lenka Příplatová, licensed under EUPL 1.2. Read the relevant records in `docs/decisions/` before changing architecture.

## Privacy

Treat `_legacy_private/`, handover documents, local configuration, patient images and package outputs as private. Preserve the legacy directory. Review each file before copying it into the tracked tree. Do not commit real DICOM files, credentials, personal metadata or machine-specific paths. Use synthetic data for tests. Inspect generated artifacts as well as source files.

Browser imports stay on the device in IndexedDB. Do not introduce analytics, remote image processing or requests containing image data. Handle storage failures and allow users to delete stored studies.

## Development

Run `npm install`, `npm run dev`, `npm run build` and `npm test` as appropriate. The app uses Vite, vanilla JavaScript and dicom-parser. Verify supported DICOM encodings and preserve clear errors for unsupported input.

The repository starts private. Before public release, inspect the Git tree and history, build artifacts and CI logs. Obtain the user's explicit approval after manual review before making the repository public, enabling public Pages or creating the public release. After approval, set Pages to GitHub Actions and manually start the Pages workflow from `main`. The workflow runs only for a public repository. The first release is `v0.1.0`. Maintain `CHANGELOG.md` using Keep a Changelog and use Semantic Versioning.

## Private deployment

Run `npm run package:private -- --input <directory> --output exports/<package>` with an explicitly chosen source directory. The output contains private images. Serve the resulting files from a server configured to require authentication for every path, including direct image and manifest URLs. Review server access rules before sharing its address. Never include a private package in a public deployment, repository, CI artifact or log. The package uses `?dataset=1` to load its relative dataset manifest.

See [the self-hosting guide](docs/self-hosting.md) for Apache and Nginx configuration and access tests. Use HTTPS and server-side authentication for the entire package. Store credential files outside the document root and Git. Verify unauthenticated access to the manifest and image URLs is denied before sharing the package. Credentials embedded in HTML or JavaScript are visible to visitors.

## Local launcher

Use `scripts/start-local.cmd <built-directory>` on Windows or `sh scripts/start-local.sh <built-directory>` on Linux and macOS. The launcher installs uv with its official installer when needed, runs the PEP 723 script, binds to localhost port 8765 and opens the browser. Stop it with Ctrl+C. A package containing `dataset/manifest.json` opens in dataset mode. Serve only a built application directory. Localhost access does not replace server authentication for a network deployment.

Set DICOM_VIEWER_PORT to select a different port if 8765 is occupied. Browser storage is scoped to the port. The server serves the application, assets and dataset only, disables directory listings and caching, and rejects paths outside the built directory.

In a distributed build or package, `start-local.cmd` and `start-local.sh` sit beside `index.html`; with no argument they serve that directory. The scripts in the source repository default to `dist`. An explicit directory argument overrides either default. Keep the launcher scripts and `local-server.py` together.
