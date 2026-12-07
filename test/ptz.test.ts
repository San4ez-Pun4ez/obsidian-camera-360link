import { test } from "node:test";
import { strict as assert } from "node:assert";
import {
	applyStep,
	applyStepCount,
	clampToRange,
	describePtzPreset,
	emptyPtzPresets,
	isPresetEmpty,
	MAX_PTZ_PRESETS,
	nextPresetIndex,
	presetSlotId,
	presetSlotName,
	presetToPtzPatch,
	sanitizePtzPresets,
	stepSizeFor,
} from "../src/capture/ptz";

const ZOOM_PERCENT = { min: 100, max: 400, step: 1 };
const PAN_RANGE = { min: -360, max: 360, step: 1 };

test("clamping keeps the value inside the driver range", () => {
	assert.equal(clampToRange(500, ZOOM_PERCENT), 400);
	assert.equal(clampToRange(0, ZOOM_PERCENT), 100);
	assert.equal(clampToRange(250, ZOOM_PERCENT), 250);
});

test("a non-finite value falls back to the low end, never to NaN", () => {
	// NaN would be rejected by applyConstraints, so the neutral end is used instead
	assert.equal(clampToRange(Number.NaN, ZOOM_PERCENT), 100);
	assert.equal(clampToRange(Number.POSITIVE_INFINITY, ZOOM_PERCENT), 100);
	assert.equal(clampToRange(Number.NaN, PAN_RANGE), -360);
});

test("an integer range is rounded, a fractional step is snapped to the grid", () => {
	assert.equal(clampToRange(150.6, ZOOM_PERCENT), 151);
	// a raw `Math.round(12) * 0.1` is 1.2000000000000002, which some drivers reject
	assert.equal(clampToRange(1.24, { min: 1, max: 4, step: 0.1 }), 1.2);
});

test("a step is a share of the range, never below the driver step", () => {
	// 10 % of 300 is 30, comfortably above the raw step of 1
	assert.equal(stepSizeFor(ZOOM_PERCENT, 10), 30);
	// 1 % of 300 is 3, still above the raw step
	assert.equal(stepSizeFor(ZOOM_PERCENT, 1), 3);
	// a tiny range keeps the driver step rather than rounding the movement to zero
	assert.equal(stepSizeFor({ min: 0, max: 2, step: 1 }, 1), 1);
});

test("a broken percent falls back to the default instead of producing NaN", () => {
	assert.equal(stepSizeFor(ZOOM_PERCENT, Number.NaN), 30);
	assert.equal(stepSizeFor(ZOOM_PERCENT, 0), 30);
});

test("one step moves by the step size and stays inside the range", () => {
	assert.equal(applyStep(200, ZOOM_PERCENT, 1, 10), 230);
	assert.equal(applyStep(200, ZOOM_PERCENT, -1, 10), 170);
	assert.equal(applyStep(390, ZOOM_PERCENT, 1, 10), 400, "a step never overshoots the maximum");
	assert.equal(applyStep(110, ZOOM_PERCENT, -1, 10), 100, "nor the minimum");
});

test("inverting an axis flips the direction, not the size", () => {
	assert.equal(applyStep(200, ZOOM_PERCENT, 1, 10, true), 170);
	assert.equal(applyStep(200, ZOOM_PERCENT, -1, 10, true), 230);
});

test("an axis with no current value starts from the middle of its range", () => {
	assert.equal(applyStep(undefined, ZOOM_PERCENT, 1, 10), 280);
});

test("a negative range is as valid as a positive one", () => {
	assert.equal(applyStep(0, PAN_RANGE, 1, 10), 72);
	assert.equal(applyStep(0, PAN_RANGE, -1, 10), -72);
});

test("several accumulated clicks move by the whole distance in one call", () => {
	// 7 clicks of 30 is 210, in a single constraint change
	assert.equal(applyStepCount(100, ZOOM_PERCENT, 7, 10), 310);
	assert.equal(applyStepCount(400, ZOOM_PERCENT, -7, 10), 190);
});

test("a burst of clicks cannot push the axis past its end", () => {
	assert.equal(applyStepCount(390, ZOOM_PERCENT, 40, 10), 400);
	assert.equal(applyStepCount(110, ZOOM_PERCENT, -40, 10), 100);
});

test("zero or nonsense counts leave the axis where it is, snapped to the grid", () => {
	assert.equal(applyStepCount(250, ZOOM_PERCENT, 0, 10), 250);
	assert.equal(applyStepCount(250, ZOOM_PERCENT, Number.NaN, 10), 250);
});

