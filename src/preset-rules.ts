/**
 * Automatic framing preset by note folder. Pure, no Obsidian imports, so the
 * matching rules are covered by test/preset-rules.test.ts.
 *
 * A collection usually keeps one folder per platform, and each platform has its
 * own box: jewel cases for PlayStation, tall DVD cases for PlayStation 2, wide
 * SNES boxes. Framing each note by hand while switching between folders is the
 * kind of repeated work that gets skipped, and a missed frame is only noticed
 * after the photo is taken.
 *
 * Matching is delegated to the same functions the camera autostart uses, so a
 * note in a nested subfolder inherits the rule of its parent, and a sibling with
 * a shared prefix does not: `PlayStation 2` does not catch `PlayStation 2 Beta`
 * unless that folder is listed.
 */

import { isInFolders, normalizeFolderList } from "./folder-match";

export interface PresetFolderRule {
	/** vault folder, normalized on save; empty means the rule is skipped */
	folder: string;
	/** preset id; an id that no longer exists is skipped */
	presetId: string;
}

function cleanFolder(raw: string): string {
	return normalizeFolderList(raw)[0] ?? "";
}

/**
 * The preset for a note path, or null when no rule applies.
 *
 * The most specific rule wins: with `Collection` → `1:1` and
 * `Collection/PlayStation 1` → `box-jewel`, a note inside the second folder gets
 * the jewel case. Rules are compared by normalized folder length, which is what
 * "more specific" means for a path prefix.
 *
 * `availableIds` is optional; when given, a rule pointing at a preset that is not
 * in the current list (a pack preset while the pack is off, a deleted custom one)
 * is ignored rather than applied, because applying it would only fall back to the
 * first preset and silently reset the user's choice.
 */
export function resolvePresetForPath(
	filePath: string,
	rules: PresetFolderRule[] | undefined | null,
	availableIds?: string[],
): string | null {
	if (!filePath || !Array.isArray(rules) || !rules.length) return null;

	let bestFolder = "";
	let bestPreset: string | null = null;

	for (const rule of rules) {
		if (!rule || typeof rule.folder !== "string" || typeof rule.presetId !== "string") continue;
		const folder = cleanFolder(rule.folder);
		const presetId = rule.presetId.trim();
		if (!folder || !presetId) continue;
		if (availableIds && !availableIds.includes(presetId)) continue;
		if (!isInFolders(filePath, [folder])) continue;

		// longer folder wins; on a tie the first rule written keeps its place
		if (folder.length > bestFolder.length) {
			bestFolder = folder;
			bestPreset = presetId;
		}
	}

	return bestPreset;
}

/** drops half-filled and duplicated rules, so a stored list always renders */
export function sanitizePresetRules(stored: unknown): PresetFolderRule[] {
	if (!Array.isArray(stored)) return [];
	const seen = new Set<string>();
	const rules: PresetFolderRule[] = [];

	for (const item of stored) {
		if (!item || typeof item !== "object") continue;
		const source = item as Record<string, unknown>;
		const folder = typeof source.folder === "string" ? cleanFolder(source.folder) : "";
		const presetId = typeof source.presetId === "string" ? source.presetId.trim() : "";
		if (!folder || !presetId) continue;
		const key = folder + "\u0000" + presetId;
		if (seen.has(key)) continue;
		seen.add(key);
		rules.push({ folder, presetId });
	}

	return rules;
}
