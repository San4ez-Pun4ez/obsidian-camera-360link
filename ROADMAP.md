# Roadmap

Newest first. Each section describes what shipped in that release; where a release
has been superseded, the section says so.

## 0.8.18 — one guard for every control inside a note (released)

Review of 0.8.17, plus the rest of the surface it left open. The hypothesis of
0.8.17 held up: the trash and the checkbox were guarded, the toggle and the bar were
not, and that is what a colleague's work laptop showed in Live Preview. What 0.8.17
did not cover was everything else rendered into a note.

### What changed

- [x] **`src/ui/pointer-guard.ts`** — the guard in one place: `guardPointer()` cancels
      `pointerdown`, `mousedown` and `click` at the element, `guardPointerWhile()` does
      the same only while a condition holds. Idempotent, so a re-render cannot stack a
      second listener
- [x] **The body of a photo card is guarded in select mode.** Clicking the picture
      itself toggles it — the README has always said so — but the card had a bare
      `click` listener, so in Live Preview only the checkbox worked. Outside select
      mode the press stays untouched: the viewer must keep opening
- [x] **The toolbar strip is guarded** as well: the empty space next to the toggle was
      a press target that reached the editor
- [x] **The `camera-actions` block buttons** (`📷 Quick Capture`, `🎛️ Camera Setup`) are
      built in `src/ui/actions-block.ts` and carry the same guard. They are rendered by
      a code block processor, so they sit inside the note exactly like the gallery
- [x] `test/gallery-dom.test.ts`: the card press is guarded only in select mode, the
      toolbar and both action buttons cancel the press, the guarded click still runs
      the handlers, and the guard is installed once per element

### What was checked and what was not

- Keyboard activation is unaffected: Enter and Space dispatch `click` with no
  `pointerdown` or `mousedown`, and the guard only cancels an event whose default
  action a button does not need — the click handler still runs
- Because `mousedown` is cancelled, a mouse click does not move focus into the
  button. That is intended (focus stays in the note), but it means a keyboard user
  reaches these controls with Tab rather than by clicking first
- The other `click` handlers in the plugin are on panel, modal and settings DOM, which
  is ordinary app DOM and not rendered inside a note, so they keep their bare
  listeners on purpose
- **Still not confirmed in a live vault.** The mechanism is testable in JSDOM only as
  "the press is cancelled and does not reach the document"; the editor itself is not
  there. What to watch is listed in the release notes

## 0.8.17 — the select toggle survives Live Preview (released)

A colleague installed the plugin on a work laptop and reported one thing that did
not work there: pressing **Select photos** did nothing, so there was nowhere to tick
a photo for deletion. Deleting a single photo with its trash button did work, and
that was the clue.

### What was wrong

`guardPointer` — cancelling `pointerdown`, `mousedown` and `click` at the control —
was attached to the per-photo trash and to the selection checkbox only. The toggle
and the two buttons of the selection bar were left with a bare `click` listener.

In Reading view that is enough. In Live Preview a rendered note is a CodeMirror
widget, and an unguarded `mousedown` puts the caret into the block, which re-renders
it — the click never reaches the button and the selection bar never appears. JSDOM
has no editor, so the suite stayed green.

### What changed

- [x] **The select toggle carries the same pointer guard** as the trash and the checkbox
- [x] **The selection bar and both of its buttons** cancel the press as well, so a
      press on the padding between them cannot reach the editor either
- [x] `test/gallery-dom.test.ts`: the guard is asserted structurally — `pointerdown`,
      `mousedown` and `click` on the toggle and on the bar are cancelled and never
      reach the document

### Honest limits

- Confirmed by tests, **not by a live vault**: the check in Live Preview on the work
  laptop has not happened yet. What to watch: pressing Select photos shows the bar
  under the grid and a checkbox in the top-left corner of every photo; ticking two
  photos enables the bulk delete and opens the confirmation dialog.
- The `camera-actions` block buttons (`📷 Quick Capture`, `🎛️ Camera Setup`) inside a
  note still listen to `click` without a pointer guard. They were not reported broken
  and are left alone here; if they ever go silent in Live Preview, the same guard is
  the fix.

## 0.8.16 — one manual camera attempt (released)

Issue #12 and the machine behind it ended the fallback ladder. The panel used to open a
camera by itself and then walk a sequence of devices; by the time anyone read the log,
the one informative request was buried under four activations that had all timed out.
The contract now is: one device, one request, thirty seconds, and only when the user asks.

### What the plugin does now

- [x] **No autostart of any kind**: loading Obsidian, loading the plugin, opening a note,
      opening the panel and picking a camera in the device list all leave the device alone
- [x] **One attempt, one camera**: the power button sends a single `safe-start` request —
      the selected `deviceId`, 1280×720 and 30 fps as `ideal`, `audio: false`
- [x] **A thirty second window** for that request, instead of the ten seconds of the old
      first rung
- [x] **The renegotiation survives**: a successful open asks the live track for the
      configured resolution through `applyConstraints`, eight seconds, and a failed
      negotiation keeps the 720p session
- [x] **No fallback of any kind**: `device-low`, `other` and `bare` are gone, and nothing
      is retried after a silence. A repeat is a new press by the user
