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
 * The target is resolved with the same fallbacks as `insertShots()`, and the
 * result is verified: a `true` return means the note really changed. Previously
 * this always returned `true`, so a failed write still produced a success notice
 * while the note stayed untouched.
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

	if (!embed || !embed.trim()) {
		new Notice(translate(lang, "notice.insertFailed", { error: "empty embed" }));
		return false;
	}

	const lines = source.split("\n");
	const { plan, mode } = planGalleryInsertion(lines, heading, [embed]);

	if (!plan.text) {
		// an empty plan means the note already contains this photo, or the callout
		// could not accept it; either way the user must not see a success notice
		new Notice(translate(lang, "notice.galleryNoChange", { heading }));
		return false;
	}

	const applied = await target.apply(plan);
	if (!applied) {
		new Notice(translate(lang, "notice.insertFailed", { error: mode }));
		return false;
	}

	return true;
}
