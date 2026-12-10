/**
 * Re-cropping already captured photos with the current framing preset.
 *
 * ## The situation this solves
 *
 * A preset is applied once, at capture time. The untouched capture is kept next to
 * it in the raw folder under **the same base name**, which is exactly what makes a
 * later re-render possible: change the preset, and every photo of the note can be
 * rebuilt from its raw original instead of being re-shot — which for a physical
 * collection is not an option at all.
 *
 * ## What is pure and what is not
 *
 * The matching half lives here and is covered by `test/reprocess.test.ts` without a
 * browser: an index of the raw folder by base name, a lookup for one photo, and a
 * plan of "photo → raw" pairs plus a count of the photos that have no raw twin.
 *
 * The encoding half is a single function at the bottom of the file. It touches a
 * canvas, so it can only run inside the app — but it is still one function with one
 * responsibility: make the bytes match the extension of the file that is already on
 * disk, because the file name must never change. A renamed photo would break the
 * embed in the note, and a note full of broken embeds is worse than a photo in the
 * old frame.
 */

import { extForMime } from "./pipeline/frame";

/** the raw folder, indexed by base name */
export interface RawIndex {
	/** base name without the extension → full path of the raw file */
	byBase: Map<string, string>;
}

/** one photo to rebuild, and the raw original to rebuild it from */
export interface ReprocessTarget {
	/** the processed file, written back at this exact path */
	photo: string;
	/** the untouched capture it is rendered from */
	raw: string;
}

export interface ReprocessPlan {
	targets: ReprocessTarget[];
	/** photos of this note that have no raw twin at all */
	skippedNoRaw: number;
}

/** the last path segment, for both separators a vault may use */
function baseNameOf(path: string): string {
	const clean = (path ?? "").replace(/\\/g, "/");
	const at = clean.lastIndexOf("/");
	return at < 0 ? clean : clean.slice(at + 1);
}

/** a file name without its final extension */
function stripExtension(name: string): string {
	const at = name.lastIndexOf(".");
	if (at <= 0) return name;
	return name.slice(0, at);
}

/** the base name of a path: no folder, no extension */
export function baseNameWithoutExtension(path: string): string {
	return stripExtension(baseNameOf(path));
}

/**
 * Indexes the raw folder by base name.
 *
 * The extension is dropped on purpose: the raw capture keeps whatever format the
 * camera produced (PNG from `ImageCapture`, WebP or JPEG from a video frame), which
 * is usually **not** the format of the processed file. Matching on the full name
 * would therefore miss almost every photo. A duplicate base name keeps the last
 * file seen, which mirrors "the newest capture wins" without pretending to know
 * modification times from a plain path list.
 */
export function buildRawIndex(rawFiles: string[]): RawIndex {
	const byBase = new Map<string, string>();
	for (const raw of rawFiles ?? []) {
		if (!raw || typeof raw !== "string") continue;
		const base = baseNameWithoutExtension(raw);
		// an empty or whitespace-only name is not a base name: it would answer for
		// every photo whose own name happened to be blank
		if (!base.trim()) continue;
		byBase.set(base, raw);
	}
	return { byBase };
}

/**
 * The raw original of one photo, or null when it has none.
 *
 * Matching is by base name only, so `Note (2026-01-01 10-00-00) №1.jpg` finds
 * `Note (2026-01-01 10-00-00) №1.png`. A photo of another note of the same platform
 * lives in the same folder and differs in the base name, so it never matches.
 */
export function matchRawForPhoto(photoPath: string, index: RawIndex): string | null {
	if (!photoPath || !index || !index.byBase) return null;
	const base = baseNameWithoutExtension(photoPath);
	if (!base) return null;
	return index.byBase.get(base) ?? null;
}

/**
 * Pairs every photo of the note with its raw original, in the order given.
 *
 * The order is preserved rather than sorted here: the caller passes the result of
 * `notePhotos`, which is already in `№N` order, and re-sorting would hide a change
 * in that order instead of showing it.
 */
export function planReprocess(photoFiles: string[], rawFiles: string[]): ReprocessPlan {
	const index = buildRawIndex(rawFiles);
	const targets: ReprocessTarget[] = [];
	let skippedNoRaw = 0;

	for (const photo of photoFiles ?? []) {
		if (!photo || typeof photo !== "string") continue;
		const raw = matchRawForPhoto(photo, index);
		if (raw) targets.push({ photo, raw });
		else skippedNoRaw += 1;
	}

	return { targets, skippedNoRaw };
}

/** the extension of a path, lowercase and without the dot */
export function extensionOf(path: string): string {
	const name = baseNameOf(path).toLowerCase();
	const at = name.lastIndexOf(".");
	if (at < 0 || at === name.length - 1) return "";
	return name.slice(at + 1);
}

/**
 * The MIME type for an extension a processed file may already carry.
 *
 * `contentTypeFor` in the storage layer answers the same question for a write, but
 * it lives in a module that imports Obsidian; this one stays importable by a test
 * that runs without the app. An unknown extension maps to an empty string, which
 * the caller treats as "nothing to do here" rather than sending a guess to the
 * encoder.
 */
export function mimeForExtension(extension: string): string {
	switch ((extension ?? "").toLowerCase()) {
		case "png":
			return "image/png";
		case "webp":
			return "image/webp";
		case "jpg":
		case "jpeg":
			return "image/jpeg";
		default:
			return "";
	}
}

/** the canvas encoder, the same shape the capture pipeline uses */
async function encodeCanvas(
	blob: Blob,
	mime: string,
	quality: number | undefined,
): Promise<ArrayBuffer> {
	const bitmap = await createImageBitmap(blob);
	try {
		const canvas = createEl("canvas");
		canvas.width = bitmap.width;
		canvas.height = bitmap.height;
		const ctx = canvas.getContext("2d");
		if (!ctx) throw new Error("Canvas 2D is unavailable");

		ctx.imageSmoothingEnabled = true;
		ctx.imageSmoothingQuality = "high";
		ctx.drawImage(bitmap, 0, 0);

		const out = await new Promise<Blob>((resolve, reject) => {
			canvas.toBlob(
				(result) => (result ? resolve(result) : reject(new Error("Failed to encode the image"))),
				mime,
				quality,
			);
		});
		return out.arrayBuffer();
	} finally {
		bitmap.close();
	}
}

/**
 * The bytes to write at an existing path, re-encoded only when they have to be.
 *
 * The processed file is overwritten **at its own path with its own extension**, so
 * every embed in the note keeps working. When the renderer produced that same
 * format there is nothing to do and `null` comes back, which tells the caller to
 * write the rendered blob as it is — no needless generation loss on the common
 * path. When the settings now ask for a different format than the file on disk
 * carries, the pixels are re-encoded into the file's own format instead of
 * renaming the file and breaking the link.
 *
 * PNG is encoded without a quality argument because the format ignores it.
 */
export async function bytesForExistingFile(
	blob: Blob,
	photoPath: string,
	qualityPercent?: number,
): Promise<ArrayBuffer | null> {
	const existing = extensionOf(photoPath);
	const produced = extForMime(blob.type);
	if (!existing || produced === existing) return null;

	const mime = mimeForExtension(existing);
	if (!mime) return null;

	const quality =
		mime === "image/png"
			? undefined
			: Math.min(
					Math.max(
						typeof qualityPercent === "number" && Number.isFinite(qualityPercent) && qualityPercent > 0
							? qualityPercent / 100
							: 0.95,
						0.5,
					),
					1,
				);

	return encodeCanvas(blob, mime, quality);
}
