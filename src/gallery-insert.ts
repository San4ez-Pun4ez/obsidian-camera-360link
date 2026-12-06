import { App, TFile } from "obsidian";
import { Shot } from "./types";
import { CollectionCameraSettings, resolveGalleryHeading } from "./settings";
import { Lang } from "./i18n";
import { buildEmbed } from "./insert-plan";
import { planGalleryInsertion } from "./gallery-plan";
import { resolveInsertTarget } from "./target";

/**
 * Writes a single freshly captured photo straight into the gallery section.
 *
 * Returns whether the note actually changed. No user-facing message is shown
 * here on purpose: the caller already knows the file was saved and can report
 * "saved but not inserted" in one place, instead of stacking two notices.
 *
 * The target is resolved with the same fallbacks as `insertShots()`.
 */
export async function insertIntoGallery(
	app: App,
	shot: Shot,
	settings: CollectionCameraSettings,
	lang: Lang,
	preferredFile: TFile | null = null,
): Promise<boolean> {
	const target = await resolveInsertTarget(app, preferredFile);
	if (!target) return false;

	const source = await target.read();
	const heading = resolveGalleryHeading(settings, lang);
	const embed = buildEmbed(shot.finalPath, settings);
	if (!embed || !embed.trim()) return false;

	const lines = source.split("\n");
	const { plan } = planGalleryInsertion(lines, heading, [embed]);
	// an empty plan means the photo is already there or the callout refused it
	if (!plan.text) return false;

	return target.apply(plan);
}
