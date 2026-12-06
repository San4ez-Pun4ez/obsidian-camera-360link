import { App, normalizePath } from "obsidian";
import { CollectionCameraSettings } from "./settings";

/**
 * vault.createFolder does not create parents, so walk the path segment by segment.
 * An empty folder path means "vault root", which needs no creation.
 */
export async function ensureFolder(app: App, path: string): Promise<string> {
	const clean = normalizePath(path ?? "");
	if (!clean || clean === "/" || clean === ".") return "";

	const parts = clean.split("/");
	let current = "";
	for (const part of parts) {
		if (!part) continue;
		current = current ? current + "/" + part : part;
		if (!app.vault.getAbstractFileByPath(current)) {
			try {
				await app.vault.createFolder(current);
			} catch (e) {
				// a parallel capture may have created it first; harmless
			}
		}
	}
	return clean;
}

export function shotFolder(settings: CollectionCameraSettings, platform: string): string {
	if (!settings.groupByPlatform) return normalizePath(settings.photosFolder ?? "");
	return normalizePath((settings.photosFolder ?? "") + "/" + platform);
}

export function rawFolder(settings: CollectionCameraSettings): string {
	return normalizePath((settings.photosFolder ?? "") + "/" + settings.rawSubfolder);
}
