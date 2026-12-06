# Design notes

## Panel layout: why two regions

The panel is a `flex` column on the full height of the tab, split into two children:

```
.cc-root    display:flex; flex-direction:column; height:100%; overflow:hidden
  .cc-top     flex: 0 0 auto        header, status, live preview
  .cc-scroll  flex: 1 1 auto; min-height: 0; overflow-y: auto
```

`min-height: 0` on the scrolling child is the part that actually makes this work: a flex
item defaults to `min-height: auto`, which refuses to shrink below its content, so
`overflow-y` would never engage and the whole panel would scroll instead — which is
exactly what used to happen. With it, the preview stays pinned while the gimbal sliders
scroll beneath it.

The preview is additionally capped at `34vh`. Without a cap, a tall 4K frame pushes the
controls off the bottom of a short window, which reintroduces the original complaint in
a different form.

## Ribbon registration order

`addRibbonIcon` used to be called after `await this.loadSettings()`. If settings loading
threw — a malformed `data.json`, a permission error, anything — the remainder of
`onload` never ran, so no ribbon icon and no commands were registered. The plugin looked
"installed but dead" until a command was invoked through the palette, which incidentally
re-ran the plugin load.

Now the settings load is wrapped in `try/catch` with a defaults fallback, and both the
view and the ribbon icon are registered immediately afterwards, before any command. A
settings failure degrades to "works with defaults" instead of "does not appear".

## UI module split

`CameraView` used to own the stream, the DOM layout, the slider wiring and the preset
list. Both panels now live in their own modules:

- `ui/controls-panel.ts` — the collapsible block, built from `getCapabilities()`
- `ui/presets-panel.ts` — the saved camera states for the current device

The view keeps what belongs to the view: the stream, the debounce before
`applyConstraints`, the readiness promise and the capture flow. The panels receive a
`t()` function and callbacks, so they stay free of the plugin instance.

This split was also a defect-prevention measure: a full rewrite of `CameraView` earlier
silently dropped the `deletePreset` method, leaving a dead button that only `tsc` caught.

## Capture pipeline

```
getUserMedia, raced against a 5 s deadline
   -> captureStill()                      { blob, source: "still" | "frame" }
      still:  ImageCapture.takePhoto()    full-resolution image
      frame:  drawImage(video) -> JPEG    fallback when takePhoto refuses
   -> renderToPreset(blob, preset, fmt)   resize/margins + encode to the chosen format
   -> storageProvider.write(raw)          untouched capture under _raw/
   -> storageProvider.write(final)        what the note references
   -> sharpnessScore()                    variance of Laplacian, warn if low
   -> CaptureSession.add()                thumbnail in the strip
   -> insertShots()                       written to the note on demand
```

`captureStill()` returns which path it used, and the saved-file notice reports it along
with the device label. A silent fallback from a full-resolution still to a video frame is
a real quality loss, and hiding it makes the loss undiagnosable.

## Deadlines, and why the app used to freeze

`getUserMedia` has no cancellation and no built-in timeout. When another application
holds a camera, Windows frequently neither grants nor rejects the request: the promise
simply never settles. Obsidian's renderer then waits forever.

- `openStreamWithTimeout()` races the request against a 5 second timer and returns a
  discriminated `OpenOutcome`: `ok`, `busy` or `error`
- the pending request is **not abandoned on timeout**: if the device answers later, the
  stream is stopped immediately so the camera is not left locked invisibly
- on `busy` the caller skips the device entirely rather than trying the next resolution

`CameraView.onOpen()` deliberately does **not** await the connection. Awaiting there
blocks `setViewState`, which blocks the workspace, which is the freeze. Callers that need
a working camera await `waitForReady()`, resolved in a `finally` around the connection.

## Incremental diagnostics report

The report used to be written once, at the end. A run that stalled halfway left the
previous report in place, so a hang was indistinguishable from "nothing happened".

Now the header lands on disk before the first camera is touched, the device list is
flushed after enumeration, and every camera block is flushed as soon as it is measured.
While the run is going, the file ends with a marker carrying `started:` and the last step
reached; a `Finished` section replaces it at the end, and an `Interrupted` section records
the step if the run throws.

The marker format lives in `src/diagnostics-body.ts`, free of Obsidian imports, covered by
`test/diagnostics-body.test.ts`.

## Diagnostics scope

Virtual cameras are skipped by default. A desktop with OBS, NVIDIA Broadcast, Animaze,
FaceRig, a vendor virtual camera and a phone-as-webcam driver has six extra devices, each
costing seconds; measuring them roughly doubles the run and almost never matters for
capture. `settings.diagnosticsIncludeVirtual` brings them back, and the report always
lists every enumerated device with a note about which ones were not probed, so nothing
disappears silently.

## Extension follows contents

`ImageCapture.takePhoto()` returns `image/png`, while the earlier code hardcoded a
`.jpg` extension. Two rules now hold: the extension of every written file comes from
`extForMime(blob.type)`, and when the chosen image format differs from what the camera
delivered, the still is re-encoded through a canvas first.

