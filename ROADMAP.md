# Roadmap

## 0.3.3 — resilience release (current)

- [x] Deadline on every camera open: a device held by another app is skipped instead of freezing Obsidian
- [x] Per-camera progress in the diagnostics notification
- [x] Report records skipped devices as `device busy, skipped`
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
