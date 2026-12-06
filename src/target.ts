import { App, MarkdownView, TFile } from "obsidian";
import { applyPlan, InsertPlan } from "./insert-plan";

/**
 * Where an insertion should land, and how to apply it.
 *
 * The reason this exists: clicking a button inside the side panel moves focus
 * away from the editor, so `getActiveViewOfType(MarkdownView)` returns null and
 * insertion failed with "open a note first" even though the note was open
 * next door.
 */
export interface InsertTarget {
	file: TFile;
	/** "editor" keeps the cursor and undo history, "file" works without a view */
	kind: "editor" | "file";
	read(): Promise<string>;
	/**
	 * Applies the plan and reports whether anything actually changed.
	 *
	 * An editor can accept `replaceRange` and still change nothing, for example a
	 * detached or read-only view, and an append into an empty callout can produce
	 * an empty payload. Both cases used to end with a success notice while the note
	 * stayed untouched, so the result is now verified.
	 */
	apply(plan: InsertPlan): Promise<boolean>;
}

function markdownViews(app: App): MarkdownView[] {
	return app.workspace
		.getLeavesOfType("markdown")
		.map((leaf) => leaf.view)
		.filter((view): view is MarkdownView => view instanceof MarkdownView);
}

/**
 * Finds the view to edit, in order of reliability:
 *
 * 1. the genuinely active markdown view
 * 2. `workspace.activeEditor`, which Obsidian keeps pointing at the last editor
 *    even while focus sits in a side panel
 * 3. the open leaf of the note the caller remembered as last active
 * 4. the open leaf of whatever file the workspace considers active
 */
export function findMarkdownView(app: App, preferred: TFile | null): MarkdownView | null {
	const direct = app.workspace.getActiveViewOfType(MarkdownView);
	if (direct && direct.file) return direct;

	const activeEditor = (app.workspace as any).activeEditor;
	const activeEditorFile = activeEditor?.file instanceof TFile ? (activeEditor.file as TFile) : null;
	if (activeEditorFile) {
		const match = markdownViews(app).find((view) => view.file?.path === activeEditorFile.path);
		if (match) return match;
	}

	if (preferred) {
		const match = markdownViews(app).find((view) => view.file?.path === preferred.path);
		if (match) return match;
	}

	const activeFile = app.workspace.getActiveFile();
	if (activeFile) {
		const match = markdownViews(app).find((view) => view.file?.path === activeFile.path);
		if (match) return match;
	}

	return null;
}

/** writes through the vault, used when no editor is available or the editor failed */
async function writeThroughVault(app: App, file: TFile, next: string): Promise<boolean> {
	const vault = app.vault as any;
	try {
		if (typeof vault.process === "function") {
			await vault.process(file, () => next);
		} else {
			await app.vault.modify(file, next);
		}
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
			apply: async (plan: InsertPlan) => {
				if (!plan.text) return false;

				const before = editor.getValue();
				try {
					// replaceRange, not setValue: keeps the cursor and the undo history
					editor.replaceRange(plan.text, { line: plan.line, ch: plan.ch });
				} catch (e) {
					console.warn("[camera-360link] editor edit failed, falling back to the vault", e);
					return writeThroughVault(app, file, applyPlan(before.split("\n"), plan).join("\n"));
				}

				if (editor.getValue() !== before) return true;

				// the editor accepted the call but nothing changed, which happens for a
				// detached or read-only view: write the file directly instead
				console.warn("[camera-360link] editor did not change, writing through the vault");
				return writeThroughVault(app, file, applyPlan(before.split("\n"), plan).join("\n"));
			},
		};
	}

	const file = preferred ?? app.workspace.getActiveFile();
	if (!file) return null;

	let cached: string | null = null;
	return {
		file,
		kind: "file",
		read: async () => {
			cached = await app.vault.read(file);
			return cached;
		},
		apply: async (plan: InsertPlan) => {
			if (!plan.text) return false;
			const source = cached ?? (await app.vault.read(file));
			const next = applyPlan(source.split("\n"), plan).join("\n");
			if (next === source) return false;
			return writeThroughVault(app, file, next);
		},
	};
}
