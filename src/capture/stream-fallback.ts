import { asRecord, numberIn, stringIn } from "./media";

/**
 * Camera start-up policy: pure, no `navigator`, no `window`.
 *
 * The whole point of this module is that "the camera does not answer" is almost
 * never the same problem twice, and a single generic message hides which one it
 * is. A plain office webcam on a cold USB port needs several seconds to wake up
 * and would be declared busy by a short deadline; a stale `deviceId` after a
 * replug makes `getUserMedia` throw `OverconstrainedError`; a privacy setting in
 * Windows throws `NotAllowedError`; and another application holding the device
 * throws `NotReadableError` immediately.
 *
 * All four look identical in a UI that prints "camera is not responding", so this
 * module turns a thrown value into a named failure and decides whether a cheaper
 * set of constraints is worth trying.
 *
 * ## The deadline story, in one place
 *
 * 0.8.5 gave the first attempt ten seconds and a live test still died with
 * `Timeout — no answer from getUserMedia after 7002 ms`: a cold laptop camera next
 * to a USB camera shares one UVC stack and needs longer. 0.8.6 raised it to
 * fifteen. 0.8.9 gave every rung its own budget and added the backup cameras.
 *
 * 0.8.10 made the first ask cheap instead of making it patient — see the next
 * section — so the fifteen-second constant is now only the *base* the budgets are
 * scaled against, not a rung any more.
 *
 * ## Why the first rung asks for 720p (0.8.10)
 *
 * The live sessions behind issues #4–#11 all open the same way: `full` asks for
 * 3840×2160@30 and the driver aborts after exactly ~10 000 ms with
 * `AbortError: Timeout starting video source`, and from that moment the media stack
 * of the process stops answering at all — even for the built-in camera and for a
 * second Link. Starting at 4K is therefore not a slow path, it is a path that can
 * poison the rest of the process.
 *
 * `safe-start` inverts the order: open at 1280×720, which every UVC driver manages,
 * and *then* ask the live track for the configured resolution through
 * `applyConstraints`. The track is already open, so the negotiation is a
 * renegotiation rather than a cold start:
 *
 * - it succeeds → the session runs at the configured resolution, `resolution_upgrade ok`;
 * - it fails or times out → the stream **stays open at 720p**, `resolution_upgrade_failed`,
 *   and no fallback rung runs. A working 720p session beats a broken 4K attempt.
 *
 * `full` no longer exists as a rung: the resolution is negotiated on the open
 * track, not by re-opening the device.
 *
 * ## Why "busy" is its own outcome (0.8.8)
 *
 * A camera claimed by another process produces `AbortError` ("Timeout starting
 * video source") or `NotReadableError` ("Could not start video source"), and
 * neither is a `Timeout`: the deadline never expired, the device was unavailable.
 * That verdict gets its own sentence and a retry button in the panel.
 *
 * ## Why the ladder stops after two silent attempts (0.8.10)
 *
 * The same sessions show what a wedged stack looks like from the plugin's side:
 * attempt two and attempt three both end in "no answer" without a single byte from
 * the browser, and every further rung burns its whole budget to learn the same
 * thing. Two consecutive silent attempts are therefore taken as "the media stack is
 * wedged": the ladder stops, the panel asks for a full restart of Obsidian, and
 * about half a minute of dead waiting disappears from the log.
 *
 * An attempt that *answers* — even with `NotReadableError` — resets the streak: a
 * refusal is information, silence is not.
 *
 * ## Why one chain at a time (0.8.9)
 *
 * A fast second open used to start a rival ladder while the first was still waiting
 * for a device that never answers, so two chains competed for the same camera.
 * `SingleFlight` collapses a concurrent request onto the running chain — the shape
 * `PtzQueue` already uses for wheel input.
 */

/**
 * The base deadline the ladder budgets are scaled against.
 *
 * Fifteen seconds: it is what a cold laptop camera needed in 0.8.6, and it stays
 * the reference for `attemptBudgetFor`. No rung uses it verbatim any more — the
 * first rung is `safe-start` at ten seconds.
 */
export const FIRST_ATTEMPT_TIMEOUT_MS = 15000;

/**
 * The nominal value of the plain fallback rung.
 *
 * Kept as a published constant because `OPEN_TIMEOUT_MS` and the tests refer to it;
 * every rung has its own budget in `ATTEMPT_BUDGETS` since 0.8.9.
 */
export const FALLBACK_ATTEMPT_TIMEOUT_MS = 10000;

/**
 * The fallback budget as a share of the base, so a caller that passes its own
 * smaller deadline keeps the same proportions instead of waiting ten real seconds.
 */
export const FALLBACK_BUDGET_SHARE = FALLBACK_ATTEMPT_TIMEOUT_MS / FIRST_ATTEMPT_TIMEOUT_MS;

