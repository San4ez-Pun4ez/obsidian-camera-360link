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
3. compare `getValue()` with the expected text — the only proof that matters
4. if the editor refused, write the file **and** force `editor.setValue(next)`, then
   require both. Syncing the buffer is what stops the editor from overwriting the file
   with stale content later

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
  .cc-top     flex: 0 0 auto        header, status, live preview, zoom bar
  .cc-scroll  flex: 1 1 auto; min-height: 0; overflow-y: auto
```

`min-height: 0` on the scrolling child is what makes this work: a flex item defaults to
`min-height: auto` and refuses to shrink below its content, so `overflow-y` would never
engage and the whole panel would scroll instead.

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
