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
- **Pinned preview**: the live view stays at the top while the gimbal sliders scroll below it
- **Session strip**: thumbnails, per-photo removal, quick tag buttons
- **Multiple cameras** with label-based profiles; `deviceId` is not stable between sessions
- **Virtual device filtering**: OBS, NVIDIA Broadcast, Animaze, FaceRig and vendor virtual cameras are hidden unless you ask for them
- **`ImageCapture.takePhoto()`** for a full-resolution still, with a visible fallback to a frame from the video stream
- **Camera controls** in the panel, built strictly from `getCapabilities()`: pan, tilt, zoom, focus, white balance, brightness, contrast
- **Camera presets**: save the current PTZ, focus and white balance state under a name and restore it in one click
- **Image format**: JPEG, WebP or PNG, and the saved extension always matches the real file contents
- **Framing presets**: `Original`, `4:3`, `16:9`, `1:1`
- **Raw plus processed**: originals kept in `_raw/`, so photos can be re-rendered with another preset later
- **Safe file names**: characters illegal on Windows are replaced, emoji stripped, index numbering per note
- **Full vault paths in links**, so duplicate file names elsewhere in the vault cannot break an embed
- **Two insertion modes**: at the cursor, or at an anchor tag or heading
- **Blur warning** based on the variance of a Laplacian
- **Ribbon icon at startup**, no need to run a command first
- **Interface in English and Russian**, switched automatically or manually
- **Never freezes**: every camera access has a deadline, a busy device is skipped with a message instead of hanging Obsidian
- **Fast diagnostics** that skip virtual drivers by default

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

The folder name must match the plugin `id`: `obsidian-camera-360link`.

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
| Take a photo | **opens the panel if needed**, waits until the camera is ready, then captures |
| Insert session photos into note | writes the gallery into the note |
| Run camera diagnostics (report to note) | writes a technical report to the vault |

`Take a photo` is designed to be bound to a single key: one press is enough even when
the panel has never been opened. Inside the panel, `Space` takes a photo.

## Panel layout

The panel is split in two regions:

- **top, fixed**: camera selector, status line and the live preview. It never scrolls
  and never shrinks, so you can keep an eye on the frame while dragging the gimbal
  sliders
- **bottom, scrolling**: target file info, camera controls, presets, action buttons and
  the session strip

The preview is also capped at roughly a third of the panel height, so a short window
cannot push the controls out of reach.

## Daily workflow

1. Open the note you want the photos in
2. Press your hotkey for **Take a photo** — the panel opens by itself
3. Optionally pick a quick tag, then press `Space` for each photo
4. Review the strip, remove anything you do not want
5. Press **Insert into note**

The target line under the preview always shows the folder, file name and extension the
next photo will get. The saved-file notice also reports which device was used and
whether the image came from a full-resolution still or from a video frame.

## Where files go

```
Camera Captures/
  My Project/
    Note title (2026-01-01 10-00-00) №1.jpg
    Note title (2026-01-01 10-00-05) №2.jpg
  _raw/
    My Project/
      Note title (2026-01-01 10-00-00) №1.png
```

- The captures folder is configurable and defaults to `Camera Captures`
- **Group by note folder** is on by default: if the note lives in `Projects/Alpha`,
  photos go to `Camera Captures/Projects/Alpha`. A note in the vault root lands
  directly in `Camera Captures`
- `_raw/` mirrors the same structure and holds the untouched captures

### File name template

Default: `{note} ({date} {time}) №{index}`

| Placeholder | Value |
|---|---|
| `{note}` | the note title, sanitized |
| `{date}` | `YYYY-MM-DD` |
| `{time}` | `HH-mm-ss` |
| `{index}` | next free number for this note in this folder, starting at 1 |
| `{tag}` | the quick tag selected at capture time, if any |

The index is derived from the files already on disk, so it survives restarts, manual
renames and sync between machines. A collision still gets a `-2` suffix rather than
overwriting anything.

**Do not use `#` before the index.** It is legal on disk but breaks every wikilink
embed, because Obsidian reads `![[file#1.jpg]]` as "file, heading 1.jpg". The plugin
strips it, which silently destroyed the numbering, so the default uses the numero sign
`№` instead. Recognized index markers are `№N`, `#N`, `(N)` and a trailing `-N`.

A template stored by an older version is repaired automatically on load: `#{index}` and
`-{index}` are rewritten to `№{index}`. Repair is idempotent.

