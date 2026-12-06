# Design notes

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
into one paragraph**, so:

```markdown
> ![[a.jpg]]
> ![[b.jpg]]
```

renders as a single `<p>` with a `<br>` inside it. A CSS grid can place only one item
there, so the two column layout silently degrades to a single stacked column. Inserting
a bare `>` breaks the paragraph and produces two grid items.

### Separator rules

`needsGapBeforeAppend()` walks backwards from the end of the callout:

| Last non-empty line | Result |
|---|---|
| bare `>` | no separator, it is already there |
| a photo embed | one separator |
| the callout header, or nothing | no separator, the photo goes straight underneath |

The first row is the subtle one. An earlier version skipped over the gap line and then
found the embed above it, concluding a separator was needed and producing a doubled `>`.
Returning early on a bare `>` is what keeps repeated captures from growing the file.

`calloutLines()` applies the same rule for a freshly created callout: separator between
photos, nothing before the first one.

Spacing outside the callout is uniform too: one blank line between the heading, the
callout and whatever follows. `trailingFor()` reuses an existing blank line instead of
adding a second one.

## Insertion target resolution

Clicking a button in the side panel moves focus out of the editor, so
`getActiveViewOfType(MarkdownView)` returns `null`. That produced the "open a note first"
error while the note was visibly open next door.

`src/target.ts` resolves the target through four fallbacks:

1. the genuinely active markdown view
2. `workspace.activeEditor`, which Obsidian keeps pointing at the last editor even while
   focus sits in a panel
3. the open leaf of the note remembered as last active (`file-open` tracking in `main.ts`)
4. a direct write through `vault.process()`, which needs no view at all

The first three go through `editor.replaceRange`, preserving the cursor and the undo
history.

### The result is verified, not assumed

`apply()` returns `boolean` and the caller trusts only that. An editor can accept
`replaceRange` and change nothing — a detached or read-only view does exactly that — and
an append into an empty callout can produce an empty payload. Both used to end with a
success notice while the note stayed untouched, which is precisely the report that came
back from the first live test: "saved and inserted" with an unchanged 506-byte file.

So the editor path compares `getValue()` before and after, and falls back to a vault write
if nothing moved. `insertIntoGallery()` returns `false` on an empty plan or a failed write,
and `takeShot()` then shows "saved to …, but the note was not changed" instead. A photo
that exists on disk but did not reach the note must never look like success.

For the inline `camera-actions` block the target is not guessed at all:
`registerMarkdownCodeBlockProcessor` provides `ctx.sourcePath`, so the block passes the
path of the note it lives in straight into `quickCapture → takeShot({ targetFile })`.

## Camera power

`stopCamera()` calls `track.stop()` on every track, clears `video.srcObject`, empties the
controls and zoom bar, and updates the button. `running` is the single source of truth:

- `connect()` sets it after a successful open
- `stopCamera()` clears it
- `ensureRunning()` is what the commands call before capturing, so a stopped camera does
  not silently swallow a capture

Releasing the track matters on hardware that keeps the sensor powered while a stream is
open: a fixed overhead camera left streaming for hours gets warm for no benefit.

## Folder autostart rules

`src/folder-match.ts` is pure and covered by tests. The list is normalized: trimmed,
`\r\n` and `\n` accepted, backslashes converted, doubled slashes collapsed, leading and
trailing slashes removed. A note matches a folder when the path equals it or starts with
`folder + "/"`, so subfolders are included but a sibling with a shared prefix is not:
`ProjectsOld` does not match `Projects`.

Two rules consume it, both in `main.ts` on `file-open` and `active-leaf-change`:

- `autoStartOnFolder`: a note inside the list opens the panel and starts the stream
- `autoStopOnLeave`: a note outside the list stops the stream

If the folder list is empty, both rules are skipped entirely. Without that guard an empty
list would mean "nothing matches", and `autoStopOnLeave` would release the camera on every
navigation.

## Quick zoom

Rendered only when `getCapabilities()` reports a `zoom` range. The click step is
`max(cap.step, (max - min) / 20)`: the raw step is often 1 out of 300, which is invisible
on screen, while a twentieth of the range is a noticeable nudge.

The quick bar and the slider in the full controls block must not disagree, so
`renderControlsPanel()` returns a `ControlsHandle` with `setValue(key, value)`.
Re-rendering the whole block instead would collapse the `<details>` element and lose the
user's expanded state.

## Alignment overlay

Two absolutely positioned children of `.cc-stage`. The grid uses two `linear-gradient`
backgrounds with `calc(33.333% ± 0.5px)`, so each line is one pixel wide at any panel
width without extra DOM nodes. The cross uses two pseudo-elements with short strokes
rather than full-width lines, because full lines would cover the exact centre that the
user is trying to align to. Both are switched by one class on the stage.

## Panel layout

```
.cc-root    display:flex; flex-direction:column; height:100%; overflow:hidden
  .cc-top     flex: 0 0 auto        header, status, live preview, zoom bar
  .cc-scroll  flex: 1 1 auto; min-height: 0; overflow-y: auto
```

`min-height: 0` on the scrolling child is what makes this work: a flex item defaults to
`min-height: auto` and refuses to shrink below its content, so `overflow-y` would never
engage and the whole panel would scroll instead.

## Ribbon registration

`addRibbonIcon` is the **first** statement in `onload`, before settings are read at all. A
failing `loadData` used to abort the rest of `onload`, leaving no icon and no commands
until something re-ran the plugin. Nothing in the ribbon callback needs settings, so it is
safe to register that early.

## Capture pipeline

```
getUserMedia, raced against a 5 s deadline
   -> captureStill()                      { blob, source: "still" | "frame" }
   -> renderToPreset(blob, preset, fmt)   resize/margins + encode to the chosen format
   -> storageProvider.write(raw)          untouched capture under _raw/
   -> storageProvider.write(final)        what the note references
   -> autoInsert ? insertIntoGallery()    straight into the gallery callout
                 : CaptureSession.add()   thumbnail in the strip
```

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
