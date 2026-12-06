/**
 * Localization for the whole plugin interface: settings, buttons, notices and
 * commands. Two languages are shipped, English and Russian.
 *
 * Keys are flat strings so the dictionary stays easy to audit. Placeholders use
 * {name} syntax and are substituted by translate().
 */

export type Lang = "en" | "ru";
export type LanguageSetting = "auto" | "en" | "ru";

type Dict = Record<string, string>;

const EN: Dict = {
	"plugin.name": "Camera 360Link",

	"cmd.openPanel": "Open capture panel",
	"cmd.shoot": "Take a photo",
	"cmd.insert": "Insert session photos into note",
	"cmd.diagnostics": "Run camera diagnostics (report to note)",

	"block.quickCapture": "📷 Quick Capture",
	"block.cameraSetup": "🎛️ Camera Setup",
	"block.quickCaptureTooltip": "Take a photo now and put it into this note",
	"block.cameraSetupTooltip": "Open the camera panel to adjust gimbal, zoom and focus",

	"panel.refresh": "Refresh",
	"panel.starting": "Starting camera…",
	"panel.noCameras": "No cameras found",
	"panel.noPhysicalCameras": "No physical cameras found. Enable virtual cameras in the settings if you need them",
	"panel.connecting": "Connecting…",
	"panel.deviceListError": "Could not list cameras: {error}",
	"panel.cameraError": "Camera error: {error}",
	"panel.shoot": "Take photo",
	"panel.insert": "Insert into note",
	"panel.clear": "Clear session",
	"panel.sessionEmpty": "Session is empty",
	"panel.noTag": "no tag",
	"panel.remove": "Remove",
	"panel.grid": "Grid",
	"panel.gridTooltip": "Show the rule-of-thirds grid and the centre cross",
	"panel.targetNote": "Note: {note}",
	"panel.targetFolder": "Folder: {folder}",
	"panel.targetName": "File: {name}",
	"panel.noActiveNote": "No active note",
	"panel.vaultRoot": "vault root",
	"panel.sourceStill": "full-resolution still",
	"panel.sourceFrame": "video frame",

	"panel.controls": "Camera controls",
	"panel.controlsHint": "Values are applied to the live stream immediately",
	"panel.noControls": "This camera does not expose any adjustable controls",
	"panel.pan": "Pan",
	"panel.tilt": "Tilt",
	"panel.zoom": "Zoom",
	"panel.focus": "Focus",
	"panel.focusMode": "Focus mode",
	"panel.focusAuto": "Auto",
	"panel.focusManual": "Manual",
	"panel.focusDistance": "Focus distance",
	"panel.whiteBalance": "White balance",
	"panel.whiteBalanceMode": "White balance mode",
	"panel.wbAuto": "Auto",
	"panel.wbManual": "Manual",
	"panel.colorTemperature": "Color temperature",
	"panel.brightness": "Brightness",
	"panel.contrast": "Contrast",

	"panel.cameraPresets": "Camera presets",
	"panel.presetSelect": "Preset",
	"panel.presetApply": "Apply",
	"panel.presetDelete": "Delete",
	"panel.presetNamePlaceholder": "new preset name",
	"panel.presetSave": "Save current",
	"panel.noPresets": "No presets for this camera yet",

	"notice.cameraNotConnected": "Camera is not connected",
	"notice.cameraBusy": "The camera is not responding. Close other apps that may hold it and try again",
	"notice.panelNotReady": "Could not open the capture panel",
	"notice.saved": "Saved: {path} ({source}, {device})",
	"notice.savedAndInserted": "Saved and inserted into “{heading}”: {path}",
	"notice.blurry": "Looks blurry (score {score}), consider retaking",
	"notice.captureFailed": "Capture failed: {error}",
	"notice.noShots": "Session is empty",
	"notice.noActiveNote": "Open a note first",
	"notice.allInserted": "All photos are already in the note",
	"notice.inserted": "Inserted: {count}",
	"notice.insertedPartial": "Inserted: {count}, already present: {skipped}",
	"notice.anchorMissing": "Anchor not found, inserted at the cursor",
	"notice.diagRunning": "Collecting camera diagnostics…",
	"notice.diagWarmup": "Diagnostics: requesting camera permission…",
	"notice.diagProgress": "Camera {current} of {total}: {label}",
	"notice.diagWriting": "Diagnostics: writing the report…",
	"notice.diagSaved": "Report saved: {path}",
	"notice.diagFailed": "Could not write the report: {error}",
	"notice.presetSaved": "Preset saved: {name}",
	"notice.presetApplied": "Preset applied: {name}",
	"notice.presetDeleted": "Preset deleted: {name}",
	"notice.presetNameRequired": "Enter a preset name first",
	"notice.controlsFailed": "Could not apply the camera setting: {error}",

	"settings.storage": "Storage",
	"settings.photosFolder": "Captures folder",
	"settings.photosFolderDesc": "Root folder for photos, created automatically. An empty value means the vault root.",
	"settings.rawSubfolder": "Raw subfolder",
	"settings.rawSubfolderDesc": "Untouched captures inside the captures folder, kept so photos can be re-rendered with another preset later.",
	"settings.groupByParentFolder": "Group by note folder",
	"settings.groupByParentFolderDesc": "Save photos into a subfolder named after the folder the note lives in. Notes in the vault root go straight into the captures folder.",
	"settings.filenameTemplate": "File name template",
	"settings.filenameTemplateDesc": "Available placeholders: {note} {date} {time} {index} {tag}. The index is per note and per folder, so names never collide. The hash character cannot be used: it breaks wikilinks, which is why the default uses the numero sign.",
	"settings.imageFormat": "Image format",
	"settings.imageFormatDesc": "The saved file extension always matches the actual file contents. PNG keeps the untouched still at the largest size.",
	"settings.formatJpeg": "JPEG (smaller, default)",
	"settings.formatWebp": "WebP (smallest)",
	"settings.formatPng": "PNG (lossless, largest)",

	"settings.insertion": "Insertion",
	"settings.insertionMode": "Insertion mode",
	"settings.insertionModeDesc": "Where new photos are placed in the note.",
	"settings.modeCursor": "At the cursor",
	"settings.modeAnchor": "At an anchor (tag or heading)",
	"settings.anchorTag": "Anchor tag",
	"settings.anchorTagDesc": "Photos are inserted right after this marker if it exists in the note. Leave empty to disable.",
	"settings.anchorHeading": "Anchor heading",
	"settings.anchorHeadingDesc": "Used when the tag is absent: photos are appended to the end of this section. Matched without emoji and case.",
	"settings.embedStyle": "Link format",
	"settings.embedStyleDesc": "Wikilinks let Obsidian resize and navigate. Markdown links are portable to other editors.",
	"settings.embedWidth": "Embed width (px)",
	"settings.embedWidthDesc": "0 inserts links without a size, so the image takes the full width.",

	"settings.gallery": "Gallery",
	"settings.autoInsert": "Auto-insert capture into note",
	"settings.autoInsertDesc": "Write every photo straight into the gallery section instead of leaving it in the side panel.",
	"settings.galleryHeading": "Gallery heading",
	"settings.galleryHeadingDesc": "Section that receives the photos. Its body is kept as a callout so the photos lay out as a two column grid. Leave empty for the default for the current interface language.",
	"settings.galleryHeadingAuto": "Automatic (## Gallery / ## Галерея)",

	"settings.language": "Language",
	"settings.languageDesc": "Interface language of the plugin.",
	"settings.languageAuto": "Auto (Obsidian language)",

	"settings.capture": "Capture",
	"settings.resolution": "Requested resolution",
	"settings.resolutionDesc": "Width and height separated by x, for example 3840x2160. The driver may return less.",
	"settings.showVirtualCameras": "Show virtual cameras",
	"settings.showVirtualCamerasDesc": "Also list virtual devices such as OBS, NVIDIA Broadcast, Animaze, FaceRig or vendor virtual cameras. Off by default because they clutter the device list.",
	"settings.showGridOverlay": "Show alignment grid",
	"settings.showGridOverlayDesc": "Draw a rule-of-thirds grid and a centre cross over the preview, to line up a subject with the gimbal.",
	"settings.preset": "Framing preset",
	"settings.presetDesc": "Applied to every photo: same canvas, same margins, same background.",
	"settings.presetActive": "Active preset: {name} | aspect {aspect} | long side {longSide} px | quality {quality}%",
	"settings.presetOriginal": "Original size, no resizing",
	"settings.quickTags": "Quick tags",
	"settings.quickTagsDesc": "Buttons shown in the capture panel. The selected tag is added to the file name and to the preview strip.",
	"settings.quickTagsAdd": "Add",
	"settings.quickTagsPlaceholder": "for example front, back, detail",
	"settings.quickTagsEmpty": "No tags yet",
	"settings.quickTagsRemove": "Remove",
	"settings.sharpness": "Blur warning threshold",
	"settings.sharpnessDesc": "Below this sharpness score the plugin suggests retaking the photo. 0 disables the check.",

	"settings.diagnostics": "Diagnostics",
	"settings.diagVirtual": "Probe virtual cameras during diagnostics",
	"settings.diagVirtualDesc": "Also measure OBS, NVIDIA Broadcast, Animaze and similar drivers. Off by default: each of them adds several seconds and they rarely matter for capture.",

	"settings.processing": "Local processing server",
	"settings.server": "Server URL",
	"settings.serverDesc": "Optional: background removal, tagging, duplicate search. Leave empty to stay fully offline.",
};

