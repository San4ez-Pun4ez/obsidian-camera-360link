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
- **Pinned preview** with an optional rule-of-thirds grid and centre cross for alignment
- **Inline buttons inside a note**: `camera-actions` block with *Quick Capture* and *Camera Setup*
- **Auto-insert**: photos can go straight into a gallery section instead of the side panel
- **Two column gallery**: photos land in a callout, and the plugin CSS lays them out in pairs
- **Session strip**: thumbnails, per-photo removal, quick tag buttons
- **Multiple cameras** with label-based profiles; `deviceId` is not stable between sessions
- **Virtual device filtering**: OBS, NVIDIA Broadcast, Animaze, FaceRig and vendor virtual cameras are hidden unless you ask for them
- **`ImageCapture.takePhoto()`** for a full-resolution still, with a visible fallback to a frame from the video stream
- **Camera controls** built strictly from `getCapabilities()`: pan, tilt, zoom, focus, white balance, brightness, contrast
- **Camera presets**: save the current PTZ, focus and white balance state under a name and restore it in one click
- **Image format**: JPEG, WebP or PNG, and the saved extension always matches the real file contents
- **Framing presets**: `Original`, `4:3`, `16:9`, `1:1`
- **Raw plus processed**: originals kept in `_raw/`, so photos can be re-rendered later
- **Safe file names**: illegal characters replaced, emoji stripped, index numbering per note
- **Ribbon icon at startup**, no need to run a command first
- **Interface in English and Russian**
- **Never freezes**: every camera access has a deadline, a busy device is skipped with a message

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
| Insert session photos into note | writes the session gallery into the note |
| Run camera diagnostics (report to note) | writes a technical report to the vault |

Inside the panel, `Space` takes a photo.

## Inline buttons in a note

Put this in a note or in a template:

````markdown
```camera-actions
```
````

It renders two native buttons:

| Button | Action |
|---|---|
| 📷 Quick Capture | takes a photo right away and writes it into the gallery section of the current note, without touching the side panel |
| 🎛️ Camera Setup | opens the side panel to adjust gimbal, zoom and focus |

Both are localized: in a Russian interface they read «📷 Быстрый снимок» and
«🎛️ Настройка камеры». The block takes no parameters and can appear several times in
the same note.

A typical template:

````markdown
# {{title}}

```camera-actions
```

## Gallery
````

Quick Capture works even when the panel is closed: it opens the panel in the
background, waits for the camera to be ready, captures, inserts the photo and leaves the
panel available. If the camera is held by another application, the button reports that
instead of silently doing nothing.

## Gallery and the two column grid

When **Auto-insert capture into note** is on, every photo is written straight into the
gallery section instead of the session strip. The section body is kept as a callout:

```markdown
## Gallery

> [!cc-gallery]
> ![[Camera Captures/Note №1.jpg|400]]
> ![[Camera Captures/Note №2.jpg|400]]
```

A callout is used on purpose: its body is still parsed as markdown, so `![[...]]` embeds
keep working, and `styles.css` gets one stable element to turn into a grid:

```css
.callout[data-callout="cc-gallery"] .callout-content {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 8px;
}
```

Two photos per row. An odd last photo stays in a single column instead of stretching to
full width, which is what `minmax(0, 1fr)` plus `align-items: start` guarantees.

If the heading is missing, the plugin creates the whole section at the end of the note.
The heading itself is configurable and defaults to the interface language:
`## Gallery` in English, `## Галерея` in Russian.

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
  photos go to `Camera Captures/Projects/Alpha`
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
renames and sync between machines. A collision still gets a `-2` suffix.

**Do not use `#` before the index.** It is legal on disk but breaks every wikilink
embed, because Obsidian reads `![[file#1.jpg]]` as "file, heading 1.jpg". The plugin
strips it, which silently destroyed the numbering, so the default uses the numero sign
`№` instead. Recognized markers are `№N`, `#N`, `(N)` and a trailing `-N`.

A template stored by an older version is repaired automatically on load.

### Image format

| Format | Behaviour |
|---|---|
| JPEG (default) | quality from the active framing preset, roughly 0.92–0.95 |
| WebP | smaller for the same visual quality, capped at 0.95 |
| PNG | lossless and the largest by far |

The extension is taken from the bytes that were actually written, never hardcoded. The
raw file keeps the camera's own format, so `_raw/` may differ in extension from the
processed folder. That is intentional.

## Panel layout