### Image format

| Format | Behaviour |
|---|---|
| JPEG (default) | quality from the active framing preset, roughly 0.92–0.95 |
| WebP | smaller for the same visual quality, capped at 0.95 |
| PNG | lossless and the largest by far; a 4K still can reach several megabytes |

The extension is taken from the bytes that were actually written, never hardcoded. A
camera that returns `image/png` from `takePhoto()` produces a `.png` file even when the
setting says JPEG, and the file is re-encoded to the chosen format first.

The raw file keeps the camera's own format, so `_raw/` may contain a different
extension than the processed folder. That is intentional.

## Camera controls

Expand **Camera controls** under the preview. The panel is generated from what the
connected track actually reports, so a camera without PTZ simply shows no PTZ sliders.

| Control | Notes |
|---|---|
| Pan, tilt | gimbal position, applied through `applyConstraints` |
| Zoom | reported in device units; on many cameras this is a sensor crop |
| Focus mode | Auto / Manual, only when the device offers both |
| Focus distance | percentage of the camera's own range, not centimetres |
| White balance mode | Auto / Manual |
| Color temperature | in kelvin, within the range the device reports |
| Brightness, contrast | when exposed |

Exposure time and ISO are deliberately absent: browsers do not expose them for UVC
cameras, even on hardware whose vendor software can set them.

Switching focus or white balance to Manual applies the current slider value at the
same moment, otherwise the camera keeps whatever auto had chosen.

### Camera presets

Below the sliders, saved states for the current camera:

- type a name and press **Save current** to snapshot pan, tilt, zoom, focus mode and
  distance, white balance mode and temperature, brightness and contrast
- pick a preset and press **Apply** to restore all of it at once
- press **Delete** to remove the selected preset

Presets are bound to the camera **label**, not to a device id, because ids change
between sessions and after a replug. Only values the device actually reports are stored.

## Insertion modes

**At the cursor** (default). Photos are inserted wherever the caret is in the active
editor. Predictable and stateless.

**At an anchor.** Two mechanisms, tried in this order:

1. **Anchor tag** — if the note contains the configured marker, photos are inserted
   right after it:

   ```markdown
   <!-- camera-captures -->
   ```

   Because it is an HTML comment, the marker stays invisible in reading view, and you
   can place it in a template in advance.

2. **Anchor heading** — if the tag is absent, photos are appended to the end of the
   section with that heading:

   ```markdown
   ## Camera Captures
   ```

   Headings are compared without emoji, punctuation or case. A section ends at the next
   heading of the same or higher level, at a horizontal rule, or at the end of the note.

If neither is found, the plugin falls back to the cursor and says so. Paths already
present in the note are skipped, so pressing insert twice cannot duplicate embeds.

## Settings

| Setting | Default | Purpose |
|---|---|---|
| Language | Auto | Interface language: Auto, English, Русский |
| Captures folder | `Camera Captures` | root folder, created automatically |
| Raw subfolder | `_raw` | untouched captures |
| Group by note folder | on | mirror the note's parent folder |
| File name template | `{note} ({date} {time}) №{index}` | naming |
| Image format | JPEG | JPEG, WebP or PNG |
| Insertion mode | At the cursor | cursor or anchor |
| Anchor tag | `<!-- camera-captures -->` | marker inserted after |
| Anchor heading | `## Camera Captures` | fallback section |
| Link format | wikilink | `![[file|width]]` or `![name](path)` |
| Embed width | 400 | 0 inserts links with no size |
| Requested resolution | `3840x2160` | ideal constraints, the driver may return less |
| Show virtual cameras | off | list OBS, NVIDIA Broadcast, Animaze and similar |
| Framing preset | Original | `Original`, `4:3`, `16:9`, `1:1` |
| Quick tags | empty | your own buttons shown in the panel |
| Blur warning threshold | 12 | 0 disables the check |
| Probe virtual cameras during diagnostics | off | measuring virtual drivers adds ~30 s |
| Server URL | empty | optional local processing server |

### Quick tags

An empty list by default. Add any number of labels in the settings; each becomes a
button in the capture panel. The selected tag is appended to the file name and shown
under the thumbnail.

## Presets

Applied at capture time to every photo, so a gallery stays visually consistent.

