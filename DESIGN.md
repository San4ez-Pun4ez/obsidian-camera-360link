# Design notes

This document describes the code as it is in **0.8.16**. Sections that describe a
superseded design say so in place; nothing here is a promise about a future release,
and the plan for 0.9.0 is written in ROADMAP.md, not here.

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
place only one item per paragraph.

## Deleting photos: two modes, one order

A confirmation dialog asks **how** to delete, not only whether:

| Mode | Note | File on disk | Raw original |
|---|---|---|---|
| Remove from note only | embed removed | kept in `Camera Captures` | kept in `_raw/` |
| Remove from note and disk | embed removed | moved to the trash | moved to the trash |

The distinction is not decoration. A photo can be wrong for one note and still
worth keeping: a second angle that belongs in another note, or a frame to
re-render later from the raw original once a preset changes. Making "delete
everything" the only option turns a curation mistake into data loss.

Three implementation rules follow.

**Recovering the path.** A markdown post processor has the rendered DOM, not the
source. For `![[path|400]]` Obsidian renders `.internal-embed` with a `src`
attribute that holds the link without brackets and width; for `![name](path)` it
renders an `<img>` whose `src` is an `app://` URL with the path percent-encoded.
Both shapes are handled, and anything with an `http` or `data` scheme is refused
because there is no vault file behind it to trash.

**Order of operations.** The embeds leave the note **first**, the files are
trashed **after**. Trashing first and failing to edit the note leaves a broken
embed — much harder to notice than a photo that is merely still there. A markup
removal that changes nothing aborts the whole operation, whatever the mode.

**Cleanup.** Removal has to clean up after itself, which is a pure function
(`src/gallery-remove.ts`) with tests:

| Situation after removing a line | Cleanup |
|---|---|
| a bare `>` directly under the header | dropped, photos start under the header |
| two bare `>` now adjacent | collapsed into one |
| a bare `>` at the end of the callout | dropped |

Without that, every deletion would leave an extra empty gap. Only quoted runs
that begin with a `[!cc-gallery]` header are touched, so a foreign callout
elsewhere keeps its own formatting.

The raw copy is matched by **file name without extension**, because it keeps the
camera's own format and therefore usually a different extension.

## Batch removal is one write

`removePhotosFromNote(text, paths)` drops every mentioned line in a single pass and
tidies the separators **once**, then returns the text and the list of paths that
were really present.

Doing it line by line instead would run the cleanup several times over a note that
is momentarily full of doubled gaps — and every intermediate result would be
written to disk, which the editor would show as a jumping gallery. One transform,
one write, one visible change.

The return value separates "nothing was mentioned" (`null`) from "removed
everything" (`{ text }`), so the caller can report the right notice and abort
before touching any file.

## Selection state lives outside the DOM

Multi-select needs state that survives a re-render: a markdown post processor runs
again whenever the note changes, and rebuilding the DOM would otherwise drop the
selection on every keystroke in another pane.

The state is a `Map` keyed by note path, holding `{ active, selected }`. It is read
when the gallery is decorated, so a re-render restores the checkboxes and the
action bar instead of starting over. It is keyed by path rather than kept globally
so that switching notes does not leave a delete bar floating over a different
gallery.

Three UI rules keep the note readable:

- the `×` and the checkboxes are hidden until hover, and the select toggle sits in
  the corner of the gallery where it is out of the way of the photographs
- in select mode the single `×` is hidden, because two competing ways to remove one
  photo in the same square is a way to click the wrong one
- the action bar appears only when at least one photo is selected, and says how
  many

The default of the batch dialog is "remove from note only": a wrong selection of
twenty photos then costs one undo of the note, not twenty files.

## Preset pack: computed, not stored

The base list holds eight generic ratios. A collection of boxes and cartridges
needs the exact proportions of the object instead: a jewel case is 142×125 mm, a
DVD case 135×190 mm, and a generic 4:3 always leaves a strip of the table in the
photo.

The pack adds thirteen presets with real millimetre proportions, and it is a
setting, off by default: twenty-one entries in a frame menu make the four that
matter harder to hit.

The important structural decision is that the pack is **not merged into the stored
array**:

```ts
listPresets(settings) // mergePresets(stored) → withPack(…, settings.boxPresets)
```

Merging it into storage would make the toggle one-way: turning it off would have
to hunt down and delete thirteen entries, and any stale copy would reappear. As a
computed layer, `withPack` filters pack ids out when the toggle is off and appends
them in canonical order when it is on. A stored copy from an earlier session is
therefore harmless, and turning the toggle off really removes those entries.

Custom presets keep their place after the base presets and before the pack.

## Folder rules: specificity, not order

`resolvePresetForPath()` answers "which preset does this note want". A collection
keeps one folder per platform, and each platform has its own box, so the aspect is
really a property of where the note lives.

