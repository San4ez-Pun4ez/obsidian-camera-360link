# Design notes

## Gallery: a callout that must not look like one

The gallery is stored as a callout, and that is a markdown decision, not a visual
one: a callout keeps its body parsed as markdown, so `![[...]]` embeds render,
while giving `styles.css` a single stable parent for a grid. Plain embeds in a
section cannot be turned into a grid reliably, because Obsidian renders each one
as its own paragraph with no shared container.

The cost of the callout is its chrome: a title bar reading "Cc gallery", a tinted
background, a border and padding. None of that belongs above a photo grid, so the
styling removes it entirely:

```css
.callout[data-callout="cc-gallery"] { background: none; border: none; padding: 0; }
.callout[data-callout="cc-gallery"] .callout-title { display: none; }
```

What remains is the `.callout-content` grid: two columns of photographs with no
frame around them. The body still carries the bare `>` lines between photos,
because Obsidian joins consecutive quoted lines into one paragraph and a grid can
place only one item per paragraph:

```markdown
## 📸 Фотография моей копии

> [!cc-gallery]
> ![[Camera Captures/PlayStation 1/текен 3 №1.jpg|400]]
>
> ![[Camera Captures/PlayStation 1/текен 3 №2.jpg|400]]
```

## Deleting one photo

A photo that came out badly has to be removable where it is seen — in the note —
not by editing markup. A markdown post processor decorates every image inside a
gallery callout with a `×` button that appears on hover.

Three details decide whether this works in practice.

**Recovering the path.** A post processor has the rendered DOM, not the source.
For `![[path|400]]` Obsidian renders `.internal-embed` with a `src` attribute that
holds the link without brackets and width; for `![name](path)` it renders an
`<img>` whose `src` is an `app://` URL with the path percent-encoded. Both shapes
are handled, and anything with an `http` or `data` scheme is refused because there
is no vault file behind it to trash.

**Idempotence.** Post processors run again on every re-render, so decorating twice
must not stack two buttons on one image. The check is a simple "does this wrapper
already contain a button".

**Order of operations.** The embed leaves the note **first**, the files are trashed
**after**. Trashing first and failing to edit the note leaves a broken embed —
much harder to notice than a photo that is merely still there. A markup removal
that changes nothing aborts the whole operation.

Removal also has to clean up after itself, which is a pure function
(`src/gallery-remove.ts`) with tests:

| Situation after removing a line | Cleanup |
|---|---|
| a bare `>` directly under the header | dropped, photos start under the header |
| two bare `>` now adjacent | collapsed into one |
| a bare `>` at the end of the callout | dropped |

Without that, every deletion would leave an extra empty gap, and deleting ten
photos would leave a visible hole in the note. Only quoted runs that begin with a
`[!cc-gallery]` header are touched, so a foreign callout elsewhere keeps its own
formatting.

The file and its raw original are trashed with `vault.trash(file, false)`, which
means the Obsidian trash rather than the system one, so a mistake is recoverable.
The raw copy is matched by **file name without extension**, because it keeps the
camera's own format and therefore usually a different extension.

## Eight aspects instead of four

`Original`, `16:9`, `9:16`, `4:3`, `3:4`, `3:2`, `2:3`, `1:1`. Both orientations
matter because the camera is mounted in a fixed position: a cartridge lying on the
table and a box standing up need different crops, and turning the object is not
always possible.

### Migrating the stored list

A stored `presets` array would otherwise pin an existing user to the four ratios
of 0.7.0 forever. `mergePresets()` rebuilds the list from code:

- every shipped preset is re-adopted from `DEFAULT_PRESETS`, in canonical order
- custom presets (unknown ids) are preserved and appended after them
- a duplicate id is kept once, the first wins
- junk entries are skipped, and a non-array falls back to the shipped list

Re-adopting rather than merging is deliberate. The stored values of 0.7.0's
presets carry `marginPct: 0.04` and `longSide: 2400`, which only made sense while
the renderer padded the canvas and downscaled to a round number. Keeping them
would keep shrinking every crop for no reason. A preset id that no longer exists,
such as a removed custom one, falls back to the first entry so the selector cannot
start on `undefined`.

## Global compression quality

Quality used to live only inside preset objects, which meant changing it required
editing the data file by hand. It is now a single setting, `imageQuality`, 70–100%
with 95% as the default.

Precedence is explicit: the **global setting wins** over `preset.quality`,
because its whole purpose is to control the size/detail balance for the library
without touching presets. The preset value remains as the fallback for a preset
re-rendered without settings. PNG ignores both, being lossless.

70% is a floor rather than an arbitrary number: below it, artefacts become visible
on the text and labels that a collection photo usually has to keep readable.

## Reset to defaults

The most common way a shoot goes wrong is a stray digital zoom click: it crops the
sensor, and every following photo is soft in a way that is easy to blame on focus.
The **Reset to defaults** button in the camera controls undoes it in one click.

The patch is computed from `getCapabilities()`, never hardcoded:

