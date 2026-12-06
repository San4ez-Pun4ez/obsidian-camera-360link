# Design notes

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
history. Only the fourth rewrites the file, and it is the reason insertion cannot fail
just because the focus moved.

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
`\r\n` and `\n` both accepted, backslashes converted, leading and trailing slashes
removed. A note matches a folder when the path equals it or starts with `folder + "/"`,
so subfolders are included but a sibling with a shared prefix is not: `ProjectsOld` does
not match `Projects`.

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

`addRibbonIcon` is now the **first** statement in `onload`, before settings are read at
all. A failing `loadData` used to abort the rest of `onload`, leaving no icon and no
commands until something re-ran the plugin. Nothing in the ribbon callback needs settings,
so it is safe to register that early.

## Inline `camera-actions` block

Registered through `registerMarkdownCodeBlockProcessor`, two native buttons, no
parameters. **Quick Capture** ensures the panel exists, calls `ensureRunning()`, then
takes a shot with `insertImmediately: true`, which overrides the `autoInsert` setting on
purpose: the button exists to put the photo into the note.

## Gallery as a callout

Plain embeds in a section cannot be turned into a grid reliably: Obsidian renders each
`![[...]]` as its own paragraph with no shared container. A callout keeps the body parsed
as markdown, so embeds still render, and gives one stable element for the grid.

`minmax(0, 1fr)` rather than `1fr` is deliberate: grid items default to `min-width: auto`,
which lets a wide image push a column past its share. `align-items: start` keeps an odd
last photo in its own cell.

Planning lives in `src/gallery-plan.ts` with three modes (`callout`, `section`, `created`),
covered by tests. Spacing is uniform: one blank line between heading, callout and whatever
follows, so repeated insertions do not accumulate whitespace. `trailingFor()` reuses an
existing blank line instead of adding a second one.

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
camera, Windows often neither grants nor rejects the request, so the promise never
settles and the renderer waits forever.

- `openStreamWithTimeout()` races against 5 seconds and returns `ok`, `busy` or `error`
- the pending request is not abandoned: a late answer is stopped immediately so the
  camera is not left locked invisibly
- on `busy` the caller skips the device instead of retrying other resolutions

## Known constraints

- `deviceId` changes between sessions; the persisted profile key is `label`
- constraints are `ideal`, so a device that cannot do the requested resolution still
  connects
- digital zoom is a sensor crop
- one application per camera: the panel holds the device, so diagnostics skips it
