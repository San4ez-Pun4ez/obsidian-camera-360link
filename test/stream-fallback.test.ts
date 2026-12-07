import { test } from "node:test";
import { strict as assert } from "node:assert";
import {
	buildStreamAttempts,
	classifyCameraFailure,
	describeAttempts,
	describeCameraError,
	openWithFallback,
	shouldRetryWithFallback,
	timeoutFailure,
} from "../src/capture/stream-fallback";

const OPTIONS = { deviceId: "cam-1", width: 3840, height: 2160 };

/** a stand-in for a MediaStream; the ladder never touches its contents */
function fakeStream(): MediaStream {
	return { getTracks: () => [] } as unknown as MediaStream;
}

/** the shape `getUserMedia` rejects with in Chromium */
function domError(name: string, message: string): Error {
	const error = new Error(message);
	error.name = name;
	return error;
}

test("the browser's own words survive the trip", () => {
	const failure = describeCameraError(domError("NotAllowedError", "Permission denied"));
	assert.equal(failure.name, "NotAllowedError");
	assert.equal(failure.message, "Permission denied");
});

test("a thrown string is still reported as a name and a message", () => {
	assert.deepEqual(describeCameraError("camera exploded"), {
		name: "Error",
		message: "camera exploded",
	});
});

test("a thrown value without a name falls back to Error", () => {
	const failure = describeCameraError({ message: "no name here" });
	assert.equal(failure.name, "Error");
	assert.equal(failure.message, "no name here");
});

test("nothing thrown is not a crash", () => {
	assert.equal(describeCameraError(null).name, "Error");
	assert.equal(describeCameraError(undefined).name, "Error");
});

test("each failure family is recognised", () => {
	assert.equal(classifyCameraFailure("NotAllowedError"), "permission");
	assert.equal(classifyCameraFailure("PermissionDeniedError"), "permission");
	assert.equal(classifyCameraFailure("OverconstrainedError"), "constraints");
	assert.equal(classifyCameraFailure("ConstraintNotSatisfiedError"), "constraints");
	assert.equal(classifyCameraFailure("NotReadableError"), "device");
	assert.equal(classifyCameraFailure("TrackStartError"), "device");
	assert.equal(classifyCameraFailure("NotFoundError"), "missing");
	assert.equal(classifyCameraFailure("Timeout"), "timeout");
	assert.equal(classifyCameraFailure("SomethingNew"), "unknown");
});

test("permission is the one failure a retry cannot fix", () => {
	assert.equal(shouldRetryWithFallback("NotAllowedError"), false);
	for (const name of [
		"OverconstrainedError",
		"NotReadableError",
		"NotFoundError",
		"Timeout",
		"TrackStartError",
	]) {
		assert.equal(shouldRetryWithFallback(name), true, name + " should be retried");
	}
});

test("the ladder starts with the requested settings", () => {
	const attempts = buildStreamAttempts(OPTIONS);
	assert.equal(attempts.length, 3);
	assert.equal(attempts[0].id, "full");

	const video = attempts[0].constraints.video as MediaTrackConstraints;
	assert.deepEqual(video.width, { ideal: 3840 });
	assert.deepEqual(video.height, { ideal: 2160 });
	assert.deepEqual(video.frameRate, { ideal: 30 });
	assert.deepEqual(video.deviceId, { exact: "cam-1" });

	assert.equal(attempts[0].constraints.audio, false);
});

test("the second attempt keeps the device and drops the resolution", () => {
	const attempts = buildStreamAttempts(OPTIONS);
	assert.equal(attempts[1].id, "device");
	assert.deepEqual(attempts[1].constraints.video, { deviceId: { exact: "cam-1" } });
});

test("the last attempt asks for any camera at all", () => {
	const attempts = buildStreamAttempts(OPTIONS);
	assert.equal(attempts[2].id, "bare");
	assert.equal(attempts[2].constraints.video, true);
});

test("without a device id the middle step is a plain object, not an exact pin", () => {
	const attempts = buildStreamAttempts({ width: 1280, height: 720 });
	assert.equal(attempts.length, 3);
	assert.deepEqual(attempts[1].constraints.video, {});
	assert.equal(attempts[2].constraints.video, true);
});

