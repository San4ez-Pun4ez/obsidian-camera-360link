# Roadmap

## 0.7.5 — the reviewer's three errors (current)

The community reviewer runs ESLint with the `obsidianmd` ruleset. It rejected
0.7.4 with three errors and a list of warnings; this release answers all of them.

- [x] **Platform instead of `navigator`**: the diagnostics report no longer sniffs
  `navigator.userAgent` for the operating system. It uses `Platform.isWin`,
  `isMacOS`, `isLinux` and `isMobile`, and the Electron and Chromium versions come
  from the renderer's own `process.versions`
- [x] **`minAppVersion` raised to 1.8.0** in `manifest.json`, and the 0.7.5 entry in
  `versions.json` says so: the code calls `getLanguage()`, `Setting.setHeading()`,
  `FileManager.trashFile()` and the DOM helpers, which is the floor the reviewer
  checks every call against. `obsidian` in `devDependencies` was bumped to `^1.8.0`
  so the typings cannot be older than the declared minimum
- [x] **Settings headings through the documented pattern**: nine raw
  `createEl("h2"/"h3")` calls became `new Setting(el).setName(...).setHeading()`
- [x] **Interface language** comes from `getLanguage()`, not from
  `localStorage.getItem("language")`. `i18n.ts` stays free of Obsidian imports: the
  language is passed into `resolveLang(setting, appLanguage)`
- [x] **Deletion** goes through `app.fileManager.trashFile()`; the deprecated
  `vault.trash()` is gone, so the user's "deleted files" preference is honoured
- [x] **Timers** are `window.setTimeout` everywhere (`diagnostics.ts`, `target.ts`,
  `CameraView.ts`)
- [x] **Elements** are built with `createEl`/`createDiv`, including the canvases and
  the diagnostics video element: no `document.createElement` remains
- [x] The leftover `console.log` in the diagnostics command is gone; the report
  still goes to the note and to the console through the command's own return value
- [x] **Build provenance**: the workflow now asks for `contents: write`,
  `id-token: write` and `attestations: write`, and attests `main.js`, `styles.css`
  and `manifest.json` with `actions/attest-build-provenance@v2`, so anyone can run
  `gh attestation verify` on an asset and see the commit that produced it
- [x] The submission gate in `test/submission.test.ts` grew to cover every finding:
  id alphabet, description rules, version sync, the API floor, `navigator`,
  `localStorage`, `document.createElement`, `vault.trash` and raw heading markup.
  The gate reads code lines only, so a comment that explains why an API is avoided
  is documentation, not a violation

## 0.7.4 — the id the catalog accepts

- [x] Plugin id is `camera-link`. The validator rejected `camera-360link`: an id may contain only lowercase Latin letters and hyphens, so digits are not allowed, and the word `obsidian` is reserved. The display name stays `Camera 360Link`, the repository keeps its name
- [x] Version 0.7.4 in `manifest.json`, `package.json` and `versions.json`
- [x] README manual install points at `.obsidian/plugins/camera-link/`, and the id history is a table: `obsidian-camera-360link` up to 0.7.2, `camera-360link` in 0.7.3, `camera-link` from 0.7.4
- [x] No source file hardcodes a plugin id; the view type `camera-360link-view` and the console tags are not ids and stay, so an open panel still restores after the update
- [x] A submission gate in `test/submission.test.ts` now enforces what three releases learnt by rejection

What an id change costs: settings live in `data.json` inside the plugin folder, so the
new id starts with an empty settings file. The README explains the one-time copy. This
is the second move in two releases and the last one available: after the catalog
listing an id cannot change again without losing the settings a second time, which is
why the gate above exists — the rule is now tested, not remembered.

## 0.7.3 — community catalog submission prep

- [x] Plugin id renamed from `obsidian-camera-360link`, because the catalog forbids the word `obsidian` in an id (corrected again in 0.7.4: digits are not allowed either)
- [x] Manifest description checked against the catalog rules: English, under 250 characters, no emoji, no "This is a plugin…", final period
- [x] Command ids audited: none repeats the plugin id, which Obsidian already prefixes itself
- [x] `app.plugins` dropped: the insert debug note and the diagnostics report take the version from `Plugin.manifest`, a public field, instead of the internal plugin registry
- [x] The hardcoded `0.4.0` in the diagnostics header removed — every report used to name a build two releases old
- [x] Startup audited: with the panel closed and the folder rules off, loading the plugin only reads settings and registers the view, the commands, the block processors and two workspace events. No camera access, no network, no timers
- [x] DOM audited: every element is built through `createEl`/`setText`, no `innerHTML` anywhere
- [x] LICENSE (MIT) present, README manual install updated for the new folder

## 0.7.2 — delete modes, batch selection and folder framing

- [x] Deletion asks **how**, not only whether: "remove from note only" or "remove from note and disk"
- [x] Multi-select in the gallery: a select toggle, per-photo checkboxes and a compact action bar
- [x] Batch removal in `src/gallery-remove.ts`, with the separator cleanup applied once per write
- [x] Optional preset pack for boxes and cartridges (13 presets with real millimetre proportions), off by default
- [x] Automatic framing preset by note folder, with per-rule folder and preset, most specific folder wins
- [x] The preset selector and the frame overlay follow a folder switch immediately

