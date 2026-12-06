import { App, TFile } from "obsidian";
import { Shot } from "./types";
import { CollectionCameraSettings, resolveGalleryHeading } from "./settings";
import { Lang } from "./i18n";
import { buildEmbed } from "./insert-plan";
import { applyGalleryPlan, findSection, planGalleryInsertion } from "./gallery-plan";
import { resolveInsertTarget } from "./target";
import { buildDebugReport, createTrace, DEBUG_FILE, DebugPlanInfo } from "./insert-debug";
import type { FolderFile } from "./gallery-fill";

export interface GalleryInsertResult {
	/** the note file really contains every requested embed */
	ok: boolean;
	inserted: number;
	/** how many of them were already in the note */
	present: number;
}

interface EmbedItem {
	embed: string;
	/** full vault path, also the string the note is searched for */
	path: string;
}

interface AttemptContext {
	/** written to the debug note; a fill attempt has no single shot */
	shot: {
		finalPath: string;
		rawPath: string;
		noteTitle: string;
		folder: string;
	};
}

/**
 * Writes photos into the gallery section of one note.
 *
 * The transform runs against the live content at write time, and the result is
 * verified by reading the note FILE back: a `true` result means the embeds are
 * really stored in the note. The buffer of an editor is not evidence — it once
 * reported 719 characters while the file stayed at 640, so the gallery looked
 * empty after a "successful" insertion.
 *
 * No user-facing message is shown here on purpose: the caller already knows the
 * file was saved and reports the outcome in one place.
 */
async function insertEmbeds(
	app: App,
	items: EmbedItem[],
	settings: CollectionCameraSettings,
	lang: Lang,
	preferredFile: TFile | null,
	context: AttemptContext,
): Promise<GalleryInsertResult> {
	const collector = createTrace();
	const trace = collector.add;
	const heading = resolveGalleryHeading(settings, lang);

	let plan: DebugPlanInfo | null = null;
	let before = "";
	let expected: string | null = null;
	let bufferAfter: string | null = null;
	let fileAfter = "";
	let result: GalleryInsertResult = { ok: false, inserted: 0, present: 0 };

	const usable = items.filter((item) => item.embed && item.embed.trim());
	const path = usable.length ? usable[0].path : "";

	trace("requested", usable.length + " photo(s):\n" + usable.map((item) => item.path).join("\n"));
	trace("gallery heading", "resolved " + JSON.stringify(heading) + ", language " + lang);

	const target = await resolveInsertTarget(app, preferredFile, trace);

	if (!target) {
		trace("outcome", "no note to write into");
	} else if (!usable.length) {
		trace("outcome", "no usable embed — nothing to insert");
	} else {
		trace("target file", target.file.path + " (insertion through the " + target.kind + ")");

		const changed = await target.applyTransform((current) => {
			before = current;
			const lines = current.split("\n");

			const fresh = usable.filter((item) => !current.includes(item.path));
			if (!fresh.length) {
				trace("transform", "every requested photo is already in the note, nothing to insert");
				return null;
			}

			const section = findSection(lines, heading);
			trace(
				"gallery section",
				section
					? "heading found on line " + section.start + ", the section ends on line " + section.end
					: "no heading in the note matches " + JSON.stringify(heading),
			);

			const decision = planGalleryInsertion(
				lines,
				heading,
				fresh.map((item) => item.embed),
			);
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

			const next = applyGalleryPlan(lines, decision.plan).join("\n");
			expected = next;
			trace("expected text", next.length + " chars, " + (next.length - current.length) + " more than the note");
			return next;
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

		const inserted = usable.filter((item) => fileAfter.includes(item.path)).length;
		const present = before ? usable.filter((item) => before.includes(item.path)).length : 0;
		result = {
			ok: inserted === usable.length,
			inserted: Math.max(0, inserted - present),
			present,
		};

		trace(
			"verify",
			okText(inserted, usable.length) +
				" — the note file holds " +
				fileAfter.length +
				" chars, the buffer " +
				(bufferAfter === null ? "?" : bufferAfter.length),
		);
		trace("outcome", result.ok ? "inserted" : "not inserted");
	}

	// the note is a debugging aid and is off by default, see writeInsertDebug
	if (settings.writeInsertDebug) {
		await writeDebugNote(
			app,
			buildDebugReport({
				version: pluginVersion(app),
				at: new Date().toISOString(),
				outcome: result.ok ? "inserted" : "not inserted",
				persisted: result.ok,
				shot: context.shot,
				embed: usable.map((item) => item.embed).join("\n") || path,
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
	}

	return result;
}

function okText(inserted: number, total: number): string {
	return inserted === total
		? "the note file contains all " + total + " photo(s)"
		: "the note file contains " + inserted + " of " + total + " photo(s)";
}

/**
 * Writes a single freshly captured photo straight into the gallery section.
 * Returns true only when the note file really contains the embed.
 */
export async function insertIntoGallery(
	app: App,
	shot: Shot,
	settings: CollectionCameraSettings,
	lang: Lang,
	preferredFile: TFile | null = null,
): Promise<boolean> {
	const embed = buildEmbed(shot.finalPath, settings);
	const result = await insertEmbeds(
		app,
		[{ embed, path: shot.finalPath }],
		settings,
		lang,
		preferredFile,
		{
			shot: {
				finalPath: shot.finalPath,
				rawPath: shot.rawPath,
				noteTitle: shot.noteTitle,
				folder: shot.folder,
			},
		},
	);
	return result.ok;
}

/**
 * Adds photos that already exist in the captures folder but are missing from the
 * note, in index order. Used by the "fill the gallery from the folder" command
 * after a failed insertion, so a shoot does not have to be repeated.
 */
export async function insertFilesIntoGallery(
	app: App,
	files: FolderFile[],
	settings: CollectionCameraSettings,
	lang: Lang,
	preferredFile: TFile | null = null,
): Promise<GalleryInsertResult> {
	const items: EmbedItem[] = files.map((file) => ({
		embed: buildEmbed(file.path, settings),
		path: file.path,
	}));

	const folder = files.length ? files[0].path.split("/").slice(0, -1).join("/") : "";

	return insertEmbeds(app, items, settings, lang, preferredFile, {
		shot: {
			finalPath: files.map((file) => file.path).join("\n"),
			rawPath: "",
			noteTitle: preferredFile ? preferredFile.basename : "",
			folder,
		},
	});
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