| Preset | Behaviour |
|---|---|
| `Original` | no resize; re-encoded only if the format differs |
| `4:3` | 2400 px long side, uniform margins on a dark background |
| `16:9` | 2560 px long side, uniform margins on a dark background |
| `1:1` | 2000 px square, uniform margins on a dark background |

Because the raw capture is always kept, changing the preset later does not lose
anything.

## Storage providers

Saving is routed through a `StorageProvider` interface. The shipped implementation,
`VaultStorageProvider`, writes into the vault. The interface exposes only what the
capture pipeline needs — create a folder chain, check existence, list base names,
write bytes — and takes plain `/`-separated paths, so a future WebDAV or S3 provider
can mirror the same folder structure without touching the capture code.

This is groundwork: there is no remote provider yet and no interface for choosing one.

## Camera notes

The plugin drives cameras only through standard Chromium media APIs, so any camera the
browser exposes works. For a fixed desk or overhead setup:

- Turn off vendor auto-framing and tracking while shooting a series. If the frame moves
  between shots, the preset margins no longer line up
- Lock exposure and white balance, otherwise colour drifts between photos
- Avoid digital zoom: it crops the sensor, and detail is usually the point
- Vendor features implemented as proprietary XU controls are not reachable from a
  browser context, so they have to be configured in the vendor application
- **One camera, one application.** A camera can only be opened by a single consumer.
  If the capture panel is connected, diagnostics cannot open that device and will skip
  it with a note. Conversely, if another app holds the camera, the panel reports that
  the camera is not responding instead of waiting forever

## Diagnostics

`Run camera diagnostics (report to note)` writes **Camera 360Link Diagnostics.md** to
the vault. For every probeable camera it records the resolution actually granted for
three requests, `getSettings()`, `getCapabilities()`, whether `ImageCapture.takePhoto()`
is available, and the size, format, dimensions and timing of a still versus a frame from
the video stream, including which of the two `captureStill()` would pick.

**Virtual cameras are skipped by default.** A typical desktop with OBS, NVIDIA Broadcast
and a vendor utility has six of them, and each costs several seconds; measuring them
roughly doubles the run. Enable *Probe virtual cameras during diagnostics* when the
report needs to describe the whole environment, for example when filing an issue.

### The report is written as the run goes

1. the header lands on disk before the first camera is touched, with a `started:` stamp
2. the device list is flushed as soon as enumeration finishes
3. every camera block is flushed immediately after that camera is measured
4. a `Finished` section with `finished:` closes the report at the end

While the run is still going, the file ends with a marker:

```markdown
---

_[run in progress, started 2026-12-06T18:30:00.000Z, last step: camera 3 of 8: Insta360 Link 2 Pro]_
```

So even a run that hangs or is killed answers two questions: was this the run I just
started (`started:`), and where did it stop (`last step:`). If the run throws, an
`Interrupted` section records the step and the error.

Progress is also shown in a persistent notification, and every device access has a
**5 second deadline**. A camera that does not answer is recorded as
`device busy, skipped` and the run continues.

The report body is in English by design; only the notifications are localized.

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
- **Закреплённое превью**: живой кадр остаётся сверху, а ползунки подвеса прокручиваются под ним
- **Лента сессии**: превью, удаление отдельного кадра, кнопки быстрых меток
- **Несколько камер** с профилями по `label`; `deviceId` между сессиями меняется
- **Фильтр виртуальных устройств**: OBS, NVIDIA Broadcast, Animaze, FaceRig и виртуальные камеры производителей скрыты, пока их не включить
- **`ImageCapture.takePhoto()`** для полноразмерного стилла, с видимым откатом на кадр из видеопотока
- **Управление камерой** в панели, построенное строго по `getCapabilities()`: поворот, наклон, зум, фокус, баланс белого, яркость, контраст
- **Пресеты камеры**: сохранить текущее положение подвеса, фокус и баланс белого под именем и вернуть одним нажатием
- **Формат изображения**: JPEG, WebP или PNG, причём расширение файла всегда совпадает с реальным содержимым
- **Пресеты кадрирования**: `Original`, `4:3`, `16:9`, `1:1`
- **Оригинал плюс обработанный файл**: сырьё в `_raw/`, чтобы позже пересобрать фото другим пресетом
- **Безопасные имена**: запрещённые Windows символы заменяются, эмодзи вырезаются, нумерация по заметке
- **Полные пути в ссылках**, поэтому одинаковые имена файлов в других папках волта не ломают вставку
- **Два режима вставки**: в курсор или по якорю — тегу либо заголовку
- **Предупреждение о смазе** по дисперсии лапласиана
- **Иконка на ленте при запуске**, не нужно сначала вызывать команду
- **Интерфейс на английском и русском**, переключается автоматически или вручную
- **Не зависает**: у каждого обращения к камере есть таймаут, занятое устройство пропускается с сообщением
- **Быстрая диагностика**: виртуальные драйверы по умолчанию не опрашиваются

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

