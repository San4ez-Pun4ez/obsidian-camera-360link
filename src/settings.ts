import { Preset, DEFAULT_PRESETS, listPresets, mergePresets } from "./pipeline/preset";
import { PresetFolderRule, sanitizePresetRules } from "./preset-rules";
import { FolderPresetMemoryEntry, sanitizeFolderPresetMemory } from "./folder-preset-memory";
import { emptyPtzPresets, PtzPreset, sanitizePtzPresets } from "./capture/ptz";
import type { CameraPreset, ImageFormat } from "./types";
import { Lang, LanguageSetting } from "./i18n";
import { sanitizeReportQueue, type QueuedReport } from "./debug/report-queue";

export type EmbedStyle = "wikilink" | "markdown";

/** cursor: insert wherever the caret is; anchor: tag first, then heading */
export type InsertionMode = "cursor" | "anchor";

/** where photos are written: the vault itself, or a WebDAV share on the LAN */
export type StorageChoice = "vault" | "webdav";

export interface CollectionCameraSettings {
	photosFolder: string;
	rawSubfolder: string;
	groupByParentFolder: boolean;
	filenameTemplate: string;
	imageFormat: ImageFormat;
	insertionMode: InsertionMode;
	anchorTag: string;
	anchorHeading: string;
	embedWidth: number;
	embedStyle: EmbedStyle;
	language: LanguageSetting;
	requestWidth: number;
	requestHeight: number;
	showVirtualCameras: boolean;
	diagnosticsIncludeVirtual: boolean;
	showGridOverlay: boolean;
	autoInsert: boolean;
	galleryHeading: string;
	/**
	 * Opens the panel for a note inside `autoStartFolders`. It does **not** open the
	 * camera: since 0.8.16 the device is opened only by an explicit user action.
	 */
	autoStartOnFolder: boolean;
	autoStartFolders: string;
	autoStopOnLeave: boolean;
	preferredDeviceLabel: string;
	presetId: string;
	presets: Preset[];
	cameraPresets: CameraPreset[];
	quickTags: string[];
	sharpnessThreshold: number;
	serverUrl: string;
	/**
	 * Writes `Camera 360Link Insert Debug.md` into the vault root on every capture
	 * that tries to reach a note. Off by default: it is a debugging aid, not part
	 * of normal use, and it litters the vault root.
	 */
	writeInsertDebug: boolean;
	/**
	 * Encoder quality for JPEG and WebP, in percent. Applied to every photo
	 * regardless of the framing preset, so the size/detail balance can be changed
	 * in one place. PNG is lossless and ignores it.
	 */
	imageQuality: number;
	/**
	 * Adds the box and cartridge presets with the exact proportions of real
	 * media to the frame selector. Off by default: the generic ratios are enough
	 * for ordinary notes, and twenty entries in one menu is noise.
	 */
	boxPresets: boolean;
	/** folder → framing preset, applied automatically when a note is opened */
	presetFolderRules: PresetFolderRule[];

	/**
	 * folder → preset pairs learned from manual choices in folders that have no
	 * rule. Lower priority than `presetFolderRules`: a rule is a decision the user
	 * wrote down, a memory is a habit inferred from a click.
	 *
	 * No settings control exposes it — the list is written by the panel when the
	 * framing selector is used, and read when a note opens.
	 */
	folderPresetMemory: FolderPresetMemoryEntry[];

	// ------------------------------------------------------------ debug (0.8.6)

	/**
	 * Sends a technical bug report to the plugin's issue tracker when the camera
	 * fails to open.
	 *
	 * **Off by default**, and it stays off until the user turns it on: the catalog
	 * rules for Obsidian require that nothing leaves the machine without an explicit
	 * opt-in. When it is on, the report carries version numbers, the camera list,
	 * the constraint sets and the per-attempt timings — never a note title, a note
	 * body, a file path or a setting value.
	 */
	debugMode: boolean;

