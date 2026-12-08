import { App, MarkdownView, TFile } from "obsidian";
import {
	appendTemplate,
	buildTemplateMarkup,
	missingTemplateParts,
	templateAtCursor,
} from "./note-template";
import { findMarkdownView } from "./target";

/**
 * What happened to the note.
 *
 * - `inserted` — the note gained the missing half of the layout
 * - `duplicate` — it already had both halves, nothing was written
 * - `no-note` — there is no note to write into
 * - `failed` — the write threw
 */
export type TemplateInsertStatus = "inserted" | "duplicate" | "no-note" | "failed";

/** which path wrote the note, reported so a failure can name it */
export type TemplateInsertVia = "editor" | "file" | "none";

export interface TemplateInsertResult {
	status: TemplateInsertStatus;
	via: TemplateInsertVia;
	/** the failure text, present only when the status is "failed" */
	error?: string;
}

/**
 * Whether a markdown view still owns a live editor.
 *
 * A leaf in reading view has none: `replaceSelection` would write into a text
 * object that Obsidian never flushes, so the change would look applied and never
 * reach the file. Such a leaf is written through the vault instead. `getMode()` is
 * called through the view and never stored, and the call is guarded because a leaf
 * restored from a layout can hold a lighter view that does not answer it.
 */
function hasLiveEditor(view: MarkdownView): boolean {
	try {
		return view.getMode() !== "preview";
	} catch {
		return false;
	}
}

/**
 * Writes the note template — the action block and an empty gallery section — into
 * the note the user is working in.
 *
 * The target comes from `findMarkdownView`, which is the same fallback chain the
 * photo insertion uses: pressing a button in the side panel moves focus out of the
 * editor, so `getActiveViewOfType(MarkdownView)` alone would answer `null` on
 * almost every real click. With a live editor the markup goes to the cursor through
 * `replaceSelection`, so the cursor position and the undo history survive; without
 * one the note file is rewritten directly.
 *
 * ## No duplicates
 *
 * The note is read **before** anything is written, and only the halves it is
 * missing are produced. A note that already has `> [!cc-gallery]` receives just the
 * button block, a note that already has the block receives just the heading and the
 * callout, and a note that has both is left alone with a `duplicate` result — a
 * second callout would never receive a photo, because the first one wins.
 *
 * No message is shown here: the caller owns the language and reports the outcome in
 * one place.
 */
export async function insertNoteTemplate(
	app: App,
	heading: string,
	preferred: TFile | null,
): Promise<TemplateInsertResult> {
	const view = findMarkdownView(app, preferred);
	const file = view?.file ?? preferred ?? app.workspace.getActiveFile();
	if (!file) return { status: "no-note", via: "none" };

	const editor = view && view.file && hasLiveEditor(view) ? view.editor : null;
	const via: TemplateInsertVia = editor ? "editor" : "file";

	let current = "";
	try {
		current = editor ? editor.getValue() : await app.vault.read(file);
	} catch (e) {
		console.warn("[camera-360link] could not read the note before inserting the template", e);
		return { status: "failed", via, error: String(e) };
	}

	const missing = missingTemplateParts(current);
	if (!missing.actions && !missing.gallery) return { status: "duplicate", via };

	const markup = buildTemplateMarkup(heading, missing);

	if (editor) {
		try {
			// the text before the cursor is read as a range, so no coordinate maths is
			// needed and the offset matches the offsets of getValue()
			const before = editor.getRange({ line: 0, ch: 0 }, editor.getCursor());
			editor.replaceSelection(templateAtCursor(current, before.length, markup));
			return { status: "inserted", via: "editor" };
		} catch (e) {
			console.warn("[camera-360link] could not insert the template into the editor", e);
			return { status: "failed", via: "editor", error: String(e) };
		}
	}

	try {
		await app.vault.process(file, (data) => appendTemplate(data, markup));
		return { status: "inserted", via: "file" };
	} catch (e) {
		console.warn("[camera-360link] could not append the template to the note", e);
		return { status: "failed", via: "file", error: String(e) };
	}
}
