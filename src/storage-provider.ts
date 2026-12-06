import { App, normalizePath, TFile, TFolder } from "obsidian";

export interface StorageFile {
	/** full provider path, the form an embed needs */
	path: string;
	/** name with the extension */
	name: string;
	/** name without the extension */
	basename: string;
}

/**
 * Everything the plugin needs from a destination for photos. The vault is the
 * first implementation; a WebDAV or S3 provider can be added later without
 * touching the capture pipeline, because the pipeline only talks to this
 * interface and to plain folder paths.
 *
 * Paths are always vault-style, "/" separated, relative to the provider root,
 * so a remote provider can mirror exactly the same folder structure.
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
	/**
	 * Files with their full paths. The gallery fill command needs paths, because
	 * an embed references a path and not a bare name.
	 */
	listFiles(folderPath: string): StorageFile[];
	/** writes bytes, returns the normalized path */
	write(path: string, data: ArrayBuffer): Promise<string>;
}

/** Local vault implementation: the default and currently the only one. */
export class VaultStorageProvider implements StorageProvider {
	readonly id = "vault";
	readonly name = "Vault";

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
				} catch (e) {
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
}

/**
 * Provider registry. Only the vault provider exists today; registering another
 * one later (WebDAV, S3) is a matter of adding it here and letting the settings
 * pick by id.
 */
export function getStorageProvider(app: App, _providerId?: string): StorageProvider {
	return new VaultStorageProvider(app);
}
