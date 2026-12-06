import { Preset, DEFAULT_PRESETS } from "./pipeline/preset";
import type { CameraPreset, ImageFormat } from "./types";
import { Lang, LanguageSetting } from "./i18n";

export type EmbedStyle = "wikilink" | "markdown";

/** cursor: insert wherever the caret is; anchor: tag first, then heading */
export type InsertionMode = "cursor" | "anchor";

export interface CollectionCameraSettings {
	/** root folder in the vault; an empty string means the vault root */
	photosFolder: string;
	/** untouched captures inside photosFolder, kept for re-rendering */
	rawSubfolder: string;
	/** mirror the note's parent folder inside the captures folder */
	groupByParentFolder: boolean;
	/** {note} {date} {time} {index} {tag} */
	filenameTemplate: string;
	/** format the processed file is encoded to; the extension follows the contents */
	imageFormat: ImageFormat;
	insertionMode: InsertionMode;
	/** marker such as <!-- camera-captures -->, inserted after it */
	anchorTag: string;
	/** section the photos are appended to when the tag is absent */
	anchorHeading: string;
	/** pixel width for embeds, 0 disables sizing */
	embedWidth: number;
	embedStyle: EmbedStyle;
	language: LanguageSetting;
	/** resolution requested from the camera (ideal, the driver may return less) */
	requestWidth: number;
	requestHeight: number;
	/** show virtual devices such as OBS or NVIDIA Broadcast in the device list */
	showVirtualCameras: boolean;
	/** also probe virtual devices during diagnostics; off to keep the run short */
	diagnosticsIncludeVirtual: boolean;
	/** draw the rule of thirds grid and the centre cross over the preview */
	showGridOverlay: boolean;
	/** write the photo into the gallery section right after capture */
	autoInsert: boolean;
	/** gallery section heading; "auto" resolves to the interface language */
	galleryHeading: string;
	/** open the stream as soon as the panel opens */
	autoStartCamera: boolean;
	/** open the panel and start the stream for notes inside the listed folders */
	autoStartOnFolder: boolean;
	/** newline separated folder list, nested subfolders included */
	autoStartFolders: string;
	/** stop the stream when the active note leaves the listed folders */
	autoStopOnLeave: boolean;
	/** remembered camera, matched by label: deviceId is not stable between sessions */
	preferredDeviceLabel: string;
	/** active framing preset id */
	presetId: string;
	presets: Preset[];
	/** named camera states, bound to a device label */
	cameraPresets: CameraPreset[];
	/** user defined quick tags, empty by default */
	quickTags: string[];
	/** warn when the sharpness score is below this value */
	sharpnessThreshold: number;
	/** optional local processing server, empty means fully offline */
	serverUrl: string;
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
	autoStartCamera: true,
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
};

const GALLERY_DEFAULT: Record<Lang, string> = {
	en: "## Gallery",
	ru: "## Галерея",
};

/**
 * Resolves the gallery heading. The stored value may be the "auto" sentinel, in
 * which case the heading follows the interface language, so a Russian vault gets
 * `## Галерея` without the user configuring anything.
 */
export function resolveGalleryHeading(settings: CollectionCameraSettings, lang: Lang): string {
	const raw = (settings.galleryHeading ?? "").trim();
	if (!raw || raw === "auto") return GALLERY_DEFAULT[lang] ?? GALLERY_DEFAULT.en;
	return raw;
}

/**
 * Characters the file name sanitizer strips from a template, mapped to the
 * separator that should replace them.
 *
 * A placeholder containing a stripped character is destroyed at write time
 * without any error, so a stored template from an older version has to be
 * repaired on load. `Object.assign` alone never fixes this: the saved value
 * always wins over the new default.
 */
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

const BOOLEAN_DEFAULTS: Array<keyof CollectionCameraSettings> = [
	"diagnosticsIncludeVirtual",
	"showVirtualCameras",
	"showGridOverlay",
	"autoInsert",
	"autoStartCamera",
	"autoStartOnFolder",
	"autoStopOnLeave",
	"groupByParentFolder",
];

/**
 * Merges stored data over the defaults and repairs values that an earlier
 * version wrote in a form the current code cannot honour.
 */
export function migrateSettings(stored: unknown): CollectionCameraSettings {
	const merged = Object.assign(
		{},
		DEFAULT_SETTINGS,
		(stored && typeof stored === "object" ? stored : {}) as Partial<CollectionCameraSettings>,
	) as CollectionCameraSettings;

	merged.filenameTemplate = repairTemplate(merged.filenameTemplate);

	// arrays coming from an older or hand-edited data.json may be missing or malformed
	if (!Array.isArray(merged.quickTags)) merged.quickTags = [];
	if (!Array.isArray(merged.cameraPresets)) merged.cameraPresets = [];
	if (!Array.isArray(merged.presets) || !merged.presets.length) merged.presets = DEFAULT_PRESETS;

	// booleans added in later versions must be real booleans, not undefined or strings
	for (const key of BOOLEAN_DEFAULTS) {
		const current = merged[key] as unknown;
		if (typeof current !== "boolean") {
			(merged as any)[key] = DEFAULT_SETTINGS[key];
		}
	}

	// strings added in later versions must be strings
	if (typeof merged.galleryHeading !== "string") merged.galleryHeading = DEFAULT_SETTINGS.galleryHeading;
	if (typeof merged.autoStartFolders !== "string") merged.autoStartFolders = DEFAULT_SETTINGS.autoStartFolders;

	return merged;
}
