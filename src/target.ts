import { App, MarkdownView, TFile } from "obsidian";
import { diffRange } from "./text-diff";
import { TraceFn } from "./insert-debug";

/**
 * A text transformation. Returns the new full text, or null when nothing should
 * be written. Working on the whole text instead of a pre-computed line range is
 * the whole point: the file can change between reading and writing (autosave,
 * typing, a second view), and stale line numbers then land in the wrong place or
 * silently do nothing.
 */
export type TextTransform = (source: string) => string | null;

/** used everywhere a trace is optional, so callers that do not care stay simple */
const silent: TraceFn = () => {};

export interface InsertTarget {
	file: TFile;
	/** "editor" keeps the cursor and undo history, "file" works without a view */
	kind: "editor" | "file";
	/** current content, from the editor when one is attached */
	read(): Promise<string>;
	/**
	 * Runs the transform against the live content and reports whether the text
	 * really changed. A `true` result means the stored note now contains the
	 * insertion, verified by comparing the resulting text.
	 */
	applyTransform(transform: TextTransform, trace?: TraceFn): Promise<boolean>;
}

function markdownViews(app: App): MarkdownView[] {
	return app.workspace
		.getLeavesOfType("markdown")
		.map((leaf) => leaf.view)
		.filter((view): view is MarkdownView => view instanceof MarkdownView);
}

/**
 * Finds the view to edit.
 *
 * A preferred file wins when the caller knows which note it means: the block
 * processor passes the path of the note containing the button, and that must not
 * be overridden by whatever leaf happens to have focus. The remaining fallbacks
 * cover the case where the note is open but focus sits in the side panel.
 *
 * Every branch reports which rule fired, because "no view matched" and "the
 * wrong view matched" look identical from the outside and lead to different
 * fixes.
 */
export function findMarkdownView(
	app: App,
	preferred: TFile | null,
	trace: TraceFn = silent,
): MarkdownView | null {
	const views = markdownViews(app);
	trace(
		"open markdown views",
		views.map((view) => view.file?.path ?? "(leaf without a file)").join("\n") || "(none)",
	);
	if (preferred) trace("preferred note", preferred.path);

	if (preferred) {
		const match = views.find((view) => view.file?.path === preferred.path);
		if (match) {
			trace("view chosen", (match.file?.path ?? "") + " — matched the preferred path");
			return match;
		}
	}

	const direct = app.workspace.getActiveViewOfType(MarkdownView);
	if (direct && direct.file) {
		trace("view chosen", direct.file.path + " — active markdown view");
		return direct;
	}

	const activeEditor = (app.workspace as any).activeEditor;
	const activeEditorFile = activeEditor?.file instanceof TFile ? (activeEditor.file as TFile) : null;
	if (activeEditorFile) {
		const match = views.find((view) => view.file?.path === activeEditorFile.path);
		if (match) {
			trace("view chosen", activeEditorFile.path + " — from workspace.activeEditor");
			return match;
		}
	}

	const activeFile = app.workspace.getActiveFile();
	if (activeFile) {
		const match = views.find((view) => view.file?.path === activeFile.path);
		if (match) {
			trace("view chosen", activeFile.path + " — from the active file");
			return match;
		}
	}

	trace("view chosen", "none — no markdown view matched, the note is written as a file");
	return null;
}

async function writeThroughVault(
	app: App,
	file: TFile,
	next: string,
	trace: TraceFn = silent,
): Promise<boolean> {
	const vault = app.vault as any;
	try {
		if (typeof vault.process === "function") {
			await vault.process(file, () => next);
			trace("vault write", "vault.process wrote " + next.length + " chars into " + file.path);
		} else {
			await app.vault.modify(file, next);
			trace("vault write", "vault.modify wrote " + next.length + " chars into " + file.path);
		}
		return true;
	} catch (e) {
		console.error("[camera-360link] vault write failed", e);
		trace("vault write", "FAILED: " + String(e));
		return false;
	}
}

export async function resolveInsertTarget(
	app: App,
	preferred: TFile | null,
	trace: TraceFn = silent,
): Promise<InsertTarget | null> {
	const view = findMarkdownView(app, preferred, trace);

	if (view && view.file) {
		const file = view.file;
		const editor = view.editor;
		return {
			file,
			kind: "editor",
			read: async () => editor.getValue(),
			applyTransform: async (transform: TextTransform, inner: TraceFn = silent) => {
				const before = editor.getValue();
				inner("read through", "editor.getValue(), " + before.length + " chars");

				const next = transform(before);
				if (next === null) {
					inner("transform", "returned null — nothing to write");
					return false;
				}
				if (next === before) {
					inner("transform", "returned the same text — nothing to write");
					return false;
				}
				inner("transform", "produced " + next.length + " chars");

				const range = diffRange(before, next);
				inner(
					"diff range",
					"from " +
						range.from.line +
						":" +
						range.from.ch +
						" to " +
						range.to.line +
						":" +
						range.to.ch +
						", replacement of " +
						range.text.length +
						" chars",
				);

				try {
					// a minimal replacement keeps the cursor and the undo history
					editor.replaceRange(range.text, range.from, range.to);
				} catch (e) {
					inner("editor replaceRange", "threw: " + String(e));
					console.warn("[camera-360link] editor replacement failed", e);
				}

				if (editor.getValue() === next) {
					inner("editor verified", "the editor content matches the expected text");
					return true;
				}

				/*
				 * The editor accepted the call but its content did not change. That
				 * happens for a leaf in preview mode or a detached view. Writing the
				 * file alone is not enough: the editor keeps its stale buffer and can
				 * save it over the file later, which is exactly how an insertion used
				 * to report success while the note stayed untouched. So the editor is
				 * forced to the same text as well, and only both together count.
				 */
				inner(
					"editor did not change",
					"content stayed at " +
						editor.getValue().length +
						" chars instead of " +
						next.length +
						" — writing the file and syncing the view",
				);
				console.warn("[camera-360link] editor did not change, writing the file and syncing the view");

				const written = await writeThroughVault(app, file, next, inner);
				let synced = false;
				try {
					editor.setValue(next);
					synced = editor.getValue() === next;
				} catch (e) {
					inner("editor setValue", "threw: " + String(e));
					console.warn("[camera-360link] could not sync the editor buffer", e);
				}
				inner("editor buffer synced", synced ? "yes" : "no — the editor still holds other text");
				return written && synced;
			},
		};
	}

	const file = preferred ?? app.workspace.getActiveFile();
	if (!file) {
		trace("target file", "none — no preferred note, no active file, nothing to write into");
		return null;
	}
	trace("target file", file.path + " — written as a file, no view involved");

	return {
		file,
		kind: "file",
		read: async () => app.vault.read(file),
		applyTransform: async (transform: TextTransform, inner: TraceFn = silent) => {
			const before = await app.vault.read(file);
			inner("read through", "vault.read, " + before.length + " chars");

			const next = transform(before);
			if (next === null) {
				inner("transform", "returned null — nothing to write");
				return false;
			}
			if (next === before) {
				inner("transform", "returned the same text — nothing to write");
				return false;
			}
			inner("transform", "produced " + next.length + " chars");

			return writeThroughVault(app, file, next, inner);
		},
	};
}
