import { asRecord } from "./media";
import {
	AttemptLog,
	AttemptProgress,
	CameraFailure,
	FIRST_ATTEMPT_TIMEOUT_MS,
	FALLBACK_ATTEMPT_TIMEOUT_MS,
	OpenStreamOptions,
	openWithFallback,
	stopTracksQuietly,
} from "./stream-fallback";

export type { AttemptLog, AttemptProgress, CameraFailure, OpenStreamOptions } from "./stream-fallback";
export {
	attemptStartData,
	CAMERA_BUSY_PATTERN,
	FIRST_ATTEMPT_TIMEOUT_MS,
	FALLBACK_ATTEMPT_TIMEOUT_MS,
	isCameraBusyFailure,
} from "./stream-fallback";

/**
 * How long a cold camera is given to answer, on the first attempt.
 *
 * Fifteen seconds, not ten and certainly not five. A monitor-mounted office camera
 * and an older USB model power their sensor up on demand; a laptop with a built-in
 * camera and a USB camera on the same UVC stack has to switch modes as well. The
 * live test of 0.8.5 died with
 * `Timeout — no answer from getUserMedia after 7002 ms`, which was the plugin
 * giving up long before the hardware had finished waking. The first attempt pays
 * that cold start, retries get a shorter budget (see `openWithFallback`).
 */
export const OPEN_TIMEOUT_MS = FIRST_ATTEMPT_TIMEOUT_MS;

/**
 * The worst case of a full ladder: the cold first attempt plus two fallbacks.
 *
 * Callers that wait for the panel to become ready have to budget for this, not for
 * a single attempt, otherwise they declare the camera busy while the plugin is
 * still working through the ladder.
 */
export const TOTAL_OPEN_BUDGET_MS = FIRST_ATTEMPT_TIMEOUT_MS + 2 * FALLBACK_ATTEMPT_TIMEOUT_MS;

/** how long the video element is given to deliver its first frame */
export const READY_TIMEOUT_MS = 8000;

export type OpenOutcome =
	| { status: "ok"; stream: MediaStream; attempts: string[]; log: AttemptLog[] }
	| {
			status: "busy";
			afterMs: number;
			failure: CameraFailure;
			attempts: string[];
			log: AttemptLog[];
	  }
	| {
			status: "in-use";
			afterMs: number;
			failure: CameraFailure;
			attempts: string[];
			log: AttemptLog[];
	  }
	| { status: "error"; error: string; failure: CameraFailure; attempts: string[]; log: AttemptLog[] };

/**
 * The one place the camera is actually requested.
 *
 * Kept private and constraint-shaped so the fallback ladder can drive it: each
 * attempt in `./stream-fallback` is a `MediaStreamConstraints` object, and passing
 * an options bag here instead would mean the ladder had to know how to build
 * constraints, which is exactly what it already does.
 */
function getUserMediaWith(constraints: MediaStreamConstraints): Promise<MediaStream> {
	return navigator.mediaDevices.getUserMedia(constraints);
}

/**
 * audio:false on purpose. Requesting a microphone for a photo adds a permission
 * prompt and slows stream start. Constraints are "ideal", so a device that
 * cannot do 4K still connects.
 *
 * This is the "best effort" call on its own; `openStreamWithTimeout` is what the
 * plugin uses, because it adds the deadline and the fallback ladder.
 */
export async function openStream(options: OpenStreamOptions): Promise<MediaStream> {
	const video: MediaTrackConstraints = {
		width: { ideal: options.width },
		height: { ideal: options.height },
		frameRate: { ideal: 30 },
	};
	if (options.deviceId) video.deviceId = { exact: options.deviceId };

	return getUserMediaWith({ audio: false, video });
}

export function stopStream(stream: MediaStream | null | undefined): void {
	stopTracksQuietly(stream);
}

/**
 * Opens a device with a deadline and a fallback ladder.
 *
 * `getUserMedia` has no cancellation: when another application holds the camera,
 * Windows often neither grants nor rejects the request, it simply never settles.
 * Obsidian then appears frozen. Racing against a timer keeps the interface alive,
 * and the ladder in `./stream-fallback` retries with cheaper constraints when the
 * refusal is about the request rather than about the device being taken.
 *
 * The pending request is not abandoned on timeout: if the device answers later,
 * the stream is stopped immediately so the camera is not left locked. That matters
 * more now that the deadlines are longer — a camera that answers at second
 * sixteen must not hold the driver while the retry is already running.
 *
 * `onAttempt` is called as each rung of the ladder starts. The panel uses it to
 * print "Connecting… (attempt 2)" and the debug buffer to record `attempt_start`:
 * fifteen seconds of an unchanging status line look exactly like a frozen plugin,
 * and a retry that is already under way has to be visible.
 *
 * The returned outcome carries the failure verbatim (`OverconstrainedError`,
 * `NotAllowedError`, `Timeout`, …), the list of attempts for the notice and the
 * full per-attempt log with timings and constraint sets for the bug report. A
 * claimed device is reported as its own `in-use` status, not as `busy`: the
 * deadline never expired, the camera was simply held by another process.
 */
