# Design notes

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

`captureStill()` returns which path it used, and the saved-file notice reports it
along with the device label. A silent fallback from a full-resolution still to a video
frame is a real quality loss, and hiding it makes the loss undiagnosable.

## Deadlines, and why the app used to freeze

`getUserMedia` has no cancellation and no built-in timeout. When another application
holds a camera, Windows frequently neither grants nor rejects the request: the promise
simply never settles. Obsidian's renderer then waits forever, and the only way out is
killing the process.

Three rules now apply:

- `openStreamWithTimeout()` races the request against a 5 second timer and returns a
  discriminated `OpenOutcome`: `ok`, `busy` or `error`
- the pending request is **not abandoned on timeout**. If the device answers later, the
  stream is stopped immediately so the camera is not left locked invisibly
- on `busy` the caller skips the device entirely rather than trying the next resolution,
  which would multiply the wait

`CameraView.onOpen()` deliberately does **not** await the connection. Awaiting there
blocks `setViewState`, which blocks the workspace, which is the freeze. The panel paints
immediately and connects in the background.

Because the panel connects asynchronously, callers that need a working camera await
`waitForReady()`. The promise resolves in a `finally` around the connection attempt, so
a failure or a busy device resolves it too and the caller can show an honest message.

## Incremental diagnostics report

The report used to be written once, at the very end. A run that stalled halfway left the
**previous** report in place, so a hang was indistinguishable from "nothing happened" —
which is exactly the confusion that cost two debugging rounds.

The report is now written repeatedly:

1. the header, including `started:`, lands on disk **before** the first camera is touched
2. the device list is flushed as soon as enumeration finishes
3. every camera block is flushed immediately after it is measured
4. a `Finished` section with `finished:` replaces the trailing marker at the end

While the run is going, the file ends with a marker:

```markdown
---

_[run in progress, started 2026-12-06T18:30:00.000Z, last step: camera 3 of 8: Insta360 Link 2 Pro]_
```

So a stack of open reports answers two questions at a glance: is this report from the run
I just started (`started:`), and where did it stop (`last step:`). If the run throws, an
`Interrupted` section records the step and the error instead.

The marker format lives in `src/diagnostics-body.ts`, free of Obsidian imports, and is
covered by `test/diagnostics-body.test.ts`: finished reports carry no marker, the marker
is appended rather than mixed into content, and a step containing commas, colons brackets
still round-trips.

## Shoot command

`Camera 360Link: Take a photo` is meant to be bound to a single key, so it cannot depend
on the panel already being open. It returns the existing panel or opens one, awaits
`waitForReady()` with a deadline, then captures — or reports that the camera is busy.
Silently returning when no panel existed looked exactly like a broken command.

## Extension follows contents

`ImageCapture.takePhoto()` returns `image/png`, while the earlier code hardcoded a
`.jpg` extension. The vault ended up with PNG bytes under a JPEG name, four to five
megabytes per shot on a 4K camera.

Two rules now hold: the extension of every written file comes from `extForMime(blob.type)`,
and when the chosen image format differs from what the camera delivered, the still is
re-encoded through a canvas before writing.

`Original` (aspect 0) keeps native dimensions and skips the canvas entirely when the
incoming blob already matches the target format. The raw file deliberately keeps the
camera's own format, so `_raw/` and the processed folder can differ in extension for the
same shot.

## Virtual cameras

`isVirtualCamera()` matches label patterns: `virtual camera`, `obs`, `nvidia broadcast`,
`animaze`, `facerig`, `imaging edge`, plus the common phone-as-webcam tools. Filtering
happens in `listCameras(includeVirtual)`, so the caller decides; diagnostics always asks
for everything because its job is to describe the whole environment.

Patterns are chosen so a real device is not caught: `Insta360 Link 2 Pro` does not match,
`Insta360 Virtual Camera` does.

## Camera controls

`readControls()` maps `getCapabilities()` onto an explicit `CameraControls` shape. The
panel builds itself from that object, so a device reporting no pan and tilt gets no PTZ
group. No slider can ever be shown for a control the camera lacks.

`applyControls()` always writes through the `advanced` constraint set, which Chromium
requires for `pan`, `tilt`, `zoom`, `focusDistance` and `colorTemperature`.

Slider movement is debounced by 60 ms: dragging fires dozens of `input` events per
second, each of which would otherwise start a constraint transaction against the device.

