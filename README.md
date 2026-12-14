[English](#english) | [Русский](#russian) | [繁體中文](#zh-hant)

---

<a id="english"></a>

# Camera 360Link

Capture photos from a webcam and insert them straight into your Obsidian notes.
Built for desk and overhead setups, where the camera stays in a fixed position and
you photograph things on the table in front of it.

The plugin keeps a persistent capture panel open, so a series of photos can be taken
without reopening a dialog, reviewed in a thumbnail strip, and inserted into the note
in one action.

The current release is **0.8.16**. [ROADMAP.md](ROADMAP.md) lists what shipped and what
is planned.

<a id="en-toc"></a>

## Table of contents

1. [What it is](#en-what)
2. [Installation](#en-install)
   - [With BRAT](#en-install-brat)
   - [Manually](#en-install-manual)
   - [Upgrading from an earlier version](#en-install-upgrade)
   - [From source](#en-install-source)
3. [Using the panel](#en-usage)
   - [Taking photos](#en-capture)
   - [The gallery callout](#en-gallery)
   - [Framing presets](#en-framing)
   - [PTZ control](#en-ptz)
   - [Hotkeys and encoders](#en-hotkeys)
4. [Where files go](#en-files)
   - [File name template](#en-files-names)
   - [Image format and quality](#en-files-format)
   - [WebDAV storage](#en-files-webdav)
5. [Settings](#en-settings)
6. [Camera notes](#en-notes)
7. [Diagnostics and bug reports](#en-diagnostics)
   - [The diagnostics report](#en-diag-report)
   - [The insertion debug note](#en-diag-insert)
   - [Bug reports](#en-diag-bugs)
8. [Further reading](#en-more)
9. [Licence](#en-licence)

<a id="en-what"></a>

## What it is

A capture panel for the right sidebar, a gallery format for the note, and a PTZ
remote for the camera, in one plugin.

- **Side panel, not a modal**: shoot the whole series, then insert once
- **Camera power button**: release the device when idle, the panel stays open
- **Reset to defaults**: one click undoes a stray digital zoom, centres the gimbal, restores auto focus and white balance
- **PTZ block** with arrow buttons, **Reset PTZ** and a zoom slider, shown only for the axes the camera reports
- **Five position presets** for pan, tilt and zoom, each reachable by number and cycled with Next / Previous
- **External controllers**: eleven palette commands to bind to a Ulanzi D200 key or a Logitech Craft Crown
- **Wheel control over the preview**: wheel is zoom, `Shift` is pan, `Alt` is tilt, axes can be inverted
- **Burst mode**: every frame goes straight into the note, with a flash and a counter
- **Framing presets that crop**: eight aspects, the file never carries black bars
- **Optional preset pack** with the real proportions of cases and cartridges (4th–9th generation)
- **Preset by folder**: the frame switches automatically when a note from a configured folder opens
- **Framing selector in the panel**, right under the preview, with a live frame overlay
- **Clean gallery**: photos in two columns, no callout title, background or border
- **Delete with a choice**: remove only the link, or the link and the files, photo and raw original
- **Multi-select**: pick several photos at once and delete them in one pass
- **Nothing opens by itself**: the panel appears on demand, and the camera only when you press the power button
- **Folder rule opens the panel, never the camera**: a note inside a configured folder can bring the panel up, and the device still waits for you
- **Pinned preview** with an optional rule-of-thirds grid and centre cross
- **Quick zoom** `−` / `+` over the preview, without opening the full controls
- **Inline buttons inside a note**: `camera-actions` block with *Quick Capture* and *Camera Setup*
- **Ready-made note template**: one block to copy, a file to drop into the template folder, or a **Template** button in the panel
- **Auto-insert**: photos can go straight into a gallery section instead of the side panel
- **Fill gallery from folder files**: re-attaches an existing shoot without re-taking it
- **Reliable insertion**: verified against the note file, works even when the focus is in the side panel
- **Compression quality slider**: 70–100% for JPEG and WebP, one place for the whole library
- **Optional WebDAV destination** for a NAS on the LAN, alongside the vault
- **Multiple cameras** with label-based profiles; `deviceId` is not stable between sessions
- **Virtual device filtering**: OBS, NVIDIA Broadcast and vendor virtual cameras hidden by default
- **`ImageCapture.takePhoto()`** for a full-resolution still, with a visible fallback to a video frame
- **Camera controls** built strictly from `getCapabilities()`: pan, tilt, zoom, focus, white balance, brightness, contrast
- **Camera presets**: save PTZ, focus and white balance under a name and restore in one click
- **Image format**: JPEG, WebP or PNG, and the saved extension always matches the real contents
- **Raw plus processed**: originals kept in `_raw/`
- **Ribbon icon at startup**, no need to run a command first
- **Interface in English and Russian**
- **Never freezes**: the single camera open has a thirty second window, and a device held by another application is named as such
- **One manual attempt**: the power button sends exactly one request, with no fallback to other cameras and no automatic retry
- **Bug reports on demand**: technical camera logs can be sent to the plugin tracker, off by default

<a id="en-install"></a>

## Installation

A plugin is three ready files: `main.js`, `manifest.json`, `styles.css`, attached to
each release. Node.js is only needed to build the bundle, and the build runs on GitHub
Actions, so nothing has to be installed locally.

The plugin id is `camera-link`, so Obsidian keeps it in
`<Vault>/.obsidian/plugins/camera-link/`.

<a id="en-install-brat"></a>

### With BRAT (recommended, updates automatically)

1. Install **BRAT** from the Obsidian community plugins
2. `Ctrl+P` → `BRAT: Add a beta plugin for testing`
3. Enter `San4ez-Pun4ez/obsidian-camera-360link`
4. Enable **Camera 360Link** in Settings → Community plugins

<a id="en-install-manual"></a>

### Manually

1. Open [Releases](https://github.com/San4ez-Pun4ez/obsidian-camera-360link/releases)
2. Download `main.js`, `manifest.json` and `styles.css` from the latest release
3. Put them in `<Vault>/.obsidian/plugins/camera-link/`
4. Enable the plugin in Settings → Community plugins

<a id="en-install-upgrade"></a>

### Upgrading from an earlier version

The plugin id changed twice, and the community catalog is the reason: the word
`obsidian` is reserved there, and an id may contain only lowercase letters and
hyphens, so digits are not allowed either.

| Release | Plugin folder |
|---|---|
| 0.7.2 and earlier | `.obsidian/plugins/obsidian-camera-360link/` |
| 0.7.3 | `.obsidian/plugins/camera-360link/` |
| 0.7.4 and later | `.obsidian/plugins/camera-link/` |

Settings live in `data.json` inside the plugin folder, so the new id starts empty.
Copy `data.json` once from the folder you used before into
`.obsidian/plugins/camera-link/`, then disable and remove the old folder.

<a id="en-install-source"></a>

### From source

```bash
git clone https://github.com/San4ez-Pun4ez/obsidian-camera-360link.git
cd obsidian-camera-360link
npm install
npm run build     # tsc + production bundle -> main.js
npm test          # unit tests, Obsidian not required
npm run dev       # watch build
```

<a id="en-usage"></a>

## Using the panel

<a id="en-capture"></a>

### Taking photos

Open the panel from the ribbon icon, the command palette, or the **📷 Quick Capture**
button inside a note. The preview stays pinned at the top while the settings below it
scroll, so the framing is always visible while the gimbal is being nudged.

The panel opens with the camera **off**: the device list is filled in, but no video is
requested. Press **Turn camera on** to open the device you selected. Picking another
camera in the list only changes the selection — it activates nothing.

| Control | What it does |
|---|---|
| **Take photo** (or `Space`) | one frame, added to the session strip |
| **Burst** | every frame goes straight into the note, with a flash and a counter |
| **Insert into note** | writes the whole session into the gallery section |
| **Template** | writes the `camera-actions` block and an empty gallery into the note |
| **Clear session** | empties the strip and resets the burst counter |
| **Turn camera off / on** | releases the device without closing the panel |
| **Refresh** | re-enumerates the cameras, asks for permission again |
| **Grid** | rule-of-thirds grid and centre cross over the preview |

Inside the panel, `Space` takes a photo. Typing in a field or pressing space on a
button does not trigger a capture.

#### Camera power

The camera is opened by one action only: the **power button** in the panel, or the
command **Turn the camera on or off** bound to a hotkey. Nothing else starts it — not
loading Obsidian, not loading the plugin, not opening a note, not opening the panel,
and not picking a camera in the device list.

One press sends **one** request, for the selected camera only:

| Step | What happens |
|---|---|
| The request | `safe-start`: the selected `deviceId`, 1280×720 and 30 fps as `ideal` values, no audio |
| The wait | thirty seconds. A request that has not answered by then is reported as a timeout |
| On success | the live track is renegotiated to the requested resolution through `applyConstraints` with an eight second window; if that fails, the session continues at 720p |
| On failure | the browser's own failure is shown (`NotAllowedError`, `NotReadableError`, `OverconstrainedError`, `Timeout`); there is no fallback to another camera and no automatic second attempt |
| Turning it off | tracks are stopped at once; a stream that still arrives afterwards is ignored and stopped on the spot |

Pressing the shutter while the camera is off does not open it silently: the plugin
asks you to turn the camera on first.

| Setting | Default | Behaviour |
|---|---|---|
| Open the panel for notes from listed folders | off | opening such a note opens the panel; the camera stays off |
| Turn the camera off when leaving those folders | off | switching outside the list releases a running camera |

The folder list is a multiline field, one folder per line, for example
`📦 Моя коллекция`. Subfolders are included automatically, and a sibling with a
shared prefix (`Projects` versus `ProjectsOld`) does not match.

The plugin touches no hardware in the background: at startup it reads the settings and
registers the view, the commands and the two workspace events, and that is all. A
folder rule can open the panel; the camera still waits for the power button.

#### Camera controls

Built from what the connected track actually reports, so a camera without PTZ shows no
PTZ sliders or arrows.

| Control | Notes |
|---|---|
| Pan, tilt | gimbal position, applied through `applyConstraints` |
| Zoom | reported in device units; on many cameras this is a sensor crop |
| Focus mode and distance | Auto / Manual, distance as a percentage of the device range |
| White balance mode and temperature | Auto / Manual, kelvin within the device range |
| Brightness, contrast | when exposed |

**Reset to defaults** sits at the bottom of the block, and **Reset PTZ** at the top of
the PTZ block. Both remove a digital zoom (`100` on percentage devices, `1` on
multiplier devices), centre pan and tilt, and return focus and white balance to
automatic — the fastest fix for a session that started soft because of one stray zoom
click.

Exposure time and ISO are deliberately absent: browsers do not expose them for UVC
cameras, even on hardware whose vendor software can set them.

Camera presets save pan, tilt, zoom, focus and white balance under a name and restore
them in one click. They are bound to the camera **label**, because ids change between
sessions.

#### Insertion that survives the side panel

Clicking a button in the panel moves focus away from the editor, so
`getActiveViewOfType(MarkdownView)` returns `null`. The target is resolved through a
short chain of fallbacks, in order:

1. the note that owns the clicked button (`ctx.sourcePath`)
2. the genuinely active markdown view
3. `workspace.activeEditor`, which keeps pointing at the last editor even while focus
   is in a side panel
4. the open leaf of the note remembered as last active (`file-open` tracking)
5. a direct write to the file through `vault.process()`, which needs no view at all

The edit goes through `editor.replaceRange` when a live editor exists, so the cursor
and the undo history survive. The outcome is then verified by **reading the note
file**, not the editor buffer: a buffer can accept a change that Obsidian never
saves, which is exactly how a photo once reported "inserted" while the gallery stayed
empty.

#### Inline buttons in a note

````markdown
```camera-actions
```
````

| Button | Action |
|---|---|
| 📷 Quick Capture | takes a photo right away and writes it into the gallery section of the current note |
| 🎛️ Camera Setup | opens the side panel to adjust gimbal, zoom and focus |

#### Ready-made note template

A whole note can be laid out in advance: the heading, the button block and an empty
gallery section, so the very first frame already has somewhere to go.

````markdown
# Note title

```camera-actions
```

## 📸 Photos

> [!cc-gallery]
````

Copy the block with the copy button right here, on the plugin page inside Obsidian or
on GitHub, and paste it into an empty note. To keep it as an Obsidian template
instead, download the file and drop it into the template folder of the vault:

- [templates/camera-note-template.md](templates/camera-note-template.md) — the file in this repository
- [raw download](https://raw.githubusercontent.com/San4ez-Pun4ez/obsidian-camera-360link/main/templates/camera-note-template.md) — save it as it is

How it works:

1. the `camera-actions` block draws the capture panel right inside the note: **Quick Capture** and **Camera Setup**
2. the **first** `> [!cc-gallery]` found wins, under any heading, and every new photo is written into it
3. with no such block anywhere in the file, the plugin creates the gallery section at the end of the note by itself

The same layout is one click away during a shoot: **Template** sits in the panel action
row, next to *Take photo* and *Insert into note*, and writes the `camera-actions` block
and an empty gallery section into the note you are working in, at the cursor. The same
action is the command **Insert note template (buttons and gallery)**, so it can be bound
to a hotkey. In reading view, where there is no cursor, the markup is appended to the
end of the file instead.

Pressing it twice is harmless: only the half a note is missing is written. A note that
already has the block and the gallery is reported as such instead of gaining a second
`> [!cc-gallery]`, which would never receive a photo — only the first callout is used.

<a id="en-gallery"></a>

### The gallery callout

With **Auto-insert capture into note** enabled, every photo is written straight into
the gallery section. The section body is a callout, but the plugin CSS removes its
chrome completely — no title bar, no background, no border, no padding — so all that
is left in the note is a two column grid of photographs:

```markdown
## 📸 Фотография моей копии

> [!cc-gallery]
> ![[Camera Captures/PlayStation 1/текен 3 №1.jpg|400]]
>
> ![[Camera Captures/PlayStation 1/текен 3 №2.jpg|400]]
```

#### The parameters that matter

| Part | Rule |
|---|---|
| `> [!cc-gallery]` | the only supported type; matched case-insensitively, can be empty |
| Callout title | allowed but never shown — the CSS hides the title bar, so it is not a heading |
| Heading above it | free text, any level, any emoji; a **callout already present wins** over the configured heading |
| `>` between photos | required, not cosmetic: Obsidian joins consecutive quoted lines into one paragraph, and a grid places one item per paragraph |
| `\|400` in the embed | per-photo width, from **Embed width** (0 inserts links with no size) |
| `![[…]]` vs `![…](…)` | both work; the wikilink keeps the width and the click behaviour |
| Number of callouts | only the **first** one in the document receives photos |

A callout is used because its body is still parsed as markdown, which keeps
`![[...]]` embeds working while giving the grid one stable parent. Plain embeds in a
section cannot be turned into a grid reliably.

#### Removing one photo

Hover a photo and a `×` appears in its corner. Clicking it asks how to delete:

| Choice | The note | The files |
|---|---|---|
| **Remove from note only** | the link disappears | stay in `Camera Captures` and `_raw/` |
| **Remove from note and disk** | the link disappears | moved to the Obsidian trash, photo and raw original |

The safe choice matters: a photo can be wrong for one note while still worth
keeping, for another note or for re-rendering from the raw original. The separator
left behind is cleaned up, so no empty gap accumulates.

#### Removing several photos

Hover the gallery and press **Select photos** in its corner:

1. every photo gets a checkbox, and clicking a photo toggles it
2. a compact bar appears with **Selected: N**, **Delete selected (N)** and
   **Clear selection**
3. the dialog offers the same two modes, now applied to the whole batch in a single
   write to the note

If the batch was a mistake, "remove from note only" leaves the files where they were,
so a wrong selection costs one undo of the note rather than twenty files.

#### Filling the gallery from the folder

`Fill gallery from folder files` rescues a shoot whose photos never reached the note:

1. it scans `Camera Captures/<note folder>/`
2. keeps the files whose name contains the note title, so another note's photos are
   never pulled in
3. orders them by the `№N` index, numerically (`№2` before `№10`)
4. inserts the ones the note does not mention yet, in one write

Running it twice is harmless. With WebDAV selected the command reports that the share
cannot be listed instead of scanning the vault and finding nothing.

<a id="en-framing"></a>

### Framing presets

A preset selects a region of the capture, and the saved file takes the size of that
region:

| Preset | 3840×2160 capture becomes | Kept |
|---|---|---|
| Original | 3840×2160 | the whole frame |
| 16:9 | 3840×2160 | nothing, the sensor is already 16:9 |
| 9:16 | 1215×2160 | a vertical strip in the middle |
| 4:3 | **2880×2160** | full height, 480 px cut from each side |
| 3:4 | 1620×2160 | full height, a taller crop |
| 3:2 | 3240×2160 | full height, narrower crop than 4:3 |
| 2:3 | 1440×2160 | full height, portrait |
| 1:1 | 2160×2160 | full height, a square in the middle |

Both orientations are listed because the camera is mounted in a fixed position: a
cartridge lying on the table and a box standing up need different crops.

Nothing is painted behind the photo, so a preset can never produce black or coloured
bars. `Original` keeps the camera's own frame and resolution, and a capture smaller
than the preset long side is never upscaled.

The selector sits **directly under the preview** rather than in the settings tab: the
aspect changes between "shoot the box" and "shoot the disc", and a switch that hides
its own result breaks the rhythm of a shoot. A dashed frame is drawn over the preview
so the crop is visible before the shutter.

> The framing presets are *aspects* (eight of them, plus the optional pack). The five
> **position presets** — pan, tilt and zoom — are a different list and live in the PTZ
> section below.

#### Optional pack: boxes and cartridges

**Add box and cartridge presets (4th–9th generation)**, off by default, appends the
exact proportions of real media to the selector. The millimetres in the name are the
physical size of the object, and the crop aspect is derived from them.

| Preset | Size | Aspect |
|---|---|---|
| Jewel Case (PS1/Saturn/DC) | 142×125 mm | 1.136 |
| DVD Case (PS2/Xbox/Wii) | 135×190 mm | 0.711 |
| Blu-ray Case (PS3/PS4/PS5/Xbox One) | 135×171 mm | 0.789 |
| Switch Case | 105×170 mm | 0.618 |
| Longbox / Mega Drive Box | 125×178 mm | 0.702 |
| Retro Box (SNES/N64) | 180×126 mm | 1.429 |
| Handheld Box (GB/GBA/DS/3DS) | 126×126 / 137×124 mm | 1.000 |
| Optical Disc (CD/DVD/BD) | ⌀ 120 mm | 1.000 |
| Cartridge N64 | 115×70 mm | 1.643 |
| Cartridge SNES/SFC | 136×86 mm | 1.581 |
| Cartridge Mega Drive | 108×68 mm | 1.588 |
| Cartridge GBA | 60×36 mm | 1.667 |
| Cartridge GB/GBC | 58×65 mm | 0.892 |

The pack is computed, not stored: turning the toggle off really removes those
entries, and turning it back on restores them in the same order.

#### Preset by folder

Settings → **Preset by folder** holds a list of `folder → preset` rules. When a note
opens, the active framing preset switches to the rule of its folder:

- subfolders inherit the rule of their parent
- the most specific folder wins, so `Collection/PlayStation 1` overrides `Collection`
- a sibling with a shared prefix does not match: `PlayStation 2` does not catch
  `PlayStation 2 Beta`
- a rule pointing at a pack preset only fires while the pack is on

The selector under the preview and the frame overlay are refreshed immediately, and
a change is announced with a short notice.

<a id="en-ptz"></a>

### PTZ control

The PTZ block sits directly under the preview: an arrow pad, **Reset PTZ**, a zoom
slider and five preset chips. Each part is rendered only when the connected track
reports that axis, so a fixed webcam shows no arrow pad at all instead of buttons
the driver would reject.

#### The step, and why it is fractional

One click is a share of the range the camera reports, set in
**Settings → PTZ and external controllers**:

| Setting | Default | Bounds |
|---|---|---|
| Zoom step | 2 % | 0.1 % … 25 % |
| Pan and tilt step | 0.5 % | 0.1 % … 25 % |

Percentages rather than raw units, because the same camera family reports zoom as
`1..4` on one driver and `100..400` on another, and pan as `-522000..522000` on an
Insta360 Link. A fixed number of units would be a third of a percent on one machine
and a quarter of the range on the other.

The step is **fractional on purpose**: one percent of that million-unit pan range is a
jump nobody can fine-tune past, so the sliders move in tenths (`0.1`, `0.2`, `0.5`)
and the value is clamped to one decimal. The driver's own minimum step always wins, so
a click can never be rounded down to nothing, and the result is trimmed of its floating
tail (`0.1 + 0.2` is `0.30000000000000004`, which some UVC drivers reject outright).

Each axis can be inverted, for a dial that turns the opposite way to what you expect.

#### Position presets 1–5

Five slots, renamed in **Settings → Position presets 1–5**; the position itself is
captured with **Save current position** in the panel. `Next Preset` and
`Previous Preset` wrap around and skip empty slots, so a single key bound to Next
always moves the camera and never lands on a slot that would do nothing.

<a id="en-hotkeys"></a>

### Hotkeys and encoders

Obsidian plugins cannot subscribe to a rotation event: a Ulanzi D200 key or a
Logitech Craft Crown profile can only send a hotkey, and a hotkey runs a command. So
the whole PTZ surface is exposed as separate commands, one per direction, and you
bind them in **Settings → Hotkeys**.

| Command | Purpose |
|---|---|
| Open capture panel | shows the side panel with the live preview |
| Take a photo | captures with the camera that is already on; with the camera off it says so instead of opening it |
| Insert session photos into note | writes the session gallery into the note |
| Fill gallery from folder files | adds the note's photos already on disk, in `№N` order |
| Insert note template (buttons and gallery) | writes the `camera-actions` block and an empty gallery section into the active note |
| Turn the camera on or off | toggles the video stream without touching the panel |
| Run camera diagnostics (report to note) | writes a technical report to the vault |
| Zoom In (Step) / Zoom Out (Step) | one zoom step, for a dial or a key |
| Pan Left (Step) / Pan Right (Step) | one horizontal step |
| Tilt Up (Step) / Tilt Down (Step) | one vertical step |
| Reset PTZ | centres the gimbal and drops the digital zoom |
| Next Preset / Previous Preset | walks the five position slots, skipping empty ones |
| Apply Preset 1 … 5 | jumps to one slot directly |

| Controller gesture | Command |
|---|---|
| dial up / key | `Zoom In (Step)` |
| dial down / key | `Zoom Out (Step)` |
| `Shift` + dial, or two keys | `Pan Left (Step)` / `Pan Right (Step)` |
| `Alt` + dial, or two keys | `Tilt Up (Step)` / `Tilt Down (Step)` |
| single key | `Reset PTZ` |
| repeating key | `Next Preset` / `Previous Preset` |
| five keys | `Apply Preset 1` … `Apply Preset 5` |

A fast spin produces a hundred events a second, and a UVC driver answers one
`applyConstraints` at a time over USB. Sending a request per click is how a camera
stalls. The plugin therefore sums the clicks per axis and sends **one** constraint
per flush, 70 ms apart, so the camera only ever visits the position you aimed at and
never the ninety-nine in between. The panel's wheel and the palette commands use two
separate queues: a Crown spin and a Stream Deck key are different devices and must
not cancel each other.

Both the sliders and the arrows in the panel follow a hotkey press immediately, so you
can see where the camera really is.

#### Wheel over the preview

| Gesture | Axis |
|---|---|
| wheel | zoom |
| `Shift` + wheel | pan |
| `Alt` + wheel | tilt |

`Ctrl` and `Cmd` are left to Obsidian. The note behind the panel never scrolls while
the pointer is over the preview, and the whole gesture can be switched off in the
settings.

#### Burst mode

The **Burst** toggle in the action row changes what the shutter does: instead of
collecting photos in the session strip and waiting for *Insert*, every frame is
written into the note immediately, numbered by the usual `№N` index. The preview
flashes once per frame (`cc-flash`, a CSS animation, not an inline style) and the
footer keeps a count of the frames taken since the session was cleared. The panel
itself never loses focus, which is the point: a burst is shot with one hand on the
camera and one on the shutter.

Burst is a setting, so it survives a restart. Clearing the session resets the
counter.

<a id="en-files"></a>

## Where files go

```
Camera Captures/
  My Project/
    Note title (2026-01-01 10-00-00) №1.jpg
  _raw/
    My Project/
      Note title (2026-01-01 10-00-00) №1.png
```

With the WebDAV backend the same structure is created under the configured folder on
the server, with the same per-note subfolder.

<a id="en-files-names"></a>

### File name template

Default: `{note} ({date} {time}) №{index}`

| Placeholder | Value |
|---|---|
| `{note}` | the note title, sanitized |
| `{date}` | `YYYY-MM-DD` |
| `{time}` | `HH-mm-ss` |
| `{index}` | next free number for this note in this folder, starting at 1 |
| `{tag}` | the quick tag selected at capture time, if any |

**Do not use `#` before the index.** It is legal on disk but breaks every wikilink
embed, because Obsidian reads `![[file#1.jpg]]` as "file, heading 1.jpg". The default
uses the numero sign `№`. Recognized markers are `№N`, `#N`, `(N)` and a trailing
`-N`.

<a id="en-files-format"></a>

### Image format and quality

| Format | Behaviour |
|---|---|
| JPEG (default) | quality from the slider, roughly 0.70–1.00 |
| WebP | smaller for the same visual quality |
| PNG | lossless, ignores the quality slider, largest by far |

**JPEG / WebP compression quality** is one slider for the whole library, 70% to 100%,
default 95%. It overrides the value stored inside the framing preset. 95% looks
lossless on photographs; below 85% the weight drops quickly and artefacts appear on
text and labels.

<a id="en-files-webdav"></a>

### WebDAV storage

By default photos are written into the vault. **Settings → Storage backend** can
point them at a WebDAV share on the LAN instead, for a NAS or a small home server:

| Setting | Meaning |
|---|---|
| Server URL | the WebDAV endpoint, for example `https://nas.local:5006/camera` |
| User name | leave empty for a share that allows guest access |
| Password | masked field, see the note below |
| Folder on the server | created automatically, including its parents |
| Connection test | one `PROPFIND` with the URL and credentials above |

A base URL is required for WebDAV to be used at all: with the backend set to WebDAV
and the URL empty, the plugin writes into the vault rather than losing a photo.

> **Honest note 1: WebDAV cannot be listed.** The storage interface reads a folder
> synchronously, and a WebDAV directory listing is not available synchronously. With
> WebDAV selected, `canList` is `false`, so **Fill gallery from folder files** and the
> `№N` counter only look at the local vault, and the collision check cannot fire: a
> second photo with the same name **overwrites** the first on the server. The command
> says so instead of pretending it worked.

> **Honest note 2: the password is stored in plain text.** Login and password live in
> `data.json` inside the plugin folder, unencrypted, like every Obsidian plugin
> setting. That is acceptable for a share on your own LAN; it is not acceptable for a
> server on the open internet. Use a dedicated account on the NAS with access to the
> photo folder only, not a personal one.

Uploads go through `requestUrl` from the Obsidian API, which is CORS-free. Every
ancestor folder is created with `MKCOL` before a `PUT`, because a PUT into a missing
collection is answered with 409 by every server worth using.

<a id="en-settings"></a>

## Settings

| Setting | Default | Purpose |
|---|---|---|
| Language | Auto | Interface language |
| Captures folder | `Camera Captures` | root folder, created automatically |
| Raw subfolder | `_raw` | untouched captures |
| Group by note folder | on | mirror the note's parent folder |
| File name template | `{note} ({date} {time}) №{index}` | naming |
| Image format | JPEG | JPEG, WebP or PNG |
| JPEG / WebP compression quality | 95% | one slider for the whole library |
| Insertion mode | At the cursor | cursor or anchor |
| Link format | wikilink | `![[file|width]]` or `![name](path)` |
| Embed width | 400 | 0 inserts links with no size |
| Auto-insert capture into note | off | write photos into the gallery |
| Gallery heading | auto | `## Gallery` / `## Галерея` by language |
| Fill the gallery from the captures folder | — | button, same as the command |
| Open the panel for notes from listed folders | off | the panel opens, the camera stays off |
| Folders that open the panel | empty | one folder per line |
| Turn the camera off when leaving those folders | off | release a running camera elsewhere |
| Requested resolution | `3840x2160` | ideal constraints |
| Show virtual cameras | off | list OBS, NVIDIA Broadcast and similar |
| Show alignment grid | on | grid and cross over the preview |
| Framing preset | Original | eight aspects, cropped |
| Add box and cartridge presets | off | thirteen media presets with real proportions |
| Preset by folder | empty | rules `folder → preset`, applied when a note opens |
| Zoom step | 2% | one encoder click, as a share of the device range |
| Pan and tilt step | 0.5% | same, for pan and tilt |
| Invert zoom / pan / tilt | off | for a dial that turns the other way |
| Wheel over the preview | on | zoom, `Shift` pan, `Alt` tilt |
| Position presets 1–5 | empty | names for the five slots |
| Burst mode | off | every frame goes into the note |
| Storage backend | Vault | Vault or WebDAV |
| WebDAV URL, user, password, folder | empty | the remote destination |
| Quick tags | empty | your own buttons in the panel |
| Blur warning threshold | 12 | 0 disables the check |
| Probe virtual cameras during diagnostics | off | saves ~30 s |
| Write the insertion debug note | off | temporary diagnostics in the vault root |
| Send a bug report automatically when the camera fails | **off** | opt-in, see below |
| Bug report endpoint | empty | empty means the plugin's own endpoint |
| Server URL | empty | optional local processing server |

<a id="en-notes"></a>

## Camera notes

- Turn off vendor auto-framing and tracking while shooting a series
- Lock exposure and white balance, otherwise colour drifts between photos
- Avoid digital zoom: it crops the sensor. If one slipped in, use **Reset to defaults**
  or **Reset PTZ**
- Vendor features implemented as proprietary XU controls are not reachable from a
  browser context
- **One camera, one application.** If the panel holds the device, diagnostics skips it
- A crop cannot invent pixels: `4:3` on a 16:9 sensor keeps 75% of the width
- A PTZ command needs a running camera: with the panel closed, the command says so
  instead of queueing a step that goes nowhere
- The camera stays off until you press the power button, by design: nothing starts it
  on load, on a note change or from a folder rule
- One press is one request with a thirty second window; a slow answer is measured once,
  not averaged over a sequence of attempts

<a id="en-diagnostics"></a>

## Diagnostics and bug reports

<a id="en-diag-report"></a>

### The diagnostics report

`Run camera diagnostics (report to note)` writes **Camera 360Link Diagnostics.md** to
the vault. For every probeable camera it records the granted resolution,
`getSettings()`, `getCapabilities()`, whether `takePhoto()` is available, and the size,
format and timing of a still versus a video frame. The header names the version of the
plugin that produced the report, read from `manifest.json`.

Virtual cameras are skipped by default. The run walks the cameras one after another,
and each one is probed with the same single attempt the panel uses: thirty seconds and
no fallback. The report is written incrementally: the header with `started:` lands on
disk before the first camera, every camera block is flushed as soon as it is measured,
and a trailing marker records the last step, so a run that hangs still shows where it
stopped. Nothing is probed unless you run the command.

<a id="en-diag-insert"></a>

### The insertion debug note

**Write the insertion debug note** is off by default. When enabled, every capture that
tries to reach a note rewrites `Camera 360Link Insert Debug.md` in the vault root with
the chosen note, the plan, the text the note received, and the length of both the
editor buffer and the file. Turn it back off after the investigation.

<a id="en-diag-bugs"></a>

### Bug reports

**Nothing is collected or sent by default.** The plugin keeps a technical event log in
memory for the running session only — it is never written into the vault — and it
leaves the machine only when you turn the switch on.

The switch is **Settings → Diagnostics and bug reports → Send a bug report
automatically when the camera fails**, and it is off on a fresh install. Once it is on,
two buttons appear next to it:

| Control | What it does |
|---|---|
| **Send report** | posts the current buffer, then retries whatever the queue has been holding, and reports the total. Use it right after a failure, before restarting Obsidian |
| **Copy to clipboard** | puts the same markdown on the clipboard, so it can be pasted into a message by hand |

With the switch on, a camera that fails to open reports itself in the background, and
the panel confirms it with a short notice. The same failure is reported at most once
per fifteen minutes: a camera that fails on every press of the power button would
otherwise file an issue per click.

#### What a report contains

- plugin version and `apiVersion` of the running Obsidian
- the operating system, from `Platform` (`Windows`, `macOS`, `Linux`, mobile or desktop)
- the camera list: `label`, whether the device is virtual, and the first eight
  characters of the `deviceId`
- the constraint set of the single start attempt, with the device id shortened
- how long that attempt took and what came out of it
- the Electron and Chromium versions of the renderer, or `unavailable` when the build does not expose them
- the `DOMException` name and message, in the browser's own words
- PTZ queue results and storage write errors

#### What it never contains

**No note titles, no note contents, no file paths, no setting values.** A photo path,
a folder name or anything you typed remains in the vault; the buffer only holds what
the camera and the plugin did. The exact list above is part of the report template, so
the claim is visible in the issue itself.

#### The thirty second window

The single open has a **thirty second** window, and the renegotiation to the requested
resolution gets eight more. That is the whole budget: there is no ladder any more, so a
slow renderer is measured once instead of being inferred from a second silence.

A timeout is reported as a timeout. The plugin does not claim that the driver, the
antivirus, the network or the renderer is to blame: it says the camera did not answer
within thirty seconds and that the button can be pressed again.

#### Endpoint and the queue of undelivered reports

| Item | Behaviour |
|---|---|
| **Bug report endpoint** | empty means the plugin's own endpoint. Change it only when the receiver moves; the address has to start with `http://` or `https://` |
| **Undelivered reports** | a report the endpoint refused is kept and retried later; five at most, the oldest dropped first |
| **Automatic retry** | every fifteen minutes, and only while the debug switch is on; a retry that sends nothing stays silent apart from the debug log |
| **Send report** | posts the current buffer and then drains the queue, so one press shows the total |

The queue and the endpoint field arrived in 0.8.16. The receiving side is the
maintainer's own infrastructure: this repository documents the contract the plugin
speaks — a `POST` with a JSON body and an `X-Bug-Token` header — not a promise that a
particular address is reachable from your network right now.

#### Open item: the live check of 0.8.16

The single manual attempt was written from issue #12 and from the Electron report about
a request that answered after 16.7 seconds. It has **not** yet been accepted on the
Windows laptop that produced that report, so treat it as unverified there: the timeout
may belong to that machine's media stack, to an application holding the device, or to
something else entirely. A fresh report from that machine is what will settle it.

<a id="en-more"></a>

## Further reading

- [DESIGN.md](DESIGN.md) — why the gallery is a callout, why insertion verifies the file, why a preset crops instead of padding
- [ROADMAP.md](ROADMAP.md) — what shipped in every release and what comes next
- [templates/camera-note-template.md](templates/camera-note-template.md) — the note template as a file
- [Releases](https://github.com/San4ez-Pun4ez/obsidian-camera-360link/releases) — the built `main.js`, `manifest.json` and `styles.css`

<a id="en-licence"></a>

## Licence

MIT

---

<a id="russian"></a>

# Camera 360Link

Съёмка с веб-камеры и вставка снимков прямо в заметки Obsidian.
Плагин рассчитан на настольную и потоковую съёмку, когда камера закреплена
неподвижно и вы фотографируете предметы на столе перед ней.

Панель съёмки остаётся открытой, поэтому серию снимков можно сделать без повторного
открытия окна, просмотреть в ленте превью и вставить в заметку одним действием.

Текущая версия — **0.8.16**. Что уже вышло и что планируется, описано в
[ROADMAP.md](ROADMAP.md).

<a id="ru-toc"></a>

## Содержание

1. [Что это](#ru-what)
2. [Установка](#ru-install)
   - [Через BRAT](#ru-install-brat)
   - [Вручную](#ru-install-manual)
   - [Обновление с прежних версий](#ru-install-upgrade)
   - [Из исходников](#ru-install-source)
3. [Работа с панелью](#ru-usage)
   - [Съёмка](#ru-capture)
   - [Галерея-каллout](#ru-gallery)
   - [Пресеты кадрирования](#ru-framing)
   - [Управление PTZ](#ru-ptz)
   - [Горячие клавиши и энкодеры](#ru-hotkeys)
4. [Куда попадают файлы](#ru-files)
   - [Шаблон имени файла](#ru-files-names)
   - [Формат и качество изображения](#ru-files-format)
   - [WebDAV-хранилище](#ru-files-webdav)
5. [Настройки](#ru-settings)
6. [Замечания по камерам](#ru-notes)
7. [Диагностика и баг-репорты](#ru-diagnostics)
   - [Отчёт диагностики](#ru-diag-report)
   - [Отладочная заметка о вставке](#ru-diag-insert)
   - [Баг-репорты](#ru-diag-bugs)
8. [Что читать дальше](#ru-more)
9. [Лицензия](#ru-licence)

<a id="ru-what"></a>

## Что это

Панель съёмки в правом сайдбаре, формат галереи для заметки и пульт PTZ для камеры —
в одном плагине.

- **Панель в сайдбаре, а не модалка**: снимаешь серию, вставляешь одной кнопкой
- **Кнопка включения камеры**: камера освобождается в простое, панель остаётся открытой
- **Сброс к стандарту**: одно нажатие убирает случайный цифровой зум, ставит подвес в центр, возвращает автофокус и авто-баланс белого
- **Блок PTZ** со стрелками, кнопкой **«Сбросить PTZ»** и ползунком зума — только для тех осей, которые отдаёт камера
- **Пять пресетов положения** (поворот, наклон, зум) с переходом по номеру и перебором «Следующий / Предыдущий»
- **Внешние контроллеры**: одиннадцать команд палитры для привязки к клавише Ulanzi D200 или крутилке Logitech Craft
- **Управление колесом над превью**: колесо — зум, `Shift` — поворот, `Alt` — наклон, оси можно инвертировать
- **Режим серии**: каждый кадр сразу уходит в заметку, со вспышкой превью и счётчиком
- **Пресеты кадрирования обрезают**: восемь соотношений, в файле не бывает чёрных полей
- **Опциональный пакет пресетов** с точными пропорциями коробок и картриджей (4–9 поколения)
- **Пресет по папке**: кадр переключается автоматически при открытии заметки из настроенной папки
- **Переключатель кадра в панели**, прямо под превью, с рамкой поверх картинки
- **Чистая галерея**: фото в две колонки, без заголовка каллoutа, фона и рамки
- **Удаление с выбором**: убрать только ссылку или ссылку вместе с файлами и оригиналом
- **Массовое выделение**: отметить несколько снимков и удалить их разом
- **Само ничего не открывается**: панель появляется по требованию, а камера — только по кнопке включения
- **Правило по папке открывает панель, но не камеру**: заметка из настроенной папки может поднять панель, устройство всё равно ждёт тебя
- **Закреплённое превью** с сеткой третей и перекрестием
- **Быстрый зум** `−` / `+` поверх превью, без раскрытия полного блока управления
- **Кнопки прямо в заметке**: блок `camera-actions` с «Быстрым снимком» и «Настройкой камеры»
- **Готовый шаблон заметки**: один блок для копирования, файл в папку шаблонов или кнопка **«Шаблон»** в панели
- **Авто-вставка**: снимки могут уходить сразу в раздел галереи
- **Дозаполнение галереи по папке**: уже снятая серия подтягивается без пересъёмки
- **Надёжная вставка**: результат проверяется по файлу заметки, работает даже когда фокус в боковой панели
- **Ползунок качества сжатия**: 70–100% для JPEG и WebP, одна настройка на всю библиотеку
- **Опциональное WebDAV-хранилище** для NAS в локальной сети, наряду с волтом
- **Несколько камер** с профилями по `label`; `deviceId` между сессиями меняется
- **Фильтр виртуальных устройств**: OBS, NVIDIA Broadcast и виртуальные камеры производителей скрыты по умолчанию
- **`ImageCapture.takePhoto()`** для полноразмерного стилла, с видимым откатом на кадр из потока
- **Управление камерой** строго по `getCapabilities()`: поворот, наклон, зум, фокус, баланс белого, яркость, контраст
- **Пресеты камеры**: сохранить подвес, фокус и баланс белого под именем и вернуть одним нажатием
- **Формат изображения**: JPEG, WebP или PNG, расширение всегда совпадает с содержимым
- **Оригинал плюс обработанный файл**: сырьё в `_raw/`
- **Иконка на ленте при запуске**, не нужно сначала вызывать команду
- **Интерфейс на английском и русском**
- **Не зависает**: у одиночного открытия камеры есть окно в тридцать секунд, а устройство, занятое другим приложением, так и называется
- **Одна ручная попытка**: кнопка включения отправляет ровно один запрос, без перехода на другие камеры и без автоповтора
- **Баг-репорты по запросу**: технические логи камеры можно отправить в трекер плагина, по умолчанию выключено

<a id="ru-install"></a>

## Установка

Плагин — это три готовых файла: `main.js`, `manifest.json`, `styles.css`, прикреплённые
к каждому релизу. Node.js нужен только для сборки бандла, а сборка идёт на GitHub
Actions, поэтому локально ничего устанавливать не требуется.

Идентификатор плагина — `camera-link`, поэтому Obsidian хранит его в
`<Волт>/.obsidian/plugins/camera-link/`.

<a id="ru-install-brat"></a>

### Через BRAT (рекомендуется, обновляется само)

1. Установи **BRAT** из магазина плагинов Obsidian
2. `Ctrl+P` → `BRAT: Add a beta plugin for testing`
3. Введи `San4ez-Pun4ez/obsidian-camera-360link`
4. Включи **Camera 360Link** в Настройках → Сторонние плагины

<a id="ru-install-manual"></a>

### Вручную

1. Открой [Releases](https://github.com/San4ez-Pun4ez/obsidian-camera-360link/releases)
2. Скачай `main.js`, `manifest.json` и `styles.css` из последнего релиза
3. Положи в `<Волт>/.obsidian/plugins/camera-link/`
4. Включи плагин в Настройках → Сторонние плагины

<a id="ru-install-upgrade"></a>

### Обновление с прежних версий

Идентификатор плагина менялся дважды, и причина — правила каталога сообщества: слово
`obsidian` в id запрещено, а сам id может состоять только из строчных латинских букв и
дефисов, поэтому цифры тоже нельзя.

| Версия | Папка плагина |
|---|---|
| 0.7.2 и раньше | `.obsidian/plugins/obsidian-camera-360link/` |
| 0.7.3 | `.obsidian/plugins/camera-360link/` |
| 0.7.4 и позже | `.obsidian/plugins/camera-link/` |

Настройки лежат в `data.json` внутри папки плагина, поэтому с новым id они начнутся с
чистого листа. Скопируй `data.json` один раз из прежней папки в
`.obsidian/plugins/camera-link/`, после чего старую папку отключи и удали.

<a id="ru-install-source"></a>

### Из исходников

```bash
git clone https://github.com/San4ez-Pun4ez/obsidian-camera-360link.git
cd obsidian-camera-360link
npm install
npm run build     # tsc + production bundle -> main.js
npm test          # тесты, Obsidian не нужен
npm run dev       # сборка на лету
```

<a id="ru-usage"></a>

## Работа с панелью

<a id="ru-capture"></a>

### Съёмка

Панель открывается иконкой на ленте, из палитры команд или кнопкой **📷 Быстрый снимок**
внутри заметки. Превью закреплено сверху, а настройки под ним прокручиваются, поэтому
кадр видно всё время, пока двигаешь подвес.

Панель открывается с **выключенной** камерой: список устройств заполняется, но запрос
видео не отправляется. Нажми **«Включить камеру»**, чтобы открыть выбранное устройство.
Выбор другой камеры в списке меняет только выбор — ничего не активирует.

| Элемент | Что делает |
|---|---|
| **Снять** (или `Space`) | один кадр, добавляется в ленту сессии |
| **Серия** | каждый кадр сразу уходит в заметку, со вспышкой и счётчиком |
| **Вставить в заметку** | записывает всю сессию в раздел галереи |
| **Шаблон** | пишет в заметку блок `camera-actions` и пустую галерею |
| **Очистить сессию** | очищает ленту и сбрасывает счётчик серии |
| **Выключить / включить камеру** | освобождает устройство, не закрывая панель |
| **Обновить** | заново перечисляет камеры и запрашивает доступ |
| **Сетка** | сетка третей и перекрестие поверх превью |

Внутри панели `Space` делает снимок. Ввод текста в поле или пробел на кнопке снимок
не запускает.

#### Питание камеры

Камеру открывает ровно одно действие: **кнопка включения** в панели или команда
**«Включить или выключить камеру»**, привязанная к горячей клавише. Больше ничего её не
запускает — ни загрузка Obsidian, ни загрузка плагина, ни открытие заметки, ни
открытие панели, ни выбор камеры в списке устройств.

Одно нажатие отправляет **один** запрос, только для выбранной камеры:

| Шаг | Что происходит |
|---|---|
| Запрос | `safe-start`: выбранный `deviceId`, 1280×720 и 30 fps как `ideal`, без звука |
| Ожидание | тридцать секунд. Если ответа нет, это показывается как таймаут |
| При успехе | живой трек пересогласовывается до запрошенного разрешения через `applyConstraints` с окном в восемь секунд; если не удалось, сессия остаётся на 720p |
| При отказе | показывается ошибка браузера (`NotAllowedError`, `NotReadableError`, `OverconstrainedError`, `Timeout`); перехода на другую камеру и второго автоматического запроса нет |
| При выключении | треки останавливаются сразу; поток, который придёт позже, игнорируется и гасится на месте |

Нажатие затвора при выключенной камере не открывает её скрыто: плагин просит сначала
включить камеру.

| Настройка | По умолчанию | Поведение |
|---|---|---|
| Открывать панель для заметок из указанных папок | выкл | открытие такой заметки открывает панель; камера остаётся выключенной |
| Выключать камеру при выходе из этих папок | выкл | переход в заметку вне списка освобождает работающую камеру |

Список папок — многострочное поле, по одной папке на строку, например
`📦 Моя коллекция`. Вложенные подпапки учитываются автоматически, а соседняя папка с
общим префиксом (`Projects` и `ProjectsOld`) не совпадёт.

Железо в фоне плагин не трогает: при старте он читает настройки и регистрирует
представление, команды и два события рабочей области — и всё. Правило по папке может
открыть панель, но камера всё равно ждёт нажатия кнопки включения.

#### Управление камерой

Строится по тому, что реально сообщает подключённый трек, поэтому камера без подвеса
не покажет ни ползунков PTZ, ни стрелок.

| Параметр | Замечания |
|---|---|
| Поворот, наклон | положение подвеса, применяется через `applyConstraints` |
| Зум | в единицах устройства; на многих камерах это кроп сенсора |
| Режим и дистанция фокуса | Авто / Вручную, дистанция в процентах диапазона |
| Режим и температура баланса белого | Авто / Вручную, кельвины в пределах диапазона |
| Яркость, контраст | если отдаются |

**Сбросить к стандарту** — внизу блока, **«Сбросить PTZ»** — в шапке блока PTZ. Обе
убирают цифровой зум (`100` на устройствах с процентами, `1` на устройствах с
множителем), ставят поворот и наклон в центр и возвращают фокус и баланс белого в
авто — это самое быстрое лечение сессии, которая началась мягко из-за случайного клика
по зуму.

Выдержки и ISO здесь намеренно нет: браузеры не отдают их для UVC-камер, даже если
фирменный софт умеет их менять.

Пресеты камеры сохраняют подвес, зум, фокус и баланс белого под именем и возвращают
одним нажатием. Привязаны к **метке** камеры, потому что id меняется между сессиями.

#### Вставка, которая переживает уход фокуса

Клик по кнопке в панели уводит фокус из редактора, поэтому
`getActiveViewOfType(MarkdownView)` возвращает `null`. Цель определяется цепочкой
откатов по порядку:

1. заметка, в которой нажата кнопка (`ctx.sourcePath`)
2. действительно активное markdown-представление
3. `workspace.activeEditor`, который продолжает указывать на последний редактор
4. открытая вкладка заметки, запомненной как последняя активная
5. прямая запись в файл через `vault.process()`, которой представление не нужно вовсе

Если живой редактор есть, правка идёт через `editor.replaceRange`, поэтому позиция
курсора и история отмены сохраняются. Дальше результат проверяется **чтением файла
заметки**, а не буфера редактора: буфер может принять правку, которую Obsidian так и не
сохранит — именно так снимок однажды отчитался «вставлено», а галерея осталась пустой.

#### Кнопки прямо в заметке

````markdown
```camera-actions
```
````

| Кнопка | Действие |
|---|---|
| 📷 Быстрый снимок | сразу делает кадр и записывает его в раздел галереи текущей заметки |
| 🎛️ Настройка камеры | открывает правую панель для настройки подвеса, зума и фокуса |

#### Готовый шаблон заметки

Всю заметку можно разметить заранее: заголовок, блок кнопок и пустой раздел галереи,
чтобы первому же кадру было куда попасть.

````markdown
# Название заметки

```camera-actions
```

## 📸 Фотографии

> [!cc-gallery]
````

Скопируй блок кнопкой копирования прямо здесь, на странице плагина в Obsidian или на
GitHub, и вставь в пустую заметку. Если удобнее держать это шаблоном Obsidian, скачай
файл и положи его в папку шаблонов волта:

- [templates/camera-note-template.md](templates/camera-note-template.md) — файл в этом репозитории
- [скачать raw](https://raw.githubusercontent.com/San4ez-Pun4ez/obsidian-camera-360link/main/templates/camera-note-template.md) — сохранить как есть

Как это работает:

1. блок `camera-actions` рисует панель съёмки прямо в заметке: **Быстрый снимок** и **Настройка камеры**
2. побеждает **первый** найденный `> [!cc-gallery]` — под любым заголовком, и все новые снимки пишутся в него
3. если такого блока в файле нет, плагин сам создаст раздел галереи в конце заметки

Та же разметка ставится из панели: кнопка **«Шаблон»** в ряду действий пишет блок
`camera-actions` и пустой раздел галереи в текущую заметку, в позицию курсора. Это же
действие есть в палитре команд — **«Вставить шаблон заметки (кнопки и галерея)»**, так
что его можно повесить на горячую клавишу. В режиме чтения, где курсора нет, разметка
дописывается в конец файла.

Нажатие дважды безвредно: пишется только та половина, которой в заметке нет. Если блок
и галерея уже на месте, плагин так и сообщает вместо того, чтобы добавить второй
`> [!cc-gallery]`, в который всё равно не попадёт ни один снимок — используется только
первый каллout.

<a id="ru-gallery"></a>

### Галерея-каллout

Когда включена настройка **Сразу вставлять снимок в заметку**, каждый кадр пишется
сразу в раздел галереи. Содержимое раздела хранится в виде каллoutа, но CSS плагина
полностью убирает его оформление — заголовок, фон, рамку и отступы — поэтому в заметке
остаётся только сетка фотографий в две колонки:

```markdown
## 📸 Фотография моей копии

> [!cc-gallery]
> ![[Camera Captures/PlayStation 1/текен 3 №1.jpg|400]]
>
> ![[Camera Captures/PlayStation 1/текен 3 №2.jpg|400]]
```

#### Параметры, которые важны

| Часть | Правило |
|---|---|
| `> [!cc-gallery]` | единственный поддерживаемый тип; регистр не важен, блок может быть пустым |
| Заголовок каллoutа | допустим, но не виден — CSS скрывает шапку, поэтому это не заголовок раздела |
| Заголовок над блоком | любой, любого уровня и с любым эмодзи; **уже существующий каллout важнее** настроенного заголовка |
| `>` между фото | обязателен: Obsidian склеивает соседние цитируемые строки в один абзац, а сетка размещает один элемент на абзац |
| `\|400` во вставке | ширина конкретного фото, берётся из **«Ширина вставки»** (0 — ссылки без размера) |
| `![[…]]` и `![…](…)` | работают оба; wikilink сохраняет ширину и поведение клика |
| Число каллoutов | снимки получает только **первый** в документе |

Каллout нужен потому, что его содержимое всё ещё разбирается как markdown: вставки
`![[...]]` работают, а сетка получает один стабильный родительский элемент. Обычные
вставки в разделе нельзя надёжно превратить в сетку.

#### Удаление одного снимка

Наведи курсор на фото — в углу появится `×`. По клику плагин спрашивает, **как**
удалять:

| Выбор | Заметка | Файлы |
|---|---|---|
| **Убрать только из заметки** | ссылка исчезает | остаются в `Camera Captures` и `_raw/` |
| **Удалить из заметки и с диска** | ссылка исчезает | уезжают в корзину Obsidian вместе с оригиналом |

Безопасный вариант важен: снимок может быть неудачным для одной заметки, но нужным для
другой или для пересборки из оригинала. Осиротевший разделитель удаляется, поэтому
пустые промежутки не накапливаются.

#### Удаление нескольких снимков

Наведи курсор на галерею и нажми **«Выбрать несколько»** в её углу:

1. у каждого фото появляется чекбокс, а клик по самому фото переключает выбор
2. снизу возникает компактная панель с **«Выбрано: N»**, **«Удалить выбранные (N)»** и
   **«Снять выделение»**
3. окно подтверждения предлагает те же два способа, теперь для всей пачки одной
   записью в заметку

Если выделение оказалось ошибкой, «убрать только из заметки» оставляет файлы на месте:
цена ошибки — один откат заметки, а не двадцать файлов.

#### Дозаполнение галереи по папке

Команда **Дозаполнить галерею по файлам папки** спасает серию, чьи снимки не дошли до
заметки:

1. сканирует `Camera Captures/<папка заметки>/`
2. оставляет файлы, в имени которых есть заголовок заметки, поэтому чужие фото не
   подмешиваются
3. сортирует по номеру `№N` как по числу (`№2` раньше `№10`)
4. вставляет те, которых в заметке ещё нет, одной записью

Повторный запуск безвреден. Когда выбрано WebDAV, команда сообщает, что папку на
сервере перечислить нельзя, вместо того чтобы просканировать волт и ничего не найти.

<a id="ru-framing"></a>

### Пресеты кадрирования

Пресет выбирает область кадра, и сохранённый файл получает её размер:

| Пресет | Снимок 3840×2160 превращается в | Что остаётся |
|---|---|---|
| Original | 3840×2160 | весь кадр |
| 16:9 | 3840×2160 | ничего, матрица уже 16:9 |
| 9:16 | 1215×2160 | вертикальная полоса по центру |
| 4:3 | **2880×2160** | вся высота, по 480 px срезано с боков |
| 3:4 | 1620×2160 | вся высота, более высокий кроп |
| 3:2 | 3240×2160 | вся высота, кроп уже, чем 4:3 |
| 2:3 | 1440×2160 | вся высота, портрет |
| 1:1 | 2160×2160 | вся высота, квадрат по центру |

Оба направления в списке потому, что камера закреплена: картридж, лежащий на столе, и
коробка, стоящая вертикально, требуют разного кропа.

Под фото ничего не дорисовывается, поэтому пресет не может дать чёрных или цветных
полей. `Original` сохраняет родной кадр камеры, а снимок меньше длинной стороны пресета
никогда не растягивается.

Селектор стоит **прямо под превью**, а не в настройках: соотношение меняется между
«снять коробку» и «снять диск», и переключатель, который прячет собственный результат,
ломает ритм съёмки. Поверх превью рисуется рамка, поэтому кроп видно до затвора.

> Пресеты кадрирования — это *соотношения* (восемь штук плюс опциональный пакет). Пять
> **пресетов положения** — поворот, наклон, зум — это другой список, он описан в разделе
> PTZ ниже.

#### Опциональный пакет: коробки и картриджи

Тумблер **«Добавить пресеты коробок и картриджей (4–9 поколения)»** по умолчанию
выключен. При включении в селектор добавляются точные пропорции реальных носителей:
миллиметры в названии — физический размер объекта, из них и считается аспект кропа.

| Пресет | Размер | Аспект |
|---|---|---|
| Jewel Case (PS1/Saturn/DC) | 142×125 мм | 1.136 |
| DVD Case (PS2/Xbox/Wii) | 135×190 мм | 0.711 |
| Blu-ray Case (PS3/PS4/PS5/Xbox One) | 135×171 мм | 0.789 |
| Switch Case | 105×170 мм | 0.618 |
| Longbox / Mega Drive Box | 125×178 мм | 0.702 |
| Retro Box (SNES/N64) | 180×126 мм | 1.429 |
| Handheld Box (GB/GBA/DS/3DS) | 126×126 / 137×124 мм | 1.000 |
| Optical Disc (CD/DVD/BD) | ⌀ 120 мм | 1.000 |
| Cartridge N64 | 115×70 мм | 1.643 |
| Cartridge SNES/SFC | 136×86 мм | 1.581 |
| Cartridge Mega Drive | 108×68 мм | 1.588 |
| Cartridge GBA | 60×36 мм | 1.667 |
| Cartridge GB/GBC | 58×65 мм | 0.892 |

Пакет вычисляется, а не хранится: при выключении эти пункты действительно исчезают, при
включении возвращаются в том же порядке.

#### Автовыбор пресета по папке

В настройках есть раздел **«Автовыбор пресета по папке»** — список правил
`папка → пресет`. При открытии заметки активный пресет кадрирования переключается на
правило её папки:

- вложенные подпапки наследуют правило родителя
- более конкретная папка побеждает: `Коллекция/PlayStation 1` перекрывает `Коллекция`
- соседняя папка с общим префиксом не совпадает: `PlayStation 2` не ловит `PlayStation 2 Beta`
- правило на пресет из пакета срабатывает только когда пакет включён

Селектор под превью и рамка обновляются сразу, а о переключении сообщает короткое
уведомление.

<a id="ru-ptz"></a>

### Управление PTZ

Блок PTZ стоит прямо под превью: крестовина стрелок, **«Сбросить PTZ»**, ползунок
зума и пять чипов пресетов. Каждая часть рисуется только тогда, когда подключённый
трек отдаёт эту ось, поэтому у фиксированной веб-камеры не будет крестовины — вместо
кнопок, которые драйвер всё равно отвергнет.

#### Шаг и почему он дробный

Один щелчок — это доля диапазона, который сообщает камера. Настраивается в
**Настройки → PTZ и внешние контроллеры**:

| Настройка | По умолчанию | Границы |
|---|---|---|
| Шаг зума | 2 % | 0.1 % … 25 % |
| Шаг поворота и наклона | 0.5 % | 0.1 % … 25 % |

Проценты, а не единицы, потому что одно семейство камер отдаёт зум как `1..4` на одном
драйвере и как `100..400` на другом, а поворот у Insta360 Link — `-522000..522000`.
Фиксированное число единиц было бы третью процента на одной машине и четвертью
диапазона на другой.

Шаг **дробный намеренно**: один процент от миллионного диапазона поворота — это прыжок,
через который не подстроиться, поэтому ползунки двигаются десятыми (`0.1`, `0.2`,
`0.5`), а значение округляется до одного знака после запятой. Минимальный шаг драйвера
всегда важнее, так что щелчок не может округлиться в ноль; результат обрезается от
плавающего хвоста (`0.1 + 0.2` — это `0.30000000000000004`, и некоторые UVC-драйверы
такое просто отвергают).

Каждую ось можно инвертировать — это для крутилки, которая вращается не в ту сторону,
к которой ты привык.

#### Пресеты положения 1–5

Пять слотов, имена задаются в **Настройки → Пресеты положения 1–5**, а положение
снимается кнопкой **«Сохранить текущее положение»** в панели. «Следующий пресет» и
«Предыдущий пресет» идут по кругу и пропускают пустые слоты, поэтому одна клавиша,
привязанная к «Следующему», всегда двигает камеру и никогда не попадает в слот, где
ничего не произойдёт.

<a id="ru-hotkeys"></a>

### Горячие клавиши и энкодеры

Подписаться на вращение плагин не может: клавиша Ulanzi D200 или профиль Logitech
Craft умеют отправлять только горячую клавишу, а она запускает команду. Поэтому вся
поверхность PTZ разложена на отдельные команды, по одной на направление, и ты
привязываешь их в **Настройки → Горячие клавиши**.

| Команда | Назначение |
|---|---|
| Открыть панель съёмки | показывает панель с живым превью |
| Сделать снимок | снимает уже включённой камерой; при выключенной так и говорит, а не включает её |
| Вставить снимки сессии в заметку | записывает галерею сессии в заметку |
| Дозаполнить галерею по файлам папки | добавляет уже снятые фото заметки по порядку `№N` |
| Вставить шаблон заметки (кнопки и галерея) | пишет в активную заметку блок `camera-actions` и пустой раздел галереи |
| Включить или выключить камеру | переключает видеопоток, не трогая панель |
| Диагностика камеры (отчёт в заметку) | пишет технический отчёт в волт |
| Зум ближе (шаг) / Зум дальше (шаг) | один шаг зума, для крутилки или клавиши |
| Поворот влево (шаг) / Поворот вправо (шаг) | один горизонтальный шаг |
| Наклон вверх (шаг) / Наклон вниз (шаг) | один вертикальный шаг |
| Сбросить PTZ | центр подвеса и снятие цифрового зума |
| Следующий пресет / Предыдущий пресет | перебор пяти слотов, пустые пропускаются |
| Применить пресет 1 … 5 | переход в конкретный слот |

| Жест контроллера | Команда |
|---|---|
| крутилка вверх / клавиша | `Зум ближе (шаг)` |
| крутилка вниз / клавиша | `Зум дальше (шаг)` |
| `Shift` + крутилка или две клавиши | `Поворот влево (шаг)` / `Поворот вправо (шаг)` |
| `Alt` + крутилка или две клавиши | `Наклон вверх (шаг)` / `Наклон вниз (шаг)` |
| одна клавиша | `Сбросить PTZ` |
| повторяющаяся клавиша | `Следующий пресет` / `Предыдущий пресет` |
| пять клавиш | `Применить пресет 1` … `Применить пресет 5` |

Быстрое вращение даёт сотню событий в секунду, а UVC-драйвер отвечает на один
`applyConstraints` за раз по USB. Запрос на каждый щелчок — это ровно то, от чего
камера залипает. Поэтому плагин суммирует щелчки по оси и отправляет **один**
constraint на пачку, с интервалом 70 мс: камера проходит только в ту позицию, куда ты
целился, и не посещает девяносто девять промежуточных. Колесо в панели и команды
палитры используют две разные очереди: вращение Crown и клавиша Stream Deck — разные
устройства, и они не должны гасить друг друга.

И ползунки, и стрелки в панели обновляются сразу после нажатия горячей клавиши, поэтому
видно, где камера находится на самом деле.

#### Колесо над превью

| Жест | Ось |
|---|---|
| колесо | зум |
| `Shift` + колесо | поворот |
| `Alt` + колесо | наклон |

`Ctrl` и `Cmd` остаются Obsidian. Заметка под панелью не прокручивается, пока курсор
над превью, а сам жест целиком отключается в настройках.

#### Режим серии (Burst)

Переключатель **«Серия»** в ряду действий меняет поведение затвора: вместо накопления
снимков в ленте сессии и ожидания кнопки «Вставить» каждый кадр сразу пишется в
заметку с обычным номером `№N`. Превью вспыхивает на каждом кадре (`cc-flash`, это
CSS-анимация, не inline-стиль), а внизу панели растёт счётчик кадров с момента
очистки сессии. Панель при этом не теряет фокус — в этом и смысл: серию снимают одной
рукой на камере, другой на затворе.

Режим — это настройка, поэтому он переживает перезапуск. Очистка сессии сбрасывает
счётчик.

<a id="ru-files"></a>

## Куда попадают файлы

```
Camera Captures/
  Мой проект/
    Заголовок заметки (2026-01-01 10-00-00) №1.jpg
  _raw/
    Мой проект/
      Заголовок заметки (2026-01-01 10-00-00) №1.png
```

С хранилищем WebDAV та же структура создаётся внутри настроенной папки на сервере, с
той же подпапкой заметки.

<a id="ru-files-names"></a>

### Шаблон имени файла

По умолчанию: `{note} ({date} {time}) №{index}`

| Подстановка | Значение |
|---|---|
| `{note}` | заголовок заметки, очищенный от недопустимых символов |
| `{date}` | `ГГГГ-ММ-ДД` |
| `{time}` | `ЧЧ-мм-сс` |
| `{index}` | следующий свободный номер для этой заметки в этой папке |
| `{tag}` | быстрая метка, выбранная при съёмке |

**Не ставь `#` перед номером.** На диске он допустим, но ломает каждую wikilink-вставку.
В шаблоне по умолчанию стоит знак номера `№`. Распознаются маркеры `№N`, `#N`, `(N)` и
`-N` в конце имени.

<a id="ru-files-format"></a>

### Формат и качество изображения

| Формат | Поведение |
|---|---|
| JPEG (по умолчанию) | качество из ползунка, примерно 0.70–1.00 |
| WebP | меньше при том же визуальном качестве |
| PNG | без сжатия, ползунок игнорирует, самый большой |

**Качество сжатия JPEG / WebP** — один ползунок на всю библиотеку, от 70% до 100%, по
умолчанию 95%. Он перекрывает значение из пресета кадрирования. 95% на фото выглядит
как без потерь; ниже 85% вес падает быстро, но на тексте и надписях появляются
артефакты.

<a id="ru-files-webdav"></a>

### WebDAV-хранилище

По умолчанию снимки пишутся в волт. **Настройки → Хранилище** умеют направить их в
WebDAV-папку в локальной сети — на NAS или домашний сервер:

| Настройка | Значение |
|---|---|
| Адрес сервера | точка входа WebDAV, например `https://nas.local:5006/camera` |
| Логин | пусто — для папки с гостевым доступом |
| Пароль | поле с маскировкой, см. заметку ниже |
| Папка на сервере | создаётся автоматически вместе с родительскими |
| Проверка соединения | один `PROPFIND` с адресом и логином выше |

Без адреса WebDAV не используется вовсе: если хранилище выбрано как WebDAV, а адрес
пуст, плагин запишет фото в волт, а не потеряет его.

> **Честная заметка 1: листинг с WebDAV недоступен.** Интерфейс хранилища читает папку
> синхронно, а листинг WebDAV синхронно получить нельзя. Когда выбрано WebDAV,
> `canList` равен `false`: **«Дозаполнить галерею по файлам папки»** и счётчик `№N`
> смотрят только в локальный волт, а проверка коллизий не срабатывает — второй снимок
> с тем же именем **перезапишет** первый на сервере. Команда так и говорит вместо
> того, чтобы делать вид, что всё сработало.

> **Честная заметка 2: пароль хранится открытым текстом.** Логин и пароль лежат в
> `data.json` внутри папки плагина, без шифрования, как любая настройка Obsidian. Это
> приемлемо для папки в собственной локальной сети и неприемлемо для сервера в
> открытом интернете. Заведи на NAS отдельный аккаунт с доступом только к папке с
> фото, а не используй личный.

Загрузка идёт через `requestUrl` из Obsidian API, без ограничений CORS. Каждая
родительская папка создаётся запросом `MKCOL` перед `PUT`, потому что PUT в
несуществующую коллекцию любой вменяемый сервер встречает кодом 409.

<a id="ru-settings"></a>

## Настройки

| Настройка | По умолчанию | Назначение |
|---|---|---|
| Язык | Авто | Язык интерфейса |
| Корневая папка для фото | `Camera Captures` | создаётся автоматически |
| Подпапка с оригиналами | `_raw` | необработанные снимки |
| Раскладывать по папке заметки | вкл | повторять папку заметки |
| Шаблон имени файла | `{note} ({date} {time}) №{index}` | именование |
| Формат изображения | JPEG | JPEG, WebP или PNG |
| Качество сжатия JPEG / WebP | 95% | один ползунок на всю библиотеку |
| Режим вставки | В позицию курсора | курсор или якорь |
| Формат ссылки | wikilink | `![[файл|ширина]]` или `![имя](путь)` |
| Ширина вставки | 400 | 0 — ссылки без размера |
| Сразу вставлять снимок в заметку | выкл | писать фото в галерею |
| Заголовок галереи | авто | `## Gallery` / `## Галерея` по языку |
| Дозаполнить галерею по папке | — | кнопка, то же, что команда |
| Открывать панель для заметок из указанных папок | выкл | панель открывается, камера остаётся выключенной |
| Папки, открывающие панель | пусто | по одной папке на строку |
| Выключать камеру при выходе из этих папок | выкл | освобождать работающую камеру вне списка |
| Запрашиваемое разрешение | `3840x2160` | ideal-ограничения |
| Показывать виртуальные камеры | выкл | показывать OBS, NVIDIA Broadcast и подобные |
| Показывать сетку выравнивания | вкл | сетка и перекрестие поверх превью |
| Пресет кадрирования | Original | восемь соотношений, с обрезкой |
| Добавить пресеты коробок и картриджей | выкл | тринадцать пресетов с реальными пропорциями |
| Автовыбор пресета по папке | пусто | правила `папка → пресет` при открытии заметки |
| Шаг зума | 2% | один щелчок энкодера как доля диапазона |
| Шаг поворота и наклона | 0.5% | то же для поворота и наклона |
| Инверсия зума / поворота / наклона | выкл | для крутилки, вращающейся в другую сторону |
| Колесо над превью | вкл | зум, `Shift` — поворот, `Alt` — наклон |
| Пресеты положения 1–5 | пусто | имена пяти слотов |
| Режим серии | выкл | каждый кадр сразу в заметку |
| Хранилище | Волт | Волт или WebDAV |
| WebDAV: адрес, логин, пароль, папка | пусто | удалённое хранилище |
| Быстрые метки | пусто | свои кнопки в панели |
| Порог предупреждения о смазе | 12 | 0 — отключить проверку |
| Опрашивать виртуальные камеры при диагностике | выкл | экономит ~30 с |
| Писать отладочную заметку о вставке | выкл | временная диагностика в корне волта |
| Автоматически отправлять баг-репорт при ошибке камеры | **выкл** | опционально, см. ниже |
| Endpoint баг-репортов | пусто | пусто — штатный endpoint плагина |
| Адрес сервера | пусто | опциональный локальный сервер обработки |

<a id="ru-notes"></a>

## Замечания по камерам

- Отключи фирменное авто-кадрирование и трекинг при съёмке серии
- Зафиксируй экспозицию и баланс белого, иначе цвет плавает от снимка к снимку
- Не используй цифровой зум: это кроп сенсора. Если он всё-таки включился, нажми
  **Сбросить к стандарту** или **«Сбросить PTZ»**
- Фирменные функции, реализованные проприетарными XU-контролами, из браузерного
  контекста недоступны
- **Одна камера — одно приложение.** Если панель держит устройство, диагностика
  пропустит его с пометкой
- Обрезка не выдумывает пиксели: `4:3` на матрице 16:9 оставляет 75% ширины
- Команде PTZ нужна работающая камера: при закрытой панели команда так и скажет,
  вместо того чтобы копить шаг, который никуда не уйдёт
- Камера остаётся выключенной, пока не нажмёшь кнопку включения, и это намеренно: её
  не запускает ни загрузка, ни смена заметки, ни правило по папке
- Одно нажатие — один запрос с окном в тридцать секунд; медленный ответ измеряется
  один раз, а не усредняется по серии попыток

<a id="ru-diagnostics"></a>

## Диагностика и баг-репорты

<a id="ru-diag-report"></a>

### Отчёт диагностики

Команда `Диагностика камеры (отчёт в заметку)` создаёт в волте файл
**Camera 360Link Diagnostics.md**. Для каждой проверяемой камеры записывается реально
выданное разрешение, `getSettings()`, `getCapabilities()`, доступность `takePhoto()`,
а также размер, формат и время стилла против кадра из видеопотока. В шапке отчёта
указывается версия плагина, взятая из `manifest.json`.

Виртуальные камеры по умолчанию не опрашиваются. Прогон идёт по камерам
последовательно, и каждая проверяется той же одиночной попыткой, что и в панели:
тридцать секунд и без откатов. Отчёт пишется по ходу прогона: шапка со строкой
`started:` попадает на диск до первой камеры, блок каждой камеры записывается сразу
после проверки, а маркер в конце фиксирует последний шаг, поэтому зависший прогон всё
равно показывает, где он остановился. Без запуска команды не опрашивается ничего.

<a id="ru-diag-insert"></a>

### Отладочная заметка о вставке

Настройка **Писать отладочную заметку о вставке** по умолчанию выключена. Если её
включить, каждая съёмка, которая пытается записать фото в заметку, перезаписывает в
корне волта файл `Camera 360Link Insert Debug.md`. После разбора настройку стоит
выключить обратно.

<a id="ru-diag-bugs"></a>

### Баг-репорты

**По умолчанию не собирается и не отправляется ничего.** Плагин держит технический
журнал событий в памяти на время сессии — он никогда не пишется в волт — и покидает
машину только тогда, когда ты сам включишь переключатель.

Переключатель — **Настройки → Диагностика и баг-репорты → Автоматически отправлять
баг-репорт при ошибке камеры**, на свежей установке он выключен. Когда он включён, рядом
появляются две кнопки:

| Кнопка | Что делает |
|---|---|
| **Отправить отчёт** | отправляет текущий буфер, затем дочищает очередь неотправленного и показывает общий итог. Жми сразу после ошибки, до перезапуска Obsidian |
| **Скопировать в буфер** | кладёт тот же markdown в буфер обмена, чтобы вставить его в сообщение вручную |

С включённым переключателем камера, которая не смогла открыться, отправляет отчёт сама,
а панель подтверждает это коротким уведомлением. Одна и та же ошибка отправляется не
чаще раза в пятнадцать минут: иначе камера, падающая на каждое нажатие кнопки
включения, заводила бы по одной Issue на клик.

#### Что попадает в отчёт

- версия плагина и `apiVersion` запущенного Obsidian
- операционная система из `Platform` (`Windows`, `macOS`, `Linux`, мобильная или десктоп)
- список камер: `label`, признак виртуального устройства и первые восемь символов `deviceId`
- набор constraints единственной попытки запуска, с укороченным id устройства
- сколько она длилась и чем закончилась
- версии Electron и Chromium у рендерера либо `unavailable`, если сборка их не отдаёт
- имя и сообщение `DOMException` словами браузера
- результаты очереди PTZ и ошибки записи в хранилище

#### Чего в отчёте нет

**Ни заголовков заметок, ни их содержимого, ни путей к файлам, ни значений настроек.**
Путь к фото, имя папки или любой набранный текст остаются в волте: в буфере только то,
что делали камера и плагин. Точный список выше — часть шаблона отчёта, поэтому это
утверждение видно прямо в Issue.

#### Окно в тридцать секунд

У одиночного открытия есть окно в **тридцать секунд**, и ещё восемь даётся на
пересогласование до запрошенного разрешения. Это весь бюджет: лестницы больше нет,
поэтому медленный рендерер измеряется один раз, а не выводится из второй тишины.

Таймаут так и называется таймаутом. Плагин не заявляет, что виноваты драйвер,
антивирус, сеть или рендерер: он говорит, что камера не ответила за тридцать секунд и
что кнопку можно нажать снова.

#### Endpoint и очередь неотправленного

| Элемент | Поведение |
|---|---|
| **Endpoint баг-репортов** | пусто — штатный endpoint плагина. Менять только при переносе приёмника; адрес должен начинаться с `http://` или `https://` |
| **Неотправленные отчёты** | отчёт, который приёмник не принял, сохраняется и повторяется позже; не больше пяти, самый старый вытесняется первым |
| **Автоматический повтор** | раз в пятнадцать минут и только при включённом `debugMode`; повтор, который ничего не отправил, молчит, кроме отладочного журнала |
| **Отправить отчёт** | отправляет текущий буфер и затем дочищает очередь, поэтому одно нажатие показывает общий итог |

Очередь и поле endpoint появились в 0.8.16. Принимающая сторона — инфраструктура
сопровождающего: этот репозиторий описывает контракт, на котором говорит плагин
(`POST` с JSON-телом и заголовком `X-Bug-Token`), а не гарантию, что конкретный адрес
доступен из твоей сети прямо сейчас.

#### Открытый пункт: живая проверка 0.8.16

Одиночная ручная попытка написана по issue #12 и по отчёту Electron о запросе,
который ответил через 16.7 секунды. На том самом Windows-ноутбуке она **ещё не
принята**, поэтому там её стоит считать непроверенной: таймаут может относиться к
медиа-стеку этой машины, к приложению, которое держит устройство, или к чему-то ещё.
Вопрос закроет свежий отчёт с этой машины.

<a id="ru-more"></a>

## Что читать дальше

- [DESIGN.md](DESIGN.md) — почему галерея сделана каллoutом, почему вставка проверяет файл, почему пресет обрезает, а не добавляет поля
- [ROADMAP.md](ROADMAP.md) — что вошло в каждый релиз и что дальше
- [templates/camera-note-template.md](templates/camera-note-template.md) — шаблон заметки файлом
- [Releases](https://github.com/San4ez-Pun4ez/obsidian-camera-360link/releases) — собранные `main.js`, `manifest.json` и `styles.css`

<a id="ru-licence"></a>

## Лицензия

MIT

---

<a id="zh-hant"></a>

## 繁體中文使用說明

> 介面目前只有英文與俄文兩種語言。下面提到的選單與設定名稱以英文為準，中文是說明；
> 你在 Obsidian 裡看到的是 `Settings → …` 那一串英文（俄文介面則顯示對應的俄文）。

<a id="zh-toc"></a>

### 目錄

1. [安裝](#zh-install)
2. [基本使用](#zh-basic)
3. [圖庫語法](#zh-gallery)
4. [取景預設](#zh-framing)
5. [PTZ 控制](#zh-ptz)
6. [快捷鍵](#zh-hotkeys)
7. [問題回報](#zh-bugs)

<a id="zh-install"></a>

### 安裝

這個外掛是三個現成的檔案：`main.js`、`manifest.json`、`styles.css`，每個版本都會附在
Release 裡。Node.js 只有在自行編譯時才需要，官方版本的編譯在 GitHub Actions 上完成，
所以本機不必安裝任何東西。

外掛 id 是 `camera-link`，Obsidian 會把它放在
`<你的儲存庫>/.obsidian/plugins/camera-link/`。

#### 從官方社群目錄安裝（建議）

1. 在 Obsidian 開啟 **Settings → Community plugins**（設定 → 社群外掛），關閉 Restricted mode
2. 按 **Browse**，搜尋 **Camera 360Link**
3. 按 **Install**，再按 **Enable**
4. 啟用後左側功能區會出現攝影機圖示，右側面板即為拍攝面板

裝在目錄裡的版本會自動收到更新提示：只要外掛還在目錄中，Obsidian 就會在釋出新版時
通知你更新。

#### 手動安裝

1. 開啟 [Releases](https://github.com/San4ez-Pun4ez/obsidian-camera-360link/releases)
2. 從最新版本下載 `main.js`、`manifest.json` 與 `styles.css`
3. 放進 `<你的儲存庫>/.obsidian/plugins/camera-link/`
4. 到 **Settings → Community plugins** 啟用 **Camera 360Link**

#### 從舊版升級

外掛 id 改過兩次，原因是官方目錄的規則：`obsidian` 這個字被保留，而 id 只能用小寫字母
與連字號，數字也不行。

| 版本 | 外掛資料夾 |
|---|---|
| 0.7.2 以前 | `.obsidian/plugins/obsidian-camera-360link/` |
| 0.7.3 | `.obsidian/plugins/camera-360link/` |
| 0.7.4 以後 | `.obsidian/plugins/camera-link/` |

設定值存在外掛資料夾裡的 `data.json`，換了 id 就等於從空白開始。把舊資料夾的
`data.json` 複製一次到 `.obsidian/plugins/camera-link/`，再停用並刪除舊資料夾即可。

<a id="zh-basic"></a>

### 基本使用

按左側功能區的攝影機圖示、從命令面板開啟，或點筆記裡的 **📷 Quick Capture** 按鈕，右側
就會出現拍攝面板。預覽固定在面板上方，下面的設定區可以獨立捲動，所以調整雲台時畫面上
一直看得到取景結果。

目前版本是 **0.8.16**。已發佈的內容與後續計畫請見 [ROADMAP.md](ROADMAP.md)。

面板打開時攝影機是 **關著的**：裝置清單會填好，但不會送出任何視訊請求。按
**Turn camera on** 才會開啟你選的那台裝置。在清單裡換選另一台攝影機只改變選擇，不會
啟用任何東西。

| 控制項 | 作用 |
|---|---|
| **Take photo**（或 `Space`） | 拍一張，放進下方的縮圖列 |
| **Burst**（連拍） | 每一張都直接寫進筆記，附閃光提示與張數計數 |
| **Insert into note** | 把整個拍攝工作階段寫進筆記的圖庫區塊 |
| **Template**（範本） | 在筆記裡寫入 `camera-actions` 區塊與一個空圖庫 |
| **Clear session** | 清空縮圖列並歸零連拍計數 |
| **Turn camera off / on** | 釋放裝置，但面板不關 |
| **Refresh** | 重新列出攝影機並再要一次權限 |
| **Grid** | 在預覽上顯示三分法格線與中央十字 |

在面板裡按 `Space` 就會拍一張。焦點在輸入框裡、或焦點在按鈕上時按空白鍵，則不會觸發
拍攝。

#### 攝影機電源

只有一個動作會開啟攝影機：面板上的 **電源按鈕**，或綁在快捷鍵上的
**Turn the camera on or off** 命令。其他任何情況都不會啟動它——載入 Obsidian、載入外掛、
開啟筆記、開啟面板、在裝置清單裡換選攝影機，全都不會。

按一次只送出 **一個** 請求，而且只針對選定的那台攝影機：

| 階段 | 會發生什麼 |
|---|---|
| 請求 | `safe-start`：選定的 `deviceId`、1280×720 與 30 fps 以 `ideal` 送出，不含音訊 |
| 等待 | 三十秒。時間到還沒回應就回報為逾時 |
| 成功 | 用 `applyConstraints` 把已開啟的視訊軌重新協商到設定的解析度，視窗八秒；協商失敗則整場維持 720p |
| 失敗 | 顯示瀏覽器自己的錯誤（`NotAllowedError`、`NotReadableError`、`OverconstrainedError`、`Timeout`）；不會換另一台攝影機，也不會自動再試一次 |
| 關閉 | 立刻停止所有視訊軌；之後才到的串流會被忽略並立即釋放 |

攝影機關著時按快門不會偷偷開啟它：外掛會先請你把攝影機打開。

| 設定（英文介面） | 預設 | 行為 |
|---|---|---|
| Open the panel for notes from listed folders | 關 | 開啟這類筆記時打開面板；攝影機仍然關著 |
| Turn the camera off when leaving those folders | 關 | 切換到清單外的筆記時釋放正在運作的攝影機 |

資料夾清單是逐行輸入的多欄位，例如 `📦 我的收藏`。子資料夾會自動納入，但共用前綴的
隔壁資料夾（`Projects` 與 `ProjectsOld`）不會被誤判。

外掛不會在背景碰硬體：啟動時只讀取設定、註冊視圖、命令與兩個工作區事件，如此而已。
資料夾規則可以幫你打開面板，攝影機還是等你按電源按鈕。

#### 攝影機控制

面板只顯示目前視訊軌真的回報的控制項，所以沒有 PTZ 的攝影機不會出現半個滑桿或箭頭。

| 控制項 | 說明 |
|---|---|
| Pan / Tilt（平移、傾斜） | 雲台位置，透過 `applyConstraints` 套用 |
| Zoom（變焦） | 以裝置單位回報；很多攝影機其實是感光元件裁切 |
| 對焦模式與距離 | Auto / Manual，距離以裝置範圍的百分比表示 |
| 白平衡模式與色溫 | Auto / Manual，克氏溫標在裝置範圍內 |
| 亮度、對比 | 裝置有提供時才出現 |

區塊最下方是 **Reset to defaults**，PTZ 區塊最上方是 **Reset PTZ**。兩者都會取消數位
變焦（百分比裝置回到 `100`，倍率裝置回到 `1`）、把平移與傾斜歸中，並把對焦與白平衡交回
自動——這是處理「按錯一次變焦、整場都軟掉」最快的方法。

快門時間與 ISO 刻意不做：瀏覽器不把這些值開放給 UVC 攝影機，即使原廠軟體設得動。

攝影機預設集可以把平移、傾斜、變焦、對焦與白平衡存成一個名字，一鍵還原。它們綁在
攝影機的 **標籤** 上，因為 `deviceId` 每次連線都可能不同。

#### 檔案放在哪裡

```
Camera Captures/
  我的專案/
    筆記標題 (2026-01-01 10-00-00) №1.jpg
  _raw/
    我的專案/
      筆記標題 (2026-01-01 10-00-00) №1.png
```

`Camera Captures` 是預設根資料夾，可以改；`_raw` 放未處理的原圖，方便日後用別的預設
重新輸出。選用 WebDAV 儲存時，同一個結構會建在你設定的伺服器資料夾裡。

<a id="zh-gallery"></a>

### 圖庫語法

開啟 **Auto-insert capture into note** 之後，每一張照片都會直接寫進筆記的圖庫區塊。那個
區塊其實是一個 Callout，但外掛的 CSS 把它的外觀整個拿掉——沒有標題列、沒有底色、沒有
邊框、沒有內距——所以筆記裡看到的只有兩欄的照片格：

```markdown
## 📸 我的收藏照

> [!cc-gallery]
> ![[Camera Captures/PlayStation 1/tekken 3 №1.jpg|400]]
>
> ![[Camera Captures/PlayStation 1/tekken 3 №2.jpg|400]]
```

#### 參數與規則

| 部分 | 規則 |
|---|---|
| `> [!cc-gallery]` | 唯一支援的型別；大小寫不拘，可以整個空著 |
| Callout 標題 | 可以寫，但永遠看不到——CSS 會隱藏標題列，所以它不是章節標題 |
| 上方標題 | 任何層級、任何 emoji 都可以；**文件中已有的 Callout 優先於**設定裡的標題 |
| 照片之間的 `>` | 不可省：Obsidian 會把連續的引用行併成同一個段落，而格線每個段落只放一個項目 |
| 嵌入裡的 `\|400` | 單張寬度，來自 **Embed width** 設定（0 表示不指定尺寸） |
| `![[…]]` 與 `![…](…)` | 兩種都支援；wikilink 會保留寬度與點擊行為 |
| Callout 數量 | 只有文件中 **第一個** 會收到照片 |

用 Callout 是因為它的內容仍照 markdown 解析：`![[...]]` 嵌入照樣運作，同時又給格線
一個穩定的父元素。純嵌入沒辦法可靠地變成格線。

#### 刪除單張照片

滑鼠移到照片上，角落會出現 `×`。按下後會問 **怎麼刪**：

| 選項 | 筆記 | 檔案 |
|---|---|---|
| **Remove from note only** | 連結消失 | 留在 `Camera Captures` 與 `_raw/` |
| **Remove from note and disk** | 連結消失 | 與原圖一起移到 Obsidian 的垃圾桶 |

安全的選項很重要：一張照片可能不適合這篇筆記，但還適合另一篇，或留著日後從原圖重新
輸出。移除後多出來的空行也會一併清掉，不會愈刪愈多空白。

#### 一次刪除多張

滑鼠移到圖庫上，按角落的 **Select photos**：

1. 每張照片出現勾選框，直接點照片也能切換選取
2. 下方出現一條精簡工具列：**Selected: N**、**Delete selected (N)**、**Clear selection**
3. 確認視窗提供同樣的兩種模式，整批只對筆記寫入一次

選錯了也不會痛：「只從筆記移除」把檔案留在原處，代價是復原一次筆記，而不是二十個檔案。

#### 從資料夾補齊圖庫

命令 **Fill gallery from folder files** 可以救回「照片在磁碟上、卻沒進筆記」的整場拍攝：

1. 掃描 `Camera Captures/<筆記所在資料夾>/`
2. 只留下檔名含有該筆記標題的檔案，不會把別篇的照片混進來
3. 依 `№N` 編號的數值排序（`№2` 排在 `№10` 前面）
4. 把筆記還沒提到的照片一次寫進去

重複執行沒有副作用。選用 WebDAV 時，命令會直接說明伺服器端無法列目錄，而不是掃了本機
儲存庫然後什麼都沒找到。

<a id="zh-framing"></a>

### 取景預設

預設決定「留下哪一塊畫面」，存檔尺寸就是那一塊的尺寸，因此照片裡永遠不會有黑邊。

| 預設 | 3840×2160 會變成 | 保留範圍 |
|---|---|---|
| Original | 3840×2160 | 整個畫面 |
| 16:9 | 3840×2160 | 不動，感光元件本來就是 16:9 |
| 9:16 | 1215×2160 | 正中央的直條 |
| 4:3 | **2880×2160** | 全高，左右各切掉 480 px |
| 3:4 | 1620×2160 | 全高，較高的裁切 |
| 3:2 | 3240×2160 | 全高，比 4:3 窄一點 |
| 2:3 | 1440×2160 | 全高，直式 |
| 1:1 | 2160×2160 | 全高，中央正方形 |

兩種方向都列出來，是因為攝影機固定不動：躺在桌上的卡匣與立起來的紙盒需要不同的裁切。

預設選擇器放在 **預覽正下方**，而不是設定頁：拍攝途中會在「拍盒子」與「拍光碟」之間
切換比例，跑去設定頁切會打斷節奏，而且看不到結果。預覽上會畫出取景框，按下快門前就
知道會裁掉哪裡。

> 取景預設是 *畫面比例*（八種，外加選用的擴充組）。五個 **位置預設**——平移、傾斜、
> 變焦——是另一份清單，放在下面的 PTZ 章節。

#### 選用擴充組：紙盒與卡匣

**Add box and cartridge presets (4th–9th generation)** 預設關閉。開啟後會把真實媒體的
精確比例加進選擇器，名稱裡的公釐就是物件的實際尺寸，比例由它換算而來。

| 預設 | 尺寸 | 比例 |
|---|---|---|
| Jewel Case（PS1/Saturn/DC） | 142×125 mm | 1.136 |
| DVD 盒（PS2/Xbox/Wii） | 135×190 mm | 0.711 |
| Blu-ray 盒（PS3/PS4/PS5/Xbox One） | 135×171 mm | 0.789 |
| Switch 盒 | 105×170 mm | 0.618 |
| Longbox / Mega Drive 盒 | 125×178 mm | 0.702 |
| 復古紙盒（SNES/N64） | 180×126 mm | 1.429 |
| 掌機紙盒（GB/GBA/DS/3DS） | 126×126 / 137×124 mm | 1.000 |
| 光碟（CD/DVD/BD） | ⌀ 120 mm | 1.000 |
| 卡匣 N64 | 115×70 mm | 1.643 |
| 卡匣 SNES/SFC | 136×86 mm | 1.581 |
| 卡匣 Mega Drive | 108×68 mm | 1.588 |
| 卡匣 GBA | 60×36 mm | 1.667 |
| 卡匣 GB/GBC | 58×65 mm | 0.892 |

擴充組是即時計算的，不會寫進設定：關掉就真的消失，再打開也回到同樣的順序。

#### 依資料夾自動切換預設

設定裡的 **Preset by folder** 是一份 `資料夾 → 預設` 的規則清單。開啟筆記時，作用中的
取景預設會切成該資料夾的規則：

- 子資料夾繼承上層的規則
- 愈具體的資料夾優先，所以 `收藏/PlayStation 1` 會蓋過 `收藏`
- 共用前綴的隔壁資料夾不算符合：`PlayStation 2` 不會抓到 `PlayStation 2 Beta`
- 指向擴充組預設的規則，只在擴充組開啟時才會生效

預覽下方的選擇器與取景框會立即更新，切換時也會跳一則簡短通知。

<a id="zh-ptz"></a>

### PTZ 控制

PTZ 區塊就在預覽下方：方向鍵、**Reset PTZ**、變焦滑桿，以及五個位置預設。每一部分只在
連線的視訊軌真的有回報該軸線時才出現，所以固定式網路攝影機不會出現一整組按了也會被
驅動程式拒絕的按鈕。

#### 一步有多大，為什麼是小數

一次點擊等於「裝置回報範圍」的一個比例，在
**Settings → PTZ and external controllers** 裡調整：

| 設定 | 預設 | 範圍 |
|---|---|---|
| Zoom step | 2 % | 0.1 % … 25 % |
| Pan and tilt step | 0.5 % | 0.1 % … 25 % |

用百分比而不是原始單位，是因為同一家族的攝影機，變焦可能一台回報 `1..4`、另一台回報
`100..400`，而 Insta360 Link 的平移範圍是 `-522000..522000`。固定幾千個單位，在某一台
是三分之百分之，在另一台卻是四分之一個行程。

步進 **刻意支援小數**：百萬級別的平移範圍，百分之一就是一眼看得出的大跳，所以滑桿以
十分之一為單位（`0.1`、`0.2`、`0.5`），數值保留一位小數。驅動程式自己回報的最小步進
永遠優先，所以一次點擊不會被捨入成零；結果也會削掉浮點尾巴（`0.1 + 0.2` 是
`0.30000000000000004`，有些 UVC 驅動程式會直接拒絕）。

每一條軸線都可以反向（Invert zoom / pan / tilt），給轉起來和你直覺相反的那顆旋鈕用。
面板上的滑桿與方向鍵會在按鍵按下後立刻同步，所以你看到的數字就是攝影機真正的位置。

#### 位置預設 1–5

五個插槽，名稱在 **Settings → Position presets 1–5** 裡改，位置本身則用面板上的
**Save current position** 記錄。**Next Preset** 與 **Previous Preset** 會循環並跳過空
插槽，所以把一顆鍵綁在「下一個」上，每次按都一定動得了攝影機，不會停在什麼都不會發生
的插槽。

<a id="zh-hotkeys"></a>

### 快捷鍵

外掛沒辦法訂閱「轉動」事件：Ulanzi D200 的按鍵或 Logitech Craft 的旋鈕設定檔只能送出
一顆快捷鍵，而快捷鍵只能執行一個命令。所以整個 PTZ 介面被拆成一條一條的命令，一個方向
一條，你在 **Settings → Hotkeys** 裡綁定。

| 命令 | 用途 |
|---|---|
| Open capture panel | 顯示右側面板與即時預覽 |
| Take a photo | 用已經開著的攝影機拍；攝影機關著時會直接說明，而不是幫你開 |
| Insert session photos into note | 把這次工作階段的照片寫進筆記 |
| Fill gallery from folder files | 把磁碟上已有的照片依 `№N` 補進筆記 |
| Insert note template (buttons and gallery) | 在目前筆記寫入 `camera-actions` 區塊與空圖庫 |
| Turn the camera on or off | 切換視訊，不動面板 |
| Run camera diagnostics (report to note) | 把技術報告寫進儲存庫 |
| Zoom In (Step) / Zoom Out (Step) | 一次變焦步進，給旋鈕或按鍵用 |
| Pan Left (Step) / Pan Right (Step) | 一次水平步進 |
| Tilt Up (Step) / Tilt Down (Step) | 一次垂直步進 |
| Reset PTZ | 雲台歸中並取消數位變焦 |
| Next Preset / Previous Preset | 在五個插槽間循環，跳過空的 |
| Apply Preset 1 … 5 | 直接跳到某個插槽 |

| 控制器手勢 | 命令 |
|---|---|
| 旋鈕往上 / 按鍵 | `Zoom In (Step)` |
| 旋鈕往下 / 按鍵 | `Zoom Out (Step)` |
| `Shift` + 旋鈕，或兩顆鍵 | `Pan Left (Step)` / `Pan Right (Step)` |
| `Alt` + 旋鈕，或兩顆鍵 | `Tilt Up (Step)` / `Tilt Down (Step)` |
| 單鍵 | `Reset PTZ` |
| 重複按同一鍵 | `Next Preset` / `Previous Preset` |
| 五顆鍵 | `Apply Preset 1` … `Apply Preset 5` |

快速旋轉一秒會產生上百個事件，而 UVC 驅動程式在 USB 上一次只處理一個
`applyConstraints`。每按一下送一次請求，正是攝影機卡死的原因。所以外掛會把同一軸線的
點擊加總，每 70 毫秒只送 **一次** constraint，攝影機只會走到你瞄準的位置，不會經過中間
那九十九個。面板上的滾輪與命令面板的命令各自用一條佇列：Crown 的旋轉與 Stream Deck 的
按鍵是不同的裝置，不該互相抵消。

#### 在預覽上滾動滾輪

| 手勢 | 軸線 |
|---|---|
| 滾輪 | 變焦 |
| `Shift` + 滾輪 | 平移 |
| `Alt` + 滾輪 | 傾斜 |

`Ctrl` 與 `Cmd` 留給 Obsidian。滑鼠在預覽上時，面板後面的筆記不會跟著捲動；整個手勢
也可以在設定（Wheel over the preview）裡關掉。

#### 連拍模式

動作列上的 **Burst** 切換鍵會改變快門的行為：不是先把照片收進縮圖列、再按 Insert，而是
每一張立刻寫進筆記，編號照慣例的 `№N`。每拍一張預覽閃一下（`cc-flash`，是 CSS 動畫，
不是行內樣式），面板下方累計本次工作階段已拍的張數。面板全程不搶焦點，這正是重點：一手
在攝影機上、一手在快門上連拍。

連拍是一項設定，重開 Obsidian 仍然有效。清除工作階段會把計數歸零。

<a id="zh-bugs"></a>

### 問題回報

回報分成兩半：**診斷報告** 留在你自己的儲存庫裡，**問題回報** 只在你明確開啟後才會離開
這台機器。

#### 診斷報告

命令 **Run camera diagnostics (report to note)** 會在儲存庫裡寫出
**Camera 360Link Diagnostics.md**。對每一台能探測的攝影機，它會記錄實際拿到的解析度、
`getSettings()`、`getCapabilities()`、有沒有 `takePhoto()`，以及靜態照與視訊影格各自的
大小、格式與耗時。報告開頭會寫出產生它的外掛版本，讀自 `manifest.json`。

虛擬攝影機預設跳過。整個流程會一台接一台地走，每一台都用和面板相同的單次嘗試探測：
三十秒、沒有備援。報告是邊跑邊寫的：`started:` 開頭在探測第一台之前就落地，每台攝影機
的區塊一量完就寫入，最後一行標記記錄最後完成的步驟，所以就算卡住，也看得出停在哪裡。
沒有執行這個命令，就不會探測任何裝置。

另有一個 **Write the insertion debug note** 開關（預設關閉）：開啟後，每次嘗試把照片寫進
筆記時，都會在儲存庫根目錄重寫 `Camera 360Link Insert Debug.md`，內容是選到的筆記、計畫、
筆記實際收到的文字，以及編輯器緩衝區與檔案的長度。查完請關回去。

#### 三十秒的視窗

單次開啟有 **三十秒** 的視窗，重新協商到設定解析度再給八秒。這就是全部預算：已經沒有
備援階梯，所以慢的渲染器只被量一次，而不是從第二次沉默去推論。

逾時就寫成逾時。外掛不會宣稱是驅動程式、防毒軟體、網路或渲染器的錯：它只說攝影機在
三十秒內沒有回應，按鈕可以再按一次。

#### Endpoint 與未送出的回報佇列

| 項目 | 行為 |
|---|---|
| **Bug report endpoint** | 空白表示用外掛自己的 endpoint。只有接收端搬家時才需要改；位址必須以 `http://` 或 `https://` 開頭 |
| **未送出的回報** | 接收端拒絕的回報會保留下來稍後重試；最多五筆，最舊的先被擠掉 |
| **自動重試** | 每十五分鐘一次，而且只在開啟除錯開關時；沒有送出任何東西的那次重試除了除錯日誌之外不出聲 |
| **Send report** | 先送出目前緩衝區，再清空佇列，所以按一次就看到總數 |

佇列與 endpoint 欄位是 0.8.16 才加的。接收端是維護者自己的基礎設施：這個儲存庫描述的是
外掛所說的協定（`POST`、JSON 內容與 `X-Bug-Token` 標頭），而不是保證某個位址現在從你的
網路一定連得到。

#### 待辦：0.8.16 的實機驗證

這個單次手動嘗試是根據 issue #12 與 Electron 那份「請求在 16.7 秒後才回應」的報告寫的。
在產生那份報告的 Windows 筆電上它 **還沒有被接受**，所以在那台機器上請當成未驗證：逾時
可能來自那台機器的媒體堆疊、來自佔用裝置的某個應用程式，也可能完全是別的原因。要等那台
機器的新報告才能定論。

#### 送出問題回報

**預設不收集、也不傳送任何東西。** 外掛只在記憶體裡保留本次工作階段的技術事件，不會寫進
儲存庫；只有你自己打開開關，它才會離開這台機器。

開關是 **Settings → Diagnostics and bug reports → Send a bug report automatically when
the camera fails**，全新安裝時是關的。打開之後旁邊會出現兩個按鈕：

| 按鈕 | 作用 |
|---|---|
| **Send report** | 把目前緩衝區送到外掛的 issue tracker，並顯示建立好的 Issue。失敗後、重開 Obsidian 前按最有用 |
| **Copy to clipboard** | 把同一份 markdown 放進剪貼簿，可以自己貼到訊息或 Issue 裡 |

開著開關時，開不了攝影機的失敗會自己在背景回報，面板再用一則簡短通知確認。同一個失敗
最多五分鐘回報一次：否則每次開面板都失敗的攝影機，會變成按一下就開一張 Issue。

回報會在 GitHub 建立帶 **`bug-report`** 標籤的 Issue，全部回報可以在
[專案的 Issues 頁面](https://github.com/San4ez-Pun4ez/obsidian-camera-360link/issues?q=label%3Abug-report)
看到。你也可以直接開一張新的 Issue，貼上「Copy to clipboard」的內容，並自行加上
`bug-report` 標籤。

##### 報告裡有什麼

- 外掛版本與執行中 Obsidian 的 `apiVersion`
- 作業系統，取自 `Platform`（`Windows`、`macOS`、`Linux`、行動或桌面）
- 攝影機清單：`label`、是否為虛擬裝置，以及 `deviceId` 的前八個字元
- 那一次啟動嘗試送出的 constraints，裝置 id 已縮短
- 這次嘗試花了多久、結果是什麼
- 渲染器的 Electron 與 Chromium 版本，取不到時寫 `unavailable`
- `DOMException` 的名稱與訊息，保留瀏覽器原本的用字
- PTZ 佇列結果與儲存寫入錯誤

##### 報告裡絕對沒有什麼

**沒有筆記標題、沒有筆記內容、沒有檔案路徑、沒有設定值。** 照片路徑、資料夾名稱、你打在
筆記裡的任何字，都留在儲存庫裡；緩衝區只有攝影機與外掛做過的事。上面那份清單本身就是
報告範本的一部分，所以在 Issue 裡看得到這個承諾。

授權條款：MIT。
