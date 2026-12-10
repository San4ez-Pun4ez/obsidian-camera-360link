import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	buildContactSheet,
	CONTACT_BACKGROUND,
	CONTACT_CELL,
	CONTACT_LABEL_FONT,
	ContactGrid,
	fitRect,
	planContactSheetGrid,
} from "../src/contact-sheet";

/**
 * The layout half of the contact sheet is pure arithmetic, so it is asserted here
 * without a browser: how many columns a count needs, where each cell sits, and how
 * a photo is fitted into a square cell without being cropped.
 *
 * The canvas half is one function with one responsibility and is checked by
 * reading the source at the end: the parts that can silently ruin a sheet are the
 * constants (cell size, background, font) and the fact that it draws with a
 * letterbox, never with a cover-crop.
 */

test("nothing to draw is null, not an empty grid", () => {
	assert.equal(planContactSheetGrid(0), null);
	assert.equal(planContactSheetGrid(-3), null);
	assert.equal(planContactSheetGrid(Number.NaN), null);
});

test("one photo is a single cell", () => {
	const grid = planContactSheetGrid(1);
	assert.ok(grid);
	assert.equal(grid.cols, 1);
	assert.equal(grid.rows, 1);
	assert.equal(grid.cell, CONTACT_CELL);
	assert.deepEqual(grid.cells, [{ index: 0, x: 0, y: 0 }]);
});

test("two photos sit side by side, not stacked", () => {
	// ceil(sqrt(2)) is 2 columns, so the second photo goes to the right
	const grid = planContactSheetGrid(2);
	assert.ok(grid);
	assert.equal(grid.cols, 2);
	assert.equal(grid.rows, 1);
	assert.deepEqual(
		grid.cells.map((cell) => [cell.x, cell.y]),
		[
			[0, 0],
			[CONTACT_CELL, 0],
		],
	);
});

test("four photos make a square block", () => {
	const grid = planContactSheetGrid(4);
	assert.ok(grid);
	assert.equal(grid.cols, 2);
	assert.equal(grid.rows, 2);
	assert.deepEqual(
		grid.cells.map((cell) => [cell.x, cell.y]),
		[
			[0, 0],
			[CONTACT_CELL, 0],
			[0, CONTACT_CELL],
			[CONTACT_CELL, CONTACT_CELL],
		],
	);
});

test("five photos leave the last row short on the right, never on the left", () => {
	const grid = planContactSheetGrid(5);
	assert.ok(grid);
	assert.equal(grid.cols, 3);
	assert.equal(grid.rows, 2);
	assert.equal(grid.cells.length, 5, "no empty cells are planned");
	assert.deepEqual(
		grid.cells.map((cell) => [cell.x, cell.y]),
		[
			[0, 0],
			[CONTACT_CELL, 0],
			[2 * CONTACT_CELL, 0],
			[0, CONTACT_CELL],
			[CONTACT_CELL, CONTACT_CELL],
		],
		"the second row starts at the left edge",
	);
});

test("nine photos are a three by three sheet", () => {
	const grid = planContactSheetGrid(9);
	assert.ok(grid);
	assert.equal(grid.cols, 3);
	assert.equal(grid.rows, 3);
	assert.equal(grid.cells.length, 9);
	assert.deepEqual(grid.cells[8], { index: 8, x: 2 * CONTACT_CELL, y: 2 * CONTACT_CELL });
});

test("ten photos need a fourth column", () => {
	const grid = planContactSheetGrid(10);
	assert.ok(grid);
	assert.equal(grid.cols, 4);
	assert.equal(grid.rows, 3);
	assert.equal(grid.cells.length, 10);
	assert.deepEqual(grid.cells[9], { index: 9, x: CONTACT_CELL, y: 2 * CONTACT_CELL });
});

test("the cells are numbered in reading order and the coordinates follow", () => {
	const grid = planContactSheetGrid(7);
	assert.ok(grid);

	grid.cells.forEach((cell, position) => {
		assert.equal(cell.index, position, "index is the reading position");
		assert.equal(cell.x, (position % grid.cols) * grid.cell);
		assert.equal(cell.y, Math.floor(position / grid.cols) * grid.cell);
	});
});

test("a fractional or huge count is handled without producing a hole", () => {
	const fractional = planContactSheetGrid(3.7);
	assert.ok(fractional);
	assert.equal(fractional.cells.length, 3, "a count is a number of photos, so it is truncated");

	const many = planContactSheetGrid(100);
	assert.ok(many);
	assert.equal(many.cells.length, 100);
	assert.equal(many.cols, 10);
	// every cell lies inside the announced canvas
	for (const cell of many.cells) {
		assert.ok(cell.x + many.cell <= many.cols * many.cell);
		assert.ok(cell.y + many.cell <= many.rows * many.cell);
	}
});

// ---------------------------------------------------------------- fitting

test("a square photo fills the cell exactly", () => {
	assert.deepEqual(fitRect(500, 500), { x: 0, y: 0, width: CONTACT_CELL, height: CONTACT_CELL });
});

test("a landscape photo is fitted by width and centred vertically", () => {
	const fitted = fitRect(720, 360);
	assert.equal(fitted.width, CONTACT_CELL);
	assert.equal(fitted.height, Math.round(CONTACT_CELL / 2));
	assert.equal(fitted.x, 0);
	assert.equal(fitted.y, Math.round((CONTACT_CELL - CONTACT_CELL / 2) / 2));
});