- **top, fixed**: camera selector, status line, grid toggle and the live preview with the
  alignment overlay. It never scrolls, so the frame stays visible while the gimbal
  sliders are dragged
- **bottom, scrolling**: target file info, camera controls, presets, actions and the
  session strip

## Alignment overlay

A rule-of-thirds grid and a short centre cross are drawn over the preview. Toggle them
with the **Grid** button in the panel header or with **Show alignment grid** in the
settings; enabled by default.

The cross is drawn as two short strokes rather than full-width lines, so the exact centre
of the frame stays readable instead of being covered by a crosshair.

## Camera controls

Expand **Camera controls** under the preview. The panel is generated from what the
connected track actually reports, so a camera without PTZ shows no PTZ sliders.

| Control | Notes |
|---|---|
| Pan, tilt | gimbal position, applied through `applyConstraints` |
| Zoom | reported in device units; on many cameras this is a sensor crop |
| Focus mode | Auto / Manual, only when the device offers both |
| Focus distance | percentage of the camera's own range |
| White balance mode | Auto / Manual |
| Color temperature | in kelvin, within the device range |
| Brightness, contrast | when exposed |

Exposure time and ISO are deliberately absent: browsers do not expose them for UVC
cameras, even on hardware whose vendor software can set them.

### Camera presets

Save pan, tilt, zoom, focus and white balance under a name, restore them in one click,
delete when no longer needed. Presets are bound to the camera **label**, because ids
change between sessions and after a replug.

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
| Auto-insert capture into note | off | write photos into the gallery instead of the strip |
| Gallery heading | auto | `## Gallery` / `## Галерея` by interface language |
| Requested resolution | `3840x2160` | ideal constraints, the driver may return less |
| Show virtual cameras | off | list OBS, NVIDIA Broadcast, Animaze and similar |
| Show alignment grid | on | rule-of-thirds grid and centre cross over the preview |
| Framing preset | Original | `Original`, `4:3`, `16:9`, `1:1` |
| Quick tags | empty | your own buttons shown in the panel |
| Blur warning threshold | 12 | 0 disables the check |
| Probe virtual cameras during diagnostics | off | measuring virtual drivers adds ~30 s |
| Server URL | empty | optional local processing server |

## Storage providers

Saving is routed through a `StorageProvider` interface. The shipped implementation,
`VaultStorageProvider`, writes into the vault. The interface takes plain `/`-separated
paths, so a future WebDAV or S3 provider can mirror the same folder structure without
touching the capture code. There is no remote provider yet.

## Camera notes

- Turn off vendor auto-framing and tracking while shooting a series: if the frame moves
  between shots, the preset margins no longer line up
- Lock exposure and white balance, otherwise colour drifts between photos
- Avoid digital zoom: it crops the sensor, and detail is usually the point
- Vendor features implemented as proprietary XU controls are not reachable from a
  browser context
- **One camera, one application.** If the capture panel is connected, diagnostics cannot
  open that device and will skip it with a note

## Diagnostics

`Run camera diagnostics (report to note)` writes **Camera 360Link Diagnostics.md** to the
vault. For every probeable camera it records the resolution actually granted, `getSettings()`,
`getCapabilities()`, whether `ImageCapture.takePhoto()` is available, and the size, format,
dimensions and timing of a still versus a frame from the video stream.

**Virtual cameras are skipped by default**, because six virtual drivers roughly double the
run. Enable *Probe virtual cameras during diagnostics* when the report should describe the
whole environment.

