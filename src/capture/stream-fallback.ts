import { asRecord, numberIn, stringIn } from "./media";

/**
 * Opening the camera: one device, one request, thirty seconds.
 *
 * ## What this module used to be, and why it is not that any more (0.8.16)
 *
 * Until 0.8.15 this file held a fallback ladder: `safe-start`, `device`,
 * `device-low`, up to two backup cameras and a final `bare` rung, with an early
 * exit after two silent attempts ("the media stack is wedged"). It was built from
 * the reports in issues #4–#11, where every attempt against a claimed or stuck UVC
 * node was silent, and where stopping after two silences removed half a minute of
 * dead waiting.
 *
 * Issue #12 and the live machine behind it broke that reasoning. On a Windows
 * laptop Obsidian lights the camera indicator and then never answers
 * `getUserMedia` inside the budget — while the same camera answers in Edge. The
 * ladder turned that into a sequence of activations of different cameras, which
 * made the first, informative attempt impossible to read: by the time the user
 * looked at the log, four attempts against three devices had run, and the question
 * "would the first one have answered at 16.7 s, like Electron issue #23281?"
 * could not be answered at all.
 *
 * So the user approved a different contract, and it is the one implemented here:
 *
 * - **one** attempt, against **the selected camera only**;
 * - the attempt is `safe-start`: `deviceId exact`, 1280×720 ideal, 30 fps,
 *   `audio: false` — the cheap ask every driver can start;
 * - the budget is **thirty seconds**, because a slow renderer needs longer than the
 *   ten seconds the ladder gave, and because silence now has to be *measured*, not
 *   inferred from a second silence;
 * - no fallback of any kind: no other device, no `device-low`, no `bare`, no retry.
 *   A repeat happens only when the user asks for one;
 * - after a successful open the configured resolution is negotiated on the live
 *   track (`upgradeToTargetResolution`), and a failed negotiation keeps the 720p
 *   session rather than losing it.
 *
 * The module is still pure: no `navigator`, no `window`, no timers of its own. The
 * caller passes the `getUserMedia` it wants driven, which is what makes the whole
 * contract testable in node.
 */

/**
 * The budget of the single open.
 *
 * Thirty seconds. Electron issue #23281 is a `getUserMedia` that resolved after
 * 16761 ms, which the old ten second rung could never have seen; the window has to
 * be longer than the slowest answer that is still worth waiting for, and a manual
 * action makes a long wait acceptable — the user asked for this open, and the
 * status line says what is happening.
 */
export const SINGLE_ATTEMPT_TIMEOUT_MS = 30000;

/**
 * The resolution the single attempt asks for.
 *
 * 1280×720 at 30 fps: the cheapest thing every UVC driver can start. The configured
 * resolution is negotiated afterwards on the live track.
 */
export const SAFE_START_WIDTH = 1280;
export const SAFE_START_HEIGHT = 720;
export const SAFE_START_FPS = 30;

/**
 * How long the renegotiation to the configured resolution may take.
 *
 * Eight seconds. The track is already streaming, so this is not a cold start; a
 * driver that has not renegotiated by then is not going to, and the session
 * continues at 720p. Unchanged from 0.8.10.
 */
export const UPGRADE_TIMEOUT_MS = 8000;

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
	/** always `safe-start` since 0.8.16, kept for the report format */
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

/** what the single attempt is asked to open */
export interface ManualOpenOptions {
	/** the selected camera; absent means the system default camera */
	deviceId?: string;
	/** the resolution the session should end up at */
	width: number;
	height: number;
}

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
 * - `AbortError` / "Timeout starting video source" — the stream was started and
 *   then aborted while the device never delivered a frame;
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
 * The check is intentionally narrow: it never upgrades our own synthetic `Timeout`,
 * so a camera that simply did not answer keeps its own sentence and its own hint.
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
 * spellings (`PermissionDeniedError`, `TrackStartError`) that some builds still use
 * for the same conditions.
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
 * and says nothing more than the eight characters do.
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
 * a UVC driver that still holds a device refuses the next open. `stop()` is
 * idempotent, and a failure to stop one track must not skip the others.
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

/**
 * The one constraint set of the single attempt.
 *
 * `audio: false` on purpose: requesting a microphone for a photo adds a permission
 * prompt and slows the start. The size and the frame rate are `ideal`, so a driver
 * that cannot do 720p still opens at whatever it can; only the device is pinned,
 * and only when the panel actually has one selected.
 */
export function buildSafeStartAttempt(options: ManualOpenOptions): MediaStreamConstraints {
	const video: MediaTrackConstraints = {
		width: { ideal: SAFE_START_WIDTH },
		height: { ideal: SAFE_START_HEIGHT },
		frameRate: { ideal: SAFE_START_FPS },
	};
	if (options.deviceId) video.deviceId = { exact: options.deviceId };
	return { audio: false, video };
}

export type SingleOpenResult =
	| { status: "ok"; stream: MediaStream; log: AttemptLog[] }
	| { status: "timeout"; failure: CameraFailure; afterMs: number; log: AttemptLog[] }
	| { status: "failed"; failure: CameraFailure; afterMs: number; log: AttemptLog[] }
	| { status: "cancelled"; log: AttemptLog[] };

