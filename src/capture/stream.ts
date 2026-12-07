import { asRecord } from "./media";

export interface OpenStreamOptions {
	deviceId?: string;
	width: number;
	height: number;
}

/** how long to wait for a device before treating it as occupied */
export const OPEN_TIMEOUT_MS = 5000;

export type OpenOutcome =
	| { status: "ok"; stream: MediaStream }
	| { status: "busy"; afterMs: number }
	| { status: "error"; error: string };

/**
 * audio:false on purpose. Requesting a microphone for a photo adds a permission
 * prompt and slows stream start. Constraints are "ideal", so a device that
 * cannot do 4K still connects.
 */
export async function openStream(options: OpenStreamOptions): Promise<MediaStream> {
	const video: MediaTrackConstraints = {
		width: { ideal: options.width },
		height: { ideal: options.height },
		frameRate: { ideal: 30 },
	};
	if (options.deviceId) video.deviceId = { exact: options.deviceId };

	return navigator.mediaDevices.getUserMedia({ audio: false, video });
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
 * Opens a device with a deadline.
 *
 * getUserMedia has no cancellation: when another application holds the camera,
 * Windows often neither grants nor rejects the request, it simply never settles.
 * Obsidian then appears frozen. Racing against a timer keeps the interface alive.
 *
 * The pending request is not abandoned on timeout: if the device answers later,
 * the stream is stopped immediately so the camera is not left locked.
 */
export async function openStreamWithTimeout(
	options: OpenStreamOptions,
	timeoutMs: number = OPEN_TIMEOUT_MS,
): Promise<OpenOutcome> {
	const started = performance.now();

	// both branches produce the same union, so the race below stays typed
	const resolved: Promise<OpenOutcome> = openStream(options)
		.then((stream): OpenOutcome => ({ status: "ok", stream }))
		.catch((error: unknown): OpenOutcome => ({ status: "error", error: String(error) }));

	let timer: number | undefined;
	const timeout = new Promise<OpenOutcome>((resolve) => {
		timer = window.setTimeout(
			() => resolve({ status: "busy", afterMs: Math.round(performance.now() - started) }),
			timeoutMs,
		);
	});

	const outcome = await Promise.race([resolved, timeout]);
	if (timer !== undefined) window.clearTimeout(timer);

	if (outcome.status === "busy") {
		void resolved.then((late) => {
			if (late.status === "ok") stopStream(late.stream);
		});
	}

	return outcome;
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
