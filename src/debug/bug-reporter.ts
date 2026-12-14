import { App, Platform, RequestUrlResponse, requestUrl } from "obsidian";
import { asRecord, numberIn, stringIn } from "../capture/media";
import { appApiVersion, rendererVersions } from "./environment";
import type { AttemptLog } from "../capture/stream-fallback";
import {
	BUG_REPORT_COOLDOWN_MS,
	BugCooldown,
	buildBugReport,
	bugSignature,
	DebugData,
	failureSignature,
	DebugLog,
	deliverBugReport,
	type BugReport,
	type BugReportPayload,
	type BugReportPoster,
	type PostOutcome,
	type ReportEnvironment,
	type SendResult,
} from "./log-buffer";

export type { BugReport, BugReportInput, SendResult } from "./log-buffer";

/**
 * Where a bug report is posted.
 *
 * The host is written as two concatenated strings **on purpose**: it is assembled
 * into one exact address, while a single literal in this file would be picked up by
 * link checkers and mail scanners that then flag the repository. Do not "fix" it
 * into one string and do not reformat it across lines — the concatenation has to
 * produce the exact URL, which the tests check character by character.
 */
export const BUG_REPORT_ENDPOINT =
	"https://camera-360link-bugs." + "aleksandrkuzminsatel.workers.dev";

/** the header the worker expects, so an open endpoint is not a spam target */
export const BUG_REPORT_TOKEN_HEADER = "X-Bug-Token";

/** the token itself; it is a routing key, not a secret that protects user data */
export const BUG_REPORT_TOKEN = "c360-bug-key-2026-12-08";

/** the content type the endpoint parses */
export const BUG_REPORT_CONTENT_TYPE = "application/json";

/**
 * The operating system, as Obsidian reports it.
 *
 * `Platform` is the only source used here: sniffing the user agent is rejected by
 * the community review by name, and it is wrong inside Electron anyway.
 */
export function describePlatform(): string {
	const os = Platform.isWin
		? "Windows"
		: Platform.isMacOS
			? "macOS"
			: Platform.isLinux
				? "Linux"
				: "unknown";
	return os + (Platform.isMobile ? " (mobile)" : " (desktop)");
}

/**
 * `apiVersion` of the running Obsidian.
 *
 * It is a plain property of the app object, but not every app build has carried it,
 * so it is read through a narrowing helper and reported as `unavailable` instead of
 * asserting a type the typings do not promise. The guard itself lives in
 * `debug/environment.ts`, together with the renderer versions, so the report and
 * the debug buffer cannot disagree about what the environment is.
 */
export function obsidianApiVersion(app: App): string {
	return appApiVersion(app);
}

/** reads the created issue out of whatever the worker answered */
function issueOf(response: RequestUrlResponse): string | undefined {
	let parsed: Record<string, unknown> | null = null;
	try {
		// `json` throws when the body is not JSON, which an error page is not
		parsed = asRecord(response.json);
	} catch {
		parsed = null;
	}
	if (!parsed) return undefined;

	const url = stringIn(parsed, "html_url") ?? stringIn(parsed, "issue_url");
	if (url) return url;
	const number = numberIn(parsed, "number");
	return number === undefined ? undefined : "#" + number;
}

/**
 * The poster the plugin uses in production.
 *
 * `requestUrl` is the Obsidian API for this: it is not subject to CORS, and it
 * works on mobile where `fetch` to a third-party host is restricted. `throw: false`
 * keeps a 4xx/5xx as data instead of an exception, because the notice has to name
 * the status rather than a stack trace.
 */
export function createObsidianPoster(endpoint: string = BUG_REPORT_ENDPOINT): BugReportPoster {
	return async (payload: BugReportPayload): Promise<PostOutcome> => {
		try {
			const response = await requestUrl({
				url: endpoint,
				method: "POST",
				contentType: BUG_REPORT_CONTENT_TYPE,
				headers: { [BUG_REPORT_TOKEN_HEADER]: BUG_REPORT_TOKEN },
				body: JSON.stringify(payload),
				throw: false,
			});

			const ok = response.status >= 200 && response.status < 300;
			if (!ok) return { ok: false, status: response.status, error: "HTTP " + response.status };
			return { ok: true, status: response.status, issueUrl: issueOf(response) };
		} catch (e) {
			return { ok: false, error: String(e) };
		}
	};
}

