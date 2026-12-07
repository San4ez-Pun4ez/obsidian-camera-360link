# Roadmap

## 0.7.8 — zero errors, warnings cleaned (current)

The 0.7.7 report had no errors left, only warnings and recommendations. This
release answers them, and turns each one into a rule the gate enforces, so the
same finding cannot come back.

### Typing

- [x] **`any` is gone from `src/`**: `CameraState` replaces `MediaTrackSettings`
      reached through `as any`, `ImageCapture` got a narrow local declaration in
      `capture/media.ts`, and `asRecord` / `numberIn` / `stringIn` narrow untrusted
      records instead of asserting them
- [x] `describePlatform`, `rendererVersions`, `readControls`, `readState`,
      `streamInfo`, `describeCapabilities`, `buildPresetFromState` and the settings
      migration all read through those helpers
- [x] **Redundant assertions removed** where the public API is already typed:
      `streamInfo`, `readState`, the `Object.assign` in `migrateSettings`, and
      `workspace.activeEditor`, which is `MarkdownFileInfo` now and needs neither a
      cast nor an `instanceof` dance to be sure of `file`
- [x] The boolean migration keys are derived from the interface
      (`BooleanSettingKey`), so `(merged as any)[key]` is replaced by a typed write
- [x] `vault.process` is public API and is now called directly: the defensive
      `typeof` branch that needed `(app.vault as any)` is gone

### Obsidian and ESLint rules

- [x] `setDynamicTooltip()` removed from the quality slider: deprecated, and the
      value is displayed next to the slider anyway
- [x] The quick tag delete handler is synchronous and starts the async work with
      `void`, so no Promise is handed to `addEventListener`
- [x] `catch (e)` became `catch {` wherever the binding was unused
- [x] `naming.ts`: control characters are dropped by a code-point check instead of
      a `\u0000-\u001f` class, the emoji variation selector moved out of the
      character class, and the unnecessary `\[` escape is gone
- [x] `CameraPreset` import dropped from `CameraView` where it was unused
- [x] `document.createElement` has no remaining occurrences in `src/`

### Build

- [x] `builtin-modules` devDependency removed; `esbuild.config.mjs` imports
      `builtinModules` from `node:module`
- [x] Version 0.7.8 in `manifest.json`, `package.json` and `versions.json`, floor
      stays at 1.9.0
- [x] `getSettingDefinitions()` is deliberately **not** used: it needs Obsidian
      1.13.0 and the declared floor is 1.9.0

### Gate

`test/submission.test.ts` now also fails on `: any` / `as any` / `<any>` /
`any[]`, on `.setDynamicTooltip(`, on an `async` listener handed to
`addEventListener`, and on the `builtin-modules` import or devDependency. Each of
those was a finding in a real report, so each one is a test now.

## 0.7.7 — the API floor

- [x] `getLanguage()` is newer than 1.8.0, so `minAppVersion` moved to 1.9.0, the first stable that certainly ships it
- [x] The `versions.json` entry says 1.9.0; older releases keep their own floors, so a 1.8.0 user is offered 0.7.6 by the catalog
- [x] `obsidian` in `devDependencies` moved to `^1.9.0`
- [x] The gate pins the floor and lists every version-sensitive API

## 0.7.6 — the last of the reviewer's findings

- [x] `src/diagnostics.ts` contains no `navigator` at all: the camera-facing calls moved behind `src/capture/media.ts`, and the operating system comes from `Platform`
- [x] Settings headings go through `Setting.setHeading()`, checked on code lines by the gate
- [x] `obsidianmd/no-static-styles-assignment` fixed everywhere: `setCssStyles()` for the runtime rectangle and the two bars, `styles.css` for everything static
- [x] The gate grew tests for direct style assignment, raw heading markup and `setAttr("style", …)`

## 0.7.5 — the reviewer's first pass

- [x] **Platform instead of `navigator`** for the operating system; Electron and Chromium versions from `process.versions`
- [x] **`minAppVersion` raised to 1.8.0** in `manifest.json` and `versions.json`
- [x] **Settings headings through `Setting.setHeading()`**
- [x] **Interface language** from `getLanguage()`, not from `localStorage`
- [x] **Deletion** through `app.fileManager.trashFile()`
- [x] **Timers** are `window.setTimeout` everywhere
- [x] **Elements** through `createEl`/`createDiv`, including canvases and the diagnostics video
- [x] **Build provenance**: `id-token`/`attestations` permissions and `actions/attest-build-provenance@v2` over the three release assets

## 0.7.4 — the id the catalog accepts

- [x] Plugin id is `camera-link`: only lowercase letters and hyphens, no digits, no reserved word. Display name and repository name unchanged
- [x] README manual install points at `.obsidian/plugins/camera-link/`, with the id history as a table
- [x] A submission gate in `test/submission.test.ts` enforces what the releases learnt by rejection

## 0.7.3 — community catalog submission prep

