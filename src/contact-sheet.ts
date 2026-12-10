/**
 * Contact sheet: every photo of one note as a single grid image.
 *
 * ## Why this exists
 *
 * A gallery section shows the photos in reading order, but "the whole note at one
 * glance" is what a publication, a message to a seller or a shelf overview needs.
 * A contact sheet is that glance: one file, numbered cells, the same order the
 * gallery uses.
 *
 * ## Two halves, on purpose
 *
 * `planContactSheetGrid` and `fitRect` are pure arithmetic and are covered by
 * `test/contact-sheet.test.ts` without a browser: how many columns a count of
 * photos needs, where each cell sits, and how a photo is fitted into a cell
 * without cropping it.
 *
 * `buildContactSheet` is the canvas: a thin function in the style of
 * `pipeline/frame.ts` — `createEl("canvas")`, `drawImage`, `toBlob`, nothing else.
 * The background is painted `#111111` because this is a composite, not a photo: a
 * contact sheet with transparent holes looks broken in every viewer.
 *
 * ## Letterbox, never crop
 *
 * A cell is square and a photo usually is not. Fitting it by cropping (cover)
 * would silently cut the corners off a box or a cartridge — the exact detail the
 * photo was taken for. Contain it, centre it, leave the background visible: the
 * contact sheet is an index, not a second framing pass.
 */

/** the side of one cell, in pixels */
export const CONTACT_CELL = 360;

/** one cell: its ordinal in reading order and its top-left corner */
export interface ContactCell {
	/** 0-based position in reading order; the label is this plus one */
	index: number;
	/** left edge, pixels */
	x: number;
	/** top edge, pixels */
	y: number;
}

/** the whole layout: a grid of square cells and the cells that are used */
export interface ContactGrid {
	cols: number;
	rows: number;
	cell: number;
	cells: ContactCell[];
}

/** a letterboxed rectangle inside a square cell */
export interface FittedRect {
	x: number;
	y: number;
	width: number;
	height: number;
}

/**
 * The grid for `count` photos, or null when there is nothing to draw.
 *
 * Columns are `ceil(sqrt(count))`, so a square-ish block is the default shape for
 * any count: 1 → 1×1, 2 → 2×1, 4 → 2×2, 5 → 3×2, 9 → 3×3, 10 → 4×3. Rows follow
 * from the column count, and the last row is filled from the left, so a sheet of
 * five has three cells on top and two on the bottom — never a gap in front of the
 * first photo.
 */
export function planContactSheetGrid(count: number): ContactGrid | null {
	const total = Number.isFinite(count) ? Math.trunc(count) : 0;
	if (total <= 0) return null;

	const cols = Math.ceil(Math.sqrt(total));
	const rows = Math.ceil(total / cols);
	const cells: ContactCell[] = [];

	for (let index = 0; index < total; index += 1) {
		const row = Math.floor(index / cols);
		const col = index % cols;
		cells.push({ index, x: col * CONTACT_CELL, y: row * CONTACT_CELL });
	}

	return { cols, rows, cell: CONTACT_CELL, cells };
}

/**
 * The rectangle a photo of `srcW × srcH` occupies inside one square cell.
 *
 * Contain-fit, centred: the longer side touches the cell, the shorter one leaves
 * equal margins on both sides. Coordinates are relative to the cell, so the caller
 * adds the cell origin. A degenerate source (zero or negative size) yields an
 * empty rectangle instead of a division by zero, which is what a broken image
 * decode hands back.
 */
export function fitRect(srcW: number, srcH: number, cell = CONTACT_CELL): FittedRect {
	const w = Number.isFinite(srcW) ? srcW : 0;
	const h = Number.isFinite(srcH) ? srcH : 0;
	if (w <= 0 || h <= 0 || cell <= 0) return { x: 0, y: 0, width: 0, height: 0 };

	const scale = Math.min(cell / w, cell / h);
	const width = Math.round(w * scale);
	const height = Math.round(h * scale);
	return {
		x: Math.round((cell - width) / 2),
		y: Math.round((cell - height) / 2),
		width,
		height,
	};
}

/** the background of the composite; a photo never shows through the gaps */
export const CONTACT_BACKGROUND = "#111111";

/** the font of the cell label, in the same CSS notation the canvas expects */
export const CONTACT_LABEL_FONT = "bold 28px sans-serif";

/** one `toBlob` round trip */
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
 * Draws the sheet.
 *
 * `mime` and `quality` default to PNG at full quality: a contact sheet is a
 * composite of already-compressed photos, and re-compressing it lossily would add
 * a second generation of artefacts to text labels that are hard to read at cell
 * size anyway. The caller passes the configured format when the file has to match
 * the rest of the library, and the extension is then taken from the blob that
 * actually came out — never from the request.
 */
export async function buildContactSheet(
	bitmaps: ImageBitmap[],
	grid: ContactGrid,
	mime = "image/png",
	qualityPercent?: number,
): Promise<Blob> {
	const canvas = createEl("canvas");
	canvas.width = grid.cols * grid.cell;
	canvas.height = grid.rows * grid.cell;

	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("Canvas 2D is unavailable");

	ctx.fillStyle = CONTACT_BACKGROUND;
	ctx.fillRect(0, 0, canvas.width, canvas.height);
	ctx.imageSmoothingEnabled = true;
	ctx.imageSmoothingQuality = "high";

	for (const cell of grid.cells) {
		const bitmap = bitmaps[cell.index];
		if (!bitmap) continue;
		const fitted = fitRect(bitmap.width, bitmap.height, grid.cell);
		if (!fitted.width || !fitted.height) continue;
		ctx.drawImage(
			bitmap,
			cell.x + fitted.x,
			cell.y + fitted.y,
			fitted.width,
			fitted.height,
		);

		const label = "№" + (cell.index + 1);
		ctx.font = CONTACT_LABEL_FONT;
		ctx.textBaseline = "top";
		ctx.textAlign = "left";
		const padding = 6;
		const metrics = ctx.measureText(label);
		// a plate behind the text: a white number over a bright box would vanish
		ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
		ctx.fillRect(
			cell.x,
			cell.y,
			Math.ceil(metrics.width) + padding * 2,
			28 + padding * 2,
		);
		ctx.fillStyle = "#ffffff";
		ctx.fillText(label, cell.x + padding, cell.y + padding);
	}

	const quality =
		mime === "image/png" || typeof qualityPercent !== "number" || !Number.isFinite(qualityPercent)
			? undefined
			: Math.min(Math.max(qualityPercent / 100, 0.5), 1);

	return encodeCanvas(canvas, mime, quality);
}
