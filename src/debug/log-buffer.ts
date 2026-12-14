/**
 * The technical half of the bug reporter: a ring buffer, the report format and the
 * flood guard. Pure — no Obsidian import, no `navigator` — so the whole thing is
 * covered by node:test and the module that talks to the network stays thin.
 *
 * ## What is in the buffer, and what is not
 *
 * Only technical events, and only ones this plugin produces itself: camera
 * enumeration, the constraint sets that were sent, per-attempt timings, the name
 * and message of a DOMException, PTZ queue results, storage write errors, the
 * version numbers. **No note titles, no note contents, no file paths, no
 * settings values.** The buffer lives in memory for the running session only; it
 * is never written to disk, so nothing accumulates in the vault.
 *
 * The device label is included because "which camera failed" is the first question
 * of every camera report, and a label is the model name of the hardware. The
 * `deviceId` is not: it is a per-session hash, and eight characters are enough to
 * tell two cameras apart in a log.
 *
 * ## Why the report says which renderer it came from (0.8.16)
 *
 * `getUserMedia` that never answers is a property of the media stack inside the
 * running app — the same camera answers in a browser on the same machine — so the
 * Electron and Chromium versions are part of the environment block. A version the
 * renderer does not expose is printed as `unavailable`, never guessed.
 *
 * ## Why the report is markdown
 *
 * It is pasted into a GitHub issue. A fenced block with one line per event survives
 * the trip, a JSON dump does not.
 */

import { VERSION_UNAVAILABLE } from "./environment";

/** how many events the ring buffer keeps; older ones fall off the front */
export const MAX_LOG_EVENTS = 300;

/**
 * How often the same failure may be reported automatically.
 *
 * Fifteen minutes, keyed by camera label plus error name. Five minutes was too
 * short: the session in issues #4–#7 produced four automatic reports in ten
 * minutes, all of them the same camera failing the same way, and each one arrived
 * as a separate issue. The manual button in the settings is not throttled: the
 * user asked for it.
 */
export const BUG_REPORT_COOLDOWN_MS = 15 * 60 * 1000;

/** the title of an issue, long enough to be specific and short enough to read */
export const MAX_REPORT_TITLE = 120;

/** a value a debug event may carry: nothing nested, nothing free-form */
export type DebugValue = string | number | boolean;

export type DebugData = Record<string, DebugValue>;

/** one recorded event */
export interface DebugEvent {
	/** epoch milliseconds */
	at: number;
	/** `camera`, `ptz`, `storage`, `plugin` */
	kind: string;
	message: string;
	data: DebugData;
}

export interface DebugLogOptions {
	/** defaults to MAX_LOG_EVENTS */
	limit?: number;
	/** injected in tests so timestamps are deterministic */
	now?: () => number;
}

/**
 * The ring buffer.
 *
 * `record` never throws and never keeps more than `limit` events: a debug path that
 * can fail is a debug path that hides the bug it was added to find.
 */
export class DebugLog {
	private readonly events: DebugEvent[] = [];
	private readonly limit: number;
	private readonly clock: () => number;

	constructor(options: DebugLogOptions = {}) {
		const limit = options.limit ?? MAX_LOG_EVENTS;
		this.limit = Number.isFinite(limit) && limit > 0 ? Math.trunc(limit) : MAX_LOG_EVENTS;
		this.clock = options.now ?? (() => Date.now());
	}

	/** appends one event, dropping the oldest once the buffer is full */
	record(kind: string, message: string, data: DebugData = {}): DebugEvent {
		const event: DebugEvent = {
			at: this.clock(),
			kind: String(kind ?? "plugin"),
			message: String(message ?? ""),
			data: { ...data },
		};
		this.events.push(event);
		while (this.events.length > this.limit) this.events.shift();
		return event;
	}

	/** a copy, so a report cannot be changed by a later event */
	snapshot(): DebugEvent[] {
		return this.events.map((event) => ({ ...event, data: { ...event.data } }));
	}

