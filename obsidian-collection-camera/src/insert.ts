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
		.replace(/[^\p{L}\p{N} ]+/gu, " ")
		.replace(/\s+/g, " ")
		.trim()
		.toLowerCase();
}

function headingLevel(line: string): number {
	const match = /^(#{1,6})\s+/.exec(line ?? "");
	return match ? match[1].length : 0;
}

const RULE = /^\s*(?:([-*_])\s*){3,}$/;

/**
 * Finds the photo section and returns where its content ends: the next heading
 * of the same or higher level, a horizontal rule (your notes use `* * *` as a
 * section separator), or the end of the document.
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

	// append after the last content line of the section, not straight under the heading
	let insertIdx = section.end;
	while (insertIdx > section.start + 1 && lines[insertIdx - 1].trim() === "") insertIdx--;

	const needBlankBefore = insertIdx > 0 && lines[insertIdx - 1].trim() !== "";
	const hasFollowing = insertIdx < lines.length;
	const insertText = (needBlankBefore ? "\n" : "") + block + "\n" + (hasFollowing ? "\n" : "");

	editor.replaceRange(insertText, { line: insertIdx, ch: 0 });

	if (skipped > 0) {
		new Notice("Вставлено: " + fresh.length + ", уже были: " + skipped);
	} else {
		new Notice("Вставлено: " + fresh.length);
	}
	return { ok: true, inserted: fresh.length };
}
