import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	ATTEMPT_BUDGETS,
	attemptBudget,
	attemptBudgetFor,
	attemptStartData,
	AttemptProgress,
	BACKUP_HEIGHT,
	BACKUP_WIDTH,
	buildAlternativeAttempt,
	buildStreamAttempts,
	CAMERA_BUSY_PATTERN,
	classifyCameraFailure,
	describeAttempts,
	describeCameraError,
	isCameraBusyFailure,
	isWedged,
	MAX_ALTERNATIVE_ATTEMPTS,
	openWithFallback,
	SAFE_START_HEIGHT,
	SAFE_START_WIDTH,
	SETTLE_DELAY_MS,
	shortenDeviceId,
	shouldRetryWithFallback,
	SingleFlight,
	StreamLike,
	timeoutFailure,
	TrackLike,
	UPGRADE_TIMEOUT_MS,
	upgradeEventData,
	upgradeToTargetResolution,
	WEDGE_TIMEOUT_STREAK,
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

/** the pinned device id of a constraint set, or undefined */
function pinnedId(constraints: MediaStreamConstraints): string | undefined {
	const video = constraints.video;
	if (!video || typeof video !== "object") return undefined;
	const id = video.deviceId;
	if (!id || typeof id !== "object" || !("exact" in id)) return undefined;
	return typeof id.exact === "string" ? id.exact : undefined;
}

/** the ideal width of a constraint set, or undefined */
function idealWidth(constraints: MediaStreamConstraints): number | undefined {
	const video = constraints.video;
	if (!video || typeof video !== "object") return undefined;
	const size = video.width;
	if (!size || typeof size !== "object" || !("ideal" in size)) return undefined;
	return typeof size.ideal === "number" ? size.ideal : undefined;
}

/** true when the constraint set carries a frame rate, which only safe-start does */
function hasFrameRate(constraints: MediaStreamConstraints): boolean {
	const video = constraints.video;
	if (!video || typeof video !== "object") return false;
	return video.frameRate !== undefined;
}

/** what a fake video track is doing right now */
interface FakeTrackState {
	width: number;
	height: number;
	fps: number;
	applied: number;
	stopped: number;
	/** thrown by `applyConstraints`, when set */
	fail: Error | null;
	/** how long `applyConstraints` takes before it settles */
	delayMs: number;
}

/** a stream with one video track the upgrade can actually negotiate with */
function fakeTrackStream(state: FakeTrackState): StreamLike {
	const track: TrackLike = {
		applyConstraints: async (constraints: MediaTrackConstraints): Promise<void> => {
			state.applied += 1;
			if (state.delayMs > 0) {
				await new Promise<void>((resolve) => {
					globalThis.setTimeout(resolve, state.delayMs);
				});
			}
			if (state.fail) throw state.fail;
			const size = constraints.width;
			if (size && typeof size === "object" && "ideal" in size && typeof size.ideal === "number") {
				state.width = size.ideal;
			}
			const height = constraints.height;
			if (height && typeof height === "object" && "ideal" in height && typeof height.ideal === "number") {
				state.height = height.ideal;
			}
		},
		getSettings: (): MediaTrackSettings => ({
			width: state.width,
			height: state.height,
			frameRate: state.fps,
		}),
	};
	return { getVideoTracks: () => [track] };
}