test("a portrait photo is centred horizontally and does not leave the cell", () => {
	const fitted = fitRect(360, 720);
	assert.equal(fitted.height, CONTACT_CELL);
	assert.equal(fitted.width, Math.round(CONTACT_CELL / 2));
	assert.equal(fitted.y, 0);
	assert.equal(fitted.x, Math.round((CONTACT_CELL - CONTACT_CELL / 2) / 2));
});

test("nothing ever sticks out of the cell, whatever the aspect", () => {
	const shapes: Array<[number, number]> = [
		[4000, 3000],
		[3000, 4000],
		[3840, 2160],
		[2160, 3840],
		[1, 900],
		[900, 1],
		[142, 125],
	];
	for (const [w, h] of shapes) {
		const fitted = fitRect(w, h);
		assert.ok(fitted.x >= 0 && fitted.y >= 0, w + "×" + h + " starts inside the cell");
		assert.ok(fitted.x + fitted.width <= CONTACT_CELL, w + "×" + h + " stays inside horizontally");
		assert.ok(fitted.y + fitted.height <= CONTACT_CELL, w + "×" + h + " stays inside vertically");
		// contain, not cover: at least one side touches the cell edge
		assert.ok(
			fitted.width === CONTACT_CELL || fitted.height === CONTACT_CELL,
			w + "×" + h + " should touch one edge",
		);
	}
});

test("a degenerate source yields an empty rectangle instead of a division by zero", () => {
	assert.deepEqual(fitRect(0, 100), { x: 0, y: 0, width: 0, height: 0 });
	assert.deepEqual(fitRect(100, 0), { x: 0, y: 0, width: 0, height: 0 });
	assert.deepEqual(fitRect(Number.NaN, 100), { x: 0, y: 0, width: 0, height: 0 });
});

test("the cell size can be overridden for a smaller sheet", () => {
	const fitted = fitRect(200, 100, 100);
	assert.equal(fitted.width, 100);
	assert.equal(fitted.height, 50);
	assert.equal(fitted.y, 25);
});

// ---------------------------------------------------------------- constants

test("the sheet constants are the documented ones", () => {
	assert.equal(CONTACT_CELL, 360);
	assert.equal(CONTACT_BACKGROUND, "#111111");
	assert.equal(CONTACT_LABEL_FONT, "bold 28px sans-serif");
});

// ---------------------------------------------------------------- wiring

const ROOT = process.cwd();

test("the composer uses a letterbox draw and a numbered plate", () => {
	const source = readFileSync(join(ROOT, "src/contact-sheet.ts"), "utf8");

	assert.ok(source.includes('createEl("canvas")'), "the canvas is not built with the helper");
	assert.equal(/document\.createElement/.test(source), false, "document.createElement is rejected by the gate");
	assert.ok(source.includes("fitRect(bitmap.width, bitmap.height, grid.cell)"), "the draw is not letterboxed");
	assert.ok(source.includes('"№" + (cell.index + 1)'), "the cell label is missing");
	assert.ok(source.includes("ctx.fillStyle = CONTACT_BACKGROUND"), "the background is not painted");
	// the composer borrows the bitmaps and must not close them: the caller owns
	// them and closes each one in its own `finally`, which the next check covers
	assert.equal(/bitmap\.close\(\)/.test(source), false, "the composer does not own the bitmaps");
});

test("the caller closes the decoded bitmaps it created", () => {
	const main = readFileSync(join(ROOT, "src/main.ts"), "utf8");
	assert.ok(main.includes("for (const bitmap of bitmaps) bitmap.close();"), "decoded bitmaps are never released");
});

test("the command appends a link through vault.modify and never duplicates it", () => {
	const main = readFileSync(join(ROOT, "src/main.ts"), "utf8");

	assert.ok(main.includes('id: "contact-sheet-note"'), "the command id is missing");
	assert.ok(main.includes('name: this.t("cmd.contactSheet")'), "the command name is not localized");
	assert.ok(main.includes('"contact-sheet - " + noteBase'), "the file name must not start with the note title");
	assert.ok(main.includes("uniquePath(provider, folder, base, ext)"), "the sheet name is not made unique");
	assert.ok(main.includes("this.app.vault.modify(file, content.trimEnd()"), "the note is not written back");
	assert.ok(main.includes("content.includes(sheetName)"), "a second identical link would be appended");
	assert.ok(main.includes("planContactSheetGrid(bitmaps.length)"), "the grid follows the decoded photos");
});

test("the new strings exist in both locales", () => {
	const i18n = readFileSync(join(ROOT, "src/i18n.ts"), "utf8");
	for (const key of ["cmd.contactSheet", "notice.contactNoPhotos", "notice.contactDone", "notice.contactFailed"]) {
		const pattern = new RegExp('"' + key.replace(/\./g, "\\.") + '":', "g");
		assert.equal((i18n.match(pattern) ?? []).length, 2, key + " has to exist once per locale");
	}
});

test("an unused grid stays a plain description", () => {
	// guards the exported shape: a caller builds it, it is not a class with state
	const grid: ContactGrid = { cols: 1, rows: 1, cell: CONTACT_CELL, cells: [{ index: 0, x: 0, y: 0 }] };
	assert.equal(typeof buildContactSheet, "function");
	assert.equal(grid.cells.length, 1);
});
