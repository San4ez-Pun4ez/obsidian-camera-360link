# Roadmap

## 0.8.2 — the gallery delete controls (released)

The delete affordances were the weakest part of the gallery: a glyph instead of an
icon, reachable only with a mouse, and a bulk button that was already gone by the
time you looked for it.

### What was actually wrong

| Symptom | Cause |
|---|---|
| No delete button on a tablet or a touchscreen laptop | `.cc-photo-remove` was `opacity: 0` and revealed only by `:hover` / `:focus-visible`, and a touch pointer never fires `:hover` |
| Per-photo control looked like a stray character | it carried the text `×`, not an icon |
| The bulk button seemed to disappear | the action bar was `display: none` until at least one photo was ticked, so the control vanished exactly when the user was looking for it |
| An icon would have vanished on re-render | `syncGalleryUi` called `setText()` on the button itself, which replaces its children — SVG included |

That last one is the trap worth naming: `setText` on the button would have thrown
away the icon on the very next markdown re-render, which is what a disappearing
button looks like.

### Fixed

- [x] **`src/ui/gallery-controls.ts`** — the buttons as a testable model: which
      icon, which accessible name, and whether the button is enabled, decided in a
      pure module instead of inside the renderer
- [x] **Lucide `trash-2` on both buttons** through `setIcon()`, with `aria-label`
      and `title`: the per-photo control is icon-only over a photograph, so its
      accessible name is the only description it has
- [x] **The bulk label lives in its own child span**, so `setIcon` is never wiped
      and the count stays visible after every re-render
- [x] **The action bar follows select mode, not the selection**: it stays put with
      the button disabled at zero, and the button carries the count in its label
- [x] **`@media (hover: none)`** reveals both the toolbar and the per-photo button
      on devices without a hover pointer, plus `:focus-within` for keyboards
- [x] Icons are sized through `.cc-photo-remove svg` and
      `.cc-gallery-selection-delete svg`, not with an inline style
- [x] Removal still goes through `removePhotosFromNote`, which tidies the callout
      once per write: no doubled `>`, none under the header, none at the end

### Tests

- [x] `test/gallery-controls.test.ts`: the model for both modes, the disabled
      state at zero, the count reaching the label, and source-level assertions that
      `setIcon` is called for both buttons, that no `×` glyph is left, and that
      `setText` is never called on the icon host
- [x] Removal from the real template shape: an empty callout in the middle of the
      note followed by `---`, two photos inserted, both then deleted — the callout
      keeps its header, no bare `>` survives, and the rest of the note is untouched

## 0.8.1 — live-camera fixes

Two bugs found by testing 0.8.0 on an actual Insta360 Link.

- [x] **An existing `> [!cc-gallery]` wins over the heading**: the search starts with a document-wide scan, so a template with its own empty callout no longer gains a second `## Галерея` at the bottom of the file
- [x] `## Галерея` is created only when the document has no gallery callout at all
- [x] **PTZ step bounds 0.1 % … 25 %**, sliders in tenths, `clampPtzStep` keeps one decimal
- [x] New defaults: 0.5 % for pan and tilt, 2 % for zoom
- [x] `stepSizeFor` trims floating noise, because 1 % of ±522000 is ten thousand units and 0.1 % has to be exact
- [x] A stored `10` — the 0.8.0 default — is upgraded to the new default per axis; any other value is only clamped

## 0.8.0 — PTZ, encoders, burst and remote storage

- [x] `src/capture/ptz.ts`, `encoder.ts`, `ptz-actions.ts`, `burst.ts` — the PTZ math, the coalescing queue and the burst counter, all pure
- [x] `src/ui/ptz-panel.ts` — arrow pad, **Reset PTZ**, zoom slider, five preset chips, each only for the axes the device reports
- [x] Eleven palette commands for a Ulanzi D200 key or a Logitech Craft Crown
- [x] Wheel over the preview: zoom, `Shift` pan, `Alt` tilt, `passive: false`
- [x] Burst mode with a `cc-flash` animation and a frame counter
- [x] `src/capture/stream-fallback.ts` — the `full → device → bare` ladder, failures classified as permission, constraints, device, missing or timeout
- [x] Cold-start deadline raised to 10 s, `waitForVideoReady` before a capture, the real error name in the notice
- [x] `src/storage/storage-provider.ts` and `src/storage/webdav.ts` — vault and WebDAV destinations, the latter over `requestUrl`
- [x] CI split by branch, release and attestation guarded by `refs/heads/main`
- [x] README sections for PTZ, encoders, burst and WebDAV, with both caveats

