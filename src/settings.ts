import { Preset, DEFAULT_PRESETS } from "./pipeline/preset";
import type { LanguageSetting } from "./i18n";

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
	/** remembered camera, matched by label: deviceId is not stable between sessions */
	preferredDeviceLabel: string;
	/** active framing preset id */
	presetId: string;
	presets: Preset[];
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
	filenameTemplate: "{note} ({date} {time}) #{index}",
	insertionMode: "cursor",
	anchorTag: "<!-- camera-captures -->",
	anchorHeading: "## Camera Captures",
	embedWidth: 400,
	embedStyle: "wikilink",
	language: "auto",
	requestWidth: 3840,
	requestHeight: 2160,
	preferredDeviceLabel: "",
	presetId: "original",
	presets: DEFAULT_PRESETS,
	quickTags: [],
	sharpnessThreshold: 12,
	serverUrl: "",
};
