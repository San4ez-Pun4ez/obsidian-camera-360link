import { App, TFile } from "obsidian";
import { Shot } from "./types";
import { CollectionCameraSettings, resolveGalleryHeading } from "./settings";
import { Lang } from "./i18n";
import { buildEmbed } from "./insert-plan";
import { applyGalleryPlan, findSection, planGalleryInsertion } from "./gallery-plan";
import { resolveInsertTarget } from "./target";
import { buildDebugReport, createTrace, DEBUG_FILE, DebugPlanInfo } from "./insert-debug";

/**
 * Writes a single freshly captured photo straight into the gallery section.
 *
 * The transform runs against the live content at write time, and the result is
 * verified by reading the note FILE back: a `true` return means the embed is
 * really stored in the note. The buffer of an editor is not evidence — it once
 * reported 719 characters while the file stayed at 640, so the gallery looked
 * empty after a "successful" insertion.
 *
 * No user-facing message is shown here on purpose: the caller already knows the
 * file was saved and reports "saved but not inserted" in one place.
 *
 * Every attempt also writes its decisions to `Camera 360Link Insert Debug.md` in
 * the vault root, including the buffer and file lengths, so a single capture
 * shows which of them received the text.
 */
export async function insertIntoGallery(
	app: App,
	shot: Shot,
	settings: CollectionCameraSettings,
	lang: Lang,
	preferredFile: TFile | null = null,
): Promise<boolean> {
	const collector = createTrace();
	const trace = collector.add;
	const heading = resolveGalleryHeading(settings, lang);
	const embed = buildEmbed(shot.finalPath, settings);

	let plan: DebugPlanInfo | null = null;
	let before = "";
	let expected: string | null = null;
	let bufferAfter: string | null = null;
	let fileAfter = "";
	let inserted = false;

	trace("shot", shot.finalPath);
	trace("embed", embed || "(empty — the embed could not be built)");
	trace(
		"gallery heading",
		"stored " +
			JSON.stringify(settings.galleryHeading) +
			", resolved " +
			JSON.stringify(heading) +
			", language " +
			lang,
	);

	const target = await resolveInsertTarget(app, preferredFile, trace);

	if (!target) {
		trace("outcome", "no note to write into");
	} else if (!embed || !embed.trim()) {
		trace("outcome", "the embed is empty, so nothing could be inserted");
	} else {
		trace("target file", target.file.path + " (insertion through the " + target.kind + ")");

		const changed = await target.applyTransform((current) => {
			before = current;
			const lines = current.split("\n");

			if (current.includes(shot.finalPath)) {
				trace("transform", "the note already contains " + shot.finalPath + ", nothing to insert");
				return null;
			}

			const section = findSection(lines, heading);
			trace(
				"gallery section",
				section
					? "heading found on line " + section.start + ", the section ends on line " + section.end
					: "no heading in the note matches " + JSON.stringify(heading),
			);

			const decision = planGalleryInsertion(lines, heading, [embed]);
			plan = {
				mode: decision.mode,
				line: decision.plan.line,
				ch: decision.plan.ch,
				text: decision.plan.text,
			};

			if (!decision.plan.text) {
				trace("transform", "the plan came back empty, nothing to insert");
				return null;
			}

			const result = applyGalleryPlan(lines, decision.plan).join("\n");
			expected = result;
			trace(
				"expected text",
				result.length + " chars, " + (result.length - current.length) + " more than the note",
			);
			return result;
		}, trace);

		trace("apply", changed ? "the target reported a change" : "the target reported NO change");

		// both readings are kept: only the file one decides the outcome
		try {
			bufferAfter = await target.read();
		} catch (e) {
			trace("read back the buffer", "FAILED: " + String(e));
		}
		try {
			fileAfter = await target.readPersisted();
		} catch (e) {
			trace("read back the file", "FAILED: " + String(e));
		}

		inserted = fileAfter.includes(shot.finalPath);
		trace(
			"verify",
			inserted
				? "the note file contains " + shot.finalPath
				: "the note file does NOT contain " +
						shot.finalPath +
						" (" +
						fileAfter.length +
						" chars; the buffer holds " +
						(bufferAfter === null ? "?" : bufferAfter.length) +
						")",
		);
		trace("outcome", inserted ? "inserted" : "not inserted");
	}

	await writeDebugNote(
		app,
		buildDebugReport({
			version: pluginVersion(app),
			at: new Date().toISOString(),
			outcome: inserted ? "inserted" : "not inserted",
			persisted: inserted,
			shot: {
				finalPath: shot.finalPath,
				rawPath: shot.rawPath,
				noteTitle: shot.noteTitle,
				folder: shot.folder,
			},
			embed,
			headingStored: settings.galleryHeading,
			headingResolved: heading,
			lang,
			plan,
			before,
			bufferAfter,
			fileAfter,
			expected,
			entries: collector.entries,
		}),
	);

	return inserted;
}

/**
 * The plugin's own manifest version, read through the plugin registry so the
 * report cannot drift from the release that wrote it. Falls back to "unknown"
 * instead of throwing when the registry shape changes.
 */
function pluginVersion(app: App): string {
	const registry = (app as any).plugins?.plugins;
	const plugin = registry ? registry["obsidian-camera-360link"] : null;
	return plugin?.manifest?.version ?? "unknown";
}

/** last attempt wins: the note is overwritten, so one capture reproduces the state */
async function writeDebugNote(app: App, content: string): Promise<void> {
	try {
		const existing = app.vault.getAbstractFileByPath(DEBUG_FILE);
		if (existing instanceof TFile) await app.vault.modify(existing, content);
		else await app.vault.create(DEBUG_FILE, content);
	} catch (e) {
		console.warn("[camera-360link] could not write the insert debug note", e);
	}
}