export async function openStreamWithTimeout(
	options: OpenStreamOptions,
	timeoutMs: number = OPEN_TIMEOUT_MS,
	onAttempt?: (progress: AttemptProgress) => void,
): Promise<OpenOutcome> {
	const result = await openWithFallback(options, getUserMediaWith, timeoutMs, stopStream, onAttempt);
	const attempts = result.attempts.map((attempt) => attempt.id + ":" + attempt.outcome);
	const log = result.attempts;

	if (result.status === "ok") return { status: "ok", stream: result.stream, attempts, log };

	if (result.status === "busy" || result.status === "in-use") {
		return {
			status: result.status,
			afterMs: result.afterMs,
			failure: result.failure,
			attempts,
			log,
		};
	}

	return {
		status: "error",
		error: describeFailure(result.failure),
		failure: result.failure,
		attempts,
		log,
	};
}

/** `NotReadableError: Could not start video source`, or just the name when empty */
export function describeFailure(failure: CameraFailure): string {
	if (!failure.message) return failure.name;
	return failure.name + ": " + failure.message;
}

/** `full:ok, device:OverconstrainedError` for a report line */
export function describeAttemptsList(attempts: string[]): string {
	return attempts.join(", ");
}

/**
 * Waits until the video element actually has pixels.
 *
 * A stream that opened is not a stream that renders: the first frame arrives when
 * the sensor produces it, and on a cold camera that is a second or two after
 * `getUserMedia` resolved. `play()` can also reject while the element is still
 * detaching from a previous stream, which used to surface as a silent failure.
 */
export async function waitForVideoReady(
	video: HTMLVideoElement | null,
	timeoutMs: number = READY_TIMEOUT_MS,
): Promise<boolean> {
	if (!video) return false;
	if (video.videoWidth > 0) return true;

	return new Promise<boolean>((resolve) => {
		let settled = false;

		const finish = (ok: boolean): void => {
			if (settled) return;
			settled = true;
			video.removeEventListener("loadedmetadata", onMeta);
			globalThis.clearTimeout(timer);
			resolve(ok);
		};

		const onMeta = (): void => finish(video.videoWidth > 0);

		video.addEventListener("loadedmetadata", onMeta);
		const timer = globalThis.setTimeout(() => finish(video.videoWidth > 0), timeoutMs) as unknown as number;
	});
}

export interface StreamInfo {
	width: number;
	height: number;
	label: string;
}

export function streamInfo(stream: MediaStream | null): StreamInfo {
	const track = stream?.getVideoTracks?.()[0];
	if (!track || typeof track.getSettings !== "function") {
		return { width: 0, height: 0, label: track?.label ?? "" };
	}

	let settings: Record<string, unknown> | null;
	try {
		settings = asRecord(track.getSettings());
	} catch {
		settings = null;
	}

	const width = settings?.width;
	const height = settings?.height;
	return {
		width: typeof width === "number" ? width : 0,
		height: typeof height === "number" ? height : 0,
		label: track.label ?? "",
	};
}

/**
 * What the device actually exposes over UVC. Used for the status line now and
 * for the control panel: never hardcode which sliders to show.
 */
export function trackCapabilities(stream: MediaStream | null): MediaTrackCapabilities | null {
	const track = stream?.getVideoTracks?.()[0];
	if (!track || !track.getCapabilities) return null;
	try {
		return track.getCapabilities();
	} catch {
		return null;
	}
}

export function describeCapabilities(stream: MediaStream | null): string[] {
	const caps = asRecord(trackCapabilities(stream));
	if (!caps) return [];
	const names = [
		"zoom",
		"focusMode",
		"focusDistance",
		"exposureMode",
		"exposureTime",
		"iso",
		"whiteBalanceMode",
		"colorTemperature",
		"brightness",
		"contrast",
		"saturation",
		"sharpness",
		"pan",
		"tilt",
	];
	return names.filter((name) => caps[name] !== undefined);
}
