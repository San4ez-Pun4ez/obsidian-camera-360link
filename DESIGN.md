# Design notes

## Insertion: transform, not a pre-computed plan

The first three attempts at "insert into the note" all failed in the same way: the
plugin reported success while the note kept its old size. Each fix addressed the wrong
layer, so it is worth writing down what actually goes wrong.

### The failure

Insertion used to work like this:

1. `read()` the note text
2. compute an `InsertPlan` — a line index, a column and a replacement string
3. call `editor.replaceRange(text, {line, ch})`
4. trust that it worked

Step 4 was the bug. An editor attached to a leaf in preview mode, or a detached view,
accepts `replaceRange` and changes nothing. The old code then fell back to writing the
file through `vault.process`, which succeeded, so `apply()` returned `true` and a
"Saved and inserted into «…»" notice appeared. But the editor still held its stale
buffer, and its next save put the old text back over the file. Result: notice says
success, file stays at 456 characters.

There was a second, quieter problem: line numbers were computed from content read a
moment earlier. Any edit in between (autosave, typing, a second view) shifts them and the
insertion lands in the wrong place or silently out of range.

### The fix

The target now exposes a single operation:

```ts
applyTransform(transform: (source: string) => string | null): Promise<boolean>
```

Callers pass a function from "current text" to "desired text". The line numbers are
derived inside that function, from the content as it is at write time, so they can never
be stale.

For the editor path:

1. read `editor.getValue()`, run the transform, bail out if the result is identical
2. compute a **minimal diff** between the two strings and apply only that range, which
   keeps the cursor and the undo history
3. compare `getValue()` with the expected text
4. if the editor refused, write the file **and** force `editor.setValue(next)`, then
   require both

For the file path there is no editor to desynchronise, so a verified write is enough.

Finally, `insertIntoGallery()` re-reads the note after a successful apply and checks that
the embed path is actually present. A write that reports success but leaves no trace now
returns `false`, and `takeShot()` shows "saved to …, but the note was not changed".

### The diff

`src/text-diff.ts` is pure and covered by `test/text-diff.test.ts`. It trims the common
prefix and suffix and returns the differing middle as a CodeMirror range.

Two details that are easy to get wrong:

- **Surrogate pairs.** Note headings carry emoji (`## 📸 Фотография моей копии`). A prefix
  boundary landing between the halves of a pair would corrupt the character, so the
  boundary backs off to the start of the pair, and the suffix boundary backs off past a
  low surrogate.
- **Round trip.** The tests apply the resulting range back to the original text and
  require it to reproduce the target exactly, including the real note shape and a
  multi-photo callout insertion. A diff that "looks right" but does not round trip is
  worthless.

### The buffer is a claim, the file is the evidence

Version 0.6.3 fixed the placement and still failed on a live note: the editor buffer
reported 719 characters, the plugin printed "inserted", and the note on disk stayed at
640. `replaceRange` had changed a buffer that Obsidian never saved, so the gallery looked
empty after the next reload.

The target therefore separates two readings:

- `read()` — the editor buffer, used as the input of a transform
- `readPersisted()` — `vault.read(file)`, used to decide the outcome

After an editor change the file is polled for up to 1.2 s, because Obsidian saves on a
debounce; a quick success avoids a redundant write, and a buffer that never reaches the
file is written directly and then read back. A leaf in reading view skips the editor path
entirely: it has no buffer that would ever be flushed.

### Target resolution order

`findMarkdownView()` now checks the **preferred file first**. The `camera-actions` block
processor knows the path of the note it lives in (`ctx.sourcePath`), and that must not be
overridden by whatever leaf happens to hold focus after the click. The remaining
fallbacks cover the panel case: active view, `workspace.activeEditor`, last active note,
then a direct file write.

## Gallery as a callout, and why the blank quote line matters

Plain embeds in a section cannot be turned into a grid reliably: Obsidian renders each
`![[...]]` as its own paragraph with no shared container. A callout keeps the body parsed
as markdown, so embeds still render, and gives one stable element for the grid.

