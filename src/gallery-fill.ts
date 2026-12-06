/**
 * Filling an existing note from the captures folder. Pure, no Obsidian imports,
 * so the selection rules are covered by test/gallery-fill.test.ts.
 *
 * The situation this solves: photos were taken while insertion was broken, or
 * auto-insert was off, so the files sit in `Camera Captures/<folder>/` while the
 * gallery callout is empty. Re-shooting them is not an option for a physical
 * collection, so the folder is scanned instead.
 *
 * Two decisions matter:
 *
 * - A file belongs to the note only when the note title appears in its name,
 *   because the folder is shared by every note of the platform. `Tekken 3(J) …`
 *   must not land in `текен 3.md`.
 * - The order comes from the `№N` index, numerically, not from the file name
 *   string. Sorting lexically puts `№10` before `№2`, which scrambles the
 *   sequence of a photo shoot.
 */

export interface FolderFile {
	/** full vault path, used for the embed */
	path: string;
	/** file name with the extension */
	name: string;
	/** file name without the extension, where the index lives */
	basename: string;
}

const IMAGE_NAME = /\.(?:jpe?g|png|webp|gif|bmp|avif)$/i;

export function isImageFile(name: string): boolean {
	return IMAGE_NAME.test(name ?? "");
}

/**
 * Markers an index can follow. The numero sign is what the current template
 * writes, `#` and the `-N` form are what older versions produced, and `(N)`
 * covers the plain "name (1).jpg" convention.
 */
const INDEX_PATTERNS: RegExp[] = [/№\s*(\d+)/, /#\s*(\d+)/, /\((\d+)\)/, /-\s*(\d+)$/];

/**
 * The index of a photo for a given note, taken from the part of the name that
 * follows the title. Returns null when the file does not belong to this note or
 * carries no index at all.
 *
 * Only the tail is inspected, so digits inside the title or inside the date stamp
 * cannot be mistaken for an index.
 */
export function photoIndex(basename: string, noteBase: string): number | null {
	const base = (noteBase ?? "").trim();
	if (!base) return null;
	const at = (basename ?? "").indexOf(base);
	if (at < 0) return null;

	const rest = basename.slice(at + base.length);
	for (const pattern of INDEX_PATTERNS) {
		const match = pattern.exec(rest);
		if (!match) continue;
		const value = Number(match[1]);
		if (Number.isFinite(value) && value > 0) return value;
	}
	return null;
}

/** every file in the folder that was captured for this note, in index order */
export function notePhotos(files: FolderFile[], noteBase: string): FolderFile[] {
	const picked: Array<{ file: FolderFile; index: number }> = [];
	for (const file of files) {
		if (!isImageFile(file.name)) continue;
		const index = photoIndex(file.basename, noteBase);
		if (index === null) continue;
		picked.push({ file, index });
	}
	picked.sort((a, b) => a.index - b.index || a.file.name.localeCompare(b.file.name));
	return picked.map((entry) => entry.file);
}

/**
 * The photos of this note that the note text does not mention yet, in index
 * order. Matching is done on the full path, which is exactly what an embed
 * contains, so an already inserted photo is never added twice.
 */
export function missingPhotos(files: FolderFile[], noteText: string, noteBase: string): FolderFile[] {
	const text = noteText ?? "";
	return notePhotos(files, noteBase).filter((file) => !text.includes(file.path));
}