Exposure and ISO are deliberately absent. Diagnostics on two Insta360 Link cameras
showed brightness, contrast, saturation, sharpness, colorTemperature, whiteBalanceMode,
zoom, pan, tilt, focusDistance and focusMode, but no exposureMode, exposureTime or iso,
even though the vendor application sets them. A slider that cannot work is worse than
none.

## Camera presets

Presets are keyed by device **label**, because `deviceId` changes between sessions,
after a replug and after a driver update. `buildPresetFromState()` copies only values
the track actually reports.

## Storage providers

```ts
ensureFolder(path): Promise<string>
exists(path): boolean
listBasenames(folderPath): string[]
write(path, data): Promise<string>
```

Paths are vault-style and `/`-separated, with no provider-specific handling in the
capture code. `VaultStorageProvider` is the only implementation today;
`getStorageProvider()` is the registry where a WebDAV or S3 provider would be added.
`nextIndex()` and `uniquePath()` take a provider rather than an `App`.

## Insertion

Two modes, both reducing to a single `InsertPlan` (line, character offset, text) applied
with `editor.replaceRange`.

**Cursor.** Insert at the caret.

**Anchor.** Tried in order: `findAnchorTag()` by substring (HTML comments stay invisible
in reading view), then `findSection()` comparing headings on letters and digits only.
If neither is found, fall back to the cursor with a notice.

Newline arithmetic: the block is written at the start of a line and CodeMirror keeps the
rest of that line, so a following blank line needs exactly one trailing newline, and a
following non-blank line needs two. After an anchor line the block is prefixed with two
newlines and suffixed with one only when the next line is not blank.

`planInsertion()`, `planInsertAfterLine()` and `applyPlan()` live in `src/insert-plan.ts`,
free of Obsidian imports, covered by `test/insert-plan.test.ts`.

## Naming

`{note} ({date} {time}) №{index}` by default.

- the note title makes a file traceable back to its note
- date and time inside the name means a folder sorted by name is sorted chronologically
- `{index}` guarantees uniqueness per note within the target folder
- the index is derived from files on disk, so it survives restarts, manual renames and
  sync between machines
- a collision still produces `-2` rather than an overwrite
- `[ ] # | ^` are stripped, because they break wikilinks; emoji are stripped too
- characters illegal on Windows (`<>:"/\|?*`) are replaced
- Cyrillic and CJK are preserved; only length is limited, for the 260-character path limit

### Why the default index separator is not `#`

A live run produced `Note (2026-12-06 20-05-19) -1.jpg` twice: the sanitizer replaces `#`
with `-`, so `#{index}` became `-1`, and `nextIndex()` searched for `#(\d+)`, never
matched, and returned 1 forever.

`#` cannot be preserved: it is legal on disk but breaks every wikilink embed, since
Obsidian parses `![[file#1.jpg]]` as "file, heading 1.jpg".

The default is now `№{index}`. `nextIndex()` recognizes `№N`, `#N`, `(N)` and a trailing
`-N`, and only inspects the part of the name after the note title.

### Migration, not just a new default

Changing `DEFAULT_SETTINGS` was not enough: settings load with
`Object.assign({}, DEFAULT_SETTINGS, await this.loadData())`, so a stored template always
wins. An existing installation kept the broken `#{index}`.

`migrateSettings()` runs on every load: `#{index}` and `-{index}` become `№{index}`, and
missing or malformed arrays are replaced. The repair is idempotent, and tests live in
`test/settings-migration.test.ts`.

General lesson: a template placeholder containing a character the sanitizer strips is
silently destroyed, and any change to a default needs a migration because defaults never
reach existing users.

## Folder layout

`shotFolder()` uses the parent folder of the note when grouping is enabled, `rawFolder()`
mirrors it under the raw subfolder. Nothing in the storage layer depends on frontmatter.

## Localization

`src/i18n.ts` holds two flat dictionaries and `translate(lang, key, vars)`. `resolveLang()`
handles the three-way setting: `auto` reads Obsidian's interface language from
`localStorage.language` and falls back to `navigator.language`. Every user-visible string
goes through the plugin's `t()`. The diagnostics report body stays in English: it is meant
to be pasted into an issue.

## Known constraints

- `deviceId` changes between sessions, after a replug and after driver updates; the
  persisted profile key is `label`
- constraints are `ideal`, so a device that cannot do the requested resolution still
  connects
- digital zoom is a sensor crop, so framing is done by moving the camera
- heavy per-pixel work at full resolution belongs on the local processing server
- one application per camera: the capture panel holds the device, so diagnostics skips
  it while the panel is connected
