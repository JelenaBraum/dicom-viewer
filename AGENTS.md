# Agent instructions

The project is a static DICOM viewer by Lenka Příplatová, licensed under EUPL 1.2. Read the relevant records in `docs/decisions/` before changing architecture.

## Privacy

Treat `_legacy_private/`, handover documents, local configuration, patient images and package outputs as private. Preserve the legacy directory. Review each file before copying it into the tracked tree. Do not commit real DICOM files, credentials, personal metadata or machine-specific paths. Use synthetic data for tests. Inspect generated artifacts as well as source files.

Browser imports stay on the device in IndexedDB. Do not introduce analytics, remote image processing or requests containing image data. Handle storage failures and allow users to delete stored studies.

## Development

Run `npm install`, `npm run dev`, `npm run build` and `npm test` as appropriate. The app uses Vite, vanilla JavaScript and dicom-parser. Verify supported DICOM encodings and preserve clear errors for unsupported input.

## Required workflow for every change

The repository and GitHub Pages site are already public. The user authorizes routine commits, pushes to `main`, version tags and immediate Pages deployments without another reminder or confirmation. Follow any narrower instructions in the current request. This authorization covers only reviewed public project changes.

1. Update `CHANGELOG.md` using Keep a Changelog. Use Semantic Versioning and keep the release heading, package version, lockfile and Git tag consistent.
2. Run `npm test`, `npm run build -- --mode pages` and `npm run check:public -- --pages`. Test the built viewer in five browsers using synthetic data and isolated profiles. Target Chrome, Edge, Firefox, Safari and Samsung Internet. Exercise the changed behavior and check import, display, navigation, reload and deletion. When a browser is unavailable, test the closest available engine or device emulation and explicitly report the coverage gap. Never count an emulation as a test on the actual browser.
3. Before each commit, perform a security and privacy audit. Inspect the staged diff, file list, generated artifacts and relevant network behavior. Check for security regressions, personal or patient data, identifiers, private paths, credentials, real images, private packages and unexpected uploads. Stage only reviewed files and commit the changes.
4. Repeat the audit before deployment, including all outgoing commits, the public build, workflow changes and available CI logs. Stop and resolve any failed checks or suspected exposure before publishing. Never print sensitive findings in logs or commit messages.
5. Push the reviewed `main` and new version tag together to trigger Publish Pages. Monitor validation and deployment, verify the expected build on the live site and report the result with a link. If blocked, explain what remains unpublished. A local commit alone does not complete the task.

## Private deployment

Run `npm run package:private -- --input <directory> --output exports/<package>` with an explicitly chosen source directory. The output contains private images. Serve the resulting files from a server configured to require authentication for every path, including direct image and manifest URLs. Review server access rules before sharing its address. Never include a private package in a public deployment, repository, CI artifact or log. The package uses `?dataset=1` to load its relative dataset manifest.

See [the self-hosting guide](docs/self-hosting.md) for Apache and Nginx configuration and access tests. Use HTTPS and server-side authentication for the entire package. Store credential files outside the document root and Git. Verify unauthenticated access to the manifest and image URLs is denied before sharing the package. Credentials embedded in HTML or JavaScript are visible to visitors.

## Local launcher

Use `scripts/start-local.cmd <built-directory>` on Windows or `sh scripts/start-local.sh <built-directory>` on Linux and macOS. The launcher installs uv with its official installer when needed, runs the PEP 723 script, binds to localhost port 8765 and opens the browser. Stop it with Ctrl+C. A package containing `dataset/manifest.json` opens in dataset mode. Serve only a built application directory. Localhost access does not replace server authentication for a network deployment.

Set DICOM_VIEWER_PORT to select a different port if 8765 is occupied. Browser storage is scoped to the port. The server serves the application, assets and dataset only, disables directory listings and caching, and rejects paths outside the built directory.

In a distributed build or package, `start-local.cmd` and `start-local.sh` sit beside `index.html`; with no argument they serve that directory. The scripts in the source repository default to `dist`. An explicit directory argument overrides either default. Keep the launcher scripts and `local-server.py` together.