test("one accumulated call equals one single step, so the two paths agree", () => {
	for (const direction of [-1, 1] as const) {
		assert.equal(
			applyStepCount(220, ZOOM_PERCENT, direction, 10),
			applyStep(220, ZOOM_PERCENT, direction, 10),
		);
	}
});

test("accumulated clicks honour the inverted axis too", () => {
	assert.equal(applyStepCount(200, ZOOM_PERCENT, 3, 10, true), 110);
	assert.equal(applyStepCount(200, ZOOM_PERCENT, -3, 10, true), 290);
});

test("there are exactly five slots with stable ids", () => {
	assert.equal(MAX_PTZ_PRESETS, 5);
	assert.equal(emptyPtzPresets().length, 5);
	assert.equal(presetSlotId(0), "preset-1");
	assert.equal(presetSlotId(4), "preset-5");
	assert.equal(presetSlotName(0), "Preset 1");
});

test("an empty slot is recognised", () => {
	assert.equal(isPresetEmpty(emptyPtzPresets()[0]), true);
	assert.equal(isPresetEmpty({ id: "preset-1", name: "x", zoom: 200 }), false);
	assert.equal(isPresetEmpty(undefined), true);
});

test("next preset wraps around", () => {
	const presets = sanitizePtzPresets([
		{ name: "A", zoom: 110 },
		{ name: "B", zoom: 220 },
		{ name: "C", zoom: 330 },
	]);

	assert.equal(nextPresetIndex(0, presets, 1), 1);
	assert.equal(nextPresetIndex(2, presets, 1), 0, "the last slot wraps to the first");
	assert.equal(nextPresetIndex(0, presets, -1), 2, "the first slot wraps backwards");
});

test("empty slots are skipped, so a key press always moves the camera", () => {
	const presets = sanitizePtzPresets([
		{ name: "A", zoom: 110 },
		undefined,
		{ name: "C", zoom: 330 },
	]);
	assert.equal(nextPresetIndex(0, presets, 1), 2);
	assert.equal(nextPresetIndex(2, presets, -1), 0);
});

test("with nothing stored there is no preset to cycle to", () => {
	assert.equal(nextPresetIndex(0, emptyPtzPresets(), 1), -1);
	assert.equal(nextPresetIndex(0, [], 1), -1);
});

test("a current index that is no longer usable starts from an end", () => {
	const presets = sanitizePtzPresets([{ name: "A", zoom: 110 }, { name: "B", zoom: 220 }]);
	assert.equal(nextPresetIndex(4, presets, 1), 0);
	assert.equal(nextPresetIndex(-1, presets, -1), 1);
});

test("stored slots keep their names and numbers, junk is dropped", () => {
	const stored = [
		{ name: "  Left  ", pan: -100, tilt: 10, zoom: 120 },
		null,
		{ name: "", zoom: "not a number" },
		{ name: "Right", pan: 100 },
	];
	const slots = sanitizePtzPresets(stored);

	assert.equal(slots.length, 5);
	assert.equal(slots[0].name, "Left");
	assert.equal(slots[0].pan, -100);
	assert.equal(slots[1].name, "Preset 2", "a missing slot keeps its default name");
	assert.equal(slots[2].name, "Preset 3");
	assert.equal(slots[2].zoom, undefined);
	assert.equal(slots[3].name, "Right");
});

test("a non-array migrates to five empty slots", () => {
	assert.equal(sanitizePtzPresets(null).length, 5);
	assert.equal(sanitizePtzPresets({ name: "x" }).length, 5);
});

test("the patch contains only the axes the slot captured", () => {
	assert.deepEqual(presetToPtzPatch({ id: "preset-1", name: "A", zoom: 200 }), { zoom: 200 });
	assert.deepEqual(presetToPtzPatch({ id: "preset-1", name: "A", pan: 1, tilt: 2, zoom: 3 }), {
		pan: 1,
		tilt: 2,
		zoom: 3,
	});
	assert.deepEqual(presetToPtzPatch({ id: "preset-1", name: "A" }), {});
});

test("a preset is described in one line", () => {
	assert.equal(describePtzPreset({ id: "preset-1", name: "A" }), "empty");
	assert.equal(describePtzPreset({ id: "preset-1", name: "A", pan: 10, zoom: 200 }), "pan 10 · zoom 200");
});
