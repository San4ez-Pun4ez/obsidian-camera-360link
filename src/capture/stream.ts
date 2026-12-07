import { asRecord } from "./media";
import { CameraFailure, OpenStreamOptions, openWithFallback } from "./stream-fallback";

export type { CameraFailure, OpenStreamOptions } from "./stream-fallback";

/**
 * How long a cold camera is given to answer.
 *
 * Ten seconds, not five. A monitor-mounted office camera and an older USB model
 * power their sensor up on demand and can take eight seconds before
 * `getUserMedia` settles; the previous 5 s deadline cut that off and reported
 * "device busy" for a camera that was neither busy nor broken. The first attempt
 * gets this full budget, retries get less (see `openWithFallback`).
 */
export const OPEN_TIMEOUT_MS = 10000;

/** how long the video element is given to deliver its first frame */
export const READY_TIMEOUT_MS = 8000;

export type OpenOutcome =
	| { status: "ok"; stream: MediaStream; attempts: string[] }
	| { status: "busy"; afterMs: number; failure: CameraFailure; attempts: string[] }
	| { status: "error"; error: string; failure: CameraFailure; attempts: string[] };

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
	if (!stream) return;
	for (const track of stream.getTracks()) {
		try {
			track.stop();
		} catch {
			/* already stopped */
		}
	}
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
 * the stream is stopped immediately so the camera is not left locked.
 *
 * The returned outcome carries the failure verbatim (`OverconstrainedError`,
 * `NotAllowedError`, `Timeout`, …) and the list of attempts, so the notice and the
 * diagnostics report can say which of the four usual causes it was instead of
 * blaming a busy device every time.
 */
export async function openStreamWithTimeout(
	options: OpenStreamOptions,
	timeoutMs: number = OPEN_TIMEOUT_MS,
): Promise<OpenOutcome> {
	const result = await openWithFallback(options, getUserMediaWith, timeoutMs, stopStream);
	const attempts = result.attempts.map((attempt) => attempt.id + ":" + attempt.outcome);

	if (result.status === "ok") return { status: "ok", stream: result.stream, attempts };

	if (result.status === "busy") {
		return {
			status: "busy",
			afterMs: result.afterMs,
			failure: result.failure,
			attempts,
		};
	}

	return {
		status: "error",
		error: describeFailure(result.failure),
		failure: result.failure,
		attempts,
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