export interface SingleOpenHandle {
	promise: Promise<SingleOpenResult>;
	/**
	 * Abandons the attempt.
	 *
	 * The Web API cannot cancel a pending `getUserMedia`, so this only decides what
	 * the plugin does with the answer: the attempt resolves as `cancelled` at once,
	 * and a stream that still arrives afterwards is stopped on the spot by
	 * `onLateStream` instead of being attached to a panel the user already switched
	 * off.
	 */
	cancel: () => void;
}

const IDLE_CANCEL = (): void => undefined;

/**
 * Runs the single attempt against its deadline.
 *
 * No retry, no second device, no ladder — that is the entire point of the change.
 * The three ways out are: the stream arrives (`ok`), the browser refuses
 * (`failed`, with its own name and message), or the deadline expires (`timeout`).
 * A fourth, `cancelled`, exists because the user can turn the camera off while the
 * request is pending, and the answer then has nowhere to go.
 *
 * `onLateStream` defaults to `stopTracksQuietly`: a stream that lands after the
 * deadline, or after a cancel, owns the device until it is stopped, and leaving it
 * running is what makes the *next* manual attempt fail.
 */
export function startSingleOpen(
	options: ManualOpenOptions,
	open: (constraints: MediaStreamConstraints) => Promise<MediaStream>,
	timeoutMs: number = SINGLE_ATTEMPT_TIMEOUT_MS,
	onLateStream?: (stream: MediaStream) => void,
): SingleOpenHandle {
	const budget = Number.isFinite(timeoutMs) && timeoutMs > 0 ? Math.round(timeoutMs) : SINGLE_ATTEMPT_TIMEOUT_MS;
	const constraints = buildSafeStartAttempt(options);
	const described = describeConstraints(constraints);
	const release = onLateStream ?? stopTracksQuietly;
	const started = performance.now();
	const elapsed = (): number => Math.round(performance.now() - started);

	let settled = false;
	let timer: number | undefined;
	let finish: (result: SingleOpenResult) => void = () => undefined;

	const promise = new Promise<SingleOpenResult>((resolve) => {
		finish = resolve;
	});

	const entry = (outcome: string, detail: string, message: string, afterMs: number): AttemptLog => ({
		id: "safe-start",
		outcome,
		detail,
		message,
		afterMs,
		constraints: described,
	});

	const settle = (result: SingleOpenResult): void => {
		if (settled) return;
		settled = true;
		if (timer !== undefined) globalThis.clearTimeout(timer);
		finish(result);
	};

	let request: Promise<MediaStream>;
	try {
		request = open(constraints);
	} catch (error) {
		const failure = describeCameraError(error);
		const afterMs = elapsed();
		settle({ status: "failed", failure, afterMs, log: [entry("error", failure.name, failure.message, afterMs)] });
		return { promise, cancel: IDLE_CANCEL };
	}

	void request.then(
		(stream) => {
			if (settled) {
				// the deadline or a cancel already answered: this stream owns the device
				release(stream);
				return;
			}
			const afterMs = elapsed();
			settle({ status: "ok", stream, log: [entry("ok", "stream opened", "", afterMs)] });
		},
		(error: unknown) => {
			if (settled) return;
			const failure = describeCameraError(error);
			const afterMs = elapsed();
			settle({
				status: "failed",
				failure,
				afterMs,
				log: [entry("error", failure.name, failure.message, afterMs)],
			});
		},
	);

	timer = globalThis.setTimeout(() => {
		const afterMs = elapsed();
		const failure = timeoutFailure(afterMs);
		settle({
			status: "timeout",
			failure,
			afterMs,
			log: [entry("timeout", "Timeout", failure.message + " (budget " + budget + " ms)", afterMs)],
		});
	}, budget) as unknown as number;

	return {
		promise,
		cancel: (): void => {
			settle({ status: "cancelled", log: [] });
		},
	};
}

/** `safe-start:ok` — one line for the report and the status line */
export function describeAttempts(attempts: AttemptLog[]): string {
	return attempts.map((attempt) => attempt.id + ":" + attempt.outcome).join(", ");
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
 * This is the second half of the single attempt, and the reason there is no `full`
 * rung: the device is open, so the driver is renegotiating a live stream instead of
 * starting a cold one at 4K.
 *
 * Three outcomes, and only one of them is a failure:
 *
 * - `ok` — `applyConstraints` resolved and the track reports the new size;
 * - `failed` — it threw or did not answer within `UPGRADE_TIMEOUT_MS`. The stream is
 *   **not** stopped and nothing is retried: 720p that works beats 4K that does not;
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

// ------------------------------------------------------------------ one open at a time

/**
 * One opening chain at a time.
 *
 * A second request while the first is still waiting does not start a rival open: it
 * joins the running one and resolves with its result. The session in issues #4–#7
 * shows what the alternative costs — two chains fought over the same camera, their
 * events interleaved, and every attempt made the other slower. Since 0.8.16 the
 * chain is a single request, so this is what stops a double click from sending two
 * `getUserMedia` calls for the same device.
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
	 * if the coalescing event is worth recording.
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