/**
 * The resolution the first rung asks for.
 *
 * 1280×720 at 30 fps: the cheapest thing every UVC driver can start. The configured
 * resolution is negotiated afterwards on the live track, which is the whole point
 * of 0.8.10.
 */
export const SAFE_START_WIDTH = 1280;
export const SAFE_START_HEIGHT = 720;

/**
 * The resolution the backup rungs ask for.
 *
 * The same 720p: a driver that will not start the configured resolution still
 * starts this, and a photo of a cartridge on a desk is useful at 720p — a session
 * that never begins is not.
 */
export const BACKUP_WIDTH = SAFE_START_WIDTH;
export const BACKUP_HEIGHT = SAFE_START_HEIGHT;

/**
 * How long the renegotiation to the configured resolution may take.
 *
 * Eight seconds. The track is already streaming, so this is not a cold start; a
 * driver that has not renegotiated by then is not going to, and the session
 * continues at 720p.
 */
export const UPGRADE_TIMEOUT_MS = 8000;

/**
 * How many alternative cameras the `other` rungs may try.
 *
 * Two. A machine with a laptop camera and one USB camera has exactly one
 * alternative, and going through six virtual devices would spend the whole budget
 * on drivers that were never going to work.
 */
export const MAX_ALTERNATIVE_ATTEMPTS = 2;

/**
 * How many silent attempts in a row mean "the media stack is wedged".
 *
 * Two. The sessions in issues #4–#11 never show a third attempt answering after
 * two silent ones, and each further rung costs its full budget to confirm it.
 */
export const WEDGE_TIMEOUT_STREAK = 2;

/**
 * How long the media stack is left alone between two attempts.
 *
 * A UVC node needs a moment after a failed start before the next `getUserMedia`
 * is accepted; the session in issues #4–#7 shows consecutive attempts on a wedged
 * stack answering instantly with nothing. Half a second, then the device is
 * re-enumerated.
 */
export const SETTLE_DELAY_MS = 500;

/**
 * The nominal deadline of each rung, before scaling.
 *
 * `safe-start` is cheap and gets ten seconds — more than enough for 720p on a cold
 * sensor. `bare` is the last resort and should not hold the panel for another ten.
 */
export const ATTEMPT_BUDGETS: Record<StreamAttemptId, number> = {
	"safe-start": 10000,
	device: 10000,
	"device-low": 8000,
	other: 8000,
	bare: 5000,
};

/**
 * The deadline for one attempt.
 *
 * Index 0 is the cold start and gets the whole base budget; later attempts get the
 * fixed fallback budget, scaled down when the caller passes a smaller base. The
 * result is never below 1 ms, so a ladder can never spin without waiting at all.
 *
 * Kept for callers that reason in "first attempt versus retries"; the ladder itself
 * uses `attemptBudgetFor`, which knows every rung.
 */
export function attemptBudget(index: number, baseMs: number): number {
	const base = Number.isFinite(baseMs) && baseMs > 0 ? baseMs : FIRST_ATTEMPT_TIMEOUT_MS;
	if (index <= 0) return Math.round(base);
	const scaled = Math.round(base * FALLBACK_BUDGET_SHARE);
	return Math.max(1, Math.min(FALLBACK_ATTEMPT_TIMEOUT_MS, scaled));
}

/**
 * The deadline for one rung of the ladder.
 *
 * A caller that passes the shipped 15 s base gets the nominal budgets verbatim
 * (10 / 10 / 8 / 8 / 5). A caller that passes a few milliseconds — every unit test
 * does — gets the same shape compressed into that base, so a test ladder still
 * finishes instantly instead of waiting half a minute.
 */
export function attemptBudgetFor(id: StreamAttemptId, baseMs: number): number {
	const base = Number.isFinite(baseMs) && baseMs > 0 ? baseMs : FIRST_ATTEMPT_TIMEOUT_MS;
	const nominal = ATTEMPT_BUDGETS[id] ?? FALLBACK_ATTEMPT_TIMEOUT_MS;
	if (base >= FIRST_ATTEMPT_TIMEOUT_MS) return nominal;
	return Math.max(1, Math.round((base * nominal) / FIRST_ATTEMPT_TIMEOUT_MS));
}

/** what `openStream` would have asked for */
export interface OpenStreamOptions {
	deviceId?: string;
	width: number;
	height: number;
	/**
	 * The other cameras the machine reports, most useful first.
	 *
	 * Passed in by the caller because listing devices is a `navigator` call and this
	 * module stays free of it. The ladder refreshes the list between attempts through
	 * `SettleHook` and falls back to this snapshot when no hook is given.
	 */
	alternatives?: AlternativeDevice[];
}

/** a camera the `other` rung may try: the id as the browser reports it, and its label */
export interface AlternativeDevice {
	deviceId: string;
	label: string;
}

