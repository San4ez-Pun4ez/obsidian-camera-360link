# Roadmap

## 0.8.0 — PTZ, encoders, burst and remote storage (released)

The release branch was `dev` while `main` stayed on the released 0.7.9 for the
catalog review. Only a push to `main` may create a tag, a release or a provenance
attestation, and the workflow enforces that with an explicit `if:` guard; a build of
`dev` uploads `camera-link-dev-build` to the Actions tab instead. This release is the
first one where the whole feature set was built under that split.

### Capture and controls

- [x] **`src/capture/ptz.ts`** — pure PTZ math: a step is a share of the range the
      device reports (`1..4` and `100..400` zoom conventions both work), clamping
      never overshoots, axis inversion, and five preset slots that skip empty ones
      when cycling
- [x] **`src/capture/encoder.ts`** — the wheel/dial layer: plain wheel is zoom,
      Shift is pan, Alt is tilt, Ctrl/Meta are left to the browser; steps are
      summed per axis so a spin of a hundred events becomes one camera round trip,
      which is what keeps a UVC driver from stalling
- [x] **`src/capture/ptz-actions.ts`** — `buildStepPatch` plus `PtzQueue`, the
      coalescing queue shared by the panel wheel and the palette commands
- [x] **`src/ui/ptz-panel.ts`** — arrow pad, **Reset PTZ**, zoom slider and five
      preset chips, each rendered only when the device reports that axis
- [x] **`src/capture/burst.ts`** — session counter and flash constants, so the
      shutter feedback is a CSS class and not an inline style
- [x] **Eleven palette commands** for a Ulanzi D200 key or a Logitech Craft Crown:
      `Zoom In/Out (Step)`, `Pan Left/Right (Step)`, `Tilt Up/Down (Step)`,
      `Reset PTZ`, `Next/Previous Preset`, `Apply Preset 1..5`
- [x] **Wheel over the preview**: wheel is zoom, `Shift` is pan, `Alt` is tilt,
      `passive: false` so the note behind the panel never scrolls
- [x] **Readout sync**: a hotkey press moves the sliders in the open panel
      (`applyExternalPtzPatch`), so what the camera did is what the panel shows
- [x] **Burst mode**: every frame goes straight into the note, with a `cc-flash`
      animation and a counter in the panel footer

### Start-up reliability

- [x] **`src/capture/stream-fallback.ts`** — the retry ladder `full → device →
      bare`, and a failure classified as `permission`, `constraints`, `device`,
      `missing` or `timeout`
- [x] **Cold-start deadline raised to 10 s**: a monitor-mounted office camera can
      take eight seconds to wake its sensor, and the old 5 s cut reported "device
      busy" for hardware that was neither busy nor broken
- [x] **`waitForVideoReady`**: a stream that opened is not a stream that renders,
      so the first frame is awaited before a capture can happen
- [x] **The real error name reaches the user**: `NotAllowedError` (a Windows or
      macOS privacy switch), `NotReadableError` (another app holds the device),
      `OverconstrainedError` (the driver refused the resolution) and `Timeout` each
      get their own hint instead of one generic "not responding"

### Storage

- [x] **`src/storage/storage-provider.ts`** — the interface with two
      implementations: `VaultStorageProvider` (default) and
      `WebDavStorageProvider` over `requestUrl`, with MKCOL per ancestor folder and
      a UTF-8-safe Basic header. `src/storage-provider.ts` is a re-export, so the
      capture pipeline did not change
- [x] **`src/storage/webdav.ts`** — pure URL, auth and status helpers, tested
      without a server
- [x] **`src/storage/webdav-test.ts`** — one `PROPFIND` behind the connection
      button in the settings
- [x] **Settings**: PTZ step sizes (percent of range, clamped 1–50), axis
      inversion, wheel toggle, five preset slots, burst mode, and the storage
      choice with WebDAV URL, login, password and folder

### Build and review hygiene

- [x] **CI split by branch**: typecheck, tests and build run on `main`, on `dev`
      and on pull requests; release, tag and attestation carry
      `if: github.ref == 'refs/heads/main' && github.event_name == 'push'`; the
      `dev` bundle is downloadable as `camera-link-dev-build`; the report push is
      skipped on pull requests, where the token is read-only
- [x] **The gate grew with the release**: a prerelease suffix is allowed in the
      manifest and rejected in `versions.json`, and both workflow guards are tests,
      so a future edit cannot quietly re-enable releases from `dev`
- [x] **New tests**: `ptz`, `ptz-actions`, `encoder`, `burst`, `webdav`,
      `stream-fallback` — around ninety cases, all pure and camera-free
- [x] **Dictionary merged back**: the temporary `i18n-ptz.ts` is gone, every string
      lives in `i18n.ts` again
- [x] **README**: sections for PTZ and presets, external encoders, burst and
      WebDAV, including the two honest caveats below

### Known limitations, documented in the README

- **WebDAV cannot list.** `exists()` and `listFiles()` are synchronous in the
  provider interface and a WebDAV directory read is not, so with WebDAV selected
  the collision check cannot fire and *Fill gallery from folder files* sees only
  the vault. `canList` exposes this so the UI says so instead of pretending.
- **Credentials live in `data.json` in plain text**, because that is where
  Obsidian stores plugin settings. Acceptable for a NAS on the LAN, unacceptable
  for a server on the open internet.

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
