import { Preset, DEFAULT_PRESETS, mergePresets } from "./pipeline/preset";
import type { CameraPreset, ImageFormat } from "./types";
import { Lang, LanguageSetting } from "./i18n";

export type EmbedStyle = "wikilink" | "markdown";

/** cursor: insert wherever the caret is; anchor: tag first, then heading */
export type InsertionMode = "cursor" | "anchor";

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
	autoStartCamera: boolean;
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
	writeInsertDebug: false,
	imageQuality: 95,
};

/** bounds of the quality slider; below 70 the artefacts are visible on text */
export const MIN_IMAGE_QUALITY = 70;
export const MAX_IMAGE_QUALITY = 100;

const GALLERY_DEFAULT: Record<Lang, string> = {
	en: "## Gallery",
	ru: "## Галерея",
};

/**
 * Resolves the gallery heading. The stored value may be the "auto" sentinel, in
 * which case the heading follows the interface language.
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

const BOOLEAN_DEFAULTS: Array<keyof CollectionCameraSettings> = [
	"diagnosticsIncludeVirtual",
	"showVirtualCameras",
	"showGridOverlay",
	"autoInsert",
	"autoStartCamera",
	"autoStartOnFolder",
	"autoStopOnLeave",
	"groupByParentFolder",
	"writeInsertDebug",
];

/** clamps the quality into the supported band, falling back to the default */
export function clampImageQuality(value: unknown): number {
	const parsed = typeof value === "number" ? value : Number(value);
	if (!Number.isFinite(parsed)) return DEFAULT_SETTINGS.imageQuality;
	return Math.round(Math.min(MAX_IMAGE_QUALITY, Math.max(MIN_IMAGE_QUALITY, parsed)));
}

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
		const current = merged[key] as unknown;
		if (typeof current !== "boolean") {
			(merged as any)[key] = DEFAULT_SETTINGS[key];
		}
	}

	if (typeof merged.galleryHeading !== "string") merged.galleryHeading = DEFAULT_SETTINGS.galleryHeading;
	if (typeof merged.autoStartFolders !== "string") merged.autoStartFolders = DEFAULT_SETTINGS.autoStartFolders;
	merged.imageQuality = clampImageQuality(merged.imageQuality);

	// a stored preset id that no longer exists would render as the first preset
	if (!merged.presets.some((preset) => preset.id === merged.presetId)) {
		merged.presetId = DEFAULT_SETTINGS.presetId;
	}

	return merged;
}
