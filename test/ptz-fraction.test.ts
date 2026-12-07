import { test } from "node:test";
import { strict as assert } from "node:assert";
import { applyStep, applyStepCount, clampToRange, stepSizeFor } from "../src/capture/ptz";
import {
	DEFAULT_SETTINGS,
	MAX_PTZ_STEP,
	MIN_PTZ_STEP,
	PTZ_STEP_FRACTION,
	clampPtzStep,
	migrateSettings,
} from "../src/settings";

/**
 * An Insta360 Link reports pan and tilt over ±522000, which is why the step has to
 * be expressible in tenths of a percent: one percent of that range is a jump of
 * more than five thousand units, visible in the preview and impossible to
 * fine-tune past.
 */
const INSTA_PAN = { min: -522000, max: 522000, step: 1 };
const ZOOM_PERCENT = { min: 100, max: 400, step: 1 };

test("the step bounds allow a tenth of a percent", () => {
	assert.equal(MIN_PTZ_STEP, 0.1);
	assert.equal(MAX_PTZ_STEP, 25);
	assert.equal(PTZ_STEP_FRACTION, 0.1);
});

test("one percent of the Insta360 pan range is thousands of units", () => {
	assert.equal(stepSizeFor(INSTA_PAN, 1), 10440);
});

test("a tenth of a percent is a usable fine step", () => {
	assert.equal(stepSizeFor(INSTA_PAN, 0.1), 1044);
	assert.equal(stepSizeFor(INSTA_PAN, 0.2), 2088);
	assert.equal(stepSizeFor(INSTA_PAN, 0.5), 5220);
});

test("a fractional share leaves no floating tail", () => {
	for (const percent of [0.1, 0.2, 0.3, 0.5, 0.7]) {
		const size = stepSizeFor({ min: 0, max: 3, step: 0.001 }, percent);
		assert.equal(String(size).length < 12, true, percent + " % produced " + size);
		assert.equal(Number(size.toFixed(6)), size, "the value must not carry binary noise");
	}
});

test("tenths of a percent move the axis by the exact amount", () => {
	// 0.1 % of a 1044000-unit span is 1044 units, so a click from zero lands there
	assert.equal(applyStep(0, INSTA_PAN, 1, 0.1), 1044);
	assert.equal(applyStep(0, INSTA_PAN, -1, 0.1), -1044);
	assert.equal(applyStep(0, INSTA_PAN, 1, 0.5), 5220);
});

test("a finer step stays inside the range like any other", () => {
	assert.equal(applyStep(521000, INSTA_PAN, 1, 0.5), 522000);
	assert.equal(applyStep(-521000, INSTA_PAN, -1, 0.5), -522000);
});

test("a burst of fine steps adds up without drift", () => {
	// ten clicks of 1044 is 10440, not 10439.999999999998
	assert.equal(applyStepCount(0, INSTA_PAN, 10, 0.1), 10440);
	assert.equal(applyStepCount(0, INSTA_PAN, 100, 0.1), 104400);
});

test("zoom keeps an integer value on a whole-number device", () => {
	// 2 % of a 300-unit zoom range is 6, which is below the usual raw step of 1
	assert.equal(stepSizeFor(ZOOM_PERCENT, 2), 6);
	assert.equal(applyStep(100, ZOOM_PERCENT, 1, 0.1), 101, "a sub-unit step falls back to the driver step");
});

test("clamping keeps one decimal and the old bounds", () => {
	assert.equal(clampPtzStep(0.1), 0.1);
	assert.equal(clampPtzStep(0.5), 0.5);
	assert.equal(clampPtzStep(0.04), 0.1, "below the floor is lifted to 0.1");
	assert.equal(clampPtzStep(30), 25, "above the ceiling is dropped to 25");
	assert.equal(clampPtzStep("0.7"), 0.7, "a string from a text field is accepted");
	assert.equal(clampPtzStep(Number.NaN), DEFAULT_SETTINGS.ptzZoomStep);
});

test("the shipped defaults are a fine pan step and a visible zoom step", () => {
	assert.equal(DEFAULT_SETTINGS.ptzPanStep, 0.5);
	assert.equal(DEFAULT_SETTINGS.ptzTiltStep, 0.5);
	assert.equal(DEFAULT_SETTINGS.ptzZoomStep, 2);
});

test("an untouched 0.8.0 setting is upgraded to the finer default", () => {
	const migrated = migrateSettings({ ptzZoomStep: 10, ptzPanStep: 10, ptzTiltStep: 10 });
	assert.equal(migrated.ptzZoomStep, 2);
	assert.equal(migrated.ptzPanStep, 0.5);
	assert.equal(migrated.ptzTiltStep, 0.5);
});

test("a deliberately chosen step is kept, only clamped", () => {
	const migrated = migrateSettings({ ptzZoomStep: 7, ptzPanStep: 0.3, ptzTiltStep: 0.8 });
	assert.equal(migrated.ptzZoomStep, 7);
	assert.equal(migrated.ptzPanStep, 0.3);
	assert.equal(migrated.ptzTiltStep, 0.8);
});

test("junk and out-of-range values migrate safely", () => {
	const migrated = migrateSettings({ ptzZoomStep: "abc", ptzPanStep: 500, ptzTiltStep: -3 });
	assert.equal(migrated.ptzZoomStep, DEFAULT_SETTINGS.ptzZoomStep);
	assert.equal(migrated.ptzPanStep, MAX_PTZ_STEP);
	assert.equal(migrated.ptzTiltStep, MIN_PTZ_STEP);
});

test("clamping a value onto the driver grid keeps it finite", () => {
	assert.equal(Number.isNaN(clampToRange(Number.NaN, INSTA_PAN)), false);
	assert.equal(clampToRange(1044.4, INSTA_PAN), 1044);
});