	/** the newest `count` events, oldest first */
	recent(count: number): DebugEvent[] {
		const limit = Number.isFinite(count) && count > 0 ? Math.trunc(count) : this.events.length;
		return this.events.slice(Math.max(0, this.events.length - limit)).map((event) => ({
			...event,
			data: { ...event.data },
		}));
	}

	clear(): void {
		this.events.length = 0;
	}

	get size(): number {
		return this.events.length;
	}
}

/** what the running app can say about itself, without touching the user's data */
export interface ReportEnvironment {
	pluginVersion: string;
	/** `apiVersion` of the running Obsidian, or "unknown" */
	apiVersion: string;
	/** "Windows (desktop)", "macOS (desktop)", … */
	os: string;
	/** the Electron version of the renderer, or "unavailable" */
	electron?: string;
	/** the Chromium version of the renderer, or "unavailable" */
	chromium?: string;
	/** label of the camera that was involved, if any */
	camera?: string;
}

/** one report, ready to be posted */
export interface BugReportInput {
	/** one line, English, the issue subject: "Camera did not open: Timeout" */
	summary: string;
	/** `automatic` for the failure hook, `manual` for the settings button */
	origin: "automatic" | "manual";
	environment: ReportEnvironment;
	events: DebugEvent[];
	/** extra `key: value` lines for the body */
	details?: string[];
	/** injected in tests; defaults to Date.now() */
	now?: number;
}

export interface BugReport {
	title: string;
	body: string;
}

/** the payload the endpoint accepts */
export interface BugReportPayload {
	title: string;
	body: string;
}

export interface PostOutcome {
	ok: boolean;
	status?: number;
	/** the issue that was created, if the endpoint reports one */
	issueUrl?: string;
	error?: string;
}

/** how a report is delivered; injected, so the pure part stays testable */
export type BugReportPoster = (payload: BugReportPayload) => Promise<PostOutcome>;

export type SendStatus = "sent" | "skipped" | "failed";

export interface SendResult {
	status: SendStatus;
	httpStatus?: number;
	issueUrl?: string;
	error?: string;
}

/** `2026-12-08T10:00:00.000Z`, so an issue reads in order */
function iso(at: number): string {
	const date = new Date(Number.isFinite(at) ? at : Date.now());
	return date.toISOString();
}

/** `10:00:00.123`, the part that matters inside one session */
function clockTime(at: number): string {
	const date = new Date(Number.isFinite(at) ? at : Date.now());
	const parts = [
		String(date.getHours()).padStart(2, "0"),
		String(date.getMinutes()).padStart(2, "0"),
		String(date.getSeconds()).padStart(2, "0"),
	];
	return parts.join(":") + "." + String(date.getMilliseconds()).padStart(3, "0");
}

/** `kind | message | key=value key=value` */
export function formatEvent(event: DebugEvent): string {
	const fields = Object.keys(event.data)
		.sort()
		.map((key) => key + "=" + String(event.data[key]));
	const tail = fields.length ? " | " + fields.join(" ") : "";
	return clockTime(event.at) + " [" + event.kind + "] " + event.message + tail;
}

/** a single-line summary, trimmed to something an issue title can hold */
export function trimTitle(text: string): string {
	const flat = String(text ?? "")
		.replace(/\s+/g, " ")
		.trim();
	if (flat.length <= MAX_REPORT_TITLE) return flat;
	return flat.slice(0, MAX_REPORT_TITLE - 1) + "…";
}

/**
 * Formats a report as the markdown an issue is opened with.
 *
 * Order matters for the reader: what happened, then where it happened, then the
 * timeline. The privacy line is part of the template, not of the caller, so a
 * report can never be built without saying what it does and does not contain.
 */
