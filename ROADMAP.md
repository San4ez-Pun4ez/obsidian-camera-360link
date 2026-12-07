# Roadmap

## 0.7.6 — the last of the reviewer's findings (current)

The 0.7.5 report still named three errors. Two of them were already answered in
0.7.5 source, but the file the reviewer reads still contained the offending call,
and one rule had never been addressed at all. This release makes the source
unambiguous and adds a gate for each rule.

- [x] **`src/diagnostics.ts` contains no `navigator` at all**, not even in a
  comment: the constraint list moved to `src/capture/media.ts`, the operating
  system comes from `Platform`. The report is a text artifact read by the review,
  so the safest form is the one where the word never appears
- [x] **Settings headings** stay on `new Setting(el).setName(...).setHeading()`; the
  gate checks the settings tab for `createEl("h2")`-style markup on code lines and
  requires `.setHeading()` to be present, so a regression cannot pass CI silently
- [x] **`obsidianmd/no-static-styles-assignment`** fixed everywhere: the framing
  rectangle, the zoom bar and the gallery action bar write their runtime style
  through `setCssStyles()` instead of assigning `.style.left = …` by hand. Static
  appearance stays in `styles.css` (`.cc-frame.is-on`, the default `display: none`
  on both bars)
- [x] `setCssStyles()` is a documented `HTMLElement` helper, so `minAppVersion`
  stays at 1.8.0 — the same floor as `getLanguage()` and `Setting.setHeading()`
- [x] The submission gate grew two tests: any `.style.<prop> = …` assignment and any
  `createEl("h1"–"h6")` or `setAttr("style", …)` in `src/` now fails CI
- [x] Version 0.7.6 in `manifest.json`, `package.json` and `versions.json`
- [ ] Application itself filed on community.obsidian.md

On ordering: the release is produced by the workflow, not by hand. A push to `main`
runs typecheck, tests and the production build, and only then does the workflow read
the version from `manifest.json`, tag it and attach `main.js`, `manifest.json` and
`styles.css` to the release, with build provenance attested. The tag therefore
cannot point at a commit that did not pass the gate — which is exactly what an
out-of-order `git tag` would risk.

## 0.7.5 — the reviewer's first pass

- [x] **Platform instead of `navigator`** for the operating system in the diagnostics report; Electron and Chromium versions come from the renderer's own `process.versions`
- [x] **`minAppVersion` raised to 1.8.0** in `manifest.json`, and the `versions.json` entry says so
- [x] **Settings headings through `Setting.setHeading()`** instead of nine raw `createEl("h2"/"h3")` calls
- [x] **Interface language** from `getLanguage()`, not from `localStorage`
- [x] **Deletion** through `app.fileManager.trashFile()`; the deprecated `vault.trash()` is gone
- [x] **Timers** are `window.setTimeout` everywhere
- [x] **Elements** are built with `createEl`/`createDiv`, including canvases and the diagnostics video element
- [x] The leftover `console.log` in the diagnostics command is gone
- [x] **Build provenance**: `contents: write`, `id-token: write`, `attestations: write`, and `actions/attest-build-provenance@v2` over `main.js`, `styles.css` and `manifest.json`

## 0.7.4 — the id the catalog accepts

- [x] Plugin id is `camera-link`. An id may contain only lowercase Latin letters and hyphens: digits are not allowed and `obsidian` is reserved. The display name stays `Camera 360Link`, the repository keeps its name
- [x] Version 0.7.4 in `manifest.json`, `package.json` and `versions.json`
- [x] README manual install points at `.obsidian/plugins/camera-link/`, with the id history as a table
- [x] No source file hardcodes a plugin id
- [x] A submission gate in `test/submission.test.ts` enforces what the releases learnt by rejection

## 0.7.3 — community catalog submission prep

- [x] Plugin id renamed from `obsidian-camera-360link`, because the catalog forbids the word `obsidian` in an id
- [x] Manifest description checked against the catalog rules: English, under 250 characters, no emoji, no "This is a plugin…", final period
- [x] Command ids audited: none repeats the plugin id, which Obsidian already prefixes itself
- [x] `app.plugins` dropped: the insert debug note and the diagnostics report take the version from `Plugin.manifest`
- [x] The hardcoded `0.4.0` in the diagnostics header removed
- [x] Startup audited: no camera access, no network, no timers while the panel is closed
- [x] LICENSE (MIT) present, README manual install updated

## 0.7.2 — delete modes, batch selection and folder framing

- [x] Deletion asks **how**, not only whether: "remove from note only" or "remove from note and disk"
- [x] Multi-select in the gallery: a select toggle, per-photo checkboxes and a compact action bar
- [x] Batch removal in `src/gallery-remove.ts`, with the separator cleanup applied once per write
- [x] Optional preset pack for boxes and cartridges (13 presets with real millimetre proportions), off by default
- [x] Automatic framing preset by note folder, most specific folder wins
- [x] The preset selector and the frame overlay follow a folder switch immediately

## 0.7.1 — gallery polish and capture quality

- [x] The gallery callout lost its title bar, background, border and padding: only photos remain
- [x] A hover `×` on every gallery photo, with a confirmation dialog
- [x] Eight framing aspects, with the separator cleanup after a removal
- [x] Global JPEG/WebP quality slider, 70–100%, default 95%
- [x] **Reset to defaults** button in the camera controls

## 0.7.0 — framing and recovery

- [x] Framing presets **crop** the capture instead of fitting it into a padded canvas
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
- [x] Fallback path writes the file **and** syncs the editor buffer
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

## 0.8.0 — local processing server on Ubuntu (next)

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
