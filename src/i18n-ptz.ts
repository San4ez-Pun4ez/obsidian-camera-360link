import type { Lang } from "./i18n";

/**
 * Strings added by 0.8.0: PTZ, encoders and the storage backend.
 *
 * They live in their own table rather than in `i18n.ts` because the release under
 * catalog review was built from that file, and a feature branch that rewrites it
 * whole makes every review comment land on a moved line. `Camera360LinkPlugin.t()`
 * asks this table first and falls back to the base dictionary, so a call site
 * cannot tell the difference.
 */
type Dict = Record<string, string>;

const EN: Dict = {
	"cmd.zoomInStep": "Zoom In (Step)",
	"cmd.zoomOutStep": "Zoom Out (Step)",
	"cmd.panLeftStep": "Pan Left (Step)",
	"cmd.panRightStep": "Pan Right (Step)",
	"cmd.tiltUpStep": "Tilt Up (Step)",
	"cmd.tiltDownStep": "Tilt Down (Step)",
	"cmd.resetPtz": "Reset PTZ",
	"cmd.nextPtzPreset": "Next Preset",
	"cmd.prevPtzPreset": "Previous Preset",
	"cmd.applyPtzPreset": "Apply Preset {slot}",

	"notice.ptzUnavailable": "The camera is not running. Open the capture panel first",
	"notice.ptzNoPresets": "No saved position preset to switch to",

	"settings.ptzControllers": "PTZ and external controllers",
	"settings.ptzIntro": "One click of a Crown, a dial or a key is one step. Rapid input is merged into a single camera request, so a fast spin cannot stall the UVC driver. The palette commands Zoom In/Out, Pan Left/Right, Tilt Up/Down, Reset PTZ and the preset commands are meant to be bound to hotkeys of an encoder.",
	"settings.ptzStepZoom": "Zoom step",
	"settings.ptzStepZoomDesc": "Share of the range the camera reports, so the same number works on a 1..4 and on a 100..400 zoom device. The driver's own minimum step always wins.",
	"settings.ptzStepPan": "Pan and tilt step",
	"settings.ptzStepPanDesc": "Share of the range the camera reports, applied to both pan and tilt.",
	"settings.ptzInvert": "Invert axes",
	"settings.ptzInvertDesc": "For a wheel or a dial that turns the opposite way to what you expect.",
	"settings.ptzInvertZoom": "Invert zoom",
	"settings.ptzInvertPan": "Invert pan",
	"settings.ptzInvertTilt": "Invert tilt",
	"settings.ptzWheel": "Wheel over the preview",
	"settings.ptzWheelDesc": "Plain wheel is zoom, Shift + wheel is pan, Alt + wheel is tilt. The page behind the panel never scrolls while the pointer is over the preview.",
	"settings.ptzPresets": "Position presets 1–5",
	"settings.ptzPresetsDesc": "Rename a slot here; capture the current position with the panel button. Each slot is reachable from the palette as Apply Preset N, and Next / Previous cycle only through the slots that hold a position.",
	"settings.ptzPresetName": "Slot {slot}",
	"settings.ptzPresetEmpty": "empty",

	"settings.storageBackend": "Storage backend",
	"settings.storageBackendDesc": "Where the processed photo and its raw original are written.",
	"settings.storageVault": "Vault (default)",
	"settings.storageWebdavOption": "WebDAV share on the LAN",
	"settings.webdavUrl": "Server URL",
	"settings.webdavUrlDesc": "The WebDAV endpoint, for example https://nas.local:5006/camera. A base URL is required for WebDAV to be used at all; without it the plugin writes into the vault rather than losing the photo.",
	"settings.webdavUrlPlaceholder": "https://nas.local:5006/camera",
	"settings.webdavUser": "User name",
	"settings.webdavUserDesc": "Leave empty for a share that allows guest access, so no empty Basic header is sent.",
	"settings.webdavPassword": "Password",
	"settings.webdavPasswordDesc": "Stored in data.json in plain text, like every plugin setting. Use a dedicated account on the NAS rather than a personal one.",
	"settings.webdavFolder": "Folder on the server",
	"settings.webdavFolderDesc": "Created automatically, including its parents. The per-note subfolder of the captures setting is used inside it.",
	"settings.webdavTest": "Connection test",
	"settings.webdavTestDesc": "Sends one PROPFIND request with the URL and credentials above, so a typo is found here rather than in the middle of a photo session.",
	"settings.webdavTestButton": "Test connection",
	"settings.webdavTesting": "Checking…",
	"settings.webdavOk": "Connected: HTTP {status} in {ms} ms",
	"settings.webdavFail": "Failed: {detail}",
	"settings.webdavNeedUrl": "Enter a server URL first",
	"settings.webdavCaveat": "WebDAV cannot be listed: a directory read is not available from the synchronous part of the storage interface, so the photo counter and Fill gallery from folder files only look at the local vault. A second photo with the same name overwrites the first on the server.",
};

