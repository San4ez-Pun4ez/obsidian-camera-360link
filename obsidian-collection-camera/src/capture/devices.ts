import { CameraDevice } from "../types";

/**
 * Device labels are empty until camera permission has been granted at least
 * once, so open a throwaway stream before enumerating.
 */
export async function warmUpPermissions(): Promise<void> {
	try {
		const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
		stream.getTracks().forEach((t) => t.stop());
	} catch (e) {
		console.warn("[collection-camera] camera permission warmup failed", e);
	}
}

export async function listCameras(): Promise<CameraDevice[]> {
	const all = await navigator.mediaDevices.enumerateDevices();
	const seen = new Map<string, CameraDevice>();
	let index = 0;
	for (const device of all) {
		if (device.kind !== "videoinput") continue;
		index += 1;
		const label = device.label || "Camera " + index;
		// two identical cameras report the same label; keep both, disambiguated
		const label2 = seen.has(label) ? label + " (" + (seen.size + 1) + ")" : label;
		seen.set(device.deviceId, { deviceId: device.deviceId, label: label2 });
	}
	return Array.from(seen.values());
}

/**
 * deviceId changes between sessions, after a replug and after a driver update,
 * so the persisted profile key is the label.
 */
export function findDeviceByLabel(devices: CameraDevice[], label: string): CameraDevice | null {
	if (!label) return null;
	return devices.find((d) => d.label === label) ?? null;
}