- **zoom** — UVC drivers use either a multiplier (`1..4`) or a percentage
  (`100..400`). Sending `100` to a multiplier device asks for a hundredfold
  magnification and the constraint is rejected, so the neutral value is taken from
  the range: `1` when it is inside, else `100` when it is inside, else the low end
- **pan and tilt** — `0` when the range contains it, otherwise the nearest end, so
  a camera with `pan: 10..90` resets to `10` instead of sending an invalid `0`
- **focus and white balance** — `continuous`, which is what Chromium reports for
  automatic modes; `auto` is only used if a driver actually lists it
- **focus distance, brightness, contrast** are left alone: auto focus decides the
  distance itself, and a preferred brightness is not a mistake to undo

Only controls the device reports are included, so the reset never sends a
constraint the camera cannot honour. The sliders and mode selects are updated in
place afterwards, so the block does not collapse and the numbers on screen match
what the camera now does.

## Insertion: transform, not a pre-computed plan

The first three attempts at "insert into the note" all failed in the same way: the
plugin reported success while the note kept its old size. Each fix addressed the
wrong layer, so it is worth writing down what actually goes wrong.

### The failure

Insertion used to work like this:

1. `read()` the note text
2. compute an `InsertPlan` — a line index, a column and a replacement string
3. call `editor.replaceRange(text, {line, ch})`
4. trust that it worked

Step 4 was the bug. An editor attached to a leaf in preview mode, or a detached
view, accepts `replaceRange` and changes nothing. The old code then fell back to
writing the file through `vault.process`, which succeeded, so `apply()` returned
`true` and a "Saved and inserted into «…»" notice appeared. But the editor still
held its stale buffer, and its next save put the old text back over the file.

There was a second, quieter problem: line numbers were computed from content read a
moment earlier. Any edit in between shifts them and the insertion lands in the
wrong place or silently out of range.

### The fix

The target exposes a single operation:

```ts
applyTransform(transform: (source: string) => string | null): Promise<boolean>
```

Callers pass a function from "current text" to "desired text". The line numbers are
derived inside that function, from the content as it is at write time, so they can
never be stale.

For the editor path:

1. read `editor.getValue()`, run the transform, bail out if the result is identical
2. compute a **minimal diff** between the two strings and apply only that range,
   which keeps the cursor and the undo history
3. compare `getValue()` with the expected text
4. if the editor refused, write the file **and** force `editor.setValue(next)`,
   then require both

### The buffer is a claim, the file is the evidence

0.6.3 fixed the placement and still failed on a live note: the editor buffer
reported 719 characters, the plugin printed "inserted", and the note on disk
stayed at 640. `replaceRange` had changed a buffer that Obsidian never saved.

The target therefore separates two readings:

- `read()` — the editor buffer, used as the input of a transform
- `readPersisted()` — `vault.read(file)`, used to decide the outcome

After an editor change the file is polled for up to 1.2 s, because Obsidian saves
on a debounce; a quick success avoids a redundant write, and a buffer that never
reaches the file is written directly and then read back. A leaf in reading view
skips the editor path entirely: it has no buffer that would ever be flushed.

### The diff

`src/text-diff.ts` is pure and covered by tests. It trims the common prefix and
suffix and returns the differing middle as a CodeMirror range.

Two details are easy to get wrong:

- **Surrogate pairs.** Note headings carry emoji. A boundary landing between the
  halves of a pair would corrupt the character, so the prefix boundary backs off to
  the start of the pair and the suffix boundary backs off past a low surrogate.
- **Round trip.** The tests apply the resulting range back to the original text and
  require it to reproduce the target exactly.

### Target resolution order

`findMarkdownView()` checks the **preferred file first**. The `camera-actions` block
processor knows the path of the note it lives in (`ctx.sourcePath`), and that must
not be overridden by whatever leaf happens to hold focus after the click. The
remaining fallbacks cover the panel case: active view,
`workspace.activeEditor`, last active note, then a direct file write.

## Framing: crop the capture, never pad it

A preset used to mean "fit the photo into a canvas of this aspect and fill the
remainder with `preset.background`". A 4:3 preset therefore produced a 4:3 image
inside a 16:9 canvas with two wide black bars — and because the canvas determined
the file size, those bars were real pixels in the saved photo.

The renderer now treats a preset as a **cut**:

```
source 3840×2160  ──crop 4:3──▶  2880×2160 canvas
                                 (480 px dropped on each side, nothing painted)
```

Three rules follow:

1. **The canvas is the crop.** `planCrop()` returns a source rectangle and an
   output size derived from it, so there is no region outside the photo to fill.
2. **Nothing is ever painted behind the image.** The `fillRect` with the background
   colour is gone; `background` survives in the preset type only so stored settings
   still load.
3. **`longSide` only ever scales down.** The defaults are `0`, which keeps the
   native crop resolution.

`marginPct` changed meaning with it: it shrinks the crop inward instead of adding
a border.

### One source of truth for the overlay