/** the browser's own words, kept verbatim for the report and the notice */
export interface CameraFailure {
	/** `OverconstrainedError`, `NotReadableError`, `Timeout`, … */
	name: string;
	message: string;
}

/** which family of problems a failure belongs to, for the hint in the UI */
export type CameraFailureKind =
	| "permission"
	| "constraints"
	| "device"
	| "missing"
	| "timeout"
	| "unknown";

/** one attempt, and what came of it, kept for the diagnostics report */
export interface AttemptLog {
	/** `safe-start`, `device`, `device-low`, `other` or `bare` */
	id: string;
	/** `ok`, `error` or `timeout` */
	outcome: string;
	/** the failure name, or what the attempt produced */
	detail: string;
	/** the browser's own message for a failure, empty otherwise */
	message: string;
	/** how long this attempt took, in milliseconds */
	afterMs: number;
	/** the constraint set as it was sent, with the device id shortened */
	constraints: string;
}

/** the rungs of the ladder, most specific first */
export type StreamAttemptId = "safe-start" | "device" | "device-low" | "other" | "bare";

/** one set of constraints to try */
export interface StreamAttempt {
	id: StreamAttemptId;
	constraints: MediaStreamConstraints;
	/** the device this rung pins, when it pins one; used for the masked debug field */
	device?: string;
	/** the label of a backup camera, so the status line can name it */
	label?: string;
}

/**
 * What a caller is told when an attempt starts.
 *
 * Deliberately small and already safe to print: the device id arrives shortened to
 * eight characters, so neither the status line nor the debug event has to run it
 * through `shortenDeviceId` again — and neither can accidentally get the full one.
 */
export interface AttemptProgress {
	/** 1-based number of this attempt inside one open; the first one is 1 */
	index: number;
	/** how many attempts this cycle may run; a permission failure stops earlier */
	total: number;
	/** the rung of the ladder */
	mode: StreamAttemptId;
	/** the device id, eight characters and an ellipsis, or `none` */
	device: string;
	/** the deadline this attempt was given, in milliseconds */
	budgetMs: number;
	/** the label of a backup camera, present only for the `other` rung */
	label?: string;
}

/**
 * The payload of one `attempt_start` debug event.
 *
 * Separate from the interface because the buffer only accepts flat values: number,
 * mode and a masked device id answer "which attempt failed and what did it ask
 * for" without a nested object that the report formatter would have to flatten.
 */
export function attemptStartData(progress: AttemptProgress): Record<string, string | number> {
	const data: Record<string, string | number> = {
		attempt: progress.index,
		of: progress.total,
		mode: progress.mode,
		device: progress.device,
		budget: Math.round(progress.budgetMs),
	};
	if (progress.label) data.label = progress.label.slice(0, 60);
	return data;
}

/** the payload of one `resolution_upgrade` debug event, ok or failed */
export function upgradeEventData(report: UpgradeReport): Record<string, string | number> {
	const data: Record<string, string | number> = {
		status: report.status,
		width: report.width,
		height: report.height,
		fps: report.fps,
		tookMs: report.afterMs,
	};
	if (report.error) {
		data.name = report.error.name.slice(0, 60);
		data.message = report.error.message.slice(0, 160);
	}
	return data;
}

/** what the caller may do between two attempts */
export interface SettleContext {
	/** how many attempts have failed so far */
	failed: number;
	/** the rung that just failed */
	mode: StreamAttemptId;
	/** its device, already shortened for display */
	device: string;
	/**
	 * The same device, unmasked, so the hook can leave it out of the fresh list.
	 * Never reaches a debug event: those carry `device` only.
	 */
	rawDeviceId?: string;
}

/**
 * Called after a failed attempt and before the next one.
 *
 * The implementation stops whatever is left of the previous attempt, waits
 * `SETTLE_DELAY_MS` and re-enumerates the cameras; returning `null` means "nothing
 * changed", an array replaces the alternatives the `other` rungs will use.
 *
 * Injected rather than implemented here because enumerating devices is a
 * `navigator` call: this module is unit tested without a browser.
 */
export type SettleHook = (context: SettleContext) => Promise<AlternativeDevice[] | null>;

export type FallbackResult =
	| { status: "ok"; stream: MediaStream; attempts: AttemptLog[] }
	| { status: "error"; failure: CameraFailure; attempts: AttemptLog[] }
	| {
			status: "busy";
			failure: CameraFailure;
			attempts: AttemptLog[];
			afterMs: number;
			/** true when no attempt answered at all: the media stack is wedged */
			wedge: boolean;
			/** the rungs the early exit left untried, in ladder order */
			unfinished: StreamAttemptId[];
	  }
	| { status: "in-use"; failure: CameraFailure; attempts: AttemptLog[]; afterMs: number };

