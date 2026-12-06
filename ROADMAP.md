# Roadmap

## 0.4.0 — interface release (current)

- [x] Panel layout: preview pinned at the top, lower region scrolls on its own
- [x] Preview capped so it cannot push the controls off a short window
- [x] Ribbon icon registered before any command, so it is present at startup
- [x] A failing settings load no longer prevents the ribbon and commands from registering
- [x] Diagnostics: virtual cameras skipped by default, toggle in settings (~30 s saved)
- [x] `renderControls` and `renderPresets` extracted into `ui/controls-panel.ts` and `ui/presets-panel.ts`

## 0.5.0 — inline blocks and gallery (next)

- [ ] **Embeddable block with two buttons** inside a note or template:
  - `📷 Быстрый снимок` / `📷 Quick Capture` — takes a photo immediately, without opening the side panel
  - `🎛️ Настройка камеры` / `🎛️ Camera Setup` — opens the side panel for manual adjustment
  - implemented as a code block (`camera-actions`) rendered by a `registerMarkdownCodeBlockProcessor`, so it works in templates
- [ ] Setting **"insert the photo into the note immediately"** / «сразу вставлять снимок в заметку»
  - when enabled, a capture writes the embed straight into the configured heading instead of the session strip
- [ ] Configurable gallery heading, default `## Галерея` / `## Gallery`
- [ ] Gallery output as a **two-column grid**: photos inserted in pairs plus plugin CSS so they render side by side
  - must degrade safely: a single remaining photo occupies one cell, not half the width

## 0.6.0 — capture ergonomics

- [ ] Live histogram and clipping warning in the preview
- [ ] Optional overlay: rule of thirds, centre cross, custom aspect frame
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
