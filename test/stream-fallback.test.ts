import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
	SAFE_START_FPS,
	SAFE_START_HEIGHT,
	SAFE_START_WIDTH,
	SINGLE_ATTEMPT_TIMEOUT_MS,
	SingleFlight,
	UPGRADE_TIMEOUT_MS,
	buildSafeStartAttempt,
	classifyCameraFailure,
	describeAttempts,
	describeCameraError,
	describeConstraints,
	isCameraBusyFailure,
	shortenDeviceId,
	startSingleOpen,
	stopTracksQuietly,
	timeoutFailure,
	upgradeToTargetResolution,
	type StreamLike,
	type TrackLike,
} from "../src/capture/stream-fallback";
import {
	OPEN_TIMEOUT_MS,
	TOTAL_OPEN_BUDGET_MS,
	openSelectedCamera,
	upgradeEventData,
} from "../src/capture/stream";
import { DEFAULT_SETTINGS, migrateSettings } from "../src/settings";
import {
	VERSION_UNAVAILABLE,
	appApiVersion,
	describeVersions,
	rendererVersions,
} from "../src/debug/environment";
import { buildBugReport } from "../src/debug/log-buffer";
import { translate } from "../src/i18n";

/**
 * The 0.8.16 contract: one camera, one request, thirty seconds.
 *
 * The version this file replaces tested a fallback ladder — five rungs, two backup
 * cameras, an early exit after two silences. That contract was withdrawn by the
 * user: on the machine behind issue #12 every rung activated a camera and none of
 * them answered, and the ladder made the one informative attempt impossible to
 * read. What is tested here is the replacement, and the tests deliberately assert
 * the *absence* of the old behaviour: no second request, no other device, no wedge.
 */

const ROOT = process.cwd();

function fakeStream(): MediaStream {
	return { getTracks: () => [] } as unknown as MediaStream;
}

/** the shape `getUserMedia` rejects with in Chromium */
function domError(name: string, message: string): Error {
	const error = new Error(message);
	error.name = name;
	return error;
}

