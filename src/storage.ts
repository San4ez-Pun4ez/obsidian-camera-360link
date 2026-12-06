import { normalizePath, TFile } from "obsidian";
import { CollectionCameraSettings } from "./settings";
import { sanitizePathSegment } from "./naming";

/** name of the folder holding the note, empty when the note sits in the vault root */
export function parentFolderName(file: TFile | null): string {
	if (!file || !file.parent) return "";
	const parent = file.parent;
	if (!parent.path || parent.path === "/" || parent.path === "") return "";
	return sanitizePathSegment(parent.name);
}

export function shotFolder(settings: CollectionCameraSettings, noteFile: TFile | null): string {
	const root = normalizePath(settings.photosFolder ?? "");
	if (!settings.groupByParentFolder) return root;
	const group = parentFolderName(noteFile);
	if (!group) return root;
	return normalizePath(root ? root + "/" + group : group);
}

/** raw captures mirror the processed structure, nested under the raw subfolder */
export function rawFolder(settings: CollectionCameraSettings, noteFile: TFile | null): string {
	const root = normalizePath(settings.photosFolder ?? "");
	const rawRoot = normalizePath(root ? root + "/" + settings.rawSubfolder : settings.rawSubfolder);
	if (!settings.groupByParentFolder) return rawRoot;
	const group = parentFolderName(noteFile);
	if (!group) return rawRoot;
	return normalizePath(rawRoot + "/" + group);
}