export function buildBugReport(input: BugReportInput): BugReport {
	const at = input.now ?? Date.now();
	const environment = input.environment;
	const title = trimTitle(
		"Camera 360Link " + environment.pluginVersion + ": " + (input.summary || "report"),
	);

	const lines: string[] = [];
	lines.push("### What happened");
	lines.push("");
	lines.push(input.summary || "manual report");
	lines.push("");
	lines.push("- origin: " + input.origin);
	lines.push("- plugin version: " + environment.pluginVersion);
	lines.push("- generated: " + iso(at));
	lines.push("");

	lines.push("### Environment");
	lines.push("");
	lines.push("- operating system: " + environment.os);
	lines.push("- Obsidian api: " + environment.apiVersion);
	lines.push("- Electron: " + (environment.electron ?? VERSION_UNAVAILABLE));
	lines.push("- Chromium: " + (environment.chromium ?? VERSION_UNAVAILABLE));
	if (environment.camera) lines.push("- camera: " + environment.camera);
	if (input.details && input.details.length) {
		for (const detail of input.details) lines.push("- " + detail);
	}
	lines.push("");

	lines.push("### Event log (" + input.events.length + " event(s), newest last)");
	lines.push("");
	lines.push("```text");
	if (!input.events.length) lines.push("(the buffer was empty)");
	for (const event of input.events) lines.push(formatEvent(event));
	lines.push("```");
	lines.push("");

	lines.push("### What is not in this report");
	lines.push("");
	lines.push(
		"Only technical camera and plugin events: version numbers, the camera list, " +
			"the constraint sets that were sent, per-attempt timings and error names. " +
			"No note titles, no note contents, no file paths and no settings values.",
	);

	return { title, body: lines.join("\n") };
}

/**
 * The identity of a camera failure for the flood guard.
 *
 * Camera label plus error name, which is exactly what makes two reports "the same
 * problem": the same hardware failing the same way. The attempt timings and the
 * constraint sets deliberately stay out of it — they change on every run and would
 * turn every report into a new signature, which is how one wedged camera produced
 * four issues.
 */
export function failureSignature(camera: string, failureName: string): string {
	const label = String(camera ?? "").trim() || "unknown camera";
	const name = String(failureName ?? "").trim() || "Error";
	return bugSignature(label + ": " + name);
}

/**
 * The identity of a failure for the flood guard.
 *
 * Numbers are folded into `#` on purpose: two timeouts after 7002 ms and after
 * 15002 ms are the same bug, and so are two `OverconstrainedError` reports that
 * differ only in the requested resolution.
 */
export function bugSignature(summary: string): string {
	return String(summary ?? "")
		.toLowerCase()
		.replace(/\d+/g, "#")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, MAX_REPORT_TITLE);
}

/**
 * The flood guard.
 *
 * Per signature, not global: one broken camera must not silence a different
 * failure that happens a minute later.
 */
export class BugCooldown {
	private readonly sent = new Map<string, number>();
	private readonly windowMs: number;

	constructor(windowMs: number = BUG_REPORT_COOLDOWN_MS) {
		this.windowMs = Number.isFinite(windowMs) && windowMs >= 0 ? windowMs : BUG_REPORT_COOLDOWN_MS;
	}

	/** true when this signature may be sent now */
	shouldAllow(signature: string, now: number): boolean {
		const last = this.sent.get(signature);
		if (last === undefined) return true;
		return now - last >= this.windowMs;
	}

	/** remembers that this signature was just sent */
	remember(signature: string, now: number): void {
		this.sent.set(signature, now);
	}

	/** when this signature was last sent, if it ever was */
	lastSentAt(signature: string): number | undefined {
		return this.sent.get(signature);
	}

	/** forgotten on demand, used by the tests and by a settings reset */
	reset(): void {
		this.sent.clear();
	}

	get window(): number {
		return this.windowMs;
	}
}

/**
 * Posts one prepared report and normalises the outcome.
 *
 * A poster that throws, a poster that answers 500 and a poster that answers 201
 * without a body all have to end up as one of two states: sent or failed, with the
 * detail kept for the notice.
 */
export async function deliverBugReport(report: BugReport, post: BugReportPoster): Promise<SendResult> {
	let outcome: PostOutcome;
	try {
		outcome = await post({ title: report.title, body: report.body });
	} catch (e) {
		return { status: "failed", error: String(e) };
	}

	if (!outcome.ok) {
		const status = outcome.status;
		const error = outcome.error ?? (status === undefined ? "no response" : "HTTP " + status);
		return { status: "failed", httpStatus: status, error };
	}

	return { status: "sent", httpStatus: outcome.status, issueUrl: outcome.issueUrl };
}
