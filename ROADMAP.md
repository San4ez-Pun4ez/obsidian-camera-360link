# Roadmap

## 0.3.5 — observability release (current)

- [x] Diagnostics report written incrementally: header first, then each camera block
- [x] `started:` stamp at the top so a fresh run is distinguishable from a stale file
- [x] In-progress marker recording the last step reached, so a hang is visible
- [x] `Interrupted` section written if the run throws
- [x] Marker format covered by unit tests

## 0.3.4 — build fixes

- [x] Fixed the promise union typing in the timeout race
- [x] Restored the lost `deletePreset` method

## 0.3.3 — resilience release

- [x] Deadline on every camera open: a device held by another app is skipped instead of freezing Obsidian
- [x] Per-camera progress in the diagnostics notification
- [x] The capture panel no longer blocks the workspace while connecting
- [x] Shoot command opens the panel, waits for readiness, then captures

## 0.3.0 — camera control release

- [x] Saved file extension always matches the real MIME type
- [x] Image format setting: JPEG (default), WebP, PNG
- [x] Virtual camera filtering with a "show virtual cameras" toggle
- [x] Camera control panel generated from `getCapabilities()`
- [x] Camera presets bound to the device label
- [x] `StorageProvider` interface with `VaultStorageProvider`
- [x] Localization for every control, notice and setting

## 0.4.0 — capture ergonomics

- [ ] Split `CameraView` into modules: controls, presets, capture flow
- [ ] Live histogram and clipping warning in the preview
- [ ] Optional overlay: rule of thirds, centre cross, custom aspect frame
- [ ] Auto crop to subject bounds
- [ ] Reprocess existing raws with the current framing preset
- [ ] Contact sheet for one note
- [ ] Start-at-launch option so the panel is always ready

## 0.5.0 — remote storage

- [ ] WebDAV provider (Yandex Disk, Mail.ru, NAS) implementing the same interface
- [ ] S3-compatible provider
- [ ] Provider picker in the settings
- [ ] Background upload queue for raw originals
- [ ] Offline queue with retry, so a dropped connection never loses a capture

## 0.6.0 — optional local processing server

- [ ] FastAPI service reachable over localhost
- [ ] Background removal for a uniform canvas
- [ ] Perceptual hashes and duplicate search
- [ ] OCR for labels and barcodes
- [ ] Full functionality without the server: everything above stays optional

## 1.0.0 — community release

- [ ] Strict TypeScript across the codebase
- [ ] Framing preset editor in the interface instead of defaults in code
- [ ] Submission to the Obsidian community plugin list