Matching reuses the same `isInFolders()` the folder rules for the panel use, which
means:

- subfolders inherit the rule of their parent
- a sibling with a shared prefix does not match: `PlayStation 2` does not catch
  `PlayStation 2 Beta`
- backslashes, doubled slashes and stray leading or trailing slashes are
  normalized before comparing

On top of that, the **most specific folder wins** — the longest normalized folder
path among the matching rules. Writing `Collection` → `1:1` and
`Collection/PlayStation 1` → `box-jewel` therefore behaves as expected regardless
of the order the rules were added in.

A rule is resolved against the **effective** preset list, so a rule pointing at a
pack preset simply does not fire while the pack is off. The alternative — applying
it and letting the lookup fall back — would silently reset the user's chosen frame
to `Original` every time such a note opened, which looks like a bug rather than a
rule.

The switch happens on `file-open` and `active-leaf-change`, i.e. exactly when the
user moves between notes. It only writes settings when the value actually changes,
so switching tabs back and forth does not produce a save per keystroke. When the
capture panel is open the selector and the frame overlay are refreshed in place,
because a preset that changed without redrawing the frame would be worse than no
rule at all.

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

## Global compression quality

Quality used to live only inside preset objects, which meant changing it required
editing the data file by hand. It is now a single setting, `imageQuality`, 70–100%
with 95% as the default.

Precedence is explicit: the **global setting wins** over `preset.quality`,
because its whole purpose is to control the size/detail balance for the library
without touching presets. PNG ignores both, being lossless. 70% is a floor rather
than an arbitrary number: below it, artefacts appear on the text and labels a
collection photo usually has to keep readable.

## Reset to defaults

The most common way a shoot goes wrong is a stray digital zoom click: it crops the
sensor, and every following photo is soft in a way that is easy to blame on focus.
The **Reset to defaults** button in the camera controls undoes it in one click.

The patch is computed from `getCapabilities()`, never hardcoded:

- **zoom** — UVC drivers use either a multiplier (`1..4`) or a percentage
  (`100..400`). Sending `100` to a multiplier device asks for a hundredfold
  magnification and the constraint is rejected, so the neutral value is taken from
  the range: `1` when it is inside, else `100` when it is inside, else the low end
- **pan and tilt** — `0` when the range contains it, otherwise the nearest end
- **focus and white balance** — `continuous`, which is what Chromium reports for
  automatic modes; `auto` is only used if a driver actually lists it
- **focus distance, brightness, contrast** are left alone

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
noise during normal work. The report format stays a pure module with tests, so it
cannot rot while disabled.

## Camera power

`stopCamera()` abandons a pending attempt, calls `track.stop()` on every track,
clears `video.srcObject`, empties the controls and zoom bar, and updates the button.
`running` is the single source of truth, and `ready` (`running && stream !== null`) is
what a capture checks.

`ensureRunning()` no longer exists: it used to open the camera as a side effect of a
capture, which meant a hotkey pressed by mistake sent a thirty second request nobody
asked for while the panel looked frozen. A capture with the camera off now says so and
stops (`notice.cameraOffFirst`), and the only path into `getUserMedia` is the power
button, the retry row and the toggle command.

Two pieces of state make cancelling honest:

- `pendingOpen` holds the `OpenHandle` of the running attempt, so a stop can call
  `cancel()` on it
- `openGeneration` is bumped by every start and every stop; an outcome that comes back
  with an older generation is dropped, and a stream that still arrives is released at
  once instead of being attached to a panel the user already switched off

The Web API cannot cancel a pending `getUserMedia`, and the interface never claims it
does.

## Folder rules that open the panel

`src/folder-match.ts` is pure and covered by tests. The list is normalized:
trimmed, both line endings accepted, backslashes converted, doubled slashes
collapsed, leading and trailing slashes removed. A note matches a folder when the
path equals it or starts with `folder + "/"`, so subfolders are included but a
sibling with a shared prefix is not.

If the folder list is empty, both rules are skipped entirely. Without that guard an
empty list would mean "nothing matches", and `autoStopOnLeave` would release the
camera on every navigation.

Since 0.8.16 the rule is about the panel, not the device: a note inside a listed folder
makes the panel appear, and the camera still waits for the power button. `autoStartCamera`
is gone from the schema, so there is no setting that can make loading, a note change or
a panel open start a camera.

The same matching serves the preset rules, which is why specificity there is
expressed as folder length rather than a second comparison implementation.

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

## One manual attempt

`getUserMedia` has no cancellation and no timeout. When another application holds a
camera, Windows often neither grants nor rejects the request, so the promise never
settles and the renderer waits forever. A deadline is therefore mandatory.