The report is written incrementally: the header with `started:` lands on disk before the
first camera is touched, and every camera block is flushed as soon as it is measured, so a
run that hangs still shows where it stopped. A trailing marker records the last step.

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
- **Закреплённое превью** с сеткой третей и перекрестием для выравнивания
- **Кнопки прямо в заметке**: блок `camera-actions` с кнопками «Быстрый снимок» и «Настройка камеры»
- **Авто-вставка**: снимки могут уходить сразу в раздел галереи, минуя панель
- **Галерея в две колонки**: фото попадают в callout, а CSS плагина выстраивает их парами
- **Лента сессии**: превью, удаление отдельного кадра, кнопки быстрых меток
- **Несколько камер** с профилями по `label`; `deviceId` между сессиями меняется
- **Фильтр виртуальных устройств**: OBS, NVIDIA Broadcast, Animaze, FaceRig и виртуальные камеры производителей скрыты, пока их не включить
- **`ImageCapture.takePhoto()`** для полноразмерного стилла, с видимым откатом на кадр из видеопотока
- **Управление камерой** строго по `getCapabilities()`: поворот, наклон, зум, фокус, баланс белого, яркость, контраст
- **Пресеты камеры**: сохранить положение подвеса, фокус и баланс белого под именем и вернуть одним нажатием
- **Формат изображения**: JPEG, WebP или PNG, расширение всегда совпадает с содержимым
- **Пресеты кадрирования**: `Original`, `4:3`, `16:9`, `1:1`
- **Оригинал плюс обработанный файл**: сырьё в `_raw/`, чтобы позже пересобрать фото
- **Безопасные имена**: запрещённые символы заменяются, эмодзи вырезаются, нумерация по заметке
- **Иконка на ленте при запуске**, не нужно сначала вызывать команду
- **Интерфейс на английском и русском**
- **Не зависает**: у каждого обращения к камере есть таймаут, занятое устройство пропускается с сообщением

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
| Вставить снимки сессии в заметку | записывает галерею сессии в заметку |
| Диагностика камеры (отчёт в заметку) | пишет технический отчёт в волт |

Внутри панели `Space` делает снимок.

## Кнопки прямо в заметке

Вставь в заметку или в шаблон:

````markdown
```camera-actions
```
````

Появится две нативные кнопки:

| Кнопка | Действие |
|---|---|
| 📷 Быстрый снимок | сразу делает кадр и записывает его в раздел галереи текущей заметки, не открывая панель на переднем плане |
| 🎛️ Настройка камеры | открывает правую панель для настройки подвеса, зума и фокуса |

Обе кнопки локализованы: в английском интерфейсе это «📷 Quick Capture» и
«🎛️ Camera Setup». Блок не принимает параметров и может встречаться в заметке
несколько раз.

Типичный шаблон:

````markdown
# {{title}}

```camera-actions
```

## Галерея
````

«Быстрый снимок» работает и при закрытой панели: открывает её в фоне, ждёт готовности
камеры, снимает, вставляет фото и оставляет панель доступной. Если камеру держит другое
приложение, кнопка сообщит об этом, а не промолчит.

## Галерея и сетка в две колонки

Когда включена настройка **Сразу вставлять снимок в заметку**, каждый кадр пишется
сразу в раздел галереи, минуя ленту сессии. Содержимое раздела хранится в виде callout:

```markdown
## Галерея

> [!cc-gallery]
> ![[Camera Captures/Заметка №1.jpg|400]]
> ![[Camera Captures/Заметка №2.jpg|400]]
```

Callout выбран намеренно: его содержимое всё ещё разбирается как markdown, поэтому
вставки `![[...]]` продолжают работать, а `styles.css` получает один стабильный
элемент, который можно превратить в сетку:

```css
.callout[data-callout="cc-gallery"] .callout-content {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 8px;
}
```

Два фото в ряд. Нечётное последнее фото остаётся в одной колонке и не растягивается на
всю ширину — это обеспечивают `minmax(0, 1fr)` и `align-items: start`.

Если заголовка нет, плагин создаёт раздел целиком в конце заметки. Заголовок
настраивается и по умолчанию следует языку интерфейса: `## Gallery` в английском,
`## Галерея` в русском.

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
При совпадении имени добавляется суффикс `-2`.

**Не ставь `#` перед номером.** На диске он допустим, но ломает каждую wikilink-вставку:
Obsidian читает `![[файл#1.jpg]]` как «файл, заголовок 1.jpg». Плагин вырезает решётку,
и нумерация при этом тихо ломалась, поэтому в шаблоне по умолчанию стоит знак номера `№`.
Распознаются маркеры `№N`, `#N`, `(N)` и `-N` в конце имени.

Шаблон, сохранённый старой версией, исправляется автоматически при загрузке.

### Формат изображения

| Формат | Поведение |
|---|---|
| JPEG (по умолчанию) | качество из активного пресета, примерно 0.92–0.95 |
| WebP | меньше при том же визуальном качестве, ограничение 0.95 |
| PNG | без сжатия и самый большой |

Расширение берётся из реально записанных байт и никогда не задаётся жёстко. Файл
в `_raw/` сохраняет собственный формат камеры, поэтому расширение там может отличаться
от обработанной папки. Так и задумано.

## Компоновка панели

- **верхняя, закреплённая**: выбор камеры, строка состояния, переключатель сетки и живое
  превью с сеткой выравнивания. Не прокручивается, поэтому кадр видно, пока крутишь
  ползунки подвеса
