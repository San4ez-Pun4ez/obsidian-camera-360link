import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	attemptBudget,
	attemptStartData,
	AttemptProgress,
	buildStreamAttempts,
	CAMERA_BUSY_PATTERN,
	classifyCameraFailure,
	describeAttempts,
	describeCameraError,
	isCameraBusyFailure,
	openWithFallback,
	shouldRetryWithFallback,
	shortenDeviceId,
	timeoutFailure,
} from "../src/capture/stream-fallback";
import { attemptStatusKey, translate } from "../src/i18n";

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

	assert.equal(result.status, "in-use", "a claimed device is its own outcome now");
	assert.equal(result.attempts.length, 3);
	if (result.status === "in-use") {
		assert.equal(result.failure.name, "NotReadableError");
		assert.equal(result.failure.message, "Could not start video source");
	}
});

test("a driver refusal that is not about another process stays a plain error", async () => {
	const result = await openWithFallback(
		OPTIONS,
		async () => {
			throw domError("OverconstrainedError", "Cannot satisfy constraints");
		},
		1000,
	);

	assert.equal(result.status, "error", "an unsatisfiable request is not a busy camera");
	if (result.status === "error") assert.equal(result.failure.name, "OverconstrainedError");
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

// ------------------------------------------------------------ attempt counter (0.8.7)

test("every rung of the ladder announces itself, counting from one", async () => {
	const seen: AttemptProgress[] = [];
	const result = await openWithFallback(
		OPTIONS,
		async () => {
			throw domError("NotReadableError", "Could not start video source");
		},
		1000,
		undefined,
		(progress) => seen.push(progress),
	);

	assert.equal(result.status, "in-use");
	assert.deepEqual(
		seen.map((progress) => progress.index),
		[1, 2, 3],
		"the first attempt is number one, not zero",
	);
	assert.deepEqual(
		seen.map((progress) => progress.mode),
		["full", "device", "bare"],
	);
	assert.deepEqual(
		seen.map((progress) => progress.total),
		[3, 3, 3],
	);
	assert.deepEqual(
		seen.map((progress) => progress.budgetMs),
		[attemptBudget(0, 1000), attemptBudget(1, 1000), attemptBudget(2, 1000)],
	);
});

test("the attempt is announced before the request goes out", async () => {
	let calls = 0;
	const order: string[] = [];

	await openWithFallback(
		OPTIONS,
		async () => {
			calls += 1;
			order.push("open " + calls);
			throw domError("NotReadableError", "held");
		},
		500,
		undefined,
		(progress) => order.push("attempt " + progress.index + " after " + calls),
	);

	assert.deepEqual(order, [
		"attempt 1 after 0",
		"open 1",
		"attempt 2 after 1",
		"open 2",
		"attempt 3 after 2",
		"open 3",
	]);
});

test("a healthy camera announces exactly one attempt", async () => {
	const seen: AttemptProgress[] = [];
	const result = await openWithFallback(OPTIONS, async () => fakeStream(), 500, undefined, (progress) =>
		seen.push(progress),
	);

	assert.equal(result.status, "ok");
	assert.equal(seen.length, 1);
	assert.equal(seen[0].index, 1);
});

test("the announcement never carries a full device id", async () => {
	const seen: AttemptProgress[] = [];
	await openWithFallback(
		{ deviceId: "0123456789abcdef0123456789abcdef", width: 1920, height: 1080 },
		async () => fakeStream(),
		500,
		undefined,
		(progress) => seen.push(progress),
	);

	assert.equal(seen.length, 1);
	assert.equal(seen[0].device, "01234567…");
	assert.equal(seen[0].device, shortenDeviceId("0123456789abcdef0123456789abcdef"));
	assert.equal(seen[0].device.includes("0123456789abcdef"), false);
});

test("without a device id the announcement says so instead of an empty string", async () => {
	const seen: AttemptProgress[] = [];
	await openWithFallback({ width: 1280, height: 720 }, async () => fakeStream(), 500, undefined, (progress) =>
		seen.push(progress),
	);
	assert.equal(seen[0].device, "none");
});

test("the debug event of an attempt start is flat and masked", () => {
	const data = attemptStartData({
		index: 2,
		total: 3,
		mode: "device",
		device: "01234567…",
		budgetMs: 10000.4,
	});

	assert.deepEqual(data, {
		attempt: 2,
		of: 3,
		mode: "device",
		device: "01234567…",
		budget: 10000,
	});
	for (const value of Object.values(data)) {
		assert.equal(typeof value === "string" || typeof value === "number", true, "flat values only");
	}
	assert.equal(JSON.stringify(data).includes("0123456789abcdef"), false);
});

test("a progress callback that throws does not break the ladder", async () => {
	const result = await openWithFallback(OPTIONS, async () => fakeStream(), 500, undefined, () => {
		throw new Error("the panel is gone");
	});

	assert.equal(result.status, "ok", "reporting is cosmetic, the camera still has to open");
});

test("the first attempt needs no counter, later ones do", () => {
	assert.equal(attemptStatusKey(1), "panel.connecting");
	assert.equal(attemptStatusKey(0), "panel.connecting");
	assert.equal(attemptStatusKey(2), "panel.connectingAttempt");
	assert.equal(attemptStatusKey(3), "panel.connectingAttempt");
	assert.equal(attemptStatusKey(Number.NaN), "panel.connecting");
});

test("the status line reads correctly in both locales", () => {
	assert.equal(translate("en", attemptStatusKey(1), { n: 1 }), "Connecting…");
	assert.equal(translate("en", attemptStatusKey(2), { n: 2 }), "Connecting… (attempt 2)");
	assert.equal(translate("en", attemptStatusKey(3), { n: 3 }), "Connecting… (attempt 3)");
	assert.equal(translate("ru", attemptStatusKey(1), { n: 1 }), "Подключение…");
	assert.equal(translate("ru", attemptStatusKey(2), { n: 2 }), "Подключение… (попытка 2)");
	assert.equal(translate("ru", attemptStatusKey(3), { n: 3 }), "Подключение… (попытка 3)");
});

test("both dictionaries define the attempt key with its placeholder", () => {
	// the catalog review reads the source, so the pair is checked where it lives:
	// a key added to one locale only would silently fall back to English
	const source = readFileSync(join(process.cwd(), "src/i18n.ts"), "utf8");
	const occurrences = source.match(/"panel\.connectingAttempt":/g) ?? [];

	assert.equal(occurrences.length, 2, "the key has to exist exactly once per locale");
	assert.ok(
		source.includes('"panel.connectingAttempt": "Connecting… (attempt {n})"'),
		"the English string changed or lost its placeholder",
	);
	assert.ok(
		source.includes('"panel.connectingAttempt": "Подключение… (попытка {n})"'),
		"the Russian string changed or lost its placeholder",
	);
});

// ------------------------------------------------------------ camera in use (0.8.8)

test("the two spellings of a claimed camera are recognised", () => {
	// the exact signature from issue #3: a claimed UVC node, not a slow one
	assert.equal(
		isCameraBusyFailure({ name: "AbortError", message: "Timeout starting video source tookMs=10057" }),
		true,
	);
	assert.equal(isCameraBusyFailure({ name: "NotReadableError", message: "Could not start video source" }), true);
	assert.equal(isCameraBusyFailure({ name: "TrackStartError", message: "" }), true, "legacy spelling of the same");
	assert.equal(isCameraBusyFailure({ name: "NotReadableError", message: "" }), true, "the name alone is enough");
	assert.equal(
		isCameraBusyFailure({ name: "Error", message: "COULD NOT START VIDEO SOURCE" }),
		true,
		"matched case-insensitively, wherever it appears",
	);
});

test("a failure that is not about another process is not mistaken for one", () => {
	assert.equal(
		isCameraBusyFailure({ name: "Timeout", message: "no answer from getUserMedia after 10057 ms" }),
		false,
		"a synthetic deadline is our own timeout, not a claimed device",
	);
	assert.equal(isCameraBusyFailure({ name: "NotAllowedError", message: "Permission denied" }), false);
	assert.equal(isCameraBusyFailure({ name: "OverconstrainedError", message: "Cannot satisfy constraints" }), false);
	assert.equal(
		isCameraBusyFailure({ name: "AbortError", message: "The play() request was interrupted" }),
		false,
		"an AbortError without the start-up text is something else",
	);
	assert.equal(CAMERA_BUSY_PATTERN.test("Timeout starting video source tookMs=10057"), true);
});

test("the log of issue #3 ends as in-use, not as a timeout", async () => {
	let calls = 0;
	const result = await openWithFallback(
		OPTIONS,
		async () => {
			calls += 1;
			// the first attempt is aborted the way a claimed device aborts it
			if (calls === 1) throw domError("AbortError", "Timeout starting video source tookMs=10057");
			// the fallbacks then simply never answer
			return new Promise<MediaStream>(() => {
				/* stalled */
			});
		},
		20,
	);

	assert.equal(result.status, "in-use");
	assert.equal(result.attempts.length, 3, "the ladder is unchanged");
	assert.equal(result.attempts[0].detail, "AbortError");
	assert.equal(result.attempts[1].outcome, "timeout", "the fallbacks still timed out honestly");
	if (result.status === "in-use") {
		assert.equal(result.failure.name, "AbortError");
		assert.match(result.failure.message, /Timeout starting video source/);
	}
});

test("one busy attempt decides the verdict even when the rest are timeouts", async () => {
	let calls = 0;
	const result = await openWithFallback(
		OPTIONS,
		async () => {
			calls += 1;
			if (calls === 3) throw domError("NotReadableError", "Could not start video source");
			return new Promise<MediaStream>(() => {
				/* stalled */
			});
		},
		20,
	);

	assert.equal(result.status, "in-use", "any busy attempt of the cycle wins over the timeout total");
});

test("a busy camera that is released between attempts still opens", async () => {
	let calls = 0;
	const result = await openWithFallback(
		OPTIONS,
		async () => {
			calls += 1;
			if (calls === 1) throw domError("NotReadableError", "Could not start video source");
			return fakeStream();
		},
		1000,
	);

	assert.equal(result.status, "ok", "the ladder is not shortened for a busy camera");
	assert.equal(describeAttempts(result.attempts), "full:error, device:ok");
});

test("the in-use sentence and the retry label exist in both locales", () => {
	assert.equal(
		translate("en", "notice.cameraInUse"),
		"Camera is in use by another application. Close it and try again",
	);
	assert.equal(translate("ru", "notice.cameraInUse"), "Камера занята другим приложением. Закройте его и повторите");
	assert.equal(translate("en", "panel.retry"), "Retry");
	assert.equal(translate("ru", "panel.retry"), "Повторить");

	const source = readFileSync(join(process.cwd(), "src/i18n.ts"), "utf8");
	for (const key of ["notice.cameraInUse", "panel.retry"]) {
		const pattern = new RegExp('"' + key.replace(/\./g, "\\.") + '":', "g");
		assert.equal((source.match(pattern) ?? []).length, 2, key + " has to exist once per locale");
	}
});

test("the panel wires the message, the retry button and the busy log line", () => {
	const view = readFileSync(join(process.cwd(), "src/ui/CameraView.ts"), "utf8");

	assert.ok(view.includes('"camera_busy detected"'), "the debug event is missing");
	assert.ok(view.includes('this.t("notice.cameraInUse")'), "the sentence is not shown");
	assert.ok(view.includes('this.t("panel.retry")'), "the button has no label");
	assert.ok(view.includes("setRetryVisible(true)"), "the button is never revealed");
	assert.ok(view.includes("shortenDeviceId(deviceId"), "the logged device id is not masked");
	assert.ok(view.includes('opened.status === "in-use"'), "the outcome is not handled");

	const css = readFileSync(join(process.cwd(), "styles.css"), "utf8");
	assert.ok(css.includes(".cc-retry.is-on"), "the retry row has no visible state");
});
