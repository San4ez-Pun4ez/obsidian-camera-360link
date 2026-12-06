# Design notes

## Capture pipeline

```
getUserMedia (ideal 3840x2160, audio:false)
   -> ImageCapture.takePhoto()            full-resolution still
      fallback: drawImage(video) -> JPEG  frame from the video stream
   -> renderToPreset()                    aspect + margins + background + JPEG quality
   -> vault.createBinary(raw)             untouched capture under _raw/
   -> vault.createBinary(final)           what the note references
   -> sharpnessScore()                    variance of Laplacian, warn if low
   -> CaptureSession.add()                thumbnail in the strip
   -> insertShots()                       written to the note on demand
```

## Presets at capture time

A set of photos is only comparable if every frame sits on the same canvas with the
same margins. Doing that in post-processing never actually happens, so it is done
during capture.

The consequence is that the untouched file must be kept. Changing a preset and
re-rendering existing photos is the reason the raw folder exists. `Original` skips the
canvas entirely: the still is stored as delivered, which avoids a needless re-encode
and keeps the best available detail.

## Insertion

Two modes, both reducing to a single `InsertPlan` (line, character offset, text) that
is applied with `editor.replaceRange`.

**Cursor.** Insert at the caret. No assumptions about the note structure.

**Anchor.** Tried in order:

1. `findAnchorTag()` scans lines for the configured marker by substring. HTML comments
   are used so the marker is invisible in reading view and can live in a template.
2. `findSection()` compares headings on letters and digits only, so emoji, punctuation
   and case are ignored. It records the heading level, then walks forward until a
   heading of the same or higher level, a horizontal rule, or the end of the document.
3. If neither is found, the caller falls back to the cursor and shows a notice.
   Guessing a location silently would be worse.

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

`{note} ({date} {time}) #{index}` by default.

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

## Camera control: what is realistic

Chromium exposes UVC controls through `track.getCapabilities()` and
`applyConstraints()`: zoom, pan, tilt, focus mode and distance, exposure mode and time,
ISO, white balance mode and temperature, brightness, contrast, saturation, sharpness.
`describeCapabilities()` already lists what the connected device reports, and a control
panel should be generated from that list rather than hardcoded, so it never claims a
control the device lacks.

Vendor features implemented as proprietary XU controls are not reachable from a browser
or Electron renderer. WebUSB does not work with UVC class devices. A native `node-usb`
module could reach them, but that means per-OS binaries plus reverse engineering, which
is out of scope for a community plugin.

## Known constraints

- `deviceId` changes between sessions, after a replug and after driver updates; the
  persisted profile key is `label`, with a numeric suffix for identical cameras
- constraints are `ideal`, so a device that cannot do the requested resolution still
  connects
- digital zoom is a sensor crop, so framing is done by moving the camera
- heavy per-pixel work at full resolution belongs on the local processing server, not
  the UI thread
