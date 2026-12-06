import { test } from "node:test";
import { strict as assert } from "node:assert";
import { CameraControls, hasResetTarget, resetCameraPatch } from "../src/capture/controls";

const FULL: CameraControls = {
	pan: { min: -360, max: 360, step: 1 },
	tilt: { min: -45, max: 45, step: 1 },
	zoom: { min: 100, max: 400, step: 1 },
	focusDistance: { min: 0, max: 100, step: 1 },
	focusMode: ["none", "manual", "single-shot", "continuous"],
	whiteBalanceMode: ["none", "manual", "continuous"],
	brightness: { min: 0, max: 255, step: 1 },
};

test("a percentage zoom device resets to 100, not to 1", () => {
	const patch = resetCameraPatch(FULL);
	assert.equal(patch.zoom, 100);
});

test("a multiplier zoom device resets to 1", () => {
	const patch = resetCameraPatch({ zoom: { min: 1, max: 4, step: 0.1 } });
	assert.equal(patch.zoom, 1);
});

test("an unusual zoom range falls back to its low end", () => {
	const patch = resetCameraPatch({ zoom: { min: 200, max: 600 } });
	assert.equal(patch.zoom, 200);
});

test("pan and tilt go to the centre of their range", () => {
	const patch = resetCameraPatch(FULL);
	assert.equal(patch.pan, 0);
	assert.equal(patch.tilt, 0);
});

test("an asymmetric pan range resets to its nearest end, never out of range", () => {
	const patch = resetCameraPatch({ pan: { min: 10, max: 90 } });
	assert.equal(patch.pan, 10, "0 is outside the range, so the low end is used");
});

test("focus and white balance return to the automatic mode", () => {
	const patch = resetCameraPatch(FULL);
	assert.equal(patch.focusMode, "continuous");
	assert.equal(patch.whiteBalanceMode, "continuous");
});

test("a driver that reports only manual modes gets no mode reset", () => {
	const patch = resetCameraPatch({ focusMode: ["none", "manual"], whiteBalanceMode: ["manual"] });
	assert.equal(patch.focusMode, undefined);
	assert.equal(patch.whiteBalanceMode, undefined);
	assert.deepEqual(patch, {});
	assert.equal(hasResetTarget({ focusMode: ["manual"] }), false);
});

test("brightness and contrast are left alone", () => {
	const patch = resetCameraPatch(FULL);
	assert.equal(patch.brightness, undefined);
	assert.equal(patch.contrast, undefined);
	assert.equal(patch.focusDistance, undefined, "auto focus means the distance is not set");
});

test("a camera without any control produces an empty patch", () => {
	assert.deepEqual(resetCameraPatch({}), {});
	assert.equal(hasResetTarget({}), false);
	assert.equal(hasResetTarget(FULL), true);
});
