import { App, Notice } from "obsidian";
import { CollectionCameraSettings } from "./settings";
import { listCameras, warmUpPermissions } from "./capture/devices";
import { openStream, stopStream, streamInfo, trackCapabilities } from "./capture/stream";
import { captureStill, grabFrame } from "./capture/photo";
import { CameraDevice } from "./types";

export const REPORT_PATH = "Collection Camera Diagnostics.md";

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
		return "не удалось сериализовать: " + String(e);
	}
}

async function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Attaches a stream to a detached video element and waits until a real frame
 * arrives. Without the wait, videoWidth is 0 and the frame grab fails.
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
		/* ignore, we only need pixels */
	}

	for (let i = 0; i < 30; i++) {
		if (video.videoWidth > 0) break;
		await sleep(100);
	}
	return video;
}

async function blobMeta(blob: Blob): Promise<string> {
	const kb = (blob.size / 1024).toFixed(1);
	let dims = "размер неизвестен";
	try {
		const bitmap = await createImageBitmap(blob);
		dims = bitmap.width + "×" + bitmap.height;
		if (typeof (bitmap as any).close === "function") (bitmap as any).close();
	} catch (e) {
		dims = "не удалось прочитать: " + String(e);
	}
	return kb + " КБ, " + (blob.type || "без типа") + ", " + dims;
}

