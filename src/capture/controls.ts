import type { CameraPreset } from "../types";

export interface RangeCap {
	min: number;
	max: number;
	step?: number;
}

/**
 * The adjustable subset of UVC controls, read from the track. Diagnostics on
 * Insta360 Link cameras showed that exposureMode, exposureTime and iso are not
 * exposed by Chromium even though camera software can set them, so those are
 * deliberately absent here: a slider that cannot work should not be drawn.
 */
export interface CameraControls {
	pan?: RangeCap;
	tilt?: RangeCap;
	zoom?: RangeCap;
	focusDistance?: RangeCap;
	colorTemperature?: RangeCap;
	brightness?: RangeCap;
	contrast?: RangeCap;
	saturation?: RangeCap;
	sharpness?: RangeCap;
	focusMode?: string[];
	whiteBalanceMode?: string[];
}

function readRange(caps: any, key: string): RangeCap | undefined {
	const value = caps?.[key];
	if (!value || typeof value !== "object") return undefined;
	if (typeof value.min !== "number" || typeof value.max !== "number") return undefined;
	return { min: value.min, max: value.max, step: typeof value.step === "number" ? value.step : 1 };
}

function readEnum(caps: any, key: string): string[] | undefined {
	const value = caps?.[key];
	if (!Array.isArray(value) || !value.length) return undefined;
	return value.filter((item: unknown): item is string => typeof item === "string");
}

export function readControls(stream: MediaStream | null): CameraControls {
	const track = stream?.getVideoTracks?.()[0];
	if (!track || typeof track.getCapabilities !== "function") return {};
	let caps: any;
	try {
		caps = track.getCapabilities();
	} catch (e) {
		return {};
	}
	return {
		pan: readRange(caps, "pan"),
		tilt: readRange(caps, "tilt"),
		zoom: readRange(caps, "zoom"),
		focusDistance: readRange(caps, "focusDistance"),
		colorTemperature: readRange(caps, "colorTemperature"),
		brightness: readRange(caps, "brightness"),
		contrast: readRange(caps, "contrast"),
		saturation: readRange(caps, "saturation"),
		sharpness: readRange(caps, "sharpness"),
		focusMode: readEnum(caps, "focusMode"),
		whiteBalanceMode: readEnum(caps, "whiteBalanceMode"),
	};
}

export function hasAnyControl(controls: CameraControls): boolean {
	return Object.keys(controls).some((key) => (controls as any)[key] !== undefined);
}

/** current values, used to seed the sliders and to capture a preset */
export function readState(stream: MediaStream | null): MediaTrackSettings {
	const track = stream?.getVideoTracks?.()[0];
	if (!track || typeof track.getSettings !== "function") return {} as MediaTrackSettings;
	try {
		return track.getSettings();
	} catch (e) {
		return {} as MediaTrackSettings;
	}
}

/**
 * Applies a partial set of controls. Chromium requires these to be passed in the
 * `advanced` constraint set, not as plain top-level members.
 */
export async function applyControls(
	stream: MediaStream | null,
	patch: Record<string, unknown>,
): Promise<void> {
	const track = stream?.getVideoTracks?.()[0];
	if (!track || typeof track.applyConstraints !== "function") return;

	const advanced: Record<string, unknown> = {};
	for (const key of Object.keys(patch)) {
		const value = patch[key];
		if (value === undefined || value === null) continue;
		if (typeof value === "number" && !Number.isFinite(value)) continue;
		advanced[key] = value;
	}
	if (!Object.keys(advanced).length) return;

	const constraints = { advanced: [advanced] } as unknown as MediaTrackConstraints;
	await track.applyConstraints(constraints);
}

/** builds the constraint patch for a saved preset, skipping absent values */
export function presetToPatch(preset: CameraPreset): Record<string, unknown> {
	const patch: Record<string, unknown> = {};
	patch.pan = preset.pan;
	patch.tilt = preset.tilt;
	patch.zoom = preset.zoom;
	patch.focusMode = preset.focusMode;
	patch.focusDistance = preset.focusDistance;
	patch.whiteBalanceMode = preset.whiteBalanceMode;
	patch.colorTemperature = preset.colorTemperature;
	patch.brightness = preset.brightness;
	patch.contrast = preset.contrast;
	return patch;
}

export async function applyCameraPreset(stream: MediaStream | null, preset: CameraPreset): Promise<void> {
	await applyControls(stream, presetToPatch(preset));
}

/**
 * Snapshots the current adjustable state into a preset. Only values the track
 * actually reports are copied, so a preset taken on one camera does not carry
 * meaningless fields.
 */
export function buildPresetFromState(stream: MediaStream | null, name: string, deviceLabel: string): CameraPreset {
	const state = readState(stream) as any;
	const controls = readControls(stream);
	const preset: CameraPreset = {
		id: "preset-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7),
		name,
		deviceLabel,
	};

	const numberFields: Array<keyof CameraPreset> = [
		"pan",
		"tilt",
		"zoom",
		"focusDistance",
		"colorTemperature",
		"brightness",
		"contrast",
	];

	for (const field of numberFields) {
		const capability = (controls as any)[field] as RangeCap | undefined;
		if (!capability) continue;
		const value = state[field];
		if (typeof value === "number" && Number.isFinite(value)) {
			(preset as any)[field] = value;
		}
	}

	if (controls.focusMode && typeof state.focusMode === "string") preset.focusMode = state.focusMode;
	if (controls.whiteBalanceMode && typeof state.whiteBalanceMode === "string") {
		preset.whiteBalanceMode = state.whiteBalanceMode;
	}

	return preset;
}
