import { asRecord, stringIn } from "./media";

/**
 * Camera start-up policy: pure, no `navigator`, no `window`.
 *
 * The whole point of this module is that "the camera does not answer" is almost
 * never the same problem twice, and a single generic message hides which one it
 * is. A plain office webcam on a cold USB port needs seven seconds to wake up and
 * would be declared busy by a five second deadline; a stale `deviceId` after a
 * replug makes `getUserMedia` throw `OverconstrainedError`; a privacy setting in
 * Windows throws `NotAllowedError`; and another application holding the device
 * throws `NotReadableError` immediately.
 *
 * All four look identical in a UI that prints "camera is not responding", so this
 * module turns a thrown value into a named failure and decides whether a cheaper
 * set of constraints is worth trying.
 */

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
}

/** one set of constraints to try */
export interface StreamAttempt {
	id: "full" | "device" | "bare";
	constraints: MediaStreamConstraints;
}

export type FallbackResult =
	| { status: "ok"; stream: MediaStream; attempts: AttemptLog[] }
	| { status: "error"; failure: CameraFailure; attempts: AttemptLog[] }
	| { status: "busy"; failure: CameraFailure; attempts: AttemptLog[]; afterMs: number };

/** what one attempt produced */
type AttemptResult =
	| { kind: "ok"; stream: MediaStream }
	| { kind: "failure"; failure: CameraFailure }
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

/**
 * Runs one attempt against the deadline.
 *
 * `getUserMedia` cannot be cancelled, so a late answer is handed to
 * `onLateStream` and stopped there: otherwise a camera that took eleven seconds
 * would stay locked and invisible after the retry already succeeded elsewhere.
 */
async function runAttempt(
	attempt: StreamAttempt,
	open: (constraints: MediaStreamConstraints) => Promise<MediaStream>,
	timeoutMs: number,
	onLateStream?: (stream: MediaStream) => void,
): Promise<AttemptResult> {
	const started = performance.now();

	const settled = open(attempt.constraints)
		.then((stream): AttemptResult => ({ kind: "ok", stream }))
		.catch((error: unknown): AttemptResult => ({ kind: "failure", failure: describeCameraError(error) }));

	let timer: number | undefined;
	const deadline = new Promise<AttemptResult>((resolve) => {
		timer = globalThis.setTimeout(() => {
			resolve({ kind: "timeout", afterMs: Math.round(performance.now() - started) });
		}, timeoutMs) as unknown as number;
	});

	const outcome = await Promise.race([settled, deadline]);
	if (timer !== undefined) globalThis.clearTimeout(timer);

	if (outcome.kind === "timeout" && onLateStream) {
		void settled.then((late) => {
			if (late.kind === "ok") onLateStream(late.stream);
		});
	}

	return outcome;
}

/**
 * The retry ladder in action.
 *
 * The first attempt gets the full deadline, because that is the cold start: a
 * monitor-mounted office camera powers its sensor up and can take eight seconds
 * before it answers, and cutting it off at five was exactly the bug that made a
 * perfectly working camera look occupied. Later attempts are quicker, since the
 * device has already been woken once by the first call.
 */
export async function openWithFallback(
	options: OpenStreamOptions,
	open: (constraints: MediaStreamConstraints) => Promise<MediaStream>,
	timeoutMs: number,
	onLateStream?: (stream: MediaStream) => void,
): Promise<FallbackResult> {
	const attempts = buildStreamAttempts(options);
	const log: AttemptLog[] = [];
	let lastFailure: CameraFailure = { name: "Error", message: "no attempt was made" };
	let waitedMs = 0;

	for (let i = 0; i < attempts.length; i += 1) {
		const attempt = attempts[i];
		const budget = i === 0 ? timeoutMs : Math.round(timeoutMs * 0.7);
		const outcome = await runAttempt(attempt, open, budget, onLateStream);

		if (outcome.kind === "ok") {
			log.push({ id: attempt.id, outcome: "ok", detail: "stream opened" });
			return { status: "ok", stream: outcome.stream, attempts: log };
		}

		if (outcome.kind === "timeout") {
			lastFailure = timeoutFailure(outcome.afterMs);
			waitedMs = outcome.afterMs;
			log.push({ id: attempt.id, outcome: "timeout", detail: "no answer in " + outcome.afterMs + " ms" });
			continue;
		}

		lastFailure = outcome.failure;
		log.push({ id: attempt.id, outcome: "error", detail: outcome.failure.name });
		if (!shouldRetryWithFallback(outcome.failure.name)) break;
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
