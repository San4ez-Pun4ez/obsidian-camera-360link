[English](#english) | [Русский](#русский)

<a id="english"></a>

# Camera 360Link

Capture photos from a webcam and insert them straight into your Obsidian notes.
Built for desk and overhead setups, where the camera stays in a fixed position and
you photograph things on the table in front of it.

The plugin keeps a persistent capture panel open, so a series of photos can be taken
without reopening a dialog, reviewed in a thumbnail strip, and inserted into the note
in one action.

## Features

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
- **Autostart rules**: start with the panel, or only for notes inside chosen folders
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
- **Never freezes**: every camera access has a deadline, a busy device is skipped
- **Bug reports on demand**: technical camera logs can be sent to the plugin tracker, off by default

## Installation

A plugin is three ready files: `main.js`, `manifest.json`, `styles.css`, attached to
each release. Node.js is only needed to build the bundle, and the build runs on GitHub
Actions, so nothing has to be installed locally.

The plugin id is `camera-link`, so Obsidian keeps it in
`<Vault>/.obsidian/plugins/camera-link/`.

### With BRAT (recommended, updates automatically)

1. Install **BRAT** from the Obsidian community plugins
2. `Ctrl+P` → `BRAT: Add a beta plugin for testing`
3. Enter `San4ez-Pun4ez/obsidian-camera-360link`
4. Enable **Camera 360Link** in Settings → Community plugins

### Manually

1. Open [Releases](https://github.com/San4ez-Pun4ez/obsidian-camera-360link/releases)
2. Download `main.js`, `manifest.json` and `styles.css` from the latest release
3. Put them in `<Vault>/.obsidian/plugins/camera-link/`
4. Enable the plugin in Settings → Community plugins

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

### From source

```bash
git clone https://github.com/San4ez-Pun4ez/obsidian-camera-360link.git
cd obsidian-camera-360link
npm install
npm run build     # tsc + production bundle -> main.js
npm test          # unit tests, Obsidian not required
npm run dev       # watch build
```

## Commands

| Command | Purpose |
|---|---|
| Open capture panel | shows the side panel with the live preview |
| Take a photo | **opens the panel if needed**, starts the camera, then captures |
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

Inside the panel, `Space` takes a photo. Typing in a field or pressing space on a
button does not trigger a capture.

## PTZ, external controllers and burst

The PTZ block sits directly under the preview: an arrow pad, **Reset PTZ**, a zoom
slider and five preset chips. Each part is rendered only when the connected track
reports that axis, so a fixed webcam shows no arrow pad at all instead of buttons
the driver would reject.

### External encoders and dials

Obsidian plugins cannot subscribe to a rotation event: a Ulanzi D200 key or a
Logitech Craft Crown profile can only send a hotkey, and a hotkey runs a command. So
the whole PTZ surface is exposed as separate commands, one per direction, and you
bind them in **Settings → Hotkeys**:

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

The step itself is a share of the range the camera reports (**Settings → PTZ and
external controllers → Zoom step / Pan and tilt step**, 1–50 %). Percentages rather
than raw units, because the same camera family reports zoom as `1..4` on one driver
and `100..400` on another; a fixed number of units would be a third of a percent on
one machine and a quarter of the range on the other. The driver's own minimum step
always wins, so a click can never be rounded down to nothing.

Each axis can be inverted, which is for a dial that turns the opposite way to what
you expect. Both the sliders and the arrows in the panel follow a hotkey press
immediately, so you can see where the camera really is.

### Wheel over the preview

| Gesture | Axis |
|---|---|
| wheel | zoom |
| `Shift` + wheel | pan |
| `Alt` + wheel | tilt |

`Ctrl` and `Cmd` are left to Obsidian. The note behind the panel never scrolls while
the pointer is over the preview, and the whole gesture can be switched off in the
settings.

### Position presets 1–5

Five slots, renamed in **Settings → Position presets 1–5**; the position itself is
captured with **Save current position** in the panel. `Next Preset` and
`Previous Preset` wrap around and skip empty slots, so a single key bound to Next
always moves the camera and never lands on a slot that would do nothing.

### Burst mode

The **Burst** toggle in the action row changes what the shutter does: instead of
collecting photos in the session strip and waiting for *Insert*, every frame is
written into the note immediately, numbered by the usual `№N` index. The preview
flashes once per frame (`cc-flash`, a CSS animation, not an inline style) and the
footer keeps a count of the frames taken since the session was cleared. The panel
itself never loses focus, which is the point: a burst is shot with one hand on the
camera and one on the shutter.

Burst is a setting, so it survives a restart. Clearing the session resets the
counter.

## WebDAV storage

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

## Framing presets: crop, not pad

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

### Optional pack: boxes and cartridges

**Add box and cartridge presets (4th–9th generation)**, off by default, appends the
exact proportions of real media to the selector. The millimetres in the name are the
physical size of the object, and the crop aspect is derived from them.

| Preset | Size | Aspect |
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

The pack is computed, not stored: turning the toggle off really removes those
entries, and turning it back on restores them in the same order.

### Preset by folder

Settings → **Preset by folder** holds a list of `folder → preset` rules. When a note
opens, the active framing preset switches to the rule of its folder:

- subfolders inherit the rule of their parent
- the most specific folder wins, so `Collection/PlayStation 1` overrides `Collection`
- a sibling with a shared prefix does not match: `PlayStation 2` does not catch
  `PlayStation 2 Beta`
- a rule pointing at a pack preset only fires while the pack is on

The selector under the preview and the frame overlay are refreshed immediately, and
a change is announced with a short notice.

## Gallery and deleting photos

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

A callout is used because its body is still parsed as markdown, which keeps
`![[...]]` embeds working while giving the grid one stable parent. The bare `>`
between photos is not cosmetic: Obsidian joins consecutive quoted lines into one
paragraph, and a grid can place only one item per paragraph.

### Removing one photo

Hover a photo and a `×` appears in its corner. Clicking it asks how to delete:

| Choice | The note | The files |
|---|---|---|
| **Remove from note only** | the link disappears | stay in `Camera Captures` and `_raw/` |
| **Remove from note and disk** | the link disappears | moved to the Obsidian trash, photo and raw original |

The safe choice matters: a photo can be wrong for one note while still worth
keeping, for another note or for re-rendering from the raw original. The separator
left behind is cleaned up, so no empty gap accumulates.

### Removing several photos

Hover the gallery and press **Select photos** in its corner:

1. every photo gets a checkbox, and clicking a photo toggles it
2. a compact bar appears with **Selected: N**, **Delete selected (N)** and
   **Clear selection**
3. the dialog offers the same two modes, now applied to the whole batch in a single
   write to the note

If the batch was a mistake, "remove from note only" leaves the files where they were,
so a wrong selection costs one undo of the note rather than twenty files.

### Filling the gallery from the folder

`Fill gallery from folder files` rescues a shoot whose photos never reached the note:

1. it scans `Camera Captures/<note folder>/`
2. keeps the files whose name contains the note title, so another note's photos are
   never pulled in
3. orders them by the `№N` index, numerically (`№2` before `№10`)
4. inserts the ones the note does not mention yet, in one write

Running it twice is harmless. With WebDAV selected the command reports that the share
cannot be listed instead of scanning the vault and finding nothing.

## Insertion that survives the side panel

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

## Inline buttons in a note

````markdown
```camera-actions
```
````

| Button | Action |
|---|---|
| 📷 Quick Capture | takes a photo right away and writes it into the gallery section of the current note |
| 🎛️ Camera Setup | opens the side panel to adjust gimbal, zoom and focus |

## Ready-made note template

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

### The same layout from the capture panel

There is no need to leave the shoot for it: **Template** sits in the panel action row,
next to *Take photo* and *Insert into note*, and writes the `camera-actions` block and
an empty gallery section into the note you are working in, at the cursor. The note is
found through the same fallback chain the photo insertion uses, so a click that moved
focus into the panel still lands in the right note.

The same action is a command, **Insert note template (buttons and gallery)**, so it can
be bound to a hotkey or reached from the command palette. In reading view, where there
is no cursor, the markup is appended to the end of the file instead. Blank lines are
normalised on the way: nothing is doubled where a gap already exists, and a note
without a trailing newline still ends with one.

Pressing it twice is harmless: only the half a note is missing is written. A note that
already has the block and the gallery is reported as such instead of gaining a second
`> [!cc-gallery]`, which would never receive a photo — only the first callout is used.

## Camera power and autostart

The header has three buttons: **Turn camera off / on**, **Refresh** and **Grid**.

| Setting | Default | Behaviour |
|---|---|---|
| Start the camera when the panel opens | on | off means the panel opens in standby |
| Start automatically for notes from listed folders | off | opening such a note opens the panel and starts the stream |
| Turn the camera off when leaving those folders | off | switching outside the list releases the camera |

The folder list is a multiline field, one folder per line, for example
`📦 Моя коллекция`. Subfolders are included automatically, and a sibling with a
shared prefix (`Projects` versus `ProjectsOld`) does not match.

The plugin does nothing in the background at startup: with the panel closed and the
folder rules off, loading it only reads the settings and registers the view, the
commands and the two workspace events. The camera is opened on demand, by the panel
or by a folder rule you enabled.

## Camera controls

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

Presets save pan, tilt, zoom, focus and white balance under a name and restore them in
one click. They are bound to the camera **label**, because ids change between sessions.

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
| Start the camera when the panel opens | on | off means standby mode |
| Start automatically for listed folders | off | open the panel and start for those notes |
| Folders for automatic start | empty | one folder per line |
| Turn the camera off when leaving those folders | off | release the device elsewhere |
| Requested resolution | `3840x2160` | ideal constraints |
| Show virtual cameras | off | list OBS, NVIDIA Broadcast and similar |
| Show alignment grid | on | grid and cross over the preview |
| Framing preset | Original | eight aspects, cropped |
| Add box and cartridge presets | off | thirteen media presets with real proportions |
| Preset by folder | empty | rules `folder → preset`, applied when a note opens |
| Zoom step / Pan and tilt step | 10% | one encoder click, as a share of the device range |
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
| Server URL | empty | optional local processing server |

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

## Diagnostics

`Run camera diagnostics (report to note)` writes **Camera 360Link Diagnostics.md** to
the vault. For every probeable camera it records the granted resolution,
`getSettings()`, `getCapabilities()`, whether `takePhoto()` is available, and the size,
format and timing of a still versus a video frame. The header names the version of the
plugin that produced the report, read from `manifest.json`.

Virtual cameras are skipped by default. The report is written incrementally: the header
with `started:` lands on disk before the first camera, every camera block is flushed as
soon as it is measured, and a trailing marker records the last step, so a run that
hangs still shows where it stopped.

### Insert debug note

**Write the insertion debug note** is off by default. When enabled, every capture that
tries to reach a note rewrites `Camera 360Link Insert Debug.md` in the vault root with
the chosen note, the plan, the text the note received, and the length of both the
editor buffer and the file. Turn it back off after the investigation.

## Diagnostics and bug reports

**Nothing is collected or sent by default.** The plugin keeps a technical event log in
memory for the running session only — it is never written into the vault — and it
leaves the machine only when you turn the switch on.

The switch is **Settings → Diagnostics and bug reports → Send a bug report
automatically when the camera fails**, and it is off on a fresh install. Once it is on,
two buttons appear next to it:

| Control | What it does |
|---|---|
| **Send report** | posts the current buffer to the plugin's issue tracker and shows the created issue. Use it right after a failure, before restarting Obsidian |
| **Copy to clipboard** | puts the same markdown on the clipboard, so it can be pasted into a message by hand |

With the switch on, a camera that fails to open reports itself in the background, and
the panel confirms it with a short notice. The same failure is reported at most once
per five minutes: a camera that fails on every panel open would otherwise file an
issue per click.

### What a report contains

- plugin version and `apiVersion` of the running Obsidian
- the operating system, from `Platform` (`Windows`, `macOS`, `Linux`, mobile or desktop)
- the camera list: `label`, whether the device is virtual, and the first eight
  characters of the `deviceId`
- the constraint set of every start attempt, with the device id shortened
- how long each attempt of the ladder (`full`, `device`, `bare`) took, and its outcome
- the `DOMException` name and message, in the browser's own words
- PTZ queue results and storage write errors

### What it never contains

**No note titles, no note contents, no file paths, no setting values.** A photo path,
a folder name or anything you typed remains in the vault; the buffer only holds what
the camera and the plugin did. The exact list above is part of the report template, so
the claim is visible in the issue itself.

`getUserMedia` on a laptop is given **fifteen seconds** on the first attempt and ten on
each fallback: a cold built-in camera next to a USB camera shares one UVC stack and can
need longer than the ten seconds of earlier versions, which is why a live test used to
end in `Timeout — no answer from getUserMedia after 7002 ms` while the hardware was
still waking up.

## Licence

MIT

---

<a id="русский"></a>

# Camera 360Link

Съёмка с веб-камеры и вставка снимков прямо в заметки Obsidian.
Плагин рассчитан на настольную и потоковую съёмку, когда камера закреплена
неподвижно и вы фотографируете предметы на столе перед ней.

Панель съёмки остаётся открытой, поэтому серию снимков можно сделать без повторного
открытия окна, просмотреть в ленте превью и вставить в заметку одним действием.

## Возможности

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
- **Чистая галерея**: фото в две колонки, без заголовка callout, фона и рамки
- **Удаление с выбором**: убрать только ссылку или ссылку вместе с файлами и оригиналом
- **Массовое выделение**: отметить несколько снимков и удалить их разом
- **Правила автозапуска**: запуск вместе с панелью или только для заметок из выбранных папок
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
- **Не зависает**: у каждого обращения к камере есть таймаут, занятое устройство пропускается
- **Баг-репорты по запросу**: технические логи камеры можно отправить в трекер плагина, по умолчанию выключено

## Установка

Плагин — это три готовых файла: `main.js`, `manifest.json`, `styles.css`, прикреплённые
к каждому релизу. Node.js нужен только для сборки бандла, а сборка идёт на GitHub
Actions, поэтому локально ничего устанавливать не требуется.

Идентификатор плагина — `camera-link`, поэтому Obsidian хранит его в
`<Волт>/.obsidian/plugins/camera-link/`.

### Через BRAT (рекомендуется, обновляется само)

1. Установи **BRAT** из магазина плагинов Obsidian
2. `Ctrl+P` → `BRAT: Add a beta plugin for testing`
3. Введи `San4ez-Pun4ez/obsidian-camera-360link`
4. Включи **Camera 360Link** в Настройках → Сторонние плагины

### Вручную

1. Открой [Releases](https://github.com/San4ez-Pun4ez/obsidian-camera-360link/releases)
2. Скачай `main.js`, `manifest.json` и `styles.css` из последнего релиза
3. Положи в `<Волт>/.obsidian/plugins/camera-link/`
4. Включи плагин в Настройках → Сторонние плагины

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

### Из исходников

```bash
git clone https://github.com/San4ez-Pun4ez/obsidian-camera-360link.git
cd obsidian-camera-360link
npm install
npm run build     # tsc + production bundle -> main.js
npm test          # тесты, Obsidian не нужен
npm run dev       # сборка на лету
```

## Команды

| Команда | Назначение |
|---|---|
| Открыть панель съёмки | показывает панель с живым превью |
| Сделать снимок | **открывает панель**, запускает камеру и снимает |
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

Внутри панели `Space` делает снимок. Ввод текста в поле или пробел на кнопке снимок
не запускает.

## PTZ, внешние контроллеры и серия

Блок PTZ стоит прямо под превью: крестовина стрелок, **«Сбросить PTZ»**, ползунок
зума и пять чипов пресетов. Каждая часть рисуется только тогда, когда подключённый
трек отдаёт эту ось, поэтому у фиксированной веб-камеры не будет крестовины — вместо
кнопок, которые драйвер всё равно отвергнет.

### Внешние энкодеры и крутилки

Подписаться на вращение плагин не может: клавиша Ulanzi D200 или профиль Logitech
Craft умеют отправлять только горячую клавишу, а она запускает команду. Поэтому вся
поверхность PTZ разложена на отдельные команды, по одной на направление, и ты
привязываешь их в **Настройки → Горячие клавиши**:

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

Сам шаг — это доля диапазона, который сообщает камера (**Настройки → PTZ и внешние
контроллеры → Шаг зума / Шаг поворота и наклона**, 1–50 %). Проценты, а не единицы,
потому что одно семейство камер отдаёт зум как `1..4` на одном драйвере и как
`100..400` на другом: фиксированное число единиц было бы третью процента на одной
машине и четвертью диапазона на другой. Минимальный шаг драйвера всегда важнее, так
что щелчок не может округлиться в ноль.

Каждую ось можно инвертировать — это для крутилки, которая вращается не в ту сторону,
к которой ты привык. И ползунки, и стрелки в панели обновляются сразу после нажатия
горячей клавиши, поэтому видно, где камера находится на самом деле.

### Колесо над превью

| Жест | Ось |
|---|---|
| колесо | зум |
| `Shift` + колесо | поворот |
| `Alt` + колесо | наклон |

`Ctrl` и `Cmd` остаются Obsidian. Заметка под панелью не прокручивается, пока курсор
над превью, а сам жест целиком отключается в настройках.

### Пресеты положения 1–5

Пять слотов, имена задаются в **Настройки → Пресеты положения 1–5**, а положение
снимается кнопкой **«Сохранить текущее положение»** в панели. «Следующий пресет» и
«Предыдущий пресет» идут по кругу и пропускают пустые слоты, поэтому одна клавиша,
привязанная к «Следующему», всегда двигает камеру и никогда не попадает в слот, где
ничего не произойдёт.

### Режим серии (Burst)

Переключатель **«Серия»** в ряду действий меняет поведение затвора: вместо накопления
снимков в ленте сессии и ожидания кнопки «Вставить» каждый кадр сразу пишется в
заметку с обычным номером `№N`. Превью вспыхивает на каждом кадре (`cc-flash`, это
CSS-анимация, не inline-стиль), а внизу панели растёт счётчик кадров с момента
очистки сессии. Панель при этом не теряет фокус — в этом и смысл: серию снимают одной
рукой на камере, другой на затворе.

Режим — это настройка, поэтому он переживает перезапуск. Очистка сессии сбрасывает
счётчик.

## WebDAV-хранилище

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

## Пресеты кадрирования: обрезка, а не поля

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

### Опциональный пакет: коробки и картриджи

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

### Автовыбор пресета по папке

В настройках есть раздел **«Автовыбор пресета по папке»** — список правил
`папка → пресет`. При открытии заметки активный пресет кадрирования переключается на
правило её папки:

- вложенные подпапки наследуют правило родителя
- более конкретная папка побеждает: `Коллекция/PlayStation 1` перекрывает `Коллекция`
- соседняя папка с общим префиксом не совпадает: `PlayStation 2` не ловит `PlayStation 2 Beta`
- правило на пресет из пакета срабатывает только когда пакет включён

Селектор под превью и рамка обновляются сразу, а о переключении сообщает короткое
уведомление.

## Галерея и удаление снимков

Когда включена настройка **Сразу вставлять снимок в заметку**, каждый кадр пишется
сразу в раздел галереи. Содержимое раздела хранится в виде callout, но CSS плагина
полностью убирает его оформление — заголовок, фон, рамку и отступы — поэтому в заметке
остаётся только сетка фотографий в две колонки:

```markdown
## 📸 Фотография моей копии

> [!cc-gallery]
> ![[Camera Captures/PlayStation 1/текен 3 №1.jpg|400]]
>
> ![[Camera Captures/PlayStation 1/текен 3 №2.jpg|400]]
```

Callout нужен потому, что его содержимое всё ещё разбирается как markdown: вставки
`![[...]]` работают, а сетка получает один стабильный родительский элемент. Голый `>`
между фото — не украшение: Obsidian склеивает соседние цитируемые строки в один абзац,
а сетка может разместить только один элемент на абзац.

### Удаление одного снимка

Наведи курсор на фото — в углу появится `×`. По клику плагин спрашивает, **как**
удалять:

| Выбор | Заметка | Файлы |
|---|---|---|
| **Убрать только из заметки** | ссылка исчезает | остаются в `Camera Captures` и `_raw/` |
| **Удалить из заметки и с диска** | ссылка исчезает | уезжают в корзину Obsidian вместе с оригиналом |

Безопасный вариант важен: снимок может быть неудачным для одной заметки, но нужным для
другой или для пересборки из оригинала. Осиротевший разделитель удаляется, поэтому
пустые промежутки не накапливаются.

### Удаление нескольких снимков

Наведи курсор на галерею и нажми **«Выбрать несколько»** в её углу:

1. у каждого фото появляется чекбокс, а клик по самому фото переключает выбор
2. снизу возникает компактная панель с **«Выбрано: N»**, **«Удалить выбранные (N)»** и
   **«Снять выделение»**
3. окно подтверждения предлагает те же два способа, теперь для всей пачки одной
   записью в заметку

Если выделение оказалось ошибкой, «убрать только из заметки» оставляет файлы на месте:
цена ошибки — один откат заметки, а не двадцать файлов.

### Дозаполнение галереи по папке

Команда **Дозаполнить галерею по файлам папки** спасает серию, чьи снимки не дошли до
заметки:

1. сканирует `Camera Captures/<папка заметки>/`
2. оставляет файлы, в имени которых есть заголовок заметки, поэтому чужие фото не
   подмешиваются
3. сортирует по номеру `№N` как по числу (`№2` раньше `№10`)
4. вставляет те, которых в заметке ещё нет, одной записью

Повторный запуск безвреден. Когда выбрано WebDAV, команда сообщает, что папку на
сервере перечислить нельзя, вместо того чтобы просканировать волт и ничего не найти.

## Вставка, которая переживает уход фокуса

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

## Кнопки прямо в заметке

````markdown
```camera-actions
```
````

| Кнопка | Действие |
|---|---|
| 📷 Быстрый снимок | сразу делает кадр и записывает его в раздел галереи текущей заметки |
| 🎛️ Настройка камеры | открывает правую панель для настройки подвеса, зума и фокуса |

## Готовый шаблон заметки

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

### Та же разметка из панели съёмки

Уходить из съёмки ради разметки не нужно: кнопка **«Шаблон»** стоит в ряду действий
панели, рядом со «Снять» и «Вставить в заметку», и пишет блок `camera-actions` и пустой
раздел галереи в текущую заметку, в позицию курсора. Заметка находится по той же
цепочке откатов, что и при вставке фото, поэтому клик, увёдший фокус в панель, всё
равно попадает в нужный файл.

Это же действие есть в палитре команд — **«Вставить шаблон заметки (кнопки и галерея)»**,
поэтому его можно повесить на горячую клавишу. В режиме чтения, где курсора нет,
разметка дописывается в конец файла. Пустые строки при этом нормализуются: там, где
разрыв уже есть, второй не появляется, а заметка без завершающего перевода строки его
получает.

Нажатие дважды безвредно: пишется только та половина, которой в заметке нет. Если блок
и галерея уже на месте, плагин так и сообщает вместо того, чтобы добавить второй
`> [!cc-gallery]`, в который всё равно не попадёт ни один снимок — используется только
первый callout.

## Питание камеры и автозапуск

В шапке три кнопки: **Выключить/включить камеру**, **Обновить** и **Сетка**.

| Настройка | По умолчанию | Поведение |
|---|---|---|
| Запускать камеру при открытии панели | вкл | выкл — панель открывается в режиме ожидания |
| Запускать автоматически для заметок из указанных папок | выкл | открытие такой заметки открывает панель и запускает поток |
| Выключать камеру при выходе из этих папок | выкл | переход в заметку вне списка освобождает камеру |

Список папок — многострочное поле, по одной папке на строку, например
`📦 Моя коллекция`. Вложенные подпапки учитываются автоматически, а соседняя папка с
общим префиксом (`Projects` и `ProjectsOld`) не совпадёт.

В фоне при старте плагин ничего не делает: если панель закрыта, а правила по папкам
выключены, загрузка сводится к чтению настроек и регистрации представления, команд и
двух событий рабочей области. Камера открывается по требованию — панелью или
включённым вами правилом для папки.

## Управление камерой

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

Пресеты сохраняют подвес, зум, фокус и баланс белого под именем и возвращают одним
нажатием. Привязаны к **метке** камеры, потому что id меняется между сессиями.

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
| Запускать камеру при открытии панели | вкл | выкл — режим ожидания |
| Запускать автоматически для указанных папок | выкл | открывать панель и запускать поток |
| Папки для автозапуска | пусто | по одной папке на строку |
| Выключать камеру при выходе из этих папок | выкл | освобождать устройство вне списка |
| Запрашиваемое разрешение | `3840x2160` | ideal-ограничения |
| Показывать виртуальные камеры | выкл | показывать OBS, NVIDIA Broadcast и подобные |
| Показывать сетку выравнивания | вкл | сетка и перекрестие поверх превью |
| Пресет кадрирования | Original | восемь соотношений, с обрезкой |
| Добавить пресеты коробок и картриджей | выкл | тринадцать пресетов с реальными пропорциями |
| Автовыбор пресета по папке | пусто | правила `папка → пресет` при открытии заметки |
| Шаг зума / Шаг поворота и наклона | 10% | один щелчок энкодера как доля диапазона |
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
| Адрес сервера | пусто | опциональный локальный сервер обработки |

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

## Диагностика

Команда `Диагностика камеры (отчёт в заметку)` создаёт в волте файл
**Camera 360Link Diagnostics.md**. Для каждой проверяемой камеры записывается реально
выданное разрешение, `getSettings()`, `getCapabilities()`, доступность `takePhoto()`,
а также размер, формат и время стилла против кадра из видеопотока. В шапке отчёта
указывается версия плагина, взятая из `manifest.json`.

Виртуальные камеры по умолчанию не опрашиваются. Отчёт пишется по ходу прогона: шапка
со строкой `started:` попадает на диск до первой камеры, блок каждой камеры
записывается сразу после проверки, а маркер в конце фиксирует последний шаг, поэтому
зависший прогон всё равно показывает, где он остановился.

### Отладочная заметка о вставке

Настройка **Писать отладочную заметку о вставке** по умолчанию выключена. Если её
включить, каждая съёмка, которая пытается записать фото в заметку, перезаписывает в
корне волта файл `Camera 360Link Insert Debug.md`. После разбора настройку стоит
выключить обратно.

## Диагностика и баг-репорты

**По умолчанию не собирается и не отправляется ничего.** Плагин держит технический
журнал событий в памяти на время сессии — он никогда не пишется в волт — и покидает
машину только тогда, когда ты сам включишь переключатель.

Переключатель — **Настройки → Диагностика и баг-репорты → Автоматически отправлять
баг-репорт при ошибке камеры**, на свежей установке он выключен. Когда он включён, рядом
появляются две кнопки:

| Кнопка | Что делает |
|---|---|
| **Отправить отчёт** | отправляет текущий буфер в трекер плагина и показывает созданную Issue. Жми сразу после ошибки, до перезапуска Obsidian |
| **Скопировать в буфер** | кладёт тот же markdown в буфер обмена, чтобы вставить его в сообщение вручную |

С включённым переключателем камера, которая не смогла открыться, отправляет отчёт сама,
а панель подтверждает это коротким уведомлением. Одна и та же ошибка отправляется не
чаще раза в пять минут: иначе камера, падающая при каждом открытии панели, заводила бы
по одной Issue на клик.

### Что попадает в отчёт

- версия плагина и `apiVersion` запущенного Obsidian
- операционная система из `Platform` (`Windows`, `macOS`, `Linux`, мобильная или десктоп)
- список камер: `label`, признак виртуального устройства и первые восемь символов `deviceId`
- набор constraints каждой попытки запуска, с укороченным id устройства
- сколько длилась каждая попытка (`full`, `device`, `bare`) и чем она закончилась
- имя и сообщение `DOMException` словами браузера
- результаты очереди PTZ и ошибки записи в хранилище

### Чего в отчёте нет

**Ни заголовков заметок, ни их содержимого, ни путей к файлам, ни значений настроек.**
Путь к фото, имя папки или любой набранный текст остаются в волте: в буфере только то,
что делали камера и плагин. Точный список выше — часть шаблона отчёта, поэтому это
утверждение видно прямо в Issue.

Первый запуск `getUserMedia` на ноутбуке получает **пятнадцать секунд**, каждая
fallback-попытка — десять: холодная встроенная камера рядом с USB-камерой делит один
UVC-стек и может просыпаться дольше десяти секунд из прежних версий. Именно поэтому
живой тест заканчивался строкой `Timeout — no answer from getUserMedia after 7002 ms`,
пока железо ещё не проснулось.

## Лицензия

MIT
