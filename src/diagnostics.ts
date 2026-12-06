import { App, Notice } from "obsidian";
import { CollectionCameraSettings } from "./settings";
import { listCameras, warmUpPermissions } from "./capture/devices";
import { openStream, stopStream, streamInfo, trackCapabilities } from "./capture/stream";
import { captureStill, grabFrame } from "./capture/photo";
import { CameraDevice } from "./types";
import { Lang, translate } from "./i18n";

export const REPORT_PATH = "Camera 360Link Diagnostics.md";

/** resolutions tested in addition to the configured one */
const EXTRA_RESOLUTIONS: Array<[number, number]> = [
	[1920, 1080],
	[1280, 720],
];

function nowIso(): string {
	return new Date().toISOString();
}

function safeJson(value: unknown): string {
	try {
		return JSON.stringify(value, null, 2);
	} catch (e) {
		return "could not serialize: " + String(e);
	}
}

async function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Attaches a stream to a detached video element and waits until a real frame
 * arrives. Without the wait videoWidth is 0 and the frame grab fails.
 */
async function makeVideo(stream: MediaStream): Promise<HTMLVideoElement> {
	const video = document.createElement("video");
	video.muted = true;
	video.autoplay = true;
	video.playsInline = true;
	video.srcObject = stream;

	await new Promise<void>((resolve) => {
		let settled = false;
		const finish = () => {
			if (settled) return;
			settled = true;
			resolve();
		};
		video.onloadedmetadata = finish;
		setTimeout(finish, 3000);
	});

	try {
		await video.play();
	} catch (e) {
		/* ignore, only pixels are needed */
	}

	for (let i = 0; i < 30; i++) {
		if (video.videoWidth > 0) break;
		await sleep(100);
	}
	return video;
}

async function blobMeta(blob: Blob): Promise<string> {
	const kb = (blob.size / 1024).toFixed(1);
	let dims = "size unknown";
	try {
		const bitmap = await createImageBitmap(blob);
		dims = bitmap.width + "×" + bitmap.height;
		if (typeof (bitmap as any).close === "function") (bitmap as any).close();
	} catch (e) {
		dims = "could not read: " + String(e);
	}
	return kb + " KB, " + (blob.type || "no type") + ", " + dims;
}

/** resolution negotiation only: what the driver actually grants */
async function probeResolution(device: CameraDevice, w: number, h: number): Promise<string> {
	let stream: MediaStream | null = null;
	try {
		stream = await openStream({ deviceId: device.deviceId, width: w, height: h });
		const info = streamInfo(stream);
		return "- request " + w + "×" + h + " → got **" + info.width + "×" + info.height + "**";
	} catch (e) {
		return "- request " + w + "×" + h + " → error: " + String(e);
	} finally {
		stopStream(stream);
	}
}

/** one camera: sizes, capabilities, still versus frame from the stream */
async function probeDevice(device: CameraDevice, settings: CollectionCameraSettings): Promise<string[]> {
	const out: string[] = [];
	out.push("## " + device.label + (device.virtual ? " (virtual)" : ""));
	out.push("");
	out.push("- deviceId: `" + device.deviceId.slice(0, 16) + "…`");
	out.push("");

	out.push("### Resolution negotiation");
	out.push("");
	const requests: Array<[number, number]> = [
		[settings.requestWidth, settings.requestHeight],
		...EXTRA_RESOLUTIONS,
	];
	for (const [w, h] of requests) {
		out.push(await probeResolution(device, w, h));
		await sleep(150);
	}
	out.push("");

	let stream: MediaStream | null = null;
	let video: HTMLVideoElement | null = null;
	try {
		stream = await openStream({
			deviceId: device.deviceId,
			width: settings.requestWidth,
			height: settings.requestHeight,
		});
		video = await makeVideo(stream);

		const track = stream.getVideoTracks()[0];
		const info = streamInfo(stream);

		out.push("### Live stream");
		out.push("");
		out.push("- actual resolution: " + info.width + "×" + info.height);
		out.push("- video element: " + video.videoWidth + "×" + video.videoHeight);
		out.push("- track state: " + (track ? track.readyState : "no track"));
		out.push("");

		out.push("### Track settings (getSettings)");
		out.push("");
		out.push("```json");
		out.push(safeJson(track && track.getSettings ? track.getSettings() : {}));
		out.push("```");
		out.push("");

		const caps = trackCapabilities(stream);
		out.push("### Device capabilities (getCapabilities)");
		out.push("");
		out.push(caps ? "```json\n" + safeJson(caps) + "\n```" : "device does not expose capabilities");
		out.push("");

		out.push("### Still versus video frame");
		out.push("");
		const ImageCaptureCtor = (window as any).ImageCapture;
		out.push("- window.ImageCapture: " + (typeof ImageCaptureCtor === "function" ? "present" : "absent"));

		if (track && typeof ImageCaptureCtor === "function") {
			try {
				const capture = new ImageCaptureCtor(track);
				out.push("- takePhoto: " + (typeof capture.takePhoto === "function" ? "present" : "absent"));

				if (typeof capture.getPhotoCapabilities === "function") {
					try {
						const photoCaps = await capture.getPhotoCapabilities();
						out.push("- getPhotoCapabilities: ```json\n" + safeJson(photoCaps) + "\n```");
					} catch (e) {
						out.push("- getPhotoCapabilities → error: " + String(e));
					}
				}

				if (typeof capture.takePhoto === "function") {
					const t0 = performance.now();
					try {
						const still = await capture.takePhoto();
						const ms = (performance.now() - t0).toFixed(0);
						out.push("- takePhoto → " + (await blobMeta(still)) + " in " + ms + " ms");
					} catch (e) {
						out.push("- takePhoto → error: " + String(e));
					}
				}
			} catch (e) {
				out.push("- ImageCapture could not be created: " + String(e));
			}
		}

		const t1 = performance.now();
		try {
			const frame = await grabFrame(video);
			const ms = (performance.now() - t1).toFixed(0);
			out.push("- video frame → " + (await blobMeta(frame)) + " in " + ms + " ms");
		} catch (e) {
			out.push("- video frame → error: " + String(e));
		}

		try {
			const used = await captureStill(stream, video);
			const via = used.source === "still" ? "full-resolution still" : "video frame fallback";
			out.push("- captureStill() picks → " + (await blobMeta(used.blob)) + " (" + via + ")");
		} catch (e) {
			out.push("- captureStill() → error: " + String(e));
		}
		out.push("");
	} catch (e) {
		out.push("### Stream could not be opened");
		out.push("");
		out.push("```\n" + String(e) + "\n```");
		out.push("");
	} finally {
		stopStream(stream);
		if (video) video.srcObject = null;
	}

	await sleep(200);
	return out;
}

