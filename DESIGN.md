# Design notes

## Alignment overlay

The overlay is pure CSS, two absolutely positioned children of `.cc-stage`:

- `.cc-thirds` draws the 3x3 grid with two `linear-gradient` backgrounds, using
  `calc(33.333% ± 0.5px)` so each line is one pixel wide regardless of panel width.
  Drawing it with gradients avoids four extra DOM nodes that would need to stay in sync
  with the container size
- `.cc-crosshair` draws a short centre cross with two pseudo-elements. Full-width lines
  would cover the exact centre of the frame, which is the one spot the user needs to see
  while aligning a subject

Visibility is driven by a single class on the stage, `.cc-grid-on`, so the toggle touches
one element and both layers follow.

## Inline `camera-actions` block

Registered through `registerMarkdownCodeBlockProcessor`. The block renders two native
buttons and takes no parameters, which keeps it safe to place in templates.

- **Quick Capture** calls `quickCapture()`, which ensures the panel exists, awaits
  `waitForReady()`, then takes a shot with `insertImmediately: true`. That flag overrides
  the `autoInsert` setting on purpose: the button's whole point is that the photo lands
  in the note
- **Camera Setup** just reveals the panel, since manual adjustment needs the live preview

Because the panel is opened in the background, the button works from a note without
stealing focus. If the camera is busy, the existing `busy` path reports it.

## Gallery as a callout

Plain embeds in a section cannot be turned into a grid reliably: Obsidian renders each
`![[...]]` as its own paragraph with no shared container, and an HTML wrapper would stop
the embeds from being processed at all.

A callout solves both problems:

```markdown
## Gallery

> [!cc-gallery]
> ![[Camera Captures/Note №1.jpg|400]]
> ![[Camera Captures/Note №2.jpg|400]]
```

The body of a callout is still parsed as markdown, so embeds render normally, and the
callout itself is one stable element:

```css
.callout[data-callout="cc-gallery"] .callout-content {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 8px;
	align-items: start;
}
```

`minmax(0, 1fr)` rather than `1fr` is deliberate: grid items default to `min-width: auto`,
which lets a wide image push a column past its share and break the two-column layout.
`align-items: start` keeps an odd last photo in its own cell instead of stretching it
across the row.

Planning lives in `src/gallery-plan.ts`, free of Obsidian imports, covered by
`test/gallery-plan.test.ts`. It handles three cases and reports which one was used:

| Mode | When | Result |
|---|---|---|
| `callout` | gallery callout already exists in the section | embeds appended inside it |
| `section` | heading exists, callout does not | callout created at the end of the section |
| `created` | no heading | whole section created at the end of the note |

A foreign callout (for example `> [!note]`) inside the gallery section is not mistaken for
the gallery; the tests cover that case.

## Gallery heading resolution

The stored value may be the `auto` sentinel, in which case the heading follows the
interface language: `## Gallery` in English, `## Галерея` in Russian. A settings default
cannot be localized statically, so the sentinel is resolved at use time by
`resolveGalleryHeading()`. An empty string is treated the same as `auto`, which means
clearing the field restores the default instead of producing a heading-less note.

## Panel layout: why two regions

```
.cc-root    display:flex; flex-direction:column; height:100%; overflow:hidden
  .cc-top     flex: 0 0 auto        header, status, live preview
  .cc-scroll  flex: 1 1 auto; min-height: 0; overflow-y: auto
```

`min-height: 0` on the scrolling child is the part that actually makes this work: a flex
item defaults to `min-height: auto`, which refuses to shrink below its content, so
`overflow-y` would never engage and the whole panel would scroll instead. The preview is
additionally capped at `34vh`, otherwise a tall 4K frame pushes the controls off a short
window.

## Ribbon registration order

`addRibbonIcon` used to be called after `await this.loadSettings()`. If settings loading
threw, the rest of `onload` never ran, so neither the ribbon icon nor the commands were
registered, and the plugin looked installed but dead.

The settings load is now wrapped in `try/catch` with a defaults fallback, and the view and
ribbon icon are registered immediately afterwards, before any command.

## UI module split

