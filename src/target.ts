import { App, MarkdownView, TFile } from "obsidian";

/**
 * A text transformation. Returns the new full text, or null when nothing should
 * be written. Working on the whole text instead of a pre-computed line range is
 * the whole point: the file can change between reading and writing (autosave,
 * typing, a second view), and stale line numbers then land in the wrong place or
 * silently do nothing.
 */
export type TextTransform = (source: string) => string | null;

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
	applyTransform(transform: TextTransform): Promise<boolean>;
}

export interface Position {
	line: number;
	ch: number;
}

export interface DiffRange {
	from: Position;
	to: Position;
	text: string;
}

function isHighSurrogate(code: number): boolean {
	return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number): boolean {
	return code >= 0xdc00 && code <= 0xdfff;
}

/** converts a character offset into a CodeMirror position */
export function offsetToPos(text: string, offset: number): Position {
	let line = 0;
	let ch = 0;
	const limit = Math.min(offset, text.length);
	for (let i = 0; i < limit; i++) {
		if (text.charCodeAt(i) === 10) {
			line += 1;
			ch = 0;
		} else {
			ch += 1;
		}
	}
	return { line, ch };
}

/**
 * Minimal replacement that turns `before` into `after`: the common prefix and
 * suffix are trimmed away, and only the differing middle is returned.
 *
 * Applying the minimal range instead of rewriting the whole document keeps the
 * cursor and the undo history intact. The surrogate checks matter because the
 * gallery heading contains emoji: cutting a pair in half would corrupt it.
 */
export function diffRange(before: string, after: string): DiffRange {
	if (before === after) {
		const pos = offsetToPos(before, before.length);
		return { from: pos, to: { ...pos }, text: "" };
	}

	const maxPrefix = Math.min(before.length, after.length);
	let prefix = 0;
	while (prefix < maxPrefix && before.charCodeAt(prefix) === after.charCodeAt(prefix)) prefix++;
	// never split a surrogate pair: step back to its start
	while (prefix > 0 && isHighSurrogate(before.charCodeAt(prefix - 1))) prefix--;

	const maxSuffix = Math.min(before.length, after.length) - prefix;
	let suffix = 0;
	while (
		suffix < maxSuffix &&
		before.charCodeAt(before.length - 1 - suffix) === after.charCodeAt(after.length - 1 - suffix)
	) {
		suffix++;
	}
	// the boundary must not land between the halves of a pair either
	while (suffix > 0 && isLowSurrogate(before.charCodeAt(before.length - suffix))) suffix--;

	return {
		from: offsetToPos(before, prefix),
		to: offsetToPos(before, before.length - suffix),
		text: after.slice(prefix, after.length - suffix),
	};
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
 */
export function findMarkdownView(app: App, preferred: TFile | null): MarkdownView | null {
	const views = markdownViews(app);

	if (preferred) {
		const match = views.find((view) => view.file?.path === preferred.path);
		if (match) return match;
	}

	const direct = app.workspace.getActiveViewOfType(MarkdownView);
	if (direct && direct.file) return direct;

	const activeEditor = (app.workspace as any).activeEditor;
	const activeEditorFile = activeEditor?.file instanceof TFile ? (activeEditor.file as TFile) : null;
	if (activeEditorFile) {
		const match = views.find((view) => view.file?.path === activeEditorFile.path);
		if (match) return match;
	}

	const activeFile = app.workspace.getActiveFile();
	if (activeFile) {
		const match = views.find((view) => view.file?.path === activeFile.path);
		if (match) return match;
	}

	return null;
}

async function writeThroughVault(app: App, file: TFile, next: string): Promise<boolean> {
	const vault = app.vault as any;
	try {
		if (typeof vault.process === "function") await vault.process(file, () => next);
		else await app.vault.modify(file, next);
		return true;
	} catch (e) {
		console.error("[camera-360link] vault write failed", e);
		return false;
	}
}

export async function resolveInsertTarget(app: App, preferred: TFile | null): Promise<InsertTarget | null> {
	const view = findMarkdownView(app, preferred);

	if (view && view.file) {
		const file = view.file;
		const editor = view.editor;
		return {
			file,
			kind: "editor",
			read: async () => editor.getValue(),
			applyTransform: async (transform: TextTransform) => {
				const before = editor.getValue();
				const next = transform(before);
				if (next === null || next === before) return false;

				try {
					const range = diffRange(before, next);
					editor.replaceRange(range.text, range.from, range.to);
				} catch (e) {
					console.warn("[camera-360link] editor replacement failed", e);
				}

				if (editor.getValue() === next) return true;

				/*
				 * The editor accepted the call but its content did not change. That
				 * happens for a leaf in preview mode or a detached view. Writing the
				 * file alone is not enough: the editor keeps its stale buffer and can
				 * save it over the file later, which is exactly how an insertion used
				 * to report success while the note stayed untouched. So the editor is
				 * forced to the same text as well, and only both together count.
				 */
				console.warn("[camera-360link] editor did not change, writing the file and syncing the view");
				const written = await writeThroughVault(app, file, next);
				try {
					editor.setValue(next);
				} catch (e) {
					console.warn("[camera-360link] could not sync the editor buffer", e);
				}
				return written && editor.getValue() === next;
			},
		};
	}

	const file = preferred ?? app.workspace.getActiveFile();
	if (!file) return null;

	return {
		file,
		kind: "file",
		read: async () => app.vault.read(file),
		applyTransform: async (transform: TextTransform) => {
			const before = await app.vault.read(file);
			const next = transform(before);
			if (next === null || next === before) return false;
			return writeThroughVault(app, file, next);
		},
	};
}
