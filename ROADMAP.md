# Roadmap

## 0.3.0 — camera control release (current)

- [x] Saved file extension always matches the real MIME type
- [x] Image format setting: JPEG (default), WebP, PNG
- [x] Virtual camera filtering with a "show virtual cameras" toggle
- [x] Camera control panel generated from `getCapabilities()`: pan, tilt, zoom, focus, white balance, brightness, contrast
- [x] Camera presets bound to the device label, saving PTZ, focus and white balance
- [x] `StorageProvider` interface with `VaultStorageProvider`
- [x] Localization for every new control, notice and setting
- [x] Bilingual README updated
- [x] CI report header renamed to `obsidian-camera-360link`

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
