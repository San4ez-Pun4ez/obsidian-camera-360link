# Roadmap

## 0.7.7 — the API floor (current)

The 0.7.6 report left a single error, and it was not about a rejected practice but
about the declared minimum: `src/main.ts` calls an API that is newer than
`minAppVersion: 1.8.0`, so a user on 1.8.0 would install a plugin that throws.

- [x] **`getLanguage()` is the offender**, both at `:45` in `onload` and at `:394` in
  `saveSettings`. It resolves the interface language for auto mode, replacing the
  `localStorage` read that an earlier review rejected. The typings carry no `@since`
  for it, and it is newer than 1.8.0 by the reviewer's own mapping
- [x] **`minAppVersion` raised to 1.9.0**, the first stable release that certainly
  ships `getLanguage()`. Erring upward is the safe direction: an over-declared floor
  costs a few users on 1.8.x, an under-declared one ships a crash
- [x] The `versions.json` entry for 0.7.7 says 1.9.0; older releases keep their own
  floors, so a 1.8.0 user is offered 0.7.6 by the catalog and not a broken 0.7.7
- [x] `obsidian` in `devDependencies` moved to `^1.9.0`, so the typings can never be
  older than the declared minimum
- [x] The submission gate now pins the floor and lists every version-sensitive API
  (`getLanguage`, `setHeading`, `setCssStyles`, `trashFile`), so introducing a newer
  call without moving `minAppVersion` fails CI instead of the review

What is left after this: nothing on the reviewer's list. The remaining risk is a
silent one — a new API added in a future release without a matching floor bump —
and that is what the gate above exists for.

## 0.7.6 — the last of the reviewer's findings

- [x] **`src/diagnostics.ts` contains no `navigator` at all**: the constraint list moved to `src/capture/media.ts`, the operating system comes from `Platform`
- [x] **Settings headings** stay on `new Setting(el).setName(...).setHeading()`, checked on code lines by the gate
- [x] **`obsidianmd/no-static-styles-assignment`** fixed everywhere: the framing rectangle, the zoom bar and the gallery action bar use `setCssStyles()`, static appearance stays in `styles.css`
- [x] The submission gate grew tests for direct style assignment, raw heading markup and `setAttr("style", …)`
- [x] Version 0.7.6 in `manifest.json`, `package.json` and `versions.json`

## 0.7.5 — the reviewer's first pass

- [x] **Platform instead of `navigator`** for the operating system; Electron and Chromium versions from `process.versions`
- [x] **`minAppVersion` raised to 1.8.0** in `manifest.json` and `versions.json`
- [x] **Settings headings through `Setting.setHeading()`**
- [x] **Interface language** from `getLanguage()`, not from `localStorage`
- [x] **Deletion** through `app.fileManager.trashFile()`
- [x] **Timers** are `window.setTimeout` everywhere
- [x] **Elements** through `createEl`/`createDiv`, including canvases and the diagnostics video
- [x] The leftover `console.log` in the diagnostics command is gone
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
