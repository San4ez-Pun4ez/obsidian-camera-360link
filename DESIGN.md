# Design notes

## Capture pipeline

```
getUserMedia (ideal 3840x2160, audio:false)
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

## Extension follows contents

`ImageCapture.takePhoto()` returns `image/png`, while the earlier code hardcoded a
`.jpg` extension. The vault ended up with PNG bytes under a JPEG name, four to five
megabytes per shot on a 4K camera.

Two rules now hold:

- the extension of every written file comes from `extForMime(blob.type)`, never from a
  constant
- when the chosen image format differs from what the camera delivered, the still is
  re-encoded through a canvas before writing

`Original` (aspect 0) keeps native dimensions and skips the canvas entirely when the
incoming blob already matches the target format, which avoids a needless generation
loss. The raw file deliberately keeps the camera's own format: the original is
preserved exactly as delivered, even if that means `_raw/` and the processed folder
contain different extensions for the same shot.

## Virtual cameras

`isVirtualCamera()` matches a list of label patterns: `virtual camera`, `obs`,
`nvidia broadcast`, `animaze`, `facerig`, `imaging edge`, plus the common phone-as-webcam
tools. Filtering happens in `listCameras(includeVirtual)`, so the caller decides; the
diagnostics command always asks for everything because its job is to describe the whole
environment.

Patterns were chosen so that a real device is not caught: `Insta360 Link 2 Pro` does not
match, while `Insta360 Virtual Camera` does.

## Camera controls

`readControls()` maps `getCapabilities()` onto an explicit `CameraControls` shape. The
panel builds itself from that object, so a device that reports no pan and tilt simply
gets no PTZ group. This is the reason no slider can ever be shown for a control the
camera does not have.

`applyControls()` always writes through the `advanced` constraint set, which is required
by Chromium for UVC controls such as `pan`, `tilt`, `zoom`, `focusDistance` and
`colorTemperature`.

Slider movement is debounced by 60 ms before `applyConstraints` is called. Dragging
fires dozens of `input` events per second, and each one would otherwise start a
constraint transaction against the device.

Exposure and ISO are deliberately absent. Diagnostics on two Insta360 Link cameras
showed `getCapabilities()` reporting brightness, contrast, saturation, sharpness,
colorTemperature, whiteBalanceMode, zoom, pan, tilt, focusDistance and focusMode, but
no exposureMode, exposureTime or iso, even though the vendor application sets them.
A slider that cannot work is worse than no slider.

Switching a mode to Manual pushes the current slider value in the same constraint set.
Without that, the device keeps whatever automatic control had settled on, and the
slider position stops describing reality.

## Camera presets

Presets are keyed by device **label**, because `deviceId` changes between sessions,
after a replug and after a driver update. `buildPresetFromState()` copies only values
the track actually reports, so a preset saved on a camera without PTZ carries no
meaningless pan and tilt fields that would fail validation elsewhere.

## Storage providers

`StorageProvider` exposes exactly what the pipeline needs:

```ts
ensureFolder(path): Promise<string>
exists(path): boolean
listBasenames(folderPath): string[]
write(path, data): Promise<string>
```

Paths are vault-style and `/`-separated, with no provider-specific handling leaking into
the capture code. `VaultStorageProvider` is the only implementation today;
`getStorageProvider()` is the registry where a WebDAV or S3 provider would be added.

`nextIndex()` and `uniquePath()` take a provider rather than an `App`, so the numbering
logic works unchanged against a remote backend.

## Insertion

Two modes, both reducing to a single `InsertPlan` (line, character offset, text) that
is applied with `editor.replaceRange`.

**Cursor.** Insert at the caret. No assumptions about note structure.

**Anchor.** Tried in order:

1. `findAnchorTag()` scans lines for the configured marker by substring. HTML comments
   are used so the marker is invisible in reading view and can live in a template.
2. `findSection()` compares headings on letters and digits only, so emoji, punctuation
   and case are ignored. It records the heading level, then walks forward until a
   heading of the same or higher level, a horizontal rule, or the end of the document.
3. If neither is found, the caller falls back to the cursor and shows a notice.

The newline arithmetic matters more than it looks. The block is written at the start of
a line, and CodeMirror replaces that line's beginning while keeping the rest:

- a blank line already follows: exactly one trailing newline, otherwise the block
  swallows the separator before the next rule or heading
- a non-blank line follows: two trailing newlines, otherwise the block sits flush
  against it
- inserting after an anchor line: the block is prefixed with two newlines so the anchor
  keeps its own paragraph, and suffixed with one only when the next line is not blank

`planInsertion()`, `planInsertAfterLine()` and `applyPlan()` live in
`src/insert-plan.ts`, free of Obsidian imports, and are covered by
`test/insert-plan.test.ts` which runs under plain `node --test`.

## Naming

`{note} ({date} {time}) №{index}` by default.

- the note title makes a file traceable back to its note
- date and time inside the name means a folder sorted by name is sorted chronologically
- `{index}` guarantees uniqueness per note within the target folder
- the index is derived from the files on disk rather than a stored counter, so it
  survives restarts, manual renames and syncing between machines
- a collision still produces `-2` rather than an overwrite
- `[ ] # | ^` are stripped, because they break wikilinks
- emoji are stripped: legal on disk, awkward in a link
- characters illegal on Windows (`<>:"/\|?*`) are replaced
- Cyrillic and CJK are preserved; only length is limited, to stay under the Windows
  260-character path limit

