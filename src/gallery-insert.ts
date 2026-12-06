import { App, Notice, TFile } from "obsidian";
import { Shot } from "./types";
import { CollectionCameraSettings, resolveGalleryHeading } from "./settings";
import { Lang, translate } from "./i18n";
import { buildEmbed } from "./insert-plan";
import { planGalleryInsertion } from "./gallery-plan";
import { resolveInsertTarget } from "./target";

/**
 * Writes a single freshly captured photo straight into the gallery section.
 *
 * Used by auto-insert and by the inline quick-capture button: the photo should
 * not sit in the side panel when the user asked for it to land in the note.
 *
 * The target is resolved with the same fallbacks as `insertShots()`, so the
 * side-panel focus problem cannot break it either.
 */
export async function insertIntoGallery(
	app: App,
	shot: Shot,
	settings: CollectionCameraSettings,
	lang: Lang,
	preferredFile: TFile | null = null,
): Promise<boolean> {
	const target = await resolveInsertTarget(app, preferredFile);
	if (!target) {
		new Notice(translate(lang, "notice.noActiveNote"));
		return false;
	}

	const source = await target.read();
	const heading = resolveGalleryHeading(settings, lang);
	const embed = buildEmbed(shot.finalPath, settings);

	const lines = source.split("\n");
	const { plan } = planGalleryInsertion(lines, heading, [embed]);
	await target.apply(plan);
	return true;
}
