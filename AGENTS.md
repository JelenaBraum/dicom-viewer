# Agent instructions

The project is a static DICOM viewer by Lenka Příplatová, licensed under EUPL 1.2. Read the relevant records in `docs/decisions/` before changing architecture.

## Privacy

Treat `_legacy_private/`, handover documents, local configuration, patient images and package outputs as private. Preserve the legacy directory. Review each file before copying it into the tracked tree. Do not commit real DICOM files, credentials, personal metadata or machine-specific paths. Use synthetic data for tests. Inspect generated artifacts as well as source files.

Browser imports stay on the device in IndexedDB. Do not introduce analytics, remote image processing or requests containing image data. Handle storage failures and allow users to delete stored studies.

## Roadmap and continuity

For roadmap work, read the local `ROADMAP.md` at the project root first. It is intentionally ignored by Git. Update its progress after each milestone, distinguish preview from production and record the next step. If missing in another checkout, ask for the local plan. Never publish it or local samples.

## Licences and project funding

The project is funded by voluntary contributions. Prefer free and open-source components that permit this use without royalties, subscriptions, paid APIs or mandatory commercial services. Do not introduce a payment obligation or a proprietary dependency without the owner's explicit agreement. Free-of-charge access alone is not an open-source licence.

Do not assume donation-funded use qualifies for a non-commercial licence. Avoid licences that prohibit redistribution, modification or this funding model.

Before adding or updating code, libraries, codecs, fonts, icons, models, data or other third-party material, review the exact version's licence, compatibility with EUPL-1.2, attribution, source-distribution and notice requirements. Record provenance and required notices, including transitive or generated code actually shipped. Keep complete notices in public and private builds, update the licence checks, and verify the delivered artifacts and links. Review test data separately; permission to download is not permission to redistribute. Never replace a licence review with an assumption that an npm package or GitHub repository is unrestricted.

## Development

Run `npm install`, `npm run dev`, `npm run build` and `npm test` as appropriate. The app uses Vite, vanilla JavaScript and dicom-parser. Verify supported DICOM encodings and preserve clear errors for unsupported input.

## Required workflow for every change

The repository and production GitHub Pages site are public. Use `develop` for routine work. The user authorizes reviewed development commits, pushes to the development branch and publishing to the separate preview. Keep production unchanged until the user asks to release a tested version. See [the deployment decision](docs/decisions/0007%20Isolated%20Preview.md).

1. Update `CHANGELOG.md`. Group pending application changes under Unreleased only while there are changes pending. At release, replace it with a dated heading and align the package version, lockfile and stable Git tag. Keep operational notes in the project instructions or local plan.
2. Run `npm test`, `npm run build -- --mode pages`, `npm run check:public -- --pages`, `node scripts/build-preview.js` and `node scripts/check-public.js --preview`. Test the built viewer in five browsers using synthetic data and isolated profiles. Target Chrome, Edge, Firefox, Safari and Samsung Internet. Exercise the changed behavior and check import, display, navigation, reload and deletion. When a browser is unavailable, test the closest available engine or device emulation and explicitly report the coverage gap. Never count an emulation as a test on the actual browser.
3. Before each commit, perform a security and privacy audit. Inspect the staged diff, file list, generated artifacts and relevant network behavior. Check for security regressions, personal or patient data, identifiers, private paths, credentials, real images, private packages and unexpected uploads. Stage only reviewed files and commit the changes.
4. Repeat the audit before deployment, including all outgoing commits, the public build, workflow changes and available CI logs. Stop and resolve any failed checks or suspected exposure before publishing. Never print sensitive findings in logs or commit messages.
5. Push the reviewed `develop` to `origin`, check Validate, then push the same commit to `preview develop` on the separate GitHub organization. Verify the TEST label, revision, distinct hostname, functionality and unchanged production. Local preview on Windows uses `scripts/vyvoj.cmd`. Never publish a preview under the production origin.
6. For an explicitly requested production deployment, follow the stable release process below.

## Stable release process

1. Finish the preview audit and record the exact tested revision. Check the current production tag, live files and remote branch tips. Prepare a release branch from current main containing only the reviewed net changes from develop. Keep private materials, unfinished experiments and their intermediate history out of production.
2. Write one dated, concise user-facing changelog entry for the stable version. Describe shipped differences since the last stable tag. Omit development versions, abandoned demos, interim fixes, internal workflows and testing notes. Preserve previous stable entries. Remove Unreleased until new work starts. Align README, package.json, package-lock.json and the intended vX.Y.Z tag.
3. Repeat the checks above on the release candidate, including the production bundle without preview markers and upgrade and rollback tests. Open a pull request into main, review its diff, check validation and use Squash and Merge on the verified head. Confirm the merged tree matches the tested content and main passes CI.
4. Tag the exact merged commit and push that stable tag. Do not create GitHub Releases or attach downloadable packages unless separately requested. Explicitly dispatch Publish Pages on main with the exact release tag. Monitor the run and verify the live production files, functionality, privacy and absence of preview markers. If rollback is needed, check storage compatibility before dispatching a previous compatible stable tag.
5. Synchronize main back into develop without overwriting newer work or rewriting history. Validate and publish the separate preview. Confirm both hosts, update the local roadmap and report the PR, deployment, tests, limitations and manual checks.

## User testing after each update

Include a short Czech section titled “Jak to otestovat” in the final reply after each update. Write for someone unfamiliar with GitHub. Give the version and direct link to the correct environment, a safe synthetic sample when useful, and numbered steps using the actual Czech control labels. For each changed feature, say what success looks like and which symptoms indicate a problem. Include one relevant check that existing behavior still works and safe cleanup if needed. Never ask users to clear unrelated studies or send patient data. Suggest what to report if a check fails, such as the step, browser and safe technical codes.

Keep these instructions separate from the automated test results. For a documentation or process-only change, say that the viewer is unchanged and explain how to verify the change itself.

## Private deployment

Run `npm run package:private -- --input <directory> --output exports/<package>` with an explicitly chosen source directory. The output contains private images. Serve the resulting files from a server configured to require authentication for every path, including direct image and manifest URLs. Review server access rules before sharing its address. Never include a private package in a public deployment, repository, CI artifact or log. The package uses `?dataset=1` to load its relative dataset manifest.

See [the self-hosting guide](docs/self-hosting.md) for Apache and Nginx configuration and access tests. Use HTTPS and server-side authentication for the entire package. Store credential files outside the document root and Git. Verify unauthenticated access to the manifest and image URLs is denied before sharing the package. Credentials embedded in HTML or JavaScript are visible to visitors.

## Local launcher

Use `scripts/start-local.cmd <built-directory>` on Windows or `sh scripts/start-local.sh <built-directory>` on Linux and macOS. The launcher installs uv with its official installer when needed, runs the PEP 723 script, binds to localhost port 8765 and opens the browser. Stop it with Ctrl+C. A package containing `dataset/manifest.json` opens in dataset mode. Serve only a built application directory. Localhost access does not replace server authentication for a network deployment.

Set DICOM_VIEWER_PORT to select a different port if 8765 is occupied. Browser storage is scoped to the port. The server serves the application, assets and dataset only, disables directory listings and caching, and rejects paths outside the built directory.

In a distributed build or package, `start-local.cmd` and `start-local.sh` sit beside `index.html`; with no argument they serve that directory. The scripts in the source repository default to `dist`. An explicit directory argument overrides either default. Keep the launcher scripts and `local-server.py` together.