/** what one attempt produced */
type AttemptResult =
	| { kind: "ok"; stream: MediaStream; afterMs: number }
	| { kind: "failure"; failure: CameraFailure; afterMs: number }
	| { kind: "timeout"; afterMs: number };

/**
 * Reads `name` and `message` off a thrown value.
 *
 * A DOMException carries both, but the value that reaches a `catch` is typed
 * `unknown` and may also be a plain string or an object from a driver shim, so it
 * is narrowed instead of asserted.
 */
export function describeCameraError(error: unknown): CameraFailure {
	const record = asRecord(error);
	if (!record) return { name: "Error", message: String(error) };

	const name = stringIn(record, "name");
	const message = stringIn(record, "message");
	if (name || message) return { name: name ?? "Error", message: message ?? "" };
	return { name: "Error", message: String(error) };
}

/** a synthetic failure, used when the deadline expires without an answer */
export function timeoutFailure(afterMs: number): CameraFailure {
	return { name: "Timeout", message: "no answer from getUserMedia after " + afterMs + " ms" };
}

/**
 * What Chromium says when the camera is held by another process.
 *
 * Two spellings, deliberately matched by text rather than by name alone:
 *
 * - `AbortError` / "Timeout starting video source tookMs=10057" — the stream was
 *   started and then aborted while the device never delivered a frame, which is
 *   what another application holding the UVC node looks like from inside the page;
 * - `NotReadableError` / "Could not start video source" — the open itself was
 *   refused because the device is claimed.
 *
 * Both are matched case-insensitively and anywhere in the message, because the
 * exact wording has changed between Chromium builds and Electron versions.
 */
export const CAMERA_BUSY_PATTERN = /(timeout starting video source|could not start video source)/i;

/**
 * Whether a failure says "another application holds the camera".
 *
 * `NotReadableError` and its legacy spelling `TrackStartError` mean exactly that in
 * Chromium, and the DEVICE family is already classified from them. The one case
 * that has to be recognised by text is `AbortError`: on its own it also means "the
 * page navigated away", but `AbortError` carrying "Timeout starting video source"
 * is the start-up abort a claimed UVC node produces — the signature reported in
 * issue #3.
 *
 * The check is intentionally narrow: it never upgrades a synthetic `Timeout`, so an
 * ordinary slow camera keeps its own hint and its own wording.
 */
export function isCameraBusyFailure(failure: CameraFailure): boolean {
	const name = failure.name ?? "";
	if (name === "NotReadableError" || name === "TrackStartError") return true;
	return CAMERA_BUSY_PATTERN.test(failure.message ?? "");
}

/**
 * Which family a failure belongs to.
 *
 * The names are the ones Chromium actually throws, including the two legacy
 * spellings (`PermissionDeniedError`, `TrackStartError`) that some Chromium builds
 * still use for the same conditions.
 */
export function classifyCameraFailure(name: string): CameraFailureKind {
	switch (name) {
		case "NotAllowedError":
		case "PermissionDeniedError":
		case "SecurityError":
			return "permission";
		case "OverconstrainedError":
		case "ConstraintNotSatisfiedError":
		case "TypeError":
			return "constraints";
		case "NotReadableError":
		case "TrackStartError":
		case "AbortError":
			return "device";
		case "NotFoundError":
		case "DevicesNotFoundError":
			return "missing";
		case "Timeout":
			return "timeout";
		default:
			return "unknown";
	}
}

/**
 * Whether a cheaper ask is worth trying.
 *
 * Permission is the one case where retrying is pointless and rude: the browser
 * will refuse again without a prompt, so the user gets the hint about Windows
 * privacy settings immediately instead of after two more failures.
 *
 * A busy camera is retried: the other process may release the device between two
 * attempts, and a fallback that succeeds is a session that starts.
 */
export function shouldRetryWithFallback(name: string): boolean {
	const kind = classifyCameraFailure(name);
	return kind === "constraints" || kind === "device" || kind === "missing" || kind === "timeout";
}

/** the fixed part of the ladder, before the backup rungs are known */
function fixedAttempts(options: OpenStreamOptions): StreamAttempt[] {
	const safeStart: MediaTrackConstraints = {
		width: { ideal: SAFE_START_WIDTH },
		height: { ideal: SAFE_START_HEIGHT },
		frameRate: { ideal: 30 },
	};
	if (options.deviceId) safeStart.deviceId = { exact: options.deviceId };

	const device: MediaTrackConstraints = options.deviceId
		? { deviceId: { exact: options.deviceId } }
		: {};
	const deviceLow: MediaTrackConstraints = {
		width: { ideal: BACKUP_WIDTH },
		height: { ideal: BACKUP_HEIGHT },
	};
	if (options.deviceId) deviceLow.deviceId = { exact: options.deviceId };

	return [
		{ id: "safe-start", constraints: { audio: false, video: safeStart }, device: options.deviceId },
		{ id: "device", constraints: { audio: false, video: device }, device: options.deviceId },
		{ id: "device-low", constraints: { audio: false, video: deviceLow }, device: options.deviceId },
	];
}