The 5 second deadline of 0.7.x, and the fallback ladder of 0.8.6–0.8.15 that grew out
of it, are gone. They are documented here only so the next reader does not reintroduce
them: the ladder sent up to five requests across up to three devices, and on the
machine behind issue #12 every one of them lit a camera indicator and timed out, which
made the single informative attempt unreadable.

What exists now, in `src/capture/stream.ts` and `src/capture/stream-fallback.ts`:

```
openSelectedCamera(options, 30000)
  └── startSingleOpen(...)        one getUserMedia, one deadline, one log entry
        ├── ok        → upgradeToTargetResolution(stream, target, 8000)
        ├── failed    → the browser's own name and message
        ├── timeout   → "no answer from getUserMedia after N ms"
        └── cancelled → the user turned the camera off while it was pending
```

- `SINGLE_ATTEMPT_TIMEOUT_MS` is **30 000 ms**. Electron issue #23281 is a request that
  answered after 16.7 s, which the old ten second rung could never have seen
- the constraint set is `safe-start`: the selected `deviceId`, 1280×720 and 30 fps as
  `ideal`, `audio: false`. The configured resolution is negotiated on the live track
  afterwards, with `UPGRADE_TIMEOUT_MS = 8 000 ms`, and a failed negotiation keeps the
  720p session: an open that works is a success whatever the resolution
- `TOTAL_OPEN_BUDGET_MS` is 43 000 ms (30 s + 8 s + slack). It is what the panel and
  `waitForReady()` budget for, and since there is one attempt it is the whole action
  rather than one rung of a ladder
- `SingleFlight` wraps the whole open: a second press while a request is pending joins
  the running chain instead of sending a second `getUserMedia`
- a late or cancelled answer is stopped through `onLateStream` (production passes
  `stopStream`), because a stream that nobody attached still owns the device
- there is no wedge verdict and no attempt counter. `AbortError: Timeout starting video
  source` and `NotReadableError` keep their own `in-use` status, and a synthetic timeout
  stays a timeout: neither is generalised into a claim about the media stack
- diagnostics still walks the devices one after another, but only when the command is
  run, and each device gets the same single attempt

## AI service store: where it would live, and why (plan for 0.9.0)

Nothing below is implemented. It is recorded here because the storage decision is the
one part of the AI plan that constrains everything else, and writing it down early is
cheaper than discovering it late.

The user's collection is never replaced. Notes, folders and raw files remain the source
of truth; the plugin does not create a second hierarchy, does not move a file and does
not copy note bodies. The AI state is split in two:

| Layer | Holds | Location |
|---|---|---|
| Settings | chosen provider and model, active rule and profile versions, schema version, pointers into the store | `data.json` in the plugin folder |
| Service store | versioned profiles, learned rules and corrections, confirmed examples, the technical index | `.obsidian/plugins/camera-link/ai/` |

The store sits inside the plugin folder on purpose. `app.vault.adapter` can write there
through the normal `FileSystemAdapter`, and because Obsidian does not treat dot folders
as notes, the store never appears in search, the file explorer or the graph. A folder
outside the vault was rejected: the plugin has no portable path to one, and a second
vault-visible folder would be exactly the second hierarchy the plan forbids.

The honest cost: the plugin folder is not covered by Obsidian Sync, which syncs settings
but not arbitrary plugin files. Export and import of the store are therefore part of the
plan, not an afterthought, and a missing store has to degrade to "no learned context"
rather than to a broken collection. The index stores hashes, aliases, `confirmedByUser`,
`updatedAt` and references to existing `notePath` and photo paths — never note contents.

## Known constraints

- `deviceId` changes between sessions; the persisted profile key is `label`
- constraints are `ideal`, so a device that cannot do the requested resolution
  still connects
- digital zoom is a sensor crop
- one application per camera: the panel holds the device, so diagnostics skips it
- a crop cannot invent pixels: a 4:3 preset on a 16:9 sensor keeps 75% of the
  width, every pixel of the height
- deleting a photo goes through the Obsidian trash, not the system one
- a folder rule only fires while its preset exists in the current list; a pack
  preset with the pack off is ignored rather than applied
- the camera is opened by an explicit action only: no autostart on load, on a note
  change or on a panel open, and picking a device activates nothing
- one press is one request with a 30 s window; there is no fallback to another camera
  and no automatic retry, so a second attempt always costs a second press
- a pending `getUserMedia` cannot be cancelled by the platform; turning the camera off
  ignores its answer and stops the stream if one still arrives
- the 0.8.16 model is **not yet accepted on the Windows laptop behind issue #12**, and
  the cause of that machine's timeout is not established: the media stack, a holding
  application and the renderer build are all still open explanations
- the bug report relay is external infrastructure: the repository documents the
  contract, not the availability of any particular endpoint
