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
 * ## Why the deadline is fifteen seconds now
 *
 * 0.8.5 shipped a ten second first attempt and a seven second one before that, and
 * a live test on a laptop still failed with
 * `Timeout — no answer from getUserMedia after 7002 ms`. A built-in laptop camera
 * next to an Insta360 Link has to share the UVC stack: switching a camera out of a
 * vendor mode, waking a cold sensor and renegotiating the link width routinely
 * takes longer than ten seconds on battery. The first attempt therefore gets
 * fifteen seconds, which is the only attempt that pays the cold start, and each
 * fallback gets ten, because by then the device has already been woken once.
 *
 * ## Why the ladder reports what it is doing (0.8.7)
 *
 * Fifteen seconds of a status line that only says "Connecting…" is
 * indistinguishable from a frozen panel. `openWithFallback` therefore tells its
 * caller when each attempt starts, with the attempt number, the constraint family
 * and an already shortened device id, so the panel can print "Connecting…
 * (attempt 2)" and the debug buffer can record `attempt_start`. The visual and the
 * log come from the same event, so they can never disagree about which attempt
 * failed.
 *
 * ## Why "busy" is its own outcome (0.8.8)
 *
 * Issue #3 carried a real log from an Insta360 Link 2 Pro: the first attempt died
 * with `AbortError: Timeout starting video source tookMs=10057`, and the two
 * fallbacks then timed out as well. That signature is not a slow sensor — a slow
 * sensor eventually answers, while a camera that is being captured by another
 * process never does. Chromium gives the same condition two spellings
 * (`AbortError` with "Timeout starting video source" during start, or
 * `NotReadableError` with "Could not start video source" when the open itself is
 * refused), and neither is a `Timeout`: the deadline never expired, the device was
 * simply unavailable.
 *
 * The ladder itself is unchanged — a busy camera is still retried with cheaper
 * constraints, because a process that released the device between two attempts is
 * worth catching. What changed is the verdict: if **any** attempt of the cycle
 * failed with that signature, the whole open is reported as `in-use`, so the panel
 * can say "camera is in use by another application" instead of the generic
 * "not responding". Fixing the sentence is the whole feature; the retry ladder was
 * already correct.
 */

/**
 * How long the very first attempt is given.
 *
 * Fifteen seconds: a cold laptop camera plus a USB camera on the same controller
 * needs it, and the cost of waiting is a slower start, while the cost of giving up
 * early is a session that never begins.
 */
export const FIRST_ATTEMPT_TIMEOUT_MS = 15000;

/**
 * How long each fallback attempt is given.
 *
 * Ten seconds. The device has answered once by now, so it is awake; the remaining
 * wait is the driver renegotiating a cheaper constraint set.
 */
export const FALLBACK_ATTEMPT_TIMEOUT_MS = 10000;

/**
 * The fallback budget as a share of the first one, so a caller that passes its own
 * base deadline (the tests pass a few milliseconds) keeps the same proportions
 * instead of waiting ten real seconds per retry.
 */
export const FALLBACK_BUDGET_SHARE = FALLBACK_ATTEMPT_TIMEOUT_MS / FIRST_ATTEMPT_TIMEOUT_MS;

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
 * The deadline for one attempt.
 *
 * Index 0 is the cold start and gets the whole base budget; later attempts get the
 * fixed fallback budget, scaled down when the caller passes a smaller base. The
 * result is never below 1 ms, so a ladder can never spin without waiting at all.
 */
export function attemptBudget(index: number, baseMs: number): number {
	const base = Number.isFinite(baseMs) && baseMs > 0 ? baseMs : FIRST_ATTEMPT_TIMEOUT_MS;
	if (index <= 0) return Math.round(base);
	const scaled = Math.round(base * FALLBACK_BUDGET_SHARE);
	return Math.max(1, Math.min(FALLBACK_ATTEMPT_TIMEOUT_MS, scaled));
}

