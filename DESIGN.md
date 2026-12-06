# Design notes

## Capture pipeline

```
getUserMedia (3840x2160 ideal, audio:false)
   -> ImageCapture.takePhoto()            full-resolution still
      fallback: drawImage(video) -> JPEG  frame from the 4K stream
   -> renderToPreset()                    aspect + margins + background + JPEG quality
   -> vault.createBinary(raw)             untouched capture in _raw/
   -> vault.createBinary(final)           what the note references
   -> sharpnessScore()                    variance of Laplacian, warn if low
   -> CaptureSession.add()                thumbnail in the strip
   -> insertShots()                       appended to the photo section on demand
```

## Why presets are applied at capture time

A catalogue is only useful if items are comparable. Uniform canvas, uniform margins
and uniform background make 300 items look like one set and make real differences
(condition, variant, region) visible. Doing that job later never actually happens,
so it is done during capture.

The consequence is that the raw file must be kept. Changing a preset and re-rendering
the whole collection is the reason `_raw/` exists.

## Insertion algorithm

Note headings in this vault carry emoji and Russian text:

```markdown
## 📸 Фотография моей копии

IMG_20260614_163349.jpg

* * *

## 📝 Заметки по изданию
```

`findSection()`:

1. compares headings on letters and digits only, so emoji, punctuation and case are ignored
2. records the heading level
3. walks forward until a heading of the same or higher level, a horizontal rule
   (`* * *` is used as a section separator here), or the end of the document
4. walks back over trailing blank lines

The block is inserted at the end of the section rather than directly under the
heading, so existing content order is preserved. Paths already present anywhere in
the note are filtered out, which makes a repeated insert harmless.

The newline arithmetic matters more than it looks. The block is written at the start
of a line, and CodeMirror replaces that line's beginning while keeping the rest, so:

- if a blank line follows, exactly one trailing newline is needed — two would leave
  a double gap, zero would swallow the separator before `* * *`
- if a non-blank line follows (a rule or the next heading), two trailing newlines are
  needed, otherwise the block sits flush against it

Both cases, plus empty sections, a section at end of file and a heading with no emoji,
are covered by `test/insert-plan.test.ts`, which runs with `npm test` and needs no
Obsidian. The logic lives in `src/insert-plan.ts` precisely so it can be tested.

If the heading is missing, the block goes at the cursor and a notice says so —
guessing a location silently would be worse.

## Naming

`{title} ({date} {time}) - {side}.jpg`

- title from the active note, so a file is always traceable to its item
- date and time inside the name, so a folder sorted by name is sorted chronologically
- side appended, so a folder is readable without opening Obsidian
- `[ ] # | ^` stripped: they break wikilinks
- emoji stripped: legal on disk, painful in a link
- Windows-illegal characters (`<>:"/\|?*`) replaced
- Cyrillic and CJK preserved, only length limited, to stay under the 260-character
  Windows path limit
- collisions get `-2`, `-3` — never a silent overwrite

## Camera control: what is realistic

Chromium exposes UVC controls through `track.getCapabilities()` and `applyConstraints()`:
zoom, pan, tilt, focus mode and distance, exposure mode and time, ISO, white balance
mode and temperature, brightness, contrast, saturation, sharpness. `describeCapabilities()`
already lists what the connected device reports; the control panel will be generated
from that list rather than hardcoded, so it never claims a control the device lacks.

Vendor features of Insta360 cameras (AI tracking, Desk View, whiteboard detection,
gesture control) are implemented as proprietary XU controls and are not reachable from
a browser or Electron renderer. WebUSB does not work with UVC class devices. A native
node-usb module could reach them, but that means per-OS binaries plus reverse
engineering — out of scope, and unnecessary: for fixed overhead photography the right
move is to lock tracking off and exposure fixed in the vendor app once.

## Known constraints

- `deviceId` changes between sessions, after a replug and after driver updates;
  the persisted profile key is `label`. Two identical cameras get a numeric suffix.
- Constraints are `ideal`, so a device that cannot do 4K still connects.
- Minimum focus distance on the target camera is 12 cm.
- Digital zoom is a sensor crop, so framing is done by moving the camera, not zooming.
- 30 fps and rolling shutter are irrelevant for a fixed overhead mount.
- Heavy per-pixel work at full resolution belongs on the local processing server,
  not the UI thread.
