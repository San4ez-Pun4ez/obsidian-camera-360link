export interface OpenStreamOptions {
	deviceId?: string;
	width: number;
	height: number;
}

/**
 * audio:false on purpose. The upstream plugin requested a microphone for every
 * photo capture, which added a permission prompt and slowed stream start.
 * Constraints are "ideal", so a device that cannot do 4K still connects.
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
		} catch (e) {
			/* already stopped */
		}
	}
}

export interface StreamInfo {
	width: number;
	height: number;
	label: string;
}

export function streamInfo(stream: MediaStream | null): StreamInfo {
	const track = stream?.getVideoTracks?.()[0];
	const settings = (track && track.getSettings ? track.getSettings() : {}) as MediaTrackSettings;
	return {
		width: settings.width ?? 0,
		height: settings.height ?? 0,
		label: track?.label ?? "",
	};
}

/**
 * What the device actually exposes over UVC. Shown in the status line now, and
 * used later to build the control panel: never hardcode which sliders to show.
 */
export function trackCapabilities(stream: MediaStream | null): MediaTrackCapabilities | null {
	const track = stream?.getVideoTracks?.()[0];
	if (!track || !track.getCapabilities) return null;
	try {
		return track.getCapabilities();
	} catch (e) {
		return null;
	}
}

export function describeCapabilities(stream: MediaStream | null): string[] {
	const caps = trackCapabilities(stream) as any;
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
	];
	return names.filter((name) => caps[name] !== undefined);
}
