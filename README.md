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
- **Framing presets that crop**: `4:3`, `16:9`, `1:1` cut the capture, the file never carries black bars
- **Framing selector in the panel**, right under the preview, with a live frame overlay
- **Autostart rules**: start with the panel, or only for notes inside chosen folders
- **Pinned preview** with an optional rule-of-thirds grid and centre cross
- **Quick zoom** `−` / `+` over the preview, without opening the full controls
- **Inline buttons inside a note**: `camera-actions` block with *Quick Capture* and *Camera Setup*
- **Auto-insert**: photos can go straight into a gallery section instead of the side panel
- **Two column gallery**: photos land in a callout, and the plugin CSS lays them out in pairs
- **Fill gallery from folder files**: re-attaches an existing shoot without re-taking it
- **Reliable insertion**: verified against the note file, works even when the focus is in the side panel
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

### With BRAT (recommended, updates automatically)

1. Install **BRAT** from the Obsidian community plugins
2. `Ctrl+P` → `BRAT: Add a beta plugin for testing`
3. Enter `San4ez-Pun4ez/obsidian-camera-360link`
4. Enable **Camera 360Link** in Settings → Community plugins

### Manually

1. Open [Releases](https://github.com/San4ez-Pun4ez/obsidian-camera-360link/releases)
2. Download `main.js`, `manifest.json` and `styles.css` from the latest release
3. Put them in `<Vault>/.obsidian/plugins/obsidian-camera-360link/`
4. Enable the plugin in Settings → Community plugins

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
| 4:3 | **2880×2160** | full height, 480 px cut from each side |
| 16:9 | 3840×2160 | nothing, the sensor is already 16:9 |
| 1:1 | 2160×2160 | full height, a square in the middle |

Nothing is painted behind the photo, so a preset can never produce black or coloured
bars. Until 0.6.4 the renderer fitted the photo into a canvas of the chosen aspect and
filled the rest with the background colour, which baked the bars into the file where no
CSS could remove them; that path is gone.

The preset is chosen in two places, both writing the same setting:

- **in the capture panel**, in the row directly under the preview, for switching per shot
- **in the settings**, under Capture → Framing preset

The preview dims everything the preset will crop away, and the frame is computed with the
same function the renderer uses, so what you see is what gets saved.

`Original` keeps the camera's own frame and resolution. A capture smaller than the preset
long side is never upscaled.

## Camera power and autostart

The header has three buttons: **Turn camera off / on**, **Refresh** and **Grid**.

- **Turn camera off** releases the video track completely, so the device does not heat
  up while idle. The panel stays open: the device list, the target preview and the
  session strip keep working
- **Turn camera on** reopens the stream for the selected device

Three settings control when the camera starts by itself:

| Setting | Default | Behaviour |
|---|---|---|
| Start the camera when the panel opens | on | off means the panel opens in standby and waits for the button |
| Start automatically for notes from listed folders | off | opening a note inside the list opens the panel and starts the stream |
| Turn the camera off when leaving those folders | off | switching to a note outside the list releases the camera |

The folder list is a multiline field, one folder per line:

```
📦 Моя коллекция
Camera Captures
```

Subfolders are included automatically: a note at `📦 Моя коллекция/N64/Заметка.md`
matches the folder above. Leading and trailing slashes and Windows backslashes are
normalized away, and a sibling folder with a shared prefix (`Projects` versus
`ProjectsOld`) does not match.

## Insertion that survives the side panel

Clicking a button in the panel moves focus away from the editor, so
`getActiveViewOfType(MarkdownView)` returns `null`. Insertion used to fail with "open a
note first" even though the note was open next door.

The target is resolved through a short chain of fallbacks, in order:

1. the note that owns the clicked button (`ctx.sourcePath`)
2. the genuinely active markdown view
3. `workspace.activeEditor`, which keeps pointing at the last editor even while focus is
   in a side panel
4. the open leaf of the note remembered as last active (`file-open` tracking)
5. a direct write to the file through `vault.process()`, which needs no view at all

The edit goes through `editor.replaceRange` when a live editor exists, so the cursor and
the undo history survive. The outcome is then verified by **reading the note file**, not
the editor buffer: a buffer can accept a change that Obsidian never saves, which is exactly
how a photo once reported "inserted" while the gallery stayed empty. If the buffer change
does not reach the file within about a second, the file is written directly.

## Inline buttons in a note

````markdown
```camera-actions
```
````

| Button | Action |
|---|---|
| 📷 Quick Capture | takes a photo right away and writes it into the gallery section of the current note |
| 🎛️ Camera Setup | opens the side panel to adjust gimbal, zoom and focus |

Both are localized. The block takes no parameters and can appear several times in the
same note, so it is safe to put into a template:

````markdown
# {{title}}

```camera-actions
```

## Gallery
````

## Gallery and the two column grid

With **Auto-insert capture into note** enabled, every photo is written straight into the
gallery section. The section body is kept as a callout:

```markdown
## Gallery

> [!cc-gallery]
> ![[Camera Captures/Note №1.jpg|400]]
> ![[Camera Captures/Note №2.jpg|400]]
```

A callout is used on purpose: its body is still parsed as markdown, so `![[...]]` embeds
keep working, and `styles.css` gets one stable element to turn into a grid. Two photos per
row; an odd last photo stays in a single column instead of stretching to full width.

If the heading is missing, the whole section is created at the end of the note. The
heading follows the interface language by default: `## Gallery` in English,
`## Галерея` in Russian.

### Filling the gallery from the folder

`Fill gallery from folder files` rescues a shoot whose photos never reached the note, for
example after a failed insertion or with auto-insert off:

1. it scans `Camera Captures/<note folder>/`
2. keeps the files whose name contains the note title, so another note's photos are never
   pulled in
3. orders them by the `№N` index, numerically (`№2` before `№10`)
4. inserts the ones the note does not mention yet, in one write

Running it twice is harmless: photos already present are skipped. The same action sits in
Settings → Gallery → *Fill gallery*, and in the capture panel next to *Insert into note*.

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

**Do not use `#` before the index.** It is legal on disk but breaks every wikilink embed,
because Obsidian reads `![[file#1.jpg]]` as "file, heading 1.jpg". The default uses the
numero sign `№`. Recognized markers are `№N`, `#N`, `(N)` and a trailing `-N`. Templates
stored by older versions are repaired on load.

### Image format

| Format | Behaviour |
|---|---|
| JPEG (default) | quality from the active framing preset, roughly 0.92–0.95 |
| WebP | smaller for the same visual quality |
| PNG | lossless and the largest by far |

The extension is taken from the bytes that were actually written. The raw file keeps the
camera's own format, so `_raw/` may differ in extension from the processed folder.

## Panel layout

- **top, fixed**: camera selector, power/refresh/grid buttons, status line, the live
  preview with the alignment overlay and the framing frame, then the framing preset
  selector and the quick zoom bar
- **bottom, scrolling**: target file info, camera controls, presets, actions and the
  session strip

The preview is capped at roughly a third of the panel height, so the controls stay
reachable in a short window.

## Alignment overlay and quick zoom

A rule-of-thirds grid and a short centre cross are drawn over the preview. Toggle them
with the **Grid** button or with **Show alignment grid** in the settings.

When the camera reports a `zoom` range, a compact `−` / value / `+` bar appears in the
bottom-right corner of the preview. One click moves about 5% of the range, and the slider
in the full controls block stays in sync.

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

Exposure time and ISO are deliberately absent: browsers do not expose them for UVC
cameras, even on hardware whose vendor software can set them.

Presets save pan, tilt, zoom, focus and white balance under a name and restore them in one
click. They are bound to the camera **label**, because ids change between sessions.

## Settings

| Setting | Default | Purpose |
|---|---|---|
| Language | Auto | Interface language |
| Captures folder | `Camera Captures` | root folder, created automatically |
| Raw subfolder | `_raw` | untouched captures |
| Group by note folder | on | mirror the note's parent folder |
| File name template | `{note} ({date} {time}) №{index}` | naming |
| Image format | JPEG | JPEG, WebP or PNG |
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
| Framing preset | Original | `Original`, `4:3`, `16:9`, `1:1`, cropped |
| Quick tags | empty | your own buttons in the panel |
| Blur warning threshold | 12 | 0 disables the check |
| Probe virtual cameras during diagnostics | off | saves ~30 s |
| Write the insertion debug note | off | temporary diagnostics in the vault root |
| Server URL | empty | optional local processing server |

## Camera notes

- Turn off vendor auto-framing and tracking while shooting a series
- Lock exposure and white balance, otherwise colour drifts between photos
- Avoid digital zoom: it crops the sensor
- Vendor features implemented as proprietary XU controls are not reachable from a
  browser context
- **One camera, one application.** If the panel holds the device, diagnostics skips it
- A crop cannot invent pixels: `4:3` on a 16:9 sensor keeps 75% of the width

## Diagnostics

`Run camera diagnostics (report to note)` writes **Camera 360Link Diagnostics.md** to the
vault. For every probeable camera it records the granted resolution, `getSettings()`,
`getCapabilities()`, whether `takePhoto()` is available, and the size, format and timing
of a still versus a video frame.

Virtual cameras are skipped by default. The report is written incrementally: the header
with `started:` lands on disk before the first camera, every camera block is flushed as
soon as it is measured, and a trailing marker records the last step, so a run that hangs
still shows where it stopped.

### Insert debug note

**Write the insertion debug note** is off by default. When enabled, every capture that
tries to reach a note rewrites `Camera 360Link Insert Debug.md` in the vault root with the
note that was chosen, the framing plan, the text the note received, and the length of both
the editor buffer and the file. It is the fastest way to answer "why did this photo not
land", and it should be turned back off afterwards.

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
- **Пресеты кадрирования обрезают**: `4:3`, `16:9`, `1:1` режут кадр, в файле не бывает чёрных полей
- **Переключатель кадра в панели**, прямо под превью, с рамкой поверх картинки
- **Правила автозапуска**: запуск вместе с панелью или только для заметок из выбранных папок
- **Закреплённое превью** с сеткой третей и перекрестием
- **Быстрый зум** `−` / `+` поверх превью, без раскрытия полного блока управления
- **Кнопки прямо в заметке**: блок `camera-actions` с «Быстрым снимком» и «Настройкой камеры»
- **Авто-вставка**: снимки могут уходить сразу в раздел галереи, минуя панель
- **Галерея в две колонки**: фото попадают в callout, а CSS плагина выстраивает их парами
- **Дозаполнение галереи по папке**: уже снятая серия подтягивается без пересъёмки
- **Надёжная вставка**: результат проверяется по файлу заметки, работает даже когда фокус в боковой панели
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

### Через BRAT (рекомендуется, обновляется само)

1. Установи **BRAT** из магазина плагинов Obsidian
2. `Ctrl+P` → `BRAT: Add a beta plugin for testing`
3. Введи `San4ez-Pun4ez/obsidian-camera-360link`
4. Включи **Camera 360Link** в Настройках → Сторонние плагины

### Вручную

1. Открой [Releases](https://github.com/San4ez-Pun4ez/obsidian-camera-360link/releases)
2. Скачай `main.js`, `manifest.json` и `styles.css` из последнего релиза
3. Положи в `<Волт>/.obsidian/plugins/obsidian-camera-360link/`
4. Включи плагин в Настройках → Сторонние плагины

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
| 4:3 | **2880×2160** | вся высота, по 480 px срезано с боков |
| 16:9 | 3840×2160 | ничего, матрица уже 16:9 |
| 1:1 | 2160×2160 | вся высота, квадрат по центру |

Под фото ничего не дорисовывается, поэтому пресет не может дать чёрных или цветных
полей. До 0.6.4 снимок вписывался в холст нужного соотношения, а остаток заливался
цветом фона — поля попадали прямо в файл, и убрать их стилями было уже нельзя.

Пресет выбирается в двух местах, и оба пишут одну настройку:

- **в панели съёмки**, в строке прямо под превью, чтобы менять кадр на лету
- **в настройках**, раздел «Съёмка» → «Пресет кадрирования»

Превью притемняет всё, что пресет срежет, а рамка считается той же функцией, что и
рендер, поэтому видно ровно то, что попадёт в файл.

`Original` сохраняет родной кадр камеры и его разрешение. Снимок меньше длинной стороны
пресета никогда не растягивается.

## Питание камеры и автозапуск

В шапке три кнопки: **Выключить/включить камеру**, **Обновить** и **Сетка**.

- **Выключить камеру** полностью освобождает видеотрек, чтобы устройство не грелось
  в простое. Панель остаётся открытой: список камер, предпросмотр цели и лента сессии
  продолжают работать
- **Включить камеру** заново открывает поток для выбранного устройства

Три настройки управляют автоматическим запуском:

| Настройка | По умолчанию | Поведение |
|---|---|---|
| Запускать камеру при открытии панели | вкл | выкл — панель открывается в режиме ожидания |
| Запускать автоматически для заметок из указанных папок | выкл | открытие заметки из списка открывает панель и запускает поток |
| Выключать камеру при выходе из этих папок | выкл | переход в заметку вне списка освобождает камеру |

Список папок — многострочное поле, по одной папке на строку:

```
📦 Моя коллекция
Camera Captures
```

Вложенные подпапки учитываются автоматически: заметка
`📦 Моя коллекция/N64/Заметка.md` попадёт под указанную папку. Ведущие и хвостовые
слэши и обратные слэши Windows нормализуются, а соседняя папка с общим префиксом
(`Projects` и `ProjectsOld`) не совпадёт.

## Вставка, которая переживает уход фокуса

Клик по кнопке в панели уводит фокус из редактора, поэтому
`getActiveViewOfType(MarkdownView)` возвращает `null`. Раньше вставка падала
с «Сначала открой заметку», хотя заметка была открыта рядом.

Теперь цель определяется цепочкой откатов по порядку:

1. заметка, в которой нажата кнопка (`ctx.sourcePath`)
2. действительно активное markdown-представление
3. `workspace.activeEditor`, который продолжает указывать на последний редактор, даже
   когда фокус в боковой панели
4. открытая вкладка заметки, запомненной как последняя активная (событие `file-open`)
5. прямая запись в файл через `vault.process()`, которой представление не нужно вовсе

Если живой редактор есть, правка идёт через `editor.replaceRange`, поэтому позиция
курсора и история отмены сохраняются. Дальше результат проверяется **чтением файла
заметки**, а не буфера редактора: буфер может принять правку, которую Obsidian так и не
сохранит — именно так снимок однажды отчитался «вставлено», а галерея осталась пустой.
Если правка не дошла до файла примерно за секунду, файл записывается напрямую.

## Кнопки прямо в заметке

````markdown
```camera-actions
```
````

| Кнопка | Действие |
|---|---|
| 📷 Быстрый снимок | сразу делает кадр и записывает его в раздел галереи текущей заметки |
| 🎛️ Настройка камеры | открывает правую панель для настройки подвеса, зума и фокуса |

Обе кнопки локализованы. Блок не принимает параметров и может встречаться в заметке
несколько раз, поэтому его безопасно вставлять в шаблон:

````markdown
# {{title}}

```camera-actions
```

## Галерея
````

## Галерея и сетка в две колонки

Когда включена настройка **Сразу вставлять снимок в заметку**, каждый кадр пишется
сразу в раздел галереи. Содержимое раздела хранится в виде callout:

```markdown
## Галерея

> [!cc-gallery]
> ![[Camera Captures/Заметка №1.jpg|400]]
> ![[Camera Captures/Заметка №2.jpg|400]]
```

Callout выбран намеренно: его содержимое всё ещё разбирается как markdown, поэтому
вставки `![[...]]` работают, а `styles.css` получает один стабильный элемент для сетки.
Два фото в ряд; нечётное последнее фото остаётся в одной колонке и не растягивается.

Если заголовка нет, раздел создаётся в конце заметки. По умолчанию заголовок следует
языку интерфейса: `## Gallery` в английском, `## Галерея` в русском.

### Дозаполнение галереи по папке

Команда **Дозаполнить галерею по файлам папки** спасает серию, чьи снимки не дошли до
заметки, например после сбоя вставки или при выключенной авто-вставке:

1. сканирует `Camera Captures/<папка заметки>/`
2. оставляет файлы, в имени которых есть заголовок заметки, поэтому чужие фото не
   подмешиваются
3. сортирует по номеру `№N` как по числу (`№2` раньше `№10`)
4. вставляет те, которых в заметке ещё нет, одной записью

Повторный запуск безвреден: уже вставленные фото пропускаются. Та же кнопка есть в
настройках, раздел «Галерея» → «Дозаполнить», и в панели съёмки рядом с «Вставить
в заметку».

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
В шаблоне по умолчанию стоит знак номера `№`. Распознаются маркеры `№N`, `#N`, `(N)`
и `-N` в конце имени. Шаблоны старых версий исправляются при загрузке.

### Формат изображения

| Формат | Поведение |
|---|---|
| JPEG (по умолчанию) | качество из активного пресета, примерно 0.92–0.95 |
| WebP | меньше при том же визуальном качестве |
| PNG | без сжатия и самый большой |

Расширение берётся из реально записанных байт. Файл в `_raw/` сохраняет собственный
формат камеры, поэтому расширение там может отличаться от обработанной папки.

## Компоновка панели

- **верхняя, закреплённая**: выбор камеры, кнопки питания, обновления и сетки, строка
  состояния, живое превью с сеткой выравнивания и рамкой кадра, затем селектор пресета
  и панель быстрого зума
- **нижняя, прокручиваемая**: информация о файле, управление камерой, пресеты, кнопки
  действий и лента сессии

Превью ограничено примерно третью высоты панели, чтобы в невысоком окне элементы
управления оставались доступны.

## Сетка выравнивания и быстрый зум

Поверх превью рисуется сетка третей и короткое перекрестие в центре. Переключаются
кнопкой **Сетка** или настройкой **Показывать сетку выравнивания**.

Если камера сообщает диапазон `zoom`, в правом нижнем углу превью появляется компактная
панель `−` / значение / `+`. Один клик сдвигает примерно на 5% диапазона, а ползунок
в полном блоке управления остаётся синхронным.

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

Выдержки и ISO здесь намеренно нет: браузеры не отдают их для UVC-камер, даже если
фирменный софт умеет их менять.

Пресеты сохраняют подвес, зум, фокус и баланс белого под именем и возвращают одним
нажатием. Привязаны к **метке** камеры, потому что id меняется между сессиями.

## Настройки

| Настройка | По умолчанию | Назначение |
|---|---|---|
| Язык | Авто | Язык интерфейса |
| Корневая папка для фото | `Camera Captures` | создаётся автоматически |
| Подпапка с оригиналами | `_raw` | необработанные снимки |
| Раскладывать по папке заметки | вкл | повторять папку заметки |
| Шаблон имени файла | `{note} ({date} {time}) №{index}` | именование |
| Формат изображения | JPEG | JPEG, WebP или PNG |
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
| Пресет кадрирования | Original | `Original`, `4:3`, `16:9`, `1:1`, с обрезкой |
| Быстрые метки | пусто | свои кнопки в панели |
| Порог предупреждения о смазе | 12 | 0 — отключить проверку |
| Опрашивать виртуальные камеры при диагностике | выкл | экономит ~30 с |
| Писать отладочную заметку о вставке | выкл | временная диагностика в корне волта |
| Адрес сервера | пусто | опциональный локальный сервер обработки |

## Замечания по камерам

- Отключи фирменное авто-кадрирование и трекинг при съёмке серии
- Зафиксируй экспозицию и баланс белого, иначе цвет плавает от снимка к снимку
- Не используй цифровой зум: это кроп сенсора
- Фирменные функции, реализованные проприетарными XU-контролами, из браузерного
  контекста недоступны
- **Одна камера — одно приложение.** Если панель держит устройство, диагностика
  пропустит его с пометкой
- Обрезка не выдумывает пиксели: `4:3` на матрице 16:9 оставляет 75% ширины

## Диагностика

Команда `Диагностика камеры (отчёт в заметку)` создаёт в волте файл
**Camera 360Link Diagnostics.md**. Для каждой проверяемой камеры записывается реально
выданное разрешение, `getSettings()`, `getCapabilities()`, доступность `takePhoto()`,
а также размер, формат и время стилла против кадра из видеопотока.

Виртуальные камеры по умолчанию не опрашиваются. Отчёт пишется по ходу прогона: шапка
со строкой `started:` попадает на диск до первой камеры, блок каждой камеры
записывается сразу после проверки, а маркер в конце фиксирует последний шаг, поэтому
зависший прогон всё равно показывает, где он остановился.

### Отладочная заметка о вставке

Настройка **Писать отладочную заметку о вставке** по умолчанию выключена. Если её
включить, каждая съёмка, которая пытается записать фото в заметку, перезаписывает в
корне волта файл `Camera 360Link Insert Debug.md`: выбранная заметка, план кадрирования,
полученный текст и длина и буфера редактора, и файла. Это самый быстрый способ понять,
почему снимок не дошёл до заметки, и после разбора настройку стоит выключить обратно.

## Лицензия

MIT
