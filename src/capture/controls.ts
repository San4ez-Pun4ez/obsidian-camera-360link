import type { CameraPreset } from "../types";
import { asRecord, numberIn, stringIn } from "./media";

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

/**
 * The current numeric and enumerable state of the track.
 *
 * Previously this was `MediaTrackSettings` reached through `as any`, which is
 * exactly what `no-explicit-any` and `no-unsafe-member-access` flag. Declaring
 * the handful of fields the plugin really reads makes every consumer type-safe
 * and drops the casts from the sliders.
 */
export interface CameraState {
	pan?: number;
	tilt?: number;
	zoom?: number;
	focusDistance?: number;
	colorTemperature?: number;
	brightness?: number;
	contrast?: number;
	focusMode?: string;
	whiteBalanceMode?: string;
}

export type CameraNumberKey =
	| "pan"
	| "tilt"
	| "zoom"
	| "focusDistance"
	| "colorTemperature"
	| "brightness"
	| "contrast";

export type CameraModeKey = "focusMode" | "whiteBalanceMode";

const NUMBER_KEYS: CameraNumberKey[] = [
	"pan",
	"tilt",
	"zoom",
	"focusDistance",
	"colorTemperature",
	"brightness",
	"contrast",
];

const MODE_KEYS: CameraModeKey[] = ["focusMode", "whiteBalanceMode"];

/** the video track of a stream, or null */
function videoTrack(stream: MediaStream | null): MediaStreamTrack | null {
	return stream?.getVideoTracks?.()[0] ?? null;
}

function readRange(caps: Record<string, unknown> | null, key: string): RangeCap | undefined {
	const value = asRecord(caps?.[key]);
	if (!value) return undefined;
	const min = numberIn(value, "min");
	const max = numberIn(value, "max");
	if (min === undefined || max === undefined) return undefined;
	return { min, max, step: numberIn(value, "step") ?? 1 };
}

function readEnum(caps: Record<string, unknown> | null, key: string): string[] | undefined {
	const value = caps?.[key];
	if (!Array.isArray(value) || !value.length) return undefined;
	const modes = value.filter((item): item is string => typeof item === "string");
	return modes.length ? modes : undefined;
}

export function readControls(stream: MediaStream | null): CameraControls {
	const track = videoTrack(stream);
	if (!track || typeof track.getCapabilities !== "function") return {};

	let caps: Record<string, unknown> | null;
	try {
		caps = asRecord(track.getCapabilities());
	} catch {
		return {};
	}
	if (!caps) return {};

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
	return Object.values(controls).some((value) => value !== undefined);
}

/** current values, used to seed the sliders and to capture a preset */
export function readState(stream: MediaStream | null): CameraState {
	const track = videoTrack(stream);
	if (!track || typeof track.getSettings !== "function") return {};

	let settings: Record<string, unknown> | null;
	try {
		settings = asRecord(track.getSettings());
	} catch {
		return {};
	}
	if (!settings) return {};

	const state: CameraState = {};
	for (const key of NUMBER_KEYS) {
		const value = numberIn(settings, key);
		if (value !== undefined) state[key] = value;
	}
	for (const key of MODE_KEYS) {
		const value = stringIn(settings, key);
		if (value !== undefined) state[key] = value;
	}
	return state;
}

/** the neutral value inside a range: 0 when it exists, otherwise the low end */
function neutralIn(cap: RangeCap): number {
	if (cap.min <= 0 && cap.max >= 0) return 0;
	return cap.min;
}

/**
 * The zoom value that means "no digital crop".
 *
 * UVC cameras report the zoom range in one of two conventions: `1..4` (a
 * multiplier) or `100..400` (a percentage). Sending `100` to the first kind asks
 * for a hundredfold magnification and the camera refuses the constraint, so the
 * value is taken from the range itself instead of being hardcoded.
 */
function neutralZoom(cap: RangeCap): number {
	if (cap.min <= 1 && cap.max >= 1) return 1;
	if (cap.min <= 100 && cap.max >= 100) return 100;
	return cap.min;
}

/**
 * The automatic mode of an enumeration. `continuous` is what Chromium reports for
 * auto focus and auto white balance; `auto` is accepted by some drivers and by
 * nothing else in the list, so it is only used as a fallback.
 */
function autoMode(modes: string[] | undefined): string | undefined {
	if (!modes || !modes.length) return undefined;
	if (modes.includes("continuous")) return "continuous";
	if (modes.includes("auto")) return "auto";
	return undefined;
}

/**
 * A patch that returns the camera to a neutral state: no digital crop, gimbal
 * centred, focus and white balance automatic.
 *
 * Only controls the device actually reports are included, so the reset never
 * sends a constraint the camera cannot honour.
 */
export function resetCameraPatch(controls: CameraControls): Record<string, unknown> {
	const patch: Record<string, unknown> = {};

	if (controls.pan) patch.pan = neutralIn(controls.pan);
	if (controls.tilt) patch.tilt = neutralIn(controls.tilt);
	if (controls.zoom) patch.zoom = neutralZoom(controls.zoom);

	const focus = autoMode(controls.focusMode);
	if (focus) patch.focusMode = focus;

	const whiteBalance = autoMode(controls.whiteBalanceMode);
	if (whiteBalance) patch.whiteBalanceMode = whiteBalance;

	return patch;
}

/** true when the reset would change anything on this device */
export function hasResetTarget(controls: CameraControls): boolean {
	return Object.keys(resetCameraPatch(controls)).length > 0;
}

/**
 * Applies a partial set of controls. Chromium requires these to be passed in the
 * `advanced` constraint set, not as plain top-level members.
 */
export async function applyControls(
	stream: MediaStream | null,
	patch: Record<string, unknown>,
): Promise<void> {
	const track = videoTrack(stream);
	if (!track || typeof track.applyConstraints !== "function") return;

	const advanced: Record<string, unknown> = {};
	for (const key of Object.keys(patch)) {
		const value = patch[key];
		if (value === undefined || value === null) continue;
		if (typeof value === "number" && !Number.isFinite(value)) continue;
		advanced[key] = value;
	}
	if (!Object.keys(advanced).length) return;

	// the advanced set holds `MediaTrackConstraintSet` members; the index signature
	// of the local record cannot express that, so one documented cast stays here
	const constraint = { advanced: [advanced] } as unknown as MediaTrackConstraints;
	await track.applyConstraints(constraint);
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
	const state = readState(stream);
	const controls = readControls(stream);
	const preset: CameraPreset = {
		id: "preset-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7),
		name,
		deviceLabel,
	};

	for (const field of NUMBER_KEYS) {
		const capability = controls[field];
		if (!capability) continue;
		const value = state[field];
		if (typeof value === "number" && Number.isFinite(value)) preset[field] = value;
	}

	if (controls.focusMode && typeof state.focusMode === "string") preset.focusMode = state.focusMode;
	if (controls.whiteBalanceMode && typeof state.whiteBalanceMode === "string") {
		preset.whiteBalanceMode = state.whiteBalanceMode;
	}

	return preset;
}
