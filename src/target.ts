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

/**
 * How long an editor change is given to reach the file before the plugin writes
 * the file itself. Obsidian saves on a debounce, so an immediate read is usually
 * stale by a few hundred milliseconds; waiting a moment avoids a redundant write
 * in the normal case without ever accepting a buffer-only change.
 */
const PERSIST_TIMEOUT_MS = 1200;
const PERSIST_STEP_MS = 150;

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export interface InsertTarget {
	file: TFile;
	/** "editor" keeps the cursor and undo history, "file" works without a view */
	kind: "editor" | "file";
	/** current content: the editor buffer when a live editor is attached */
	read(): Promise<string>;
	/**
	 * Content stored in the note file itself, never the editor buffer.
	 *
	 * This distinction is the whole reason the insertion used to "succeed" while
	 * the note stayed empty: a buffer can accept a change that the file never
	 * receives, so only this reading proves an insertion happened.
	 */
	readPersisted(): Promise<string>;
	/**
	 * Runs the transform against the live content and reports whether the note
	 * really changed. A `true` result means the note file contains the insertion,
	 * verified by reading it back, not merely by asking the editor.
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
 * The mode of a markdown view.
 *
 * `getMode()` is declared on `MarkdownView`, but a leaf restored from a layout can
 * hold a view whose class is a lighter variant, so the call is guarded instead of
 * being reached through `any`.
 */
function viewMode(view: MarkdownView): string {
	const getMode: (() => string) | undefined = view.getMode;
	if (typeof getMode !== "function") return "unknown";
	try {
		const mode = getMode.call(view);
		return typeof mode === "string" ? mode : "unknown";
	} catch {
		return "unknown";
	}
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

	/*
	 * `workspace.activeEditor` is public API and keeps pointing at the last editor
	 * even while focus sits in a side panel. It is typed as `MarkdownFileInfo`, so
	 * `file` is a `TFile | null` and needs no cast and no `instanceof` dance.
	 */
	const activeEditorFile = app.workspace.activeEditor?.file ?? null;
	if (activeEditorFile instanceof TFile) {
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
	try {
		// `vault.process` is public API, so the guard is a runtime courtesy for
		// older builds rather than a way around the type system
		if (typeof app.vault.process === "function") {
			await app.vault.process(file, () => next);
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

/**
 * Waits for the editor change to land in the file. Obsidian saves on a debounce,
 * so the first read is normally stale; polling avoids writing a file that is
 * about to be saved anyway, while still refusing to accept a buffer-only change.
 */
async function waitForFile(
	app: App,
	file: TFile,
	expected: string,
	trace: TraceFn = silent,
): Promise<{ ok: boolean; content: string }> {
	const deadline = Date.now() + PERSIST_TIMEOUT_MS;
	let content = "";

	for (;;) {
		try {
			content = await app.vault.read(file);
		} catch (e) {
			trace("file read", "FAILED: " + String(e));
			return { ok: false, content: "" };
		}
		if (content === expected) {
			trace("file verified", "the note on disk contains the expected text");
			return { ok: true, content };
		}
		if (Date.now() >= deadline) break;
		await sleep(PERSIST_STEP_MS);
	}

	trace(
		"file did not change",
		"the file still holds " +
			content.length +
			" chars, the editor wanted " +
			expected.length +
			" — the change never left the buffer",
	);
	return { ok: false, content };
}

export async function resolveInsertTarget(
	app: App,
	preferred: TFile | null,
	trace: TraceFn = silent,
): Promise<InsertTarget | null> {
	const view = findMarkdownView(app, preferred, trace);
	const mode = view ? viewMode(view) : "none";
	if (view) trace("view mode", mode + (mode === "preview" ? " — reading view, no editor buffer to save" : ""));

	/*
	 * A leaf in reading view has no live editor: `replaceRange` writes into a text
	 * object that Obsidian never flushes, so the buffer appears to change while the
	 * file keeps its old content. That is exactly how an insertion reported success
	 * on a note that stayed empty. Such a leaf is written as a file instead.
	 */
	if (view && view.file && mode !== "preview") {
		const file = view.file;
		const editor = view.editor;
		return {
			file,
			kind: "editor",
			read: async () => editor.getValue(),
			readPersisted: async () => app.vault.read(file),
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

				let bufferOk = false;
				try {
					// a minimal replacement keeps the cursor and the undo history
					editor.replaceRange(range.text, range.from, range.to);
					bufferOk = editor.getValue() === next;
				} catch (e) {
					inner("editor replaceRange", "threw: " + String(e));
					console.warn("[camera-360link] editor replacement failed", e);
				}
				inner(
					"editor buffer",
					bufferOk
						? "holds the expected text, but that is not proof the note was saved"
						: "does not hold the expected text",
				);

				// the buffer is a claim, the file is the evidence
				if (bufferOk) {
					const persisted = await waitForFile(app, file, next, inner);
					if (persisted.ok) return true;
				}

				/*
				 * The buffer took the change and the file never got it. Writing the
				 * file alone would leave the editor holding text that can be saved over
				 * it later, so the buffer is forced to the same text as well, and then
				 * the file is read back: only a file that really contains the insertion
				 * counts as success.
				 */
				inner("vault write required", "the note file has to be written directly");
				const written = await writeThroughVault(app, file, next, inner);

				let synced = bufferOk;
				if (!synced) {
					try {
						editor.setValue(next);
						synced = editor.getValue() === next;
					} catch (e) {
						inner("editor setValue", "threw: " + String(e));
						console.warn("[camera-360link] could not sync the editor buffer", e);
					}
					inner("editor buffer synced", synced ? "yes" : "no — the editor still holds other text");
				}

				const verified = await waitForFile(app, file, next, inner);
				if (!written && !verified.ok) return false;
				return synced && verified.ok;
			},
		};
	}

	const file = view?.file ?? preferred ?? app.workspace.getActiveFile();
	if (!file) {
		trace("target file", "none — no preferred note, no active file, nothing to write into");
		return null;
	}
	trace("target file", file.path + " — written as a file, no editor buffer involved");

	return {
		file,
		kind: "file",
		read: async () => app.vault.read(file),
		readPersisted: async () => app.vault.read(file),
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

			const written = await writeThroughVault(app, file, next, inner);
			if (!written) return false;

			// a write that reports success is still only a claim until it is read back
			const verified = await waitForFile(app, file, next, inner);
			return verified.ok;
		},
	};
}
