import { App, MarkdownView, Notice } from "obsidian";
import { Shot } from "./types";
import { CollectionCameraSettings } from "./settings";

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

function headingLevel(line: string): number {
	const match = /^(#{1,6})\s+/.exec(line ?? "");
	return match ? match[1].length : 0;
}

/** horizontal rule: `* * *` is used as a section separator in these notes */
const RULE = /^\s*(?:([-*_])\s*){3,}$/;

/**
 * Finds the photo section and returns where its content ends: the next heading
 * of the same or higher level, a horizontal rule, or the end of the document.
 */
export function findSection(lines: string[], heading: string): { start: number; end: number } | null {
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

/**
 * Where to write the block and what exactly to write, so the result has exactly
 * one blank line of separation on both sides. Kept separate from the editor call
 * so the arithmetic stays testable.
 *
 * Two facts drive the newline count. The block is inserted at the start of a line,
 * and CodeMirror replaces that line's beginning, keeping whatever followed it:
 *  - a blank line already follows: one trailing newline turns it into the
 *    separator after the block, so the block does not swallow it
 *  - a non-blank line follows (`* * *` directly after the last photo): two
 *    trailing newlines are needed, otherwise the block would sit flush against it
 */
export function planInsertion(
	lines: string[],
	section: { start: number; end: number },
	block: string,
): { line: number; ch: number; text: string } {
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

/**
 * Inserts the session gallery at the end of the photo section, or at the cursor
 * when the heading is absent. Paths already present in the note are skipped, so
 * a repeated insert cannot produce duplicate embeds.
 */
export async function insertShots(
	app: App,
	shots: Shot[],
	settings: CollectionCameraSettings,
): Promise<{ ok: boolean; inserted: number }> {
	if (!shots.length) {
		new Notice("В сессии нет снимков");
		return { ok: false, inserted: 0 };
	}

	const view = app.workspace.getActiveViewOfType(MarkdownView);
	if (!view) {
		new Notice("Сначала открой карточку предмета");
		return { ok: false, inserted: 0 };
	}

	const editor = view.editor;
	const source = editor.getValue();

	const fresh = shots.filter((shot) => !source.includes(shot.finalPath));
	const skipped = shots.length - fresh.length;
	if (!fresh.length) {
		new Notice("Все снимки уже есть в заметке");
		return { ok: false, inserted: 0 };
	}

	const block = buildGalleryBlock(fresh, settings);
	const lines = source.split("\n");
	const section = findSection(lines, settings.photoHeading);

	if (!section) {
		editor.replaceRange("\n" + block + "\n", editor.getCursor());
		new Notice("Раздел «" + settings.photoHeading + "» не найден, вставлено в курсор");
		return { ok: true, inserted: fresh.length };
	}

	const plan = planInsertion(lines, section, block);
	editor.replaceRange(plan.text, { line: plan.line, ch: plan.ch });

	if (skipped > 0) {
		new Notice("Вставлено: " + fresh.length + ", уже были: " + skipped);
	} else {
		new Notice("Вставлено: " + fresh.length);
	}
	return { ok: true, inserted: fresh.length };
}
