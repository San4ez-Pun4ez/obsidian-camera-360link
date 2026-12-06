import { App, TFile } from "obsidian";
import { Shot } from "./types";
import { CollectionCameraSettings, resolveGalleryHeading } from "./settings";
import { Lang } from "./i18n";
import { buildEmbed } from "./insert-plan";
import { applyGalleryPlan, planGalleryInsertion } from "./gallery-plan";
import { resolveInsertTarget } from "./target";

/**
 * Writes a single freshly captured photo straight into the gallery section.
 *
 * The transform runs against the live content at write time, and the result is
 * verified by re-reading: a `true` return means the embed is really in the note.
 * Earlier versions reported success without that check, which produced a
 * "saved and inserted" notice while the file kept its old size.
 *
 * No user-facing message is shown here on purpose: the caller already knows the
 * file was saved and reports "saved but not inserted" in one place.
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

	const heading = resolveGalleryHeading(settings, lang);
	const embed = buildEmbed(shot.finalPath, settings);
	if (!embed || !embed.trim()) return false;

	const changed = await target.applyTransform((current) => {
		// the note may already carry this photo, for example after a retry
		if (current.includes(shot.finalPath)) return null;

		const lines = current.split("\n");
		const { plan } = planGalleryInsertion(lines, heading, [embed]);
		if (!plan.text) return null;

		return applyGalleryPlan(lines, plan).join("\n");
	});

	if (!changed) return false;

	// trust only what the note actually contains afterwards
	const after = await target.read();
	return after.includes(shot.finalPath);
}