`cropFractions()` returns the shares of the source frame that survive, and both the
renderer (via `planCrop`) and the preview frame read it. A frame drawn from
separate maths would eventually disagree with the saved file, and the disagreement
would only be visible after the photo was taken.

The video element uses `object-fit: contain`, so the drawn picture can be smaller
than the element box. The overlay computes the content box first and places the
frame inside it.

The frame itself is one element whose `box-shadow: 0 0 0 9999px` dims everything
outside it — no extra DOM nodes, and `pointer-events: none` keeps the controls
clickable.

## Why the framing selector sits in the panel

A photo session alternates between "shoot the box" and "shoot the disc", which are
different aspects. Reaching the settings tab for every switch broke the rhythm and
hid the result: the aspect had to be imagined. The selector now sits directly under
the preview, writes the same `presetId` the settings use, and redraws the overlay
on change.

## Filling the gallery from the folder

A broken insertion can leave a whole shoot on disk and unattached, and a physical
collection cannot simply be re-shot. `Fill gallery from folder files` rebuilds the
block from the files themselves.

Two rules make the scan safe:

- **The note title must appear in the file name.** The captures folder is shared by
  every note of the platform, so `Tekken 3(J) …` sits next to `текен 3 …`.
- **Order comes from the `№N` index, compared as a number.** Sorting lexically puts
  `№10` before `№2` and scrambles the sequence of a shoot.

Everything missing is inserted in **one transform**, so the note is written once
and the numbering of the callout stays in order.

## The debug note is a setting

`Camera 360Link Insert Debug.md` is what found the buffer-versus-file bug. It is
now off by default because it writes into the vault root on every capture, which is
noise during normal work. Turning it on is a single toggle under Diagnostics; the
report format stays a pure module with tests, so it cannot rot while disabled.

## Camera power

`stopCamera()` calls `track.stop()` on every track, clears `video.srcObject`,
empties the controls and zoom bar, and updates the button. `running` is the single
source of truth, and `ensureRunning()` is what the commands call before capturing,
so a stopped camera does not silently swallow a capture.

## Folder autostart rules

`src/folder-match.ts` is pure and covered by tests. The list is normalized:
trimmed, both line endings accepted, backslashes converted, doubled slashes
collapsed, leading and trailing slashes removed. A note matches a folder when the
path equals it or starts with `folder + "/"`, so subfolders are included but a
sibling with a shared prefix is not: `ProjectsOld` does not match `Projects`.

If the folder list is empty, both rules are skipped entirely. Without that guard an
empty list would mean "nothing matches", and `autoStopOnLeave` would release the
camera on every navigation.

## Quick zoom

Rendered only when `getCapabilities()` reports a `zoom` range. The click step is
`max(cap.step, (max - min) / 20)`: the raw step is often 1 out of 300, which is
invisible on screen. `renderControlsPanel()` returns a `ControlsHandle` with
`setValue(key, value)` so the slider in the full block stays in sync without
re-rendering the `<details>` and losing its expanded state.

## Alignment overlay

Two absolutely positioned children of `.cc-stage`. The grid uses two
`linear-gradient` backgrounds with `calc(33.333% ± 0.5px)`, so each line is one
pixel wide at any panel width without extra DOM nodes. The cross uses two
pseudo-elements with short strokes rather than full-width lines, because full lines
would cover the exact centre.

## Panel layout

```
.cc-root    display:flex; flex-direction:column; height:100%; overflow:hidden
  .cc-top     flex: 0 0 auto        header, status, live preview, framing row, zoom bar
  .cc-scroll  flex: 1 1 auto; min-height: 0; overflow-y: auto
```

`min-height: 0` on the scrolling child is what makes this work: a flex item
defaults to `min-height: auto` and refuses to shrink below its content, so
`overflow-y` would never engage and the whole panel would scroll instead.

The framing row belongs to the fixed top region for the same reason the preview
does: the aspect is chosen while looking at the frame, so it must not scroll away.

## Ribbon registration

`addRibbonIcon` is the **first** statement in `onload`, before settings are read at
all. A failing `loadData` used to abort the rest of `onload`, leaving no icon and no
commands until something re-ran the plugin.

## Deadlines

`getUserMedia` has no cancellation and no timeout. When another application holds a
camera, Windows often neither grants nor rejects the request, so the promise never
settles and the renderer waits forever.

- `openStreamWithTimeout()` races against 5 seconds and returns `ok`, `busy` or `error`
- the pending request is not abandoned: a late answer is stopped immediately so the
  camera is not left locked invisibly
- on `busy` the caller skips the device instead of retrying other resolutions

## Known constraints

- `deviceId` changes between sessions; the persisted profile key is `label`
- constraints are `ideal`, so a device that cannot do the requested resolution
  still connects
- digital zoom is a sensor crop
- one application per camera: the panel holds the device, so diagnostics skips it
- a crop cannot invent pixels: a 4:3 preset on a 16:9 sensor keeps 75% of the
  width, every pixel of the height
- deleting a photo goes through the Obsidian trash, not the system one
