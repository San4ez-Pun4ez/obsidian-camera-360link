import { App, Modal, Notice, Setting, TFile } from "obsidian";
import type Camera360LinkPlugin from "../main";
import { CollectionCameraSettings } from "../settings";
import { getStorageProvider } from "../storage-provider";
import { rawFolder } from "../storage";
import { resolveInsertTarget } from "../target";
import { findRawCounterpart, removePhotosFromNote } from "../gallery-remove";

/** class added to the embed container so the button can be positioned over it */
const WRAP_CLASS = "cc-photo";
const BUTTON_CLASS = "cc-photo-remove";
const CHECK_CLASS = "cc-photo-check";
const PATH_ATTR = "data-cc-path";

/**
 * What confirming the dialog does with the file on disk.
 *
 * - `note` — the embed leaves the note, the file and its raw original stay
 * - `disk` — the embed leaves the note, and both files go to the trash
 *
 * The distinction matters because a photo can be wrong for a note while still
 * being worth keeping: a second angle that belongs in another note, or a frame to
 * re-render later from the raw original.
 */
export type DeleteMode = "note" | "disk";

interface GallerySelectionState {
	/** true while the user is picking photos instead of clicking one */
	active: boolean;
	selected: Set<string>;
}

/**
 * Selection lives outside the DOM because a markdown post processor is re-run
 * whenever the note re-renders, which would otherwise drop the selection on every
 * edit. It is keyed by note path, and `active` is per note as well: switching to
 * another note must not leave a delete panel floating over its gallery.
 */
const SELECTION = new Map<string, GallerySelectionState>();

function selectionState(sourcePath: string): GallerySelectionState {
	let state = SELECTION.get(sourcePath);
	if (!state) {
		state = { active: false, selected: new Set<string>() };
		SELECTION.set(sourcePath, state);
	}
	return state;
}

function clearSelection(sourcePath: string): void {
	const state = SELECTION.get(sourcePath);
	if (!state) return;
	state.active = false;
	state.selected.clear();
}

/**
 * Recovers the vault path of an embedded image.
 *
 * Two shapes have to be handled, because the plugin supports both link styles:
 *
 * - `![[Camera Captures/Note №1.jpg|400]]` renders a `.internal-embed` span whose
 *   `src` attribute holds the link without the brackets and the width
 * - `![name](Camera Captures/Note №1.jpg)` renders a plain `<img>` whose `src` is
 *   an `app://` URL with the path percent-encoded
 *
 * Anything that looks like a remote URL is rejected: there is no vault file to
 * trash behind it.
 */
