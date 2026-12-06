import { App, Notice, TFile } from "obsidian";
import { Shot } from "./types";
import { CollectionCameraSettings } from "./settings";
import { Lang, translate } from "./i18n";
import {
	applyPlan,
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
 *    section, otherwise append at the end of the note
 *
 * The plan is computed inside the transform, against the content as it is at
 * write time, and the result is verified. Paths already present in the note are
 * skipped, so a repeated insert cannot produce duplicate embeds.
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

	// cursor mode needs the caret, so it is handled on the view directly
	if (settings.insertionMode === "cursor") {
		const view = findMarkdownView(app, preferredFile);
		if (view && target.kind === "editor" && view.file?.path === target.file.path) {
			const before = view.editor.getValue();
			try {
				view.editor.replaceRange("\n" + block + "\n", view.editor.getCursor());
			} catch (e) {
				console.warn("[camera-360link] cursor insertion failed", e);
			}
			if (view.editor.getValue() !== before) {
				new Notice(
					skipped > 0
						? t("notice.insertedPartial", { count: fresh.length, skipped })
						: t("notice.inserted", { count: fresh.length }),
				);
				return { ok: true, inserted: fresh.length };
			}
			// no caret to trust: fall through and append at the end instead
		}
	}

	let anchorMissing = false;

	const changed = await target.applyTransform((current) => {
		const lines = current.split("\n");

		if (settings.insertionMode === "anchor") {
			const anchorLine = findAnchorTag(lines, settings.anchorTag);
			if (anchorLine >= 0) {
				return applyPlan(lines, planInsertAfterLine(lines, anchorLine, block)).join("\n");
			}
			const section = findSection(lines, settings.anchorHeading);
			if (section) {
				return applyPlan(lines, planInsertion(lines, section, block)).join("\n");
			}
			anchorMissing = true;
		}

		// append at the end, still skipping anything already written
		const stillFresh = fresh.filter((shot) => !current.includes(shot.finalPath));
		if (!stillFresh.length) return null;
		const tail = Math.max(0, lines.length - 1);
		const text = "\n\n" + buildGalleryBlock(stillFresh, settings) + "\n";
		return applyPlan(lines, { line: tail, ch: (lines[tail] ?? "").length, text }).join("\n");
	});

	if (!changed) {
		new Notice(t("notice.insertFailed", { error: target.file.basename }));
		return { ok: false, inserted: 0 };
	}

	if (anchorMissing) new Notice(t("notice.anchorMissing"));

	new Notice(
		skipped > 0
			? t("notice.insertedPartial", { count: fresh.length, skipped })
			: t("notice.inserted", { count: fresh.length }),
	);
	return { ok: true, inserted: fresh.length };
}
