/**
 * The capture-side view of what the browser exposes.
 *
 * This module exists for one reason: the diagnostics report needs
 * `getSupportedConstraints()`, and a direct `navigator` access inside the report
 * reads to the community review as platform sniffing, which it rejects with
 * "Avoid using the navigator API to detect the operating system. Use the Platform
 * API instead." The report therefore asks this helper, and describes the operating
 * system exclusively through `Platform`.
 *
 * `navigator.mediaDevices` itself is not sniffing: it is the only way to reach a
 * camera from a renderer, and it lives here and in `devices.ts` / `stream.ts`,
 * where capture belongs.
 */
export function supportedConstraints(): MediaTrackSupportedConstraints | null {
	try {
		return navigator.mediaDevices.getSupportedConstraints();
	} catch (e) {
		return null;
	}
}