	/**
	 * The address a bug report is posted to.
	 *
	 * Empty means the built-in endpoint. The field exists because that endpoint
	 * became unreachable for some users — their provider resets the TLS handshake —
	 * and the receiver may move to a domain of its own. A report that cannot leave
	 * the machine is a report the maintainer never sees.
	 */
	bugReportUrl: string;

	/**
	 * Reports that could not be delivered, oldest first, at most five.
	 *
	 * Filled by the reporter when a post fails and drained by the retry timer, so a
	 * temporarily unreachable endpoint costs a delay instead of the report. No
	 * settings control edits it: it is a queue, not a preference.
	 */
	reportQueue: QueuedReport[];

	// ------------------------------------------------------------ PTZ (0.8.0)

	/**
	 * One encoder click, as a share of the range the device reports. Percent
	 * rather than raw UVC units, because the same camera reports zoom as `1..4` or
	 * as `100..400` depending on the driver, and pan over a range of a million on
	 * the Insta360 Link.
	 *
	 * Fractional on purpose: 1 % of that pan range is a visible jump, so the
	 * settings work in tenths of a percent.
	 */
	ptzZoomStep: number;
	ptzPanStep: number;
	ptzTiltStep: number;
	/** a Crown turned clockwise is "up" for some people and "down" for others */
	ptzInvertZoom: boolean;
	ptzInvertPan: boolean;
	ptzInvertTilt: boolean;
	/** wheel over the preview: zoom, Shift = pan, Alt = tilt */
	ptzWheelEnabled: boolean;
	/** the five position slots behind `Apply Preset 1..5` */
	ptzPresets: PtzPreset[];

	// ----------------------------------------------------------- burst (0.8.0)

	/**
	 * Keeps the shutter one keystroke away and writes every frame straight into the
	 * gallery, instead of collecting a session strip first.
	 */
	burstMode: boolean;

	// --------------------------------------------------------- storage (0.8.0)

	storageProvider: StorageChoice;
	webdavUrl: string;
	webdavUsername: string;
	webdavPassword: string;
	/** folder inside the share that receives the photos, may be empty */
	webdavFolder: string;
}

export const DEFAULT_SETTINGS: CollectionCameraSettings = {
	photosFolder: "Camera Captures",
	rawSubfolder: "_raw",
	groupByParentFolder: true,
	// the "#" character cannot be used here: it breaks wikilink embeds, so the
	// numero sign is the separator instead
	filenameTemplate: "{note} ({date} {time}) №{index}",
	imageFormat: "jpeg",
	insertionMode: "cursor",
	anchorTag: "<!-- camera-captures -->",
	anchorHeading: "## Camera Captures",
	embedWidth: 400,
	embedStyle: "wikilink",
	language: "auto",
	requestWidth: 3840,
	requestHeight: 2160,
	showVirtualCameras: false,
	// virtual drivers add several seconds each and rarely matter for capture
	diagnosticsIncludeVirtual: false,
	showGridOverlay: true,
	autoInsert: false,
	// sentinel: the real heading depends on the interface language
	galleryHeading: "auto",
	autoStartOnFolder: false,
	autoStartFolders: "",
	autoStopOnLeave: false,
	preferredDeviceLabel: "",
	presetId: "original",
	presets: DEFAULT_PRESETS,
	cameraPresets: [],
	quickTags: [],
	sharpnessThreshold: 12,
	serverUrl: "",
	writeInsertDebug: false,
	imageQuality: 95,
	boxPresets: false,
	presetFolderRules: [],
	folderPresetMemory: [],

	/*
	 * Off, and it must stay off until the user asks for it. Anything that sends data
	 * away is opt-in in the Obsidian catalog, and a telemetry switch that ships on is
	 * the fastest way to lose the listing.
	 */
	debugMode: false,

	/* an empty value means the built-in endpoint, which is what a fresh install uses */
	bugReportUrl: "",
	/* nothing waits for delivery on a fresh install */
	reportQueue: [],

	/*
	 * 0.8.0 shipped 10 % for all three axes, which on the Insta360 Link moved the
	 * gimbal by whole degrees per encoder click: its pan range is ±522000, so 10 %
	 * is more than fifty thousand units. The defaults are now a half percent for
	 * pan and tilt, which gives roughly a thousand units per click, and two percent
	 * for zoom, where the range is small and a half percent would be invisible.
	 */
	ptzZoomStep: 2,
	ptzPanStep: 0.5,
	ptzTiltStep: 0.5,
	ptzInvertZoom: false,
	ptzInvertPan: false,
	ptzInvertTilt: false,
	ptzWheelEnabled: true,
	ptzPresets: emptyPtzPresets(),

	burstMode: false,

	storageProvider: "vault",
	webdavUrl: "",
	webdavUsername: "",
	webdavPassword: "",
	webdavFolder: "",
};

