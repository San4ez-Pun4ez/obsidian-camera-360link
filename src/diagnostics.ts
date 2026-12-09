import { App, Notice, Platform } from "obsidian";
import { CollectionCameraSettings } from "./settings";
import { listCameras, warmUpPermissions } from "./capture/devices";
import {
	describeAttemptsList,
	describeFailure,
	OPEN_TIMEOUT_MS,
	OpenOutcome,
	openStreamWithTimeout,
	stopStream,
	streamInfo,
	trackCapabilities,
} from "./capture/stream";
import { captureStill, grabFrame } from "./capture/photo";
import { asRecord, createImageCapture, hasImageCapture, supportedConstraints } from "./capture/media";
import { classifyCameraFailure } from "./capture/stream-fallback";
import { CameraDevice } from "./types";
import { Lang, translate } from "./i18n";
import { buildReportBody } from "./diagnostics-body";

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
	} catch {
		return "could not serialize";
	}
}

/**
 * The operating system as Obsidian reports it.
 *
 * The public `Platform` helpers are the only source for this: sniffing the user
 * agent is unreliable inside Electron and is rejected by the community review.
 */
function describePlatform(): string {
	const os = Platform.isWin
		? "Windows"
		: Platform.isMacOS
			? "macOS"
			: Platform.isLinux
				? "Linux"
				: "unknown";
	const kind = Platform.isMobile ? "mobile" : "desktop";
	return os + " (" + kind + ")";
}

/**
 * Electron and Chromium versions, when the renderer exposes them.
 *
 * These live on `process.versions` inside Obsidian's renderer, which the DOM
 * library does not describe, so the value is narrowed through `asRecord` rather
 * than read off an `any`.
 */
function rendererVersions(): Record<string, string> {
	const proc = asRecord(asRecord(window)?.process);
	const versions = asRecord(proc?.versions);
	const out: Record<string, string> = {};
	if (!versions) return out;
	for (const key of ["electron", "chrome", "node"]) {
		const value = versions[key];
		if (typeof value === "string") out[key] = value;
	}
	return out;
}

async function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/**
 * Attaches a stream to a detached video element and waits until a real frame
 * arrives. Without the wait videoWidth is 0 and the frame grab fails.
 */
async function makeVideo(stream: MediaStream): Promise<HTMLVideoElement> {
	const video = createEl("video");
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
		window.setTimeout(finish, 3000);
	});

	try {
		await video.play();
	} catch {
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
		bitmap.close();
	} catch (e) {
		dims = "could not read: " + String(e);
	}
	return kb + " KB, " + (blob.type || "no type") + ", " + dims;
}

/**
 * What happened, in the browser's own words.
 *
 * The report used to print "device busy" for every failure, which is the one
 * explanation that is almost always wrong: a privacy setting, a stale device id
 * and a driver that refuses 4K all look the same from there. The failure name and
 * the attempts that were made now go into the line, so the cause is visible
 * without a second run.
 *
 * Since 0.8.8 a device claimed by another application has its own sentence here
 * too: the report is what a maintainer reads first, and "in use" is a different
 * instruction to the user than "no answer within 15000 ms".
 */
function describeOutcome(outcome: OpenOutcome): string {
	if (outcome.status === "ok") return "opened (" + describeAttemptsList(outcome.attempts) + ")";

	const kind = classifyCameraFailure(outcome.failure.name);
	const detail = describeFailure(outcome.failure);
	const attempts = describeAttemptsList(outcome.attempts);

	if (outcome.status === "in-use") {
		return (
			"camera is in use by another application (`" +
			detail +
			"`), so the device was skipped (attempts: " +
			attempts +
			")"
		);
	}
	if (outcome.status === "busy") {
		return (
			"no answer within " +
			outcome.afterMs +
			" ms, class `" +
			kind +
			"`, so the device was skipped (attempts: " +
			attempts +
			")"
		);
	}
	return "error `" + detail + "`, class `" + kind + "` (attempts: " + attempts + ")";
}

/** resolution negotiation only: what the driver actually grants */
async function probeResolution(
	device: CameraDevice,
	w: number,
	h: number,
): Promise<{ line: string; outcome: OpenOutcome }> {
	const outcome = await openStreamWithTimeout({ deviceId: device.deviceId, width: w, height: h }, OPEN_TIMEOUT_MS);
	const request = "- request " + w + "×" + h;
	const attempts = describeAttemptsList(outcome.attempts);

	if (outcome.status === "in-use") {
		return {
			line:
				request +
				" → **camera is in use by another application** (`" +
				outcome.failure.name +
				"`, attempts: " +
				attempts +
				")",
			outcome,
		};
	}
	if (outcome.status === "busy") {
		return {
			line: request + " → **no answer in " + outcome.afterMs + " ms** (`Timeout`, attempts: " + attempts + ")",
			outcome,
		};
	}
	if (outcome.status === "error") {
		return {
			line: request + " → error `" + describeFailure(outcome.failure) + "` (attempts: " + attempts + ")",
			outcome,
		};
	}

	try {
		const info = streamInfo(outcome.stream);
		return { line: request + " → got **" + info.width + "×" + info.height + "**", outcome };
	} finally {
		stopStream(outcome.stream);
	}
}