- [x] Plugin id renamed away from the reserved word
- [x] Manifest description checked against the catalog rules
- [x] Command ids audited: none repeats the plugin id
- [x] `app.plugins` dropped in favour of `Plugin.manifest`
- [x] The hardcoded `0.4.0` in the diagnostics header removed
- [x] Startup audited: no camera access, no network, no timers while the panel is closed
- [x] LICENSE (MIT) present, README manual install updated

## 0.7.2 — delete modes, batch selection and folder framing

- [x] Deletion asks **how**, not only whether: "remove from note only" or "remove from note and disk"
- [x] Multi-select in the gallery: a select toggle, per-photo checkboxes and a compact action bar
- [x] Batch removal in `src/gallery-remove.ts`, with the separator cleanup applied once per write
- [x] Optional preset pack for boxes and cartridges, off by default
- [x] Automatic framing preset by note folder, most specific folder wins

## 0.7.1 — gallery polish and capture quality

- [x] The gallery callout lost its title bar, background, border and padding
- [x] A hover `×` on every gallery photo, with a confirmation dialog
- [x] Eight framing aspects, with separator cleanup after a removal
- [x] Global JPEG/WebP quality slider, 70–100%, default 95%
- [x] **Reset to defaults** button in the camera controls

## 0.7.0 — framing and recovery

- [x] Framing presets **crop** the capture instead of padding it
- [x] The canvas takes the size of the cropped region
- [x] Framing preset selector in the capture panel, with a live frame overlay
- [x] `Fill gallery from folder files` command
- [x] The insertion debug note is a setting, off by default

## 0.6.4 — the note file is the only proof

- [x] Insertion verified by reading the note **file**, never the editor buffer
- [x] An editor change is given 1.2 s to reach the file, then the file is written directly
- [x] A leaf in reading view is written as a file

## 0.6.3 — insertion diagnostics

- [x] Every capture that tries to reach a note records its decisions
- [x] Only the latest attempt is kept, so one photo reproduces the failure

## 0.6.2 — insertion rewrite

- [x] Insertion expressed as a text transform, so line numbers are computed at write time
- [x] Minimal diff applied to the editor, keeping the cursor and the undo history
- [x] `src/text-diff.ts` extracted as a pure module with round-trip tests

## 0.6.1 — separator and verification patch

- [x] Insertion result verified; a no-op plan is no longer reported as success
- [x] Gallery photos separated by a bare `>` so Obsidian renders distinct paragraphs

## 0.6.0 — reliability and camera power

- [x] Camera on/off button in the panel header
- [x] Autostart on panel open, autostart and auto-stop for a folder list
- [x] Quick zoom `−` / `+` over the preview
- [x] Ribbon icon registered before anything that can fail

## 0.5.0 — inline actions and gallery

- [x] Rule-of-thirds grid and centre cross
- [x] `camera-actions` block with **Quick Capture** and **Camera Setup**
- [x] Auto-insert, configurable gallery heading, two column grid

## 0.4.0 — interface release

- [x] Preview pinned at the top, lower region scrolls on its own
- [x] Diagnostics skipping virtual cameras by default

## 0.3.5 — observability release

- [x] Incremental diagnostics report with a `started:` stamp and a last-step marker

## 0.9.0 — local processing server on Ubuntu (next)

The plugin stays fully usable offline; the server is an optional accelerator that
runs on the home NAS or a small Ubuntu box on the same LAN.

### Server

- [ ] FastAPI service, Docker image, `docker compose` for a one-command start
- [ ] `GET /health` and a settings field for the base URL, with a connection test
- [ ] Token auth over plain HTTP for the LAN
- [ ] Job queue with progress polling, so a batch of forty photos does not block the UI
- [ ] Idempotent jobs: the same file sent twice is processed once

### Photo improvement

- [ ] Auto crop to subject bounds, replacing the manual framing guess
- [ ] Background removal for a uniform canvas
- [ ] Perspective and glare correction for shiny boxes and disc cases
- [ ] White balance and exposure normalisation across a whole shoot
- [ ] Automatic sharpness and noise pass for the 1/1.3″ sensor at close range

### Recognition and note building

- [ ] OCR for labels, spines and barcode text
- [ ] Barcode and QR reading for disc codes such as `SLPS-00222`
- [ ] VLM recognition of the platform, edition, region and completeness
- [ ] Auto-fill of the note frontmatter fields
- [ ] Renaming the file from the recognised title, with a dry-run preview
- [ ] Perceptual hashes and duplicate search
- [ ] Everything above degrades gracefully: a missing server changes nothing in the capture path

## 1.0.0 — capture ergonomics and the catalog listing

- [ ] Live histogram and clipping warning in the preview
- [ ] Optional overlay: custom aspect frame, safe-area markers
- [ ] Reprocess existing raws with the current framing preset
- [ ] Contact sheet for one note
- [ ] Remember the last used framing preset per folder without a rule
- [ ] Framing preset editor in the interface instead of defaults in code
- [ ] Strict TypeScript across the codebase
- [ ] Catalog listing kept in sync with every release: tag, manifest and `versions.json` identical
- [ ] The submission gate in `test/submission.test.ts` stays green, so an id, a description, a rejected API or an `any` cannot drift again
