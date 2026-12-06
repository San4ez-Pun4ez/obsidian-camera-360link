# Roadmap

## 0.7.0 — framing and recovery (current)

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
- [x] The report format is a pure module with tests, not console output

## 0.6.2 — insertion rewrite

- [x] Insertion expressed as a text transform, so line numbers are computed at write time
- [x] Minimal diff applied to the editor, keeping the cursor and the undo history
- [x] Fallback path writes the file **and** syncs the editor buffer, so stale content cannot overwrite it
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

## 0.7.1 — capture ergonomics

- [ ] Live histogram and clipping warning in the preview
- [ ] Optional overlay: custom aspect frame, safe-area markers
- [ ] Auto crop to subject bounds
- [ ] Reprocess existing raws with the current framing preset
- [ ] Contact sheet for one note
- [ ] Remember the last used framing preset per folder
- [ ] Framing preset editor in the interface instead of defaults in code

## 0.8.0 — remote storage

- [ ] WebDAV provider (Yandex Disk, Mail.ru, NAS) implementing the same interface
- [ ] S3-compatible provider
- [ ] Provider picker in the settings
- [ ] Background upload queue for raw originals
- [ ] Offline queue with retry, so a dropped connection never loses a capture

## 0.9.0 — optional local processing server

- [ ] FastAPI service reachable over localhost
- [ ] Background removal for a uniform canvas
- [ ] Perceptual hashes and duplicate search
- [ ] OCR for labels and barcodes
- [ ] Full functionality without the server: everything above stays optional

## 1.0.0 — community release

- [ ] Strict TypeScript across the codebase
- [ ] Submission to the Obsidian community plugin list
