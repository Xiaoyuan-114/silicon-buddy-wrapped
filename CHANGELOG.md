# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html) (0.x rules during initial development).

## [Unreleased]

## [0.4.1] - 2026-12-25

### Fixed
- Discover and stream compressed Codex `.jsonl.zst` rollouts in both active `sessions` and `archived_sessions`, honoring `STOP_JSONL` early termination and emitting a warning if a compressed rollout cannot be fully read (thanks to @specode646 in #2).

## [0.4.0] - 2026-12-24

### Changed
- Choose which experiences to share with a separate letter writer and review the optional cross-client summary first. If the host cannot provide a fresh session with automatic memory off, import a signed draft or skip the letter. The writer's context receipt cannot verify the host's memory settings.
- Import a signed letter with `--letter-review --letter-text`. Review the locally redacted text, signature and optional date. A report without a personal letter ends with a local activity summary.
- For integrations, send the approved background through `--letter-prompt --brief-stdin`. New writer replies include `contextCheck`. Check the writer's identity, shared experiences and figures with the author before approval.

### Fixed
- Locking now requires `--confirm-revision` for the exact draft the author reviewed. After an edit, review the new version again. Missing, stale or mismatched confirmation leaves the previous locked copy intact.
- Check session counts against the subject of each claim. Combined totals can name several tools, while clear claims that one tool or the writer handled the whole total are flagged. Ambiguous statements still need human review.
- Preserve the approved letter and signature across report rewrites, pagination and exports. Hiding the letter removes its pages from exported images and videos. The original HTML still contains the text.

## [0.3.0] - 2026-12-24

### Added
- Hide the year-end letter under Privacy. This removes all letter pages, signatures and chapters from image and video exports. The offline HTML still holds the letter so you can restore it.
- A separate writer can receive an optional compact brief. Review the locally redacted letter and signature, then lock the approved revision to its report. The host must provide a fresh session with automatic memory off.
- Long letters now span multiple pages. Video scenes allow reading time based on the amount of text.
- Added support for Gemini CLI JSONL edits, OpenCode v2 message and part tables, and versioned DSH JSONL sessions.

### Fixed
- Rank identified MCP services and explicit skill invocations only. Legacy mixed rankings are marked unavailable.
- Prevent duplicate usage totals from overlapping device packets. Exclude inseparable counts with a partial-coverage warning.
- Respect date boundaries when merging sessions. Ignore Claude lifetime totals in dated scans and inherited DSH messages in nested sessions.
- Refresh model-specific API reference rates. Flag series estimates, exclude unpriced models, and report keyword matches without assigning a dollar loss.
- Count multi-day project activity and avoid attributing user prompts to metadata-only sessions, injected Gemini startup context or function results.
- Surface partial tool counts and cross-time-zone date ambiguity. Gemini CLI and OpenCode checks used fresh client sessions with simulated local model responses. Coverage varies with client version and retained history.
- Guard against stale reports and drafts, mismatched project labels, repeated signatures, missing final pages and overlapping video captions.

## [0.2.0] - 2026-12-21

### Added
- Orca for macOS now appears separately in your reports and Agent Checkup. This brings the number of supported local tools to 29. Use `--include orca` to see Orca alone.
- The scanner recognizes Orca sessions by their Codex or Claude Code source markers and by Orca's private Antigravity profiles. Records with no identifiable Orca source stay with their original tool. Token coverage depends on the available logs.

### Fixed
- Prevented duplicate counts from shared transcripts, archived copies, inherited Codex subagent history and SQLite records. Regenerating an older report may change the totals.
- Included activity from Codex threads that started before the selected year and resumed during it.
- Made filtered checkups respect the selected sources and date range even when a full report is cached. A dry run now distinguishes shared log directories from a detected Orca installation.

## [0.1.6] - 2026-12-08

### Changed
- Changed default project privacy mode to `alias` in both the web app (`src/web/app.js`) and Canvas export view model (`src/web/export.js`) so locally generated reports and exported PNG cards never expose real local directory names unless the user explicitly switches to `personal` mode.
- Added a visible `GitHub ↗` link to the Demo mode topbar (`src/web/index.html`, `src/web/app.js`, `src/web/styles.css`).

### Fixed
- Removed Chinese subtitle (`altTitle`) output from English-mode SBTI cards and codex headers (`src/web/sbti-catalog.js`, `src/web/export.js`, `src/web/app.js`) so English exports stay 100% English.
- Wrapped multi-line Agent Checkup diagnosis and fix guidance dynamically in Canvas PNG exports (`src/web/export.js`) to prevent single-line ellipsis truncation.
- Made CLI `loadNarrativeArg` (`bin/cli.mjs`) strip Markdown code fences and gracefully fall back to the built-in default narrative when an existing `narrative.json` fails to parse.

## [0.1.5] - 2026-12-05

### Added
- Added `modelsOther` and explicit-date `rhythm.modelTimeline` aggregation in `src/aggregate.mjs`, supporting cross-year monthly buckets (`YYYY-MM`), weekly buckets for short windows (`<= 45d` or single-month spans), leading pruned-log gap folding, and aligned interactive demo data in `src/demo.mjs`.
- Added a minimal, color-synced stacked bar chart at the bottom of Card 05 (`models`) across both DOM SVG and Canvas 2D exports with per-bucket token counts, peak highlighting, proportional segment layout (`layoutStackedSegments`), and period total labeling (`合计` / `近12月` / `明细`).

### Changed
- Unified Card 05 (`models`) across all 5 art themes to display the Top 5 models plus a 6th `Other` summary row (synced 1:1 by per-skin `SKIN_MODEL_PALETTES` across row dots, progress bars, stacked bar segments, and the 58mm long receipt).
- Updated `README.md` and `README.zh.md` Card 05 descriptions to reflect the Top 5 + Other ranking and monthly stacked bar chart.

### Fixed
- Isolated Claude Code `stats-cache.json` cumulative fallback records (`cumulativeFallback: true`) in `src/adapters/claude.mjs`, `src/packet.mjs` (`rollupTokenRecords`), and `src/aggregate.mjs` (including single- and multi-machine legacy `.sbw.json` snapshots) so cumulative totals remain in period summaries without fabricating single-day peaks or single-month spikes.
- Made `peakTokenDay` tie-breaking deterministic across input ordering (later date wins) and scoped its period-share denominator to dated billable tokens.
- Added `keepColor` support across all 5 theme `drawSkinBar` hooks (`src/web/export.js` and `src/web/themes-art.js`) and tightened `fmtBarCompact` rounding boundaries to prevent wide `1000K` / `100.0M` bar labels.

## [0.1.4] - 2026-11-30

### Changed
- Split GitHub Pages static demo assets via `scripts/build-pages.mjs` to externalize and lazy-load studio audio tracks and SBTI sticker assets for faster initial load, while keeping local portable single-file HTML exports self-contained.
- Polished native English copy across the interactive demo (`src/demo.mjs`), SBTI catalog (`src/web/sbti-catalog.js`), web UI, poster/receipt exports, video captions, and `SKILL.md` English writing guidance (understated endings, tool-perspective `letterSign`, explicit metric units, denominator alignment, and Mode D Card 09 anchor swaps).

### Fixed
- Clarified the all-tools API-equivalent USD denominator in `senderDossier.rivalSplit` by adding `allToolsUsd` and `rivalShareOfAllToolsUsdPct` (preserving `usdSharePct` on `summary.json` for backwards compatibility), projecting unambiguous keys in `narrative-input.json`, and adding `allToolsUsd` to `sessions_vs_apiequiv` evidence metrics.

## [0.1.3] - 2026-11-30

### Added
- Added single-source `senderDossier` per-harness aggregation in `src/aggregate.mjs` for grounded Card 09 letter facts.
- Added whitelist `narrative-input.json` projection (`buildNarrativeInput` and CLI `--narrative-input` with Mode D `rewriteBlacklist` extraction).
- Added light and steady cadence insights (`steady_daytime_cadence` and `light_quick_lookup`) for daytime and brief-session profiles.

### Changed
- Upgraded Card 01 to a single-statement editorial cover (`SNAPSHOT · 年度切片`) with responsive multi-line typography across all 5 art themes, Canvas/Poster/Bento/Receipt exports, and video opening captions, preserving Card 01's SBTI ticket banner and Card 02 while keeping legacy `personaSubtitle` backwards-compatible.
- Updated Card 09 letter guidance in `SKILL.md` to focus on a single verified scene from `senderDossier` instead of multi-date recaps, and added an explicit guard against repeating `personaTitle` numbers or clock hours inside `coverObservation`.
- Cleaned `SKILL.md` and built-in fallback copy of residual `……之人` and bureaucratic stamp clichés.
- Tuned narrative insight strengths (`peak_bimodal` to `81`, `longest_streak` to `82`) so higher-contrast behavioral signals rank ahead of generic clock-peak and streak counts.

### Fixed
- Prevented silent fallback backfill of `personaSubtitle` in `lintAndNormalizeNarrative` and `mergeNarratives`.
- Eliminated cross-tool `sessionId` turn leakage in `senderDossier` and anchored hour-matching regexes in `rewriteBlacklist` angle detection.
- Sanitized duplicate project nouns (`Project #A 项目` -> `Project #A`) while preserving safe word-boundary spacing before digits.

## [0.1.2] - 2026-11-28

### Changed
- Removed the single Chinese few-shot anchoring example from `SKILL.md`, loosened repetitive title/subtitle patterns, resolved internal `SKILL.md` contradictions (cover vs Card 09 voice scope and banned-word conflict), and required explicit `--narrative` plus fresh-angle checks in Mode D rewrites.

### Fixed
- Made `bin/cli.mjs` fail fast with a clear error when an explicit `--narrative` path is missing or contains invalid JSON, while preserving the default fallback when `--narrative` is omitted.
- Tightened `oneturn_vs_deepfocus` with unrounded concentration and multi-project gates plus dynamic strength, separated `top_project_concentration` and `skills_installed_vs_used` signal types and keyword pools, deduplicated poster highlights by signal type, and removed hardcoded project-patience/majority clichés and single-project grammar bugs from fallback templates.
- Made `checkLetterAttribution` session-unit-aware to prevent false fallbacks on unrelated numbers, fixed English salutation word-boundary matching, and accepted top-level unwrapped `narrative.json` shapes in both `src/narrative-engine.mjs` and `src/web/export.js`.

## [0.1.1] - 2026-11-28

### Added
- Added `-v` / `--version` CLI flag to print the current version from `package.json`.
- Extended `scripts/sync-manifests.mjs` (including `--check`) to synchronize and drift-check frontend version strings in `src/web/app.js` and `src/web/index.html`.
- Added local release preparation script `scripts/release.mjs` (`npm run release:prep -- patch|minor|X.Y.Z`), `CHANGELOG.md`, and `docs/RELEASING.md`.
- Added GitHub Actions workflows for CI (`.github/workflows/ci.yml`) and automated tagged releases with Skill ZIP uploads and GitHub Pages live demo refresh (`.github/workflows/release.yml`).

### Fixed
- Removed legacy `allowedYearKeywords` from `summary.json`'s `narrativeBank`, keeping only `suggestedYearKeywords` so agent-authored year seals are not constrained to a fixed shortlist.
- Simplified the copied rewrite prompt in the web sidebar and the DSH handoff prompt so they no longer expose internal file names or schema instructions.

## [0.1.0] - 2026-11-28

### Added
- Initial MIT open-source release of Silicon Buddy Wrapped.
- Read-only local scanner across 28 coding agent harnesses with zero external dependencies and Node.js >= 18.18 support.
- 9 story cards, 5 art themes, 8 embedded CC-BY studio tracks, 16+4 SBTI personas, 30fps story video export, and poster/receipt exports.
- Multi-machine redacted `.sbw.json` export & merge and built-in Agent Checkup (Beta).
- Multi-harness packaging for Claude Code, Codex, DSH, and standalone Skill ZIP releases, plus interactive GitHub Pages demo.

[Unreleased]: https://github.com/lonelymoon87/silicon-buddy-wrapped/compare/v0.4.0...HEAD
[0.4.0]: https://github.com/lonelymoon87/silicon-buddy-wrapped/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/lonelymoon87/silicon-buddy-wrapped/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/lonelymoon87/silicon-buddy-wrapped/compare/v0.1.6...v0.2.0
[0.1.6]: https://github.com/lonelymoon87/silicon-buddy-wrapped/compare/v0.1.5...v0.1.6
[0.1.5]: https://github.com/lonelymoon87/silicon-buddy-wrapped/compare/v0.1.4...v0.1.5
[0.1.4]: https://github.com/lonelymoon87/silicon-buddy-wrapped/compare/v0.1.3...v0.1.4
[0.1.3]: https://github.com/lonelymoon87/silicon-buddy-wrapped/compare/v0.1.2...v0.1.3
[0.1.2]: https://github.com/lonelymoon87/silicon-buddy-wrapped/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/lonelymoon87/silicon-buddy-wrapped/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/lonelymoon87/silicon-buddy-wrapped/releases/tag/v0.1.0
