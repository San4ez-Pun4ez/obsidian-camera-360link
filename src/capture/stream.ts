import { asRecord } from "./media";
import {
	AlternativeDevice,
	AttemptLog,
	AttemptProgress,
	CameraFailure,
	FIRST_ATTEMPT_TIMEOUT_MS,
	FALLBACK_ATTEMPT_TIMEOUT_MS,
	OpenStreamOptions,
	openWithFallback,
	SETTLE_DELAY_MS,
	SettleContext,
	stopTracksQuietly,
	UPGRADE_TIMEOUT_MS,
	UpgradeReport,
	upgradeToTargetResolution,
} from "./stream-fallback";

export type {
	AlternativeDevice,
	AttemptLog,
	AttemptProgress,
	CameraFailure,
	OpenStreamOptions,
	UpgradeReport,
} from "./stream-fallback";
export {
	attemptBudgetFor,
	attemptStartData,
	ATTEMPT_BUDGETS,
	BACKUP_HEIGHT,
	BACKUP_WIDTH,
	CAMERA_BUSY_PATTERN,
	FIRST_ATTEMPT_TIMEOUT_MS,
	FALLBACK_ATTEMPT_TIMEOUT_MS,
	isCameraBusyFailure,
	isWedged,
	MAX_ALTERNATIVE_ATTEMPTS,
	SAFE_START_HEIGHT,
	SAFE_START_WIDTH,
	SETTLE_DELAY_MS,
	SingleFlight,
	UPGRADE_TIMEOUT_MS,
	upgradeEventData,
	upgradeToTargetResolution,
	WEDGE_TIMEOUT_STREAK,
} from "./stream-fallback";

/**
 * The base deadline the per-rung budgets are scaled against.
 *
 * Fifteen seconds: it is what a cold laptop camera needed in 0.8.6 and it stays the
 * reference for `attemptBudgetFor`. Since 0.8.10 no rung uses it verbatim — the
 * first ask is `safe-start` at 1280×720 with a ten second budget — so this is a
 * scaling base rather than "how long the first attempt gets".
 */
export const OPEN_TIMEOUT_MS = FIRST_ATTEMPT_TIMEOUT_MS;

/**
 * The worst case of a full ladder, including the backup cameras.
 *
 * 10 s safe-start + 10 s device + 8 s device-low + 2 × 8 s backup cameras + 5 s
 * bare = 49 s, plus four settle pauses of half a second, rounded up to a minute.
 *
 * Callers that wait for the panel to become ready have to budget for this, not for
 * a single attempt, otherwise they declare the camera busy while the plugin is
 * still working through the ladder. The number stays 60 s in 0.8.10: the ladder
 * traded the 15 s `full` rung for the 10 s `safe-start` one, so the worst case only
 * shrank, and a caller that already waits a minute needs no new arithmetic.
 */
export const TOTAL_OPEN_BUDGET_MS = 60000;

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
			status: "busy";
			afterMs: number;
			failure: CameraFailure;
			attempts: string[];
			log: AttemptLog[];
			/** true when no attempt answered at all: the system camera stack is wedged */
			wedge: boolean;
			/** the rungs the early exit left untried */
			unfinished: string[];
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
 * The video inputs the browser reports right now, minus the one already pinned.
 *
 * `enumerateDevices` is the only way to learn that a camera was replugged, and it
 * is cheap. Labels are empty until the user has granted camera permission once, so
 * an empty label falls back to a neutral word rather than an empty status line.
 */
export async function listVideoInputs(excludeDeviceId?: string): Promise<AlternativeDevice[]> {
	try {
		const devices = await navigator.mediaDevices.enumerateDevices();
		const out: AlternativeDevice[] = [];
		for (const device of devices) {
			if (device.kind !== "videoinput") continue;
			if (!device.deviceId || device.deviceId === excludeDeviceId) continue;
			out.push({ deviceId: device.deviceId, label: device.label || "camera" });
		}
		return out;
	} catch {
		/* a browser that refuses to enumerate has no alternatives to offer */
		return [];
	}
}

