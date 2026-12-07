/**
 * WebDAV request building: pure, no Obsidian import, so the URL and header rules
 * are unit tested without a server.
 *
 * The transport is deliberately absent here. `requestUrl` from the Obsidian API is
 * used by the provider in `./storage-provider`, which means this module can be
 * tested in plain Node and the provider can be read as "what request goes where".
 */

export interface WebDavConfig {
	/** the server root, for example `https://nas.local:5006/camera` */
	baseUrl: string;
	username: string;
	password: string;
	/** a folder inside the share that receives the photos, may be empty */
	folder: string;
}

/** drops trailing slashes so joining never produces a double slash */
export function normalizeBaseUrl(baseUrl: string): string {
	return (baseUrl ?? "").trim().replace(/\/+$/, "");
}

/** trims a folder into `a/b` form, without leading or trailing slashes */
export function normalizeFolder(folder: string): string {
	return (folder ?? "")
		.trim()
		.replace(/\\/g, "/")
		.replace(/^\/+/, "")
		.replace(/\/+$/, "")
		.replace(/\/{2,}/g, "/");
}

/**
 * Percent-encodes each path segment but keeps the slashes.
 *
 * Cyrillic folder names are the normal case here (`Camera Captures/Мой проект`),
 * and a raw non-ASCII byte in a request line is what makes some WebDAV servers
 * answer 400 while the same path works from a file manager.
 */
export function encodePath(path: string): string {
	return path
		.split("/")
		.filter((segment) => segment.length > 0)
		.map((segment) => encodeURIComponent(segment))
		.join("/");
}

/** the absolute URL of one file inside the configured folder */
export function fileUrl(config: WebDavConfig, path: string): string {
	const base = normalizeBaseUrl(config.baseUrl);
	const folder = normalizeFolder(config.folder);
	const relative = encodePath([folder, path].filter((part) => part.length > 0).join("/"));
	return relative ? base + "/" + relative : base;
}

/** the URL to MKCOL when a folder is missing; empty when there is nothing to do */
export function folderUrl(config: WebDavConfig, folderPath: string): string {
	const base = normalizeBaseUrl(config.baseUrl);
	const root = normalizeFolder(config.folder);
	const relative = encodePath([root, normalizeFolder(folderPath)].filter((part) => part.length > 0).join("/"));
	return relative ? base + "/" + relative : base;
}

/**
 * UTF-8 → base64 for the Basic auth header.
 *
 * `btoa` only accepts one byte per character, so a Cyrillic password would throw
 * a `InvalidCharacterError` before the request even left. The bytes go through
 * `TextEncoder` first.
 */
export function base64Utf8(text: string): string {
	const bytes = new TextEncoder().encode(text);
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary);
}

/**
 * The `Authorization` header, or null when the server does not need one.
 *
 * An empty username is treated as "no authentication": a NAS on the LAN often
 * allows guest access, and sending `Basic Og==` would make it reject the request.
 */
export function authorizationHeader(config: WebDavConfig): string | null {
	const user = (config.username ?? "").trim();
	if (!user) return null;
	const password = config.password ?? "";
	return "Basic " + base64Utf8(user + ":" + password);
}

/** the headers for one request; `Content-Type` is only needed for a PUT */
export function requestHeaders(config: WebDavConfig, contentType?: string): Record<string, string> {
	const headers: Record<string, string> = {};
	const auth = authorizationHeader(config);
	if (auth) headers.Authorization = auth;
	if (contentType) headers["Content-Type"] = contentType;
	return headers;
}

/** 2xx is success for PUT and MKCOL; 405 on MKCOL means the folder existed */
export function isSuccess(status: number): boolean {
	return status >= 200 && status < 300;
}

/**
 * A collection that already exists answers MKCOL with 405 (Method Not Allowed)
 * on most servers and 409 (Conflict) on some. Both mean "nothing to do".
 */
export function isAlreadyThere(status: number): boolean {
	return status === 405 || status === 409;
}

/** `a/b/c` -> [`a`, `a/b`, `a/b/c`], the folders a PUT needs to exist first */
export function ancestorFolders(folderPath: string): string[] {
	const parts = normalizeFolder(folderPath).split("/").filter((part) => part.length > 0);
	const out: string[] = [];
	for (let i = 0; i < parts.length; i += 1) {
		out.push(parts.slice(0, i + 1).join("/"));
	}
	return out;
}

/** `Camera Captures/Мой проект/фото №1.jpg` -> `Camera Captures/Мой проект` */
export function parentFolderOf(path: string): string {
	const clean = (path ?? "").replace(/\\/g, "/").replace(/^\/+/, "");
	const at = clean.lastIndexOf("/");
	return at < 0 ? "" : clean.slice(0, at);
}