/**
 * The ladder of attempts, most specific first.
 *
 * 1. `safe-start` — the device at 1280×720@30. Cheap, and the only rung that
 *    touches a cold sensor. The configured resolution is negotiated on the live
 *    track afterwards (`upgradeToTargetResolution`), never by reopening the device.
 * 2. `device` — the device only, no resolution constraint at all. A driver that
 *    refuses every explicit size still streams at whatever it can.
 * 3. `device-low` — the same device at 1280×720 explicitly, for a driver that
 *    wants a size but cannot do the configured one.
 * 4. `other` — each alternative camera, at most `MAX_ALTERNATIVE_ATTEMPTS`, added
 *    by `openWithFallback` once the fixed rungs are exhausted and the device list
 *    has been refreshed.
 * 5. `bare` — `video: true`, no device pinned. Last resort for a driver that
 *    refuses every constraint set.
 *
 * This function returns the fixed part only; `openWithFallback` appends the backup
 * rungs, because their list comes from a fresh enumeration rather than from the
 * arguments.
 */
export function buildStreamAttempts(options: OpenStreamOptions): StreamAttempt[] {
	return fixedAttempts(options);
}

/** one `other` rung: an alternative camera at the backup resolution */
export function buildAlternativeAttempt(alternative: AlternativeDevice): StreamAttempt {
	return {
		id: "other",
		constraints: {
			audio: false,
			video: {
				deviceId: { exact: alternative.deviceId },
				width: { ideal: BACKUP_WIDTH },
				height: { ideal: BACKUP_HEIGHT },
			},
		},
		device: alternative.deviceId,
		label: alternative.label,
	};
}

/** the last rung: any camera at all */
export function buildBareAttempt(): StreamAttempt {
	return { id: "bare", constraints: { audio: false, video: true } };
}

/** the device id as it may appear in a bug report: eight characters and an ellipsis */
export function shortenDeviceId(deviceId: string): string {
	const value = (deviceId ?? "").trim();
	if (!value) return "none";
	if (value.length <= 8) return value + "…";
	return value.slice(0, 8) + "…";
}

/**
 * A constraint set in one readable line for the log.
 *
 * The `deviceId` is shortened on the way out: it is a per-session hash of the
 * hardware, not a secret, but a full one is 64 characters of noise in every line
 * and says nothing more than the eight characters do. Nothing here reads a note,
 * a path or a label — a bug report must not carry the user's content.
 */
export function describeConstraints(constraints: MediaStreamConstraints): string {
	if (constraints.video === true) return "video: true (any camera)";
	const video = asRecord(constraints.video);
	if (!video) return "video: none";

	const parts: string[] = [];
	const exact = stringIn(asRecord(video.deviceId), "exact");
	parts.push(exact ? "deviceId:" + shortenDeviceId(exact) : "device: wildcard");

	const width = numberIn(asRecord(video.width), "ideal");
	const height = numberIn(asRecord(video.height), "ideal");
	if (width && height) parts.push(width + "×" + height + " ideal");
	else if (width) parts.push("width " + width + " ideal");
	else if (height) parts.push("height " + height + " ideal");

	const fps = numberIn(asRecord(video.frameRate), "ideal");
	if (fps) parts.push(fps + " fps");

	return "video: " + parts.join(", ");
}

/**
 * Stops every track of a stream, quietly.
 *
 * A stream that arrives after its attempt was abandoned must be released at once:
 * a UVC driver that still holds a device refuses the next attempt, which is how a
 * slow camera turns into a "camera busy" report. `stop()` is idempotent, and a
 * failure to stop one track must not skip the others.
 */
export function stopTracksQuietly(stream: MediaStream | null | undefined): void {
	if (!stream) return;
	let tracks: MediaStreamTrack[] = [];
	try {
		tracks = stream.getTracks();
	} catch {
		return;
	}
	for (const track of tracks) {
		try {
			track.stop();
		} catch {
			/* already stopped */
		}
	}
}

// ------------------------------------------------------------------ resolution upgrade

/**
 * The part of a video track the upgrade touches.
 *
 * Narrowed to two methods so a test can hand in a plain object: `applyConstraints`
 * is the renegotiation, `getSettings` is the only honest source for "what the
 * driver really granted".
 */
export interface TrackLike {
	applyConstraints?: (constraints: MediaTrackConstraints) => Promise<void>;
	getSettings?: () => MediaTrackSettings;
}

/** the part of a stream the upgrade touches */
export interface StreamLike {
	getVideoTracks?: () => TrackLike[];
}

