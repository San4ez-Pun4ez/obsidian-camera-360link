# Roadmap

## 0.8.3 — gallery layout (released)

A screenshot of a real note with three photos in a two column grid showed two
independent bugs, and both were caused by a line that looked harmless.

### The button only appeared on the first photo

`decorateGalleryPhotos` attached its controls to

```ts
const host = img.closest(".internal-embed") ?? img.parentElement;
```

That is fine while each embed owns exactly one image. An Obsidian callout often
renders several images inside the **same paragraph**, and then every image resolved
to the same `<p>`. One `.cc-photo` class, one `position: relative`, and three
buttons appended to that one element — all at `top: 4px; right: 4px`. The pile read
as a single urn in the first photo's corner, and a click on the second or third
photo was delivered to whichever button sat on top.

- [x] **One card per photo, created by the renderer.** Each image is wrapped in its
      own `.cc-photo`, which is the element that carries `position: relative` and
      owns the trash button. A shared paragraph no longer collapses the cards.
- [x] An existing card is reused only when it holds exactly this one image, so a
      re-render neither nests cards nor duplicates buttons.
- [x] Same fix covers an embed that happens to contain several images: it is not a
      card for any of them.

### The toolbar covered the second photo

It was `position: absolute; top: -4px; right: 0` against the callout, and the
callout spans the whole grid: `right: 0` therefore landed on the top-right cell,
which in a two column grid is the second photograph.

- [x] **The toolbar is a block above the grid**, inserted before `.callout-content`,
      so it owns a row and cannot cover a photo at any column count or panel width.
- [x] The row keeps its height while the toggle is hidden, so revealing it on hover
      never shifts the grid underneath.
- [x] The action bar below the grid is confirmed to be a sibling of the grid, not a
      grid item.

### The click reached the viewer

The guard only covered `click`, but the image embed starts its own gesture on
`pointerdown`: by the time `click` fired, the viewer was already being prepared.

- [x] `pointerdown`, `mousedown` and `click` on both the trash and the checkbox are
      stopped, so a press deletes and never opens the lightbox.

### Structure

- [x] **`src/ui/gallery-render.ts`** — the DOM work, with `setIcon` and the
      translator injected, so the module imports nothing from `obsidian` and can be
      rendered in JSDOM
- [x] `src/ui/gallery-photos.ts` is now the Obsidian shell: the confirmation modal,
      the note edit and the file move

### Tests

- [x] **`test/gallery-dom.test.ts`** (JSDOM): three photos give three cards and
      three buttons, each inside its own card; three images in one paragraph still
      give three cards — the exact regression; a re-render does not stack buttons;
      the toolbar is outside the grid and outside every card, and precedes the grid;
      the action bar follows it; a click on the second photo's trash deletes the
      second photo; the click never reaches the document, so the viewer cannot open;
      select mode enables the bulk button at one photo and removes exactly the
      ticked ones
- [x] `jsdom` added as a dev dependency; that one bundle is built with
      `--packages=external`, so the rest of the suite stays dependency free

### Honest limits

- JSDOM has **no layout**, so "the toolbar does not overlap the photo" is asserted
  as structure — a sibling that precedes the grid — not as pixel geometry. That is
  the part a unit test can honestly check; the pixels need a live vault, and the
  screenshot that prompted this release.
- The trash button is revealed on `:hover` / `:focus-within` and always visible
  under `@media (hover: none)`. A hybrid device that reports a hover-capable pointer
  and is used by touch still needs the CSS media query to be right; that is a
  browser decision, not a plugin one.

## 0.8.2 — the gallery delete controls

- [x] Lucide `trash-2` on both delete buttons through `setIcon()`, with `aria-label` and `title`
- [x] The bulk label lives in its own child span, so `setIcon` is never wiped by `setText`
- [x] The action bar follows select mode, not the selection: disabled at zero instead of hidden
- [x] `@media (hover: none)` reveals the controls on touch devices
- [x] Removal still tidies the callout once per write: no doubled `>`, none under the header, none at the end

## 0.8.1 — live-camera fixes

- [x] **An existing `> [!cc-gallery]` wins over the heading**: a document-wide scan first, so a template with its own empty callout no longer gains a second `## Галерея` at the bottom
- [x] `## Галерея` is created only when the document has no gallery callout at all
- [x] **PTZ step bounds 0.1 % … 25 %**, sliders in tenths, `clampPtzStep` keeps one decimal
- [x] New defaults: 0.5 % for pan and tilt, 2 % for zoom
- [x] `stepSizeFor` trims floating noise; a stored `10` from 0.8.0 is upgraded per axis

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