/**
 * Collects everything needed to reason about the camera without physical access:
 * what the device really delivers, which UVC controls it exposes, and whether a
 * full-resolution still beats a frame from the video stream.
 *
 * Virtual cameras are always probed here, regardless of the display setting: the
 * point of the report is a complete picture of the environment.
 *
 * The report body is intentionally in English: it is a technical artifact meant
 * to be pasted into an issue. Only the notices are localized.
 */
export async function runDiagnostics(
	app: App,
	settings: CollectionCameraSettings,
	lang: Lang,
): Promise<string> {
	new Notice(translate(lang, "notice.diagRunning"));

	const lines: string[] = [];
	lines.push("# Camera 360Link diagnostics");
	lines.push("");
	lines.push("- time: " + nowIso());
	lines.push("- plugin version: 0.3.1");
	lines.push("- requested resolution: " + settings.requestWidth + "×" + settings.requestHeight);
	lines.push("- preset: " + settings.presetId);
	lines.push("- image format: " + settings.imageFormat);
	lines.push("- insertion mode: " + settings.insertionMode);
	lines.push("- filename template: " + settings.filenameTemplate);
	lines.push("- virtual cameras listed: yes (always probed)");
	lines.push("");

	const proc = (window as any).process;
	if (proc && proc.versions) {
		lines.push("## Environment");
		lines.push("");
		lines.push("- Electron: " + (proc.versions.electron ?? "?"));
		lines.push("- Chromium: " + (proc.versions.chrome ?? "?"));
		lines.push("- Node in renderer: " + (proc.versions.node ?? "?"));
		lines.push("- platform: " + (proc.platform ?? "?") + " / " + (proc.arch ?? "?"));
		lines.push("");
	}

	lines.push("## Browser");
	lines.push("");
	lines.push("- userAgent: `" + navigator.userAgent + "`");
	lines.push("- hardwareConcurrency: " + (navigator.hardwareConcurrency ?? "?"));
	lines.push("");

	try {
		const supported = navigator.mediaDevices.getSupportedConstraints();
		lines.push("## Supported constraints");
		lines.push("");
		lines.push("```json");
		lines.push(safeJson(supported));
		lines.push("```");
		lines.push("");
	} catch (e) {
		lines.push("getSupportedConstraints failed: " + String(e));
		lines.push("");
	}

	await warmUpPermissions();

	let devices: CameraDevice[] = [];
	try {
		devices = await listCameras(true);
	} catch (e) {
		lines.push("## Camera enumeration failed");
		lines.push("");
		lines.push("```\n" + String(e) + "\n```");
	}

	lines.push("## Cameras found: " + devices.length);
	lines.push("");
	devices.forEach((device, index) => {
		lines.push(index + 1 + ". " + device.label + (device.virtual ? " — virtual" : ""));
	});
	lines.push("");

	for (const device of devices) {
		lines.push(...(await probeDevice(device, settings)));
	}

	const report = lines.join("\n");

	try {
		await app.vault.adapter.write(REPORT_PATH, report);
		new Notice(translate(lang, "notice.diagSaved", { path: REPORT_PATH }));
	} catch (e) {
		console.error("[camera-360link] failed to write diagnostics", e);
		new Notice(translate(lang, "notice.diagFailed", { error: String(e) }));
	}

	return report;
}
