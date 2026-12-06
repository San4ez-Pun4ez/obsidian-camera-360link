import { App, Notice, TFile } from "obsidian";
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
import { findMarkdownView, resolveInsertTarget } from "./target";

export { buildEmbed, buildGalleryBlock, findSection, normalizeHeading, planInsertion } from "./insert-plan";

/**
 * Two insertion modes:
 *  - cursor: put the gallery wherever the caret is
 *  - anchor: after the anchor tag if present, otherwise at the end of the anchor
 *    section
 *
 * The target is resolved through `resolveInsertTarget()`, so insertion works even
 * when the focus is in the side panel rather than in the editor, and the result is
 * verified so a failed write cannot look like a success.
 *
 * Paths already present in the note are skipped, so a repeated insert cannot
 * produce duplicate embeds.
 */
export async function insertShots(
	app: App,
	shots: Shot[],
	settings: CollectionCameraSettings,
	lang: Lang,
	preferredFile: TFile | null = null,
): Promise<{ ok: boolean; inserted: number }> {
	const t = (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars);

	if (!shots.length) {
		new Notice(t("notice.noShots"));
		return { ok: false, inserted: 0 };
	}

	const target = await resolveInsertTarget(app, preferredFile);
	if (!target) {
		new Notice(t("notice.noActiveNote"));
		return { ok: false, inserted: 0 };
	}

	const source = await target.read();
	const fresh = shots.filter((shot) => !source.includes(shot.finalPath));
	const skipped = shots.length - fresh.length;
	if (!fresh.length) {
		new Notice(t("notice.allInserted"));
		return { ok: false, inserted: 0 };
	}

	const block = buildGalleryBlock(fresh, settings);
	const lines = source.split("\n");

	let applied = false;

	if (settings.insertionMode === "anchor") {
		const anchorLine = findAnchorTag(lines, settings.anchorTag);
		if (anchorLine >= 0) {
			applied = await target.apply(planInsertAfterLine(lines, anchorLine, block));
		} else {
			const section = findSection(lines, settings.anchorHeading);
			if (section) {
				applied = await target.apply(planInsertion(lines, section, block));
			} else {
				new Notice(t("notice.anchorMissing"));
			}
		}
	}

	if (!applied) {
		// cursor mode, or an anchor that could not be found
		const view = findMarkdownView(app, preferredFile);
		if (view && target.kind === "editor") {
			const before = view.editor.getValue();
			try {
				view.editor.replaceRange("\n" + block + "\n", view.editor.getCursor());
			} catch (e) {
				console.warn("[camera-360link] cursor insertion failed", e);
			}
			applied = view.editor.getValue() !== before;
		}

		if (!applied) {
			// no caret to honour: append to the end instead of doing nothing
			const lastLine = Math.max(0, lines.length - 1);
			applied = await target.apply({
				line: lastLine,
				ch: (lines[lastLine] ?? "").length,
				text: "\n\n" + block + "\n",
			});
		}
	}

	if (!applied) {
		new Notice(t("notice.insertFailed", { error: target.file.basename }));
		return { ok: false, inserted: 0 };
	}

	new Notice(
		skipped > 0
			? t("notice.insertedPartial", { count: fresh.length, skipped })
			: t("notice.inserted", { count: fresh.length }),
	);
	return { ok: true, inserted: fresh.length };
}
