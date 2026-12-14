import { asRecord } from "./media";
import {
	AttemptLog,
	CameraFailure,
	UPGRADE_TIMEOUT_MS,
	UpgradeReport,
	isCameraBusyFailure,
	startSingleOpen,
	stopTracksQuietly,
	upgradeToTargetResolution,
	type ManualOpenOptions,
} from "./stream-fallback";

export type {
	AttemptLog,
	CameraFailure,
	CameraFailureKind,
	ManualOpenOptions,
	SingleOpenHandle,
	SingleOpenResult,
	UpgradeReport,
} from "./stream-fallback";
export {
	buildSafeStartAttempt,
	classifyCameraFailure,
	describeAttempts,
	describeCameraError,
	describeConstraints,
	isCameraBusyFailure,
	SAFE_START_FPS,
	SAFE_START_HEIGHT,
	SAFE_START_WIDTH,
	SINGLE_ATTEMPT_TIMEOUT_MS,
	SingleFlight,
	shortenDeviceId,
	stopTracksQuietly,
	timeoutFailure,
	UPGRADE_TIMEOUT_MS,
	upgradeToTargetResolution,
} from "./stream-fallback";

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

/**
 * The budget of the single camera open.
 *
 * Thirty seconds since 0.8.16: the same value the attempt itself uses, published
 * here because the panel and the diagnostics report both quote it to the user.
 */
export const OPEN_TIMEOUT_MS = 30000;

/**
 * The worst case of one manual open, from the click to a usable session.
 *
 * 30 s for the request plus 8 s for the renegotiation to the configured
 * resolution, and a few seconds of slack for attaching the stream to the video
 * element. There is no second attempt, so this is not "one rung of a ladder" but
 * the whole thing.
 */
export const TOTAL_OPEN_BUDGET_MS = OPEN_TIMEOUT_MS + UPGRADE_TIMEOUT_MS + 5000;

/** how long the video element is given to deliver its first frame */
export const READY_TIMEOUT_MS = 8000;

export type OpenOutcome =
	| {
			status: "ok";
			stream: MediaStream;
			attempts: string[];
			log: AttemptLog[];
			/** what the renegotiation to the configured resolution produced */
			upgrade: UpgradeReport;
	  }
	| {
			status: "timeout";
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
	| { status: "error"; error: string; failure: CameraFailure; attempts: string[]; log: AttemptLog[] }
	| { status: "cancelled"; attempts: string[]; log: AttemptLog[] };

export interface OpenHandle {
	promise: Promise<OpenOutcome>;
	/** abandons the attempt; a stream that still arrives is stopped at once */
	cancel: () => void;
}

/**
 * The one place the camera is actually requested.
 *
 * Kept private and constraint-shaped so the attempt in `./stream-fallback` can
 * drive it: the module is unit tested without a browser, and a `navigator` call
 * lives here, in `src/capture`, where it belongs.
 */
function getUserMediaWith(constraints: MediaStreamConstraints): Promise<MediaStream> {
	return navigator.mediaDevices.getUserMedia(constraints);
}

export function stopStream(stream: MediaStream | null | undefined): void {
	stopTracksQuietly(stream);
}

/** a report for an open whose renegotiation was not run at all */
function skippedUpgrade(stream: MediaStream): UpgradeReport {
	const info = streamInfo(stream);
	return { status: "skipped", width: info.width, height: info.height, fps: info.fps, afterMs: 0 };
}

/**
 * Opens the selected camera, once, and negotiates the configured resolution.
 *
 * `getUserMedia` has no cancellation: when another application holds the camera,
 * Windows often neither grants nor rejects the request, it simply never settles, and
 * Obsidian then appears frozen. Racing against a deadline keeps the interface alive;
 * thirty seconds because a slow renderer can take more than sixteen (Electron issue
 * #23281) and a manual action makes a long wait acceptable.
 *
 * There is **no** fallback of any kind. Not another camera, not a cheaper constraint
 * set, not a second request after a silence: each of those was in 0.8.10–0.8.15 and
 * turned one unanswered request on a laptop into a sequence of camera activations
 * that nobody could read afterwards. A repeat happens only when the user presses the
 * button again.
 *
 * The renegotiation is the other half of the single attempt: the device is open at
 * 720p, and `applyConstraints` asks the live track for the configured size. A failed
 * negotiation is not a failed open — the session simply continues at 720p.
 *
 * The returned handle carries a `cancel`: the request itself cannot be cancelled, so
 * cancelling decides what the plugin does with the answer (ignore it) and makes sure
 * a stream that still arrives is stopped instead of being attached to a panel the
 * user already switched off.
 */
export function openSelectedCamera(
	options: ManualOpenOptions,
	timeoutMs: number = OPEN_TIMEOUT_MS,
	open: (constraints: MediaStreamConstraints) => Promise<MediaStream> = getUserMediaWith,
): OpenHandle {
	const handle = startSingleOpen(options, open, timeoutMs, stopStream);

	const promise = handle.promise.then(async (result): Promise<OpenOutcome> => {
		const log = result.log;
		const attempts = log.map((attempt) => attempt.id + ":" + attempt.outcome);

		if (result.status === "ok") {
			const upgrade =
				options.width > 0 && options.height > 0
					? await upgradeToTargetResolution(
							result.stream,
							{ width: options.width, height: options.height },
							UPGRADE_TIMEOUT_MS,
						)
					: skippedUpgrade(result.stream);
			return { status: "ok", stream: result.stream, attempts, log, upgrade };
		}

		if (result.status === "timeout") {
			return { status: "timeout", afterMs: result.afterMs, failure: result.failure, attempts, log };
		}

		if (result.status === "cancelled") return { status: "cancelled", attempts, log };

		/*
		 * A device claimed by another application is a different instruction to the
		 * user than a request the driver refused, so it keeps its own status. Neither
		 * is a "wedge": a wedge was the ladder's word for two silences in a row, and
		 * there is exactly one attempt now.
		 */
		if (isCameraBusyFailure(result.failure)) {
			return { status: "in-use", afterMs: result.afterMs, failure: result.failure, attempts, log };
		}

		return {
			status: "error",
			error: describeFailure(result.failure),
			failure: result.failure,
			attempts,
			log,
		};
	});

	return { promise, cancel: handle.cancel };
}

/** `NotReadableError: Could not start video source`, or just the name when empty */
export function describeFailure(failure: CameraFailure): string {
	if (!failure.message) return failure.name;
	return failure.name + ": " + failure.message;
}

/** `safe-start:timeout` for a report line */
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
	/** frames per second the driver actually delivered, 0 when it does not say */
	fps: number;
	label: string;
}

/**
 * What the track really reports, which is what a firmware negotiation actually
 * ended up at — not what was asked for.
 */
export function streamInfo(stream: MediaStream | null): StreamInfo {
	const track = stream?.getVideoTracks?.()[0];
	if (!track || typeof track.getSettings !== "function") {
		return { width: 0, height: 0, fps: 0, label: track?.label ?? "" };
	}

	let settings: Record<string, unknown> | null;
	try {
		settings = asRecord(track.getSettings());
	} catch {
		settings = null;
	}

	const width = settings?.width;
	const height = settings?.height;
	const fps = settings?.frameRate;
	return {
		width: typeof width === "number" ? width : 0,
		height: typeof height === "number" ? height : 0,
		fps: typeof fps === "number" && Number.isFinite(fps) ? Math.round(fps) : 0,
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