Имя папки должно совпадать с `id` плагина: `obsidian-camera-360link`.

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
| Сделать снимок | **сама открывает панель**, если её нет, ждёт готовности камеры и снимает |
| Вставить снимки сессии в заметку | записывает галерею в заметку |
| Диагностика камеры (отчёт в заметку) | пишет технический отчёт в волт |

«Сделать снимок» рассчитана на одну горячую клавишу: одного нажатия достаточно, даже
если панель ни разу не открывалась. Внутри панели `Space` делает снимок.

## Компоновка панели

Панель разделена на две области:

- **верхняя, закреплённая**: выбор камеры, строка состояния и живое превью. Она не
  прокручивается и не сжимается, поэтому кадр видно, пока крутишь ползунки подвеса
- **нижняя, прокручиваемая**: информация о файле, управление камерой, пресеты, кнопки
  действий и лента сессии

Превью дополнительно ограничено примерно третью высоты панели, чтобы в невысоком окне
элементы управления не уезжали за край.

## Ежедневный сценарий

1. Открой заметку, в которую нужны снимки
2. Нажми свою горячую клавишу на **Сделать снимок** — панель откроется сама
3. При необходимости выбери быструю метку и жми `Space` на каждый кадр
4. Просмотри ленту, удали лишнее
5. Нажми **Вставить в заметку**

Строка под превью всегда показывает папку, имя файла и расширение, которые получит
следующий снимок. Уведомление о сохранении дополнительно сообщает, какое устройство
использовалось и пришёл ли кадр полноразмерным стиллом или откатом на кадр из потока.

## Куда попадают файлы

```
Camera Captures/
  Мой проект/
    Заголовок заметки (2026-01-01 10-00-00) №1.jpg
    Заголовок заметки (2026-01-01 10-00-05) №2.jpg
  _raw/
    Мой проект/
      Заголовок заметки (2026-01-01 10-00-00) №1.png
```

- Корневая папка настраивается, по умолчанию `Camera Captures`
- **Раскладывать по папке заметки** включено по умолчанию: если заметка лежит
  в `Проекты/Альфа`, снимки уйдут в `Camera Captures/Проекты/Альфа`
- `_raw/` повторяет ту же структуру и хранит необработанные кадры

### Шаблон имени файла

По умолчанию: `{note} ({date} {time}) №{index}`

| Подстановка | Значение |
|---|---|
| `{note}` | заголовок заметки, очищенный от недопустимых символов |
| `{date}` | `ГГГГ-ММ-ДД` |
| `{time}` | `ЧЧ-мм-сс` |
| `{index}` | следующий свободный номер для этой заметки в этой папке, начиная с 1 |
| `{tag}` | быстрая метка, выбранная при съёмке, если есть |

Номер вычисляется по файлам на диске, а не по счётчику в настройках, поэтому
переживает перезапуски, ручные переименования и синхронизацию между машинами.
При совпадении имени всё равно добавляется суффикс `-2`.

**Не ставь `#` перед номером.** На диске он допустим, но ломает каждую wikilink-вставку:
Obsidian читает `![[файл#1.jpg]]` как «файл, заголовок 1.jpg». Плагин вырезает решётку,
и нумерация при этом тихо ломалась, поэтому в шаблоне по умолчанию стоит знак номера `№`.
Распознаются маркеры `№N`, `#N`, `(N)` и `-N` в конце имени.

Шаблон, сохранённый старой версией, исправляется автоматически при загрузке:
`#{index}` и `-{index}` переписываются в `№{index}`. Исправление идемпотентно.

### Формат изображения

| Формат | Поведение |
|---|---|
| JPEG (по умолчанию) | качество из активного пресета, примерно 0.92–0.95 |
| WebP | меньше при том же визуальном качестве, ограничение 0.95 |
| PNG | без сжатия и самый большой; 4K-стилл может занимать несколько мегабайт |