- `ui/controls-panel.ts` — the collapsible block, built from `getCapabilities()`
- `ui/presets-panel.ts` — saved camera states for the current device

The view keeps the stream, the debounce before `applyConstraints`, the readiness promise
and the capture flow. The panels receive a `t()` function and callbacks, so they stay free
of the plugin instance. This split was also defect prevention: a full rewrite of
`CameraView` once silently dropped `deletePreset`, leaving a dead button.

## Capture pipeline

```
getUserMedia, raced against a 5 s deadline
   -> captureStill()                      { blob, source: "still" | "frame" }
      still:  ImageCapture.takePhoto()    full-resolution image
      frame:  drawImage(video) -> JPEG    fallback when takePhoto refuses
   -> renderToPreset(blob, preset, fmt)   resize/margins + encode to the chosen format
   -> storageProvider.write(raw)          untouched capture under _raw/
   -> storageProvider.write(final)        what the note references
   -> autoInsert ? insertIntoGallery()    straight into the gallery callout
                 : CaptureSession.add()   thumbnail in the strip
```

## Deadlines, and why the app used to freeze

`getUserMedia` has no cancellation and no built-in timeout. When another application holds
a camera, Windows frequently neither grants nor rejects the request: the promise simply
never settles.

- `openStreamWithTimeout()` races the request against a 5 second timer and returns a
  discriminated `OpenOutcome`: `ok`, `busy` or `error`
- the pending request is **not abandoned on timeout**: if the device answers later, the
  stream is stopped immediately so the camera is not left locked invisibly
- on `busy` the caller skips the device entirely

`CameraView.onOpen()` deliberately does **not** await the connection: awaiting there blocks
`setViewState`, which blocks the workspace, which is the freeze.

## Incremental diagnostics report

The header lands on disk before the first camera is touched, the device list is flushed
after enumeration, and every camera block is flushed as soon as it is measured. While the
run is going, the file ends with a marker carrying `started:` and the last step reached; a
`Finished` section replaces it at the end, and an `Interrupted` section records the step if
the run throws. Marker format lives in `src/diagnostics-body.ts` with tests.

## Extension follows contents

`ImageCapture.takePhoto()` returns `image/png`, while the earlier code hardcoded a `.jpg`
extension. Two rules now hold: the extension of every written file comes from
`extForMime(blob.type)`, and when the chosen image format differs from what the camera
delivered, the still is re-encoded through a canvas first.

## Camera controls

`readControls()` maps `getCapabilities()` onto an explicit `CameraControls` shape, and the
panel builds itself from that object, so no slider can be shown for a control the camera
lacks. `applyControls()` writes through the `advanced` constraint set, which Chromium
requires for `pan`, `tilt`, `zoom`, `focusDistance` and `colorTemperature`. Slider movement
is debounced by 60 ms.

Exposure and ISO are deliberately absent: diagnostics on two Insta360 Link cameras showed
brightness, contrast, saturation, sharpness, colorTemperature, whiteBalanceMode, zoom, pan,
tilt, focusDistance and focusMode, but no exposureMode, exposureTime or iso.

## Naming

`{note} ({date} {time}) №{index}` by default. The index is derived from files on disk, so it
survives restarts and manual renames; a collision still produces `-2` rather than an
overwrite. `[ ] # | ^` and emoji are stripped because they break wikilinks; characters
illegal on Windows are replaced.

### Why the default index separator is not `#`

A live run produced `Note (2026-12-06 20-05-19) -1.jpg` twice: the sanitizer replaces `#`
with `-`, so `#{index}` became `-1`, and the index lookup searched for `#(\d+)`, never
matched, and returned 1 forever. `#` cannot be preserved because it breaks every wikilink
embed. `migrateSettings()` repairs stored templates on load, because changing the default
alone never reaches existing users.

## Known constraints

- `deviceId` changes between sessions, after a replug and after driver updates; the
  persisted profile key is `label`
- constraints are `ideal`, so a device that cannot do the requested resolution still
  connects
- digital zoom is a sensor crop
- one application per camera: the capture panel holds the device, so diagnostics skips it
