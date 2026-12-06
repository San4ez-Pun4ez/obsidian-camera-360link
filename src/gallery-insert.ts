import { App, MarkdownView, Notice } from "obsidian";
import { Shot } from "./types";
import { CollectionCameraSettings, resolveGalleryHeading } from "./settings";
import { Lang, translate } from "./i18n";
import { buildEmbed } from "./insert-plan";
import { applyGalleryPlan, planGalleryInsertion } from "./gallery-plan";

/**
 * Writes a single freshly captured photo straight into the gallery section.
 *
 * Used by auto-insert and by the inline quick-capture button: the photo should
 * not sit in the side panel when the user asked for it to land in the note.
 */
export async function insertIntoGallery(
	app: App,
	shot: Shot,
	settings: CollectionCameraSettings,
	lang: Lang,
): Promise<boolean> {
	const view = app.workspace.getActiveViewOfType(MarkdownView);
	if (!view) {
		new Notice(translate(lang, "notice.noActiveNote"));
		return false;
	}

	const editor = view.editor;
	const source = editor.getValue();
	const heading = resolveGalleryHeading(settings, lang);
	const embed = buildEmbed(shot.finalPath, settings);

	const lines = source.split("\n");
	const { plan } = planGalleryInsertion(lines, heading, [embed]);
	const updated = applyGalleryPlan(lines, plan).join("\n");

	// replaceRange keeps the cursor and the undo history intact, unlike setValue
	editor.setValue(updated);
	return true;
}