/** bounds of the quality slider; below 70 the artefacts are visible on text */
export const MIN_IMAGE_QUALITY = 70;
export const MAX_IMAGE_QUALITY = 100;

/**
 * Bounds of one PTZ step, as a share of the reported range.
 *
 * The lower bound is a tenth of a percent, not one percent: the Insta360 Link
 * reports pan as ±522000, where 1 % is a jump a user cannot fine-tune past. The
 * upper bound is 25 %, because above that a single click throws the gimbal across
 * a quarter of its travel and the wheel becomes unusable.
 */
export const MIN_PTZ_STEP = 0.1;
export const MAX_PTZ_STEP = 25;

/** the slider moves in tenths of a percent: `setLimits` needs a step, not a count */
export const PTZ_STEP_FRACTION = 0.1;

/** the value 0.8.0 shipped as the default, treated as "never chosen" on upgrade */
const LEGACY_PTZ_STEP_DEFAULT = 10;

const GALLERY_DEFAULT: Record<Lang, string> = {
	en: "## Gallery",
	ru: "## Галерея",
};

/**
 * Resolves the gallery heading. The stored value may be the "auto" sentinel, in
 * which case the heading follows the interface language.
 *
 * The heading is used only when a note has **no** gallery callout yet: an existing
 * `> [!cc-gallery]` anywhere in the document wins, whatever heading it sits under.
 * That is what stops a template with its own callout from gaining a second gallery
 * at the bottom of the file.
 */
export function resolveGalleryHeading(settings: CollectionCameraSettings, lang: Lang): string {
	const raw = (settings.galleryHeading ?? "").trim();
	if (!raw || raw === "auto") return GALLERY_DEFAULT[lang] ?? GALLERY_DEFAULT.en;
	return raw;
}

