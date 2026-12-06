[English](#english) | [Русский](#русский)

<a id="english"></a>

# Camera 360Link

Capture photos from a webcam and insert them straight into your Obsidian notes.
Built for desk and overhead setups, where the camera stays in a fixed position and
you photograph things on the table in front of it.

The plugin keeps a persistent capture panel open, so a series of photos can be taken
without reopening a dialog, reviewed in a thumbnail strip, and inserted into the note
in one action.

## Why not fork the existing camera plugin

The well-known community camera plugin is roughly 270 lines with the whole camera
lifecycle inside a single `onOpen()` closure. Reusing it would have meant carrying
its problems:

| Issue in the original | Consequence |
|---|---|
| `audio: true` when taking a photo | an extra microphone permission prompt and a slower stream start |
| no resolution constraints | a 4K camera delivers 640×480 or 720p |
| photo is a PNG frame of the preview | tens of megabytes per file instead of a normal JPEG |
| the modal closes after every shot | a subject is photographed in five or six passes |
| `if (!fileExists) createBinary(...)` | on a name collision the file is **not written**, but the link is still inserted |
| inline `![name](path)` links | no wikilink sizing and no navigation |
| the single setting is a folder | no presets, no device profile, no naming control |

Camera 360Link is a rewrite, not a fork.

## Features

- **Side panel, not a modal**: shoot the whole series, then insert once
- **Session strip**: thumbnails, per-photo removal, quick tag buttons
- **Multiple cameras** with label-based profiles; `deviceId` is not stable between sessions
- **`ImageCapture.takePhoto()`** for a full-resolution still, with a fallback to a frame from the video stream
- **Framing presets**: `Original`, `4:3`, `16:9`, `1:1`
- **Raw plus processed**: originals kept in `_raw/`, so photos can be re-rendered with another preset later
- **Safe file names**: characters illegal on Windows are replaced, emoji stripped, index numbering per note
- **Full vault paths in links**, so duplicate file names elsewhere in the vault cannot break an embed
- **Two insertion modes**: at the cursor, or at an anchor tag or heading
- **Blur warning** based on the variance of a Laplacian
- **Target preview** before a single photo is taken: folder, name and index
- **Interface in English and Russian**, switched automatically or manually
- **Camera diagnostics** command that writes a technical report to the vault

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
npm test          # unit tests for the insertion logic, Obsidian not required
npm run dev       # watch build
```

## Commands

| Command | Purpose |
|---|---|
| Open capture panel | shows the side panel with the live preview |
| Take a photo | captures without leaving the keyboard |
| Insert session photos into note | writes the gallery into the note |
| Run camera diagnostics (report to note) | writes a technical report to the vault |

Inside the panel, `Space` takes a photo.

## Daily workflow

1. Open the note you want the photos in
2. Open the capture panel from the ribbon or the command palette
3. Optionally pick a quick tag, then press `Space` for each photo
4. Review the strip, remove anything you do not want
5. Press **Insert into note**

The target line under the preview always shows the folder, file name and index the
next photo will get.

## Where files go

```
Camera Captures/
  My Project/
    Note title (2026-01-01 10-00-00) #1.jpg
    Note title (2026-01-01 10-00-05) #2.jpg
  _raw/
    My Project/
      Note title (2026-01-01 10-00-00) #1.jpg
```

- The captures folder is configurable and defaults to `Camera Captures`
- **Group by note folder** is on by default: if the note lives in `Projects/Alpha`,
  photos go to `Camera Captures/Projects/Alpha`. A note in the vault root lands
  directly in `Camera Captures`
- `_raw/` mirrors the same structure and holds the untouched captures

### File name template

Default: `{note} ({date} {time}) #{index}`

| Placeholder | Value |
|---|---|
| `{note}` | the note title, sanitized |
| `{date}` | `YYYY-MM-DD` |
| `{time}` | `HH-mm-ss` |
| `{index}` | next free number for this note in this folder, starting at 1 |
| `{tag}` | the quick tag selected at capture time, if any |

The index is derived from the files already on disk, not from a stored counter, so it
survives restarts, manual renames and sync between machines. A name collision still
gets a `-2` suffix rather than overwriting anything.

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

   Headings are compared without emoji, punctuation or case, so `## 📷 Camera Captures`
   also matches. A section ends at the next heading of the same or higher level, at a
   horizontal rule, or at the end of the note.

If neither is found, the plugin falls back to the cursor and says so. Paths already
present in the note are skipped, so pressing insert twice cannot duplicate embeds.

## Settings

| Setting | Default | Purpose |
|---|---|---|
| Language | Auto | Interface language: Auto, English, Русский. Auto follows the Obsidian language |
| Captures folder | `Camera Captures` | root folder, created automatically |
| Raw subfolder | `_raw` | untouched captures |
| Group by note folder | on | mirror the note's parent folder |
| File name template | `{note} ({date} {time}) #{index}` | naming |
| Insertion mode | At the cursor | cursor or anchor |
| Anchor tag | `<!-- camera-captures -->` | marker inserted after |
| Anchor heading | `## Camera Captures` | fallback section |
| Link format | wikilink | `![[file|width]]` or `![name](path)` |
| Embed width | 400 | 0 inserts links with no size |
| Requested resolution | `3840x2160` | ideal constraints, the driver may return less |
| Framing preset | Original | `Original`, `4:3`, `16:9`, `1:1` |
| Quick tags | empty | your own buttons shown in the panel |
| Blur warning threshold | 12 | 0 disables the check |
| Server URL | empty | optional local processing server |

### Quick tags

An empty list by default. Add any number of labels in the settings; each becomes a
button in the capture panel. The selected tag is appended to the file name and shown
under the thumbnail. Useful for `front`, `back`, `macro`, `detail`, or anything else
you photograph repeatedly.

## Presets

Applied at capture time to every photo, so a gallery stays visually consistent.

| Preset | Behaviour |
|---|---|
| `Original` | no resize, no re-encode; the still is saved as delivered |
| `4:3` | 2400 px long side, uniform margins on a dark background |
| `16:9` | 2560 px long side, uniform margins on a dark background |
| `1:1` | 2000 px square, uniform margins on a dark background |

Because the raw capture is always kept, changing the preset later does not lose
anything: photos can be re-rendered from `_raw/`.

## Camera notes

The plugin drives cameras only through standard Chromium media APIs, so any camera the
browser exposes works. For a fixed desk or overhead setup, a few practical points:

- Turn off vendor auto-framing and tracking while shooting a series. If the frame moves
  between shots, the preset margins no longer line up
- Lock exposure and white balance, otherwise colour drifts between photos
- Avoid digital zoom: it crops the sensor, and detail is usually the point
- Vendor-specific features implemented as proprietary XU controls are not reachable
  from a browser context, so they have to be configured in the vendor application

## Diagnostics

`Run camera diagnostics (report to note)` writes **Camera 360Link Diagnostics.md** to
the vault. For every camera it records the resolution actually granted for three
requests, `getSettings()`, `getCapabilities()`, whether `ImageCapture.takePhoto()` is
available, and the size, format, dimensions and timing of a still versus a frame from
the video stream. Useful when filing an issue. The report body is in English by design;
only the notices are localized.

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

## Зачем свой плагин, а не форк существующего

Известный плагин для съёмки — около 270 строк, весь жизненный цикл камеры внутри одной
функции `onOpen()`. Форк означал бы перенос его проблем:

| Проблема в оригинале | Последствие |
|---|---|
| `audio: true` при съёмке фото | лишний запрос доступа к микрофону, медленный старт потока |
| нет ограничений разрешения | 4K-камера отдаёт 640×480 или 720p |
| снимок — PNG-кадр превью | десятки мегабайт на файл вместо нормального JPEG |
| модалка закрывается после каждого снимка | серия снимается в пять-шесть заходов |
| `if (!fileExists) createBinary(...)` | при совпадении имени файл **не создаётся**, а ссылка вставляется |
| инлайн-ссылки `![имя](путь)` | не работают wikilink-размеры и навигация |
| единственная настройка — папка | нет пресетов, профиля камеры и управления именами |

Camera 360Link — переписывание с нуля, а не форк.

## Возможности

- **Панель в сайдбаре, а не модалка**: снимаешь серию, вставляешь одной кнопкой
- **Лента сессии**: превью, удаление отдельного кадра, кнопки быстрых меток
- **Несколько камер** с профилями по `label`; `deviceId` между сессиями меняется
- **`ImageCapture.takePhoto()`** для полноразмерного стилла, с откатом на кадр из видеопотока
- **Пресеты кадрирования**: `Original`, `4:3`, `16:9`, `1:1`
- **Оригинал плюс обработанный файл**: сырьё в `_raw/`, чтобы позже пересобрать фото другим пресетом
- **Безопасные имена**: запрещённые Windows символы заменяются, эмодзи вырезаются, нумерация по заметке
- **Полные пути в ссылках**, поэтому одинаковые имена файлов в других папках волта не ломают вставку
- **Два режима вставки**: в курсор или по якорю — тегу либо заголовку
- **Предупреждение о смазе** по дисперсии лапласиана
- **Предпросмотр цели** до первого снимка: папка, имя и номер
- **Интерфейс на английском и русском**, переключается автоматически или вручную
- **Команда диагностики**, которая пишет технический отчёт в волт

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
npm test          # тесты логики вставки, Obsidian не нужен
npm run dev       # сборка на лету
```

## Команды

| Команда | Назначение |
|---|---|
| Открыть панель съёмки | показывает панель с живым превью |
| Сделать снимок | снимает, не уводя фокус с клавиатуры |
| Вставить снимки сессии в заметку | записывает галерею в заметку |
| Диагностика камеры (отчёт в заметку) | пишет технический отчёт в волт |

Внутри панели `Space` делает снимок.

## Ежедневный сценарий

1. Открой заметку, в которую нужны снимки
2. Открой панель съёмки с ленты или через палитру команд
3. При необходимости выбери быструю метку и жми `Space` на каждый кадр
4. Просмотри ленту, удали лишнее
5. Нажми **Вставить в заметку**

Строка под превью всегда показывает папку, имя файла и номер, которые получит
следующий снимок.

## Куда попадают файлы

```
Camera Captures/
  Мой проект/
    Заголовок заметки (2026-01-01 10-00-00) #1.jpg
    Заголовок заметки (2026-01-01 10-00-05) #2.jpg
  _raw/
    Мой проект/
      Заголовок заметки (2026-01-01 10-00-00) #1.jpg
```

- Корневая папка настраивается, по умолчанию `Camera Captures`
- **Раскладывать по папке заметки** включено по умолчанию: если заметка лежит
  в `Проекты/Альфа`, снимки уйдут в `Camera Captures/Проекты/Альфа`. Заметка
  в корне волта попадёт прямо в `Camera Captures`
- `_raw/` повторяет ту же структуру и хранит необработанные кадры

### Шаблон имени файла

По умолчанию: `{note} ({date} {time}) #{index}`

| Подстановка | Значение |
|---|---|
| `{note}` | заголовок заметки, очищенный от недопустимых символов |
| `{date}` | `ГГГГ-ММ-ДД` |
| `{time}` | `ЧЧ-мм-сс` |
| `{index}` | следующий свободный номер для этой заметки в этой папке, начиная с 1 |
| `{tag}` | быстрая метка, выбранная при съёмке, если есть |

Номер вычисляется по файлам на диске, а не по счётчику в настройках, поэтому
переживает перезапуски, ручные переименования и синхронизацию между машинами.
При совпадении имени всё равно добавляется суффикс `-2`, ничего не перезаписывается.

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

   Заголовки сравниваются без эмодзи, пунктуации и учёта регистра, поэтому
   `## 📷 Camera Captures` тоже подойдёт. Раздел заканчивается на следующем
   заголовке того же или более высокого уровня, на горизонтальной линии или
   в конце заметки.

Если не найдено ни то ни другое, плагин вставляет в курсор и сообщает об этом.
Пути, которые уже есть в заметке, пропускаются, поэтому повторное нажатие
«Вставить» не создаёт дубликатов.

## Настройки

| Настройка | По умолчанию | Назначение |
|---|---|---|
| Язык | Авто | Язык интерфейса: Авто, English, Русский. Авто следует языку Obsidian |
| Корневая папка для фото | `Camera Captures` | создаётся автоматически |
| Подпапка с оригиналами | `_raw` | необработанные снимки |
| Раскладывать по папке заметки | вкл | повторять папку заметки |
| Шаблон имени файла | `{note} ({date} {time}) #{index}` | именование |
| Режим вставки | В позицию курсора | курсор или якорь |
| Тег-якорь | `<!-- camera-captures -->` | маркер, после которого вставлять |
| Заголовок-якорь | `## Camera Captures` | раздел-запасной вариант |
| Формат ссылки | wikilink | `![[файл|ширина]]` или `![имя](путь)` |
| Ширина вставки | 400 | 0 — ссылки без размера |
| Запрашиваемое разрешение | `3840x2160` | ideal-ограничения, драйвер может отдать меньше |
| Пресет кадрирования | Original | `Original`, `4:3`, `16:9`, `1:1` |
| Быстрые метки | пусто | свои кнопки в панели |
| Порог предупреждения о смазе | 12 | 0 — отключить проверку |
| Адрес сервера | пусто | опциональный локальный сервер обработки |

### Быстрые метки

По умолчанию список пуст. Добавь любое количество меток в настройках — каждая
станет кнопкой в панели съёмки. Выбранная метка дописывается в имя файла и
показывается под превью. Удобно для `спереди`, `сзади`, `макро`, `деталь`
и любых других повторяющихся подписей.

## Пресеты

Применяются при съёмке к каждому кадру, чтобы галерея выглядела однородно.

| Пресет | Поведение |
|---|---|
| `Original` | без изменения размера и перекодирования; стилл сохраняется как получен |
| `4:3` | длинная сторона 2400 px, одинаковые поля на тёмном фоне |
| `16:9` | длинная сторона 2560 px, одинаковые поля на тёмном фоне |
| `1:1` | квадрат 2000 px, одинаковые поля на тёмном фоне |

Необработанный кадр сохраняется всегда, поэтому смена пресета ничего не теряет:
фото можно пересобрать из `_raw/`.

## Замечания по камерам

Плагин управляет камерой только штатными Chromium media API, поэтому работает
с любой камерой, которую видит браузер. Для стационарной настольной съёмки есть
несколько практических моментов:

- Отключи фирменное авто-кадрирование и трекинг при съёмке серии. Если кадр
  смещается между снимками, поля пресета уже не совпадают
- Зафиксируй экспозицию и баланс белого, иначе цвет плавает от снимка к снимку
- Не используй цифровой зум: это кроп сенсора, а детали обычно и есть цель
- Фирменные функции, реализованные проприетарными XU-контролами, из браузерного
  контекста недоступны, их надо настраивать в приложении производителя

## Диагностика

Команда `Диагностика камеры (отчёт в заметку)` создаёт в волте файл
**Camera 360Link Diagnostics.md**. Для каждой камеры в нём записано, какое
разрешение реально выдаётся на три запроса, `getSettings()`, `getCapabilities()`,
доступен ли `ImageCapture.takePhoto()`, а также размер, формат, разрешение и время
стилла против кадра из видеопотока. Полезно при создании issue. Тело отчёта
намеренно на английском, локализованы только уведомления.

## Лицензия

MIT
