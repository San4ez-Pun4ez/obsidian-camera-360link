import type { Shot } from "./types";
import type { CollectionCameraSettings } from "./settings";

/**
 * Pure insertion logic: no Obsidian imports, so it is unit tested with node:test.
 * See test/insert-plan.test.ts.
 */

/**
 * Emoji, punctuation and case differ between notes ("## 📸 Фотография моей копии",
 * "## Фотография моей копии", "### фото"), so headings are compared on letters
 * and digits only.
 */
export function normalizeHeading(line: string): string {
	return (line ?? "")
		.replace(/^#{1,6}\s*/, "")
		.replace(/[^\p{L}\p{N}\s]+/gu, " ")
		.replace(/\s+/g, " ")
		.trim()
		.toLowerCase();
}

export function headingLevel(line: string): number {
	const match = /^(#{1,6})\s+/.exec(line ?? "");
	return match ? match[1].length : 0;
}

/** horizontal rule: `* * *` is used as a section separator in these notes */
export const RULE = /^\s*(?:([-*_])\s*){3,}$/;

export interface Section {
	start: number;
	end: number;
}

/**
 * Finds the photo section and returns where its content ends: the next heading
 * of the same or higher level, a horizontal rule, or the end of the document.
 */
export function findSection(lines: string[], heading: string): Section | null {
	if (!heading.trim()) return null;
	const needle = normalizeHeading(heading);
	if (!needle) return null;

	for (let i = 0; i < lines.length; i++) {
		const level = headingLevel(lines[i]);
		if (!level) continue;
		if (normalizeHeading(lines[i]) !== needle) continue;

		let end = lines.length;
		for (let j = i + 1; j < lines.length; j++) {
			const nextLevel = headingLevel(lines[j]);
			if (nextLevel && nextLevel <= level) {
				end = j;
				break;
			}
			if (RULE.test(lines[j])) {
				end = j;
				break;
			}
		}
		return { start: i, end };
	}
	return null;
}

export function buildEmbed(path: string, settings: CollectionCameraSettings): string {
	if (settings.embedStyle === "markdown") {
		const name = path.split("/").pop() ?? path;
		return "![" + name + "](" + path + ")";
	}
	const width = settings.embedWidth > 0 ? "|" + settings.embedWidth : "";
	return "![[" + path + width + "]]";
}

export function buildGalleryBlock(shots: Shot[], settings: CollectionCameraSettings): string {
	return shots.map((shot) => buildEmbed(shot.finalPath, settings)).join("\n");
}

export interface InsertPlan {
	line: number;
	ch: number;
	text: string;
}

/**
 * Where to write the block and what exactly to write, so the result has exactly
 * one blank line of separation on both sides.
 *
 * Two facts drive the newline count. The block is inserted at the start of a line,
 * and CodeMirror replaces that line's beginning, keeping whatever followed it:
 *  - a blank line already follows: one trailing newline is enough, and it must be
 *    exactly one, otherwise the block swallows the separator before `* * *`
 *  - a non-blank line follows (a rule or a heading directly after the last photo):
 *    two trailing newlines, otherwise the block sits flush against it
 */
export function planInsertion(lines: string[], section: Section, block: string): InsertPlan {
	let insertIdx = section.end;
	// step back over trailing blank lines: the block goes after the last content
	while (insertIdx > section.start + 1 && lines[insertIdx - 1].trim() === "") insertIdx -= 1;

	const needBlankBefore = insertIdx > 0 && lines[insertIdx - 1].trim() !== "";
	const prefix = needBlankBefore ? "\n" : "";

	if (insertIdx < lines.length) {
		const followingBlank = lines[insertIdx].trim() === "";
		return { line: insertIdx, ch: 0, text: prefix + block + (followingBlank ? "\n" : "\n\n") };
	}

	const lastLine = Math.max(0, lines.length - 1);
	return { line: lastLine, ch: lines[lastLine].length, text: "\n" + prefix + block + "\n" };
}

/** applies an InsertPlan to a line array, mirroring CodeMirror replaceRange */
export function applyPlan(lines: string[], plan: InsertPlan): string[] {
	const source = lines.slice();
	let line = plan.line;
	let ch = plan.ch;
	if (line >= source.length) {
		line = source.length - 1;
		ch = source[line].length;
	}
	const target = source[line];
	const parts = plan.text.split("\n");
	const replacement = [
		target.slice(0, ch) + parts[0],
		...parts.slice(1, -1),
		parts[parts.length - 1] + target.slice(ch),
	];
	return [...source.slice(0, line), ...replacement, ...source.slice(line + 1)];
}
