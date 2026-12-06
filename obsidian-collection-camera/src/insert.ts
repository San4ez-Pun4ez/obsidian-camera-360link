import { App, MarkdownView, Notice } from "obsidian";
import { Shot } from "./types";
import { CollectionCameraSettings } from "./settings";
import { applyPlanPlaceholder } from "./insert-plan";
import { buildGalleryBlock, findSection, planInsertion } from "./insert-plan";

export { buildEmbed, buildGalleryBlock, findSection, normalizeHeading, planInsertion } from "./insert-plan";

/**
 * Inserts the session gallery at the end of the photo section, or at the cursor
 * when the heading is absent. Paths already present in the note are skipped, so a
 * repeated insert cannot produce duplicate embeds.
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