- [x] **Cancelling works**: turning the camera off mid-request and unloading the plugin
      stop the tracks, ignore a late answer and stop a stream that still arrives
- [x] **Shooting with the camera off says so**, instead of starting a thirty second open
- [x] `SingleFlight` kept: a second press while a request is pending joins it instead of
      sending a second `getUserMedia`
- [x] **Report endpoint and queue**: `settings.bugReportUrl`, undelivered reports kept in
      `settings.reportQueue` (five at most), an automatic flush every fifteen minutes
      only while `debugMode` is on, and a manual button that drains the buffer and then
      the queue
- [x] **Environment versions in the report**: Obsidian `apiVersion`, Electron and
      Chromium through typed guards, `unavailable` when the build does not expose them
- [x] `autoStartCamera`, the attempt counter and the "media stack is wedged" sentence are
      gone from the schema and the interface

### What is not claimed

- The live acceptance on the Windows laptop that produced issue #12 has **not happened**.
  The new model measures one attempt instead of inferring from two silences; whether that
  machine answers within thirty seconds is what the next report will show.
- The queue was never exercised against a live relay from this repository. The receiving
  side is external infrastructure and nothing about its availability is verified here.
- The cause of the original timeout — the media stack, a holding application, the
  renderer build, the network — is **not** established.

## 0.8.15 — undelivered reports are not lost (released)

- [x] `src/debug/report-queue.ts`: a queue for reports the endpoint refused, five at most,
      the oldest dropped first
- [x] Both send paths — the failure hook and the settings button — keep a failed report
      instead of dropping it
- [x] A fifteen minute retry timer, silent unless it sends something, cleared in `onunload`
- [x] `settings.bugReportUrl`: an endpoint of the user's own, falling back to the built-in
      one when it is empty or not `http(s)`
- [x] "Send report" drains the queue after the buffer and reports the total

## 0.8.14 — strict TypeScript (released)

- [x] The whole `strict` family on, with no per-file exception and no cast to get around it
- [x] `@types/jsdom` added, so the JSDOM suite type checks too

## 0.8.13 — contact sheet (released)

- [x] **Make a contact sheet of this note's photos**: one numbered grid, in gallery order
- [x] The sheet never carries the note title, so the gallery tools cannot mistake it for a
      capture of the note
- [x] A photo that will not decode is skipped instead of costing the whole sheet

## 0.8.12 — re-crop from the raw original (released)

- [x] **Re-crop note photos with the current framing preset**, reading `_raw/` and writing
      each photo at its own path and in its own format
- [x] A missing raw is counted and skipped; one unreadable file never stops the rest

## 0.8.11 — a framing preset remembered per folder (released)

- [x] A manual framing choice in a folder is remembered and applied the next time a note
      there opens
- [x] A written rule still wins over the learned habit
- [x] Deleting a preset sweeps the memories that point at it

## 0.8.10 — safe start and the wedge exit (released, superseded by 0.8.16)

History. 0.8.16 replaced everything in this section with a single manual attempt.

- [x] `safe-start` at 1280×720 first, the configured resolution negotiated on the live track
- [x] A per-rung budget and up to two backup cameras
- [x] Two silent attempts in a row ended the ladder as "the media stack is wedged"
- [x] `SingleFlight`: one opening chain at a time, which 0.8.16 kept

## 0.8.9 — per-rung budgets and backup cameras (released, superseded by 0.8.16)

- [x] Every rung got its own deadline, and the first ask was a 15 s rung at the requested
      resolution
- [x] Alternative cameras were tried once the pinned one was exhausted

## 0.8.8 — the camera is held by another application (released)

- [x] `AbortError: Timeout starting video source` and `NotReadableError` are recognised as
      a claimed device rather than a slow one
- [x] That verdict got its own sentence, a retry button and one log line

## 0.8.7 — the attempt counter (released, superseded by 0.8.16)

- [x] The status line showed `Connecting… (attempt 2)` while the ladder retried. The counter
      went away with the ladder

## 0.8.6 — diagnostics and bug reports (released)

- [x] In-memory event buffer, opt-in reporting, a flood guard per failure signature
- [x] The diagnostics section and its four notices
- [x] The first attempt raised to fifteen seconds

## 0.8.5 — a note that already has the layout (released)

- [x] Pressing Template twice is harmless: only the missing half is written, and a complete
      note is reported as such instead of gaining a second gallery

## 0.8.4 — the template button (released)

- [x] **Template** in the panel action row and **Insert note template (buttons and gallery)**
      in the palette, so the layout is one click or one hotkey away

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

## 0.9.0 — local processing server and AI assistance (next, nothing implemented)

Nothing in this section exists yet. It is the agreed plan, not shipped behaviour, and
the version number is an intention rather than a schedule. The plugin stays fully usable
offline: the server is an optional accelerator on the home NAS or a small Ubuntu box on
the same LAN, and every AI feature below has to degrade to "capture works exactly as it
did before" when it is missing or refuses.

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

### AI recognition: providers behind an adapter