test("a working camera is opened once and never retried", async () => {
	const opened: Array<MediaStreamConstraints> = [];
	const result = await openWithFallback(
		OPTIONS,
		async (constraints) => {
			opened.push(constraints);
			return fakeStream();
		},
		1000,
	);

	assert.equal(result.status, "ok");
	assert.equal(opened.length, 1, "the expensive path must not run for a healthy camera");
	assert.equal(describeAttempts(result.attempts), "full:ok");
});

test("OverconstrainedError falls back to the device only, and succeeds", async () => {
	const opened: Array<MediaStreamConstraints> = [];
	const result = await openWithFallback(
		OPTIONS,
		async (constraints) => {
			opened.push(constraints);
			const video = constraints.video as MediaTrackConstraints;
			if (video.width) throw domError("OverconstrainedError", "Cannot satisfy constraints");
			return fakeStream();
		},
		1000,
	);

	assert.equal(result.status, "ok");
	assert.equal(opened.length, 2);
	assert.equal(result.attempts[0].outcome, "error");
	assert.equal(result.attempts[0].detail, "OverconstrainedError");
	assert.equal(result.attempts[1].outcome, "ok");
});

test("a stale device id is recovered by asking for any camera", async () => {
	const result = await openWithFallback(
		{ deviceId: "gone", width: 1920, height: 1080 },
		async (constraints) => {
			if (constraints.video !== true) throw domError("OverconstrainedError", "device not found");
			return fakeStream();
		},
		1000,
	);

	assert.equal(result.status, "ok");
	assert.equal(result.attempts.length, 3, "full, device, bare");
	assert.equal(describeAttempts(result.attempts), "full:error, device:error, bare:ok");
});

test("a refused permission is reported immediately, without retries", async () => {
	let calls = 0;
	const result = await openWithFallback(
		OPTIONS,
		async () => {
			calls += 1;
			throw domError("NotAllowedError", "Permission denied");
		},
		1000,
	);

	assert.equal(result.status, "error");
	assert.equal(calls, 1, "three refusals would only annoy the user");
	if (result.status === "error") {
		assert.equal(result.failure.name, "NotAllowedError");
		assert.equal(classifyCameraFailure(result.failure.name), "permission");
	}
});

test("every attempt failing ends in one reported failure", async () => {
	const result = await openWithFallback(
		OPTIONS,
		async () => {
			throw domError("NotReadableError", "Could not start video source");
		},
		1000,
	);

	assert.equal(result.status, "error");
	assert.equal(result.attempts.length, 3);
	if (result.status === "error") {
		assert.equal(result.failure.name, "NotReadableError");
		assert.equal(result.failure.message, "Could not start video source");
	}
});

test("a camera that never answers is reported as a timeout, not as busy hardware", async () => {
	const result = await openWithFallback(
		OPTIONS,
		() => new Promise<MediaStream>(() => {
			/* never settles, which is what a stalled driver does */
		}),
		30,
	);

	assert.equal(result.status, "busy");
	if (result.status === "busy") {
		assert.equal(result.failure.name, "Timeout");
		assert.ok(result.afterMs >= 0);
	}
	assert.equal(result.attempts.filter((attempt) => attempt.outcome === "timeout").length, 3);
});

test("a synthetic timeout carries its own duration", () => {
	const failure = timeoutFailure(8000);
	assert.equal(failure.name, "Timeout");
	assert.match(failure.message, /8000/);
});

test("a late answer after the deadline is stopped, not left holding the camera", async () => {
	let stopped = 0;
	let release: ((stream: MediaStream) => void) | null = null;

	const result = await openWithFallback(
		{ deviceId: "slow", width: 640, height: 480 },
		() =>
			new Promise<MediaStream>((resolve) => {
				if (!release) release = resolve;
			}),
		20,
		() => {
			stopped += 1;
		},
	);

	assert.equal(result.status, "busy");
	if (release) (release as (stream: MediaStream) => void)(fakeStream());
	// give the microtask queue a turn so the late handler runs
	await new Promise((resolve) => setTimeout(resolve, 10));
	assert.ok(stopped > 0, "the abandoned request must release the device");
});
