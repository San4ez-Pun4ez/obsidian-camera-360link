import { CameraDevice } from "../types";

/**
 * Labels that identify virtual devices. They are hidden by default because a
 * typical desktop with OBS, NVIDIA Broadcast and a vendor utility installed ends
 * up with six or seven entries, most of them irrelevant for photography.
 */
const VIRTUAL_PATTERNS: RegExp[] = [
	/virtual\s*camera/i,
	/obs/i,
	/nvidia\s*broadcast/i,
	/animaze/i,
	/facerig/i,
	/imaging\s*edge/i,
	/manycam/i,
	/xsplit/i,
	/droidcam/i,
	/iriun/i,
	/epoccam/i,
	/\bcamo\b/i,
	/snap\s*camera/i,
	/splitcam/i,
];

export function isVirtualCamera(label: string): boolean {
	const value = label ?? "";
	return VIRTUAL_PATTERNS.some((pattern) => pattern.test(value));
}

/**
 * Device labels are empty until camera permission has been granted at least
 * once, so open a throwaway stream before enumerating.
 */
export async function warmUpPermissions(): Promise<void> {
	try {
		const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
		stream.getTracks().forEach((track) => track.stop());
	} catch (e) {
		console.warn("[camera-360link] camera permission warmup failed", e);
	}
}

/**
 * Lists cameras. Virtual devices are filtered out unless explicitly requested,
 * but they are always flagged so the caller can report how many were hidden.
 */
export async function listCameras(includeVirtual = false): Promise<CameraDevice[]> {
	const all = await navigator.mediaDevices.enumerateDevices();
	const result: CameraDevice[] = [];
	const usedLabels = new Set<string>();
	let index = 0;

	for (const device of all) {
		if (device.kind !== "videoinput") continue;
		index += 1;
		let label = device.label || "Camera " + index;
		// two identical cameras report the same label; keep both, disambiguated
		if (usedLabels.has(label)) label = label + " (" + index + ")";
		usedLabels.add(label);

		const virtual = isVirtualCamera(label);
		if (virtual && !includeVirtual) continue;
		result.push({ deviceId: device.deviceId, label, virtual });
	}
	return result;
}

/**
 * deviceId changes between sessions, after a replug and after a driver update,
 * so the persisted profile key is the label.
 */
export function findDeviceByLabel(devices: CameraDevice[], label: string): CameraDevice | null {
	if (!label) return null;
	return devices.find((device) => device.label === label) ?? null;
}