`Original` (aspect 0) keeps native dimensions and skips the canvas entirely when the
incoming blob already matches the target format. The raw file deliberately keeps the
camera's own format.

## Virtual cameras in the picker

`isVirtualCamera()` matches label patterns: `virtual camera`, `obs`, `nvidia broadcast`,
`animaze`, `facerig`, `imaging edge`, plus the common phone-as-webcam tools. Filtering
happens in `listCameras(includeVirtual)`, so the caller decides. Patterns are chosen so a
real device is not caught: `Insta360 Link 2 Pro` does not match, `Insta360 Virtual Camera`
does.

## Camera controls

`readControls()` maps `getCapabilities()` onto an explicit `CameraControls` shape, and the
panel builds itself from that object. No slider can ever be shown for a control the camera
lacks.

`applyControls()` writes through the `advanced` constraint set, which Chromium requires
for `pan`, `tilt`, `zoom`, `focusDistance` and `colorTemperature`. Slider movement is
debounced by 60 ms: dragging fires dozens of `input` events per second, each of which
would otherwise start a constraint transaction against the device.

Exposure and ISO are deliberately absent. Diagnostics on two Insta360 Link cameras showed
brightness, contrast, saturation, sharpness, colorTemperature, whiteBalanceMode, zoom,
pan, tilt, focusDistance and focusMode, but no exposureMode, exposureTime or iso, even
though the vendor application sets them.

Switching a mode to Manual pushes the current slider value in the same constraint set,
otherwise the device keeps whatever automatic control had settled on.

## Camera presets

Presets are keyed by device **label**, because `deviceId` changes between sessions, after
a replug and after a driver update. `buildPresetFromState()` copies only values the track
actually reports.

## Storage providers

```ts
ensureFolder(path): Promise<string>
exists(path): boolean
listBasenames(folderPath): string[]
write(path, data): Promise<string>
```

Paths are vault-style and `/`-separated. `VaultStorageProvider` is the only implementation
today; `getStorageProvider()` is the registry where a WebDAV or S3 provider would be
added. `nextIndex()` and `uniquePath()` take a provider rather than an `App`.

## Insertion

Two modes, both reducing to a single `InsertPlan` (line, character offset, text) applied
with `editor.replaceRange`.

**Cursor.** Insert at the caret.

**Anchor.** Tried in order: `findAnchorTag()` by substring (HTML comments stay invisible
in reading view), then `findSection()` comparing headings on letters and digits only.

Newline arithmetic: the block is written at the start of a line and CodeMirror keeps the
rest of that line, so a following blank line needs exactly one trailing newline, and a
following non-blank line needs two. After an anchor line the block is prefixed with two
newlines and suffixed with one only when the next line is not blank.

## Naming

`{note} ({date} {time}) №{index}` by default.

- the note title makes a file traceable back to its note
- date and time inside the name means a folder sorted by name is sorted chronologically
- `{index}` guarantees uniqueness per note within the target folder
- the index is derived from files on disk, so it survives restarts and manual renames
- a collision still produces `-2` rather than an overwrite
- `[ ] # | ^` are stripped, because they break wikilinks; emoji are stripped too
- characters illegal on Windows (`<>:"/\|?*`) are replaced

### Why the default index separator is not `#`

A live run produced `Note (2026-12-06 20-05-19) -1.jpg` twice: the sanitizer replaces `#`
with `-`, so `#{index}` became `-1`, and `nextIndex()` searched for `#(\d+)`, never
matched, and returned 1 forever.

`#` cannot be preserved: it is legal on disk but breaks every wikilink embed, since
Obsidian parses `![[file#1.jpg]]` as "file, heading 1.jpg".

### Migration, not just a new default

Changing `DEFAULT_SETTINGS` was not enough: settings load with
`Object.assign({}, DEFAULT_SETTINGS, await this.loadData())`, so a stored template always
wins. `migrateSettings()` now repairs `#{index}` and `-{index}` to `№{index}` on every
load, and coerces booleans added in later versions so a hand-edited `data.json` cannot
leave them `undefined` or as strings.

General lesson: a template placeholder containing a character the sanitizer strips is
silently destroyed, and any change to a default needs a migration because defaults never
reach existing users.

## Localization

`src/i18n.ts` holds two flat dictionaries and `translate(lang, key, vars)`. `resolveLang()`
handles the three-way setting: `auto` reads Obsidian's interface language from
`localStorage.language` and falls back to `navigator.language`. Every user-visible string
goes through the plugin's `t()`. The diagnostics report body stays in English.

## Known constraints

- `deviceId` changes between sessions, after a replug and after driver updates; the
  persisted profile key is `label`
- constraints are `ideal`, so a device that cannot do the requested resolution still
  connects
- digital zoom is a sensor crop, so framing is done by moving the camera
- one application per camera: the capture panel holds the device, so diagnostics skips it
  while the panel is connected
