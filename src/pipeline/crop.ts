import type { Preset } from "./preset";

/**
 * Framing maths, extracted so it can be tested without a canvas.
 *
 * A preset used to mean "fit the photo into a canvas of this aspect and fill the
 * rest with the background colour", which produced 4:3 photos inside a 16:9
 * frame with wide black bars on both sides. The saved file was still the size of
 * the canvas, so the bars were baked into the image and no CSS could remove them.
 *
 * Now a preset means "cut this aspect out of the capture": the canvas takes the
 * size of the cropped region itself, so nothing outside the image exists and no
 * background is ever painted.
 */

export interface CropRect {
	/** left edge in source pixels */
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface CropPlan {
	/** region of the source bitmap that survives */
	source: CropRect;
	/** canvas size, equal to the crop unless a long-side limit scales it down */
	outWidth: number;
	outHeight: number;
}

const MIN_SIDE = 1;
/** a margin larger than this would crop away almost the whole capture */
const MAX_MARGIN = 0.45;

function clampMargin(value: number): number {
	if (!Number.isFinite(value)) return 0;
	return Math.max(0, Math.min(MAX_MARGIN, value));
}

/**
 * Shares of the source frame that survive the crop, as fractions of its width
 * and height. The capture preview uses this to draw the framing frame, so the
 * overlay and the saved file can never disagree: both derive from this function.
 */
export function cropFractions(
	srcW: number,
	srcH: number,
	aspect: number,
	marginPct = 0,
): { fx: number; fy: number; fw: number; fh: number } {
	if (!(srcW > 0) || !(srcH > 0) || !(aspect > 0)) {
		return { fx: 0, fy: 0, fw: 1, fh: 1 };
	}

	const srcAspect = srcW / srcH;
	let fw = 1;
	let fh = 1;
	if (srcAspect > aspect) {
		// the source is wider than the preset: cut the sides
		fw = aspect / srcAspect;
	} else if (srcAspect < aspect) {
		// the source is taller: cut the top and bottom
		fh = srcAspect / aspect;
	}

	const m = clampMargin(marginPct);
	fw *= 1 - m;
	fh *= 1 - m;

	return { fx: (1 - fw) / 2, fy: (1 - fh) / 2, fw, fh };
}

/**
 * Scales a size down so its longest side fits `longSide`, never up.
 *
 * Upscaling a capture to reach a preset number adds no detail, so a smaller
 * camera frame keeps its own size instead of being blown up.
 */
function fitWithin(width: number, height: number, longSide: number): { w: number; h: number } {
	const limit = Math.round(longSide || 0);
	const longest = Math.max(width, height);
	if (limit <= 0 || longest <= limit) return { w: width, h: height };

	const scale = limit / longest;
	return {
		w: Math.max(MIN_SIDE, Math.round(width * scale)),
		h: Math.max(MIN_SIDE, Math.round(height * scale)),
	};
}

/**
 * The crop region and the canvas size for one capture.
 *
 * `aspect <= 0` is the Original preset: the whole frame, optionally scaled down
 * to `longSide`. Otherwise the largest centred region of the requested aspect is
 * taken, `marginPct` shrinks it a little inward, and the canvas gets exactly that
 * size.
 */
export function planCrop(srcW: number, srcH: number, preset: Preset | null | undefined): CropPlan {
	const width = Math.max(MIN_SIDE, Math.round(srcW));
	const height = Math.max(MIN_SIDE, Math.round(srcH));
	const aspect = preset?.aspect ?? 0;

	if (!(aspect > 0)) {
		const out = fitWithin(width, height, preset?.longSide ?? 0);
		return {
			source: { x: 0, y: 0, width, height },
			outWidth: out.w,
			outHeight: out.h,
		};
	}

	const fractions = cropFractions(width, height, aspect, preset?.marginPct ?? 0);
	const cropW = Math.max(MIN_SIDE, Math.round(width * fractions.fw));
	const cropH = Math.max(MIN_SIDE, Math.round(height * fractions.fh));
	const x = Math.max(0, Math.min(width - cropW, Math.round((width - cropW) / 2)));
	const y = Math.max(0, Math.min(height - cropH, Math.round((height - cropH) / 2)));

	const out = fitWithin(cropW, cropH, preset?.longSide ?? 0);
	return {
		source: { x, y, width: cropW, height: cropH },
		outWidth: out.w,
		outHeight: out.h,
	};
}
