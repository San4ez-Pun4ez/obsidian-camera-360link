/**
 * Removing photos from the gallery. Pure, no Obsidian imports, so the separator
 * rules are covered by test/gallery-remove.test.ts and
 * test/gallery-remove-batch.test.ts.
 *
 * Deleting an embed line is the easy part. The part that needs rules is what is
 * left behind: the callout separates photos with a bare `>` line, so a naive
 * removal leaves two separators next to each other, a separator hanging at the
 * end of the callout, or one directly under the header. Each of those renders as
 * a visible empty gap in the note, and repeated deletions keep growing it.
 */

const CALLOUT_HEADER = /^\s*>\s*\[!cc-gallery\]/i;
const QUOTE_LINE = /^\s*>/;
/** a bare `>`, the paragraph break between two photos */
const QUOTE_GAP = ">";

function isGap(line: string | undefined): boolean {
	return (line ?? "").trim() === QUOTE_GAP;
}

/**
 * Collapses the separators of every gallery callout in the line array:
 *
 * - a gap right after the header is dropped, photos start directly underneath it
 * - two adjacent gaps collapse into one
 * - a gap at the end of the callout is dropped
 *
 * Only quoted runs introduced by the gallery header are touched, so a foreign
 * callout elsewhere in the note keeps its own formatting.
 */
export function tidyGallerySeparators(lines: string[]): string[] {
	const source = lines.slice();
	let i = 0;

	while (i < source.length) {
		if (!CALLOUT_HEADER.test(source[i])) {
			i += 1;
			continue;
		}

		let end = i;
		for (let j = i + 1; j < source.length; j++) {
			if (!QUOTE_LINE.test(source[j])) break;
			end = j;
		}

		const body = source.slice(i + 1, end + 1);
		const tidy: string[] = [];
		for (const line of body) {
			if (isGap(line) && (!tidy.length || isGap(tidy[tidy.length - 1]))) continue;
			tidy.push(line);
		}
		while (tidy.length && isGap(tidy[tidy.length - 1])) tidy.pop();

		source.splice(i + 1, end - i, ...tidy);
		i += 1 + tidy.length;
	}

	return source;
}

export interface RemovedPhotos {
	/** the note text after the removals */
	text: string;
	/** the paths that were actually present and are now gone */
	removed: string[];
}

/**
 * Removes every mentioned photo in one pass, then tidies the separators once.
 *
 * Doing it in a single transform is what keeps a batch deletion safe: removing
 * one line at a time would run the separator cleanup several times over a note
 * that is momentarily full of doubled gaps, and any intermediate state that is
 * written to disk would be visible in the editor.
 *
 * Matching is a plain substring check on the path, the same rule the insertion
 * path uses, so a wikilink with a width (`![[file.jpg|400]]`) and a markdown
 * embed (`![name](file.jpg)`) are both recognized without parsing either.
 *
 * Returns null when the note mentions none of the paths, so a caller can tell
 * "nothing to do" from "removed everything".
 */
export function removePhotosFromNote(text: string, paths: string[]): RemovedPhotos | null {
	const needles = (paths ?? []).map((path) => (path ?? "").trim()).filter((path) => path.length > 0);
	if (!needles.length) return null;

	const removed = new Set<string>();
	const kept: string[] = [];

	for (const line of (text ?? "").split("\n")) {
		const match = needles.find((needle) => line.includes(needle));
		if (match) {
			// one line may mention several paths in theory; the line goes away once
			for (const needle of needles) {
				if (line.includes(needle)) removed.add(needle);
			}
			continue;
		}
		kept.push(line);
	}

	if (!removed.size) return null;

	return {
		text: tidyGallerySeparators(kept).join("\n"),
		removed: Array.from(removed),
	};
}

/**
 * The note text without the photo at `path`, or null when the note does not
 * mention it. Kept as the single-photo form of `removePhotosFromNote`.
 */
export function removePhotoFromNote(text: string, path: string): string | null {
	const result = removePhotosFromNote(text, [path]);
	return result ? result.text : null;
}

/** how many times a path appears in the note, used to warn about duplicates */
export function countOccurrences(text: string, path: string): number {
	const needle = (path ?? "").trim();
	if (!needle) return 0;
	let count = 0;
	let at = (text ?? "").indexOf(needle);
	while (at >= 0) {
		count += 1;
		at = text.indexOf(needle, at + needle.length);
	}
	return count;
}

/**
 * The raw original that belongs to a processed photo, matched on the file name
 * without its extension. The raw copy keeps the camera's own format, so the
 * extension usually differs and cannot be used for the match.
 */
export function findRawCounterpart<T extends { basename: string }>(files: T[], basename: string): T | null {
	const needle = (basename ?? "").trim();
	if (!needle) return null;
	for (const file of files) {
		if (file.basename === needle) return file;
	}
	return null;
}
