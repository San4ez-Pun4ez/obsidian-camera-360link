import { test } from "node:test";
import { strict as assert } from "node:assert";
import { buildStepPatch, PtzQueue } from "../src/capture/ptz-actions";
import { DEFAULT_SETTINGS } from "../src/settings";
import type { CameraControls, CameraState } from "../src/capture/controls";

const ZOOM = { min: 100, max: 400, step: 1 };
const PAN = { min: -360, max: 360, step: 1 };
const TILT = { min: -45, max: 45, step: 1 };

const SETTINGS = {
	...DEFAULT_SETTINGS,
	ptzZoomStep: 10,
	ptzPanStep: 10,
	ptzTiltStep: 10,
};

const CONTROLS: CameraControls = { zoom: ZOOM, pan: PAN, tilt: TILT };
const STATE: CameraState = { zoom: 200, pan: 0, tilt: 0 };

/**
 * A stand-in for a MediaStream with the three methods the queue touches.
 *
 * `applyConstraints` is deliberately absent: `applyControls` gives up without it,
 * which is exactly the behaviour the queue has to survive. The patch is still
 * computed and the caller still learns what would have been sent, so the
 * coalescing can be tested without a camera.
 */
function stubStream(capabilities: Record<string, unknown> = {}): MediaStream {
	const track = {
		getCapabilities: () => capabilities,
		getSettings: () => ({ zoom: 200, pan: 0, tilt: 0 }),
	};
	return { getVideoTracks: () => [track] } as unknown as MediaStream;
}

test("an empty queue produces no patch", () => {
	assert.deepEqual(buildStepPatch(STATE, CONTROLS, { zoom: 0, pan: 0, tilt: 0 }, SETTINGS), {});
});

test("only the axes that moved are in the patch", () => {
	const patch = buildStepPatch(STATE, CONTROLS, { zoom: 2, pan: 0, tilt: 0 }, SETTINGS);
	assert.deepEqual(patch, { zoom: 260 });
});

test("all three axes can move in one patch", () => {
	const patch = buildStepPatch(STATE, CONTROLS, { zoom: 1, pan: -1, tilt: 1 }, SETTINGS);
	assert.deepEqual(patch, { zoom: 230, pan: -72, tilt: 9 });
});

test("an axis the camera does not report is left out, not sent as zero", () => {
	// a constraint for an absent axis makes the driver reject the whole set
	const patch = buildStepPatch({ zoom: 200 }, { zoom: ZOOM }, { zoom: 1, pan: 4, tilt: 4 }, SETTINGS);
	assert.deepEqual(patch, { zoom: 230 });
});

test("the invert settings apply per axis", () => {
	const inverted = { ...SETTINGS, ptzZoomStep: 10, ptzInvertZoom: true, ptzInvertPan: true };
	const patch = buildStepPatch(STATE, CONTROLS, { zoom: 1, pan: 1, tilt: 1 }, inverted);
	assert.equal(patch.zoom, 170, "zoom is inverted");
	assert.equal(patch.pan, -72, "pan is inverted");
	assert.equal(patch.tilt, 9, "tilt keeps its own direction");
});

test("the accumulated count is what decides the distance", () => {
	const one = buildStepPatch(STATE, CONTROLS, { zoom: 1, pan: 0, tilt: 0 }, SETTINGS);
	const seven = buildStepPatch(STATE, CONTROLS, { zoom: 7, pan: 0, tilt: 0 }, SETTINGS);
	assert.equal(one.zoom, 230);
	assert.equal(seven.zoom, 400, "seven clicks of 30 stop at the top of the range");
});

test("no stream means the click is refused instead of queued", () => {
	let stream: MediaStream | null = null;
	const queue = new PtzQueue({
		getStream: () => stream,
		getSettings: () => SETTINGS,
	});

	assert.equal(queue.step("zoom", 1), false);
	assert.equal(queue.pending, false);

	stream = stubStream();
	assert.equal(queue.step("zoom", 1), true);
	assert.equal(queue.pending, true);
});

test("a flush sends the summed clicks once and empties the queue", async () => {
	const applied: Array<Record<string, number>> = [];
	const queue = new PtzQueue({
		getStream: () => stubStream({ zoom: ZOOM }),
		getSettings: () => SETTINGS,
		onApplied: (patch) => applied.push(patch),
	});

	queue.step("zoom", 1);
	queue.step("zoom", 1);
	queue.step("zoom", 1);

	const patch = await queue.flush();
	assert.ok(patch, "the flush reports what it sent");
	assert.equal(applied.length, 1, "one flush is one camera request");
	assert.equal(queue.pending, false);
	assert.equal(await queue.flush(), null, "a second flush has nothing left");
});

test("a spin that returns to the start sends nothing", async () => {
	const queue = new PtzQueue({ getStream: () => stubStream({ pan: PAN }), getSettings: () => SETTINGS });
	queue.step("pan", 1);
	queue.step("pan", -1);
	assert.equal(await queue.flush(), null);
});

test("a flush without a stream gives up quietly", async () => {
	const queue = new PtzQueue({ getStream: () => null, getSettings: () => SETTINGS });
	assert.equal(await queue.flush(), null);
});

test("reset reports whether the camera had anything to reset", async () => {
	const empty = new PtzQueue({ getStream: () => stubStream(), getSettings: () => SETTINGS });
	assert.equal(await empty.reset(), false, "a device with no PTZ has nothing to centre");

	const full = new PtzQueue({ getStream: () => stubStream({ pan: PAN, tilt: TILT, zoom: ZOOM }), getSettings: () => SETTINGS });
	assert.equal(await full.reset(), true);
});

test("reset drops whatever was queued, so the camera does not jump back", async () => {
	const queue = new PtzQueue({ getStream: () => stubStream({ zoom: ZOOM }), getSettings: () => SETTINGS });
	queue.step("zoom", 1);
	queue.step("zoom", 1);
	await queue.reset();
	assert.equal(queue.pending, false);
	assert.equal(await queue.flush(), null);
});

test("clear empties the queue without touching the camera", async () => {
	const queue = new PtzQueue({ getStream: () => stubStream({ tilt: TILT }), getSettings: () => SETTINGS });
	queue.step("tilt", 1);
	queue.step("tilt", 1);
	queue.clear();
	assert.equal(queue.pending, false);
	assert.equal(await queue.flush(), null);
});
