import { App, normalizePath, requestUrl, TFile, TFolder } from "obsidian";
import type { CollectionCameraSettings } from "../settings";
import {
	ancestorFolders,
	encodePath,
	fileUrl,
	folderUrl,
	isAlreadyThere,
	isSuccess,
	normalizeBaseUrl,
	normalizeFolder,
	parentFolderOf,
	requestHeaders,
	type WebDavConfig,
} from "./webdav";

export interface StorageFile {
	/** full provider path, the form an embed needs */
	path: string;
	/** name with the extension */
	name: string;
	/** name without the extension */
	basename: string;
}

/**
 * Everything the plugin needs from a destination for photos.
 *
 * The pipeline only talks to this interface and to plain folder paths, so a
 * second destination is a second implementation and not a branch inside the
 * capture code. Paths are always "/" separated and relative to the provider root,
 * so a remote provider mirrors exactly the same folder structure.
 */
export interface StorageProvider {
	readonly id: string;
	readonly name: string;
	/** creates the whole chain, returns the normalized path */
	ensureFolder(path: string): Promise<string>;
	/** true when a file already exists at this path */
	exists(path: string): boolean;
	/** file base names (without extension) inside a folder, empty when absent */
	listBasenames(folderPath: string): string[];
	/** files with their full paths; an embed references a path, not a bare name */
	listFiles(folderPath: string): StorageFile[];
	/** writes bytes, returns the path an embed should reference */
	write(path: string, data: ArrayBuffer): Promise<string>;
	/**
	 * Reads a file back.
	 *
	 * Added in 0.8.12: re-cropping a photo renders it again from its raw original,
	 * so the pipeline needs the bytes it wrote earlier. Throws when the file is
	 * missing — a caller that expected a file wants to know.
	 */
	read(path: string): Promise<ArrayBuffer>;
	/**
	 * Replaces the bytes of an existing file, keeping its path and its name.
	 *
	 * `write` creates, and creating over an existing name fails on the vault, so
	 * this is a separate operation rather than a flag: a re-render must never rename
	 * a photo, because the embed in the note points at the old path.
	 */
	overwrite(path: string, data: ArrayBuffer): Promise<string>;
	/** true when the provider can answer the synchronous reads above */
	readonly canList: boolean;
}

/** Local vault implementation: the default, and the only one that can list. */
export class VaultStorageProvider implements StorageProvider {
	readonly id = "vault";
	readonly name = "Vault";
	readonly canList = true;

	private app: App;

	constructor(app: App) {
		this.app = app;
	}

	async ensureFolder(path: string): Promise<string> {
		const clean = normalizePath(path ?? "");
		if (!clean || clean === "/" || clean === ".") return "";

		const parts = clean.split("/");
		let current = "";
		for (const part of parts) {
			if (!part) continue;
			current = current ? current + "/" + part : part;
			if (!this.app.vault.getAbstractFileByPath(current)) {
				try {
					await this.app.vault.createFolder(current);
				} catch {
					// a parallel capture may have created it first; harmless
				}
			}
		}
		return clean;
	}

	exists(path: string): boolean {
		const clean = normalizePath(path ?? "");
		if (!clean) return false;
		return !!this.app.vault.getAbstractFileByPath(clean);
	}

	listBasenames(folderPath: string): string[] {
		return this.listFiles(folderPath).map((file) => file.basename);
	}

	listFiles(folderPath: string): StorageFile[] {
		const clean = normalizePath(folderPath ?? "");
		if (!clean) return [];
		const folder = this.app.vault.getAbstractFileByPath(clean);
		if (!folder || !(folder instanceof TFolder)) return [];

		const files: StorageFile[] = [];
		for (const child of folder.children) {
			if (!(child instanceof TFile)) continue;
			files.push({ path: child.path, name: child.name, basename: child.basename });
		}
		return files;
	}

	async write(path: string, data: ArrayBuffer): Promise<string> {
		const clean = normalizePath(path ?? "");
		await this.app.vault.createBinary(clean, data);
		return clean;
	}

	async read(path: string): Promise<ArrayBuffer> {
		const clean = normalizePath(path ?? "");
		const file = this.app.vault.getAbstractFileByPath(clean);
		if (!(file instanceof TFile)) {
			throw new Error("File not found: " + clean);
		}
		return this.app.vault.readBinary(file);
	}

	async overwrite(path: string, data: ArrayBuffer): Promise<string> {
		const clean = normalizePath(path ?? "");
		const file = this.app.vault.getAbstractFileByPath(clean);
		if (file instanceof TFile) {
			// the same path, the same name: every embed keeps working
			await this.app.vault.modifyBinary(file, data);
			return clean;
		}
		await this.app.vault.createBinary(clean, data);
		return clean;
	}
}

