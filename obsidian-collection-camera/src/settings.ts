import { App, TFile } from "obsidian";
import { Preset, DEFAULT_PRESETS } from "./pipeline/preset";
import { sanitizePathSegment } from "./naming";

export type EmbedStyle = "wikilink" | "markdown";

export interface CollectionCameraSettings {
	/** root folder in the vault; an empty string means the vault root */
	photosFolder: string;
	/** untouched captures inside photosFolder, kept for re-rendering */
	rawSubfolder: string;
	/** group processed shots into per-platform subfolders */
	groupByPlatform: boolean;
	/** frontmatter property holding the platform name */
	platformField: string;
	/** fallback subfolder when the platform cannot be resolved */
	fallbackPlatformFolder: string;
	/** {title} {platform} {date} {time} */
	filenameTemplate: string;
	/** heading the gallery is inserted under; matched with emoji stripped */
	photoHeading: string;
	/** pixel width for embeds, 0 disables sizing */
	embedWidth: number;
	embedStyle: EmbedStyle;
	/** resolution requested from the camera (ideal, the driver may return less) */
	requestWidth: number;
	requestHeight: number;
	/** remembered camera, matched by label: deviceId is not stable between sessions */
	preferredDeviceLabel: string;
	/** active framing preset id */
	presetId: string;
	presets: Preset[];
	/** sides offered as chips, in shooting order */
	sides: string[];
	/** warn when the sharpness score is below this value */
	sharpnessThreshold: number;
	/** optional local processing server, empty means fully offline */
	serverUrl: string;
}

export const DEFAULT_SETTINGS: CollectionCameraSettings = {
	photosFolder: "Фото коллекции",
	rawSubfolder: "_raw",
	groupByPlatform: true,
	platformField: "платформа",
	fallbackPlatformFolder: "_без платформы",
	filenameTemplate: "{title} ({date} {time})",
	photoHeading: "Фотография моей копии",
	embedWidth: 400,
	embedStyle: "wikilink",
	requestWidth: 3840,
	requestHeight: 2160,
	preferredDeviceLabel: "",
	presetId: "box-flat",
	presets: DEFAULT_PRESETS,
	sides: ["коробка спереди", "коробка сзади", "корешок", "носитель", "вкладыш", "мануал"],
	sharpnessThreshold: 12,
	serverUrl: "",
};

/**
 * Platform name for the current note, in this order:
 *   1. the frontmatter field (your notes already carry `платформа: Nintendo 64`)
 *   2. the note's parent folder, which your vault already groups by platform
 *   3. a fallback folder
 */
export function resolvePlatform(app: App, file: TFile | null, settings: CollectionCameraSettings): string {
	if (!file) return sanitizePathSegment(settings.fallbackPlatformFolder);

	const cache = app.metadataCache.getFileCache(file);
	const raw = cache?.frontmatter?.[settings.platformField];
	if (typeof raw === "string" && raw.trim()) return sanitizePathSegment(raw);

	const parent = file.parent;
	if (parent && parent.name && parent.path !== "/" && parent.path !== settings.photosFolder) {
		return sanitizePathSegment(parent.name);
	}
	return sanitizePathSegment(settings.fallbackPlatformFolder);
}
