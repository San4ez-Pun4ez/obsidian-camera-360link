import { App, Modal, Notice, TFile } from "obsidian";
import type Camera360LinkPlugin from "../main";
import { CollectionCameraSettings } from "../settings";
import { getStorageProvider } from "../storage-provider";
import { rawFolder } from "../storage";
import { resolveInsertTarget } from "../target";
import { findRawCounterpart, removePhotoFromNote } from "../gallery-remove";

/** class added to the embed container so the button can be positioned over it */
const WRAP_CLASS = "cc-photo";
const BUTTON_CLASS = "cc-photo-remove";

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

/** confirmation dialog: a photo and its raw original are deleted from disk */
class DeletePhotoModal extends Modal {
	private fileLabel: string;
	private onConfirm: () => void;
	private t: (key: string, vars?: Record<string, string | number>) => string;

	constructor(
		app: App,
		t: (key: string, vars?: Record<string, string | number>) => string,
		fileLabel: string,
		onConfirm: () => void,
	) {
		super(app);
		this.t = t;
		this.fileLabel = fileLabel;
		this.onConfirm = onConfirm;
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl("h3", { text: this.t("modal.deletePhotoTitle") });
		contentEl.createEl("p", { text: this.t("modal.deletePhotoDesc") });
		contentEl.createEl("p", { cls: "cc-modal-filename", text: this.fileLabel });

		const row = contentEl.createDiv({ cls: "cc-modal-actions" });
		const cancel = row.createEl("button", { text: this.t("modal.cancel") });
		cancel.addEventListener("click", () => this.close());

		const confirm = row.createEl("button", {
			text: this.t("modal.deletePhotoConfirm"),
			cls: "mod-warning",
		});
		confirm.addEventListener("click", () => {
			this.close();
			this.onConfirm();
		});
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

/**
 * Decorates every photo inside a gallery callout with a remove button.
 *
 * The button only appears on hover, so a gallery in reading view stays a clean
 * grid of photos. The decoration is idempotent: a re-render of the same block
 * must not stack two buttons on one image.
 */
export function decorateGalleryPhotos(el: HTMLElement, plugin: Camera360LinkPlugin, sourcePath: string): void {
	const containers: HTMLElement[] = [];
	if (el.matches('.callout[data-callout="cc-gallery"]')) containers.push(el);
	for (const found of Array.from(el.querySelectorAll<HTMLElement>('.callout[data-callout="cc-gallery"]'))) {
		containers.push(found);
	}

	for (const container of containers) {
		const images = Array.from(container.querySelectorAll("img"));
		for (const img of images) {
			const embed = img.closest<HTMLElement>(".internal-embed, .image-embed");
			const host = embed ?? img.parentElement;
			if (!host) continue;
			if (host.querySelector("." + BUTTON_CLASS)) continue;

			const path = extractEmbedPath(embed, img);
			if (!path) continue;

			host.addClass(WRAP_CLASS);

			const button = host.createEl("button", {
				cls: BUTTON_CLASS,
				text: "×",
				attr: {
					"aria-label": plugin.t("panel.deletePhoto"),
					title: plugin.t("panel.deletePhoto"),
				},
			});

			button.addEventListener("click", (evt: MouseEvent) => {
				evt.preventDefault();
				evt.stopPropagation();
				new DeletePhotoModal(plugin.app, (key, vars) => plugin.t(key, vars), path, () => {
					void deleteGalleryPhoto(plugin, plugin.settings, path, sourcePath);
				}).open();
			});
		}
	}
}

/**
 * Removes the embed from the note first, then trashes the processed photo and
 * its raw original.
 *
 * The order matters: trashing the files while the link survives would leave a
 * broken embed behind, and a broken embed is much harder to notice than a photo
 * that is still in the gallery. So a markup removal that changes nothing aborts
 * the whole operation.
 */
export async function deleteGalleryPhoto(
	plugin: Camera360LinkPlugin,
	settings: CollectionCameraSettings,
	path: string,
	sourcePath: string,
): Promise<boolean> {
	const app = plugin.app;
	const file = app.vault.getAbstractFileByPath(path);

	if (!(file instanceof TFile)) {
		new Notice(plugin.t("notice.photoFileMissing", { path }));
		return false;
	}

	const notePath = sourcePath || (app.workspace.getActiveFile()?.path ?? "");
	const noteFile = notePath ? app.vault.getAbstractFileByPath(notePath) : null;
	const preferred = noteFile instanceof TFile ? noteFile : app.workspace.getActiveFile();

	const target = await resolveInsertTarget(app, preferred);
	if (!target) {
		new Notice(plugin.t("notice.noActiveNote"));
		return false;
	}

	const changed = await target.applyTransform((current) => removePhotoFromNote(current, path));
	if (!changed) {
		new Notice(plugin.t("notice.removeFailed", { path }));
		return false;
	}

	// raw copies keep the camera's own extension, so they are matched by name
	const rawFile = findRawCounterpart(
		getStorageProvider(app).listFiles(rawFolder(settings, preferred)),
		file.basename,
	);

	try {
		await app.vault.trash(file, false);
	} catch (e) {
		new Notice(plugin.t("notice.trashFailed", { error: String(e) }));
		return true;
	}

	let rawTrashed = false;
	if (rawFile) {
		const raw = app.vault.getAbstractFileByPath(rawFile.path);
		if (raw instanceof TFile) {
			try {
				await app.vault.trash(raw, false);
				rawTrashed = true;
			} catch (e) {
				// the processed file is gone already, a leftover raw is not worth failing on
				console.warn("[camera-360link] could not trash the raw file", e);
			}
		}
	}

	new Notice(
		rawTrashed
			? plugin.t("notice.photoRemovedWithRaw", { name: file.name })
			: plugin.t("notice.photoRemoved", { name: file.name }),
	);
	return true;
}
