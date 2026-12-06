import type { ImageFormat } from "../types";
import type { Preset } from "./preset";

export interface RenderResult {
	blob: Blob;
	width: number;
	height: number;
	/** extension matching the actual blob contents, not a hardcoded guess */
	ext: string;
}

export const MIME_BY_FORMAT: Record<ImageFormat, string> = {
	jpeg: "image/jpeg",
	webp: "image/webp",
	png: "image/png",
};

/**
 * The extension must always describe the bytes that were written. ImageCapture
 * returns image/png while the plugin used to hardcode ".jpg", which produced PNG
 * data with a JPEG extension in the vault.
 */
export function extForMime(mime: string): string {
	const value = (mime ?? "").toLowerCase();
	if (value.includes("png")) return "png";
	if (value.includes("webp")) return "webp";
	if (value.includes("jpeg") || value.includes("jpg")) return "jpg";
	if (value.includes("gif")) return "gif";
	if (value.includes("bmp")) return "bmp";
	return "bin";
}

export function extForFormat(format: ImageFormat): string {
	return extForMime(MIME_BY_FORMAT[format] ?? "image/jpeg");
}

/** quality only makes sense for lossy formats; PNG ignores it */
function qualityFor(format: ImageFormat, preset: Preset): number | undefined {
	if (format === "png") return undefined;
	if (format === "webp") return Math.min(Math.max(preset.quality, 0.5), 0.95);
	return Math.min(Math.max(preset.quality, 0.5), 1);
}

async function encodeCanvas(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
	return new Promise<Blob>((resolve, reject) => {
		canvas.toBlob(
			(result) => (result ? resolve(result) : reject(new Error("Failed to encode the image"))),
			mime,
			quality,
		);
	});
}

/**
 * Produces the processed file: either the capture itself, re-encoded to the
 * chosen format, or the capture fitted into the preset canvas.
 *
 * `Original` (aspect 0) keeps the native dimensions. When the incoming blob
 * already matches the target format it is passed through untouched, which avoids
 * a needless generation loss.
 */
export async function renderToPreset(blob: Blob, preset: Preset, format: ImageFormat): Promise<RenderResult> {
	const targetMime = MIME_BY_FORMAT[format] ?? "image/jpeg";
	const quality = qualityFor(format, preset);

	const bitmap = await createImageBitmap(blob);
	try {
		const srcW = bitmap.width;
		const srcH = bitmap.height;

		if (preset.aspect <= 0) {
			const sameFormat = (blob.type || "").toLowerCase() === targetMime;
			if (sameFormat) {
				const ext = extForMime(blob.type);
				return { blob, width: srcW, height: srcH, ext: ext === "bin" ? extForFormat(format) : ext };
			}

			const canvas = document.createElement("canvas");
			canvas.width = srcW;
			canvas.height = srcH;
			const ctx = canvas.getContext("2d");
			if (!ctx) throw new Error("Canvas 2D is unavailable");
			ctx.imageSmoothingEnabled = true;
			ctx.imageSmoothingQuality = "high";
			ctx.drawImage(bitmap, 0, 0, srcW, srcH);

			const out = await encodeCanvas(canvas, targetMime, quality);
			return { blob: out, width: srcW, height: srcH, ext: extForFormat(format) };
		}

		const longSide = Math.max(400, Math.round(preset.longSide || Math.max(srcW, srcH)));
		let outW: number;
		let outH: number;
		if (preset.aspect >= 1) {
			outW = longSide;
			outH = Math.max(1, Math.round(longSide / preset.aspect));
		} else {
			outH = longSide;
			outW = Math.max(1, Math.round(longSide * preset.aspect));
		}

		const canvas = document.createElement("canvas");
		canvas.width = outW;
		canvas.height = outH;
		const ctx = canvas.getContext("2d");
		if (!ctx) throw new Error("Canvas 2D is unavailable");

		ctx.fillStyle = preset.background;
		ctx.fillRect(0, 0, outW, outH);

		const inset = Math.round(Math.min(outW, outH) * preset.marginPct);
		const availW = Math.max(1, outW - inset * 2);
		const availH = Math.max(1, outH - inset * 2);
		const scale = Math.min(availW / srcW, availH / srcH);
		const w = Math.max(1, Math.round(srcW * scale));
		const h = Math.max(1, Math.round(srcH * scale));
		const x = Math.round((outW - w) / 2);
		const y = Math.round((outH - h) / 2);

		ctx.imageSmoothingEnabled = true;
		ctx.imageSmoothingQuality = "high";
		ctx.drawImage(bitmap, x, y, w, h);

		if (preset.borderPx > 0) {
			ctx.strokeStyle = preset.borderColor;
			ctx.lineWidth = preset.borderPx;
			ctx.strokeRect(x, y, w, h);
		}

		const out = await encodeCanvas(canvas, targetMime, quality);
		return { blob: out, width: outW, height: outH, ext: extForFormat(format) };
	} finally {
		if (typeof (bitmap as any).close === "function") (bitmap as any).close();
	}
}

/**
 * Cheap sharpness estimate: variance of a Laplacian on a 320 px copy. Not a
 * laboratory metric, just enough to catch an autofocus miss before the subject
 * is put away.
 */
export async function sharpnessScore(blob: Blob): Promise<number> {
	const bitmap = await createImageBitmap(blob);
	try {
		const size = 320;
		const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
		const w0 = Math.max(2, Math.round(bitmap.width * scale));
		const h0 = Math.max(2, Math.round(bitmap.height * scale));

		const canvas = document.createElement("canvas");
		canvas.width = w0;
		canvas.height = h0;
		const ctx = canvas.getContext("2d");
		if (!ctx) return 0;
		ctx.drawImage(bitmap, 0, 0, w0, h0);

		const data = ctx.getImageData(0, 0, w0, h0).data;
		const gray = new Float32Array(w0 * h0);
		for (let i = 0; i < w0 * h0; i++) {
			gray[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
		}

		let sum = 0;
		let sumSq = 0;
		let count = 0;
		for (let y = 1; y < h0 - 1; y++) {
			for (let x = 1; x < w0 - 1; x++) {
				const i = y * w0 + x;
				const lap = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w0] - gray[i + w0];
				sum += lap;
				sumSq += lap * lap;
				count++;
			}
		}
		if (!count) return 0;
		const mean = sum / count;
		return sumSq / count - mean * mean;
	} finally {
		if (typeof (bitmap as any).close === "function") (bitmap as any).close();
	}
}
