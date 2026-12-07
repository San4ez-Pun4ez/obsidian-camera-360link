import { App, Modal, Notice, setIcon, Setting, TFile } from "obsidian";
import type Camera360LinkPlugin from "../main";
import { CollectionCameraSettings } from "../settings";
import { getStorageProvider } from "../storage-provider";
import { rawFolder } from "../storage";
import { resolveInsertTarget } from "../target";
import { findRawCounterpart, removePhotosFromNote } from "../gallery-remove";
import {
	clearSelection,
	decorateGalleryPhotos as renderGallery,
	extractEmbedPath,
} from "./gallery-render";

export { extractEmbedPath } from "./gallery-render";

/**
 * What confirming the dialog does with the file on disk.
 *
 * - `note` — the embed leaves the note, the file and its raw original stay
 * - `disk` — the embed leaves the note, and both files go to the trash
 *
 * The distinction matters because a photo can be wrong for a note while still being
 * worth keeping: a second angle that belongs in another note, or a frame to
 * re-render later from the raw original.
 */
export type DeleteMode = "note" | "disk";

/** confirmation dialog that asks *how* to delete, not only whether to */
class DeleteGalleryModal extends Modal {
	private t: (key: string, vars?: Record<string, string | number>) => string;
	private paths: string[];
	private onChoose: (mode: DeleteMode) => void;