/** what a renegotiation produced, with the settings the track ended up at */
export interface UpgradeReport {
	/** `ok` upgraded, `failed` stayed at the safe resolution, `skipped` nothing to do */
	status: "ok" | "failed" | "skipped";
	width: number;
	height: number;
	fps: number;
	afterMs: number;
	/** the browser's words, present only when the status is `failed` */
	error?: CameraFailure;
}

/** width, height and frame rate as the live track reports them right now */
function trackSettingsOf(track: TrackLike | null): { width: number; height: number; fps: number } {
	let settings: Record<string, unknown> | null = null;
	try {
		settings = asRecord(track && track.getSettings ? track.getSettings() : null);
	} catch {
		settings = null;
	}
	const width = numberIn(settings, "width");
	const height = numberIn(settings, "height");
	const fps = numberIn(settings, "frameRate");
	return {
		width: width ?? 0,
		height: height ?? 0,
		fps: fps === undefined ? 0 : Math.round(fps),
	};
}

/**
 * Asks the already-open track for the configured resolution.
 *
 * This is the second half of `safe-start`, and the reason no `full` rung exists any
 * more: the device is open, so the driver is renegotiating a live stream instead of
 * starting a cold one at 4K — the operation that aborts in issues #4–#11.
 *
 * Three outcomes, and only one of them is a failure:
 *
 * - `ok` — `applyConstraints` resolved and the track reports the new size;
 * - `failed` — it threw or did not answer within `UPGRADE_TIMEOUT_MS`. The stream is
 *   **not** stopped and no fallback rung runs: 720p that works beats 4K that does not;
 * - `skipped` — there is nothing to do: no video track, no `applyConstraints`, or the
 *   configured resolution is not larger than the safe start.
 *
 * Never throws, and never checks `navigator`: the caller passes the stream it just
 * opened.
 */
export async function upgradeToTargetResolution(
	stream: StreamLike | null,
	target: { width: number; height: number },
	timeoutMs: number = UPGRADE_TIMEOUT_MS,
): Promise<UpgradeReport> {
	const started = performance.now();
	const elapsed = (): number => Math.round(performance.now() - started);

	let track: TrackLike | null = null;
	try {
		const tracks = stream?.getVideoTracks?.() ?? [];
		track = tracks.length ? tracks[0] : null;
	} catch {
		track = null;
	}

	const before = trackSettingsOf(track);
	const skip = (): UpgradeReport => ({
		status: "skipped",
		width: before.width,
		height: before.height,
		fps: before.fps,
		afterMs: elapsed(),
	});

	if (!track || typeof track.applyConstraints !== "function") return skip();
	// the configured size is not larger than the safe start: nothing to negotiate
	if (target.width <= SAFE_START_WIDTH && target.height <= SAFE_START_HEIGHT) return skip();

	const constraints: MediaTrackConstraints = {
		width: { ideal: target.width },
		height: { ideal: target.height },
	};

	const settled = (async (): Promise<CameraFailure | null> => {
		try {
			await track.applyConstraints?.(constraints);
			return null;
		} catch (error) {
			return describeCameraError(error);
		}
	})();

	let timer: number | undefined;
	const deadline = new Promise<CameraFailure>((resolve) => {
		timer = globalThis.setTimeout(() => {
			resolve({
				name: "Timeout",
				message: "no answer from applyConstraints after " + Math.round(timeoutMs) + " ms",
			});
		}, timeoutMs) as unknown as number;
	});

	const failure = await Promise.race([settled, deadline]);
	if (timer !== undefined) globalThis.clearTimeout(timer);

	const after = trackSettingsOf(track);
	const report: UpgradeReport = {
		status: failure ? "failed" : "ok",
		// a driver that does not report settings keeps the size it had
		width: after.width || before.width,
		height: after.height || before.height,
		fps: after.fps || before.fps,
		afterMs: elapsed(),
	};
	if (failure) report.error = failure;
	return report;
}

/**
 * Whether two silent attempts in a row should end the ladder.
 *
 * Separate and pure so the rule is readable and testable on its own: it is a count
 * of consecutive timeouts, not of failures, because a refusal is an answer.
 */
export function isWedged(streak: number): boolean {
	return streak >= WEDGE_TIMEOUT_STREAK;
}

/**
 * One opening chain at a time.
 *
 * A second `open()` while the first is still waiting does not start a rival
 * ladder: it joins the running one and resolves with its result. The session in
 * issues #4–#7 shows what the alternative costs — two ladders fought over the same
 * wedged camera, their `attempt_start` events interleaved, and every attempt made
 * the other slower.
 *
 * The same shape as `PtzQueue`: sum the input, act once. Here the "input" is a
 * request rather than a click, so the coalesced caller gets the outcome instead of
 * a silent drop.
 */
export class SingleFlight<T> {
	private current: Promise<T> | null = null;
	private joins = 0;

	/** true while a chain is running */
	get active(): boolean {
		return this.current !== null;
	}