## 0.7.9 — the last three warnings

- [x] `settings.ts`: the stored value is narrowed through `Object.assign`, no assertion
- [x] `target.ts`: `getMode()` is called through the view, so no method loses its `this`
- [x] `CameraView`: the zoom readout uses `createSpan`, the strip image is built whole by `createEl`

## 0.7.8 — zero errors, warnings cleaned

- [x] `any` gone from `src/`: `CameraState`, a local `ImageCapture` declaration, and `asRecord` / `numberIn` / `stringIn` guards
- [x] `setDynamicTooltip()` removed, the tag delete handler made synchronous
- [x] `catch {` where the binding was unused; `naming.ts` control characters by code point
- [x] `builtin-modules` dropped in favour of `node:module`

## 0.7.7 — the API floor

- [x] `getLanguage()` is newer than 1.8.0, so `minAppVersion` moved to 1.9.0
- [x] `versions.json` says 1.9.0 for 0.7.7; older releases keep their own floors

## 0.7.6 — the last of the reviewer's findings

- [x] No `navigator` in the diagnostics report: the constraint list moved to `capture/media.ts`
- [x] Settings headings through `Setting.setHeading()`
- [x] `no-static-styles-assignment`: `setCssStyles()` for runtime geometry, `styles.css` for everything static

## 0.7.5 — the reviewer's first pass

- [x] Platform instead of `navigator`, `minAppVersion` 1.8.0, headings through `setHeading()`
- [x] Language from `getLanguage()`, deletion through `fileManager.trashFile()`
- [x] Timers through `window.setTimeout`, elements through `createEl`
- [x] Build provenance attestation over the three release assets

## 0.7.4 — the id the catalog accepts

- [x] Plugin id is `camera-link`: lowercase letters and hyphens only
- [x] README manual install points at `.obsidian/plugins/camera-link/`
- [x] A submission gate enforces what the releases learnt by rejection

## 0.7.3 — submission prep

- [x] Id renamed away from the reserved word, description checked, command ids audited
- [x] `app.plugins` dropped, startup audited, LICENSE present

## 0.7.2 — delete modes, batch selection and folder framing

- [x] Deletion asks **how**: note only, or note and disk
- [x] Multi-select with a compact action bar
- [x] Optional preset pack for boxes and cartridges
- [x] Automatic framing preset by note folder

## 0.7.1 — gallery polish and capture quality

- [x] Gallery callout chrome removed, hover `×`, eight aspects
- [x] Global quality slider, **Reset to defaults** button

## 0.7.0 — framing and recovery

- [x] Framing presets crop instead of padding
- [x] Preset selector and live frame overlay in the panel
- [x] `Fill gallery from folder files`, insertion debug note as a setting

## 0.6.x — insertion that survives the side panel

- [x] Insertion as a text transform with a minimal diff, verified against the file
- [x] Diagnostics report written incrementally
- [x] Separator handling for the gallery callout

## 0.5.0 — inline actions and gallery

- [x] Grid and centre cross, `camera-actions` block, auto-insert

## 0.4.0 — interface release

- [x] Preview pinned at the top, diagnostics skipping virtual cameras

## 0.3.5 — observability release

- [x] Incremental diagnostics report with a last-step marker

## 0.9.0 — local processing server on Ubuntu (next)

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

## 1.0.0 — capture ergonomics and the catalog listing

- [ ] Live histogram and clipping warning in the preview
- [ ] Reprocess existing raws with the current framing preset
- [ ] Contact sheet for one note
- [ ] Remember the last used framing preset per folder without a rule
- [ ] Framing preset editor in the interface instead of defaults in code
- [ ] Strict TypeScript across the codebase
- [ ] Catalog listing kept in sync with every release: tag, manifest and `versions.json` identical
- [ ] The submission gate stays green, so an id, a description, a rejected API or an `any` cannot drift again