- **нижняя, прокручиваемая**: информация о файле, управление камерой, пресеты, кнопки
  действий и лента сессии

## Сетка выравнивания

Поверх превью рисуется сетка третей и короткое перекрестие в центре. Переключаются
кнопкой **Сетка** в шапке панели или настройкой **Показывать сетку выравнивания**;
по умолчанию включено.

Перекрестие нарисовано двумя короткими штрихами, а не линиями во весь кадр, чтобы
точный центр оставался видимым, а не закрывался прицелом.

## Управление камерой

Разверни блок **Управление камерой** под превью. Панель строится по тому, что реально
сообщает подключённый трек, поэтому камера без подвеса не покажет ползунков PTZ.

| Параметр | Замечания |
|---|---|
| Поворот, наклон | положение подвеса, применяется через `applyConstraints` |
| Зум | в единицах устройства; на многих камерах это кроп сенсора |
| Режим фокуса | Авто / Вручную, только если устройство отдаёт оба |
| Дистанция фокуса | процент диапазона камеры |
| Режим баланса белого | Авто / Вручную |
| Цветовая температура | в кельвинах, в пределах диапазона устройства |
| Яркость, контраст | если отдаются |

Выдержки и ISO здесь намеренно нет: браузеры не отдают их для UVC-камер, даже если
фирменный софт умеет их менять.

### Пресеты камеры

Сохранение поворота, наклона, зума, фокуса и баланса белого под именем, возврат одним
нажатием и удаление. Пресеты привязаны к **метке** камеры, потому что id меняется
между сессиями и после переподключения.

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
| Сразу вставлять снимок в заметку | выкл | писать фото в галерею, минуя ленту |
| Заголовок галереи | авто | `## Gallery` / `## Галерея` по языку интерфейса |
| Запрашиваемое разрешение | `3840x2160` | ideal-ограничения, драйвер может отдать меньше |
| Показывать виртуальные камеры | выкл | показывать OBS, NVIDIA Broadcast, Animaze и подобные |
| Показывать сетку выравнивания | вкл | сетка третей и перекрестие поверх превью |
| Пресет кадрирования | Original | `Original`, `4:3`, `16:9`, `1:1` |
| Быстрые метки | пусто | свои кнопки в панели |
| Порог предупреждения о смазе | 12 | 0 — отключить проверку |
| Опрашивать виртуальные камеры при диагностике | выкл | измерение виртуальных драйверов добавляет ~30 с |
| Адрес сервера | пусто | опциональный локальный сервер обработки |

## Провайдеры хранения

Сохранение идёт через интерфейс `StorageProvider`. Реализация по умолчанию,
`VaultStorageProvider`, пишет в волт. Интерфейс принимает обычные пути через `/`,
поэтому будущий провайдер WebDAV или S3 сможет повторять ту же структуру папок без
правок в коде съёмки. Удалённого провайдера пока нет.

## Замечания по камерам

- Отключи фирменное авто-кадрирование и трекинг при съёмке серии: если кадр смещается
  между снимками, поля пресета уже не совпадают
- Зафиксируй экспозицию и баланс белого, иначе цвет плавает от снимка к снимку
- Не используй цифровой зум: это кроп сенсора, а детали обычно и есть цель
- Фирменные функции, реализованные проприетарными XU-контролами, из браузерного
  контекста недоступны
- **Одна камера — одно приложение.** Если панель съёмки подключена, диагностика не
  сможет открыть это устройство и пропустит его с пометкой

## Диагностика

Команда `Диагностика камеры (отчёт в заметку)` создаёт в волте файл
**Camera 360Link Diagnostics.md**. Для каждой проверяемой камеры записывается реально
выданное разрешение, `getSettings()`, `getCapabilities()`, доступность
`ImageCapture.takePhoto()`, а также размер, формат, разрешение и время стилла против
кадра из видеопотока.

**Виртуальные камеры по умолчанию не опрашиваются**: шесть виртуальных драйверов
примерно удваивают время прогона. Включи «Опрашивать виртуальные камеры при
диагностике», когда отчёт должен описывать всё окружение.

Отчёт пишется по ходу прогона: шапка со строкой `started:` попадает на диск до первого
обращения к камере, блок каждой камеры записывается сразу после её проверки, поэтому
зависший прогон всё равно показывает, где он остановился. В конце файл содержит
маркер последнего шага.

## Лицензия

MIT
