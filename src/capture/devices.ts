import { CameraDevice } from "../types";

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

export async function listCameras(): Promise<CameraDevice[]> {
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
		result.push({ deviceId: device.deviceId, label });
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