- [ ] Configurable vision providers instead of one hardcoded vendor: an OpenAI-compatible
      endpoint, Kimi/Moonshot, and local models through Ollama, LM Studio or the plugin's
      own server
- [ ] Further vendors through adapters. No promise of universal compatibility: a model
      that does not accept the shared prompt and schema is unsupported, and the settings
      will say so rather than half-work
- [ ] Settings: base URL, model, API key, timeout, connection test
- [ ] Secrets stay in the user's own settings file and never reach the repository, a log
      or a bug report
- [ ] One structured result for every provider: `objectType`, `platform`, `title`,
      `region`, `discCode`, `confidence`, `uncertainFields`, `suggestedNoteName`
- [ ] The answer is validated against the JSON Schema and the allowed values. A malformed
      or out-of-range reply is a failed job, never a silent guess
- [ ] The full path: capture → deterministic processing → recognition → preview →
      confirmation → note fill or rename
- [ ] On the first stage, renaming and writing happen only after the preview is confirmed.
      An automatic mode is a separate opt-in setting and comes only after live tests

### AI and the camera

- [ ] A model may only use a small, safe command set: apply a PTZ preset, centre or zoom
      inside the existing limits, judge the photo, ask for a retake
- [ ] No arbitrary `applyConstraints` from a model. Everything goes through the existing
      PTZ queue, its limits and its reset
- [ ] A missing server or a refusing model changes nothing: ordinary capture keeps working

### Deterministic photo processing

- [ ] Auto crop to subject bounds, perspective, glare, exposure, white balance, sharpness
      and noise — all deterministic
- [ ] The raw original is never modified
- [ ] No generative inpainting for catalogue photos: a cartridge is photographed, not drawn
- [ ] OCR for labels and spines, barcode and QR reading, platform, region, edition and
      completeness detection, frontmatter filling, note names, duplicate search
- [ ] Object profiles: game disc, game box, cartridge, controller, console, each with its
      own face, spine and back views

### Where the AI state lives: the collection is never replaced

The user's notes, folders and raw files stay the source of truth. The plugin does not
build a second collection hierarchy, does not move a note or a photo, and does not
duplicate note contents. Two layers hold everything else:

| Layer | Holds | Where |
|---|---|---|
| `data.json` | small settings: chosen provider and model, active rule and profile versions, pointers into the service store | the plugin folder, synced with the settings |
| Service store | bulky versioned profiles, rules and corrections, confirmed examples, the technical index | `.obsidian/plugins/camera-link/ai/`, a hidden folder the note index never sees |

Placing the store inside the plugin folder is what keeps it out of the user's note
tree: Obsidian does not index dot folders as notes, so nothing appears in search, graph
or the file explorer. The trade-off is honest and written down in DESIGN.md: the plugin
folder is not covered by Obsidian Sync, so **export is the way to move it**, and a
missing store has to be a recoverable state rather than a lost collection.

- [ ] The index holds technical records only: hashes, aliases, `confirmedByUser`,
      `updatedAt`, and references to existing `notePath` and photo paths. It never copies
      a whole note
- [ ] Base prompts and profiles may ship with the plugin; user corrections live separately
      and a plugin update never overwrites them
- [ ] Portable Markdown/JSON profiles (skills) for discs, boxes, cartridges, controllers
      and consoles; the shared prompt and the JSON Schema stay provider independent
- [ ] Switching the AI keeps the database, the rules, the corrections, the history and the
      profiles. This is a managed context, not model training, and equal quality across
      different models is not promised
- [ ] Before recognition only the relevant candidates are offered — by platform, code,
      title or hash — never the whole collection, and never the contents of other notes
- [ ] Every field records where it came from, AI or user, with the manual review history
- [ ] Export, backup and migration of the service rules and the index, with a schema version
- [ ] Local-only mode: no cloud request at all. For a cloud provider the request carries
      reduced copies while the raw stays local, and the number of images, their size and
      the likely cost are shown before anything is sent

### Evaluation before trusting any model

- [ ] A small, provider-independent set of real objects with expected results, including
      the cases where the correct answer is "not sure"
- [ ] Used to compare models and prompts without leaking personal data
- [ ] A wrong or refused recognition is a recorded outcome, never a silent guess

### Rollout

1. An assistant: recognition with a preview and an explicit confirmation.
2. Semi-automatic shooting: retake on quality, safe presets, no writes without consent.
3. Batch cataloguing: several views per object, duplicate search, a journal of corrections.

## 1.0.0 — capture ergonomics and the catalog listing

- [ ] Live histogram and clipping warning in the preview
- [x] Reprocess existing raws with the current framing preset — **0.8.12**
- [x] Contact sheet for one note — **0.8.13**
- [x] Remember the last used framing preset per folder without a rule — **0.8.11**
- [ ] Framing preset editor in the interface instead of defaults in code
- [x] Strict TypeScript across the codebase — **0.8.14**
- [ ] Catalog listing kept in sync with every release: tag, manifest and `versions.json` identical (ongoing commitment, checked on every release)
- [ ] The submission gate stays green, so an id, a description, a rejected API or an `any` cannot drift again (ongoing commitment: the gate runs in CI on every push)
