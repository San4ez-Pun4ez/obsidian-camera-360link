# Roadmap

## 0.5.0 — inline actions and gallery (current)

- [x] Rule-of-thirds grid and centre cross over the preview, toggle in the panel and in settings
- [x] Ribbon icon registered before settings are touched, so it appears on every start
- [x] `camera-actions` markdown block with **Quick Capture** and **Camera Setup** buttons
- [x] **Auto-insert capture into note** setting: photos land in the gallery instead of the strip
- [x] Configurable gallery heading, `auto` follows the interface language
- [x] Gallery body kept in a callout, so `styles.css` lays photos out as a two column grid
- [x] Full EN/RU localization of every new element
- [x] Gallery planning covered by unit tests

## 0.4.0 — interface release

- [x] Panel layout: preview pinned at the top, lower region scrolls on its own
- [x] Preview capped so it cannot push the controls off a short window
- [x] Diagnostics: virtual cameras skipped by default, toggle in settings
- [x] `renderControls` and `renderPresets` extracted into their own modules

## 0.3.5 — observability release

- [x] Diagnostics report written incrementally with a `started:` stamp and a last-step marker
- [x] `Interrupted` section if the run throws

## 0.3.4 — build fixes

- [x] Fixed the promise union typing in the timeout race
- [x] Restored the lost `deletePreset` method

## 0.3.3 — resilience release

- [x] Deadline on every camera open, busy devices skipped instead of freezing Obsidian
- [x] Per-camera progress in the diagnostics notification
- [x] Shoot command opens the panel, waits for readiness, then captures

## 0.6.0 — capture ergonomics

- [ ] Live histogram and clipping warning in the preview
- [ ] Optional overlay: custom aspect frame, safe-area markers
- [ ] Auto crop to subject bounds
- [ ] Reprocess existing raws with the current framing preset
- [ ] Contact sheet for one note
- [ ] Start-at-launch option so the panel is always ready

## 0.7.0 — remote storage

- [ ] WebDAV provider (Yandex Disk, Mail.ru, NAS) implementing the same interface
- [ ] S3-compatible provider
- [ ] Provider picker in the settings
- [ ] Background upload queue for raw originals
- [ ] Offline queue with retry, so a dropped connection never loses a capture

## 0.8.0 — optional local processing server

- [ ] FastAPI service reachable over localhost
- [ ] Background removal for a uniform canvas
- [ ] Perceptual hashes and duplicate search
- [ ] OCR for labels and barcodes
- [ ] Full functionality without the server: everything above stays optional

## 1.0.0 — community release

- [ ] Strict TypeScript across the codebase
- [ ] Framing preset editor in the interface instead of defaults in code
- [ ] Submission to the Obsidian community plugin list