function trackState(width = SAFE_START_WIDTH, height = SAFE_START_HEIGHT): FakeTrackState {
	return { width, height, fps: 30, applied: 0, stopped: 0, fail: null, delayMs: 0 };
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

// ------------------------------------------------------------ the ladder (0.8.10)

test("the ladder now starts cheap: safe-start, device, device-low", () => {
	const attempts = buildStreamAttempts(OPTIONS);
	assert.deepEqual(
		attempts.map((attempt) => attempt.id),
		["safe-start", "device", "device-low"],
		"the 4K rung is gone: the resolution is negotiated on the live track",
	);

	const safeStart = attempts[0].constraints.video as MediaTrackConstraints;
	assert.deepEqual(safeStart.deviceId, { exact: "cam-1" });
	assert.deepEqual(safeStart.width, { ideal: SAFE_START_WIDTH });
	assert.deepEqual(safeStart.height, { ideal: SAFE_START_HEIGHT });
	assert.deepEqual(safeStart.frameRate, { ideal: 30 });
	assert.equal(SAFE_START_WIDTH, 1280);
	assert.equal(SAFE_START_HEIGHT, 720);
	assert.equal(attempts[0].constraints.audio, false);

	assert.deepEqual(attempts[1].constraints.video, { deviceId: { exact: "cam-1" } });

	const low = attempts[2].constraints.video as MediaTrackConstraints;
	assert.deepEqual(low.deviceId, { exact: "cam-1" });
	assert.deepEqual(low.width, { ideal: BACKUP_WIDTH });
	assert.deepEqual(low.height, { ideal: BACKUP_HEIGHT });
});

test("without a device id safe-start pins nothing and device-low keeps its size", () => {
	const attempts = buildStreamAttempts({ width: 1280, height: 720 });
	assert.equal(attempts.length, 3);
	assert.equal(pinnedId(attempts[0].constraints), undefined);
	assert.equal(idealWidth(attempts[0].constraints), SAFE_START_WIDTH);
	assert.deepEqual(attempts[1].constraints.video, {});
	assert.deepEqual(attempts[2].constraints.video, { width: { ideal: 1280 }, height: { ideal: 720 } });
});

test("a backup-camera rung pins that camera at 720p", () => {
	const attempt = buildAlternativeAttempt({ deviceId: "backup-1", label: "Integrated Camera" });
	assert.equal(attempt.id, "other");
	assert.equal(attempt.device, "backup-1");
	assert.equal(attempt.label, "Integrated Camera");

	const video = attempt.constraints.video as MediaTrackConstraints;
	assert.deepEqual(video.deviceId, { exact: "backup-1" });
	assert.deepEqual(video.width, { ideal: 1280 });
	assert.deepEqual(video.height, { ideal: 720 });
});

test("every rung has its own budget, and the shipped base is honoured verbatim", () => {
	assert.deepEqual(ATTEMPT_BUDGETS, {
		"safe-start": 10000,
		device: 10000,
		"device-low": 8000,
		other: 8000,
		bare: 5000,
	});
	assert.equal(attemptBudgetFor("safe-start", 15000), 10000);
	assert.equal(attemptBudgetFor("device", 15000), 10000);
	assert.equal(attemptBudgetFor("device-low", 15000), 8000);
	assert.equal(attemptBudgetFor("other", 15000), 8000);
	assert.equal(attemptBudgetFor("bare", 15000), 5000);
});

test("a shorter base scales every rung down, and never to zero", () => {
	assert.equal(attemptBudgetFor("safe-start", 30), 20);
	assert.equal(attemptBudgetFor("device-low", 30), 16);
	assert.equal(attemptBudgetFor("bare", 30), 10);
	assert.ok(attemptBudgetFor("bare", 1) >= 1, "a zero budget would spin without waiting");
	// the legacy helper stays for callers that reason in first attempt versus retries
	assert.equal(attemptBudget(0, 15000), 15000);
	assert.equal(attemptBudget(1, 15000), 10000);
});

// ------------------------------------------------------------ the ladder in action

test("a working camera is opened once, at 720p, and never retried", async () => {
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
	assert.equal(describeAttempts(result.attempts), "safe-start:ok");
	assert.equal(idealWidth(opened[0]), SAFE_START_WIDTH, "the first ask is 720p");
	assert.equal(hasFrameRate(opened[0]), true);
});

test("safe-start failing with a driver error hands over to the device rung", async () => {
	const opened: Array<MediaStreamConstraints> = [];
	const result = await openWithFallback(
		OPTIONS,
		async (constraints) => {
			opened.push(constraints);
			// exactly the #4–#11 signature, now on the cheap rung
			if (hasFrameRate(constraints)) {
				throw domError("AbortError", "Timeout starting video source tookMs=10020");
			}
			return fakeStream();
		},
		1000,
	);

	assert.equal(result.status, "ok");
	assert.equal(opened.length, 2);
	assert.equal(describeAttempts(result.attempts), "safe-start:error, device:ok");
});

test("OverconstrainedError falls back to the device, which asks for no size at all", async () => {
	const opened: Array<MediaStreamConstraints> = [];
	const result = await openWithFallback(
		OPTIONS,
		async (constraints) => {
			opened.push(constraints);
			if (idealWidth(constraints) !== undefined) {
				throw domError("OverconstrainedError", "Cannot satisfy constraints");
			}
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

test("when the pinned camera is dead, a backup camera still opens the session", async () => {
	const result = await openWithFallback(
		{ deviceId: "dead", width: 3840, height: 2160, alternatives: [{ deviceId: "alive", label: "Integrated" }] },
		async (constraints) => {
			if (pinnedId(constraints) === "alive") return fakeStream();
			throw domError("NotReadableError", "Could not start video source");
		},
		1000,
	);

	assert.equal(result.status, "ok");
	assert.deepEqual(
		result.attempts.map((attempt) => attempt.id),
		["safe-start", "device", "device-low", "other"],
	);
	assert.equal(result.attempts[3].outcome, "ok");
});

test("the pinned camera is never offered as its own backup", async () => {
	const seen: AttemptProgress[] = [];
	await openWithFallback(
		{ deviceId: "cam-1", width: 640, height: 480, alternatives: [{ deviceId: "cam-1", label: "itself" }] },
		async () => {
			throw domError("NotReadableError", "held");
		},
		500,
		undefined,
		(progress) => seen.push(progress),
	);

	assert.deepEqual(
		seen.map((progress) => progress.mode),
		["safe-start", "device", "device-low", "bare"],
		"the only alternative is the pinned device, so the tail is just bare",
	);
});

test("at most two backup cameras are tried", async () => {
	const seen: AttemptProgress[] = [];
	await openWithFallback(
		{
			deviceId: "main",
			width: 640,
			height: 480,
			alternatives: [
				{ deviceId: "a", label: "A" },
				{ deviceId: "b", label: "B" },
				{ deviceId: "c", label: "C" },
			],
		},
		async () => {
			throw domError("NotReadableError", "held");
		},
		500,
		undefined,
		(progress) => seen.push(progress),
	);

	assert.equal(MAX_ALTERNATIVE_ATTEMPTS, 2);
	assert.equal(seen.filter((progress) => progress.mode === "other").length, 2);
	assert.deepEqual(
		seen.map((progress) => progress.mode),
		["safe-start", "device", "device-low", "other", "other", "bare"],
	);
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
	assert.equal(result.attempts.length, 4, "safe-start, device, device-low, bare");
	assert.equal(
		describeAttempts(result.attempts),
		"safe-start:error, device:error, device-low:error, bare:ok",
	);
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

test("errors are answers, so a ladder of them runs to its end and ends in-use", async () => {
	const result = await openWithFallback(
		OPTIONS,
		async () => {
			throw domError("NotReadableError", "Could not start video source");
		},
		1000,
	);

	assert.equal(result.status, "in-use", "a claimed device is its own outcome");
	assert.equal(result.attempts.length, 4, "no early exit: every rung answered");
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

// ------------------------------------------------------------ early exit on a silent stack (R2)

/** a `getUserMedia` that never settles, which is what a wedged stack does */
function silentOpen(): Promise<MediaStream> {
	return new Promise<MediaStream>(() => {
		/* never settles */
	});
}

test("two silent attempts in a row end the ladder and name the rungs that were skipped", async () => {
	let calls = 0;
	const result = await openWithFallback(
		OPTIONS,
		async () => {
			calls += 1;
			return silentOpen();
		},
		20,
	);

	assert.equal(calls, 2, "the third rung must never be attempted");
	assert.equal(result.status, "busy");
	assert.equal(result.attempts.length, 2);
	assert.equal(describeAttempts(result.attempts), "safe-start:timeout, device:timeout");
	if (result.status === "busy") {
		assert.equal(result.wedge, true);
		assert.deepEqual(result.unfinished, ["device-low", "bare"]);
		assert.equal(result.failure.name, "Timeout");
	}
});

test("the skipped list also carries the backup cameras that were never tried", async () => {
	const result = await openWithFallback(
		{
			...OPTIONS,
			alternatives: [
				{ deviceId: "a", label: "A" },
				{ deviceId: "b", label: "B" },
			],
		},
		async () => silentOpen(),
		20,
	);

	assert.equal(result.status, "busy");
	if (result.status === "busy") {
		assert.deepEqual(result.unfinished, ["device-low", "other", "other", "bare"]);
	}
});

test("a single silent attempt does not end the ladder", async () => {
	let calls = 0;
	const result = await openWithFallback(
		OPTIONS,
		async () => {
			calls += 1;
			if (calls === 1) return silentOpen();
			return fakeStream();
		},
		20,
	);

	assert.equal(calls, 2);
	assert.equal(result.status, "ok");
	assert.equal(describeAttempts(result.attempts), "safe-start:timeout, device:ok");
});

test("a refusal resets the silence streak, so one timeout per rung is tolerated", async () => {
	const calls: number[] = [];
	const result = await openWithFallback(
		OPTIONS,
		async () => {
			calls.push(calls.length + 1);
			const index = calls.length;
			// timeout, error, timeout, then a real stream: never two silences in a row
			if (index === 1 || index === 3) return silentOpen();
			if (index === 2) throw domError("OverconstrainedError", "no");
			return fakeStream();
		},
		20,
	);

	assert.equal(result.status, "ok");
	assert.equal(
		describeAttempts(result.attempts),
		"safe-start:timeout, device:error, device-low:timeout, bare:ok",
	);
});

test("the streak rule is a pure predicate", () => {
	assert.equal(WEDGE_TIMEOUT_STREAK, 2);
	assert.equal(isWedged(0), false);
	assert.equal(isWedged(1), false);
	assert.equal(isWedged(2), true);
	assert.equal(isWedged(5), true);
});

test("one busy attempt is not a wedge, so the restart hint stays away", async () => {
	const result = await openWithFallback(
		OPTIONS,
		async () => {
			throw domError("NotReadableError", "Could not start video source");
		},
		500,
	);

	assert.equal(result.status, "in-use");
	assert.equal("wedge" in result, false, "only the timeout outcome carries the wedge flag");
});

// ------------------------------------------------------------ resolution upgrade (R1)

test("the safe start opens at 720p and the upgrade takes it to the configured size", async () => {
	const state = trackState();
	const report = await upgradeToTargetResolution(fakeTrackStream(state), { width: 3840, height: 2160 }, 200);

	assert.equal(report.status, "ok");
	assert.equal(report.width, 3840);
	assert.equal(report.height, 2160);
	assert.equal(report.fps, 30);
	assert.equal(state.applied, 1, "exactly one renegotiation");
	assert.equal(report.error, undefined);
	assert.ok(report.afterMs >= 0);
});

test("a failed upgrade keeps the 720p stream and reports the browser's words", async () => {
	const state = trackState();
	state.fail = domError("OverconstrainedError", "Cannot satisfy constraints");
	const stream = fakeTrackStream(state);

	const report = await upgradeToTargetResolution(stream, { width: 3840, height: 2160 }, 200);

	assert.equal(report.status, "failed");
	assert.equal(report.error?.name, "OverconstrainedError");
	assert.equal(report.error?.message, "Cannot satisfy constraints");
	assert.equal(report.width, SAFE_START_WIDTH, "the session stays at 720p");
	assert.equal(report.height, SAFE_START_HEIGHT);
	assert.equal(state.stopped, 0, "the stream must not be closed because an upgrade failed");
});

test("an upgrade that never answers times out, and the stream survives", async () => {
	const state = trackState();
	state.delayMs = 120;
	const report = await upgradeToTargetResolution(fakeTrackStream(state), { width: 3840, height: 2160 }, 20);

	assert.equal(report.status, "failed");
	assert.equal(report.error?.name, "Timeout");
	assert.match(report.error?.message ?? "", /applyConstraints/);
	assert.equal(state.stopped, 0);
	assert.ok(report.afterMs >= 15, "the deadline was actually waited for");
});

test("nothing to upgrade is not a failure", async () => {
	const state = trackState();
	const same = await upgradeToTargetResolution(fakeTrackStream(state), { width: 1280, height: 720 }, 200);
	assert.equal(same.status, "skipped");
	assert.equal(state.applied, 0, "a target that is not larger is not sent to the driver");

	const none = await upgradeToTargetResolution(null, { width: 3840, height: 2160 }, 200);
	assert.equal(none.status, "skipped");
	assert.equal(none.width, 0);
});

test("a track without applyConstraints is skipped instead of crashing", async () => {
	const report = await upgradeToTargetResolution(
		{ getVideoTracks: () => [{ getSettings: () => ({ width: 640, height: 480, frameRate: 15 }) }] },
		{ width: 3840, height: 2160 },
		50,
	);

	assert.equal(report.status, "skipped");
	assert.equal(report.width, 640);
	assert.equal(report.fps, 15);
});

test("the upgrade event payload is flat, and carries the error only when there is one", () => {
	const ok = upgradeEventData({
		status: "ok",
		width: 3840,
		height: 2160,
		fps: 30,
		afterMs: 812,
	});
	assert.deepEqual(ok, { status: "ok", width: 3840, height: 2160, fps: 30, tookMs: 812 });

	const failed = upgradeEventData({
		status: "failed",
		width: 1280,
		height: 720,
		fps: 30,
		afterMs: 8001,
		error: { name: "Timeout", message: "no answer from applyConstraints after 8000 ms" },
	});
	assert.equal(failed.status, "failed");
	assert.equal(failed.name, "Timeout");
	assert.ok(String(failed.message).startsWith("no answer from applyConstraints"));
	for (const value of Object.values(failed)) {
		assert.equal(typeof value === "string" || typeof value === "number", true, "flat values only");
	}
});

test("the upgrade deadline is the eight second one", () => {
	assert.equal(UPGRADE_TIMEOUT_MS, 8000);
});

// ------------------------------------------------------------ settle between attempts

test("the settle hook runs after every failure, in ladder order", async () => {
	const modes: string[] = [];
	await openWithFallback(
		OPTIONS,
		async () => {
			throw domError("NotReadableError", "held");
		},
		500,
		undefined,
		undefined,
		async (context) => {
			modes.push(context.mode);
			return null;
		},
	);

	assert.deepEqual(
		modes,
		["safe-start", "device", "device-low"],
		"no settle after the last attempt: nothing is left to try",
	);
});

test("the settle hook may hand back a device that appeared mid-cycle", async () => {
	const tried: string[] = [];
	const result = await openWithFallback(
		OPTIONS,
		async (constraints) => {
			const pinned = pinnedId(constraints);
			if (pinned) tried.push(pinned);
			if (pinned === "replugged") return fakeStream();
			throw domError("NotReadableError", "held");
		},
		500,
		undefined,
		undefined,
		async (context) => {
			// as if the user replugged a second camera while the ladder was running
			if (context.mode === "device-low") return [{ deviceId: "replugged", label: "USB Camera" }];
			return null;
		},
	);

	assert.equal(result.status, "ok");
	assert.ok(tried.includes("replugged"));
	assert.equal(result.attempts[result.attempts.length - 1].id, "other");
});

test("a settle hook that throws does not end the cycle", async () => {
	const result = await openWithFallback(
		OPTIONS,
		async () => {
			throw domError("NotReadableError", "held");
		},
		500,
		undefined,
		undefined,
		async () => {
			throw new Error("enumeration exploded");
		},
	);

	assert.equal(result.status, "in-use");
	assert.equal(result.attempts.length, 4, "the ladder still ran to its end");
});

test("the settle delay is long enough to let a UVC node go", () => {
	assert.equal(SETTLE_DELAY_MS, 500);
});

// ------------------------------------------------------------ one chain at a time

test("a second open joins the running chain instead of starting a rival ladder", async () => {
	const gate = new SingleFlight<string>();
	let release: ((value: string) => void) | null = null;

	const first = gate.run(
		() =>
			new Promise<string>((resolve) => {
				release = resolve;
			}),
	);
	const second = gate.run(async () => "second ladder");

	assert.equal(first.joined, false);
	assert.equal(second.joined, true, "the second request must be coalesced");
	assert.equal(gate.active, true);
	assert.equal(gate.coalesced, 1);

	if (release) (release as (value: string) => void)("first ladder");
	assert.equal(await first.promise, "first ladder");
	assert.equal(await second.promise, "first ladder", "the joiner gets the running chain's result");
	assert.equal(gate.active, false, "the slot is released when the chain ends");
});

test("a chain that throws still releases the slot", async () => {
	const gate = new SingleFlight<string>();
	const failing = gate.run(async () => {
		throw new Error("no camera");
	});

	await assert.rejects(failing.promise, /no camera/);
	assert.equal(gate.active, false);
	assert.equal(gate.run(async () => "ok").joined, false, "the next call starts a fresh chain");
});

test("sequential calls are not coalesced", async () => {
	const gate = new SingleFlight<number>();
	let calls = 0;
	const factory = async (): Promise<number> => {
		calls += 1;
		return calls;
	};

	await gate.run(factory).promise;
	await gate.run(factory).promise;
	assert.equal(calls, 2);
	assert.equal(gate.coalesced, 0);
});

// ------------------------------------------------------------ attempt counter

test("every rung of the ladder announces itself, counting from one", async () => {
	const seen: AttemptProgress[] = [];
	const result = await openWithFallback(
		{ ...OPTIONS, alternatives: [{ deviceId: "b1", label: "Backup" }] },
		async () => {
			throw domError("NotReadableError", "Could not start video source");
		},
		1500,
		undefined,
		(progress) => seen.push(progress),
	);

	assert.equal(result.status, "in-use");
	assert.deepEqual(
		seen.map((progress) => progress.index),
		[1, 2, 3, 4, 5],
		"the first attempt is number one, not zero",
	);
	assert.deepEqual(
		seen.map((progress) => progress.mode),
		["safe-start", "device", "device-low", "other", "bare"],
	);
	assert.deepEqual(
		seen.map((progress) => progress.budgetMs),
		[1000, 1000, 800, 800, 500],
	);
	assert.equal(seen[0].total, 5, "the worst case is known once the alternatives are given");
});

test("a backup rung carries the label the status line needs", async () => {
	const seen: AttemptProgress[] = [];
	await openWithFallback(
		{ ...OPTIONS, alternatives: [{ deviceId: "abcdef1234567890", label: "Integrated Camera" }] },
		async () => {
			throw domError("NotReadableError", "held");
		},
		500,
		undefined,
		(progress) => seen.push(progress),
	);

	const backup = seen.find((progress) => progress.mode === "other");
	assert.ok(backup, "the backup rung was announced");
	assert.equal(backup.label, "Integrated Camera");
	assert.equal(backup.device, "abcdef12…", "its device id is masked like every other");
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
		"attempt 4 after 3",
		"open 4",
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
	assert.equal(seen[0].mode, "safe-start");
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

test("a backup attempt carries its label into the debug event", () => {
	const data = attemptStartData({
		index: 4,
		total: 6,
		mode: "other",
		device: "abcdef12…",
		budgetMs: 8000,
		label: "Integrated Camera",
	});
	assert.equal(data.mode, "other");
	assert.equal(data.label, "Integrated Camera");
	assert.equal(data.budget, 8000);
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

test("an aborted safe-start followed by silence is reported as in-use, not as a wedge", async () => {
	let calls = 0;
	const result = await openWithFallback(
		OPTIONS,
		async () => {
			calls += 1;
			// the first attempt is aborted the way a claimed device aborts it
			if (calls === 1) throw domError("AbortError", "Timeout starting video source tookMs=10057");
			// the fallbacks then simply never answer
			return silentOpen();
		},
		20,
	);

	assert.equal(result.status, "in-use");
	assert.equal(result.attempts.length, 3, "silence stopped the ladder after two more attempts");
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
			if (calls === 1) throw domError("NotReadableError", "Could not start video source");
			return silentOpen();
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
	assert.equal(describeAttempts(result.attempts), "safe-start:error, device:ok");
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

test("the backup camera is named in both locales", () => {
	assert.equal(translate("en", "panel.connectingBackup", { label: "Integrated Camera" }), "Trying backup camera: Integrated Camera");
	assert.equal(translate("ru", "panel.connectingBackup", { label: "Integrated Camera" }), "Пробую резервную камеру: Integrated Camera");
});

test("the busy hint mentions browser tabs and the separate camera permission", () => {
	const en = translate("en", "notice.cameraHintInUse");
	const ru = translate("ru", "notice.cameraHintInUse");

	assert.ok(/browser tabs/i.test(en), "EN names the browser tabs");
	assert.ok(/permission/i.test(en), "EN explains the permission");
	assert.ok(/replug/i.test(en), "EN mentions the cable");
	assert.ok(/браузера/i.test(ru), "RU names the browser");
	assert.ok(/разрешение/i.test(ru), "RU explains the permission");
	assert.ok(/USB/.test(ru), "RU mentions the cable");
});

test("the wedged hint asks for a full restart, not a plugin reload", () => {
	const en = translate("en", "notice.cameraHintWedged");
	const ru = translate("ru", "notice.cameraHintWedged");

	assert.ok(/Restart Obsidian completely/i.test(en));
	assert.ok(/reloading the plugin/i.test(en));
	assert.ok(/перезапустите Obsidian/i.test(ru));
	assert.ok(/плагина/i.test(ru));
});

test("every new key exists in both locales", () => {
	const source = readFileSync(join(process.cwd(), "src/i18n.ts"), "utf8");
	for (const key of ["panel.connectingBackup", "notice.cameraHintInUse", "notice.cameraHintWedged"]) {
		const pattern = new RegExp('"' + key.replace(/\./g, "\\.") + '":', "g");
		assert.equal((source.match(pattern) ?? []).length, 2, key + " has to exist once per locale");
	}
});

test("the panel wires the gate, the backup status and the two hints", () => {
	const view = readFileSync(join(process.cwd(), "src/ui/CameraView.ts"), "utf8");

	assert.ok(view.includes("new SingleFlight<OpenOutcome>()"), "the open gate is missing");
	assert.ok(view.includes('"open_coalesced"'), "the coalescing event is missing");
	assert.ok(view.includes('this.t("panel.connectingBackup"'), "the backup status is not shown");
	assert.ok(view.includes('this.t("notice.cameraHintInUse")'), "the busy hint is not shown");
	assert.ok(view.includes('this.t("notice.cameraHintWedged")'), "the wedged hint is not shown");
	assert.ok(view.includes("opened.wedge"), "the wedge flag is not read");
	assert.ok(view.includes("fps: info.fps"), "the actual frame rate is not logged");
	assert.ok(view.includes("alternatives"), "the backup list is not passed to the ladder");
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

test("the panel logs the upgrade and the wedged ladder", () => {
	const view = readFileSync(join(process.cwd(), "src/ui/CameraView.ts"), "utf8");

	assert.ok(view.includes('"resolution_upgrade"'), "a successful upgrade leaves no trace");
	assert.ok(view.includes('"resolution_upgrade_failed"'), "a failed upgrade leaves no trace");
	assert.ok(view.includes('"media_stack_wedged"'), "the early exit leaves no trace");
	assert.ok(view.includes("opened.unfinished"), "the untried rungs are not logged");
	assert.ok(view.includes("upgradeEventData"), "the upgrade payload is not built by the shared helper");
});

test("the report cooldown is per camera and per error, and a skip is recorded", () => {
	const reporter = readFileSync(join(process.cwd(), "src/debug/bug-reporter.ts"), "utf8");
	assert.ok(reporter.includes("failureSignature("), "the camera signature is not used");
	assert.ok(reporter.includes('"report_skipped"'), "a skipped report leaves no trace");
});