Расширение берётся из реально записанных байт и никогда не задаётся жёстко. Если
камера отдаёт `image/png` из `takePhoto()`, файл получит `.png` даже когда в настройках
выбран JPEG, но перед записью он будет перекодирован в выбранный формат.

Файл в `_raw/` сохраняет собственный формат камеры, поэтому расширение там может
отличаться от обработанной папки. Так и задумано.

## Управление камерой

Разверни блок **Управление камерой** под превью. Панель строится по тому, что реально
сообщает подключённый трек, поэтому камера без подвеса просто не покажет ползунков PTZ.

| Параметр | Замечания |
|---|---|
| Поворот, наклон | положение подвеса, применяется через `applyConstraints` |
| Зум | в единицах устройства; на многих камерах это кроп сенсора |
| Режим фокуса | Авто / Вручную, только если устройство отдаёт оба |
| Дистанция фокуса | процент диапазона камеры, не сантиметры |
| Режим баланса белого | Авто / Вручную |
| Цветовая температура | в кельвинах, в пределах диапазона устройства |
| Яркость, контраст | если отдаются |

Выдержки и ISO здесь намеренно нет: браузеры не отдают их для UVC-камер, даже если
фирменный софт умеет их менять.

При переключении фокуса или баланса белого в «Вручную» сразу применяется текущее
значение ползунка, иначе камера сохранит то, что выбрал авторежим.

### Пресеты камеры

Под ползунками — сохранённые состояния для текущей камеры:

- введи название и нажми **Сохранить текущие**, чтобы запомнить поворот, наклон, зум,
  режим и дистанцию фокуса, режим и температуру баланса белого, яркость и контраст
- выбери пресет и нажми **Применить**, чтобы вернуть всё сразу
- нажми **Удалить**, чтобы убрать выбранный пресет

Пресеты привязаны к **метке** камеры, а не к её id, потому что id меняется между
сессиями и после переподключения. Сохраняются только те значения, которые устройство
реально отдаёт.

## Режимы вставки

**В позицию курсора** (по умолчанию). Снимки вставляются туда, где стоит каретка
в активном редакторе. Предсказуемо и не зависит от разметки заметки.

**По якорю.** Два механизма, проверяются по порядку:

1. **Тег-якорь** — если в заметке есть настроенный маркер, снимки вставляются сразу
   после него:

   ```markdown
   <!-- camera-captures -->
   ```

   Это HTML-комментарий, поэтому в режиме чтения маркер не виден, и его можно
   заранее расставить в шаблоне.

2. **Заголовок-якорь** — если тега нет, снимки добавляются в конец раздела
   с таким заголовком:

   ```markdown
   ## Camera Captures
   ```

   Заголовки сравниваются без эмодзи, пунктуации и учёта регистра. Раздел
   заканчивается на следующем заголовке того же или более высокого уровня,
   на горизонтальной линии или в конце заметки.

Если не найдено ни то ни другое, плагин вставляет в курсор и сообщает об этом.
Пути, которые уже есть в заметке, пропускаются, поэтому повторное нажатие
«Вставить» не создаёт дубликатов.

## Настройки

| Настройка | По умолчанию | Назначение |
|---|---|---|
| Язык | Авто | Язык интерфейса: Авто, English, Русский |
| Корневая папка для фото | `Camera Captures` | создаётся автоматически |
| Подпапка с оригиналами | `_raw` | необработанные снимки |
| Раскладывать по папке заметки | вкл | повторять папку заметки |
| Шаблон имени файла | `{note} ({date} {time}) №{index}` | именование |
| Формат изображения | JPEG | JPEG, WebP или PNG |
| Режим вставки | В позицию курсора | курсор или якорь |
| Тег-якорь | `<!-- camera-captures -->` | маркер, после которого вставлять |
| Заголовок-якорь | `## Camera Captures` | раздел-запасной вариант |
| Формат ссылки | wikilink | `![[файл|ширина]]` или `![имя](путь)` |
| Ширина вставки | 400 | 0 — ссылки без размера |
| Запрашиваемое разрешение | `3840x2160` | ideal-ограничения, драйвер может отдать меньше |
| Показывать виртуальные камеры | выкл | показывать OBS, NVIDIA Broadcast, Animaze и подобные |
| Пресет кадрирования | Original | `Original`, `4:3`, `16:9`, `1:1` |
| Быстрые метки | пусто | свои кнопки в панели |
| Порог предупреждения о смазе | 12 | 0 — отключить проверку |
| Опрашивать виртуальные камеры при диагностике | выкл | измерение виртуальных драйверов добавляет ~30 с |
| Адрес сервера | пусто | опциональный локальный сервер обработки |