const RU: Dict = {
	"plugin.name": "Camera 360Link",

	"cmd.openPanel": "Открыть панель съёмки",
	"cmd.shoot": "Сделать снимок",
	"cmd.insert": "Вставить снимки сессии в заметку",
	"cmd.diagnostics": "Диагностика камеры (отчёт в заметку)",

	"block.quickCapture": "📷 Быстрый снимок",
	"block.cameraSetup": "🎛️ Настройка камеры",
	"block.quickCaptureTooltip": "Сделать снимок и вставить его в эту заметку",
	"block.cameraSetupTooltip": "Открыть панель камеры для настройки подвеса, зума и фокуса",

	"panel.refresh": "Обновить",
	"panel.starting": "Запуск камеры…",
	"panel.noCameras": "Камеры не найдены",
	"panel.noPhysicalCameras": "Физические камеры не найдены. Включи виртуальные камеры в настройках, если они нужны",
	"panel.connecting": "Подключение…",
	"panel.deviceListError": "Не удалось получить список камер: {error}",
	"panel.cameraError": "Ошибка камеры: {error}",
	"panel.shoot": "Снять",
	"panel.insert": "Вставить в заметку",
	"panel.clear": "Очистить сессию",
	"panel.sessionEmpty": "Сессия пуста",
	"panel.noTag": "без метки",
	"panel.remove": "Удалить",
	"panel.grid": "Сетка",
	"panel.gridTooltip": "Показывать сетку третей и перекрестие в центре",
	"panel.targetNote": "Заметка: {note}",
	"panel.targetFolder": "Папка: {folder}",
	"panel.targetName": "Имя: {name}",
	"panel.noActiveNote": "Активная заметка не найдена",
	"panel.vaultRoot": "корень волта",
	"panel.sourceStill": "полноразмерный стилл",
	"panel.sourceFrame": "кадр из потока",

	"panel.controls": "Управление камерой",
	"panel.controlsHint": "Значения применяются к живому потоку сразу",
	"panel.noControls": "Эта камера не отдаёт настраиваемых параметров",
	"panel.pan": "Поворот",
	"panel.tilt": "Наклон",
	"panel.zoom": "Зум",
	"panel.focus": "Фокус",
	"panel.focusMode": "Режим фокуса",
	"panel.focusAuto": "Авто",
	"panel.focusManual": "Вручную",
	"panel.focusDistance": "Дистанция фокуса",
	"panel.whiteBalance": "Баланс белого",
	"panel.whiteBalanceMode": "Режим баланса белого",
	"panel.wbAuto": "Авто",
	"panel.wbManual": "Вручную",
	"panel.colorTemperature": "Цветовая температура",
	"panel.brightness": "Яркость",
	"panel.contrast": "Контраст",

	"panel.cameraPresets": "Пресеты камеры",
	"panel.presetSelect": "Пресет",
	"panel.presetApply": "Применить",
	"panel.presetDelete": "Удалить",
	"panel.presetNamePlaceholder": "название нового пресета",
	"panel.presetSave": "Сохранить текущие",
	"panel.noPresets": "Для этой камеры пресетов пока нет",

	"notice.cameraNotConnected": "Камера не подключена",
	"notice.cameraBusy": "Камера не отвечает. Закрой приложения, которые могут её держать, и попробуй снова",
	"notice.panelNotReady": "Не удалось открыть панель съёмки",
	"notice.saved": "Сохранено: {path} ({source}, {device})",
	"notice.savedAndInserted": "Сохранено и вставлено в «{heading}»: {path}",
	"notice.blurry": "Похоже на смаз (резкость {score}), стоит переснять",
	"notice.captureFailed": "Ошибка съёмки: {error}",
	"notice.noShots": "В сессии нет снимков",
	"notice.noActiveNote": "Сначала открой заметку",
	"notice.allInserted": "Все снимки уже есть в заметке",
	"notice.inserted": "Вставлено: {count}",
	"notice.insertedPartial": "Вставлено: {count}, уже были: {skipped}",
	"notice.anchorMissing": "Якорь не найден, вставлено в курсор",
	"notice.diagRunning": "Собираю диагностику камер…",
	"notice.diagWarmup": "Диагностика: запрашиваю доступ к камере…",
	"notice.diagProgress": "Камера {current} из {total}: {label}",
	"notice.diagWriting": "Диагностика: записываю отчёт…",
	"notice.diagSaved": "Отчёт сохранён: {path}",
	"notice.diagFailed": "Не удалось записать отчёт: {error}",
	"notice.presetSaved": "Пресет сохранён: {name}",
	"notice.presetApplied": "Пресет применён: {name}",
	"notice.presetDeleted": "Пресет удалён: {name}",
	"notice.presetNameRequired": "Сначала введи название пресета",
	"notice.controlsFailed": "Не удалось применить параметр камеры: {error}",

	"settings.storage": "Хранение",
	"settings.photosFolder": "Корневая папка для фото",
	"settings.photosFolderDesc": "Создаётся автоматически. Пустое значение — корень волта.",
	"settings.rawSubfolder": "Подпапка с оригиналами",
	"settings.rawSubfolderDesc": "Необработанные снимки внутри корневой папки. Нужны, чтобы позже пересобрать фото другим пресетом.",
	"settings.groupByParentFolder": "Раскладывать по папке заметки",
	"settings.groupByParentFolderDesc": "Сохранять снимки в подпапку с именем папки, где лежит заметка. Заметки в корне волта попадают прямо в корневую папку.",
	"settings.filenameTemplate": "Шаблон имени файла",
	"settings.filenameTemplateDesc": "Доступные подстановки: {note} {date} {time} {index} {tag}. Номер считается отдельно для каждой заметки и папки, поэтому имена не совпадают. Решётку использовать нельзя: она ломает wikilink, поэтому в шаблоне по умолчанию стоит знак номера.",
	"settings.imageFormat": "Формат изображения",
	"settings.imageFormatDesc": "Расширение сохранённого файла всегда совпадает с реальным содержимым. PNG сохраняет стилл без сжатия, но занимает больше всего места.",
	"settings.formatJpeg": "JPEG (меньше, по умолчанию)",
	"settings.formatWebp": "WebP (самый компактный)",
	"settings.formatPng": "PNG (без сжатия, самый большой)",

	"settings.insertion": "Вставка в заметку",
	"settings.insertionMode": "Режим вставки",
	"settings.insertionModeDesc": "Куда попадают новые снимки в заметке.",
	"settings.modeCursor": "В позицию курсора",
	"settings.modeAnchor": "По якорю (тег или заголовок)",
	"settings.anchorTag": "Тег-якорь",
	"settings.anchorTagDesc": "Снимки вставляются сразу после этого маркера, если он есть в заметке. Пустое значение отключает.",
	"settings.anchorHeading": "Заголовок-якорь",
	"settings.anchorHeadingDesc": "Используется, если тега нет: снимки добавляются в конец этого раздела. Эмодзи и регистр не важны.",
	"settings.embedStyle": "Формат ссылки",
	"settings.embedStyleDesc": "Wikilink понимает Obsidian и позволяет задавать размер. Markdown-ссылка переносима в другие редакторы.",
	"settings.embedWidth": "Ширина вставки, px",
	"settings.embedWidthDesc": "0 — без указания размера, картинка на всю ширину.",

	"settings.gallery": "Галерея",
	"settings.autoInsert": "Сразу вставлять снимок в заметку",
	"settings.autoInsertDesc": "Записывать каждый снимок прямо в раздел галереи, а не оставлять его в правой панели.",
	"settings.galleryHeading": "Заголовок галереи",
	"settings.galleryHeadingDesc": "Раздел, куда попадают снимки. Его содержимое хранится в виде callout, поэтому фото выстраиваются сеткой по два в ряд. Пустое значение — вариант по умолчанию для текущего языка интерфейса.",
	"settings.galleryHeadingAuto": "Автоматически (## Gallery / ## Галерея)",

	"settings.language": "Язык",
	"settings.languageDesc": "Язык интерфейса плагина.",
	"settings.languageAuto": "Авто (язык Obsidian)",

	"settings.capture": "Съёмка",
	"settings.resolution": "Запрашиваемое разрешение",
	"settings.resolutionDesc": "Ширина и высота через x, например 3840x2160. Драйвер может отдать меньше.",
	"settings.showVirtualCameras": "Показывать виртуальные камеры",
	"settings.showVirtualCamerasDesc": "Показывать в списке и виртуальные устройства: OBS, NVIDIA Broadcast, Animaze, FaceRig и виртуальные камеры производителей. По умолчанию выключено, чтобы не засорять список.",
	"settings.showGridOverlay": "Показывать сетку выравнивания",
	"settings.showGridOverlayDesc": "Рисовать поверх превью сетку третей и перекрестие в центре, чтобы выравнивать предмет подвесом.",
	"settings.preset": "Пресет кадрирования",
	"settings.presetDesc": "Применяется к каждому снимку: одинаковый холст, поля и фон.",
	"settings.presetActive": "Активный пресет: {name} | аспект {aspect} | длинная сторона {longSide} px | качество {quality}%",
	"settings.presetOriginal": "Исходный размер, без изменения размера",
	"settings.quickTags": "Быстрые метки",
	"settings.quickTagsDesc": "Кнопки в панели съёмки. Выбранная метка добавляется в имя файла и показывается на превью.",
	"settings.quickTagsAdd": "Добавить",
	"settings.quickTagsPlaceholder": "например спереди, сзади, деталь",
	"settings.quickTagsEmpty": "Меток пока нет",
	"settings.quickTagsRemove": "Удалить",
	"settings.sharpness": "Порог предупреждения о смазе",
	"settings.sharpnessDesc": "Ниже этого значения плагин предложит переснять. 0 — отключить проверку.",

	"settings.diagnostics": "Диагностика",
	"settings.diagVirtual": "Опрашивать виртуальные камеры при диагностике",
	"settings.diagVirtualDesc": "Дополнительно проверять OBS, NVIDIA Broadcast, Animaze и подобные драйверы. По умолчанию выключено: каждый добавляет несколько секунд, а для съёмки они обычно не нужны.",

	"settings.processing": "Локальный сервер обработки",
	"settings.server": "Адрес сервера",
	"settings.serverDesc": "Опционально: вырезание фона, теги, поиск дублей. Пустое значение — плагин работает полностью офлайн.",
};

const DICTS: Record<Lang, Dict> = { en: EN, ru: RU };

/** Obsidian keeps its interface language in localStorage under "language". */
export function getObsidianLang(): Lang {
	try {
		const raw = window.localStorage.getItem("language");
		if (raw && raw.toLowerCase().startsWith("ru")) return "ru";
	} catch (e) {
		/* localStorage may be unavailable */
	}
	const nav = (navigator.language || "en").toLowerCase();
	return nav.startsWith("ru") ? "ru" : "en";
}

export function resolveLang(setting: LanguageSetting): Lang {
	if (setting === "en") return "en";
	if (setting === "ru") return "ru";
	return getObsidianLang();
}

export function translate(lang: Lang, key: string, vars?: Record<string, string | number>): string {
	const dict = DICTS[lang] ?? EN;
	let text = dict[key] ?? EN[key] ?? key;
	if (vars) {
		for (const name of Object.keys(vars)) {
			text = text.split("{" + name + "}").join(String(vars[name]));
		}
	}
	return text;
}
