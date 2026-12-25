# Releasing Silicon Buddy Wrapped

## Versioning Rules (`0.x` SemVer + Conventional Commits)

- **Patch (`0.1.x`)**: bug fixes, adapter parser tweaks, copy/UI refinements (no schema or protocol changes).
- **Minor (`0.x.0`)**: new Agent Harness adapters, new themes/cards/export formats, or new CLI subcommands.
- **Major (`1.0.0`)**: once `summary.json`, `.sbw.json`, and plugin interfaces stabilize.
- **No-release commits**: pure docs, tests, or repo-script updates push straight to `main` without bumping the version. Cut a `vX.Y.Z` tag whenever changes affect user-facing Skill behavior, reports, plugins, or CLI.

## Single Source of Truth

Root `package.json` (`"version"`) is the only place you bump by hand (or via `release:prep`). `npm run sync:manifests` automatically propagates it to:

- `.claude-plugin/plugin.json` & `.claude-plugin/marketplace.json`
- `.agents/plugins/marketplace.json` & `plugins/silicon-buddy-wrapped/.codex-plugin/plugin.json`
- `packages/dsh/package.json` (both `version` and `dependencies.silicon-buddy-wrapped`)
- `plugins/silicon-buddy-wrapped/skills/silicon-buddy-wrapped/SKILL.md`, `logo.svg`, and `LICENSE`
- `src/web/app.js` (`APP_VERSION`) and `src/web/index.html` (`#aboutVersion`)
- `bin/cli.mjs` reads `package.json` directly at runtime (`-v` / `--version`).

## Release Checklist

1. Ensure `main` is clean and your feature/fix commits are ready.
2. Update `CHANGELOG.md` with the new version section and release date.
3. Run the local prep script:

   ```bash
   npm run release:prep -- patch   # or: minor | 0.1.2
   ```

   This updates `package.json`, syncs all manifests and frontend version strings, runs `npm test`, verifies `npm run check:plugins`, and builds + smoke-tests `dist/silicon-buddy-wrapped-skill.zip`.

4. Inspect `git diff`, then commit, tag, and push:

   ```bash
   git add -A
   git commit -m "chore(release): vX.Y.Z"
   git tag -a vX.Y.Z -m "Release vX.Y.Z"
   git push origin main
   git push origin vX.Y.Z
   ```

## GitHub Actions Automation

- **CI (`.github/workflows/ci.yml`)**: runs on every push/PR to `main` (Node 18 & 22) — executes `npm test`, `npm run check:plugins`, `npm run build:skill`, and `node bin/cli.mjs --version`.
- **Release (`.github/workflows/release.yml`)**: runs automatically on `v*` tag push:
  1. Verifies the pushed tag matches `package.json` (`vX.Y.Z`).
  2. Runs full tests, manifest drift checks, and standalone Skill ZIP build + smoke test.
  3. Extracts matching notes from `CHANGELOG.md` and creates/updates the GitHub Release with `silicon-buddy-wrapped-skill.zip`.
  4. Runs `node scripts/build-pages.mjs` and publishes the multi-file interactive demo to `gh-pages`. A tag build carries forward the deployed social preview when available.

## Updating the public demo without a release

Run `node scripts/build-public-media.mjs` with ImageMagick and Playwright Chromium available to regenerate the README images and `docs/media/og-preview.png` from the fictional example. Set `PLAYWRIGHT` to a local module path if needed. Use `--og-only` for just the preview.

Commit the sources and generated media together. From the verified commit run `npm run build:pages` in a clean checkout. This uses the tracked PNG. Publish the contents of `dist/pages/` to `gh-pages` with a fast-forward commit, preserving unrelated assets. Upload the same PNG in GitHub's Social preview setting and verify both public images. A demo-only change needs no release tag.