## 0.7.1 — gallery polish and capture quality

- [x] The gallery callout lost its title bar, background, border and padding: only photos remain
- [x] A hover `×` on every gallery photo, with a confirmation dialog
- [x] Deleting a photo removes the embed without leaving stray separators, and trashes the file **and** its raw original
- [x] Eight framing aspects: `Original`, `16:9`, `9:16`, `4:3`, `3:4`, `3:2`, `2:3`, `1:1`
- [x] Stored preset lists migrate to the full set, and padding-era values are dropped
- [x] Global JPEG/WebP quality slider, 70–100%, default 95%, overriding the preset value
- [x] **Reset to defaults** button in the camera controls: no digital zoom, gimbal centred, focus and white balance automatic

## 0.7.0 — framing and recovery

- [x] Framing presets **crop** the capture instead of fitting it into a padded canvas
- [x] The canvas takes the size of the cropped region: `4:3` on a 3840×2160 capture saves 2880×2160, with no bars
- [x] Framing preset selector in the capture panel, under the preview, with a live frame overlay
- [x] `Fill gallery from folder files` command: re-attaches photos already on disk, in `№N` order
- [x] The insertion debug note is a setting, off by default

## 0.6.4 — the note file is the only proof

- [x] Insertion verified by reading the note **file**, never the editor buffer
- [x] An editor change is given 1.2 s to reach the file, then the file is written directly
- [x] A leaf in reading view is written as a file: its editor buffer is never saved
- [x] The debug note prints the buffer and the file lengths separately and flags a disagreement

## 0.6.3 — insertion diagnostics

- [x] Every capture that tries to reach a note records its decisions
- [x] The chosen note, the resolved heading, the plan, the applied method and the verified result are written to `Camera 360Link Insert Debug.md`
- [x] Only the latest attempt is kept, so one photo reproduces the failure

## 0.6.2 — insertion rewrite

- [x] Insertion expressed as a text transform, so line numbers are computed at write time
- [x] Minimal diff applied to the editor, keeping the cursor and the undo history
- [x] Fallback path writes the file **and** syncs the editor buffer
- [x] The result is verified against the note content before success is reported
- [x] The preferred note (from `ctx.sourcePath`) wins over the focused leaf
- [x] `src/text-diff.ts` extracted as a pure module with round-trip tests

## 0.6.1 — separator and verification patch

- [x] Insertion result verified; a no-op plan is no longer reported as success
- [x] Gallery photos separated by a bare `>` so Obsidian renders distinct paragraphs
- [x] Separator not doubled when the callout already ends with one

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

## 0.8.0 — local processing server on Ubuntu (next)

The plugin stays fully usable offline; the server is an optional accelerator that
runs on the home NAS or a small Ubuntu box on the same LAN.

### Server

- [ ] FastAPI service, Docker image, `docker compose` for a one-command start
- [ ] `GET /health` and a settings field for the base URL, with a connection test
- [ ] Token auth over plain HTTP for the LAN, so the endpoint is not open to everything
- [ ] Job queue with progress polling, so a batch of forty photos does not block the UI
- [ ] Idempotent jobs: the same file sent twice is processed once

### Photo improvement

- [ ] Auto crop to subject bounds, replacing the manual framing guess
- [ ] Background removal for a uniform canvas, with a transparent or white result
- [ ] Perspective and glare correction for shiny boxes and disc cases
- [ ] White balance and exposure normalisation across a whole shoot, so a note looks uniform
- [ ] Automatic sharpness and noise pass for the 1/1.3″ sensor at close range

### Recognition and note building

- [ ] OCR for labels, spines and barcode text (PaddleOCR or Tesseract as a baseline)
- [ ] Barcode and QR reading for disc codes such as `SLPS-00222`
- [ ] VLM recognition of the platform, edition, region and completeness
- [ ] Auto-fill of the note frontmatter fields (`платформа`, `регион`, `комплектация`, `состояние`)
- [ ] Renaming the file from the recognised title, with a dry-run preview before anything is renamed
- [ ] Perceptual hashes and duplicate search across the collection
- [ ] Everything above degrades gracefully: a missing server changes nothing in the capture path

## 0.9.0 — capture ergonomics

- [ ] Live histogram and clipping warning in the preview
- [ ] Optional overlay: custom aspect frame, safe-area markers
- [ ] Reprocess existing raws with the current framing preset
- [ ] Contact sheet for one note
- [ ] Remember the last used framing preset per folder without a rule
- [ ] Framing preset editor in the interface instead of defaults in code

## 1.0.0 — community release

- [ ] Strict TypeScript across the codebase
- [ ] Catalog listing kept in sync with every release: tag, manifest and `versions.json` identical
- [ ] The submission gate in `test/submission.test.ts` stays green, so an id, a description or a rejected API cannot drift again
