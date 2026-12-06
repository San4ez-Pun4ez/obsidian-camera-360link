# Roadmap

## 0.2.0 — universal release (current)

- [x] Renamed to Camera 360Link, plugin id `obsidian-camera-360link`
- [x] No domain assumptions: no platform field, no collection folders
- [x] Captures folder `Camera Captures`, optional grouping by note folder
- [x] File name template with `{note} {date} {time} {index} {tag}`
- [x] Per-note index numbering derived from files on disk
- [x] Two insertion modes: cursor and anchor (tag, then heading)
- [x] Presets `Original`, `4:3`, `16:9`, `1:1`
- [x] Quick tags, empty by default, managed in settings
- [x] Full EN/RU localization with Auto detection
- [x] Bilingual README
- [x] Unit tests for section, anchor and spacing logic

## 0.3.0 — capture ergonomics

- [ ] Live histogram and clipping warning in the preview
- [ ] Optional scale overlay (rule of thirds, centre cross)
- [ ] Auto crop to subject bounds
- [ ] Reprocess existing raws with the current preset
- [ ] Contact sheet for one note
- [ ] Device control panel generated from `getCapabilities()`
- [ ] Per-camera profiles, not just a remembered label

## 0.4.0 — optional local processing server

- [ ] FastAPI service reachable over localhost
- [ ] Background removal for a uniform canvas
- [ ] Batch queue so Obsidian never blocks
- [ ] Perceptual hashes and duplicate search
- [ ] OCR for labels and barcodes
- [ ] Full functionality without the server: everything above stays optional

## 1.0.0 — community release

- [ ] Strict TypeScript across the codebase
- [ ] Preset editor in the interface instead of defaults in code
- [ ] Submission to the Obsidian community plugin list
