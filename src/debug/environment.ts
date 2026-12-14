/**
 * What the running app can say about itself, read through typed guards.
 *
 * A camera report without the Electron and Chromium versions is a report that
 * cannot be matched to a renderer bug: issue #12 is a `getUserMedia` that never
 * answers, and the same request answers in Edge, so the version of the media stack
 * inside Obsidian is the first thing a maintainer asks for. Electron issue #23281 —
 * the case behind 0.8.16 — is a per-version behaviour as well.
 *
 * Everything here is narrow: `process.versions` lives on the renderer object and is
 * not part of the DOM typings, so it is reached through `asRecord` instead of a
 * cast, and a value that is missing or is not a string becomes `unavailable`
 * rather than being invented. Nothing else is read: no host name, no user name, no
 * domain, no path. Those would be personal data, and they are not needed to
 * reproduce a camera that does not open.
 *
 * The module is importable from a node test: it touches no Obsidian API, and the
 * scope it inspects is a parameter.
 */

import { asRecord } from "../capture/media";

/** printed instead of a version the renderer does not expose */
export const VERSION_UNAVAILABLE = "unavailable";

/** the renderer versions the plugin can report */
export interface RendererVersions {
	electron: string;
	chromium: string;
	node: string;
}

/** the versions that go into a report and into the `loaded` debug event */
export interface AppVersions {
	/** `apiVersion` of the running Obsidian */
	obsidian: string;
	electron: string;
	chromium: string;
}

/** a non-empty trimmed string, or the honest placeholder */
function text(value: unknown): string {
	if (typeof value !== "string") return VERSION_UNAVAILABLE;
	const trimmed = value.trim();
	return trimmed ? trimmed : VERSION_UNAVAILABLE;
}

/**
 * Electron, Chromium and Node of the renderer.
 *
 * `scope` defaults to the global object and is a parameter so the guards can be
 * tested without a browser: the whole point is that a missing `process`, a missing
 * `versions` or a numeric value must not throw and must not be guessed.
 */
export function rendererVersions(scope: unknown = globalThis): RendererVersions {
	const record = asRecord(scope);
	const proc = record ? asRecord(record.process) : null;
	const versions = proc ? asRecord(proc.versions) : null;
	return {
		electron: text(versions ? versions.electron : undefined),
		chromium: text(versions ? versions.chrome : undefined),
		node: text(versions ? versions.node : undefined),
	};
}

/** `apiVersion` of the app object, or `unavailable` */
export function appApiVersion(app: unknown): string {
	const record = asRecord(app);
	return text(record ? record.apiVersion : undefined);
}

/** everything a report states about the environment */
export function describeVersions(app: unknown): AppVersions {
	const renderer = rendererVersions();
	return {
		obsidian: appApiVersion(app),
		electron: renderer.electron,
		chromium: renderer.chromium,
	};
}