```markdown
## Gallery

> [!cc-gallery]
> ![[Camera Captures/Note №1.jpg|400]]
>
> ![[Camera Captures/Note №2.jpg|400]]
```

The bare `>` between photos is not cosmetic. **Obsidian joins consecutive quoted lines
into one paragraph**, so two adjacent `> ![[…]]` lines render as a single `<p>` with a
`<br>`, and a grid can place only one item there. The bare `>` breaks the paragraph.

### Separator rules

`needsGapBeforeAppend()` walks backwards from the end of the callout:

| Last non-empty line | Result |
|---|---|
| bare `>` | no separator, it is already there |
| a photo embed | one separator |
| the callout header, or nothing | no separator, the photo goes straight underneath |

Returning early on a bare `>` is what keeps repeated captures from growing the file. An
earlier version skipped over the gap line and then found the embed above it, concluding a
separator was needed and producing a doubled `>`.

## Framing: crop the capture, never pad it

A preset used to mean "fit the photo into a canvas of this aspect and fill the remainder
with `preset.background`". A 4:3 preset therefore produced a 4:3 image inside a 16:9
canvas with two wide black bars — and because the canvas determined the file size, those
bars were real pixels in the saved photo. No CSS could remove them, and downscaling to
`longSide` scaled the bars down with the subject.

The renderer now treats a preset as a **cut**:

```
source 3840×2160  ──crop 4:3──▶  2880×2160 canvas
                                 (480 px dropped on each side, nothing painted)
```

Three rules follow from that:

1. **The canvas is the crop.** `planCrop()` returns a source rectangle and an output size
   derived from it, so there is no region outside the photo to fill.
2. **Nothing is ever painted behind the image.** The `fillRect` with the background colour
   is gone; `background` survives in the preset type only so stored settings still load.
3. **`longSide` only ever scales down.** Upscaling to reach a round number adds no detail,
   so the defaults are `0`, which keeps the native crop resolution. An old stored preset
   with `longSide: 2400` still works and now yields 2400×1800 of cropping rather than a
   padded canvas.

`marginPct` changed meaning with it: it shrinks the crop inward instead of adding a
border. That keeps the "a little breathing room inside the frame" intent without
reintroducing padding.

### One source of truth for the overlay

`cropFractions()` returns the shares of the source frame that survive, and both the
renderer (via `planCrop`) and the preview frame read it. A frame drawn from separate maths
would eventually disagree with the saved file, and the disagreement would only be visible
after the photo was taken.

The video element uses `object-fit: contain`, so the drawn picture can be smaller than the
element box. The overlay computes the content box first and places the frame inside it,
otherwise a `max-height` limited preview would show the frame offset from the real crop.

The frame itself is one element whose `box-shadow: 0 0 0 9999px` dims everything outside
it — no extra DOM nodes, and `pointer-events: none` keeps the controls clickable.

## Why the framing selector moved into the panel

A photo session alternates between "shoot the box" and "shoot the disc", which are
different aspects. Reaching the settings tab for every switch broke the rhythm and hid
the result: the aspect had to be imagined. The selector now sits directly under the
preview, writes the same `presetId` the settings use, and redraws the overlay on change,
so the choice is both visible and cheap to make. It is also persisted, because it lives in
the settings rather than in panel state.

## Filling the gallery from the folder

A broken insertion can leave a whole shoot on disk and unattached, and a physical
collection cannot simply be re-shot. `Fill gallery from folder files` rebuilds the block
from the files themselves.

Two rules make the scan safe:

- **The note title must appear in the file name.** The captures folder is shared by every
  note of the platform, so `Tekken 3(J) …` sits next to `текен 3 …`. Without this check the
  command would pour one note's photos into another.
- **Order comes from the `№N` index, compared as a number.** Sorting the names lexically
  puts `№10` before `№2` and scrambles the sequence of a shoot. Only the part of the name
  after the title is parsed, so digits in the title or in the date stamp cannot be
  mistaken for an index.

