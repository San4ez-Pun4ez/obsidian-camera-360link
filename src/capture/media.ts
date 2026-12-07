/**
 * The capture-side view of what the browser exposes, with strict types instead of
 * `any`.
 *
 * This module exists for three reasons, all of them about the community review:
 *
 * 1. the diagnostics report needs `getSupportedConstraints()`, and a direct
 *    `navigator` access inside the report reads as platform sniffing, which is
 *    rejected by name;
 * 2. `ImageCapture` is not in the TypeScript DOM library, so it needs a narrow
 *    local declaration rather than `(window as any)`;
 * 3. narrowing helpers (`asRecord`, `numberIn`, `stringIn`) keep the `any` out of
 *    every other capture module, which is what `no-explicit-any` and the
 *    `no-unsafe-*` family ask for.
 */

/** the pixel side of the camera API: the constraint list the driver reports */
export function supportedConstraints(): MediaTrackSupportedConstraints | null {
	try {
		return navigator.mediaDevices.getSupportedConstraints();
	} catch {
		return null;
	}
}

/** narrows any value to a string-keyed record without an `any` in sight */
export function asRecord(value: unknown): Record<string, unknown> | null {
	if (typeof value !== "object" || value === null) return null;
	return value as Record<string, unknown>;
}

/** reads a finite number out of an untyped record, or nothing */
export function numberIn(record: Record<string, unknown> | null, key: string): number | undefined {
	const value = record?.[key];
	return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** reads a string out of an untyped record, or nothing */
export function stringIn(record: Record<string, unknown> | null, key: string): string | undefined {
	const value = record?.[key];
	return typeof value === "string" ? value : undefined;
}

/**
 * The subset of `ImageCapture` this plugin uses. The DOM library does not declare
 * the interface, so it is described here instead of being reached through `any`:
 * `takePhoto` and `getPhotoCapabilities` are optional because several virtual
 * drivers expose the constructor without either method.
 */
export interface PhotoCapture {
	takePhoto?: () => Promise<Blob>;
	getPhotoCapabilities?: () => Promise<unknown>;
}

export type PhotoCaptureCtor = new (track: MediaStreamTrack) => PhotoCapture;

/** the constructor, when the renderer has one */
export function imageCaptureCtor(): PhotoCaptureCtor | null {
	const ctor = (window as unknown as Record<string, unknown>).ImageCapture;
	return typeof ctor === "function" ? (ctor as PhotoCaptureCtor) : null;
}

/** true when the platform offers ImageCapture at all */
export function hasImageCapture(): boolean {
	return imageCaptureCtor() !== null;
}

/**
 * Builds an `ImageCapture` for one track, or returns null when the platform has
 * none or the constructor refuses the track.
 */
export function createImageCapture(track: MediaStreamTrack): PhotoCapture | null {
	const ctor = imageCaptureCtor();
	if (!ctor) return null;
	try {
		return new ctor(track);
	} catch {
		return null;
	}
}
