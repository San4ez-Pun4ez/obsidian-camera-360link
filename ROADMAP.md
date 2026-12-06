# Roadmap

## 0.6.0 — reliability and camera power (current)

- [x] Insertion works from the side panel: target resolved via active view, `workspace.activeEditor`, the last note and a direct file write
- [x] Camera on/off button in the panel header, releasing the device when idle
- [x] Autostart on panel open (toggle)
- [x] Autostart for notes inside a configurable folder list, nested subfolders included
- [x] Automatic stop when leaving those folders
- [x] Quick zoom `−` / `+` with the current value over the preview
- [x] Ribbon icon registered before anything that can fail
- [x] Folder matching covered by unit tests

## 0.5.0 — inline actions and gallery

- [x] Rule-of-thirds grid and centre cross, toggle in the panel and in settings
- [x] `camera-actions` markdown block with **Quick Capture** and **Camera Setup**
- [x] Auto-insert capture into note, configurable gallery heading
- [x] Gallery body kept in a callout, laid out as a two column grid

## 0.4.0 — interface release

- [x] Panel layout: preview pinned at the top, lower region scrolls on its own
- [x] Diagnostics: virtual cameras skipped by default
- [x] Controls and presets extracted into their own modules

## 0.3.5 — observability release

- [x] Diagnostics report written incrementally with a `started:` stamp and a last-step marker

## 0.3.3 — resilience release

- [x] Deadline on every camera open, busy devices skipped instead of freezing Obsidian
- [x] Per-camera progress in the diagnostics notification

## 0.7.0 — capture ergonomics

- [ ] Live histogram and clipping warning in the preview
- [ ] Optional overlay: custom aspect frame, safe-area markers
- [ ] Auto crop to subject bounds
- [ ] Reprocess existing raws with the current framing preset
- [ ] Contact sheet for one note
- [ ] Remember the last used framing preset per folder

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
- [ ] Framing preset editor in the interface instead of defaults in code
- [ ] Submission to the Obsidian community plugin list