/** a `getUserMedia` that never settles, which is what a stuck stack does */
function silentOpen(): Promise<MediaStream> {
	return new Promise<MediaStream>(() => {
		/* never settles */
	});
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

// ------------------------------------------------------------ the thirty second window

test("the single attempt gets thirty seconds", () => {
	assert.equal(SINGLE_ATTEMPT_TIMEOUT_MS, 30000);
	assert.equal(OPEN_TIMEOUT_MS, 30000, "the panel quotes the same number");
	assert.equal(TOTAL_OPEN_BUDGET_MS, OPEN_TIMEOUT_MS + UPGRADE_TIMEOUT_MS + 5000);
	assert.ok(TOTAL_OPEN_BUDGET_MS >= 38000, "one request plus the renegotiation, with slack");
});

test("the renegotiation keeps its eight second deadline", () => {
	assert.equal(UPGRADE_TIMEOUT_MS, 8000);
});

// ------------------------------------------------------------ one ask, one device

test("the single ask is 720p at 30 fps on the selected device", () => {
	const constraints = buildSafeStartAttempt({ deviceId: "cam-1", width: 3840, height: 2160 });
	const video = constraints.video as MediaTrackConstraints;

	assert.equal(constraints.audio, false, "a photo does not need a microphone prompt");
	assert.deepEqual(video.deviceId, { exact: "cam-1" });
	assert.deepEqual(video.width, { ideal: SAFE_START_WIDTH });
	assert.deepEqual(video.height, { ideal: SAFE_START_HEIGHT });
	assert.deepEqual(video.frameRate, { ideal: SAFE_START_FPS });
	assert.equal(SAFE_START_WIDTH, 1280);
	assert.equal(SAFE_START_HEIGHT, 720);
});

test("without a selection the single ask pins no device", () => {
	const constraints = buildSafeStartAttempt({ width: 3840, height: 2160 });
	const video = constraints.video as MediaTrackConstraints;
	assert.equal(video.deviceId, undefined, "the system default camera, but only that one");
	assert.equal(idealWidth(constraints), SAFE_START_WIDTH);
});

test("a working camera is asked exactly once", async () => {
	const opened: MediaStreamConstraints[] = [];
	const handle = startSingleOpen({ deviceId: "cam-1", width: 3840, height: 2160 }, async (constraints) => {
		opened.push(constraints);
		return fakeStream();
	});

	const result = await handle.promise;

	assert.equal(result.status, "ok");
	assert.equal(opened.length, 1, "no second request, no second device");
	assert.equal(pinnedId(opened[0]), "cam-1");
	assert.equal(describeAttempts(result.log), "safe-start:ok");
});

test("no answer ends the attempt as a timeout, and nothing is retried", async () => {
	let calls = 0;
	const handle = startSingleOpen({ deviceId: "cam-1", width: 3840, height: 2160 }, async () => {
		calls += 1;
		return silentOpen();
	}, 20);

	const result = await handle.promise;

	assert.equal(calls, 1, "the ladder is gone: one silence no longer triggers a second rung");
	assert.equal(result.status, "timeout");
	assert.equal(result.log.length, 1);
	assert.equal(result.log[0].outcome, "timeout");
	assert.equal(result.log[0].id, "safe-start");
	if (result.status === "timeout") {
		assert.equal(result.failure.name, "Timeout");
		assert.ok(result.log[0].message.includes("budget 20 ms"), "the log names the window it waited");
	}
});

test("a refusal is reported with the browser's words and is not retried", async () => {
	let calls = 0;
	const handle = startSingleOpen({ deviceId: "cam-1", width: 3840, height: 2160 }, async () => {
		calls += 1;
		throw domError("NotReadableError", "Could not start video source");
	});

	const result = await handle.promise;

	assert.equal(calls, 1);
	assert.equal(result.status, "failed");
	if (result.status === "failed") {
		assert.equal(result.failure.name, "NotReadableError");
		assert.equal(result.failure.message, "Could not start video source");
		assert.equal(isCameraBusyFailure(result.failure), true, "another process holds the device");
	}
});

test("a request that throws synchronously is reported, not thrown", async () => {
	const handle = startSingleOpen({ width: 1280, height: 720 }, () => {
		throw domError("TypeError", "constraints are broken");
	});

	const result = await handle.promise;

	assert.equal(result.status, "failed");
	if (result.status === "failed") assert.equal(result.failure.name, "TypeError");
});

// ------------------------------------------------------------ late answers and cancelling

test("a stream that arrives after the deadline is stopped", async () => {
	let stopped = 0;
	let release: ((stream: MediaStream) => void) | null = null;
	const late = {
		getTracks: () => [
			{
				stop: () => {
					stopped += 1;
				},
			},
		],
	} as unknown as MediaStream;

	const handle = startSingleOpen({ width: 1280, height: 720 }, () => {
		return new Promise<MediaStream>((resolve) => {
			release = resolve;
		});
	}, 10);

	const result = await handle.promise;
	assert.equal(result.status, "timeout");

	if (release) (release as (stream: MediaStream) => void)(late);
	await new Promise((resolve) => setTimeout(resolve, 10));
	assert.equal(stopped, 1, "a late stream owns the device until it is stopped");
});

test("cancelling resolves the attempt at once, and a stream that still arrives is stopped", async () => {
	let stopped = 0;
	let release: ((stream: MediaStream) => void) | null = null;
	const late = {
		getTracks: () => [
			{
				stop: () => {
					stopped += 1;
				},
			},
		],
	} as unknown as MediaStream;

	const handle = startSingleOpen({ width: 1280, height: 720 }, () => {
		return new Promise<MediaStream>((resolve) => {
			release = resolve;
		});
	}, 5000);

	handle.cancel();
	const result = await handle.promise;

	assert.equal(result.status, "cancelled");
	assert.deepEqual(result.log, [], "nothing was measured, so nothing is claimed");

	if (release) (release as (stream: MediaStream) => void)(late);
	await new Promise((resolve) => setTimeout(resolve, 10));
	assert.equal(stopped, 1, "the answer of an abandoned attempt must not hold the camera");
});

test("a cancel after the answer changes nothing", async () => {
	const handle = startSingleOpen({ width: 1280, height: 720 }, async () => fakeStream());
	const result = await handle.promise;
	handle.cancel();
	assert.equal(result.status, "ok");
});

// ------------------------------------------------------------ the stream layer

test("a busy device keeps its own status instead of a generic failure", async () => {
	const handle = openSelectedCamera({ deviceId: "cam-1", width: 3840, height: 2160 }, 500, async () => {
		throw domError("NotReadableError", "Could not start video source");
	});

	const outcome = await handle.promise;

	assert.equal(outcome.status, "in-use");
	assert.deepEqual(outcome.attempts, ["safe-start:error"]);
});

test("a refused constraint set stays a plain error", async () => {
	const handle = openSelectedCamera({ deviceId: "cam-1", width: 3840, height: 2160 }, 500, async () => {
		throw domError("OverconstrainedError", "Cannot satisfy constraints");
	});

	const outcome = await handle.promise;

	assert.equal(outcome.status, "error");
	if (outcome.status === "error") {
		assert.ok(outcome.error.includes("OverconstrainedError"), outcome.error);
		assert.equal(outcome.failure.name, "OverconstrainedError");
	}
});

test("a forbidden camera is reported as a permission failure, not as a wedge", async () => {
	const handle = openSelectedCamera({ width: 3840, height: 2160 }, 500, async () => {
		throw domError("NotAllowedError", "Permission denied");
	});

	const outcome = await handle.promise;

	assert.equal(outcome.status, "error");
	if (outcome.status === "error") {
		assert.equal(classifyCameraFailure(outcome.failure.name), "permission");
	}
	assert.equal("wedge" in outcome, false, "the wedge verdict no longer exists");
});

test("a successful open negotiates the configured resolution", async () => {
	const state = { width: SAFE_START_WIDTH, height: SAFE_START_HEIGHT, fps: 30, applied: 0, fail: null };
	const handle = openSelectedCamera({ width: 3840, height: 2160 }, 500, async () =>
		negotiableStream(state, null),
	);

	const outcome = await handle.promise;

	assert.equal(outcome.status, "ok");
	if (outcome.status === "ok") {
		assert.equal(outcome.attempts.length, 1);
		assert.equal(outcome.upgrade.status, "ok");
		assert.equal(outcome.upgrade.width, 3840);
		assert.equal(state.width, 3840, "the driver really got the larger size");
	}
});

test("a failed renegotiation keeps the 720p session open", async () => {
	const state = { width: SAFE_START_WIDTH, height: SAFE_START_HEIGHT, fps: 30, applied: 0, fail: null };
	const handle = openSelectedCamera({ width: 3840, height: 2160 }, 500, async () =>
		negotiableStream(state, domError("OverconstrainedError", "Cannot satisfy constraints")),
	);

	const outcome = await handle.promise;

	assert.equal(outcome.status, "ok", "an open that works is a success whatever the resolution");
	if (outcome.status === "ok") {
		assert.equal(outcome.upgrade.status, "failed");
		assert.equal(outcome.upgrade.width, SAFE_START_WIDTH);
		assert.equal(state.width, SAFE_START_WIDTH);
	}
});

test("the panel's budget covers the whole action", async () => {
	const handle = openSelectedCamera({ width: 3840, height: 2160 }, 20, async () => silentOpen());
	const outcome = await handle.promise;
	assert.equal(outcome.status, "timeout");
	if (outcome.status === "timeout") assert.ok(outcome.afterMs >= 15);
});

// ------------------------------------------------------------ the renegotiation itself

interface FakeTrackState {
	width: number;
	height: number;
	fps: number;
	applied: number;
	fail: Error | null;
}

function negotiableStream(state: FakeTrackState, fail: Error | null): MediaStream {
	const track: TrackLike = {
		applyConstraints: async (constraints: MediaTrackConstraints): Promise<void> => {
			state.applied += 1;
			if (fail) throw fail;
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
	const stream: StreamLike & { getTracks: () => MediaStreamTrack[] } = {
		getVideoTracks: () => [track],
		getTracks: () => [],
	};
	return stream as unknown as MediaStream;
}

test("an upgrade that never answers times out and the stream survives", async () => {
	const slowTrack: TrackLike = {
		applyConstraints: () => new Promise<void>(() => undefined),
		getSettings: () => ({ width: SAFE_START_WIDTH, height: SAFE_START_HEIGHT, frameRate: 30 }),
	};
	const report = await upgradeToTargetResolution(
		{ getVideoTracks: () => [slowTrack] },
		{ width: 3840, height: 2160 },
		20,
	);

	assert.equal(report.status, "failed");
	assert.equal(report.error?.name, "Timeout");
	assert.ok((report.error?.message ?? "").includes("applyConstraints"));
	assert.equal(report.width, SAFE_START_WIDTH, "the session stays at the size that works");
});

test("nothing to upgrade is not a failure", async () => {
	const state = { width: SAFE_START_WIDTH, height: SAFE_START_HEIGHT, fps: 30, applied: 0, fail: null };
	const same = await upgradeToTargetResolution(negotiableStream(state, null), { width: 1280, height: 720 }, 20);
	assert.equal(same.status, "skipped");
	assert.equal(state.applied, 0, "a smaller target is never sent to the driver");

	const none = await upgradeToTargetResolution(null, { width: 3840, height: 2160 }, 20);
	assert.equal(none.status, "skipped");
	assert.equal(none.width, 0);
});

test("a track without applyConstraints is skipped instead of crashing", async () => {
	const report = await upgradeToTargetResolution(
		{ getVideoTracks: () => [{ getSettings: () => ({ width: 640, height: 480, frameRate: 15 }) }] },
		{ width: 3840, height: 2160 },
		20,
	);

	assert.equal(report.status, "skipped");
	assert.equal(report.width, 640);
});

test("the upgrade event payload is flat and carries the error only when there is one", () => {
	const ok = upgradeEventData({ status: "ok", width: 3840, height: 2160, fps: 30, afterMs: 812 });
	assert.deepEqual(ok, { status: "ok", width: 3840, height: 2160, fps: 30, tookMs: 812 });

	const failed = upgradeEventData({
		status: "failed",
		width: 1280,
		height: 720,
		fps: 30,
		afterMs: 8001,
		error: { name: "Timeout", message: "no answer from applyConstraints after 8000 ms" },
	});
	assert.equal(failed.name, "Timeout");
	for (const value of Object.values(failed)) {
		assert.equal(typeof value === "string" || typeof value === "number", true, "flat values only");
	}
});

// ------------------------------------------------------------ helpers that stayed

test("the browser's own words survive the trip", () => {
	const failure = describeCameraError(domError("NotAllowedError", "Permission denied"));
	assert.equal(failure.name, "NotAllowedError");
	assert.equal(failure.message, "Permission denied");
	assert.equal(describeCameraError("camera exploded").name, "Error");
	assert.equal(describeCameraError({ message: "no name here" }).name, "Error");
	assert.equal(describeCameraError(null).name, "Error");
});

test("each failure family is recognised", () => {
	assert.equal(classifyCameraFailure("NotAllowedError"), "permission");
	assert.equal(classifyCameraFailure("OverconstrainedError"), "constraints");
	assert.equal(classifyCameraFailure("NotReadableError"), "device");
	assert.equal(classifyCameraFailure("NotFoundError"), "missing");
	assert.equal(classifyCameraFailure("Timeout"), "timeout");
	assert.equal(classifyCameraFailure("SomethingNew"), "unknown");
});

test("the two spellings of a claimed camera are recognised", () => {
	assert.equal(
		isCameraBusyFailure({ name: "AbortError", message: "Timeout starting video source tookMs=10057" }),
		true,
	);
	assert.equal(isCameraBusyFailure({ name: "NotReadableError", message: "" }), true);
	assert.equal(
		isCameraBusyFailure({ name: "Timeout", message: "no answer from getUserMedia after 30001 ms" }),
		false,
		"our own deadline is not a claimed device",
	);
	assert.equal(isCameraBusyFailure({ name: "NotAllowedError", message: "Permission denied" }), false);
});

test("a synthetic timeout carries its own duration", () => {
	const failure = timeoutFailure(30000);
	assert.equal(failure.name, "Timeout");
	assert.match(failure.message, /30000/);
});

test("the device id is shortened, and the constraint line never leaks it", () => {
	assert.equal(shortenDeviceId(""), "none");
	assert.equal(shortenDeviceId("short"), "short…");
	assert.equal(shortenDeviceId("0123456789abcdef"), "01234567…");

	const line = describeConstraints(buildSafeStartAttempt({ deviceId: "0123456789abcdef", width: 1, height: 1 }));
	assert.ok(line.includes("01234567…"));
	assert.equal(line.includes("0123456789abcdef"), false);
	assert.ok(line.includes("1280×720"), line);
	assert.ok(line.includes("30 fps"), line);
});

test("stopping a stream is quiet and idempotent", () => {
	let stopped = 0;
	const fake = {
		getTracks: () => [{ stop: () => (stopped += 1) }],
	} as unknown as MediaStream;
	stopTracksQuietly(fake);
	stopTracksQuietly(fake);
	assert.equal(stopped, 2);
	assert.equal(stopTracksQuietly(null), undefined);
});

// ------------------------------------------------------------ one request at a time

test("a second press while the first is pending joins it", async () => {
	const gate = new SingleFlight<string>();
	let release: ((value: string) => void) | null = null;

	const first = gate.run(
		() =>
			new Promise<string>((resolve) => {
				release = resolve;
			}),
	);
	const second = gate.run(async () => "second request");

	assert.equal(first.joined, false);
	assert.equal(second.joined, true, "the second press must not open a second chain");
	assert.equal(gate.coalesced, 1);

	if (release) (release as (value: string) => void)("first");
	assert.equal(await first.promise, "first");
	assert.equal(await second.promise, "first");
	assert.equal(gate.active, false);
});

test("a chain that throws still releases the slot", async () => {
	const gate = new SingleFlight<string>();
	await assert.rejects(
		gate.run(async () => {
			throw new Error("no camera");
		}).promise,
		/no camera/,
	);
	assert.equal(gate.active, false);
});

test("sequential presses are not coalesced", async () => {
	const gate = new SingleFlight<number>();
	let calls = 0;
	const factory = async (): Promise<number> => {
		calls += 1;
		return calls;
	};
	await gate.run(factory).promise;
	await gate.run(factory).promise;
	assert.equal(calls, 2);
});

// ------------------------------------------------------------ the wiring

test("the panel does not request a camera when it opens", () => {
	const view = readFileSync(join(ROOT, "src/ui/CameraView.ts"), "utf8");

	assert.ok(view.includes("void this.refreshDevices(false);"), "onOpen only enumerates devices");
	assert.equal(view.includes("autoStartCamera"), false, "the start-on-open setting is gone");

	/*
	 * The enumeration and the open are different methods on purpose, and this is the
	 * assertion that keeps them apart: the body of `refreshDevices` must not reach for
	 * `connect`.
	 */
	const refresh = view.slice(view.indexOf("async refreshDevices"), view.indexOf("async connect()"));
	assert.ok(refresh.length > 0, "refreshDevices was not found");
	assert.equal(refresh.includes("this.connect("), false, "enumerating devices must not open one");
});

test("picking a device does not open it", () => {
	const view = readFileSync(join(ROOT, "src/ui/CameraView.ts"), "utf8");

	assert.ok(view.includes('this.deviceSelect.addEventListener("change", () => this.onDeviceChanged());'));
	assert.ok(view.includes("private onDeviceChanged(): void"));
	const handler = view.slice(view.indexOf("private onDeviceChanged"), view.indexOf("stopCamera(): void"));
	assert.equal(handler.includes("this.connect("), false, "a dropdown change is not a request to open a camera");
});

test("the power button is the only path to getUserMedia", () => {
	const view = readFileSync(join(ROOT, "src/ui/CameraView.ts"), "utf8");

	assert.ok(view.includes("async startCamera(): Promise<void> {\n\t\tif (this.running) return;\n\t\tawait this.connect();"));
	assert.ok(view.includes("openSelectedCamera({ deviceId, ...request }, OPEN_TIMEOUT_MS)"));
	assert.equal(view.includes("openGate.run"), true, "one chain at a time is kept");
	assert.ok(view.includes("this.pendingOpen = handle;"), "the pending attempt can be abandoned");
	assert.ok(view.includes("this.cancelPendingOpen();"), "a stop abandons it");
	assert.equal(view.includes("onAttemptProgress"), false, "the attempt counter is gone");
});

test("the plugin never starts the camera from a note change or a hotkey", () => {
	const main = readFileSync(join(ROOT, "src/main.ts"), "utf8");

	assert.equal(main.includes("ensureRunning"), false, "no hidden open is left in the commands");
	assert.ok(main.includes("notice.cameraOffFirst"), "a capture with the camera off says so");
	assert.ok(main.includes('"manual_open"') === false, "the attempt log belongs to the panel");
});

test("the fallback ladder is gone from the module", () => {
	const module_ = readFileSync(join(ROOT, "src/capture/stream-fallback.ts"), "utf8");
	for (const gone of [
		"openWithFallback",
		"buildBareAttempt",
		"buildAlternativeAttempt",
		"WEDGE_TIMEOUT_STREAK",
		"ATTEMPT_BUDGETS",
		"isWedged",
	]) {
		assert.equal(module_.includes(gone), false, gone + " is no longer part of the module");
	}
	assert.ok(module_.includes("SINGLE_ATTEMPT_TIMEOUT_MS = 30000"));
});

test("the removed start-on-open setting is not in the schema any more", () => {
	assert.equal("autoStartCamera" in DEFAULT_SETTINGS, false);
	assert.equal("autoStartCamera" in migrateSettings({}), false);
});

test("the new sentences exist in both locales, the removed ones are gone", () => {
	assert.ok(translate("en", "notice.cameraTimeout", { timeout: "30" }).includes("30"));
	assert.ok(translate("ru", "notice.cameraTimeout", { timeout: "30" }).includes("30"));
	assert.ok(translate("en", "notice.cameraOffFirst").length > 20);
	assert.ok(translate("ru", "notice.cameraOffFirst").length > 20);
	assert.ok(translate("en", "panel.deviceSwitchHint").length > 20);
	assert.ok(translate("ru", "panel.deviceSwitchHint").length > 20);

	const source = readFileSync(join(ROOT, "src/i18n.ts"), "utf8");
	for (const gone of ["panel.connectingAttempt", "panel.connectingBackup", "notice.cameraHintWedged"]) {
		assert.equal(source.includes(gone), false, gone + " has to be removed with the ladder");
	}
});

// ------------------------------------------------------------ the environment versions

test("the renderer versions are read through guards and never invented", () => {
	const versions = rendererVersions({
		process: { versions: { electron: "28.3.3", chrome: "120.0.6099.291", node: "18.18.2" } },
	});
	assert.equal(versions.electron, "28.3.3");
	assert.equal(versions.chromium, "120.0.6099.291");
	assert.equal(versions.node, "18.18.2");

	const empty = rendererVersions({});
	assert.equal(empty.electron, VERSION_UNAVAILABLE);
	assert.equal(empty.chromium, VERSION_UNAVAILABLE);
	assert.equal(rendererVersions(null).chromium, VERSION_UNAVAILABLE);
	assert.equal(rendererVersions({ process: { versions: { electron: 42 } } }).electron, VERSION_UNAVAILABLE);
	assert.equal(rendererVersions({ process: { versions: { electron: "   " } } }).electron, VERSION_UNAVAILABLE);
	assert.equal(rendererVersions({ process: "nonsense" }).electron, VERSION_UNAVAILABLE);
});

test("the app api version is read through a guard", () => {
	assert.equal(appApiVersion({ apiVersion: "1.9.0" }), "1.9.0");
	assert.equal(appApiVersion({ apiVersion: 42 }), VERSION_UNAVAILABLE);
	assert.equal(appApiVersion(null), VERSION_UNAVAILABLE);
	assert.equal(describeVersions({ apiVersion: "1.9.0" }).obsidian, "1.9.0");
});

test("the report prints the versions or says unavailable", () => {
	const bare = buildBugReport({
		summary: "manual report",
		origin: "manual",
		environment: { pluginVersion: "0.8.16", apiVersion: VERSION_UNAVAILABLE, os: "Windows (desktop)" },
		events: [],
	});
	assert.ok(bare.body.includes("- Electron: unavailable"));
	assert.ok(bare.body.includes("- Chromium: unavailable"));

	const full = buildBugReport({
		summary: "manual report",
		origin: "manual",
		environment: {
			pluginVersion: "0.8.16",
			apiVersion: "1.9.0",
			os: "Windows (desktop)",
			electron: "28.3.3",
			chromium: "120.0.6099.291",
		},
		events: [],
	});
	assert.ok(full.body.includes("- Electron: 28.3.3"));
	assert.ok(full.body.includes("- Chromium: 120.0.6099.291"));
});

test("the reporter and the buffer use the shared version guards", () => {
	const reporter = readFileSync(join(ROOT, "src/debug/bug-reporter.ts"), "utf8");
	assert.ok(reporter.includes("rendererVersions"), "the reporter reads the renderer versions");
	assert.ok(reporter.includes("appApiVersion"), "and the api version through the same guard");
	assert.equal(reporter.includes('value.trim() : "unknown"'), false, "the old invented fallback is gone");

	const buffer = readFileSync(join(ROOT, "src/debug/log-buffer.ts"), "utf8");
	assert.ok(buffer.includes('"- Electron: "'), "the report states Electron");
	assert.ok(buffer.includes('"- Chromium: "'), "the report states Chromium");
});

test("the diagnostics report uses the same guards", () => {
	const diagnostics = readFileSync(join(ROOT, "src/diagnostics.ts"), "utf8");
	assert.ok(diagnostics.includes("rendererVersions"));
	assert.equal(diagnostics.includes("openStreamWithTimeout"), false, "the ladder is not used any more");
	assert.ok(diagnostics.includes("openSelectedCamera"));
});
