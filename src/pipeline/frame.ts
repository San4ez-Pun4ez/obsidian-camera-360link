import type { ImageFormat } from "../types";
import type { Preset } from "./preset";
import { planCrop } from "./crop";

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

/**
 * Encoder quality for one photo.
 *
 * The global `qualityPercent` setting wins when it is given, because it exists to
 * control the size/detail balance for the whole library without editing presets.
 * The preset value is the fallback, so a preset re-rendered on its own still has
 * a sensible quality. PNG ignores the number entirely.
 */
export function qualityFor(
	format: ImageFormat,
	preset: Preset,
	qualityPercent?: number,
): number | undefined {
	if (format === "png") return undefined;
	const override = typeof qualityPercent === "number" && Number.isFinite(qualityPercent) ? qualityPercent : 0;
	const base = override > 0 ? override / 100 : preset.quality;
	return Math.min(Math.max(base, 0.5), 1);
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
 * Produces the processed file: the capture itself, or the region selected by the
 * framing preset.
 *
 * Two rules keep black bars out of the result:
 *
 * 1. The canvas takes the size of the **crop region**, never a fixed canvas that
 *    the image is fitted into. A 4:3 preset on a 3840×2160 capture yields a
 *    2880×2160 file, not a 3840×2160 file with 480 px of background on each side.
 * 2. Nothing is ever painted behind the image. The old code filled the canvas
 *    with `preset.background` first, which is exactly what baked the bars into
 *    the saved photo where no CSS could remove them.
 *
 * `Original` (aspect 0) keeps the native dimensions. When the incoming blob
 * already matches the target format and needs no crop or resize, it is passed
 * through untouched, which avoids a needless generation loss.
 */
export async function renderToPreset(
	blob: Blob,
	preset: Preset,
	format: ImageFormat,
	qualityPercent?: number,
): Promise<RenderResult> {
	const targetMime = MIME_BY_FORMAT[format] ?? "image/jpeg";
	const quality = qualityFor(format, preset, qualityPercent);

	const bitmap = await createImageBitmap(blob);
	try {
		const srcW = bitmap.width;
		const srcH = bitmap.height;
		const plan = planCrop(srcW, srcH, preset);

		const untouched =
			plan.source.x === 0 &&
			plan.source.y === 0 &&
			plan.source.width === srcW &&
			plan.source.height === srcH &&
			plan.outWidth === srcW &&
			plan.outHeight === srcH;

		if (untouched && (blob.type || "").toLowerCase() === targetMime) {
			const ext = extForMime(blob.type);
			return { blob, width: srcW, height: srcH, ext: ext === "bin" ? extForFormat(format) : ext };
		}

		const canvas = document.createElement("canvas");
		canvas.width = plan.outWidth;
		canvas.height = plan.outHeight;
		const ctx = canvas.getContext("2d");
		if (!ctx) throw new Error("Canvas 2D is unavailable");

		ctx.imageSmoothingEnabled = true;
		ctx.imageSmoothingQuality = "high";

		// source region -> whole canvas: the output has no area outside the photo
		ctx.drawImage(
			bitmap,
			plan.source.x,
			plan.source.y,
			plan.source.width,
			plan.source.height,
			0,
			0,
			plan.outWidth,
			plan.outHeight,
		);

		if (preset.borderPx > 0) {
			// stroked on top of the photo, so it cannot create padding either
			const line = Math.max(1, Math.round(preset.borderPx));
			ctx.strokeStyle = preset.borderColor;
			ctx.lineWidth = line;
			ctx.strokeRect(line / 2, line / 2, plan.outWidth - line, plan.outHeight - line);
		}

		const out = await encodeCanvas(canvas, targetMime, quality);
		return {
			blob: out,
			width: plan.outWidth,
			height: plan.outHeight,
			ext: extForFormat(format),
		};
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
