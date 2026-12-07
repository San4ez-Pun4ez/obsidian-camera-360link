import { requestUrl } from "obsidian";
import { isSuccess, normalizeBaseUrl, requestHeaders, type WebDavConfig } from "./webdav";

/**
 * The connection test behind the button in the settings.
 *
 * This lives apart from `./webdav` on purpose: that module is pure and is
 * imported by a Node test, while `requestUrl` only exists inside Obsidian. Mixing
 * the two would break the test bundle for the sake of one function.
 *
 * `PROPFIND` with `Depth: 0` is the cheapest request every WebDAV server answers
 * and it exercises the whole chain at once: DNS, TLS, the share path and the
 * credentials. `throw: false` keeps a 401 as a value to report instead of an
 * exception to unwrap.
 */
export interface WebDavCheck {
	ok: boolean;
	/** HTTP status, or 0 when the request never reached the server */
	status: number;
	ms: number;
	/** the transport error, when there was one */
	error?: string;
}

export async function testWebDavConnection(config: WebDavConfig): Promise<WebDavCheck> {
	const base = normalizeBaseUrl(config.baseUrl);
	if (!base) return { ok: false, status: 0, ms: 0, error: "no url" };

	const started = Date.now();
	try {
		const response = await requestUrl({
			url: base + "/",
			method: "PROPFIND",
			headers: { ...requestHeaders(config), Depth: "0" },
			throw: false,
		});
		return { ok: isSuccess(response.status), status: response.status, ms: Date.now() - started };
	} catch (error) {
		return { ok: false, status: 0, ms: Date.now() - started, error: String(error) };
	}
}