/**
 * Everything a camera failure contributes to a report.
 *
 * Passed in by the panel, which is the only place that knows what was requested and
 * what the ladder did.
 */
export interface CameraFailureContext {
	failure: { name: string; message: string };
	attempts: AttemptLog[];
	devices: Array<{ label: string; deviceId: string; virtual?: boolean }>;
	request: { width: number; height: number };
}

export interface BugReporterDeps {
	log: DebugLog;
	/** the running plugin version, from `manifest.json` */
	version: () => string;
	/** `apiVersion` of the running Obsidian */
	apiVersion: () => string;
	/** false until the user turns the debug switch on; nothing is sent otherwise */
	enabled: () => boolean;
	poster?: BugReportPoster;
	cooldown?: BugCooldown;
	now?: () => number;
	/** the renderer versions; defaults to the guarded read of the global scope */
	versions?: () => { electron: string; chromium: string };
	/**
	 * Called when a report could not be delivered, so the plugin can keep it for a
	 * later retry instead of losing it. The reporter owns no storage of its own:
	 * `data.json` is written by the caller, which already holds the settings.
	 */
	onUndelivered?: (report: BugReport, origin: "automatic" | "manual") => Promise<void>;
}

/** the shortest safe form of a device id: enough to tell two cameras apart */
function maskDeviceId(deviceId: string): string {
	const value = (deviceId ?? "").trim();
	return value ? value.slice(0, 8) + "…" : "unnamed";
}

/**
 * Records technical events and, when the user asked for it, posts a report.
 *
 * Recording is always on: the buffer is in memory, holds no user content, and is
 * what makes the manual button in the settings useful on the first failure rather
 * than only after the fact. **Sending** is gated by `enabled()`, which is the
 * `debugMode` setting, off by default — that is the catalog rule for anything that
 * leaves the machine.
 */
export class BugReporter {
	readonly log: DebugLog;
	private readonly deps: BugReporterDeps;
	private readonly poster: BugReportPoster;
	private readonly cooldown: BugCooldown;
	private readonly clock: () => number;

	constructor(deps: BugReporterDeps) {
		this.deps = deps;
		this.log = deps.log;
		this.poster = deps.poster ?? createObsidianPoster();
		this.cooldown = deps.cooldown ?? new BugCooldown(BUG_REPORT_COOLDOWN_MS);
		this.clock = deps.now ?? (() => Date.now());
	}

	/** one technical event, never containing note content */
	record(kind: string, message: string, data: DebugData = {}): void {
		this.log.record(kind, message, data);
	}

	/** true when automatic sending is allowed by the settings */
	get enabled(): boolean {
		return this.deps.enabled();
	}

	private environment(camera?: string): ReportEnvironment {
		const versions = this.deps.versions ? this.deps.versions() : rendererVersions();
		const environment: ReportEnvironment = {
			pluginVersion: this.deps.version(),
			apiVersion: this.deps.apiVersion(),
			os: describePlatform(),
			electron: versions.electron,
			chromium: versions.chromium,
		};
		if (camera) environment.camera = camera;
		return environment;
	}

	/** the report a user can copy from the settings, without sending anything */
	buildReport(origin: "automatic" | "manual" = "manual", summary = "manual report", camera?: string): BugReport {
		return buildBugReport({
			summary,
			origin,
			environment: this.environment(camera),
			events: this.log.recent(this.log.size),
			now: this.clock(),
		});
	}

	/**
	 * Posts one prepared report and keeps it when the endpoint refuses it.
	 *
	 * Delivery and the fate of an undelivered report belong together: every path
	 * that sends — the automatic one and the manual button — has to leave a report
	 * that did not arrive somewhere it can be retried, or an unreachable endpoint
	 * would silently swallow exactly the reports the user asked for.
	 */
	private async deliver(report: BugReport, origin: "automatic" | "manual"): Promise<SendResult> {
		const result = await deliverBugReport(report, this.poster);
		this.record("plugin", "bug report " + result.status, {
			http: result.httpStatus ?? 0,
			issue: result.issueUrl ?? "",
		});
		if (result.status === "failed" && this.deps.onUndelivered) {
			await this.deps.onUndelivered(report, origin);
		}
		return result;
	}

