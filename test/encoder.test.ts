import { test } from "node:test";
import { strict as assert } from "node:assert";
import {
	describeTotals,
	emptyTotals,
	FLUSH_DELAY_MS,
	StepAccumulator,
	wheelIntent,
} from "../src/capture/encoder";

const plain = { shiftKey: false, altKey: false };

test("a plain wheel means zoom", () => {
	assert.deepEqual(wheelIntent(-100, plain), { axis: "zoom", direction: 1 });
	assert.deepEqual(wheelIntent(100, plain), { axis: "zoom", direction: -1 });
});

test("shift means pan and alt means tilt", () => {
	assert.deepEqual(wheelIntent(-100, { shiftKey: true, altKey: false }), { axis: "pan", direction: 1 });
	assert.deepEqual(wheelIntent(-100, { shiftKey: false, altKey: true }), { axis: "tilt", direction: 1 });
});

test("alt wins over shift, so a stray shift does not change the axis", () => {
	assert.deepEqual(wheelIntent(-100, { shiftKey: true, altKey: true }), { axis: "tilt", direction: 1 });
});

test("ctrl and meta are left to the browser, they are not ours", () => {
	assert.equal(wheelIntent(-100, { shiftKey: false, altKey: false, ctrlKey: true }), null);
	assert.equal(wheelIntent(-100, { shiftKey: false, altKey: false, metaKey: true }), null);
});

test("a horizontal swipe and a non-finite delta are ignored", () => {
	assert.equal(wheelIntent(0, plain), null);
	assert.equal(wheelIntent(Number.NaN, plain), null);
});

test("the accumulator sums clicks per axis", () => {
	const acc = new StepAccumulator();
	acc.add("zoom", 1);
	acc.add("zoom", 1);
	acc.add("zoom", -1);
	acc.add("pan", -1);

	assert.deepEqual(acc.pending(), { zoom: 1, pan: -1, tilt: 0 });
});

test("taking the steps clears them, so one flush sends them once", () => {
	const acc = new StepAccumulator();
	acc.add("tilt", 1);
	acc.add("tilt", 1);

	assert.deepEqual(acc.take(), { zoom: 0, pan: 0, tilt: 2 });
	assert.equal(acc.take(), null, "a second flush has nothing to send");
	assert.equal(acc.isEmpty(), true);
});

test("a spin that returns to the start sends nothing", () => {
	const acc = new StepAccumulator();
	acc.add("zoom", 1);
	acc.add("zoom", -1);
	assert.equal(acc.take(), null, "the net movement is zero, the camera is not touched");
});

test("clear drops a queue that is no longer relevant", () => {
	const acc = new StepAccumulator();
	acc.add("pan", 1);
	acc.clear();
	assert.equal(acc.isEmpty(), true);
	assert.deepEqual(acc.pending(), emptyTotals());
});

test("the flush delay is short enough to feel immediate", () => {
	assert.ok(FLUSH_DELAY_MS > 0 && FLUSH_DELAY_MS <= 150, "a delay above 150 ms reads as lag");
});

test("the accumulated steps can be described for the status line", () => {
	assert.equal(describeTotals({ zoom: 2, pan: 0, tilt: 0 }), "zoom +2");
	assert.equal(describeTotals({ zoom: -1, pan: 3, tilt: 0 }), "zoom -1, pan +3");
	assert.equal(describeTotals(emptyTotals()), "");
});
