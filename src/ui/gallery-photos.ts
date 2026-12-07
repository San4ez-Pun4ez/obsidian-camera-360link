import { App, Modal, Notice, setIcon, Setting, TFile } from "obsidian";
import type Camera360LinkPlugin from "../main";
import { CollectionCameraSettings } from "../settings";
import { getStorageProvider } from "../storage-provider";
import { rawFolder } from "../storage";
import { resolveInsertTarget } from "../target";
import { findRawCounterpart, removePhotosFromNote } from "../gallery-remove";
import {
	bulkDeleteControl,
	DELETE_ICON,
	photoCheckSpec,
	photoDeleteControl,
	selectToggleSpec,
	selectionCountLabel,
} from "./gallery-controls";

/** class added to the embed container so the button can be positioned over it */
const WRAP_CLASS = "cc-photo";
const BUTTON_CLASS = "cc-photo-remove";
const CHECK_CLASS = "cc-photo-check";
const PATH_ATTR = "data-cc-path";

/** the selection bar and its parts, named so `syncGalleryUi` can find them */
const PANEL_CLASS = "cc-gallery-selection";
const PANEL_COUNT_CLASS = "cc-gallery-selection-count";
const PANEL_DELETE_CLASS = "cc-gallery-selection-delete";
const PANEL_DELETE_LABEL_CLASS = "cc-gallery-selection-delete-label";
const PANEL_CLEAR_CLASS = "cc-gallery-selection-clear";
const TOOLBAR_CLASS = "cc-gallery-toolbar";
const TOGGLE_CLASS = "cc-gallery-select-toggle";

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
	} catch {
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
 * Mirrors the selection state onto the DOM.
 *
 * The bulk button carries an **icon and a separate label span**, and only the span
 * is ever rewritten here. Calling `setText()` on the button itself would replace
 * its children, and an icon added with `setIcon()` would silently vanish on the
 * next re-render — the delete control would look like it disappeared for no
 * reason. Visibility of the bar follows select mode, not the count, so the button
 * stays where the user expects it and simply goes disabled at zero.
 *
 * Visibility goes through `setCssStyles()`, the documented helper; assigning the
 * style field directly is what `obsidianmd/no-static-styles-assignment` rejects.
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
			const spec = photoCheckSpec(t, selected);
			check.setText(spec.label);
			check.setAttr("aria-pressed", selected ? "true" : "false");
		}
	}

	const toolbar = container.querySelector<HTMLElement>("." + TOOLBAR_CLASS);
	if (toolbar) {
		const toggle = toolbar.querySelector<HTMLButtonElement>("." + TOGGLE_CLASS);
		if (toggle) {
			const spec = selectToggleSpec(t, state.active);
			toggle.setText(spec.label);
			toggle.setAttr("title", spec.title);
			if (state.active) toggle.addClass("is-active");
			else toggle.removeClass("is-active");
		}
	}

	const panel = container.querySelector<HTMLElement>("." + PANEL_CLASS);
	if (panel) {
		const count = state.selected.size;
		panel.setCssStyles({ display: state.active ? "flex" : "none" });

		const label = panel.querySelector<HTMLElement>("." + PANEL_COUNT_CLASS);
		if (label) label.setText(selectionCountLabel(t, count));

		const del = panel.querySelector<HTMLButtonElement>("." + PANEL_DELETE_CLASS);
		if (del) {
			const spec = bulkDeleteControl(t, count);
			// the label is a child span, so the icon next to it survives every sync
			const labelEl = del.querySelector<HTMLElement>("." + PANEL_DELETE_LABEL_CLASS);
			if (labelEl) labelEl.setText(spec.label);
			del.disabled = spec.disabled;
			del.setAttr("aria-disabled", spec.disabled ? "true" : "false");
			del.setAttr("aria-label", spec.title);
			del.setAttr("title", spec.title);
		}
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
 * trash button, and adds the two controls of the gallery itself:
 *
 * - a "Select photos" toggle in the corner, which reveals the checkboxes
 * - a compact action bar with a trash button and a clear button
 *
 * Both trash buttons use the Lucide `trash-2` icon through `setIcon()`, and both
 * carry an `aria-label` and a `title`: one is icon-only over a photograph, so its
 * accessible name is the only description it has. The decoration is idempotent —
 * a re-render must not stack two buttons on one image.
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
				const spec = photoDeleteControl((key, vars) => plugin.t(key, vars));
				const remove = host.createEl("button", {
					cls: BUTTON_CLASS,
					attr: { "aria-label": spec.title, title: spec.title },
				});
				// the icon is a child SVG, so nothing here may rewrite the button text
				setIcon(remove, spec.icon);
				remove.disabled = spec.disabled;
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
	if (container.querySelector("." + TOOLBAR_CLASS)) return;

	const toolbar = container.createDiv({ cls: TOOLBAR_CLASS });
	const spec = selectToggleSpec((key, vars) => plugin.t(key, vars), false);
	const toggle = toolbar.createEl("button", {
		cls: TOGGLE_CLASS,
		text: spec.label,
		attr: { title: spec.title, "aria-label": spec.title },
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

/**
 * The action bar.
 *
 * Built once and then only updated, because the buttons hold an SVG icon: tearing
 * the bar down on every re-render would drop it, and re-creating it is how the
 * delete control used to look missing.
 */
function renderSelectionPanel(container: HTMLElement, plugin: Camera360LinkPlugin, sourcePath: string): void {
	if (container.querySelector("." + PANEL_CLASS)) return;

	const t = (key: string, vars?: Record<string, string | number>) => plugin.t(key, vars);
	const panel = container.createDiv({ cls: PANEL_CLASS });

	panel.createSpan({ cls: PANEL_COUNT_CLASS, text: selectionCountLabel(t, 0) });

	const spec = bulkDeleteControl(t, 0);
	const del = panel.createEl("button", {
		cls: PANEL_DELETE_CLASS + " mod-warning",
		attr: { "aria-label": spec.title, title: spec.title, "aria-disabled": "true" },
	});
	setIcon(del, spec.icon);
	// the label lives in its own span: `setIcon` owns the button's other children
	del.createSpan({ cls: PANEL_DELETE_LABEL_CLASS, text: spec.label });
	del.disabled = spec.disabled;
	del.addEventListener("click", (evt: MouseEvent) => {
		evt.preventDefault();
		evt.stopPropagation();
		const state = selectionState(sourcePath);
		const chosen = Array.from(state.selected);
		// nothing selected means the button is disabled, but a stale click must not
		// open an empty dialog either
		if (!chosen.length) return;
		requestDelete(plugin, plugin.settings, chosen, sourcePath);
	});

	const clear = panel.createEl("button", {
		cls: PANEL_CLEAR_CLASS,
		text: t("panel.clearSelection"),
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

/** the icon ids the gallery relies on, exported so the tests can assert them */
export const GALLERY_ICONS = { delete: DELETE_ICON };

/**
 * Removes the embeds from the note, then optionally the files.
 *
 * The order matters: trashing the files while the link survives would leave a
 * broken embed behind, and a broken embed is much harder to notice than a photo
 * that is still in the gallery. So a markup removal that changes nothing aborts
 * the whole operation, whatever the mode.
 *
 * The removal itself goes through `removePhotosFromNote`, which drops every
 * mentioned line in one pass and then tidies the callout separators once: no
 * doubled `>`, no separator hanging under the header, no `>` left at the end.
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