const RU: Dict = {
	"cmd.zoomInStep": "Зум ближе (шаг)",
	"cmd.zoomOutStep": "Зум дальше (шаг)",
	"cmd.panLeftStep": "Поворот влево (шаг)",
	"cmd.panRightStep": "Поворот вправо (шаг)",
	"cmd.tiltUpStep": "Наклон вверх (шаг)",
	"cmd.tiltDownStep": "Наклон вниз (шаг)",
	"cmd.resetPtz": "Сбросить PTZ",
	"cmd.nextPtzPreset": "Следующий пресет",
	"cmd.prevPtzPreset": "Предыдущий пресет",
	"cmd.applyPtzPreset": "Применить пресет {slot}",

	"notice.ptzUnavailable": "Камера не запущена. Сначала открой панель съёмки",
	"notice.ptzNoPresets": "Нет сохранённых пресетов положения",

	"settings.ptzControllers": "PTZ и внешние контроллеры",
	"settings.ptzIntro": "Один щелчок Crown, крутилки или клавиши — один шаг. Быстрый ввод схлопывается в один запрос к камере, поэтому быстрое вращение не вешает UVC-драйвер. Команды палитры «Зум ближе/дальше», «Поворот влево/вправо», «Наклон вверх/вниз», «Сбросить PTZ» и команды пресетов рассчитаны на привязку к горячим клавишам энкодера.",
	"settings.ptzStepZoom": "Шаг зума",
	"settings.ptzStepZoomDesc": "Доля диапазона, который сообщает камера, поэтому одно и то же число работает и на устройстве с зумом 1..4, и на 100..400. Минимальный шаг драйвера всегда важнее.",
	"settings.ptzStepPan": "Шаг поворота и наклона",
	"settings.ptzStepPanDesc": "Доля диапазона, который сообщает камера, применяется и к повороту, и к наклону.",
	"settings.ptzInvert": "Инверсия осей",
	"settings.ptzInvertDesc": "Для колеса или крутилки, которые вращаются не в ту сторону, к которой ты привык.",
	"settings.ptzInvertZoom": "Инвертировать зум",
	"settings.ptzInvertPan": "Инвертировать поворот",
	"settings.ptzInvertTilt": "Инвертировать наклон",
	"settings.ptzWheel": "Колесо над превью",
	"settings.ptzWheelDesc": "Обычное колесо — зум, Shift + колесо — поворот, Alt + колесо — наклон. Страница под панелью не прокручивается, пока курсор над превью.",
	"settings.ptzPresets": "Пресеты положения 1–5",
	"settings.ptzPresetsDesc": "Имя слота задаётся здесь, положение снимается кнопкой в панели. Каждый слот доступен из палитры как «Применить пресет N», а «Следующий» и «Предыдущий» перебирают только слоты с сохранённым положением.",
	"settings.ptzPresetName": "Слот {slot}",
	"settings.ptzPresetEmpty": "пусто",

	"settings.storageBackend": "Хранилище",
	"settings.storageBackendDesc": "Куда пишутся обработанный снимок и его оригинал.",
	"settings.storageVault": "Волт (по умолчанию)",
	"settings.storageWebdavOption": "WebDAV-папка в локальной сети",
	"settings.webdavUrl": "Адрес сервера",
	"settings.webdavUrlDesc": "Точка входа WebDAV, например https://nas.local:5006/camera. Без адреса WebDAV не используется: плагин запишет фото в волт, а не потеряет его.",
	"settings.webdavUrlPlaceholder": "https://nas.local:5006/camera",
	"settings.webdavUser": "Логин",
	"settings.webdavUserDesc": "Пустое значение — для папки с гостевым доступом, тогда пустой заголовок Basic не отправляется.",
	"settings.webdavPassword": "Пароль",
	"settings.webdavPasswordDesc": "Хранится в data.json открытым текстом, как любая настройка плагина. Лучше отдельный аккаунт на NAS, а не личный.",
	"settings.webdavFolder": "Папка на сервере",
	"settings.webdavFolderDesc": "Создаётся автоматически вместе с родительскими. Внутри неё используется подпапка заметки из настроек съёмки.",
	"settings.webdavTest": "Проверка соединения",
	"settings.webdavTestDesc": "Отправляет один запрос PROPFIND с адресом и логином выше, чтобы опечатка нашлась здесь, а не в середине съёмки.",
	"settings.webdavTestButton": "Проверить соединение",
	"settings.webdavTesting": "Проверяю…",
	"settings.webdavOk": "Соединение есть: HTTP {status} за {ms} мс",
	"settings.webdavFail": "Не удалось: {detail}",
	"settings.webdavNeedUrl": "Сначала введи адрес сервера",
	"settings.webdavCaveat": "WebDAV не умеет листинг: чтение каталога недоступно из синхронной части интерфейса хранилища, поэтому счётчик номеров и «Дозаполнить галерею по файлам папки» смотрят только в локальный волт. Второй снимок с тем же именем перезапишет первый на сервере.",
};

const EXTRA: Record<Lang, Dict> = { en: EN, ru: RU };

/**
 * Returns the translated string, or null when the key belongs to the base
 * dictionary. The caller falls back, so an unknown key still renders as itself
 * instead of throwing.
 */
export function translateExtra(
	lang: Lang,
	key: string,
	vars?: Record<string, string | number>,
): string | null {
	const dict = EXTRA[lang] ?? EN;
	const raw = dict[key] ?? EN[key];
	if (raw === undefined) return null;

	let text = raw;
	if (vars) {
		for (const name of Object.keys(vars)) {
			text = text.split("{" + name + "}").join(String(vars[name]));
		}
	}
	return text;
}
