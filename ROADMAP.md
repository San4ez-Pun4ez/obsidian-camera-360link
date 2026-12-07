# Roadmap

## 0.8.0-dev — PTZ, encoders, burst and remote storage (in progress)

Development happens in `dev`. `main` stays on the released 0.7.9 while the catalog
review runs: only a push to `main` may create a tag, a release or a provenance
attestation, and the workflow enforces that with an explicit `if:` guard. A build
of `dev` uploads `camera-link-dev-build` to the Actions tab instead.

### Delivered in this stage

- [x] **CI split by branch**: typecheck, tests and build run on `main`, on `dev`
      and on pull requests; release, tag and attestation carry
      `if: github.ref == 'refs/heads/main' && github.event_name == 'push'`; the
      `dev` bundle is downloadable as `camera-link-dev-build`; the report push is
      skipped on pull requests, where the token is read-only
- [x] **Version `0.8.0-dev`** in `manifest.json` and `package.json`, floor stays
      1.9.0. `versions.json` keeps release versions only: a `-dev` key there would
      offer an unreleased build to users
- [x] **Gate taught about prereleases**: a suffix is allowed in the manifest and
      rejected in `versions.json`, and the workflow guards above are now tests, so
      a future edit cannot quietly re-enable releases from `dev`
- [x] **`src/capture/ptz.ts`** — pure PTZ math: a step is a share of the range the
      device reports (`1..4` and `100..400` zoom conventions both work), clamping
      never overshoots, axis inversion, and five preset slots that skip empty ones
      when cycling
- [x] **`src/capture/encoder.ts`** — the wheel/dial layer: plain wheel is zoom,
      Shift is pan, Alt is tilt, Ctrl/Meta are left to the browser; steps are
      summed per axis so a spin of a hundred events becomes one camera round trip,
      which is what keeps a UVC driver from stalling
- [x] **`src/capture/burst.ts`** — session counter and flash constants, so the
      shutter feedback is a CSS class and not an inline style
- [x] **`src/storage/storage-provider.ts`** — the interface with two
      implementations: `VaultStorageProvider` (default) and
      `WebDavStorageProvider` over `requestUrl`, with MKCOL per ancestor folder and
      a UTF-8-safe Basic header. `src/storage-provider.ts` is now a re-export, so
      the capture pipeline did not change
- [x] **`src/storage/webdav.ts`** — pure URL, auth and status helpers, tested
      without a server
- [x] **Settings**: PTZ step sizes (percent of range, clamped 1–50), axis
      inversion, wheel toggle, five preset slots, burst mode, and the storage
      choice with WebDAV URL, login, password and folder
- [x] **New tests**: `ptz`, `encoder`, `burst`, `webdav` — 40+ cases, all pure

### Still to do in 0.8.0

- [ ] **PTZ block in the capture panel**: arrow buttons, `Reset PTZ`, zoom slider,
      each rendered only when the device reports that axis
- [ ] **Wiring**: `CameraView` applies queued steps through `applyConstraints`,
      handles the wheel over the preview and flashes on capture; `main.ts`
      registers `Zoom In/Out (Step)`, `Pan Left/Right (Step)`, `Tilt Up/Down
      (Step)`, `Reset PTZ`, `Next/Previous Preset` and `Apply Preset 1..5`;
      `SettingsTab` gains the two new sections
- [ ] **Burst UI**: toggle, flash class in `styles.css`, counter in the panel
      footer
- [ ] **WebDAV in the settings**: connection test button, and the capture path
      switched to `getStorageProvider(app, settings)`

### Known limitations to document before release

- **WebDAV cannot list.** `exists()` and `listFiles()` are synchronous in the
  provider interface and a WebDAV directory read is not, so with WebDAV selected
  the collision check cannot fire and `Fill gallery from folder files` sees only
  the vault. `canList` exposes this so the UI can disable those actions instead of
  pretending they worked.
- **Credentials live in `data.json` in plain text**, because that is where
  Obsidian stores plugin settings. Acceptable for a NAS on the LAN; it has to be
  said in the README rather than left to be discovered.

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

## 0.9.0 — local processing server on Ubuntu (next after 0.8.0)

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