const TEMPLATE_REPAIRS: Array<[RegExp, string]> = [
	// "#" breaks wikilinks; older defaults used "#{index}"
	[/#\s*\{index\}/g, "№{index}"],
	// "-{index}" is what the sanitizer turned "#{index}" into
	[/-\s*\{index\}/g, "№{index}"],
];

export function repairTemplate(template: string): string {
	if (typeof template !== "string" || !template) return DEFAULT_SETTINGS.filenameTemplate;
	let out = template;
	for (const [pattern, replacement] of TEMPLATE_REPAIRS) {
		out = out.replace(pattern, replacement);
	}
	return out;
}

/**
 * The boolean keys, derived from the interface itself.
 *
 * A plain `Array<keyof CollectionCameraSettings>` needs `(merged as any)[key]` to
 * assign, which is what `no-explicit-any` flags. Mapping the keys whose value is
 * a boolean keeps the write typed and cannot drift from the interface.
 */
type BooleanSettingKey = {
	[K in keyof CollectionCameraSettings]: CollectionCameraSettings[K] extends boolean ? K : never;
}[keyof CollectionCameraSettings];

const BOOLEAN_DEFAULTS: BooleanSettingKey[] = [
	"diagnosticsIncludeVirtual",
	"showVirtualCameras",
	"showGridOverlay",
	"autoInsert",
	"autoStartOnFolder",
	"autoStopOnLeave",
	"groupByParentFolder",
	"writeInsertDebug",
	"debugMode",
	"boxPresets",
	"ptzInvertZoom",
	"ptzInvertPan",
	"ptzInvertTilt",
	"ptzWheelEnabled",
	"burstMode",
];

/**
 * String settings are repaired one by one rather than through a keyed loop.
 *
 * A loop over `keyof` produces a union key, and `merged[key] = DEFAULT_SETTINGS[key]`
 * then has to satisfy every member of the interface at once, which TypeScript
 * collapses to `never`. Explicit lines are a few more of them and are checked
 * exactly.
 */
function repairStrings(merged: CollectionCameraSettings): void {
	if (typeof merged.galleryHeading !== "string") merged.galleryHeading = DEFAULT_SETTINGS.galleryHeading;
	if (typeof merged.autoStartFolders !== "string") merged.autoStartFolders = DEFAULT_SETTINGS.autoStartFolders;
	if (typeof merged.preferredDeviceLabel !== "string") {
		merged.preferredDeviceLabel = DEFAULT_SETTINGS.preferredDeviceLabel;
	}
	if (typeof merged.photosFolder !== "string") merged.photosFolder = DEFAULT_SETTINGS.photosFolder;
	if (typeof merged.rawSubfolder !== "string") merged.rawSubfolder = DEFAULT_SETTINGS.rawSubfolder;
	if (typeof merged.anchorTag !== "string") merged.anchorTag = DEFAULT_SETTINGS.anchorTag;
	if (typeof merged.anchorHeading !== "string") merged.anchorHeading = DEFAULT_SETTINGS.anchorHeading;
	if (typeof merged.presetId !== "string") merged.presetId = DEFAULT_SETTINGS.presetId;
	if (typeof merged.serverUrl !== "string") merged.serverUrl = DEFAULT_SETTINGS.serverUrl;
	if (typeof merged.webdavUrl !== "string") merged.webdavUrl = DEFAULT_SETTINGS.webdavUrl;
	if (typeof merged.webdavUsername !== "string") merged.webdavUsername = DEFAULT_SETTINGS.webdavUsername;
	if (typeof merged.webdavPassword !== "string") merged.webdavPassword = DEFAULT_SETTINGS.webdavPassword;
	if (typeof merged.webdavFolder !== "string") merged.webdavFolder = DEFAULT_SETTINGS.webdavFolder;
	if (typeof merged.bugReportUrl !== "string") merged.bugReportUrl = DEFAULT_SETTINGS.bugReportUrl;
}

/** clamps the quality into the supported band, falling back to the default */
export function clampImageQuality(value: unknown): number {
	const parsed = typeof value === "number" ? value : Number(value);
	if (!Number.isFinite(parsed)) return DEFAULT_SETTINGS.imageQuality;
	return Math.round(Math.min(MAX_IMAGE_QUALITY, Math.max(MIN_IMAGE_QUALITY, parsed)));
}

/**
 * Clamps one PTZ step into the supported band, keeping one decimal.
 *
 * One decimal is the whole point of the change: `Math.round` to a whole percent
 * made the finest possible step 1 %, which on an Insta360 Link is a jump of more
 * than five thousand units. `Math.round(x * 10) / 10` keeps `0.1`, `0.2` and `0.5`
 * intact and still returns a value the slider can express.
 */
export function clampPtzStep(value: unknown): number {
	const parsed = typeof value === "number" ? value : Number(value);
	if (!Number.isFinite(parsed)) return DEFAULT_SETTINGS.ptzZoomStep;
	const clamped = Math.min(MAX_PTZ_STEP, Math.max(MIN_PTZ_STEP, parsed));
	return Math.round(clamped * 10) / 10;
}

/**
 * One stored step, repaired for the finer scale.
 *
 * A stored `10` is exactly what 0.8.0 wrote as the default for all three axes, so
 * it is treated as "the old default was never touched" and replaced by the new
 * default for that axis. Any other value is a deliberate choice and is only
 * clamped — including values a user typed between the old and the new bounds.
 */
function repairPtzStep(value: unknown, fallback: number): number {
	const parsed = typeof value === "number" ? value : Number(value);
	if (!Number.isFinite(parsed)) return fallback;
	if (parsed === LEGACY_PTZ_STEP_DEFAULT) return fallback;
	return clampPtzStep(parsed);
}

/** true when the stored value is one of the two destinations */
function isStorageChoice(value: unknown): value is StorageChoice {
	return value === "vault" || value === "webdav";
}

/**
 * Reads whatever was stored in `data.json` into a partial settings object.
 *
 * `Object.assign` copies own enumerable properties and needs no assertion: the
 * stored value stays `unknown`, a non-object is treated as "nothing stored", and
 * the copy is typed as `Partial<CollectionCameraSettings>` by the annotation
 * alone. That is what `no-unnecessary-type-assertion` asks for.
 */
function storedOverrides(stored: unknown): Partial<CollectionCameraSettings> {
	if (typeof stored !== "object" || stored === null) return {};
	return Object.assign({}, stored);
}

/**
 * Merges stored data over the defaults and repairs values that an earlier
 * version wrote in a form the current code cannot honour.
 */
export function migrateSettings(stored: unknown): CollectionCameraSettings {
	const merged: CollectionCameraSettings = Object.assign({}, DEFAULT_SETTINGS, storedOverrides(stored));

	merged.filenameTemplate = repairTemplate(merged.filenameTemplate);

	if (!Array.isArray(merged.quickTags)) merged.quickTags = [];
	if (!Array.isArray(merged.cameraPresets)) merged.cameraPresets = [];

	/*
	 * The framing list grows between versions (0.7.1 added four more ratios), and a
	 * stored array would otherwise keep an existing user on the old four forever.
	 * Shipped presets are also re-adopted from code, because the stored ones carry
	 * values from the era when the renderer padded the canvas instead of cropping.
	 */
	merged.presets = mergePresets(merged.presets);

	for (const key of BOOLEAN_DEFAULTS) {
		if (typeof merged[key] !== "boolean") merged[key] = DEFAULT_SETTINGS[key];
	}
	repairStrings(merged);

	merged.imageQuality = clampImageQuality(merged.imageQuality);
	merged.presetFolderRules = sanitizePresetRules(merged.presetFolderRules);
	// 0.8.11: the learned folder → preset pairs. Junk from an older build, a
	// half-filled pair or a duplicated folder all have to end up usable.
	merged.folderPresetMemory = sanitizeFolderPresetMemory(merged.folderPresetMemory);

	// 0.8.0: PTZ steps, five destination slots and the storage choice.
	// 0.8.1 moves the steps to tenths of a percent, so a stored old default is
	// replaced by the finer one for that axis.
	merged.ptzZoomStep = repairPtzStep(merged.ptzZoomStep, DEFAULT_SETTINGS.ptzZoomStep);
	merged.ptzPanStep = repairPtzStep(merged.ptzPanStep, DEFAULT_SETTINGS.ptzPanStep);
	merged.ptzTiltStep = repairPtzStep(merged.ptzTiltStep, DEFAULT_SETTINGS.ptzTiltStep);
	merged.ptzPresets = sanitizePtzPresets(merged.ptzPresets);
	if (!isStorageChoice(merged.storageProvider)) merged.storageProvider = DEFAULT_SETTINGS.storageProvider;

	/*
	 * 0.8.15: the endpoint of the report receiver and the queue of reports that
	 * could not be delivered. Both are repaired rather than trusted: a hand-edited
	 * file or a truncated write must not turn into a retry loop against a broken
	 * address, and the queue never holds more than five entries.
	 */
	merged.bugReportUrl = merged.bugReportUrl.trim();
	merged.reportQueue = sanitizeReportQueue(merged.reportQueue);

	/*
	 * A stored id that is not in the effective list would render as the first
	 * preset, which looks like the plugin resetting the user's choice. That
	 * includes a pack preset left over from a session where the pack was on.
	 */
	const effective = listPresets(merged);
	if (!effective.some((preset) => preset.id === merged.presetId)) {
		merged.presetId = DEFAULT_SETTINGS.presetId;
	}

	return merged;
}