	constructor(
		app: App,
		t: (key: string, vars?: Record<string, string | number>) => string,
		paths: string[],
		onChoose: (mode: DeleteMode) => void,
	) {
		super(app);
		this.t = t;
		this.paths = paths;
		this.onChoose = onChoose;
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();

		/*
		 * The dialog title is a heading, and headings go through
		 * `Setting.setHeading()`: the same call as the settings tab, so the title
		 * cannot drift from the rest of the plugin and the review has nothing to flag
		 * about raw heading markup.
		 */
		const single = this.paths.length === 1;
		new Setting(contentEl)
			.setName(
				single
					? this.t("modal.deletePhotoTitle")
					: this.t("modal.deletePhotosTitle", { count: this.paths.length }),
			)
			.setHeading();

		contentEl.createEl("p", { text: this.t("modal.deleteModeHint") });

		if (single) {
			contentEl.createEl("p", { cls: "cc-modal-filename", text: this.paths[0] });
		} else {
			const list = contentEl.createEl("ul", { cls: "cc-modal-files" });
			for (const path of this.paths) {
				list.createEl("li", { text: path.split("/").pop() ?? path });
			}
		}

		const row = contentEl.createDiv({ cls: "cc-modal-actions" });

		const cancel = row.createEl("button", { text: this.t("modal.cancel") });
		cancel.addEventListener("click", () => this.close());

		const noteOnly = row.createEl("button", {
			text: this.t("modal.removeFromNote"),
			attr: { title: this.t("modal.removeFromNoteTooltip") },
		});
		noteOnly.addEventListener("click", () => {
			this.close();
			this.onChoose("note");
		});

		const withDisk = row.createEl("button", {
			text: this.t("modal.removeFromNoteAndDisk"),
			cls: "mod-warning",
			attr: { title: this.t("modal.removeFromNoteAndDiskTooltip") },
		});
		withDisk.addEventListener("click", () => {
			this.close();
			this.onChoose("disk");
		});
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

/** asks for a mode, then removes the embeds and optionally the files */
function requestDelete(
	plugin: Camera360LinkPlugin,
	settings: CollectionCameraSettings,
	paths: string[],
	sourcePath: string,
): void {
	if (!paths.length) return;
	new DeleteGalleryModal(plugin.app, (key, vars) => plugin.t(key, vars), paths, (mode) => {
		void deleteGalleryPhotos(plugin, settings, paths, sourcePath, mode);
	}).open();
}

/**
 * Entry point for the markdown post processor.
 *
 * The DOM work lives in `./gallery-render`, which knows nothing about Obsidian: it
 * receives `setIcon`, the translator and a delete callback. That split is what makes
 * the layout — one card and one button per photo, a toolbar that cannot cover a
 * photograph — testable in JSDOM instead of only on a live note.
 */
export function decorateGalleryPhotos(el: HTMLElement, plugin: Camera360LinkPlugin, sourcePath: string): void {
	renderGallery(el, sourcePath, {
		setIcon,
		t: (key, vars) => plugin.t(key, vars),
		onDelete: (paths) => requestDelete(plugin, plugin.settings, paths, sourcePath),
	});
}

/**
 * Removes the embeds from the note, then optionally the files.
 *
 * The order matters: trashing the files while the link survives would leave a broken
 * embed behind, and a broken embed is much harder to notice than a photo that is
 * still in the gallery. So a markup removal that changes nothing aborts the whole
 * operation, whatever the mode.
 *
 * The removal itself goes through `removePhotosFromNote`, which drops every
 * mentioned line in one pass and then tidies the callout separators once: no
 * doubled `>`, no separator hanging under the header, no `>` left at the end.
 *
 * Deletion goes through `fileManager.trashFile()`, the public API for this, which
 * also honours the user's "deleted files" preference.
 *
 * `mode: "note"` is the safe default of a batch: a wrong selection of twenty photos
 * costs one undo of the note, not twenty files.
 */
export async function deleteGalleryPhotos(
	plugin: Camera360LinkPlugin,
	settings: CollectionCameraSettings,
	paths: string[],
	sourcePath: string,
	mode: DeleteMode,
): Promise<boolean> {
	const app = plugin.app;
	const unique = Array.from(new Set((paths ?? []).filter((path) => (path ?? "").trim().length > 0)));
	if (!unique.length) return false;

	const notePath = sourcePath || (app.workspace.getActiveFile()?.path ?? "");
	const noteFile = notePath ? app.vault.getAbstractFileByPath(notePath) : null;
	const preferred = noteFile instanceof TFile ? noteFile : app.workspace.getActiveFile();

	const target = await resolveInsertTarget(app, preferred);
	if (!target) {
		new Notice(plugin.t("notice.noActiveNote"));
		return false;
	}

	const changed = await target.applyTransform((current) => {
		const result = removePhotosFromNote(current, unique);
		return result ? result.text : null;
	});

	if (!changed) {
		new Notice(plugin.t("notice.removeFailed", { path: unique[0] }));
		return false;
	}

	clearSelection(sourcePath);

	if (mode === "note") {
		new Notice(plugin.t("notice.removedFromNote", { count: unique.length }));
		return true;
	}

	// raw copies keep the camera's own extension, so they are matched by name
	const rawFiles = getStorageProvider(app, settings).listFiles(rawFolder(settings, preferred));
	let trashed = 0;
	let rawTrashed = 0;
	let failed = "";

	for (const path of unique) {
		const file = app.vault.getAbstractFileByPath(path);
		if (!(file instanceof TFile)) continue;

		const rawFile = findRawCounterpart(rawFiles, file.basename);
		try {
			await app.fileManager.trashFile(file);
			trashed += 1;
		} catch (e) {
			failed = String(e);
			continue;
		}

		if (!rawFile) continue;
		const raw = app.vault.getAbstractFileByPath(rawFile.path);
		if (!(raw instanceof TFile)) continue;
		try {
			await app.fileManager.trashFile(raw);
			rawTrashed += 1;
		} catch (e) {
			// the processed file is gone already, a leftover raw is not worth failing on
			console.warn("[camera-360link] could not trash the raw file", e);
		}
	}

	if (failed) {
		new Notice(plugin.t("notice.trashFailed", { error: failed }));
		return true;
	}

	new Notice(
		plugin.t("notice.removedFromNoteAndDisk", { count: trashed, raw: rawTrashed }),
	);
	return true;
}
