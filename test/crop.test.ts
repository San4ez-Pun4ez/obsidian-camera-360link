import { test } from "node:test";
import { strict as assert } from "node:assert";
import { cropFractions, planCrop } from "../src/pipeline/crop";
import { DEFAULT_PRESETS, getPreset } from "../src/pipeline/preset";
import type { Preset } from "../src/pipeline/preset";

const presetOf = (id: string): Preset => {
	const found = DEFAULT_PRESETS.find((preset) => preset.id === id);
	assert.ok(found, "preset " + id + " exists");
	return found as Preset;
};

const near = (actual: number, expected: number, tolerance = 0.01) =>
	assert.ok(Math.abs(actual - expected) <= tolerance, actual + " is not near " + expected);

test("a 4:3 preset on a 4K capture yields the cropped 2880x2160 canvas", () => {
	const plan = planCrop(3840, 2160, presetOf("four-three"));
	assert.deepEqual(plan.source, { x: 480, y: 0, width: 2880, height: 2160 });
	assert.equal(plan.outWidth, 2880);
	assert.equal(plan.outHeight, 2160);
	// the canvas is the crop: no room for a bar on either side
	assert.equal(plan.source.width, plan.outWidth);
	assert.equal(plan.source.height, plan.outHeight);
});

test("a 1:1 preset cuts the sides and keeps a square canvas", () => {
	const plan = planCrop(3840, 2160, presetOf("square"));
	assert.equal(plan.source.width, 2160);
	assert.equal(plan.source.height, 2160);
	assert.equal(plan.source.x, 840);
	assert.equal(plan.source.y, 0);
	assert.equal(plan.outWidth, 2160);
	assert.equal(plan.outHeight, 2160);
});

test("a 16:9 preset on a 16:9 source changes nothing", () => {
	const plan = planCrop(3840, 2160, presetOf("sixteen-nine"));
	assert.deepEqual(plan.source, { x: 0, y: 0, width: 3840, height: 2160 });
	assert.equal(plan.outWidth, 3840);
	assert.equal(plan.outHeight, 2160);
});

test("the original preset keeps the whole frame, unscaled", () => {
	const plan = planCrop(3840, 2160, presetOf("original"));
	assert.deepEqual(plan.source, { x: 0, y: 0, width: 3840, height: 2160 });
	assert.equal(plan.outWidth, 3840);
	assert.equal(plan.outHeight, 2160);
});

test("a tall capture is cropped top and bottom for a wide preset", () => {
	const plan = planCrop(2160, 3840, presetOf("sixteen-nine"));
	assert.equal(plan.source.width, 2160);
	assert.equal(plan.source.height, 1215);
	assert.ok(plan.source.y > 0, "the crop is centred vertically");
	near(plan.outWidth / plan.outHeight, 16 / 9);
});

test("a margin shrinks the crop inward but never adds padding", () => {
	const preset: Preset = { ...presetOf("square"), marginPct: 0.1 };
	const plan = planCrop(3840, 2160, preset);

	assert.ok(plan.source.width < 2160, "the crop got smaller");
	assert.equal(plan.outWidth, plan.source.width, "the canvas follows the crop");
	assert.equal(plan.outHeight, plan.source.height);
	assert.ok(plan.source.x > 840, "the crop moved inward from the left");
	near(plan.outWidth / plan.outHeight, 1);
});

test("a long side limit scales the crop down and never up", () => {
	const capped: Preset = { ...presetOf("four-three"), longSide: 1200 };
	const plan = planCrop(3840, 2160, capped);
	assert.equal(Math.max(plan.outWidth, plan.outHeight), 1200);
	near(plan.outWidth / plan.outHeight, 4 / 3);

	const tiny: Preset = { ...presetOf("four-three"), longSide: 8000 };
	const small = planCrop(800, 600, tiny);
	assert.equal(small.outWidth, 800, "a small capture is not upscaled");
	assert.equal(small.outHeight, 600);
});

test("an absurd input still produces a usable canvas", () => {
	for (const [w, h] of [[0, 0], [1, 1], [-5, 10]]) {
		const plan = planCrop(w, h, presetOf("square"));
		assert.ok(plan.outWidth >= 1);
		assert.ok(plan.outHeight >= 1);
		assert.ok(plan.source.width >= 1);
	}
});

test("the preview fractions match the plan the renderer uses", () => {
	const preset = presetOf("four-three");
	const fractions = cropFractions(3840, 2160, preset.aspect, preset.marginPct);
	const plan = planCrop(3840, 2160, preset);

	near(fractions.fw, plan.source.width / 3840);
	near(fractions.fh, plan.source.height / 2160);
	near(fractions.fx, plan.source.x / 3840);
	near(fractions.fy, plan.source.y / 2160);

	// symmetric: the overlay is centred, so both margins are equal
	near(fractions.fx, 1 - fractions.fx - fractions.fw);
});

test("the original preset has no frame to draw", () => {
	const fractions = cropFractions(3840, 2160, 0);
	assert.deepEqual(fractions, { fx: 0, fy: 0, fw: 1, fh: 1 });
});

test("getPreset falls back to the first preset for an unknown id", () => {
	const settings = { presets: DEFAULT_PRESETS } as any;
	assert.equal(getPreset(settings, "four-three").id, "four-three");
	assert.equal(getPreset(settings, "nope").id, DEFAULT_PRESETS[0].id);
});