	/** how many requests have been collapsed onto a running chain so far */
	get coalesced(): number {
		return this.joins;
	}

	/**
	 * Runs `factory`, or joins the chain that is already running.
	 *
	 * `joined` tells the caller whether it started the chain, which is what decides
	 * if the `open_coalesced` debug event is worth recording.
	 */
	run(factory: () => Promise<T>): { promise: Promise<T>; joined: boolean } {
		if (this.current) {
			this.joins += 1;
			return { promise: this.current, joined: true };
		}

		/*
		 * The factory is started synchronously: a caller that runs a chain and a caller
		 * that joins it must observe the same promise, and a chain that throws before its
		 * first await still has to release the slot. A synchronous throw is turned into a
		 * rejected promise so the `finally` below always runs.
		 */
		let started: Promise<T>;
		try {
			started = factory();
		} catch (error) {
			started = Promise.reject(error);
		}

		let promise: Promise<T>;
		promise = started.finally(() => {
			if (this.current === promise) this.current = null;
		});
		this.current = promise;
		return { promise, joined: false };
	}
}

/**
 * Runs one attempt against the deadline.
 *
 * `getUserMedia` cannot be cancelled, so a late answer is handed to `onLateStream`
 * and stopped there: otherwise a camera that took sixteen seconds would stay
 * locked and invisible after the retry already succeeded elsewhere.
 */
async function runAttempt(
	attempt: StreamAttempt,
	open: (constraints: MediaStreamConstraints) => Promise<MediaStream>,
	timeoutMs: number,
	onLateStream: (stream: MediaStream) => void,
): Promise<AttemptResult> {
	const started = performance.now();
	const elapsed = (): number => Math.round(performance.now() - started);

	const settled = open(attempt.constraints).then(
		(stream): AttemptResult => ({ kind: "ok", stream, afterMs: elapsed() }),
		(error: unknown): AttemptResult => ({ kind: "failure", failure: describeCameraError(error), afterMs: elapsed() }),
	);

	let timer: number | undefined;
	const deadline = new Promise<AttemptResult>((resolve) => {
		timer = globalThis.setTimeout(() => {
			resolve({ kind: "timeout", afterMs: elapsed() });
		}, timeoutMs) as unknown as number;
	});

	const outcome = await Promise.race([settled, deadline]);
	if (timer !== undefined) globalThis.clearTimeout(timer);

	/*
	 * The handler is attached on every timed-out attempt, not only when the caller
	 * wants to know: a stream that lands later owns the device until it is stopped,
	 * and an unhandled rejection from the abandoned promise would surface in the
	 * console as a plugin error.
	 */
	if (outcome.kind === "timeout") {
		void settled.then(
			(late) => {
				if (late.kind === "ok") onLateStream(late.stream);
			},
			() => {
				/* the browser refused after the deadline: nothing to release */
			},
		);
	}

	return outcome;
}

/**
 * The retry ladder in action.
 *
 * Every rung has its own budget (`ATTEMPT_BUDGETS`), scaled down when the caller
 * passes a smaller base. After each failure the `settle` hook may stop what is
 * left of the attempt, wait and hand back a fresh device list — that is how a
 * replugged camera or a released device is picked up mid-cycle.
 *
 * `onAttempt` is called before each attempt is sent, so the caller can put the
 * attempt number on screen and into the debug buffer. Both callbacks are wrapped:
 * reporting is cosmetic and must never break a ladder the user is waiting on.
 *
 * Two rules decide the verdict:
 *
 * - a busy camera is remembered: the first attempt carrying the "claimed by another
 *   process" signature decides it, even when later attempts merely ran out of time;
 * - two silent attempts in a row end the ladder, because a wedged media stack never
 *   answers again and every further rung only burns its budget (0.8.10).
 */
