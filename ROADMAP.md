# Roadmap

## 0.6.1 — insertion reliability patch (current)

- [x] Insertion result is verified: a `true` return means the note really changed
- [x] A failed write reports "saved but not inserted" instead of a false success
- [x] `camera-actions` block passes its own note path, so quick capture targets the right file
- [x] A no-op plan (photo already present) is no longer reported as success
- [x] Gallery photos are separated by a bare `>` so Obsidian renders them as distinct paragraphs
- [x] Grid CSS hardened for embeds wrapped in a paragraph

## 0.6.0 — reliability and camera power

- [x] Insertion works from the side panel: active view, `workspace.activeEditor`, last note, direct file write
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