/**
 * One camera: sizes, capabilities, still versus frame.
 *
 * A device that does not answer within the deadline is skipped entirely: it is
 * held by another application, and probing it further would stall the whole run.
 */
async function probeDevice(device: CameraDevice, settings: CollectionCameraSettings): Promise<string[]> {
	const out: string[] = [];
	out.push("## " + device.label + (device.virtual ? " (virtual)" : ""));
	out.push("");
	out.push("- deviceId: `" + device.deviceId.slice(0, 16) + "…`");
	out.push("");

	const requests: Array<[number, number]> = [
		[settings.requestWidth, settings.requestHeight],
		...EXTRA_RESOLUTIONS,
	];

	out.push("### Resolution negotiation");
	out.push("");

	for (let i = 0; i < requests.length; i++) {
		const [w, h] = requests[i];
		const result = await probeResolution(device, w, h);
		out.push(result.line);

		/*
		 * The configured resolution is tried first. If the very first request fails,
		 * the remaining ones are not tried: a permission error or a held device fails
		 * the same way at every resolution, and three timeouts turn a diagnostic run
		 * into half a minute of waiting for the same answer.
		 */
		if (i === 0 && result.outcome.status !== "ok") {
			const failure = result.outcome;
			out.push("");
			out.push("### Skipped");
			out.push("");
			out.push(
				"The first request failed, so the remaining resolutions were not tried. " +
					"Failure `" +
					failure.failure.name +
					"`, class `" +
					classifyCameraFailure(failure.failure.name) +
					"`, attempts: " +
					describeAttemptsList(failure.attempts) +
					".",
			);
			out.push("");
			out.push(
				"`NotAllowedError` means the operating system is blocking camera access for Obsidian, not that the camera is busy. " +
					"`NotReadableError`, and an `AbortError` reading \"Timeout starting video source\", mean another process holds the device. " +
					"`OverconstrainedError` means the driver refused the requested resolution — the plugin retried with minimal constraints before giving up, and the attempt list above shows how far it got.",
			);
			out.push("");
			return out;
		}
		if (i > 0 && result.outcome.status === "ok") await sleep(150);
	}
	out.push("");

	let stream: MediaStream | null = null;
	let video: HTMLVideoElement | null = null;
	try {
		const opened = await openStreamWithTimeout(
			{ deviceId: device.deviceId, width: settings.requestWidth, height: settings.requestHeight },
			OPEN_TIMEOUT_MS,
		);
		if (opened.status !== "ok") {
			out.push("### Stream could not be opened");
			out.push("");
			out.push(describeOutcome(opened));
			out.push("");
			return out;
		}

		stream = opened.stream;
		out.push("### Open attempts");
		out.push("");
		out.push(
			"- " +
				describeAttemptsList(opened.attempts) +
				" — a retry means the first constraint set was refused and a cheaper one succeeded",
		);
		out.push("");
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
		out.push("- ImageCapture: " + (hasImageCapture() ? "present" : "absent"));

		const capture = track ? createImageCapture(track) : null;
		if (capture) {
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
		} else if (track) {
			out.push("- ImageCapture could not be created for this track");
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
 * The report is written incrementally: the header lands on disk before the first
 * camera is touched, and every camera block is flushed as soon as it is ready. A
 * run that dies halfway therefore still leaves a trail of where it stopped,
 * instead of leaving the previous report in place and looking like nothing
 * happened.
 *
 * Virtual devices are only probed when the setting asks for it: six virtual drivers
 * cost roughly half a minute of the run and rarely matter for capture.
 *
 * Every open has a deadline, and a failing device is skipped instead of blocking
 * the run. The failure is reported by name (`NotAllowedError`, `NotReadableError`,
 * `OverconstrainedError`, `Timeout`) together with the constraint sets that were
 * tried, so a permission problem is not mistaken for a busy camera — which is
 * exactly the mistake that made a working office webcam look broken.
 *
 * The operating system comes from `Platform`, the constraint list and
 * `ImageCapture` from `capture/media`: this file reads no browser globals of its
 * own, which is exactly what the community review asks for.
 *
 * `version` is the manifest version of the running plugin, passed in by the
 * caller, so the report cannot drift from the build that wrote it.
 *
 * The report body is intentionally in English: it is a technical artifact meant
 * to be pasted into an issue. Only the notifications are localized.
 */
export async function runDiagnostics(
	app: App,
	settings: CollectionCameraSettings,
	lang: Lang,
	version = "unknown",
): Promise<string> {
	const progress = new Notice(translate(lang, "notice.diagRunning"), 0);

	const startedAt = nowIso();
	const lines: string[] = [];
	/** last thing the run was doing, embedded into the in-progress marker */
	let step = "starting";
	const includeVirtual = settings.diagnosticsIncludeVirtual === true;

	const flush = async (finished: boolean): Promise<void> => {
		try {
			await app.vault.adapter.write(REPORT_PATH, buildReportBody(lines, startedAt, step, finished));
		} catch (e) {
			console.error("[camera-360link] failed to write the diagnostics report", e);
		}
	};

	try {
		const versions = rendererVersions();

		lines.push("# Camera 360Link diagnostics");
		lines.push("");
		lines.push("- started: " + startedAt);
		lines.push("- plugin version: " + version);
		lines.push("- operating system: " + describePlatform());
		lines.push("- Electron: " + (versions.electron ?? "?"));
		lines.push("- Chromium: " + (versions.chrome ?? "?"));
		lines.push("- Node in renderer: " + (versions.node ?? "?"));
		lines.push("- requested resolution: " + settings.requestWidth + "×" + settings.requestHeight);
		lines.push("- preset: " + settings.presetId);
		lines.push("- image format: " + settings.imageFormat);
		lines.push("- insertion mode: " + settings.insertionMode);
		lines.push("- filename template: " + settings.filenameTemplate);
		lines.push("- open timeout per device: " + OPEN_TIMEOUT_MS + " ms");
		lines.push("- virtual cameras probed: " + (includeVirtual ? "yes" : "no (disabled in settings)"));
		lines.push("");

		const supported = supportedConstraints();
		lines.push("## Supported constraints");
		lines.push("");
		if (supported) {
			lines.push("```json");
			lines.push(safeJson(supported));
			lines.push("```");
		} else {
			lines.push("not available in this environment");
		}
		lines.push("");

		// the header is on disk before any camera is touched
		step = "requesting camera permission";
		await flush(false);

		progress.setMessage(translate(lang, "notice.diagWarmup"));
		await warmUpPermissions();

		// enumerate everything so the report can say how many were hidden, then
		// keep only the devices the user asked to probe
		let allDevices: CameraDevice[] = [];
		try {
			allDevices = await listCameras(true);
		} catch (e) {
			lines.push("## Camera enumeration failed");
			lines.push("");
			lines.push("```\n" + String(e) + "\n```");
		}

		const devices = includeVirtual ? allDevices : allDevices.filter((device) => !device.virtual);
		const hidden = allDevices.length - devices.length;

		lines.push("## Cameras found: " + allDevices.length + " (" + devices.length + " probed" +
			(hidden > 0 ? ", " + hidden + " virtual hidden" : "") + ")");
		lines.push("");
		allDevices.forEach((device, index) => {
			const skipped = device.virtual && !includeVirtual ? " — virtual, not probed" : device.virtual ? " — virtual" : "";
			lines.push(index + 1 + ". " + device.label + skipped);
		});
		lines.push("");

		step = "device list written: " + devices.length + " camera(s)";
		await flush(false);

		for (let i = 0; i < devices.length; i++) {
			const device = devices[i];
			step = "camera " + (i + 1) + " of " + devices.length + ": " + device.label;
			progress.setMessage(
				translate(lang, "notice.diagProgress", {
					current: i + 1,
					total: devices.length,
					label: device.label,
				}),
			);

			const block = await probeDevice(device, settings);
			lines.push(...block);

			// every finished device is persisted immediately, so a hang on the next
			// one still leaves the trail of what was already measured
			await flush(false);
		}

		step = "writing the final report";
		progress.setMessage(translate(lang, "notice.diagWriting"));

		lines.push("## Finished");
		lines.push("");
		lines.push("- finished: " + nowIso());
		lines.push("- devices probed: " + devices.length);
		lines.push("");

		const report = lines.join("\n");
		await flush(true);

		progress.hide();
		new Notice(translate(lang, "notice.diagSaved", { path: REPORT_PATH }));
		return report;
	} catch (e) {
		// even a crash leaves the partial report on disk with the last step recorded
		lines.push("");
		lines.push("## Interrupted");
		lines.push("");
		lines.push("- failed at: " + step);
		lines.push("- time: " + nowIso());
		lines.push("");
		lines.push("```\n" + String(e) + "\n```");
		lines.push("");
		await flush(true);

		progress.hide();
		console.error("[camera-360link] diagnostics failed", e);
		new Notice(translate(lang, "notice.diagFailed", { error: String(e) }));

		return lines.join("\n");
	}
}
