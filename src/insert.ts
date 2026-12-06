import { App, MarkdownView, Notice } from "obsidian";
import { Shot } from "./types";
import { CollectionCameraSettings } from "./settings";
import { Lang, translate } from "./i18n";
import {
	buildGalleryBlock,
	findAnchorTag,
	findSection,
	planInsertAfterLine,
	planInsertion,
} from "./insert-plan";

export { buildEmbed, buildGalleryBlock, findSection, normalizeHeading, planInsertion } from "./insert-plan";

/**
 * Two insertion modes:
 *  - cursor: put the gallery wherever the caret is
 *  - anchor: after the anchor tag if present, otherwise at the end of the anchor
 *    section, otherwise fall back to the cursor with a notice
 *
 * Paths already present in the note are skipped, so a repeated insert cannot
 * produce duplicate embeds.
 */
export async function insertShots(
	app: App,
	shots: Shot[],
	settings: CollectionCameraSettings,
	lang: Lang,
): Promise<{ ok: boolean; inserted: number }> {
	const t = (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars);

	if (!shots.length) {
		new Notice(t("notice.noShots"));
		return { ok: false, inserted: 0 };
	}

	const view = app.workspace.getActiveViewOfType(MarkdownView);
	if (!view) {
		new Notice(t("notice.noActiveNote"));
		return { ok: false, inserted: 0 };
	}

	const editor = view.editor;
	const source = editor.getValue();

	const fresh = shots.filter((shot) => !source.includes(shot.finalPath));
	const skipped = shots.length - fresh.length;
	if (!fresh.length) {
		new Notice(t("notice.allInserted"));
		return { ok: false, inserted: 0 };
	}

	const block = buildGalleryBlock(fresh, settings);
	const lines = source.split("\n");

	let plan = null as ReturnType<typeof planInsertion> | null;
	let usedAnchor = false;

	if (settings.insertionMode === "anchor") {
		const anchorLine = findAnchorTag(lines, settings.anchorTag);
		if (anchorLine >= 0) {
			plan = planInsertAfterLine(lines, anchorLine, block);
			usedAnchor = true;
		} else {
			const section = findSection(lines, settings.anchorHeading);
			if (section) {
				plan = planInsertion(lines, section, block);
				usedAnchor = true;
			}
		}
	}

	if (plan) {
		editor.replaceRange(plan.text, { line: plan.line, ch: plan.ch });
	} else {
		editor.replaceRange("\n" + block + "\n", editor.getCursor());
		if (settings.insertionMode === "anchor") {
			new Notice(t("notice.anchorMissing"));
		}
	}

	if (!usedAnchor && settings.insertionMode === "anchor") {
		// notice already shown above
	}

	new Notice(
		skipped > 0
			? t("notice.insertedPartial", { count: fresh.length, skipped })
			: t("notice.inserted", { count: fresh.length }),
	);
	return { ok: true, inserted: fresh.length };
}