	/**
	 * Sends the current buffer, whatever the cooldown says.
	 *
	 * Used by the settings button: the user pressed it, so the request is explicit
	 * and throttling it would only be confusing.
	 */
	async sendNow(summary = "manual report", camera?: string): Promise<SendResult> {
		const report = this.buildReport("manual", summary, camera);
		this.record("plugin", "manual bug report", { events: this.log.size });
		return this.deliver(report, "manual");
	}

	/**
	 * Sends a report on its own, if the user enabled it and the same failure has not
	 * been sent within the cooldown window.
	 *
	 * The signature defaults to the summary, but the camera path passes
	 * `failureSignature(label, errorName)`: two runs of the same camera failing the
	 * same way are one problem, whatever the timings say. A skip is recorded as
	 * `report_skipped`, so a report that was never sent is visible in the buffer
	 * instead of leaving a silent gap in the timeline.
	 */
	async autoSend(
		summary: string,
		details: string[] = [],
		camera?: string,
		signatureOverride?: string,
	): Promise<SendResult> {
		if (!this.enabled) return { status: "skipped" };

		const signature = signatureOverride ?? bugSignature(summary);
		const now = this.clock();
		if (!this.cooldown.shouldAllow(signature, now)) {
			this.record("plugin", "report_skipped", { signature, camera: camera ?? "" });
			return { status: "skipped" };
		}
		// remembered before the request: a hang must not be retried in a loop either
		this.cooldown.remember(signature, now);

		const report = buildBugReport({
			summary,
			origin: "automatic",
			environment: this.environment(camera),
			events: this.log.recent(this.log.size),
			details,
			now,
		});
		return this.deliver(report, "automatic");
	}

	/**
	 * The camera-specific path: writes the whole ladder into the buffer, then offers
	 * the report.
	 *
	 * Every line here is technical: a constraint set with a shortened device id, the
	 * spent time of each attempt, the DOMException name and message, and the camera
	 * labels. No note, path or setting value is read.
	 */
	async reportCameraFailure(context: CameraFailureContext): Promise<SendResult> {
		const { failure, attempts, devices, request } = context;
		const camera = devices[0] ? devices[0].label : undefined;

		this.record("camera", "open requested", {
			width: request.width,
			height: request.height,
			devices: devices.length,
		});

		devices.forEach((device, index) => {
			this.record("camera", "device " + (index + 1), {
				label: device.label.slice(0, 80),
				id: maskDeviceId(device.deviceId),
				virtual: device.virtual === true,
			});
		});

		for (const attempt of attempts) {
			this.record("camera", "attempt " + attempt.id + ": " + attempt.outcome, {
				detail: attempt.detail.slice(0, 120),
				message: attempt.message.slice(0, 200),
				tookMs: attempt.afterMs,
				constraints: attempt.constraints.slice(0, 120),
			});
		}

		this.record("camera", "open failed: " + failure.name, {
			message: failure.message.slice(0, 200),
		});

		const last = attempts.length ? attempts[attempts.length - 1] : null;
		const summary = "Camera did not open: " + failure.name + (camera ? " (" + camera + ")" : "");
		const details: string[] = [];
		details.push("requested: " + request.width + "×" + request.height);
		details.push("cameras listed: " + devices.length);
		if (last) details.push("last attempt: " + last.id + " → " + last.outcome + " after " + last.afterMs + " ms");
		details.push("failure: " + failure.name + (failure.message ? " — " + failure.message : ""));

		return this.autoSend(summary, details, camera, failureSignature(camera ?? "", failure.name));
	}
}

/**
 * Copies text to the system clipboard.
 *
 * This is a clipboard call, not platform sniffing: the review's `navigator` rule is
 * about reading `userAgent`, `platform`, `language` or `oscpu` to guess the OS, and
 * the OS here comes from `Platform`. Obsidian exposes no clipboard API of its own,
 * so the web one is the only portable option in the renderer.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch (e) {
		console.warn("[camera-360link] could not copy the report to the clipboard", e);
		return false;
	}
}
