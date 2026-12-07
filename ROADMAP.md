# Roadmap

## 0.8.1 — live-camera fixes (released)

Two bugs found by testing 0.8.0 on an actual Insta360 Link, both of the kind that
only a real device and a real note template can produce.

### The photo went to the wrong gallery

A template shipped the callout already, under a heading of its own:

```markdown
## 📸 Фотография моей копии

> [!cc-gallery]

---
```

0.8.0 searched for the configured heading first, did not find `## Галерея`, and
appended a **whole new section at the end of the file** — so the note ended up with
two galleries and the photo far away from the intended one.

- [x] The search now starts with a **document-wide scan for `> [!cc-gallery]`**
      (`findGalleryCalloutInDocument`): an existing callout wins, wherever it sits,
      under any heading, empty or already holding photos
- [x] The configured heading is only consulted when the note has no callout at all,
      and even then the callout is placed into that section rather than creating a
      second heading
- [x] `## Галерея` at the end of the file is now created **only** when the document
      contains no `> [!cc-gallery]` anywhere

### The PTZ step was too coarse for the Insta360 range

The camera reports pan and tilt over ±522000. At the old 1 % floor a single encoder
click moved the gimbal by ten thousand units — far past the framing.

- [x] Step bounds are now **0.1 % … 25 %**, with the sliders moving in tenths
      (`PTZ_STEP_FRACTION = 0.1`), and `clampPtzStep` keeps one decimal instead of
      rounding to a whole percent
- [x] New defaults: **0.5 %** for pan and tilt, **2 %** for zoom, where the range is
      small enough that a half percent would be invisible
- [x] `stepSizeFor` trims the result to six decimals, because `0.1 + 0.2` is
      `0.30000000000000004` and a constraint with that tail is refused by some drivers
- [x] A stored `10` — exactly what 0.8.0 wrote as the default for all three axes —
      is upgraded to the new default for that axis. Any other stored value is a
      deliberate choice and is only clamped

### Tests

- [x] `test/gallery-existing-callout.test.ts`: the template shape end to end, that no
      `## Галерея` is appended, that the embed sits directly under the header, that a
      second photo is separated by a bare `>`, that a callout under a foreign heading
      still wins, and that the first of two callouts is the one used
- [x] `test/ptz-fraction.test.ts`: `0.1 %` and `0.5 %` on a ±522000 range, no floating
      tails, ten and a hundred accumulated clicks without drift, the new defaults and
      the migration from the 0.8.0 value

### Still open

- **WebDAV cannot list** and **credentials are stored in plain text** — both are
  documented in the README rather than fixed, because the first needs an async
  directory read that the provider interface does not have, and the second is how
  Obsidian stores any plugin setting.

## 0.8.0 — PTZ, encoders, burst and remote storage

The release branch was `dev` while `main` stayed on 0.7.9 for the catalog review;
only a push to `main` may create a tag, a release or a provenance attestation.

### Capture and controls

- [x] `src/capture/ptz.ts` — pure PTZ math: a step is a share of the range the device reports, clamping never overshoots, axis inversion, five preset slots that skip empty ones when cycling
- [x] `src/capture/encoder.ts` — plain wheel is zoom, Shift is pan, Alt is tilt; steps are summed per axis so a spin of a hundred events becomes one camera round trip
- [x] `src/capture/ptz-actions.ts` — `buildStepPatch` plus `PtzQueue`, the coalescing queue shared by the panel wheel and the palette commands
- [x] `src/ui/ptz-panel.ts` — arrow pad, **Reset PTZ**, zoom slider and five preset chips, each rendered only when the device reports that axis
- [x] `src/capture/burst.ts` — session counter and flash constants, so the shutter feedback is a CSS class and not an inline style
- [x] Eleven palette commands for a Ulanzi D200 key or a Logitech Craft Crown
- [x] Wheel over the preview with `passive: false`, so the note behind the panel never scrolls
- [x] Readout sync: a hotkey press moves the sliders in the open panel
- [x] Burst mode: every frame goes straight into the note, with a flash and a counter

### Start-up reliability

- [x] `src/capture/stream-fallback.ts` — the retry ladder `full → device → bare`, and a failure classified as permission, constraints, device, missing or timeout
- [x] Cold-start deadline raised to 10 s, and `waitForVideoReady` before a capture
- [x] The real error name reaches the user instead of one generic "not responding"

### Storage

- [x] `src/storage/storage-provider.ts` — `VaultStorageProvider` and `WebDavStorageProvider` over `requestUrl`
- [x] `src/storage/webdav.ts` — pure URL, auth and status helpers, tested without a server
- [x] `src/storage/webdav-test.ts` — one `PROPFIND` behind the connection button

### Build and review hygiene

- [x] CI split by branch, with release, tag and attestation guarded by `refs/heads/main` and a `dev` artifact for testing
- [x] The submission gate grew with the release and stayed green
- [x] The temporary `i18n-ptz.ts` merged back into `i18n.ts`
- [x] README sections for PTZ, encoders, burst and WebDAV, including both caveats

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