/**
 * Between two attempts: release, wait, re-enumerate.
 *
 * The failed attempt holds no stream — a rejected `getUserMedia` returns nothing —
 * and a stream that arrives *after* its deadline is already stopped by the ladder,
 * so there is nothing left to release here. What does matter is the pause: a UVC
 * node that has just failed refuses the next open, and a camera that was replugged
 * mid-cycle only shows up in a fresh enumeration.
 */
async function settleBetweenAttempts(context: SettleContext): Promise<AlternativeDevice[] | null> {
	await new Promise<void>((resolve) => {
		globalThis.setTimeout(resolve, SETTLE_DELAY_MS);
	});
	return listVideoInputs(context.rawDeviceId);
}

/** a report for an open that did not go through the safe-start rung */
function skippedUpgrade(stream: MediaStream): UpgradeReport {
	const info = streamInfo(stream);
	return { status: "skipped", width: info.width, height: info.height, fps: info.fps, afterMs: 0 };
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
 * Since 0.8.10 the first rung is `safe-start`: 1280×720, which every driver can
 * start, and the configured resolution is negotiated afterwards on the live track
 * with `applyConstraints`. A failed negotiation is not a failed open — the stream
 * stays at 720p and the session begins, which is the whole point of not asking for
 * 4K cold.
 *
 * `onAttempt` is called as each rung of the ladder starts. The panel uses it to
 * print "Connecting… (attempt 2)" — and, for a backup camera, to name the device
 * it is trying — while the debug buffer records `attempt_start`.
 *
 * `settle` is called between two attempts; the default stops nothing (a failed
 * attempt leaves nothing to stop), waits `SETTLE_DELAY_MS` and re-enumerates the
 * cameras, so a replugged device is picked up and a released one is not reopened
 * into an immediate failure.
 *
 * The returned outcome carries the failure verbatim (`OverconstrainedError`,
 * `NotAllowedError`, `Timeout`, …), the list of attempts for the notice and the
 * full per-attempt log with timings and constraint sets for the bug report. A
 * claimed device is reported as its own `in-use` status, not as `busy`. `busy`
 * carries `wedge` and the list of rungs the early exit left untried.
 */
export async function openStreamWithTimeout(
	options: OpenStreamOptions,
	timeoutMs: number = OPEN_TIMEOUT_MS,
	onAttempt?: (progress: AttemptProgress) => void,
): Promise<OpenOutcome> {
	const result = await openWithFallback(
		options,
		getUserMediaWith,
		timeoutMs,
		stopStream,
		onAttempt,
		settleBetweenAttempts,
	);
	const attempts = result.attempts.map((attempt) => attempt.id + ":" + attempt.outcome);
	const log = result.attempts;

	if (result.status === "ok") {
		const last = result.attempts.length ? result.attempts[result.attempts.length - 1] : null;
		/*
		 * Only the safe-start rung leaves the resolution unsettled: every other rung
		 * either already asked for a real size or deliberately asked for none.
		 */
		const upgrade =
			last && last.id === "safe-start"
				? await upgradeToTargetResolution(
						result.stream,
						{ width: options.width, height: options.height },
						UPGRADE_TIMEOUT_MS,
					)
				: skippedUpgrade(result.stream);
		return { status: "ok", stream: result.stream, attempts, log, upgrade };
	}

	if (result.status === "busy") {
		return {
			status: "busy",
			afterMs: result.afterMs,
			failure: result.failure,
			attempts,
			log,
			wedge: result.wedge,
			unfinished: result.unfinished,
		};
	}

	if (result.status === "in-use") {
		return {
			status: "in-use",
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

/** `safe-start:ok, device:OverconstrainedError` for a report line */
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
 *
 * `frameRate` is part of it since 0.8.9: issues #4–#11 are about a camera that
 * refuses 3840×2160@30, and "opened at 1280×720@30" is the line that tells a
 * maintainer whether the driver settled or the plugin did.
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
