import { App, MarkdownView, TFile } from "obsidian";
import { applyPlan, InsertPlan } from "./insert-plan";

/**
 * Where an insertion should land, and how to apply it.
 *
 * The reason this exists: clicking a button inside the side panel moves focus
 * away from the editor, so `getActiveViewOfType(MarkdownView)` returns null and
 * insertion failed with "open a note first" even though the note was open
 * next door. The target is now resolved through several fallbacks, and the last
 * one edits the file directly through the vault, which cannot fail for that
 * reason.
 */
export interface InsertTarget {
	file: TFile;
	/** "editor" keeps the cursor and undo history, "file" works without a view */
	kind: "editor" | "file";
	read(): Promise<string>;
	apply(plan: InsertPlan): Promise<void>;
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
 * 3. the open leaf of the file the caller remembered as last active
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

/**
 * Resolves an insertion target, falling back to a direct file write when no
 * markdown view can be found at all.
 */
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
				// replaceRange, not setValue: keeps the cursor and the undo history
				editor.replaceRange(plan.text, { line: plan.line, ch: plan.ch });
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
			const source = cached ?? (await app.vault.read(file));
			const next = applyPlan(source.split("\n"), plan).join("\n");
			const vault = app.vault as any;
			// process() is atomic and keeps the vault index happy; modify() is the
			// fallback for older API versions
			if (typeof vault.process === "function") await vault.process(file, () => next);
			else await app.vault.modify(file, next);
		},
	};
}