### Быстрые метки

По умолчанию список пуст. Добавь любое количество меток в настройках — каждая
станет кнопкой в панели съёмки. Выбранная метка дописывается в имя файла и
показывается под превью.

## Пресеты

Применяются при съёмке к каждому кадру, чтобы галерея выглядела однородно.

| Пресет | Поведение |
|---|---|
| `Original` | без изменения размера; перекодируется только при смене формата |
| `4:3` | длинная сторона 2400 px, одинаковые поля на тёмном фоне |
| `16:9` | длинная сторона 2560 px, одинаковые поля на тёмном фоне |
| `1:1` | квадрат 2000 px, одинаковые поля на тёмном фоне |

Необработанный кадр сохраняется всегда, поэтому смена пресета ничего не теряет.

## Провайдеры хранения

Сохранение идёт через интерфейс `StorageProvider`. Реализация по умолчанию,
`VaultStorageProvider`, пишет в волт. Интерфейс отдаёт только то, что нужно конвейеру
съёмки — создать цепочку папок, проверить существование, перечислить имена файлов,
записать байты — и принимает обычные пути через `/`, поэтому будущий провайдер WebDAV
или S3 сможет повторять ту же структуру папок без правок в коде съёмки.

Это задел: удалённого провайдера пока нет и выбирать его в интерфейсе тоже нельзя.

## Замечания по камерам

Плагин управляет камерой только штатными Chromium media API, поэтому работает
с любой камерой, которую видит браузер. Для стационарной настольной съёмки:

- Отключи фирменное авто-кадрирование и трекинг при съёмке серии. Если кадр
  смещается между снимками, поля пресета уже не совпадают
- Зафиксируй экспозицию и баланс белого, иначе цвет плавает от снимка к снимку
- Не используй цифровой зум: это кроп сенсора, а детали обычно и есть цель
- Фирменные функции, реализованные проприетарными XU-контролами, из браузерного
  контекста недоступны, их надо настраивать в приложении производителя
- **Одна камера — одно приложение.** Камеру может открыть только один потребитель.
  Если панель съёмки подключена, диагностика не сможет открыть это устройство и
  пропустит его с пометкой. И наоборот: если камеру держит другое приложение, панель
  сообщит, что камера не отвечает, вместо бесконечного ожидания

## Диагностика

Команда `Диагностика камеры (отчёт в заметку)` создаёт в волте файл
**Camera 360Link Diagnostics.md**. Для каждой проверяемой камеры в нём записано,
какое разрешение реально выдаётся на три запроса, `getSettings()`, `getCapabilities()`,
доступен ли `ImageCapture.takePhoto()`, а также размер, формат, разрешение и время
стилла против кадра из видеопотока, включая то, какой из двух вариантов выберет
`captureStill()`.

**Виртуальные камеры по умолчанию не опрашиваются.** На типичном рабочем столе с OBS,
NVIDIA Broadcast и утилитой производителя их шесть, и каждая стоит несколько секунд —
это примерно удваивает время прогона. Включи «Опрашивать виртуальные камеры при
диагностике», когда отчёт должен описывать всё окружение, например при создании issue.

### Отчёт пишется по ходу прогона

1. шапка попадает на диск до первого обращения к камере, со строкой `started:`
2. список устройств записывается сразу после перечисления
3. блок каждой камеры записывается сразу после её проверки
4. раздел `Finished` со строкой `finished:` закрывает отчёт в конце

Пока прогон идёт, файл заканчивается маркером:

```markdown
---

_[run in progress, started 2026-12-06T18:30:00.000Z, last step: camera 3 of 8: Insta360 Link 2 Pro]_
```

Поэтому даже зависший или убитый прогон оставляет ответ на два вопроса: это тот запуск,
который я только что начал (`started:`), и где он остановился (`last step:`). Если прогон
упал с ошибкой, раздел `Interrupted` фиксирует шаг и текст ошибки.

Ход выполнения также виден в постоянном уведомлении, а у каждого обращения к камере есть
**таймаут 5 секунд**. Камера, которая не ответила, помечается как `device busy, skipped`,
и проверка продолжается.

Тело отчёта намеренно на английском, локализованы только уведомления.

## Лицензия

MIT