/** what `openStream` would have asked for */
export interface OpenStreamOptions {
	deviceId?: string;
	width: number;
	height: number;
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
	/** `full`, `device` or `bare` */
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

/** the three rungs of the ladder, most specific first */
export type StreamAttemptId = "full" | "device" | "bare";

/** one set of constraints to try */
export interface StreamAttempt {
	id: StreamAttemptId;
	constraints: MediaStreamConstraints;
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
	/** how many attempts the ladder holds; a permission failure stops earlier */
	total: number;
	/** `full`, `device` or `bare` */
	mode: StreamAttemptId;
	/** the device id, eight characters and an ellipsis, or `none` */
	device: string;
	/** the deadline this attempt was given, in milliseconds */
	budgetMs: number;
}

/**
 * The payload of one `attempt_start` debug event.
 *
 * Separate from the interface because the buffer only accepts flat values: number,
 * mode and a masked device id answer "which attempt failed and what did it ask
 * for" without a nested object that the report formatter would have to flatten.
 */
export function attemptStartData(progress: AttemptProgress): Record<string, string | number> {
	return {
		attempt: progress.index,
		of: progress.total,
		mode: progress.mode,
		device: progress.device,
		budget: Math.round(progress.budgetMs),
	};
}

export type FallbackResult =
	| { status: "ok"; stream: MediaStream; attempts: AttemptLog[] }
	| { status: "error"; failure: CameraFailure; attempts: AttemptLog[] }
	| { status: "busy"; failure: CameraFailure; attempts: AttemptLog[]; afterMs: number }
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

/**
 * The ladder of attempts, most specific first.
 *
 * 1. `full` — the device, the requested resolution and 30 fps. This is what the
 *    settings asked for, and on a good camera it is the only attempt made.
 * 2. `device` — the device only. A driver that cannot do 3840×2160 still streams
 *    at whatever it can; a stale resolution therefore costs one retry, not the
 *    whole session.
 * 3. `bare` — `video: true`, no device pinned. This is the last resort when the
 *    stored `deviceId` is gone (a replug changes it) or the driver refuses every
 *    constraint set: any working camera beats a dialog that says "not responding".
 */
export function buildStreamAttempts(options: OpenStreamOptions): StreamAttempt[] {
	const full: MediaTrackConstraints = {
		width: { ideal: options.width },
		height: { ideal: options.height },
		frameRate: { ideal: 30 },
	};
	if (options.deviceId) full.deviceId = { exact: options.deviceId };

	const attempts: StreamAttempt[] = [{ id: "full", constraints: { audio: false, video: full } }];

	if (options.deviceId) {
		attempts.push({
			id: "device",
			constraints: { audio: false, video: { deviceId: { exact: options.deviceId } } },
		});
	} else {
		attempts.push({ id: "device", constraints: { audio: false, video: {} } });
	}

	attempts.push({ id: "bare", constraints: { audio: false, video: true } });
	return attempts;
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
 * The first attempt gets `timeoutMs` — the cold start, the expensive wait that a
 * laptop camera needs — and every fallback gets `attemptBudget`, a fixed ten
 * seconds when the base is the shipped fifteen. See the module comment for why.
 *
 * `onAttempt`, when given, is called before each attempt is sent, so the caller can
 * put the attempt number on screen and into the debug buffer. It is wrapped: a
 * progress callback that throws must not break a ladder the user is waiting on.
 *
 * A busy camera is remembered: the first attempt that carries the "claimed by
 * another process" signature decides the verdict, even when the later attempts
 * merely ran out of time. The ladder is not shortened for it — a device released
 * between two attempts is a session that starts — only the final state changes from
 * `busy` (timeout) to `in-use`.
 */
export async function openWithFallback(
	options: OpenStreamOptions,
	open: (constraints: MediaStreamConstraints) => Promise<MediaStream>,
	timeoutMs: number,
	onLateStream?: (stream: MediaStream) => void,
	onAttempt?: (progress: AttemptProgress) => void,
): Promise<FallbackResult> {
	const attempts = buildStreamAttempts(options);
	const release = onLateStream ?? stopTracksQuietly;
	const device = shortenDeviceId(options.deviceId ?? "");
	const log: AttemptLog[] = [];
	let lastFailure: CameraFailure = { name: "Error", message: "no attempt was made" };
	let busyFailure: CameraFailure | null = null;
	let waitedMs = 0;

	for (let i = 0; i < attempts.length; i += 1) {
		const attempt = attempts[i];
		const constraints = describeConstraints(attempt.constraints);
		const budget = attemptBudget(i, timeoutMs);

		if (onAttempt) {
			try {
				onAttempt({
					index: i + 1,
					total: attempts.length,
					mode: attempt.id,
					device,
					budgetMs: budget,
				});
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
			continue;
		}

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

	if (busyFailure) {
		return { status: "in-use", failure: busyFailure, attempts: log, afterMs: waitedMs };
	}
	if (lastFailure.name === "Timeout") {
		return { status: "busy", failure: lastFailure, attempts: log, afterMs: waitedMs };
	}
	return { status: "error", failure: lastFailure, attempts: log };
}

/** `full:ok, device:OverconstrainedError` — one line for the report */
export function describeAttempts(attempts: AttemptLog[]): string {
	return attempts.map((attempt) => attempt.id + ":" + attempt.outcome).join(", ");
}
