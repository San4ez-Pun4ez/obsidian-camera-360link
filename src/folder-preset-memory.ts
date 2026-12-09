/**
 * Remembered framing preset per folder — the roadmap item "Remember the last used
 * framing preset per folder without a rule".
 *
 * ## The problem it solves
 *
 * A framing preset is switched by hand in the capture panel, and there is a rule
 * system (`preset-rules.ts`) for the folders a collection keeps for each platform.
 * Between the two there was a hole: a folder *without* a rule forgot the choice as
 * soon as the user opened a note somewhere else, because only one global
 * `presetId` was stored. A shelf of jewel cases one folder over from a shelf of
 * cartridges therefore needed the selector touched again on every switch.
 *
 * This module stores "folder → preset" pairs learned from manual choices, and
 * answers "which preset does this note's folder remember". It is deliberately
 * *lower* priority than a rule: an explicit rule is a decision the user wrote down
 * and typed out, while a memory is a habit inferred from a click. When both
 * exist, the rule wins.
 *
 * ## Why it is a separate module
 *
 * No Obsidian imports, no DOM, no storage: pure functions over plain arrays, so
 * every rule here is covered by `test/folder-preset-memory.test.ts` without a
 * running app. The matching itself is delegated to `isInFolders`, the same
 * function the camera autostart and the preset rules use, so a note in a nested
 * subfolder inherits the memory of its parent and a sibling with a shared prefix
 * does not.
 */

import { isInFolders, normalizeFolderList } from "./folder-match";

/** one learned pair: a vault folder and the preset the user chose while in it */
export interface FolderPresetMemoryEntry {
	/** vault folder, normalized on save; never empty */
	folder: string;
	/** preset id; an id that no longer exists is ignored at resolution time */
	presetId: string;
}

/**
 * How many pairs are kept.
 *
 * Three hundred is far more folders than a photo collection has platforms, and
 * the cap exists only so the setting cannot grow without bound over years of use.
 * When it is exceeded the oldest entries fall off the front; a folder the user
 * works in is refreshed to the end on every manual change, so it never expires
 * while it is in use.
 */
export const MAX_FOLDER_MEMORY = 300;

/** one clean folder path, or an empty string for junk */
function cleanFolder(raw: string): string {
	return normalizeFolderList(raw)[0] ?? "";
}

/**
 * Reads whatever was stored into a usable list.
 *
 * Junk from an older build, a half-filled pair, a folder path written with
 * backslashes and a duplicate folder entry all have to end up as a list the
 * resolver can trust. A duplicate folder keeps its **last** entry, because the
 * most recent choice is the one the user made last.
 */
export function sanitizeFolderPresetMemory(stored: unknown): FolderPresetMemoryEntry[] {
	if (!Array.isArray(stored)) return [];

	/** folder → preset, in the order the folders were first seen */
	const latest = new Map<string, string>();

	for (const item of stored) {
		if (!item || typeof item !== "object") continue;
		const source = item as Record<string, unknown>;
		const folder = typeof source.folder === "string" ? cleanFolder(source.folder) : "";
		const presetId = typeof source.presetId === "string" ? source.presetId.trim() : "";
		if (!folder || !presetId) continue;
		// a repeated folder takes the newer preset and keeps one entry only
		latest.set(folder, presetId);
	}

	const entries: FolderPresetMemoryEntry[] = [];
	for (const [folder, presetId] of latest) entries.push({ folder, presetId });
	return entries;
}

/**
 * The remembered preset for a note path, or null when this folder never learned one.
 *
 * The most specific folder wins: with a memory for `Collection` and one for
 * `Collection/PlayStation 1`, a note inside the second folder gets the second
 * preset. Specificity is compared by normalized folder length, the same measure
 * `resolvePresetForPath` uses, so the two systems agree on what "more specific"
 * means.
 *
 * `availableIds` is optional; when given, a memory pointing at a preset that is
 * not in the current list (a deleted custom preset, a pack preset while the pack
 * is off) is ignored rather than applied. Applying it would only fall back to the
 * first preset and silently reset the user's choice — the same reasoning as in
 * `resolvePresetForPath`.
 */
export function resolveFolderMemoryPreset(
	filePath: string,
	memory: FolderPresetMemoryEntry[] | undefined | null,
	availableIds?: string[],
): string | null {
	if (!filePath || !Array.isArray(memory) || !memory.length) return null;

	let bestFolder = "";
	let bestPreset: string | null = null;

	for (const entry of memory) {
		if (!entry || typeof entry.folder !== "string" || typeof entry.presetId !== "string") continue;
		const folder = cleanFolder(entry.folder);
		const presetId = entry.presetId.trim();
		if (!folder || !presetId) continue;
		if (availableIds && !availableIds.includes(presetId)) continue;
		if (!isInFolders(filePath, [folder])) continue;

		// longer folder wins; on a tie the first entry written keeps its place
		if (folder.length > bestFolder.length) {
			bestFolder = folder;
			bestPreset = presetId;
		}
	}

	return bestPreset;
}

/**
 * Records a manual choice, returning a **new** array.
 *
 * Upsert by normalized folder: an existing entry is replaced and moved to the
 * end, which is what keeps a folder that is actively used away from the expiry
 * edge of `MAX_FOLDER_MEMORY`. The input array is never mutated — the caller
 * assigns the result onto the settings object, and a mutation would make that
 * assignment impossible to notice in a diff or in a test.
 */
export function rememberFolderPreset(
	memory: FolderPresetMemoryEntry[],
	folder: string,
	presetId: string,
): FolderPresetMemoryEntry[] {
	const clean = cleanFolder(folder);
	const preset = (presetId ?? "").trim();
	const current = Array.isArray(memory) ? memory : [];
	// nothing usable to record: keep the list exactly as it was
	if (!clean || !preset) return sanitizeFolderPresetMemory(current);

	const kept = sanitizeFolderPresetMemory(current).filter((entry) => entry.folder !== clean);
	kept.push({ folder: clean, presetId: preset });

	// drop the oldest entries once the cap is exceeded: the front is the least
	// recently touched end of the list
	if (kept.length > MAX_FOLDER_MEMORY) return kept.slice(kept.length - MAX_FOLDER_MEMORY);
	return kept;
}

/**
 * Drops every memory that points at one preset.
 *
 * Called when a custom preset is deleted: without it the list keeps ids that no
 * longer resolve, and `resolveFolderMemoryPreset` would have to filter them out
 * on every open instead of the list simply being clean.
 */
export function forgetPresetFromMemory(
	memory: FolderPresetMemoryEntry[] | undefined | null,
	presetId: string,
): FolderPresetMemoryEntry[] {
	const target = (presetId ?? "").trim();
	const current = Array.isArray(memory) ? memory : [];
	if (!target) return sanitizeFolderPresetMemory(current);
	return sanitizeFolderPresetMemory(current).filter((entry) => entry.presetId !== target);
}