### Why the default index separator is not `#`

A live run produced `Note (2026-12-06 20-05-19) -1.jpg` twice in a row: the sanitizer
replaces `#` with `-`, so `#{index}` became `-1`, and `nextIndex()` — which searched for
`#(\d+)` — never matched, so the counter stayed at 1 forever.

The `#` cannot be preserved: it is legal on disk but breaks every wikilink embed, since
Obsidian parses `![[file#1.jpg]]` as "file, heading 1.jpg".

The default template now uses the numero sign, `№{index}`, which survives sanitizing and
carries no meaning inside a wikilink. `nextIndex()` recognizes `№N`, `#N`, `(N)` and a
trailing `-N`, and only inspects the part of the name after the note title, so digits
inside a title or inside a date stamp can never be mistaken for an index.

### Migration, not just a new default

Changing `DEFAULT_SETTINGS` was not enough. Settings are loaded with
`Object.assign({}, DEFAULT_SETTINGS, await this.loadData())`, so a stored template from
an older version always wins over the new default. An existing installation kept the
broken `#{index}` and kept producing `-1`.

`migrateSettings()` now runs on every load and repairs stored values that the current
code cannot honour:

- `#{index}` and `-{index}` become `№{index}`
- missing or malformed arrays are replaced, so a hand-edited `data.json` cannot crash
  the settings tab

The repair is idempotent: a template already using `№` is left alone. Tests live in
`test/settings-migration.test.ts`.

The general lesson: a template placeholder containing a character the sanitizer strips
is silently destroyed. Any future placeholder must be checked against `ILLEGAL`, and any
change to a default needs a migration, because defaults never reach existing users.

## Folder layout

`shotFolder()` uses the parent folder of the note when grouping is enabled, and
`rawFolder()` mirrors that structure under the raw subfolder. Nothing in the storage
layer depends on frontmatter, which keeps the plugin applicable to any vault.

## Localization

`src/i18n.ts` holds two flat dictionaries and a `translate(lang, key, vars)` function.
`resolveLang()` handles the three-way setting: `auto` reads Obsidian's interface
language from `localStorage.language` and falls back to `navigator.language`.

Every user-visible string goes through the plugin's `t()` helper, including commands
and settings. The diagnostics report body stays in English on purpose: it is a
technical artifact meant to be pasted into an issue.

## Known constraints

- `deviceId` changes between sessions, after a replug and after driver updates; the
  persisted profile key is `label`, with a numeric suffix for identical cameras
- constraints are `ideal`, so a device that cannot do the requested resolution still
  connects
- digital zoom is a sensor crop, so framing is done by moving the camera
- heavy per-pixel work at full resolution belongs on the local processing server, not
  the UI thread
- the capture panel holds the camera open, so diagnostics cannot probe that device
  until the panel is closed