export async function openWithFallback(
	options: OpenStreamOptions,
	open: (constraints: MediaStreamConstraints) => Promise<MediaStream>,
	timeoutMs: number,
	onLateStream?: (stream: MediaStream) => void,
	onAttempt?: (progress: AttemptProgress) => void,
	settle?: SettleHook,
): Promise<FallbackResult> {
	const release = onLateStream ?? stopTracksQuietly;
	const primary = shortenDeviceId(options.deviceId ?? "");
	const queue: StreamAttempt[] = fixedAttempts(options);
	let alternatives: AlternativeDevice[] = (options.alternatives ?? []).slice();

	const log: AttemptLog[] = [];
	let lastFailure: CameraFailure = { name: "Error", message: "no attempt was made" };
	let busyFailure: CameraFailure | null = null;
	let waitedMs = 0;
	let tailBuilt = false;
	let index = 0;
	let silentStreak = 0;
	let earlyExit = false;

	/** the pinned camera is never offered as its own backup */
	const usableAlternatives = (list: AlternativeDevice[]): AlternativeDevice[] =>
		list.filter((item) => item.deviceId && item.deviceId !== options.deviceId);

	/** the rungs this cycle never got to, in the order they would have run */
	const unfinishedRungs = (): StreamAttemptId[] => {
		const remaining: StreamAttemptId[] = queue.map((attempt) => attempt.id);
		if (!tailBuilt) {
			for (let i = 0; i < Math.min(usableAlternatives(alternatives).length, MAX_ALTERNATIVE_ATTEMPTS); i += 1) {
				remaining.push("other");
			}
			remaining.push("bare");
		}
		return remaining;
	};

	while (true) {
		if (!queue.length) {
			if (tailBuilt) break;
			tailBuilt = true;
			for (const alternative of usableAlternatives(alternatives).slice(0, MAX_ALTERNATIVE_ATTEMPTS)) {
				queue.push(buildAlternativeAttempt(alternative));
			}
			queue.push(buildBareAttempt());
			if (!queue.length) break;
		}

		const attempt = queue.shift();
		if (!attempt) break;
		index += 1;

		const constraints = describeConstraints(attempt.constraints);
		const budget = attemptBudgetFor(attempt.id, timeoutMs);
		const pendingTail = tailBuilt
			? 0
			: Math.min(usableAlternatives(alternatives).length, MAX_ALTERNATIVE_ATTEMPTS) + 1;

		if (onAttempt) {
			const progress: AttemptProgress = {
				index,
				total: index + queue.length + pendingTail,
				mode: attempt.id,
				device: attempt.device ? shortenDeviceId(attempt.device) : primary,
				budgetMs: budget,
			};
			if (attempt.label) progress.label = attempt.label;
			try {
				onAttempt(progress);
			} catch {
				/* progress reporting is cosmetic, the attempt matters more */
			}
		}

		const outcome = await runAttempt(attempt, open, budget, release);

		if (outcome.kind === "ok") {
			log.push({
				id: attempt.id,
				outcome: "ok",
				detail: "stream opened",
				message: "",
				afterMs: outcome.afterMs,
				constraints,
			});
			return { status: "ok", stream: outcome.stream, attempts: log };
		}

		if (outcome.kind === "timeout") {
			silentStreak += 1;
			lastFailure = timeoutFailure(outcome.afterMs);
			waitedMs = outcome.afterMs;
			log.push({
				id: attempt.id,
				outcome: "timeout",
				detail: "Timeout",
				message: lastFailure.message + " (budget " + budget + " ms)",
				afterMs: outcome.afterMs,
				constraints,
			});

			/*
			 * Two silent attempts in a row mean the media stack is wedged: no further
			 * rung has ever answered after that point, and each of them would cost its
			 * whole budget to confirm the same silence.
			 */
			if (isWedged(silentStreak)) {
				earlyExit = true;
				break;
			}
		} else {
			// a refusal is an answer, so the silence counter starts over
			silentStreak = 0;
			lastFailure = outcome.failure;
			// the first claimed-device signature decides the verdict for the whole cycle
			if (!busyFailure && isCameraBusyFailure(outcome.failure)) busyFailure = outcome.failure;
			log.push({
				id: attempt.id,
				outcome: "error",
				detail: outcome.failure.name,
				message: outcome.failure.message,
				afterMs: outcome.afterMs,
				constraints,
			});
			if (!shouldRetryWithFallback(outcome.failure.name)) break;
		}

		// nothing left to try after this one: no point settling the device
		if (!queue.length && tailBuilt) break;

		if (settle) {
			try {
				const fresh = await settle({
					failed: log.length,
					mode: attempt.id,
					device: attempt.device ? shortenDeviceId(attempt.device) : primary,
					rawDeviceId: attempt.device ?? options.deviceId,
				});
				if (fresh) alternatives = fresh;
			} catch {
				/* a settle hook that fails must not end the cycle early */
			}
		}
	}

	if (busyFailure) {
		return { status: "in-use", failure: busyFailure, attempts: log, afterMs: waitedMs };
	}

	const wedge = earlyExit || (log.length > 0 && log.every((attempt) => attempt.outcome === "timeout"));
	if (lastFailure.name === "Timeout" || wedge) {
		const failure = lastFailure.name === "Timeout" ? lastFailure : timeoutFailure(waitedMs);
		return {
			status: "busy",
			failure,
			attempts: log,
			afterMs: waitedMs,
			wedge,
			unfinished: earlyExit ? unfinishedRungs() : [],
		};
	}
	return { status: "error", failure: lastFailure, attempts: log };
}

/** `safe-start:ok, device:OverconstrainedError` — one line for the report */
export function describeAttempts(attempts: AttemptLog[]): string {
	return attempts.map((attempt) => attempt.id + ":" + attempt.outcome).join(", ");
}
