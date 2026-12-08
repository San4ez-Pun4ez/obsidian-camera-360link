import { App, MarkdownView, TFile } from "obsidian";
import { appendTemplate, templateAtCursor } from "./note-template";
import { findMarkdownView } from "./target";

/** what happened to the note: nothing was written, the note was written, or it failed */
export type TemplateInsertStatus = "inserted" | "no-note" | "failed";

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
 * No message is shown here: the caller owns the language and reports the outcome in
 * one place.
 */
export async function insertNoteTemplate(
	app: App,
	markup: string,
	preferred: TFile | null,
): Promise<TemplateInsertResult> {
	const view = findMarkdownView(app, preferred);
	const file = view?.file ?? preferred ?? app.workspace.getActiveFile();
	if (!file) return { status: "no-note", via: "none" };

	if (view && view.file && hasLiveEditor(view)) {
		try {
			const editor = view.editor;
			const current = editor.getValue();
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