/**
 * Photos over WebDAV, for a NAS or a small server on the LAN.
 *
 * Two honest limitations, both caused by the WebDAV protocol having no cheap
 * directory read that fits a *synchronous* method:
 *
 * - `exists()` always answers `false`, so the collision check in `uniquePath`
 *   cannot fire. The file name keeps its `№N` index and a second write of the
 *   same name overwrites, which the settings text warns about.
 * - `listFiles()` is empty, so `Fill gallery from folder files` and the index
 *   numbering only see the local vault. The capture path itself is unaffected.
 *
 * `canList` is exposed so the UI can disable those actions instead of silently
 * pretending they worked.
 */
export class WebDavStorageProvider implements StorageProvider {
	readonly id = "webdav";
	readonly name = "WebDAV";
	readonly canList = false;

	private config: WebDavConfig;

	constructor(config: WebDavConfig) {
		this.config = config;
	}

	/** true when a base URL was configured at all */
	static isConfigured(settings: CollectionCameraSettings): boolean {
		return normalizeBaseUrl(settings.webdavUrl ?? "").length > 0;
	}

	async ensureFolder(path: string): Promise<string> {
		const clean = normalizeFolder(path ?? "");
		if (!clean) return "";
		// MKCOL is not recursive on most servers, so every ancestor is created first
		for (const folder of ancestorFolders(clean)) {
			await this.mkcol(folder);
		}
		return clean;
	}

	private async mkcol(folder: string): Promise<void> {
		try {
			const response = await requestUrl({
				url: folderUrl(this.config, folder),
				method: "MKCOL",
				headers: requestHeaders(this.config),
				throw: false,
			});
			if (isSuccess(response.status) || isAlreadyThere(response.status)) return;
			console.warn("[camera-360link] WebDAV MKCOL answered " + response.status + " for " + folder);
		} catch (e) {
			// a missing folder is reported by the PUT that follows, which has a path
			console.warn("[camera-360link] WebDAV MKCOL failed for " + folder, e);
		}
	}

	exists(_path: string): boolean {
		// a synchronous HEAD is not available; see the class comment
		return false;
	}

	listBasenames(_folderPath: string): string[] {
		return [];
	}

	listFiles(_folderPath: string): StorageFile[] {
		return [];
	}

	/**
	 * PUT with the bytes exactly as captured.
	 *
	 * The parent folder is created first: a PUT into a missing collection is
	 * answered with 409 by every server implementation worth using.
	 */
	async write(path: string, data: ArrayBuffer): Promise<string> {
		const clean = normalizeFolder(path ?? "");
		const parent = parentFolderOf(clean);
		if (parent) await this.ensureFolder(parent);

		const response = await requestUrl({
			url: fileUrl(this.config, clean),
			method: "PUT",
			contentType: contentTypeFor(clean),
			body: data,
			headers: requestHeaders(this.config, contentTypeFor(clean)),
			throw: false,
		});

		if (!isSuccess(response.status)) {
			throw new Error("WebDAV PUT answered " + response.status + " for " + clean);
		}
		return clean;
	}

	/**
	 * GET for the bytes of one file.
	 *
	 * `requestUrl` answers with an `arrayBuffer` as well as text, so a binary file
	 * needs no `fetch` and no CORS negotiation. A 404 is thrown rather than returned
	 * as an empty buffer: a caller that asked for a file wants to know it is gone.
	 */
	async read(path: string): Promise<ArrayBuffer> {
		const clean = normalizeFolder(path ?? "");
		const response = await requestUrl({
			url: fileUrl(this.config, clean),
			method: "GET",
			headers: requestHeaders(this.config),
			throw: false,
		});
		if (!isSuccess(response.status)) {
			throw new Error("WebDAV GET answered " + response.status + " for " + clean);
		}
		return response.arrayBuffer;
	}

	/**
	 * The same PUT as `write`: WebDAV has no separate create and replace, so writing
	 * to an existing path already overwrites it.
	 */
	async overwrite(path: string, data: ArrayBuffer): Promise<string> {
		return this.write(path, data);
	}

	/** the path an embed should use, relative to the configured folder */
	embedPath(path: string): string {
		return encodePath(cleanPathForEmbed(path));
	}
}

/** strips the leading slash a caller may have added, keeps the rest verbatim */
function cleanPathForEmbed(path: string): string {
	return (path ?? "").replace(/\\/g, "/").replace(/^\/+/, "");
}

/** the MIME type of a photo, guessed from the extension the pipeline chose */
export function contentTypeFor(path: string): string {
	const lower = (path ?? "").toLowerCase();
	if (lower.endsWith(".png")) return "image/png";
	if (lower.endsWith(".webp")) return "image/webp";
	if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
	return "application/octet-stream";
}

/**
 * Picks the destination for photos.
 *
 * A WebDAV provider is used only when it was chosen **and** a base URL is set:
 * falling back to the vault keeps a broken configuration from losing a photo.
 */
export function getStorageProvider(app: App, settings?: CollectionCameraSettings): StorageProvider {
	if (settings && settings.storageProvider === "webdav" && WebDavStorageProvider.isConfigured(settings)) {
		return new WebDavStorageProvider({
			baseUrl: settings.webdavUrl,
			username: settings.webdavUsername,
			password: settings.webdavPassword,
			folder: settings.webdavFolder,
		});
	}
	return new VaultStorageProvider(app);
}