Everything missing is inserted in **one transform**, so the note is written once and the
numbering of the callout stays in order. Paths already present in the note are skipped by
the same substring check the capture path uses, which makes the command idempotent: running
it twice is harmless.

## The debug note is a setting

`Camera 360Link Insert Debug.md` is what found the buffer-versus-file bug: it printed the
chosen note, the plan, the buffer length and the file length side by side, and the
mismatch was obvious at a glance. It is still the fastest way to answer "why did this
capture not land".

It is now off by default because it writes into the vault root on every capture, which is
noise during normal work and an extra file in the search index. Turning it on is a single
toggle under Diagnostics; the report format stays a pure module with tests, so it cannot
rot while it is disabled.

## Camera power

`stopCamera()` calls `track.stop()` on every track, clears `video.srcObject`, empties the
controls and zoom bar, and updates the button. `running` is the single source of truth, and
`ensureRunning()` is what the commands call before capturing, so a stopped camera does not
silently swallow a capture.

## Folder autostart rules

`src/folder-match.ts` is pure and covered by tests. The list is normalized: trimmed, both
line endings accepted, backslashes converted, doubled slashes collapsed, leading and
trailing slashes removed. A note matches a folder when the path equals it or starts with
`folder + "/"`, so subfolders are included but a sibling with a shared prefix is not:
`ProjectsOld` does not match `Projects`.

If the folder list is empty, both rules are skipped entirely. Without that guard an empty
list would mean "nothing matches", and `autoStopOnLeave` would release the camera on every
navigation.

## Quick zoom

Rendered only when `getCapabilities()` reports a `zoom` range. The click step is
`max(cap.step, (max - min) / 20)`: the raw step is often 1 out of 300, which is invisible
on screen. `renderControlsPanel()` returns a `ControlsHandle` with `setValue(key, value)`
so the slider in the full block stays in sync without re-rendering the `<details>` and
losing its expanded state.

## Alignment overlay

Two absolutely positioned children of `.cc-stage`. The grid uses two `linear-gradient`
backgrounds with `calc(33.333% ± 0.5px)`, so each line is one pixel wide at any panel
width without extra DOM nodes. The cross uses two pseudo-elements with short strokes
rather than full-width lines, because full lines would cover the exact centre.

## Panel layout

```
.cc-root    display:flex; flex-direction:column; height:100%; overflow:hidden
  .cc-top     flex: 0 0 auto        header, status, live preview, framing row, zoom bar
  .cc-scroll  flex: 1 1 auto; min-height: 0; overflow-y: auto
```

`min-height: 0` on the scrolling child is what makes this work: a flex item defaults to
`min-height: auto` and refuses to shrink below its content, so `overflow-y` would never
engage and the whole panel would scroll instead.

The framing row belongs to the fixed top region for the same reason the preview does: the
aspect is chosen while looking at the frame, so it must not scroll away.

## Ribbon registration

`addRibbonIcon` is the **first** statement in `onload`, before settings are read at all. A
failing `loadData` used to abort the rest of `onload`, leaving no icon and no commands
until something re-ran the plugin.

## Deadlines

`getUserMedia` has no cancellation and no timeout. When another application holds a
camera, Windows often neither grants nor rejects the request, so the promise never settles
and the renderer waits forever.

- `openStreamWithTimeout()` races against 5 seconds and returns `ok`, `busy` or `error`
- the pending request is not abandoned: a late answer is stopped immediately so the camera
  is not left locked invisibly
- on `busy` the caller skips the device instead of retrying other resolutions

## Known constraints

- `deviceId` changes between sessions; the persisted profile key is `label`
- constraints are `ideal`, so a device that cannot do the requested resolution still
  connects
- digital zoom is a sensor crop
- one application per camera: the panel holds the device, so diagnostics skips it
- a crop cannot invent pixels: a 4:3 preset on a 16:9 sensor keeps 75% of the width, every
  pixel of the height
