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
- **Auto-insert**: photos can go straight into a gallery section instead of the side panel
- **Fill gallery from folder files**: re-attaches an existing shoot without re-taking it
- **Reliable insertion**: verified against the note file, works even when the focus is in the side panel
- **Compression quality slider**: 70–100% for JPEG and WebP, one place for the whole library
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
| Turn the camera on or off | toggles the video stream without touching the panel |
| Run camera diagnostics (report to note) | writes a technical report to the vault |

Inside the panel, `Space` takes a photo. Typing in a field or pressing space on a
button does not trigger a capture.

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

Running it twice is harmless.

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
PTZ sliders.

| Control | Notes |
|---|---|
| Pan, tilt | gimbal position, applied through `applyConstraints` |
| Zoom | reported in device units; on many cameras this is a sensor crop |
| Focus mode and distance | Auto / Manual, distance as a percentage of the device range |
| White balance mode and temperature | Auto / Manual, kelvin within the device range |
| Brightness, contrast | when exposed |

**Reset to defaults** sits at the bottom of the block. It removes a digital zoom
(`100` on percentage devices, `1` on multiplier devices), centres pan and tilt, and
returns focus and white balance to automatic — the fastest fix for a session that
started soft because of one stray zoom click.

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
| Quick tags | empty | your own buttons in the panel |
| Blur warning threshold | 12 | 0 disables the check |
| Probe virtual cameras during diagnostics | off | saves ~30 s |
| Write the insertion debug note | off | temporary diagnostics in the vault root |
| Server URL | empty | optional local processing server |

## Camera notes

- Turn off vendor auto-framing and tracking while shooting a series
- Lock exposure and white balance, otherwise colour drifts between photos
- Avoid digital zoom: it crops the sensor. If one slipped in, use **Reset to defaults**
- Vendor features implemented as proprietary XU controls are not reachable from a
  browser context
- **One camera, one application.** If the panel holds the device, diagnostics skips it
- A crop cannot invent pixels: `4:3` on a 16:9 sensor keeps 75% of the width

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
- **Авто-вставка**: снимки могут уходить сразу в раздел галереи
- **Дозаполнение галереи по папке**: уже снятая серия подтягивается без пересъёмки
- **Надёжная вставка**: результат проверяется по файлу заметки, работает даже когда фокус в боковой панели
- **Ползунок качества сжатия**: 70–100% для JPEG и WebP, одна настройка на всю библиотеку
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
| Включить или выключить камеру | переключает видеопоток, не трогая панель |
| Диагностика камеры (отчёт в заметку) | пишет технический отчёт в волт |

Внутри панели `Space` делает снимок. Ввод текста в поле или пробел на кнопке снимок
не запускает.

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

Повторный запуск безвреден.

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
не покажет ползунков PTZ.

| Параметр | Замечания |
|---|---|
| Поворот, наклон | положение подвеса, применяется через `applyConstraints` |
| Зум | в единицах устройства; на многих камерах это кроп сенсора |
| Режим и дистанция фокуса | Авто / Вручную, дистанция в процентах диапазона |
| Режим и температура баланса белого | Авто / Вручную, кельвины в пределах диапазона |
| Яркость, контраст | если отдаются |

**Сбросить к стандарту** — внизу блока. Убирает цифровой зум (`100` на устройствах с
процентами, `1` на устройствах с множителем), ставит поворот и наклон в центр и
возвращает фокус и баланс белого в авто.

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
| Быстрые метки | пусто | свои кнопки в панели |
| Порог предупреждения о смазе | 12 | 0 — отключить проверку |
| Опрашивать виртуальные камеры при диагностике | выкл | экономит ~30 с |
| Писать отладочную заметку о вставке | выкл | временная диагностика в корне волта |
| Адрес сервера | пусто | опциональный локальный сервер обработки |

## Замечания по камерам

- Отключи фирменное авто-кадрирование и трекинг при съёмке серии
- Зафиксируй экспозицию и баланс белого, иначе цвет плавает от снимка к снимку
- Не используй цифровой зум: это кроп сенсора. Если он всё-таки включился, нажми
  **Сбросить к стандарту**
- Фирменные функции, реализованные проприетарными XU-контролами, из браузерного
  контекста недоступны
- **Одна камера — одно приложение.** Если панель держит устройство, диагностика
  пропустит его с пометкой
- Обрезка не выдумывает пиксели: `4:3` на матрице 16:9 оставляет 75% ширины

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

## Лицензия

MIT