export function extractEmbedPath(embed: HTMLElement | null, img: HTMLImageElement): string | null {
	const raw = (embed?.getAttribute("src") ?? "").trim();
	if (raw && !/^[a-z]+:\/\//i.test(raw)) return stripLinkExtras(raw);

	const src = (img.getAttribute("src") ?? "").trim();
	if (!src) return null;
	if (/^https?:\/\//i.test(src) || src.startsWith("data:")) return null;

	const withoutApp = src.replace(/^app:\/\/[^/]+\//i, "");
	try {
		return stripLinkExtras(decodeURIComponent(withoutApp));
	} catch (e) {
		return stripLinkExtras(withoutApp);
	}
}

/** drops a heading or block reference and the `|width` part of a wikilink */
function stripLinkExtras(link: string): string {
	const withoutWidth = link.split("|")[0];
	return withoutLinkAnchor(withoutWidth);
}

function withoutLinkAnchor(link: string): string {
	const url = (link ?? "").trim();
	for (const marker of ["#", "^"]) {
		const at = url.indexOf(marker);
		if (at >= 0) return url.slice(0, at).trim();
	}
	return url;
}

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
		 * cannot drift from the rest of the plugin and the review has nothing to
		 * flag about raw heading markup.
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

/** every photo of a gallery, with the wrapper the buttons are attached to */
function collectPhotos(container: HTMLElement): Array<{ path: string; host: HTMLElement }> {
	const found: Array<{ path: string; host: HTMLElement }> = [];
	for (const img of Array.from(container.querySelectorAll("img"))) {
		const embed = img.closest<HTMLElement>(".internal-embed, .image-embed");
		const host = embed ?? img.parentElement;
		if (!host) continue;
		const path = host.getAttribute(PATH_ATTR);
		if (!path) continue;
		found.push({ path, host });
	}
	return found;
}

/**
 * Mirrors the selection state onto the DOM: classes, labels and panel visibility.
 *
 * Visibility goes through `setCssStyles()`, which is the documented way to change
 * a style that only exists at runtime. Assigning the style field directly is what
 * `obsidianmd/no-static-styles-assignment` rejects.
 */
function syncGalleryUi(container: HTMLElement, plugin: Camera360LinkPlugin, sourcePath: string): void {
	const state = selectionState(sourcePath);
	const t = (key: string, vars?: Record<string, string | number>) => plugin.t(key, vars);

	if (state.active) container.addClass("cc-selecting");
	else container.removeClass("cc-selecting");

	for (const { path, host } of collectPhotos(container)) {
		const selected = state.selected.has(path);
		if (selected) host.addClass("is-selected");
		else host.removeClass("is-selected");

		const check = host.querySelector<HTMLElement>("." + CHECK_CLASS);
		if (check) {
			check.setText(selected ? "✓" : "");
			check.setAttr("aria-pressed", selected ? "true" : "false");
		}
	}

	const toolbar = container.querySelector<HTMLElement>(".cc-gallery-toolbar");
	if (toolbar) {
		const toggle = toolbar.querySelector<HTMLButtonElement>(".cc-gallery-select-toggle");
		if (toggle) {
			toggle.setText(state.active ? t("panel.selectPhotosDone") : t("panel.selectPhotos"));
			if (state.active) toggle.addClass("is-active");
			else toggle.removeClass("is-active");
		}
	}

	const panel = container.querySelector<HTMLElement>(".cc-gallery-selection");
	if (panel) {
		const count = state.selected.size;
		panel.setCssStyles({ display: state.active && count > 0 ? "flex" : "none" });
		const label = panel.querySelector<HTMLElement>(".cc-gallery-selection-count");
		if (label) label.setText(t("panel.selectedCount", { count }));
		const del = panel.querySelector<HTMLButtonElement>(".cc-gallery-selection-delete");
		if (del) del.setText(t("panel.deleteSelected", { count }));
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
 * Decorates every photo inside a gallery callout with a selection checkbox and a
 * remove button, and adds the two controls of the gallery itself:
 *
 * - a "Select photos" toggle in the corner, which reveals the checkboxes
 * - a compact action bar with *Delete selected (N)* and *Clear selection*
 *
 * The buttons and the panel appear on hover or after a selection, so a note in
 * reading view stays a clean grid of photographs. The decoration is idempotent: a
 * re-render must not stack two buttons on one image.
 */
export function decorateGalleryPhotos(el: HTMLElement, plugin: Camera360LinkPlugin, sourcePath: string): void {
	const containers: HTMLElement[] = [];
	if (el.matches('.callout[data-callout="cc-gallery"]')) containers.push(el);
	for (const found of Array.from(el.querySelectorAll<HTMLElement>('.callout[data-callout="cc-gallery"]'))) {
		containers.push(found);
	}

	for (const container of containers) {
		for (const img of Array.from(container.querySelectorAll("img"))) {
			const embed = img.closest<HTMLElement>(".internal-embed, .image-embed");
			const host = embed ?? img.parentElement;
			if (!host) continue;

			const path = extractEmbedPath(embed, img);
			if (!path) continue;

			host.addClass(WRAP_CLASS);
			host.setAttr(PATH_ATTR, path);

			if (!host.querySelector("." + CHECK_CLASS)) {
				const check = host.createEl("button", {
					cls: CHECK_CLASS,
					attr: {
						"aria-label": plugin.t("panel.selectPhoto"),
						title: plugin.t("panel.selectPhoto"),
						"aria-pressed": "false",
					},
				});
				check.addEventListener("click", (evt: MouseEvent) => {
					evt.preventDefault();
					evt.stopPropagation();
					togglePhoto(container, plugin, sourcePath, path);
				});
			}

			if (!host.querySelector("." + BUTTON_CLASS)) {
				const remove = host.createEl("button", {
					cls: BUTTON_CLASS,
					text: "×",
					attr: {
						"aria-label": plugin.t("panel.deletePhoto"),
						title: plugin.t("panel.deletePhoto"),
					},
				});
				remove.addEventListener("click", (evt: MouseEvent) => {
					evt.preventDefault();
					evt.stopPropagation();
					requestDelete(plugin, plugin.settings, [path], sourcePath);
				});
			}

			// clicking the photo itself selects it while the selection mode is on
			if (!host.hasAttribute("data-cc-wired")) {
				host.setAttr("data-cc-wired", "1");
				host.addEventListener("click", (evt: MouseEvent) => {
					const current = selectionState(sourcePath);
					if (!current.active) return;
					evt.preventDefault();
					evt.stopPropagation();
					togglePhoto(container, plugin, sourcePath, path);
				});
			}
		}

		renderToolbar(container, plugin, sourcePath);
		renderSelectionPanel(container, plugin, sourcePath);
		syncGalleryUi(container, plugin, sourcePath);
	}
}

function togglePhoto(
	container: HTMLElement,
	plugin: Camera360LinkPlugin,
	sourcePath: string,
	path: string,
): void {
	const state = selectionState(sourcePath);
	state.active = true;
	if (state.selected.has(path)) state.selected.delete(path);
	else state.selected.add(path);
	syncGalleryUi(container, plugin, sourcePath);
}

function renderToolbar(container: HTMLElement, plugin: Camera360LinkPlugin, sourcePath: string): void {
	if (container.querySelector(".cc-gallery-toolbar")) return;

	const toolbar = container.createDiv({ cls: "cc-gallery-toolbar" });
	const toggle = toolbar.createEl("button", {
		cls: "cc-gallery-select-toggle",
		text: plugin.t("panel.selectPhotos"),
		attr: { title: plugin.t("panel.selectPhotosTooltip") },
	});

	toggle.addEventListener("click", (evt: MouseEvent) => {
		evt.preventDefault();
		evt.stopPropagation();
		const state = selectionState(sourcePath);
		state.active = !state.active;
		if (!state.active) state.selected.clear();
		syncGalleryUi(container, plugin, sourcePath);
	});
}

function renderSelectionPanel(container: HTMLElement, plugin: Camera360LinkPlugin, sourcePath: string): void {
	if (container.querySelector(".cc-gallery-selection")) return;

	// the bar is hidden by styles.css until a photo is selected
	const panel = container.createDiv({ cls: "cc-gallery-selection" });

	panel.createSpan({ cls: "cc-gallery-selection-count", text: plugin.t("panel.selectedCount", { count: 0 }) });

	const del = panel.createEl("button", {
		cls: "cc-gallery-selection-delete mod-warning",
		text: plugin.t("panel.deleteSelected", { count: 0 }),
	});
	del.addEventListener("click", (evt: MouseEvent) => {
		evt.preventDefault();
		evt.stopPropagation();
		const state = selectionState(sourcePath);
		requestDelete(plugin, plugin.settings, Array.from(state.selected), sourcePath);
	});

	const clear = panel.createEl("button", {
		cls: "cc-gallery-selection-clear",
		text: plugin.t("panel.clearSelection"),
	});
	clear.addEventListener("click", (evt: MouseEvent) => {
		evt.preventDefault();
		evt.stopPropagation();
		const state = selectionState(sourcePath);
		state.selected.clear();
		state.active = false;
		syncGalleryUi(container, plugin, sourcePath);
	});
}

/**
 * Removes the embeds from the note, then optionally the files.
 *
 * The order matters: trashing the files while the link survives would leave a
 * broken embed behind, and a broken embed is much harder to notice than a photo
 * that is still in the gallery. So a markup removal that changes nothing aborts
 * the whole operation, whatever the mode.
 *
 * Deletion goes through `fileManager.trashFile()`, the public API for this, which
 * also honours the user's "deleted files" preference.
 *
 * `mode: "note"` is the safe default of a batch: a wrong selection of twenty
 * photos costs one undo of the note, not twenty files.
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
	const rawFiles = getStorageProvider(app).listFiles(rawFolder(settings, preferred));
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