/** one camera, full contact: sizes, capabilities, still vs frame */
async function probeDevice(device: CameraDevice, settings: CollectionCameraSettings): Promise<string[]> {
	const out: string[] = [];
	out.push("## " + device.label);
	out.push("");
	out.push("- deviceId: `" + device.deviceId.slice(0, 16) + "…`");
	out.push("");

	// 1. resolution negotiation
	const requests: Array<[number, number]> = [
		[settings.requestWidth, settings.requestHeight],
		...EXTRA_RESOLUTIONS,
	];

	for (const [w, h] of requests) {
		let stream: MediaStream | null = null;
		try {
			stream = await openStream({ deviceId: device.deviceId, width: w, height: h });
			const info = streamInfo(stream);
			const levels = requests.map(([rw, rh]) => "запрос " + rw + "×" + rh + " → " + info.width + "×" + info.height);
			out.push("- " + levels[levels.length - 1].slice(levels[levels.length - 1].indexOf("запрос"), levels.length ? undefined : undefined));
			// simpler, explicit line below replaces the trick above
			out.pop();
			out.push("- запрос " + w + "×" + h + " → получено **" + info.width + "×" + info.height + "**");
		} catch (e) {
			out.push("- запрос " + w + "×" + h + " → ошибка: " + String(e));
		} finally {
			stopStream(stream);
		}
		await sleep(150);
	}

	out.push("");

	// 2. full probe at the configured resolution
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
		out.push("### Живой поток");
		out.push("");
		out.push("- фактическое разрешение: " + info.width + "×" + info.height);
		out.push("- элемент видео: " + video.videoWidth + "×" + video.videoHeight);
		out.push("- состояние трека: " + (track ? track.readyState : "нет трека"));
		out.push("");

		out.push("### Настройки трека (getSettings)");
		out.push("");
		out.push("```json");
		out.push(safeJson(track && track.getSettings ? track.getSettings() : {}));
		out.push("```");
		out.push("");

		const caps = trackCapabilities(stream);
		out.push("### Возможности устройства (getCapabilities)");
		out.push("");
		out.push(caps ? "```json\n" + safeJson(caps) + "\n```" : "устройство не отдаёт capabilities");
		out.push("");

		out.push("### Стилл против кадра из потока");
		out.push("");
		const ImageCaptureCtor = (window as any).ImageCapture;
		out.push("- window.ImageCapture: " + (typeof ImageCaptureCtor === "function" ? "есть" : "отсутствует"));

		if (track && typeof ImageCaptureCtor === "function") {
			try {
				const capture = new ImageCaptureCtor(track);
				out.push("- takePhoto: " + (typeof capture.takePhoto === "function" ? "есть" : "отсутствует"));
				if (typeof capture.getPhotoCapabilities === "function") {
					try {
						const photoCaps = await capture.getPhotoCapabilities();
						out.push("- getPhotoCapabilities: ```json\n" + safeJson(photoCaps) + "\n```");
					} catch (e) {
						out.push("- getPhotoCapabilities: ошибка " + String(e));
					}
				}
				if (typeof capture.takePhoto === "function") {
					const t0 = performance.now();
					try {
						const still = await capture.takePhoto();
						const ms = (performance.now() - t0).toFixed(0);
						out.push("- takePhoto → " + (await blobMeta(still)) + " за " + ms + " мс");
					} catch (e) {
						out.push("- takePhoto → ошибка: " + String(e));
					}
				}
			} catch (e) {
				out.push("- ImageCapture не создался: " + String(e));
			}
		}

		const t1 = performance.now();
		try {
			const frame = await grabFrame(video);
			const ms = (performance.now() - t1).toFixed(0);
			out.push("- кадр из потока → " + (await blobMeta(frame)) + " за " + ms + " мс");
		} catch (e) {
			out.push("- кадр из потока → ошибка: " + String(e));
		}

		// full capture path as the plugin actually uses it
		try {
			const used = await captureStill(stream, video);
			out.push("- captureStill() выбирает → " + (await blobMeta(used)));
		} catch (e) {
			out.push("- captureStill() → ошибка: " + String(e));
		}
		out.push("");
	} catch (e) {
		out.push("### Ошибка открытия потока");
		out.push("");
		out.push("```");
		out.push(String(e));
		out.push("```");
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
 * full-resolution still is better than a frame from the video stream.
 */
export async function runDiagnostics(app: App, settings: CollectionCameraSettings): Promise<string> {
	new Notice("Собираю диагностику камер, это займёт несколько секунд…");

	const lines: string[] = [];
	lines.push("# Диагностика Collection Camera");
	lines.push("");
	lines.push("- время: " + nowIso());
	lines.push("- версия плагина: 0.1.1");
	lines.push("- запрошенное разрешение: " + settings.requestWidth + "×" + settings.requestHeight);
	lines.push("- пресет: " + settings.presetId);
	lines.push("");

	const proc = (window as any).process;
	if (proc && proc.versions) {
		lines.push("## Окружение");
		lines.push("");
		lines.push("- Electron: " + (proc.versions.electron ?? "?"));
		lines.push("- Chromium: " + (proc.versions.chrome ?? "?"));
		lines.push("- Node в рендерере: " + (proc.versions.node ?? "?"));
		lines.push("- платформа: " + (proc.platform ?? "?") + " " + (proc.arch ?? "?"));
		lines.push("");
	}

	lines.push("## Браузер");
	lines.push("");
	lines.push("- userAgent: `" + navigator.userAgent + "`");
	lines.push("- hardwareConcurrency: " + (navigator.hardwareConcurrency ?? "?"));
	lines.push("");

	try {
		const supported = navigator.mediaDevices.getSupportedConstraints();
		lines.push("## Поддерживаемые констрейнты");
		lines.push("");
		lines.push("```json");
		lines.push(safeJson(supported));
		lines.push("```");
		lines.push("");
	} catch (e) {
		lines.push("Не удалось получить getSupportedConstraints: " + String(e));
		lines.push("");
	}

	await warmUpPermissions();

	let devices: CameraDevice[] = [];
	try {
		devices = await listCameras();
	} catch (e) {
		lines.push("## Ошибка перечисления камер");
		lines.push("");
		lines.push("```\n" + String(e) + "\n```");
	}

	lines.push("## Найдено камер: " + devices.length);
	lines.push("");
	devices.forEach((device, i) => {
		lines.push((i + 1) + ". " + device.label);
	});
	lines.push("");

	for (const device of devices) {
		const block = await probeDevice(device, settings);
		lines.push(...block);
	}

	const report = lines.join("\n");

	try {
		await app.vault.adapter.write(REPORT_PATH, report);
		new Notice("Отчёт сохранён: " + REPORT_PATH);
	} catch (e) {
		console.error("[collection-camera] failed to write diagnostics", e);
		new Notice("Не удалось записать отчёт: " + String(e));
	}

	return report;
}
